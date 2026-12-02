"""Core 8-stage Germline & Somatic (WES / WGS) Variant Prioritization Engine."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import re
import uuid
from typing import Optional

from app.models.schemas import (
    AnalysisContext,
    GeneOptimizationMode,
    GeneSummary,
    PedigreeInfo,
    PipelineConfig,
    PipelineMode,
    PipelineRunResponse,
    SVCandidate,
    StageFunnelMetric,
    VariantCandidate,
    VisualizationDescriptor,
)
from app.services.vcf_parser import HIGH_IMPACT_SO, MODERATE_IMPACT_SO

# Curated HPO-to-gene knowledge hints for phenotype matching when precomputed Exomiser scores are absent
HPO_GENE_HINTS: dict[str, set[str]] = {
    "HP:0001250": {"SCN1A", "SCN2A", "STXBP1", "CDKL5", "KCNQ2", "ARX", "DEPDC5", "MECP2"},
    "HP:0001263": {"SCN1A", "PMM2", "ARX", "MECP2", "SYNGAP1", "ANKRD11", "DDX3X", "FOXG1"},
    "HP:0001252": {"PMM2", "MECP2", "SMN1", "RYR1", "DMD", "COL6A1"},
    "HP:0001251": {"PMM2", "CACNA1A", "ATM", "FXN", "POLG"},
    "HP:0001638": {"MYH7", "MYBPC3", "TTN", "LMNA", "SCN5A", "DSP", "TNNT2"},
    "HP:0001639": {"MYH7", "MYBPC3", "TNNI3", "TPM1"},
    "HP:0001644": {"TTN", "LMNA", "DSP", "RBM20", "SCN5A"},
    "HP:0001657": {"SCN5A", "KCNQ1", "KCNH2"},
    "HP:0000505": {"ABCA4", "USH2A", "RPGR", "RPE65", "CEP290"},
    "HP:0002099": {"CFTR", "DNAH5", "DNAI1"},
    "HP:0001738": {"CFTR", "SPINK1", "PRSS1"},
    "HP:0003002": {"BRCA1", "BRCA2", "PALB2", "CHEK2", "ATM", "TP53", "PIK3CA"},
    "HP:0005584": {"VHL", "MET", "FH", "FLCN"},
    "HP:0002664": {"PMS2", "MLH1", "MSH2", "MSH6", "APC", "TP53", "EGFR", "BRAF", "KRAS", "IDH1", "TERT"},
}

KNOWN_AD_GENES = {
    "SCN1A", "SCN2A", "MYH7", "MYBPC3", "TTN", "LMNA", "SCN5A", "BRCA1", "BRCA2",
    "TP53", "SYNGAP1", "STXBP1", "KCNQ2", "FBN1", "COL1A1", "NF1", "TSC1", "TSC2",
}

FOUNDER_HYPOMORPHIC_GENES = {"CFTR", "HFE", "GJB2", "SERPINA1", "MEFV"}

ONCOGENE_HOTSPOT_GENES = {
    "EGFR", "BRAF", "KRAS", "NRAS", "PIK3CA", "IDH1", "IDH2", "ALK", "RET", "MET", "ERBB2", "KIT", "JAK2", "TERT",
}

TSG_CANCER_GENES = {
    "TP53", "BRCA1", "BRCA2", "APC", "PTEN", "RB1", "VHL", "ATM", "PALB2", "CHEK2",
    "MLH1", "MSH2", "MSH6", "PMS2", "NF1", "CDH1", "RUNX1", "DICER1", "ATR", "CDKN2A",
}

CHIP_GENES = {"DNMT3A", "TET2", "ASXL1", "JAK2", "PPM1D", "SF3B1", "SRSF2"}
MMR_GENES = {"MLH1", "MSH2", "MSH6", "PMS2"}
HRD_GENES = {"BRCA1", "BRCA2", "PALB2", "ATM", "CHEK2", "RAD51C", "RAD51D"}
CANONICAL_SPLICE_SO = {"splice_acceptor_variant", "splice_donor_variant"}


def _gt_allele_count(gt: Optional[str]) -> Optional[int]:
    if not gt or gt in {"./.", ".|.", "."}:
        return None
    alleles = re.split(r"[/|]", gt)
    if any(a == "." for a in alleles):
        return None
    try:
        return sum(1 if int(a) > 0 else 0 for a in alleles)
    except ValueError:
        return None


def _is_het(gt: Optional[str]) -> bool:
    return _gt_allele_count(gt) == 1


def _is_hom_alt(gt: Optional[str]) -> bool:
    return _gt_allele_count(gt) == 2


def _is_hom_ref(gt: Optional[str]) -> bool:
    return _gt_allele_count(gt) == 0


def _is_chr_x(chrom: str) -> bool:
    return chrom.lower().replace("chr", "") == "x"


def _normalize_gene_set(genes: list[str]) -> set[str]:
    out: set[str] = set()
    for g in genes:
        for tok in re.split(r"[,;\s]+", g.strip()):
            if tok:
                out.add(tok.upper())
    return out


def _detect_pseudogene_clusters(variants: list[VariantCandidate], window_bp: int = 10, min_snvs: int = 3) -> set[str]:
    """Flag variants surrounded by >3 SNVs within 10 bp (Stage 7 pseudogene misalignment signature)."""
    by_chrom: dict[str, list[VariantCandidate]] = defaultdict(list)
    for v in variants:
        by_chrom[v.chrom.lower().replace("chr", "")].append(v)

    flagged: set[str] = set()
    for _chrom, vlist in by_chrom.items():
        vlist.sort(key=lambda x: x.pos)
        for i, v in enumerate(vlist):
            nearby = sum(1 for j, o in enumerate(vlist) if j != i and abs(o.pos - v.pos) <= window_bp)
            if nearby >= min_snvs:
                flagged.add(v.variant_id)
    return flagged


def _compute_exomiser_and_hpo(
    v: VariantCandidate,
    hpo_terms: list[str],
) -> tuple[float, list[str]]:
    """Compute/enrich Exomiser-like phenotype score & matched HPO terms."""
    gene_upper = v.gene.upper()
    matched_hpos: list[str] = []
    for term in hpo_terms:
        hpo_code = term.split()[0].strip().upper()
        if hpo_code in HPO_GENE_HINTS and gene_upper in HPO_GENE_HINTS[hpo_code]:
            matched_hpos.append(hpo_code)

    if v.exomiser_score is not None:
        base_score = v.exomiser_score
    else:
        pheno_part = 0.45 if matched_hpos else (0.20 if not hpo_terms else 0.08)
        if len(matched_hpos) >= 2:
            pheno_part = 0.55
        if v.variant_origin == "Somatic" and (gene_upper in ONCOGENE_HOTSPOT_GENES or gene_upper in TSG_CANCER_GENES):
            pheno_part = max(pheno_part, 0.48)
        insilico_part = 0.0
        if v.is_lof:
            insilico_part = 0.35
        else:
            signals = []
            if v.revel is not None:
                signals.append(min(1.0, v.revel))
            if v.alphamissense is not None:
                signals.append(min(1.0, v.alphamissense))
            if v.spliceai_max is not None:
                signals.append(min(1.0, v.spliceai_max))
            if v.cadd is not None:
                signals.append(min(1.0, v.cadd / 40.0))
            insilico_part = 0.32 * (max(signals) if signals else 0.25)
        seg_bonus = 0.12 if v.primary_inheritance in {"DE_NOVO", "AR_COMP_HET", "AR_HOM", "X_LINKED_REC", "X_LINKED_DENOVO", "SOMATIC_PAIRED_CLONAL"} else 0.05
        base_score = min(0.99, round(pheno_part + insilico_part + seg_bonus, 3))

    return round(base_score, 3), matched_hpos


def _score_acmg_clingen(
    v: VariantCandidate,
    config: PipelineConfig,
    is_trio: bool,
) -> tuple[int, str, str, str, list[str], list[str]]:
    """
    ClinGen SVI / ACMG-AMP 2015 + Tavtigian (2018/2020) Bayesian scoring:
    - Abou Tayoun (2018) PVS1 mechanism/NMD + Walker (2023) RNA refinement
    - ClinGen SVI v1.1 PS2 vs PM6 mutually exclusive de novo scoring
    - Brnich (2019) scalable PS3
    - ClinGen SVI (2020) PM2 strictly capped at PM2_Supporting (+1)
    - Biesecker (2024) PP1+PP4 combined cap at +5 pts
    - Pejaver (2022) REVEL & Bergquist (2024/2025) AlphaMissense calibrated tiers
    - Biesecker & Harrison (2018) PP5/BP6 completely removed (ClinVar info badge only)
    """
    points = 0
    criteria: list[str] = []
    notes: list[str] = []
    cons_tokens = set(re.split(r"[&,;]+", v.consequence))
    is_canonical_splice = bool(cons_tokens & CANONICAL_SPLICE_SO)

    # 1. PVS1 (Abou Tayoun 2018 + Walker 2023)
    pvs1_applied = False
    if v.is_lof:
        if v.gof_mechanism:
            notes.append("PVS1 withheld: gene mechanism is Gain-of-Function (Abou Tayoun 2018)")
        elif v.loftee == "LC":
            points += 2
            criteria.append("PVS1_Supporting(LOFTEE_LC:+2)")
            pvs1_applied = True
        elif is_canonical_splice and v.ps3_upgraded:
            points += 8
            criteria.append("PVS1_RNA(Refined:+8)")
            pvs1_applied = True
            notes.append("Independence Principle: RNA evidence incorporated into PVS1_Strength(RNA) instead of stacking PS3+PP3 (Walker 2023)")
        elif v.constrained_gene or v.gene.upper() in KNOWN_AD_GENES or v.gene.upper() in TSG_CANCER_GENES:
            points += 8
            criteria.append("PVS1(+8)")
            pvs1_applied = True
        else:
            points += 4
            criteria.append("PVS1_Strong(+4)")
            pvs1_applied = True

    # 2. PS1 (Same AA change)
    if v.ps1_same_aa:
        points += 4
        criteria.append("PS1(+4)")

    # 3. PS2 vs PM6 (ClinGen SVI v1.1 mutually exclusive)
    if is_trio and v.primary_inheritance in {"DE_NOVO", "X_LINKED_DENOVO"}:
        high_spec = bool(v.hpo_matched_terms) or (v.exomiser_score is not None and v.exomiser_score >= config.exomiser_score_min)
        if config.parentage_confirmed:
            pts = 4 if high_spec else 2
            lbl = "PS2" if high_spec else "PS2_Moderate"
            points += pts
            criteria.append(f"{lbl}(+{pts})")
        else:
            pts = 2 if high_spec else 1
            lbl = "PM6" if high_spec else "PM6_Supporting"
            points += pts
            criteria.append(f"{lbl}(+{pts})")
            notes.append("PM6 applied (parentage assumed, not genetically confirmed; ClinGen SVI v1.1)")

    # 4. PS3 Functional Studies (Brnich et al. 2019) — never stacked onto canonical splice PVS1
    if v.ps3_upgraded and not (is_canonical_splice and pvs1_applied):
        if v.ps3_strength == "PS3_Strong":
            points += 4
            criteria.append("PS3_Strong(+4)")
        elif v.ps3_strength == "PS3_Supporting":
            points += 1
            criteria.append("PS3_Supporting(+1)")
        else:
            points += 2
            criteria.append("PS3_Moderate(+2)")

    # 5. PS4 Population prevalence / proband counting
    ps4_applied = False
    if v.ps4_proband_count is not None and v.ps4_proband_count >= 1:
        if v.ps4_proband_count >= 6:
            points += 4
            criteria.append("PS4(+4)")
        elif v.ps4_proband_count >= 3:
            points += 2
            criteria.append("PS4_Moderate(+2)")
        else:
            points += 1
            criteria.append("PS4_Supporting(+1)")
        ps4_applied = True

    # 6. PM1 Critical Domain / Hotspot
    pm1_pts = 0
    if v.pm1_domain or v.somatic_hotspot:
        pm1_pts = 2
        points += pm1_pts
        criteria.append("PM1(+2)")

    if v.pm5_diff_aa and not v.ps1_same_aa:
        if pm1_pts > 0:
            points += 1
            criteria.append("PM5_Supporting(capped_w_PM1:+1)")
            notes.append("PM1 + PM5 overlap controlled to avoid overcounting")
        else:
            points += 2
            criteria.append("PM5(+2)")

    # 7. PM2 (ClinGen SVI 2020: strictly capped at PM2_Supporting +1)
    af = v.af_popmax if v.af_popmax is not None else 0.0
    if af == 0.0 or af < config.dom_af_popmax:
        points += 1
        criteria.append("PM2_Supporting(+1)")
    elif af > 0.01 and not v.founder_whitelist_rescue:
        points -= 4
        criteria.append("BS1(-4)")

    # 8. PM3 (Recessive in trans)
    if v.primary_inheritance == "AR_COMP_HET":
        points += 2
        criteria.append("PM3(+2)")
    elif v.primary_inheritance == "AR_HOM" and af < config.rec_af_popmax:
        points += 1
        criteria.append("PM3_Supporting(+1)")

    # 9. PM4 / BP3
    if "inframe_deletion" in v.consequence or "inframe_insertion" in v.consequence or "stop_lost" in v.consequence:
        if v.in_repeat_region:
            points -= 1
            criteria.append("BP3(-1)")
        else:
            points += 2
            criteria.append("PM4(+2)")

    # 10. PP2
    if not v.is_lof and v.missense_z is not None and v.missense_z >= 3.09:
        points += 1
        criteria.append("PP2(+1)")

    # 11. PP3 / BP4 (Pejaver 2022 + Walker 2023 + Bergquist 2024/2025)
    if not pvs1_applied:
        pp3_pts = 0
        pp3_code: Optional[str] = None
        if v.revel is not None:
            if v.revel >= config.revel_strong:
                pp3_pts, pp3_code = 4, "PP3_Strong(+4)"
            elif v.revel >= config.revel_moderate:
                pp3_pts, pp3_code = 2, "PP3_Moderate(+2)"
            elif v.revel >= config.revel_supporting:
                pp3_pts, pp3_code = 1, "PP3_Supporting(+1)"
            elif v.revel <= config.revel_bp4_verystrong_max:
                pp3_pts, pp3_code = -8, "BP4_VeryStrong(-8)"
            elif v.revel <= config.revel_bp4_strong_max:
                pp3_pts, pp3_code = -4, "BP4_Strong(-4)"
            elif v.revel <= config.revel_bp4_moderate_max:
                pp3_pts, pp3_code = -2, "BP4_Moderate(-2)"
            elif v.revel <= config.revel_bp4_supporting_max:
                pp3_pts, pp3_code = -1, "BP4_Supporting(-1)"
            else:
                notes.append(f"REVEL={v.revel:.3f} in indeterminate range (0.290–0.644): neither PP3 nor BP4 applied (Pejaver 2022)")
        elif v.spliceai_max is not None:
            if v.spliceai_max >= config.spliceai_sensitivity:
                pp3_pts, pp3_code = 1, "PP3_Splice(+1)"
            elif v.spliceai_max <= config.spliceai_bp4_max:
                pp3_pts, pp3_code = -1, "BP4_Splice(-1)"
        elif v.alphamissense is not None:
            if v.alphamissense >= config.alphamissense_svi_strong:
                pp3_pts, pp3_code = 4, "PP3_AM_Strong(+4)"
            elif v.alphamissense >= config.alphamissense_svi_moderate:
                pp3_pts, pp3_code = 2, "PP3_AM_Moderate(+2)"
            elif v.alphamissense >= config.alphamissense_svi_supporting:
                pp3_pts, pp3_code = 1, "PP3_AM_Supporting(+1)"
            elif v.alphamissense >= config.alphamissense_min:
                notes.append("AlphaMissense 0.564–0.792 flagged: native cutoff does not reach ClinGen SVI PP3 (Bergquist 2024/2025)")
            if v.plddt_score is not None and v.plddt_score < 50.0:
                notes.append(f"AlphaFold2 pLDDT={v.plddt_score:.1f} (<50): intrinsically disordered region caution (Kong 2024)")
        elif v.cadd is not None and v.cadd >= config.cadd_min:
            pp3_pts, pp3_code = 1, "PP3_CADD(+1)"

        if pp3_pts > 0 and pm1_pts > 0 and (pm1_pts + pp3_pts) > 4:
            allowed = max(0, 4 - pm1_pts)
            notes.append(f"PM1+PP3 capped at Strong (+4 pts); PP3 adjusted from +{pp3_pts} to +{allowed}")
            pp3_pts = allowed
            pp3_code = f"PP3_Capped(+{allowed})" if allowed > 0 else None

        if pp3_code and pp3_pts != 0:
            points += pp3_pts
            criteria.append(pp3_code)
    elif v.spliceai_max is not None and v.spliceai_max >= config.spliceai_sensitivity:
        notes.append("Independence Principle: PP3 computational splice not stacked onto PVS1")

    # 12. PP1 + PP4 combined cap at +5 pts (Biesecker et al. 2024)
    pp1_pts = int(round(v.pp1_seg_points)) if v.pp1_seg_points else 0
    pp4_pts = 0
    if not ps4_applied and (v.hpo_matched_terms or (v.exomiser_score is not None and v.exomiser_score >= 0.85)):
        pp4_pts = 1
    combined_pp1_pp4 = min(5, pp1_pts + pp4_pts)
    if pp1_pts + pp4_pts > 5:
        notes.append("Biesecker et al. (2024): combined PP1+PP4 capped at +5 points (< +6 LP threshold)")
    if pp1_pts > 0 and combined_pp1_pp4 > 0:
        used_pp1 = min(pp1_pts, combined_pp1_pp4)
        points += used_pp1
        criteria.append(f"PP1(+{used_pp1})")
        rem = combined_pp1_pp4 - used_pp1
        if pp4_pts > 0 and rem > 0:
            points += rem
            criteria.append(f"PP4(+{rem})")
    elif pp4_pts > 0:
        points += pp4_pts
        criteria.append(f"PP4(+{pp4_pts})")

    # 13. PP5 / BP6 removed per Biesecker & Harrison (2018) ClinGen SVI recommendation
    if v.clinvar_sig:
        notes.append(f"ClinVar '{v.clinvar_sig}' informational badge only (PP5/BP6 removed per Biesecker & Harrison 2018 ClinGen SVI)")

    # Tavtigian et al. (2018/2020) 5-tier Class 1-5 & Posterior Probability
    if points >= 10:
        acmg_class, tier_id, prob = "Pathogenic", "Class 5 (Pathogenic)", ">99%"
    elif points >= 6:
        acmg_class, tier_id, prob = "Likely Pathogenic", "Class 4 (Likely Pathogenic)", ">90%–99%"
    elif points >= 0:
        acmg_class, tier_id, prob = "VUS", "Class 3 (VUS)", "10%–90%"
    elif points >= -6:
        acmg_class, tier_id, prob = "Likely Benign", "Class 2 (Likely Benign)", "0.1%–10%"
    else:
        acmg_class, tier_id, prob = "Benign", "Class 1 (Benign)", "<0.1%"

    return points, acmg_class, tier_id, prob, criteria, notes


def _score_somatic_amp_vicc(
    v: VariantCandidate,
    config: PipelineConfig,
) -> tuple[str, str, str, int, list[str]]:
    """
    Dual-Axis Somatic Classification:
    - Axis 1: ClinGen/CGC/VICC Oncogenicity Points (Horak et al., 2022)
    - Axis 2: AMP/ASCO/CAP Clinical Actionability Tiers I-IV (Li et al., 2017)
    """
    vicc_pts = 0
    vicc_crit: list[str] = []
    gene_u = v.gene.upper()
    af = v.af_popmax if v.af_popmax is not None else 0.0

    # VICC Oncogenic criteria
    if v.is_lof and gene_u in TSG_CANCER_GENES and (v.loftee is None or v.loftee == "HC"):
        vicc_pts += 8
        vicc_crit.append("OVS1(+8)")
    if v.somatic_hotspot or v.cosmic_id:
        vicc_pts += 4
        vicc_crit.append("OS3_Hotspot(+4)")
    if v.ps3_upgraded or (v.oncokb_level in {"1", "2", "Level_1", "Level_2"}):
        vicc_pts += 4
        vicc_crit.append("OS2_Functional(+4)")
    if v.pm1_domain or gene_u in ONCOGENE_HOTSPOT_GENES:
        vicc_pts += 2
        vicc_crit.append("OM1_Domain(+2)")
    if v.loh_flag and gene_u in TSG_CANCER_GENES:
        vicc_pts += 2
        vicc_crit.append("OM4_BiallelicLOH(+2)")
    if af < 0.0001:
        vicc_pts += 1
        vicc_crit.append("OP4_Absent(+1)")
    elif af >= config.somatic_germline_af_exclude and not (v.somatic_hotspot or v.cosmic_id):
        vicc_pts -= 8
        vicc_crit.append("SBVS1_CommonAF(-8)")

    if not v.is_lof and (
        (v.revel is not None and v.revel >= config.revel_supporting)
        or (v.alphamissense is not None and v.alphamissense >= config.alphamissense_min)
        or (v.cadd is not None and v.cadd >= config.cadd_min)
        or (v.spliceai_max is not None and v.spliceai_max >= config.spliceai_sensitivity)
    ):
        vicc_pts += 1
        vicc_crit.append("OP1_InSilico(+1)")
    elif not v.is_lof and v.revel is not None and v.revel <= config.revel_bp4_supporting_max:
        vicc_pts -= 1
        vicc_crit.append("SBP1_BenignInSilico(-1)")

    if vicc_pts >= 10:
        onco = "Oncogenic"
    elif vicc_pts >= 6:
        onco = "Likely Oncogenic"
    elif vicc_pts >= -1:
        onco = "VUS"
    elif vicc_pts >= -6:
        onco = "Likely Benign"
    else:
        onco = "Benign"

    # AMP/ASCO/CAP Tier I-IV ID
    hint = (v.amp_tier_hint or "").upper().strip()
    okb = (v.oncokb_level or "").upper().strip()
    if hint in {"IA", "TIER IA", "1A"} or okb in {"1", "LEVEL_1", "R1"}:
        tier_id, tier_lbl = "Tier IA", "Strong Clinical Significance (FDA/Guideline Biomarker)"
    elif hint in {"IB", "TIER IB", "1B"} or okb in {"2", "LEVEL_2"}:
        tier_id, tier_lbl = "Tier IB", "Strong Clinical Significance (Well-Powered Consensus)"
    elif hint in {"IIC", "TIER IIC", "2C"} or okb in {"3A", "3B", "LEVEL_3"}:
        tier_id, tier_lbl = "Tier IIC", "Potential Clinical Significance (Off-Label / Trial)"
    elif hint in {"IID", "TIER IID", "2D"} or onco in {"Oncogenic", "Likely Oncogenic"} or (v.acmg_points >= 6 and (gene_u in TSG_CANCER_GENES or gene_u in ONCOGENE_HOTSPOT_GENES)):
        tier_id, tier_lbl = "Tier IID", "Potential Clinical Significance (Preclinical / Oncogenic Driver)"
    elif (af >= config.somatic_germline_af_exclude and not (v.somatic_hotspot or v.cosmic_id)) or onco in {"Benign", "Likely Benign"}:
        tier_id, tier_lbl = "Tier IV", "Benign / Likely Benign Variant"
    else:
        tier_id, tier_lbl = "Tier III", "Uncertain Clinical Significance (Somatic VUS)"

    return tier_id, tier_lbl, onco, vicc_pts, vicc_crit


def _annotate_alphamissense_tier(v: VariantCandidate, config: PipelineConfig) -> None:
    if v.alphamissense is None:
        return
    if v.alphamissense >= config.alphamissense_svi_strong:
        v.alphamissense_calibrated_tier = "PP3_Strong (≥0.972)"
    elif v.alphamissense >= config.alphamissense_svi_moderate:
        v.alphamissense_calibrated_tier = "PP3_Moderate (≥0.906)"
    elif v.alphamissense >= config.alphamissense_svi_supporting:
        v.alphamissense_calibrated_tier = "PP3_Supporting (≥0.792)"
    elif v.alphamissense >= config.alphamissense_min:
        v.alphamissense_calibrated_tier = "Native ≥0.564 (<SVI 0.792)"
    else:
        v.alphamissense_calibrated_tier = "Below threshold"


def _is_tert_promoter_driver(v: VariantCandidate) -> bool:
    if v.gene.upper() != "TERT":
        return False
    hgvs = (v.hgvsc or "").lower()
    return ("-124" in hgvs) or ("-146" in hgvs) or ("promoter" in v.consequence.lower()) or (v.somatic_hotspot)


def run_prioritization_pipeline(
    variants: list[VariantCandidate],
    ped: PedigreeInfo,
    hpo_terms: list[str],
    config: PipelineConfig,
    input_schema: str = "VEP",
    sv_candidates: Optional[list[SVCandidate]] = None,
    rna_outliers: Optional[dict[str, dict[str, Optional[float]]]] = None,
) -> PipelineRunResponse:
    """Execute Stages 1-8 calibrated to Germline WES, Germline WGS, Somatic WES, or Somatic WGS."""
    run_id = str(uuid.uuid4())[:8]
    target_genes = _normalize_gene_set(config.target_genes)
    rna_map = rna_outliers or {}
    sv_list = sv_candidates or []

    profile = config.resolved_profile()
    ctx = config.effective_context()
    seq_type = config.effective_seq_type()

    if config.force_mode == PipelineMode.TRIO:
        is_trio = True
    elif config.force_mode == PipelineMode.SINGLETON:
        is_trio = False
    else:
        is_trio = ped.detected if ctx == AnalysisContext.GERMLINE else False
    mode: str = "trio" if is_trio else "singleton"

    min_dp = config.effective_min_dp()
    min_alt_reads = config.effective_min_alt_reads()
    min_gq = config.effective_min_gq()
    somatic_min_dp = config.effective_somatic_min_dp()
    somatic_min_vaf = config.effective_somatic_min_vaf()
    somatic_max_norm_vaf = config.effective_somatic_max_normal_vaf()

    pseudogene_ids = _detect_pseudogene_clusters(variants, window_bp=10, min_snvs=3)

    for v in variants:
        v.gene_of_interest_match = v.gene.upper() in target_genes
        # gnomAD v4.1 LOEUF < 0.60 (or pLI >= 0.90)
        v.constrained_gene = bool(
            (v.loeuf is not None and v.loeuf < config.loeuf_max)
            or (v.pli is not None and v.pli >= config.pli_min)
        )
        _annotate_alphamissense_tier(v, config)

    total_raw = len(variants)
    funnel: list[StageFunnelMetric] = []

    # ------------------------------------------------------------------
    # OUT-OF-SCOPE SEPARATION BEFORE STAGE 1 FUNNEL ACCOUNTING
    # ------------------------------------------------------------------
    in_scope_variants: list[VariantCandidate] = []
    out_of_scope_variants: list[VariantCandidate] = []
    for v in variants:
        is_somatic_call = v.variant_origin == "Somatic"
        if ctx == AnalysisContext.GERMLINE and is_somatic_call:
            v.stage_reached = 0
            v.filter_reasons.append(f"Out-of-Scope: Somatic call excluded under {profile.display_name}")
            out_of_scope_variants.append(v)
        elif ctx == AnalysisContext.SOMATIC and not is_somatic_call and v.variant_origin != "Germline/Somatic":
            # In matched tumor-normal, subtract germline variants; in tumor-only keep for hereditary flag check
            has_matched_normal = v.normal_vaf is not None or any(sg.role == "normal" for sg in v.genotypes.values())
            if has_matched_normal:
                v.stage_reached = 0
                note = "Matched Normal germline subtraction"
                if v.gene.upper() in TSG_CANCER_GENES and v.is_lof:
                    note += " (Hereditary cancer predisposition — review in Germline assay)"
                v.filter_reasons.append(f"Out-of-Scope: {note}")
                out_of_scope_variants.append(v)
            else:
                # Tumor-only: mark somatic screening track and flag suspected germline (~40-65% VAF in hereditary gene)
                if v.proband_ab is not None and 0.38 <= v.proband_ab <= 0.65 and v.gene.upper() in TSG_CANCER_GENES:
                    v.hereditary_germline_flag = True
                    v.phasing_note = "Suspected germline (~50% VAF in tumor-only): confirm in matched normal"
                v.variant_origin = "Somatic"
                in_scope_variants.append(v)
        else:
            in_scope_variants.append(v)

    in_scope_count = len(in_scope_variants)
    out_of_scope_count = len(out_of_scope_variants)
    out_of_scope_label: Optional[str] = None
    if out_of_scope_count > 0:
        if ctx == AnalysisContext.GERMLINE:
            out_of_scope_label = f"{out_of_scope_count} Somatic Out-of-Scope"
        elif ctx == AnalysisContext.SOMATIC:
            out_of_scope_label = f"{out_of_scope_count} Germline Out-of-Scope"
        else:
            out_of_scope_label = f"{out_of_scope_count} Out-of-Scope"

    # ------------------------------------------------------------------
    # STAGE 1: Assay-Calibrated Technical QC & Artifact Filtering
    # ------------------------------------------------------------------
    s1_active = config.is_stage_active(1)
    s1_pass: list[VariantCandidate] = []
    if not s1_active:
        for v in in_scope_variants:
            v.stage_reached = 2
            s1_pass.append(v)
        s1_cutoff_desc = "Stage 1 bypassed (step not selected in active pipeline)"
    else:
        for v in in_scope_variants:
            reasons: list[str] = []
            is_somatic_assay = ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic"

            if is_somatic_assay:
                if v.proband_dp is not None and v.proband_dp < somatic_min_dp:
                    reasons.append(f"Tumor DP {v.proband_dp} < {somatic_min_dp}x ({profile.display_name})")
                if v.normal_dp is not None and v.normal_dp < profile.min_normal_dp:
                    reasons.append(f"Normal DP {v.normal_dp} < {profile.min_normal_dp}x")
                if v.proband_alt_reads is not None and v.proband_alt_reads < min_alt_reads:
                    reasons.append(f"Alt reads AD {v.proband_alt_reads} < {min_alt_reads}")

                # Somatic callers use TLOD & GERMQ instead of diploid GQ
                if v.tlod is not None and v.tlod < config.min_tlod:
                    reasons.append(f"Mutect2 TLOD {v.tlod:.1f} < {config.min_tlod}")
                if v.germq is not None and v.germq < config.min_germq:
                    reasons.append(f"Mutect2 GERMQ {v.germq:.1f} < {config.min_germq}")

                vaf = v.tumor_vaf if v.tumor_vaf is not None else v.proband_ab
                eff_min_vaf = (
                    profile.somatic_ultradeep_vaf
                    if (v.proband_dp is not None and v.proband_dp >= profile.somatic_ultradeep_dp and profile.profile_id == "somatic_wes")
                    else somatic_min_vaf
                )
                if vaf is not None and vaf < eff_min_vaf:
                    reasons.append(f"Tumor VAF {vaf:.3f} < {eff_min_vaf}")
                if v.normal_vaf is not None and v.normal_vaf > somatic_max_norm_vaf:
                    reasons.append(f"Normal VAF {v.normal_vaf:.3f} > {somatic_max_norm_vaf}")
                if config.filter_orientation_artifacts and v.orientation_artifact_flag:
                    reasons.append("Read-orientation artifact (F1R2/F2R1 or FFPE/8-oxoG)")
                if config.filter_pon and v.pon_flag:
                    reasons.append("Panel of Normals (PoN) recurrent artifact")
            else:
                if v.proband_dp is not None and v.proband_dp < min_dp:
                    reasons.append(f"DP {v.proband_dp} < {min_dp}x ({profile.display_name})")
                if v.proband_alt_reads is not None and v.proband_alt_reads < min_alt_reads:
                    reasons.append(f"Alt reads AD {v.proband_alt_reads} < {min_alt_reads}")
                if profile.require_diploid_gq and v.proband_gq is not None and v.proband_gq < min_gq:
                    reasons.append(f"GQ {v.proband_gq} < {min_gq}")

                ab_lo = config.indel_ab_min if v.variant_type == "INDEL" else config.het_ab_min
                ab_hi = config.indel_ab_max if v.variant_type == "INDEL" else config.het_ab_max
                if _is_het(v.proband_gt) and v.proband_ab is not None:
                    if not (ab_lo <= v.proband_ab <= ab_hi):
                        reasons.append(f"Het AB {v.proband_ab:.2f} outside [{ab_lo}, {ab_hi}]")
                elif _is_hom_alt(v.proband_gt) and v.proband_ab is not None:
                    if v.proband_ab < config.hom_ab_min:
                        reasons.append(f"Hom AB {v.proband_ab:.2f} < {config.hom_ab_min}")

                if is_trio:
                    for label, pdp in (("Mother", v.mother_dp), ("Father", v.father_dp)):
                        if pdp is not None and pdp < min_dp:
                            reasons.append(f"{label} DP {pdp} < {min_dp}x")

            if v.mq is not None and v.mq < config.min_mq:
                reasons.append(f"MQ {v.mq:.1f} < {config.min_mq}")
            max_fs = config.max_fs_indel if v.variant_type == "INDEL" else config.max_fs_snv
            if v.fs is not None and v.fs >= max_fs:
                reasons.append(f"FS {v.fs:.1f} >= {max_fs}")
            max_sor = config.max_sor_indel if v.variant_type == "INDEL" else config.max_sor_snv
            if v.sor is not None and v.sor >= max_sor:
                reasons.append(f"SOR {v.sor:.2f} >= {max_sor}")

            if config.mask_giab_low_complexity and seq_type == "WGS" and v.low_complexity_flag:
                reasons.append("Masked GIAB low-complexity / segmental duplication locus")

            if not reasons:
                v.stage_reached = 2
                s1_pass.append(v)
            else:
                v.stage_reached = 1
                v.filter_reasons.extend(reasons)

        s1_cutoff_desc = (
            f"Tumor DP≥{somatic_min_dp}, AD≥{min_alt_reads}, VAF≥{somatic_min_vaf}, Norm VAF≤{somatic_max_norm_vaf}, TLOD≥{config.min_tlod}, PoN/F1R2"
            if ctx == AnalysisContext.SOMATIC
            else f"DP≥{min_dp} ({seq_type.value}), AD≥{min_alt_reads}, GQ≥{min_gq}, AB Het {config.het_ab_min}-{config.het_ab_max} (Indel {config.indel_ab_min}-{config.indel_ab_max}), MQ≥{config.min_mq}"
        )

    funnel.append(
        StageFunnelMetric(
            stage_number=1,
            stage_name=f"Technical QC ({profile.display_name})",
            stage_enabled=s1_active,
            input_count=in_scope_count,
            retained_count=len(s1_pass),
            filtered_count=in_scope_count - len(s1_pass),
            retention_pct=round((len(s1_pass) / in_scope_count * 100) if in_scope_count else 0.0, 1),
            cutoff_summary=s1_cutoff_desc,
            primary_tools="bcftools, Mutect2 TLOD/GERMQ/F1R2" if ctx == AnalysisContext.SOMATIC else "bcftools, SnpSift, VEP/ANNOVAR",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 2: Population Allele Frequency + Founder / Hotspot Whitelists
    # ------------------------------------------------------------------
    s2_active = config.is_stage_active(2)
    s2_pass: list[VariantCandidate] = []
    if not s2_active:
        for v in s1_pass:
            v.track_dominant_pass = True
            v.track_recessive_pass = True
            v.stage_reached = 3
            s2_pass.append(v)
        s2_cutoff_desc = "Stage 2 bypassed (step not selected in active pipeline)"
    else:
        for v in s1_pass:
            af = v.af_popmax if v.af_popmax is not None else 0.0
            nhom = v.nhomalt if v.nhomalt is not None else 0
            gene_u = v.gene.upper()

            if ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic":
                # Flag CHIP genes
                if gene_u in CHIP_GENES or (gene_u == "TP53" and (v.tumor_vaf or v.proband_ab or 1.0) < 0.20):
                    v.chip_flag = True

                # Hotspot whitelist protects true somatic drivers from hard AF exclusion
                is_hotspot = v.somatic_hotspot or bool(v.cosmic_id) or bool(v.oncokb_level) or _is_tert_promoter_driver(v)
                has_matched_normal = v.normal_vaf is not None or any(sg.role == "normal" for sg in v.genotypes.values())
                af_to_check = (v.non_cancer_af_popmax if v.non_cancer_af_popmax is not None else af) if not has_matched_normal else af
                af_limit = config.somatic_germline_af_exclude if has_matched_normal else config.somatic_tumor_only_af_exclude

                if (config.enable_hotspot_whitelist and is_hotspot) or (af_to_check < af_limit):
                    v.track_dominant_pass = af_to_check < config.dom_af_popmax
                    v.track_recessive_pass = True
                    v.stage_reached = 3
                    s2_pass.append(v)
                else:
                    v.filter_reasons.append(
                        f"Somatic Tier IV germline polymorphism excluded (AF={af_to_check:.5f} >= {af_limit})"
                    )
                continue

            # Germline founder / hypomorphic whitelist rescue (e.g. CFTR, HFE, GJB2 + ClinVar P/LP)
            is_clinvar_plp = bool(v.clinvar_sig and "pathogenic" in v.clinvar_sig.lower() and "benign" not in v.clinvar_sig.lower())
            if config.enable_founder_rescue and (gene_u in FOUNDER_HYPOMORPHIC_GENES or is_clinvar_plp) and af <= 0.05:
                v.founder_whitelist_rescue = True

            # Whiffin faf95 support for dominant filtering
            dom_af_metric = v.faf95 if v.faf95 is not None else af
            dom_limit = config.rec_af_popmax if (config.relaxed_af_for_target_genes and v.gene_of_interest_match) else config.dom_af_popmax
            dom_ok = (dom_af_metric < dom_limit) and (nhom <= config.dom_nhomalt_max or (config.relaxed_af_for_target_genes and v.gene_of_interest_match))
            rec_ok = (af < config.rec_af_popmax) and (nhom <= profile.rec_nhomalt_max)

            v.track_dominant_pass = dom_ok
            v.track_recessive_pass = rec_ok or v.founder_whitelist_rescue

            if dom_ok or rec_ok or v.founder_whitelist_rescue:
                v.stage_reached = 3
                s2_pass.append(v)
            else:
                v.filter_reasons.append(
                    f"AF_popmax={af:.5f}, nhomalt={nhom} fails Dom (<{dom_limit}) & Rec (<{config.rec_af_popmax}, nhom≤{profile.rec_nhomalt_max})"
                )

        s2_cutoff_desc = (
            f"Somatic: Paired AF<{config.somatic_germline_af_exclude}, Tumor-Only non-cancer<{config.somatic_tumor_only_af_exclude} + Hotspot/CHIP"
            if ctx == AnalysisContext.SOMATIC
            else f"Dom AF/faf95<{config.dom_af_popmax} | Rec AF<{config.rec_af_popmax}, nhom≤{profile.rec_nhomalt_max} + Founder Rescue"
        )

    funnel.append(
        StageFunnelMetric(
            stage_number=2,
            stage_name="Population AF (gnomAD v4.1 + Whitelists)",
            stage_enabled=s2_active,
            input_count=len(s1_pass),
            retained_count=len(s2_pass),
            filtered_count=len(s1_pass) - len(s2_pass),
            retention_pct=round((len(s2_pass) / len(s1_pass) * 100) if s1_pass else 0.0, 1),
            cutoff_summary=s2_cutoff_desc,
            primary_tools="slivar, gnomAD v4.1 (genomes + exomes)",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 3: Transcript Consequence (MANE) & Evolutionary Conservation
    # ------------------------------------------------------------------
    s3_active = config.is_stage_active(3)
    s3_pass: list[VariantCandidate] = []
    if not s3_active:
        for v in s2_pass:
            v.stage_reached = 4
            s3_pass.append(v)
        s3_cutoff_desc = "Stage 3 bypassed (step not selected in active pipeline)"
    else:
        for v in s2_pass:
            cons_tokens = set(re.split(r"[&,;]+", v.consequence))
            coding_hit = (v.impact in {"HIGH", "MODERATE"}) or bool(cons_tokens & (HIGH_IMPACT_SO | MODERATE_IMPACT_SO))
            splice_rescue = v.spliceai_max is not None and v.spliceai_max >= config.spliceai_sensitivity

            if seq_type == "WGS":
                conserved_noncoding = config.enable_conservation_filter and (
                    (v.phylop100 is not None and v.phylop100 > config.noncoding_phylop_min)
                    or (v.gerp_rs is not None and v.gerp_rs > config.noncoding_gerp_min)
                    or (v.gnocchi_score is not None and v.gnocchi_score >= 3.0)
                )
                somatic_noncoding_driver = ctx == AnalysisContext.SOMATIC and (
                    _is_tert_promoter_driver(v) or v.somatic_hotspot or bool(v.cosmic_id)
                )
                passes_s3 = coding_hit or splice_rescue or conserved_noncoding or somatic_noncoding_driver
            else:
                # WES focuses on coding + near-splice/SpliceAI
                passes_s3 = coding_hit or splice_rescue

            if passes_s3:
                v.stage_reached = 4
                s3_pass.append(v)
            else:
                v.filter_reasons.append(
                    f"Low impact ({v.impact}/{v.consequence}) without MANE coding, SpliceAI≥{config.spliceai_sensitivity}, or WGS PhyloP>{config.noncoding_phylop_min}"
                )

        s3_cutoff_desc = (
            f"MANE Select/Plus Clinical; HIGH/MODERATE; Non-coding PhyloP>{config.noncoding_phylop_min} / TERT promoter"
            if seq_type == "WGS"
            else "MANE Select/Plus Clinical; HIGH/MODERATE SO + SpliceAI near-splice rescue"
        )

    funnel.append(
        StageFunnelMetric(
            stage_number=3,
            stage_name="MANE Transcript & Conservation",
            stage_enabled=s3_active,
            input_count=len(s2_pass),
            retained_count=len(s3_pass),
            filtered_count=len(s2_pass) - len(s3_pass),
            retention_pct=round((len(s3_pass) / len(s2_pass) * 100) if s2_pass else 0.0, 1),
            cutoff_summary=s3_cutoff_desc,
            primary_tools="Ensembl VEP (--mane), bcftools +split-vep, PhyloP100way",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 4: ClinGen-Calibrated In Silico, SpliceAI & gnomAD v4.1 Constraint
    # ------------------------------------------------------------------
    s4_active = config.is_stage_active(4)
    s4_pass: list[VariantCandidate] = []
    if not s4_active or not config.enable_insilico_filter:
        for v in s3_pass:
            v.stage_reached = 5
            s4_pass.append(v)
        s4_cutoff_desc = (
            "Stage 4 bypassed (step not selected in active pipeline)"
            if not s4_active
            else "In-silico metric filter disabled; all Stage 3 candidates retained"
        )
    else:
        for v in s3_pass:
            if v.is_lof or v.somatic_hotspot or v.oncokb_level or _is_tert_promoter_driver(v):
                v.stage_reached = 5
                s4_pass.append(v)
                continue

            splice_thresh = config.spliceai_strict if (seq_type == "WGS" and v.impact == "MODIFIER" and not v.gene_of_interest_match and (v.phylop100 or 0) <= config.noncoding_phylop_min) else config.spliceai_sensitivity
            splice_hit = v.spliceai_max is not None and v.spliceai_max >= splice_thresh
            missense_hit = (
                (v.revel is not None and v.revel >= config.revel_supporting)
                or (v.alphamissense is not None and v.alphamissense >= config.alphamissense_min)
                or (v.cadd is not None and v.cadd >= config.cadd_min)
            )
            clinvar_rescue = bool(v.clinvar_sig and "pathogenic" in v.clinvar_sig.lower() and "benign" not in v.clinvar_sig.lower())
            target_rescue = v.gene_of_interest_match and (
                (v.revel is not None and v.revel >= 0.50)
                or (v.cadd is not None and v.cadd >= 15.0)
                or splice_hit
            )
            # Somatic variants (including VUS/Tier III) are never discarded solely by germline constraint/missense predictors
            somatic_keep = ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic"
            wgs_noncoding_conserved = seq_type == "WGS" and v.impact == "MODIFIER" and (
                (v.phylop100 is not None and v.phylop100 > config.noncoding_phylop_min)
                or (v.gnocchi_score is not None and v.gnocchi_score >= 3.0)
            )

            if missense_hit or splice_hit or clinvar_rescue or target_rescue or somatic_keep or wgs_noncoding_conserved:
                v.stage_reached = 5
                s4_pass.append(v)
            else:
                v.filter_reasons.append(
                    f"In silico below ClinGen thresholds (REVEL={v.revel}, AM={v.alphamissense}, CADD={v.cadd}, SpliceAI={v.spliceai_max})"
                )

        s4_cutoff_desc = f"REVEL≥{config.revel_supporting} | AM SVI≥{config.alphamissense_svi_supporting} (nat≥{config.alphamissense_min}) | SpliceAI≥{config.spliceai_sensitivity} | LOEUF<{config.loeuf_max} (AD only)"

    funnel.append(
        StageFunnelMetric(
            stage_number=4,
            stage_name="In Silico, SpliceAI & v4.1 Constraint",
            stage_enabled=s4_active,
            input_count=len(s3_pass),
            retained_count=len(s4_pass),
            filtered_count=len(s3_pass) - len(s4_pass),
            retention_pct=round((len(s4_pass) / len(s3_pass) * 100) if s3_pass else 0.0, 1),
            cutoff_summary=s4_cutoff_desc,
            primary_tools="REVEL, AlphaMissense, SpliceAI, LOFTEE, gnomAD v4.1",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 5: Inheritance / Phasing (Germline) & Clonal CCF / LOH (Somatic)
    # ------------------------------------------------------------------
    s5_active = config.is_stage_active(5)
    s5_pass: list[VariantCandidate] = []
    if not s5_active:
        for v in s4_pass:
            if ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic":
                v.primary_inheritance = "SOMATIC_UNFILTERED"
                v.inheritance_tracks = ["SOMATIC_UNFILTERED"]
            else:
                v.primary_inheritance = "UNFILTERED_STAGE5"
                v.inheritance_tracks = ["UNFILTERED_STAGE5"]
            v.stage_reached = 6
            s5_pass.append(v)
        s5_cutoff_desc = "Stage 5 bypassed (step not selected in active pipeline)"
    else:
        gene_hets_s4: dict[str, list[VariantCandidate]] = defaultdict(list)
        for v in s4_pass:
            if ctx == AnalysisContext.GERMLINE and _is_het(v.proband_gt) and v.track_recessive_pass:
                gene_hets_s4[v.gene.upper()].append(v)

        comphet_genes: set[str] = set()
        if is_trio:
            for gene_k, hets in gene_hets_s4.items():
                has_mat_only = any(_is_het(h.mother_gt) and _is_hom_ref(h.father_gt) for h in hets)
                has_pat_only = any(_is_hom_ref(h.mother_gt) and _is_het(h.father_gt) for h in hets)
                if has_mat_only and has_pat_only:
                    comphet_genes.add(gene_k)

        potential_comphet_genes = {g for g, hets in gene_hets_s4.items() if len(hets) >= 2}

        for v in s4_pass:
            if ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic":
                vaf = v.tumor_vaf if v.tumor_vaf is not None else v.proband_ab
                # Estimate Cancer Cell Fraction (CCF) under diploid tumor purity model: VAF = (purity * CCF) / 2
                purity = config.estimated_tumor_purity
                if vaf is not None:
                    est_ccf = min(1.0, round((2.0 * vaf) / max(purity, 0.1), 2))
                    v.ccf_estimate = est_ccf
                    v.clonality_label = "Clonal (Truncal)" if est_ccf >= 0.75 else "Subclonal"
                if (vaf is not None and vaf >= 0.60 and v.gene.upper() in TSG_CANCER_GENES) or v.loh_flag:
                    v.loh_flag = True

                has_matched_normal = v.normal_vaf is not None or any(sg.role == "normal" for sg in v.genotypes.values())
                if has_matched_normal:
                    tag = "SOMATIC_PAIRED_CLONAL" if (v.clonality_label == "Clonal (Truncal)") else "SOMATIC_PAIRED_SUBCLONAL"
                else:
                    tag = "SOMATIC_TUMOR_ONLY"

                v.inheritance_tracks = [tag]
                v.primary_inheritance = tag
                notes_parts = []
                if vaf is not None:
                    notes_parts.append(f"VAF={vaf:.2f}")
                if v.ccf_estimate is not None:
                    notes_parts.append(f"CCF≈{v.ccf_estimate:.2f} ({v.clonality_label})")
                if v.loh_flag:
                    notes_parts.append("2-Hit TSG LOH")
                if v.chip_flag:
                    notes_parts.append("CHIP warning")
                if v.hereditary_germline_flag:
                    notes_parts.append("Orthogonal normal check (Germline VAF ~0.5)")
                v.phasing_note = " | ".join(notes_parts) if notes_parts else None
                v.stage_reached = 6
                s5_pass.append(v)
                continue

            if is_trio:
                tracks: list[str] = []
                if (
                    _is_het(v.proband_gt)
                    and _is_hom_ref(v.mother_gt)
                    and _is_hom_ref(v.father_gt)
                    and v.track_dominant_pass
                ):
                    mat_ab_ok = v.mother_ab is None or v.mother_ab <= config.parent_ref_ab_max
                    pat_ab_ok = v.father_ab is None or v.father_ab <= config.parent_ref_ab_max
                    mat_ad_ok = v.mother_alt_reads is None or v.mother_alt_reads <= config.parent_max_alt_reads
                    pat_ad_ok = v.father_alt_reads is None or v.father_alt_reads <= config.parent_max_alt_reads
                    if mat_ab_ok and pat_ab_ok and mat_ad_ok and pat_ad_ok:
                        tracks.append("X_LINKED_DENOVO" if _is_chr_x(v.chrom) else "DE_NOVO")
                    else:
                        v.filter_reasons.append(
                            f"Parental mosaic/artifact (Mat AB={v.mother_ab}/AD={v.mother_alt_reads}, Pat AB={v.father_ab}/AD={v.father_alt_reads}; limit AB≤{config.parent_ref_ab_max}, AD≤{config.parent_max_alt_reads})"
                        )

                if (
                    _is_hom_alt(v.proband_gt)
                    and _is_het(v.mother_gt)
                    and _is_het(v.father_gt)
                    and v.track_recessive_pass
                    and not _is_chr_x(v.chrom)
                ):
                    tracks.append("AR_HOM")

                if (
                    v.gene.upper() in comphet_genes
                    and _is_het(v.proband_gt)
                    and v.track_recessive_pass
                    and (
                        (_is_het(v.mother_gt) and _is_hom_ref(v.father_gt))
                        or (_is_hom_ref(v.mother_gt) and _is_het(v.father_gt))
                    )
                ):
                    tracks.append("AR_COMP_HET")
                    v.phasing_note = (
                        "Trans phased via Trio (Maternal)" if _is_het(v.mother_gt) else "Trans phased via Trio (Paternal)"
                    )

                if (
                    _is_chr_x(v.chrom)
                    and _is_hom_alt(v.proband_gt)
                    and _is_het(v.mother_gt)
                    and _is_hom_ref(v.father_gt)
                    and v.track_recessive_pass
                ):
                    tracks.append("X_LINKED_REC")

                if tracks:
                    v.inheritance_tracks = tracks
                    v.primary_inheritance = tracks[0]
                    v.stage_reached = 6
                    s5_pass.append(v)
                elif not any("Parental mosaic" in r for r in v.filter_reasons):
                    v.filter_reasons.append(
                        f"Does not segregate as De Novo, AR Hom, AR Comp-Het (trans), or X-Linked (GTs: P={v.proband_gt}, M={v.mother_gt}, F={v.father_gt})"
                    )
            else:
                tracks = []
                af = v.af_popmax if v.af_popmax is not None else 0.0
                ac = v.ac_gnomad if v.ac_gnomad is not None else 0

                ultra_rare = (af < config.singleton_dom_af_max and ac <= config.singleton_dom_ac_max) or (
                    config.relaxed_af_for_target_genes and v.gene_of_interest_match and v.track_dominant_pass
                )
                dom_gene_context = (
                    v.constrained_gene
                    or (v.gene.upper() in KNOWN_AD_GENES)
                    or (v.gene.upper() in TSG_CANCER_GENES)
                    or (v.omim_inheritance is not None and "AD" in v.omim_inheritance.upper())
                    or v.gene_of_interest_match
                    or (v.clinvar_sig is not None and "pathogenic" in v.clinvar_sig.lower())
                )
                if _is_het(v.proband_gt) and ultra_rare and dom_gene_context:
                    tracks.append("SINGLETON_DOM_PROXY")

                if _is_hom_alt(v.proband_gt) and v.track_recessive_pass:
                    tracks.append("X_LINKED_HEMI" if _is_chr_x(v.chrom) else "SINGLETON_HOM_REC")

                if v.gene.upper() in potential_comphet_genes and _is_het(v.proband_gt) and v.track_recessive_pass:
                    tracks.append("SINGLETON_POTENTIAL_COMP_HET")
                    v.phasing_note = (
                        "Unphased (WGS WhatsHap intronic phase blocks)"
                        if seq_type == "WGS"
                        else "Unphased (WES exon-limited ≤300bp; run WhatsHap/parents)"
                    )

                if tracks:
                    v.inheritance_tracks = tracks
                    v.primary_inheritance = tracks[0]
                    v.stage_reached = 6
                    s5_pass.append(v)
                else:
                    v.filter_reasons.append(
                        f"Singleton inheritance filter: not ultra-rare Dom proxy (AF={af:.6f}, AC={ac}), Hom/Hemi, or ≥2-het gene"
                    )

        s5_cutoff_desc = (
            "Matched Normal subtraction; CCF (clonal vs subclonal); Knudson 2-hit TSG LOH; Tumor-only hereditary flag"
            if ctx == AnalysisContext.SOMATIC
            else (
                f"Trio De Novo (Parent AB≤{config.parent_ref_ab_max}, AD≤{config.parent_max_alt_reads}), AR Hom, Trans Comp-Het, X-Linked"
                if is_trio
                else f"Singleton Dom Proxy (AF<{config.singleton_dom_af_max}), Hom/Hemi, Comp-Het ({'WGS multi-kb' if seq_type=='WGS' else 'WES exon'} WhatsHap)"
            )
        )

    funnel.append(
        StageFunnelMetric(
            stage_number=5,
            stage_name=(
                "Clonal CCF & Tumor-Normal Pairing"
                if ctx == AnalysisContext.SOMATIC
                else ("5A: Trio Segregation Engine" if is_trio else "5B: Singleton Zygosity & Phasing")
            ),
            stage_enabled=s5_active,
            input_count=len(s4_pass),
            retained_count=len(s5_pass),
            filtered_count=len(s4_pass) - len(s5_pass),
            retention_pct=round((len(s5_pass) / len(s4_pass) * 100) if s4_pass else 0.0, 1),
            cutoff_summary=s5_cutoff_desc,
            primary_tools="Tumor-Normal + CCF/LOH" if ctx == AnalysisContext.SOMATIC else ("slivar (.PED)" if is_trio else "slivar + WhatsHap"),
        )
    )

    # ------------------------------------------------------------------
    # STAGE 8 PRE-ENRICHMENT (DROP RNA-seq)
    # ------------------------------------------------------------------
    s8_active = config.is_stage_active(8)
    if s8_active and config.enable_rna_validation:
        for v in s5_pass:
            rna = rna_map.get(v.gene.upper())
            if rna:
                v.rna_z_score = rna.get("z_score")
                v.rna_dpsi = rna.get("dpsi")
                v.rna_fdr = rna.get("fdr")
                fdr_ok = v.rna_fdr is not None and v.rna_fdr < config.rna_fdr_max
                z_ok = v.rna_z_score is not None and abs(v.rna_z_score) > config.rna_z_min
                dpsi_ok = v.rna_dpsi is not None and abs(v.rna_dpsi) >= config.rna_dpsi_min
                if fdr_ok and (z_ok or dpsi_ok):
                    v.ps3_upgraded = True
                    if (z_ok and dpsi_ok) or (v.rna_dpsi is not None and abs(v.rna_dpsi) >= 0.40):
                        v.ps3_strength = "PS3_Strong"
                    else:
                        v.ps3_strength = "PS3_Moderate"

    # ------------------------------------------------------------------
    # STAGE 6: Phenotype / Biomarker Ranking + ClinGen ACMG / Dual-Axis Somatic Tier I-IV
    # ------------------------------------------------------------------
    s6_active = config.is_stage_active(6)
    s6_pass: list[VariantCandidate] = []
    for v in s5_pass:
        exo, matched_hpos = _compute_exomiser_and_hpo(v, hpo_terms)
        v.exomiser_score = exo
        v.hpo_matched_terms = matched_hpos

        pts, cls, tier_id, prob, crit, notes = _score_acmg_clingen(v, config, is_trio=is_trio)
        v.acmg_points = pts
        v.acmg_class = cls
        v.acmg_tier_id = tier_id
        v.acmg_posterior_prob = prob
        v.acmg_criteria = crit
        v.acmg_independence_notes = notes

        if ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic":
            st_id, st_lbl, onco, v_pts, v_crit = _score_somatic_amp_vicc(v, config)
            v.somatic_tier_id = st_id
            v.somatic_tier_label = st_lbl
            v.somatic_oncogenicity = onco
            v.vicc_points = v_pts
            v.vicc_criteria = v_crit
            v.unified_tier_id = f"{st_id} ({onco})"
        else:
            germline_tier_map = {
                "Class 5 (Pathogenic)": "Class 5 / Tier I (Pathogenic)",
                "Class 4 (Likely Pathogenic)": "Class 4 / Tier II (Likely Pathogenic)",
                "Class 3 (VUS)": "Class 3 / Tier III (VUS)",
                "Class 2 (Likely Benign)": "Class 2 / Tier IV (Likely Benign)",
                "Class 1 (Benign)": "Class 1 / Tier IV (Benign)",
            }
            v.unified_tier_id = germline_tier_map.get(tier_id, tier_id)

        acmg_norm = max(0.0, min(1.0, (pts + 4) / 18.0))
        tier_boost = 0.25 if v.somatic_tier_id in {"Tier IA", "Tier IB"} else (0.14 if v.somatic_tier_id in {"Tier IIC", "Tier IID"} else 0.0)
        gene_bonus = (
            config.gene_priority_bonus
            if (v.gene_of_interest_match and config.gene_optimization_mode != GeneOptimizationMode.OFF)
            else 0.0
        )
        v.composite_rank_score = round(0.50 * exo + 0.50 * acmg_norm + tier_boost + gene_bonus, 4)

    s5_sorted_exo = sorted(s5_pass, key=lambda x: x.exomiser_score or 0.0, reverse=True)
    for rank_idx, v in enumerate(s5_sorted_exo, start=1):
        v.exomiser_rank = rank_idx

    if not s6_active:
        for v in s5_pass:
            v.stage_reached = 7
            s6_pass.append(v)
        s6_cutoff_desc = "Stage 6 bypassed (annotations computed; step filtering disabled)"
    else:
        for v in s5_pass:
            is_tier_iv = v.somatic_tier_id == "Tier IV" and (ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic")
            if config.discard_benign_acmg and ((v.acmg_points <= -1 and not v.somatic_tier_id) or is_tier_iv) and not (
                v.gene_of_interest_match and config.gene_optimization_mode == GeneOptimizationMode.FILTER_ONLY
            ):
                v.filter_reasons.append(f"Classified as {v.unified_tier_id} (ACMG {v.acmg_points} pts)")
                continue

            if config.gene_optimization_mode == GeneOptimizationMode.FILTER_ONLY and target_genes and not v.gene_of_interest_match:
                v.filter_reasons.append("Excluded by Gene-of-Interest filter_only mode")
                continue

            exo_ok = (v.exomiser_score or 0.0) >= config.exomiser_score_min or (v.exomiser_rank is not None and v.exomiser_rank <= config.exomiser_top_n)
            acmg_plp = v.acmg_points >= 6
            somatic_actionable = v.somatic_tier_id in {"Tier IA", "Tier IB", "Tier IIC", "Tier IID", "Tier III"} and (ctx == AnalysisContext.SOMATIC or v.variant_origin == "Somatic")
            high_vus = v.acmg_points >= config.acmg_min_points_keep and (
                (v.exomiser_score or 0.0) >= 0.85 or v.primary_inheritance in {"DE_NOVO", "X_LINKED_DENOVO"} or v.constrained_gene or v.gene_of_interest_match
            )

            if acmg_plp or exo_ok or high_vus or somatic_actionable:
                v.stage_reached = 7
                s6_pass.append(v)
            else:
                v.filter_reasons.append(
                    f"Below Stage 6 cutoffs (Exomiser={v.exomiser_score}, Rank={v.exomiser_rank}, ACMG={v.acmg_points} pts)"
                )

        s6_cutoff_desc = (
            "OncoKB/COSMIC + VICC Oncogenicity (≥10 Onc, 6–9 Likely) + AMP Tiers I–IV"
            if ctx == AnalysisContext.SOMATIC
            else f"Exomiser≥{config.exomiser_score_min} + Tavtigian Class 1–5 (PP5 removed, PM2+1) | Gene Opt={config.gene_optimization_mode.value}"
        )

    funnel.append(
        StageFunnelMetric(
            stage_number=6,
            stage_name=(
                "Biomarker, VICC Oncogenicity & AMP Tier I–IV"
                if ctx == AnalysisContext.SOMATIC
                else "Exomiser HPO & ClinGen ACMG Class 1–5"
            ),
            stage_enabled=s6_active,
            input_count=len(s5_pass),
            retained_count=len(s6_pass),
            filtered_count=len(s5_pass) - len(s6_pass),
            retention_pct=round((len(s6_pass) / len(s5_pass) * 100) if s5_pass else 0.0, 1),
            cutoff_summary=s6_cutoff_desc,
            primary_tools="OncoKB, CIViC, VICC, AMP/ASCO/CAP" if ctx == AnalysisContext.SOMATIC else "Exomiser v14+, AutoPVS1, ClinGen SVI",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 7: Parallel SV/CNV Integration & Automated Visual/Lab QC
    # ------------------------------------------------------------------
    s7_active = config.is_stage_active(7)
    s7_pass: list[VariantCandidate] = []
    filtered_svs: list[SVCandidate] = []

    if not s7_active:
        for v in s6_pass:
            v.stage_reached = 8
            v.passed_pipeline = True
            s7_pass.append(v)
        s7_cutoff_desc = "Stage 7 bypassed (step not selected in active pipeline)"
    else:
        for v in s6_pass:
            if config.enable_sanger_qc:
                if v.variant_id in pseudogene_ids:
                    v.pseudogene_cluster_flag = True

                sanger_reasons: list[str] = []
                if v.proband_dp is not None and v.proband_dp < config.sanger_dp_threshold:
                    sanger_reasons.append(f"DP {v.proband_dp} < {config.sanger_dp_threshold}x")
                if v.variant_origin != "Somatic" and _is_het(v.proband_gt) and v.proband_ab is not None and v.proband_ab < config.sanger_ab_threshold:
                    sanger_reasons.append(f"AB {v.proband_ab:.2f} < {config.sanger_ab_threshold}")
                indel_len = max(len(v.ref), len(v.alt)) - 1
                if v.variant_type == "INDEL" and indel_len > config.sanger_indel_bp:
                    sanger_reasons.append(f"Indel {indel_len} bp > {config.sanger_indel_bp} bp")
                if v.pseudogene_cluster_flag:
                    sanger_reasons.append("Homology/Pseudogene cluster (>3 SNVs/10bp)")

                v.sanger_reasons = sanger_reasons
                v.sanger_required = len(sanger_reasons) > 0

                if v.pseudogene_cluster_flag or v.read_end_bias_flag:
                    igv_flags = []
                    if v.pseudogene_cluster_flag:
                        igv_flags.append("pseudogene cluster (>3 SNVs/10bp)")
                    if v.read_end_bias_flag:
                        igv_flags.append("read-end clustering (<5 bp)")
                    v.filter_reasons.append(f"Failed IGV QC: {' + '.join(igv_flags)}")
                    continue

            v.stage_reached = 8
            v.passed_pipeline = True
            s7_pass.append(v)

        if config.enable_sv_integration:
            for sv in sv_list:
                sv_gene_match = any(g.upper() in target_genes for g in sv.genes)
                sv.gene_of_interest_match = sv_gene_match
                passes_sv = (
                    sv.size_bp >= config.sv_min_size_bp
                    and sv.gnomad_sv_af < config.sv_gnomad_af_max
                    and sv.annotsv_class >= config.sv_min_annotsv_class
                )
                sv.passed_stage7 = passes_sv
                if passes_sv or sv_gene_match:
                    filtered_svs.append(sv)

        s7_cutoff_desc = f"AnnotSV Class≥{config.sv_min_annotsv_class} | No pseudogene/end-bias | Orthogonal QC if DP<{config.sanger_dp_threshold} or AB<{config.sanger_ab_threshold}"

    funnel.append(
        StageFunnelMetric(
            stage_number=7,
            stage_name="SV/CNV Integration & Visual/Lab QC",
            stage_enabled=s7_active,
            input_count=len(s6_pass),
            retained_count=len(s7_pass),
            filtered_count=len(s6_pass) - len(s7_pass),
            retention_pct=round((len(s7_pass) / len(s6_pass) * 100) if s6_pass else 0.0, 1),
            cutoff_summary=s7_cutoff_desc,
            primary_tools="AnnotSV, igv-reports, Samplot",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 8: Multi-Omic & Functional Validation
    # ------------------------------------------------------------------
    if s8_active:
        for v in s7_pass:
            if v.acmg_class == "VUS" and (v.primary_inheritance in {"DE_NOVO", "X_LINKED_DENOVO"} or v.constrained_gene) and not v.ps3_upgraded:
                v.genematcher_eligible = True
        s8_cutoff_desc = f"OUTRIDER |Z|>{config.rna_z_min} or FRASER |ΔΨ|≥{config.rna_dpsi_min} (FDR<{config.rna_fdr_max}) -> PS3/PVS1_RNA | GeneMatcher"
    else:
        s8_cutoff_desc = "Stage 8 bypassed (step not selected in active pipeline)"

    funnel.append(
        StageFunnelMetric(
            stage_number=8,
            stage_name="Multi-Omic Functional Validation (DROP)",
            stage_enabled=s8_active,
            input_count=len(s7_pass),
            retained_count=len(s7_pass),
            filtered_count=0,
            retention_pct=100.0 if s7_pass else 0.0,
            cutoff_summary=s8_cutoff_desc,
            primary_tools="DROP (OUTRIDER + FRASER), GeneMatcher",
        )
    )

    if config.gene_optimization_mode == GeneOptimizationMode.PANEL_PLUS_NOVEL and target_genes:
        s7_pass.sort(key=lambda x: (1 if x.gene_of_interest_match else 0, x.composite_rank_score, x.acmg_points), reverse=True)
    else:
        s7_pass.sort(key=lambda x: (x.composite_rank_score, x.acmg_points, x.exomiser_score or 0.0), reverse=True)

    # Gene-level summary
    by_gene: dict[str, list[VariantCandidate]] = defaultdict(list)
    for v in s7_pass:
        by_gene[v.gene].append(v)

    acmg_order = {"Pathogenic": 5, "Likely Pathogenic": 4, "VUS": 3, "Likely Benign": 2, "Benign": 1}
    gene_summaries: list[GeneSummary] = []
    for g, gvars in by_gene.items():
        best_v = max(gvars, key=lambda x: (acmg_order.get(x.acmg_class, 0), x.acmg_points, x.composite_rank_score))
        gene_summaries.append(
            GeneSummary(
                gene=g,
                variant_count=len(gvars),
                best_acmg_class=best_v.acmg_class,
                best_tier_id=best_v.unified_tier_id,
                max_acmg_points=max(x.acmg_points for x in gvars),
                max_exomiser=max((x.exomiser_score or 0.0) for x in gvars),
                loeuf=best_v.loeuf,
                pli=best_v.pli,
                inheritance_modes=sorted({x.primary_inheritance for x in gvars}),
                origins=sorted({x.variant_origin for x in gvars}),
                gene_of_interest=any(x.gene_of_interest_match for x in gvars),
                rna_validated=any(x.ps3_upgraded for x in gvars),
            )
        )
    gene_summaries.sort(key=lambda g: (1 if g.gene_of_interest else 0, g.max_acmg_points, g.max_exomiser), reverse=True)

    filtered_sample = [v for v in in_scope_variants if not v.passed_pipeline][:50]
    out_of_scope_sample = out_of_scope_variants[:50]
    sv_prioritized_count = sum(1 for sv in filtered_svs if sv.passed_stage7)

    # Somatic WGS/WES Genome-Wide Biomarker Signature Summary (TMB / MSI / HRD)
    somatic_hits = [v for v in s7_pass if v.variant_origin == "Somatic"]
    mmr_altered = sorted({v.gene for v in s7_pass if v.gene.upper() in MMR_GENES})
    hrd_altered = sorted({v.gene for v in (s7_pass + out_of_scope_variants) if v.gene.upper() in HRD_GENES and (v.is_lof or v.acmg_points >= 6)})
    somatic_signatures = {
        "somatic_driver_burden": len(somatic_hits),
        "msi_mmr_genes": mmr_altered,
        "msi_status": "MSI-Suspected (MMR Altered)" if mmr_altered else "MSS / No MMR Driver",
        "hrd_genes": hrd_altered,
        "hrd_status": f"HRD-Suspected ({', '.join(hrd_altered)})" if hrd_altered else "HR-Proficient (No BRCA/HRR Hit)",
        "chip_flagged_genes": sorted({v.gene for v in s7_pass if v.chip_flag}),
    }

    visualizations_catalog = [
        VisualizationDescriptor(
            chart_id="stage_funnel",
            title="8-Stage Variant Attrition & Filtering Funnel",
            subtitle=f"Step-down calibrated for {profile.display_name} across Technical QC, AF, MANE, In Silico, Segregation & Classification",
            clinical_insight="Quantifies diagnostic noise removal across assay-calibrated stages and verifies attrition balance.",
        ),
        VisualizationDescriptor(
            chart_id="acmg_exomiser_quadrant",
            title="ClinGen ACMG / VICC Points vs. Phenotype & Biomarker Priority",
            subtitle="Decision quadrants separating Class 5/4 (Pathogenic/LP) or Tier I–II hits from VUS and filtered background",
            clinical_insight="Pinpoints top diagnostic and actionable candidates and highlights Gene-of-Interest hits.",
        ),
        VisualizationDescriptor(
            chart_id="af_constraint_landscape",
            title="Population AF_popmax vs. Gene Constraint (gnomAD v4.1 LOEUF)",
            subtitle="Track A (<1e-4) & Track B (<1e-2) vs. updated gnomAD v4.1 haploinsufficiency boundary (LOEUF < 0.60)",
            clinical_insight="Visualizes rare-variant constraint separation and confirms AR / Somatic variants are not dropped by LOEUF.",
        ),
        VisualizationDescriptor(
            chart_id="insilico_heatmap",
            title="ClinGen In-Silico Consensus & Multi-Evidence Heatmap",
            subtitle="REVEL, AlphaMissense, CADD, SpliceAI, PhyloP, 1-LOEUF & Exomiser across top candidates",
            clinical_insight="Displays predictor concordance (Pejaver 2022 / Bergquist 2024 calibrated tiers) alongside constraint and phenotype scores.",
        ),
        VisualizationDescriptor(
            chart_id="genotype_ab_qc",
            title="Genotype QC: Allele Balance / Tumor VAF vs. Read Depth (DP)",
            subtitle="Germline Het (0.25–0.75) / Hom (≥0.85), Somatic VAF (≥0.05), vs. Parental Ref (≤0.02)",
            clinical_insight="Exposes low-level parental mosaicism (>0.02), subclonal somatic VAFs, and low-depth calls needing orthogonal QC.",
        ),
        VisualizationDescriptor(
            chart_id="genome_architecture",
            title="Genomic Architecture & Chromosome Candidate Map",
            subtitle="Chromosomal distribution (chr1–chrX) colored by ACMG Class / Somatic Tier",
            clinical_insight="Highlights compound-het pairs co-localizing in the same gene, X-linked loci, and oncogenic hotspots.",
        ),
        VisualizationDescriptor(
            chart_id="multiomic_rna_volcano",
            title="Stage 8 Multi-Omic RNA-seq Rescue (OUTRIDER |Z| & FRASER ΔΨ)",
            subtitle="Expression outlier Z-score vs. aberrant splicing ΔΨ for PS3 / PVS1_RNA evidence",
            clinical_insight="Demonstrates how deep-intronic SpliceAI VUS candidates achieve functional RNA refinement (Walker 2023 / Brnich 2019).",
        ),
        VisualizationDescriptor(
            chart_id="composite_summary",
            title="Publication Quality 6-Panel Master Summary Figure",
            subtitle="Unified multi-panel layout (PNG / Vector PDF / Lossless TIFF) for clinical boards & manuscripts",
            clinical_insight="Combines funnel, priority quadrant, AF-LOEUF landscape, QC scatter, in-silico heatmap, and genomic distribution.",
        ),
    ]

    summary_stats = {
        "assay_profile": profile.profile_id,
        "assay_display_name": profile.display_name,
        "pathogenic_count": sum(1 for v in s7_pass if v.acmg_class == "Pathogenic"),
        "likely_pathogenic_count": sum(1 for v in s7_pass if v.acmg_class == "Likely Pathogenic"),
        "vus_count": sum(1 for v in s7_pass if v.acmg_class == "VUS"),
        "germline_count": sum(1 for v in s7_pass if v.variant_origin == "Germline"),
        "somatic_count": sum(1 for v in s7_pass if v.variant_origin == "Somatic"),
        "tier_1_count": sum(1 for v in s7_pass if v.somatic_tier_id in {"Tier IA", "Tier IB"}),
        "tier_2_count": sum(1 for v in s7_pass if v.somatic_tier_id in {"Tier IIC", "Tier IID"}),
        "target_gene_hits": sum(1 for v in s7_pass if v.gene_of_interest_match),
        "sanger_required_count": sum(1 for v in s7_pass if v.sanger_required),
        "rna_ps3_upgraded_count": sum(1 for v in s7_pass if v.ps3_upgraded),
        "sv_stage7_count": sv_prioritized_count,
        "in_scope_count": in_scope_count,
        "out_of_scope_count": out_of_scope_count,
        "out_of_scope_label": out_of_scope_label,
        "somatic_signatures": somatic_signatures,
        "inheritance_breakdown": dict(
            sorted(
                {
                    k: sum(1 for v in s7_pass if v.primary_inheritance == k)
                    for k in {v.primary_inheritance for v in s7_pass}
                }.items()
            )
        ),
    }

    return PipelineRunResponse(
        run_id=run_id,
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
        mode=mode,  # type: ignore[arg-type]
        assay_profile=profile.profile_id,
        assay_display_name=profile.display_name,
        assay_benchmark_summary=profile.benchmark_summary,
        analysis_context=ctx,
        input_schema=input_schema if input_schema in {"VEP", "ANNOVAR", "HYBRID"} else "VEP",  # type: ignore[arg-type]
        active_stages=sorted({s for s in config.active_stages if 1 <= s <= 8}) or [1, 2, 3, 4, 5, 6, 7, 8],
        total_raw_variants=total_raw,
        in_scope_variants_count=in_scope_count,
        out_of_scope_count=out_of_scope_count,
        out_of_scope_label=out_of_scope_label,
        prioritized_count=len(s7_pass),
        sv_prioritized_count=sv_prioritized_count,
        pedigree=ped,
        hpo_terms=hpo_terms,
        config=config,
        stage_funnel=funnel,
        candidates=s7_pass,
        filtered_variants_sample=filtered_sample,
        out_of_scope_sample=out_of_scope_sample,
        sv_candidates=filtered_svs,
        gene_summary=gene_summaries,
        visualizations_catalog=visualizations_catalog,
        summary_stats=summary_stats,
    )
