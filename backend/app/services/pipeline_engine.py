"""Core 8-stage Dual-Mode (Trio + Singleton) & Dual-Context (Germline + Somatic) Variant Prioritization Engine."""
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
    "HP:0002664": {"PMS2", "MLH1", "MSH2", "MSH6", "APC", "TP53", "EGFR", "BRAF", "KRAS", "IDH1"},
}

KNOWN_AD_GENES = {
    "SCN1A", "SCN2A", "MYH7", "MYBPC3", "TTN", "LMNA", "SCN5A", "BRCA1", "BRCA2",
    "TP53", "SYNGAP1", "STXBP1", "KCNQ2", "FBN1", "COL1A1", "NF1", "TSC1", "TSC2",
}

ONCOGENE_HOTSPOT_GENES = {
    "EGFR", "BRAF", "KRAS", "NRAS", "PIK3CA", "IDH1", "IDH2", "ALK", "RET", "MET", "ERBB2", "KIT", "JAK2",
}

TSG_CANCER_GENES = {
    "TP53", "BRCA1", "BRCA2", "APC", "PTEN", "RB1", "VHL", "ATM", "PALB2", "CHEK2",
    "MLH1", "MSH2", "MSH6", "PMS2", "NF1", "CDH1", "RUNX1", "DICER1", "ATR",
}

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
        seg_bonus = 0.12 if v.primary_inheritance in {"DE_NOVO", "AR_COMP_HET", "AR_HOM", "X_LINKED_REC", "X_LINKED_DENOVO", "SOMATIC_CLONAL"} else 0.05
        base_score = min(0.99, round(pheno_part + insilico_part + seg_bonus, 3))

    return round(base_score, 3), matched_hpos


def _score_acmg_clingen(
    v: VariantCandidate,
    config: PipelineConfig,
    is_trio: bool,
) -> tuple[int, str, str, str, list[str], list[str]]:
    """
    ClinGen SVI / ACMG-AMP 2015 + Tavtigian (2018/2020) Bayesian scoring implementing:
    - Abou Tayoun (2018) PVS1 mechanism/NMD + Walker (2023) RNA refinement (no PVS1+PS3+PP3 stacking)
    - ClinGen SVI v1.1 PS2 vs PM6 mutually exclusive de novo scoring
    - Brnich (2019) scalable PS3
    - ClinGen SVI (2020) PM2_Supporting (+1 default)
    - Biesecker (2024) PP1+PP4 combined cap at +5 pts & no PP4+PS4 double-counting
    - Pejaver (2022) + Bergquist (2025) single pre-selected calibrated predictor (REVEL tiers)
    - ClinGen SVI (2018) PP5/BP6 discontinuation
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
            # Walker et al. (2023): RNA evidence refines PVS1 strength rather than stacking PVS1 + PS3 + PP3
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

    # 2. PS1 (Same AA change) / PM5 (Different AA at pathogenic residue)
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

    # 4. PS3 Functional Studies (Brnich et al. 2019) — do not stack onto canonical splice PVS1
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

    # 6. PM1 Critical Domain / Hotspot (never generic domain alone)
    pm1_pts = 0
    if v.pm1_domain or v.somatic_hotspot:
        pm1_pts = 2
        points += pm1_pts
        criteria.append("PM1(+2)")

    # PM5 (check PM1 + PM5 restriction)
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
    elif af > 0.01:
        points -= 4
        criteria.append("BS1(-4)")

    # 8. PM3 (Recessive in trans, ClinGen SVI point framework)
    if v.primary_inheritance == "AR_COMP_HET":
        points += 2
        criteria.append("PM3(+2)")
    elif v.primary_inheritance == "AR_HOM" and af < config.rec_af_popmax:
        points += 1
        criteria.append("PM3_Supporting(+1)")

    # 9. PM4 / BP3 (Protein length change vs repeat region)
    if "inframe_deletion" in v.consequence or "inframe_insertion" in v.consequence or "stop_lost" in v.consequence:
        if v.in_repeat_region:
            points -= 1
            criteria.append("BP3(-1)")
        else:
            points += 2
            criteria.append("PM4(+2)")

    # 10. PP2 (Missense constraint Z >= 3.09)
    if not v.is_lof and v.missense_z is not None and v.missense_z >= 3.09:
        points += 1
        criteria.append("PP2(+1)")

    # 11. PP3 / BP4 (Pejaver 2022 + Walker 2023 + Bergquist 2025)
    # Do not stack PP3 on top of PVS1 for LoF/canonical splice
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
            # Walker et al. (2023) non-canonical splice thresholds
            if v.spliceai_max >= config.spliceai_sensitivity:
                pp3_pts, pp3_code = 1, "PP3_Splice(+1)"
            elif v.spliceai_max <= config.spliceai_bp4_max:
                pp3_pts, pp3_code = -1, "BP4_Splice(-1)"
        elif v.alphamissense is not None and v.alphamissense >= config.alphamissense_min:
            # Bergquist et al. (2025) caution on developer AlphaMissense cutoff
            if v.alphamissense >= 0.79:
                pp3_pts, pp3_code = 1, "PP3_AM_Calibrated(+1)"
            else:
                notes.append("AlphaMissense 0.564–0.79 flagged per Bergquist et al. (2025): developer cutoff requires stringent calibration")
        elif v.cadd is not None and v.cadd >= config.cadd_min:
            pp3_pts, pp3_code = 1, "PP3_CADD(+1)"

        # Cap PM1 + PP3 combined at Strong (+4)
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

    # 12. PP1 + PP4 combined cap at +5 pts (Biesecker et al. 2024) & avoid PP4+PS4 double counting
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
    AMP/ASCO/CAP (Li et al., 2017) Tier I-IV Classification IDs +
    ClinGen/CGC/VICC Somatic Oncogenicity (Horak et al., 2022).
    """
    vicc_pts = 0
    vicc_crit: list[str] = []
    gene_u = v.gene.upper()
    af = v.af_popmax if v.af_popmax is not None else 0.0

    # VICC Oncogenic criteria
    if v.is_lof and gene_u in TSG_CANCER_GENES:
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
    if af < 0.0001:
        vicc_pts += 1
        vicc_crit.append("OP4_Absent(+1)")
    elif af >= config.somatic_germline_af_exclude:
        vicc_pts -= 8
        vicc_crit.append("SBVS1_CommonAF(-8)")

    if not v.is_lof and (
        (v.revel is not None and v.revel >= config.revel_supporting)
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
    elif vicc_pts >= 0:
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
    elif af >= config.somatic_germline_af_exclude or onco in {"Benign", "Likely Benign"}:
        tier_id, tier_lbl = "Tier IV", "Benign / Likely Benign Variant"
    else:
        tier_id, tier_lbl = "Tier III", "Uncertain Clinical Significance (Somatic VUS)"

    return tier_id, tier_lbl, onco, vicc_pts, vicc_crit


def run_prioritization_pipeline(
    variants: list[VariantCandidate],
    ped: PedigreeInfo,
    hpo_terms: list[str],
    config: PipelineConfig,
    input_schema: str = "VEP",
    sv_candidates: Optional[list[SVCandidate]] = None,
    rna_outliers: Optional[dict[str, dict[str, Optional[float]]]] = None,
) -> PipelineRunResponse:
    """Execute Stages 1-8 with dynamic Trio vs. Singleton switching, Germline/Somatic screening & Tier I-V IDs."""
    run_id = str(uuid.uuid4())[:8]
    target_genes = _normalize_gene_set(config.target_genes)
    rna_map = rna_outliers or {}
    sv_list = sv_candidates or []
    ctx = config.analysis_context

    if config.force_mode == PipelineMode.TRIO:
        is_trio = True
    elif config.force_mode == PipelineMode.SINGLETON:
        is_trio = False
    else:
        is_trio = ped.detected
    mode: str = "trio" if is_trio else "singleton"

    min_dp = config.effective_min_dp()
    pseudogene_ids = _detect_pseudogene_clusters(variants, window_bp=10, min_snvs=3)

    for v in variants:
        v.gene_of_interest_match = v.gene.upper() in target_genes
        v.constrained_gene = bool(
            (v.loeuf is not None and v.loeuf < config.loeuf_max)
            or (v.pli is not None and v.pli >= config.pli_min)
        )

    total_raw = len(variants)
    funnel: list[StageFunnelMetric] = []

    # Separate out-of-scope variants BEFORE Stage 1 funnel accounting
    in_scope_variants: list[VariantCandidate] = []
    out_of_scope_variants: list[VariantCandidate] = []
    for v in variants:
        is_somatic_call = v.variant_origin == "Somatic"
        if ctx == AnalysisContext.GERMLINE and is_somatic_call:
            v.stage_reached = 0
            v.filter_reasons.append("Out-of-Scope: Somatic call excluded under Germline-Only scope")
            out_of_scope_variants.append(v)
        elif ctx == AnalysisContext.SOMATIC and not is_somatic_call and v.variant_origin != "Germline/Somatic":
            if v.proband_ab is not None and v.proband_ab >= 0.45 and not (v.somatic_hotspot or v.cosmic_id):
                v.stage_reached = 0
                v.filter_reasons.append("Out-of-Scope: Germline genotype excluded under Somatic-Only scope")
                out_of_scope_variants.append(v)
            else:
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
    # STAGE 1: Schema Harmonization & Technical QC (Germline + Somatic aware)
    # ------------------------------------------------------------------
    s1_pass: list[VariantCandidate] = []
    for v in in_scope_variants:
        reasons: list[str] = []
        is_somatic_call = v.variant_origin == "Somatic"

        eff_dp = config.somatic_min_dp if (is_somatic_call and ctx in {AnalysisContext.SOMATIC, AnalysisContext.DUAL}) else min_dp
        if v.proband_dp is not None and v.proband_dp < eff_dp:
            reasons.append(f"DP {v.proband_dp} < {eff_dp}")
        if v.proband_gq is not None and v.proband_gq < config.min_gq:
            reasons.append(f"GQ {v.proband_gq} < {config.min_gq}")

        if is_somatic_call:
            vaf = v.tumor_vaf if v.tumor_vaf is not None else v.proband_ab
            if vaf is not None and vaf < config.somatic_min_vaf:
                reasons.append(f"Somatic VAF {vaf:.3f} < {config.somatic_min_vaf}")
            if v.normal_vaf is not None and v.normal_vaf > config.somatic_max_normal_vaf:
                reasons.append(f"Matched Normal VAF {v.normal_vaf:.3f} > {config.somatic_max_normal_vaf}")
        else:
            if _is_het(v.proband_gt) and v.proband_ab is not None:
                if not (config.het_ab_min <= v.proband_ab <= config.het_ab_max):
                    reasons.append(f"Het AB {v.proband_ab:.2f} outside [{config.het_ab_min}, {config.het_ab_max}]")
            elif _is_hom_alt(v.proband_gt) and v.proband_ab is not None:
                if v.proband_ab < config.hom_ab_min:
                    reasons.append(f"Hom AB {v.proband_ab:.2f} < {config.hom_ab_min}")

        if is_trio and not is_somatic_call:
            for label, pdp in (("Mother", v.mother_dp), ("Father", v.father_dp)):
                if pdp is not None and pdp < min_dp:
                    reasons.append(f"{label} DP {pdp} < {min_dp}")

        if v.mq is not None and v.mq < config.min_mq:
            reasons.append(f"MQ {v.mq:.1f} < {config.min_mq}")
        max_fs = config.max_fs_indel if v.variant_type == "INDEL" else config.max_fs_snv
        if v.fs is not None and v.fs >= max_fs:
            reasons.append(f"FS {v.fs:.1f} >= {max_fs}")
        max_sor = config.max_sor_indel if v.variant_type == "INDEL" else config.max_sor_snv
        if v.sor is not None and v.sor >= max_sor:
            reasons.append(f"SOR {v.sor:.2f} >= {max_sor}")

        if not reasons:
            v.stage_reached = 2
            s1_pass.append(v)
        else:
            v.stage_reached = 1
            v.filter_reasons.extend(reasons)

    funnel.append(
        StageFunnelMetric(
            stage_number=1,
            stage_name=f"Technical QC & Scope ({ctx.value.upper()})",
            input_count=in_scope_count,
            retained_count=len(s1_pass),
            filtered_count=in_scope_count - len(s1_pass),
            retention_pct=round((len(s1_pass) / in_scope_count * 100) if in_scope_count else 0.0, 1),
            cutoff_summary=f"Germline DP≥{min_dp}, AB {config.het_ab_min}-{config.het_ab_max} | Somatic DP≥{config.somatic_min_dp}, VAF≥{config.somatic_min_vaf}",
            primary_tools="bcftools, SnpSift, Unified VEP/ANNOVAR Parser",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 2: Mode-Aware Population Allele Frequency Filtering
    # ------------------------------------------------------------------
    s2_pass: list[VariantCandidate] = []
    for v in s1_pass:
        af = v.af_popmax if v.af_popmax is not None else 0.0
        nhom = v.nhomalt if v.nhomalt is not None else 0

        if v.variant_origin == "Somatic":
            if af < config.somatic_germline_af_exclude:
                v.track_dominant_pass = af < config.dom_af_popmax
                v.track_recessive_pass = True
                v.stage_reached = 3
                s2_pass.append(v)
            else:
                v.filter_reasons.append(f"Somatic Tier IV germline polymorphism excluded (AF_popmax={af:.4f} >= {config.somatic_germline_af_exclude})")
            continue

        dom_limit = config.rec_af_popmax if (config.relaxed_af_for_target_genes and v.gene_of_interest_match) else config.dom_af_popmax
        dom_ok = (af < dom_limit) and (nhom <= config.dom_nhomalt_max or (config.relaxed_af_for_target_genes and v.gene_of_interest_match))
        rec_ok = (af < config.rec_af_popmax) and (nhom <= config.rec_nhomalt_max)

        v.track_dominant_pass = dom_ok
        v.track_recessive_pass = rec_ok

        if dom_ok or rec_ok:
            v.stage_reached = 3
            s2_pass.append(v)
        else:
            v.filter_reasons.append(f"AF_popmax={af:.5f}, nhomalt={nhom} fails Track A (<{dom_limit}) & Track B (<{config.rec_af_popmax})")

    funnel.append(
        StageFunnelMetric(
            stage_number=2,
            stage_name="Mode-Aware Population AF (gnomAD v4.1)",
            input_count=len(s1_pass),
            retained_count=len(s2_pass),
            filtered_count=len(s1_pass) - len(s2_pass),
            retention_pct=round((len(s2_pass) / len(s1_pass) * 100) if s1_pass else 0.0, 1),
            cutoff_summary=f"Track A (Dom): AF<{config.dom_af_popmax} | Track B (Rec): AF<{config.rec_af_popmax} | Somatic Excl: AF≥{config.somatic_germline_af_exclude}",
            primary_tools="slivar, gnomAD v4.1 Popmax",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 3: Functional Consequence & Canonical Transcript (MANE)
    # ------------------------------------------------------------------
    s3_pass: list[VariantCandidate] = []
    for v in s2_pass:
        cons_tokens = set(re.split(r"[&,;]+", v.consequence))
        coding_hit = (v.impact in {"HIGH", "MODERATE"}) or bool(cons_tokens & (HIGH_IMPACT_SO | MODERATE_IMPACT_SO))
        conserved_noncoding = (
            (v.gerp_rs is not None and v.gerp_rs > config.noncoding_gerp_min)
            or (v.phylop100 is not None and v.phylop100 > config.noncoding_phylop_min)
        )
        splice_rescue = v.spliceai_max is not None and v.spliceai_max >= config.spliceai_sensitivity

        if coding_hit or conserved_noncoding or splice_rescue:
            v.stage_reached = 4
            s3_pass.append(v)
        else:
            v.filter_reasons.append(
                f"Low impact ({v.impact}/{v.consequence}) without GERP++>{config.noncoding_gerp_min}, PhyloP>{config.noncoding_phylop_min}, or SpliceAI≥{config.spliceai_sensitivity}"
            )

    funnel.append(
        StageFunnelMetric(
            stage_number=3,
            stage_name="Functional Consequence & MANE Transcript",
            input_count=len(s2_pass),
            retained_count=len(s3_pass),
            filtered_count=len(s2_pass) - len(s3_pass),
            retention_pct=round((len(s3_pass) / len(s2_pass) * 100) if s2_pass else 0.0, 1),
            cutoff_summary=f"MANE Select/Plus Clinical, HIGH/MODERATE SO, or Non-Coding GERP++>{config.noncoding_gerp_min}/PhyloP>{config.noncoding_phylop_min}",
            primary_tools="Ensembl VEP (--mane), bcftools +split-vep, SnpSift",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 4: ClinGen-Calibrated In Silico & Gene Constraint Scoring
    # ------------------------------------------------------------------
    s4_pass: list[VariantCandidate] = []
    for v in s3_pass:
        if v.is_lof or v.somatic_hotspot or v.oncokb_level:
            v.stage_reached = 5
            s4_pass.append(v)
            continue

        splice_hit = v.spliceai_max is not None and v.spliceai_max >= config.spliceai_sensitivity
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
        somatic_vus_keep = v.variant_origin == "Somatic"

        if missense_hit or splice_hit or clinvar_rescue or target_rescue or somatic_vus_keep:
            v.stage_reached = 5
            s4_pass.append(v)
        else:
            v.filter_reasons.append(
                f"In silico below ClinGen thresholds (REVEL={v.revel}, AM={v.alphamissense}, CADD={v.cadd}, SpliceAI={v.spliceai_max})"
            )

    funnel.append(
        StageFunnelMetric(
            stage_number=4,
            stage_name="ClinGen In Silico & Constraint Scoring",
            input_count=len(s3_pass),
            retained_count=len(s4_pass),
            filtered_count=len(s3_pass) - len(s4_pass),
            retention_pct=round((len(s4_pass) / len(s3_pass) * 100) if s3_pass else 0.0, 1),
            cutoff_summary=f"LoF (Abou Tayoun) | REVEL≥{config.revel_supporting}/{config.revel_moderate}/{config.revel_strong} | SpliceAI≥{config.spliceai_sensitivity} | LOEUF<{config.loeuf_max}",
            primary_tools="dbNSFP v4.7+, SpliceAI, LOFTEE, slivar",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 5: Dual-Mode Inheritance (5A Trio / 5B Singleton) & Somatic Clonality
    # ------------------------------------------------------------------
    s5_pass: list[VariantCandidate] = []
    gene_hets_s4: dict[str, list[VariantCandidate]] = defaultdict(list)
    for v in s4_pass:
        if v.variant_origin != "Somatic" and _is_het(v.proband_gt) and v.track_recessive_pass:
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
        if v.variant_origin == "Somatic":
            vaf = v.tumor_vaf if v.tumor_vaf is not None else v.proband_ab
            if v.normal_vaf is not None and v.normal_vaf <= config.somatic_max_normal_vaf:
                tag = "SOMATIC_PAIRED_CLONAL" if (vaf is None or vaf >= 0.15) else "SOMATIC_PAIRED_SUBCLONAL"
            else:
                tag = "SOMATIC_TUMOR_ONLY"
            v.inheritance_tracks = [tag]
            v.primary_inheritance = tag
            v.phasing_note = f"Tumor VAF={vaf:.2f}" if vaf is not None else None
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
                if mat_ab_ok and pat_ab_ok:
                    tracks.append("X_LINKED_DENOVO" if _is_chr_x(v.chrom) else "DE_NOVO")
                else:
                    v.filter_reasons.append(
                        f"Parental mosaic/artifact AB > {config.parent_ref_ab_max} (Mat AB={v.mother_ab}, Pat AB={v.father_ab})"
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
                v.phasing_note = "Unphased (≥2 hets in gene): run WhatsHap read-backed phasing or parental testing"

            if tracks:
                v.inheritance_tracks = tracks
                v.primary_inheritance = tracks[0]
                v.stage_reached = 6
                s5_pass.append(v)
            else:
                v.filter_reasons.append(
                    f"Singleton inheritance filter: not ultra-rare Dom proxy (AF={af:.6f}, AC={ac}), Hom/Hemi, or ≥2-het gene"
                )

    funnel.append(
        StageFunnelMetric(
            stage_number=5,
            stage_name=f"{'5A: Trio Segregation Engine' if is_trio else '5B: Singleton Zygosity & Somatic Clonality'}",
            input_count=len(s4_pass),
            retained_count=len(s5_pass),
            filtered_count=len(s4_pass) - len(s5_pass),
            retention_pct=round((len(s5_pass) / len(s4_pass) * 100) if s4_pass else 0.0, 1),
            cutoff_summary=(
                f"Trio De Novo (Parent AB≤{config.parent_ref_ab_max}), AR Hom, Trans Comp-Het, X-Linked"
                if is_trio
                else f"Singleton Dom Proxy (AF<{config.singleton_dom_af_max}, AC≤{config.singleton_dom_ac_max}), Hom/Hemi, Comp-Het + Somatic VAF"
            ),
            primary_tools="slivar (PED rules)" if is_trio else "slivar / WhatsHap + Tumor-Normal VAF",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 8 PRE-ENRICHMENT (DROP RNA-seq) so Stage 6 captures PS3/PVS1_RNA
    # ------------------------------------------------------------------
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
    # STAGE 6: Phenotype Ranking, ClinGen ACMG (Class 1-5) & AMP/ASCO/CAP Tier I-IV
    # ------------------------------------------------------------------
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

        # Somatic / Dual AMP Tier I-IV + VICC Oncogenicity
        if ctx in {AnalysisContext.SOMATIC, AnalysisContext.DUAL} and (
            v.variant_origin == "Somatic" or v.gene.upper() in (ONCOGENE_HOTSPOT_GENES | TSG_CANCER_GENES) or v.amp_tier_hint or v.oncokb_level
        ):
            st_id, st_lbl, onco, v_pts, v_crit = _score_somatic_amp_vicc(v, config)
            v.somatic_tier_id = st_id
            v.somatic_tier_label = st_lbl
            v.somatic_oncogenicity = onco
            v.vicc_points = v_pts
            v.vicc_criteria = v_crit
            v.unified_tier_id = f"{st_id} ({onco})" if v.variant_origin == "Somatic" else f"{tier_id} | {st_id}"
        else:
            # Map Germline 5-Class into Tier I-V equivalent label
            germline_tier_map = {
                "Class 5 (Pathogenic)": "Class 5 / Tier I (Pathogenic)",
                "Class 4 (Likely Pathogenic)": "Class 4 / Tier II (Likely Pathogenic)",
                "Class 3 (VUS)": "Class 3 / Tier III (VUS)",
                "Class 2 (Likely Benign)": "Class 2 / Tier IV (Likely Benign)",
                "Class 1 (Benign)": "Class 1 / Tier IV (Benign)",
            }
            v.unified_tier_id = germline_tier_map.get(tier_id, tier_id)

        # Composite priority score incorporating Gene-of-Interest optimization & Somatic Tier
        acmg_norm = max(0.0, min(1.0, (pts + 4) / 18.0))
        tier_boost = 0.0
        if v.somatic_tier_id in {"Tier IA", "Tier IB"}:
            tier_boost = 0.25
        elif v.somatic_tier_id in {"Tier IIC", "Tier IID"}:
            tier_boost = 0.14
        gene_bonus = (
            config.gene_priority_bonus
            if (v.gene_of_interest_match and config.gene_optimization_mode != GeneOptimizationMode.OFF)
            else 0.0
        )
        v.composite_rank_score = round(0.50 * exo + 0.50 * acmg_norm + tier_boost + gene_bonus, 4)

    s5_sorted_exo = sorted(s5_pass, key=lambda x: x.exomiser_score or 0.0, reverse=True)
    for rank_idx, v in enumerate(s5_sorted_exo, start=1):
        v.exomiser_rank = rank_idx

    for v in s5_pass:
        is_tier_iv = v.somatic_tier_id == "Tier IV" and v.variant_origin == "Somatic"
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
        somatic_actionable = v.somatic_tier_id in {"Tier IA", "Tier IB", "Tier IIC", "Tier IID", "Tier III"} and v.variant_origin == "Somatic"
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

    funnel.append(
        StageFunnelMetric(
            stage_number=6,
            stage_name="ClinGen ACMG (Class 1–5) & Somatic Tier I–IV + Gene Opt",
            input_count=len(s5_pass),
            retained_count=len(s6_pass),
            filtered_count=len(s5_pass) - len(s6_pass),
            retention_pct=round((len(s6_pass) / len(s5_pass) * 100) if s5_pass else 0.0, 1),
            cutoff_summary=f"ClinGen SVI Rules (PM2_Supp, PP5_Off, PP1+PP4≤5) | AMP Tier I–IV | Gene Opt={config.gene_optimization_mode.value}",
            primary_tools="Exomiser v14+, ClinGen SVI Bayesian, AMP/ASCO/CAP & VICC",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 7: Parallel SV/CNV Integration & Automated Visual/Lab QC
    # ------------------------------------------------------------------
    s7_pass: list[VariantCandidate] = []
    for v in s6_pass:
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

    filtered_svs: list[SVCandidate] = []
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

    funnel.append(
        StageFunnelMetric(
            stage_number=7,
            stage_name="SV/CNV Integration & Automated Visual/Lab QC",
            input_count=len(s6_pass),
            retained_count=len(s7_pass),
            filtered_count=len(s6_pass) - len(s7_pass),
            retention_pct=round((len(s7_pass) / len(s6_pass) * 100) if s6_pass else 0.0, 1),
            cutoff_summary=f"AnnotSV Class≥{config.sv_min_annotsv_class} | No pseudogene/end-bias | Sanger if DP<{config.sanger_dp_threshold} or AB<{config.sanger_ab_threshold}",
            primary_tools="AnnotSV, igv-reports, Samplot",
        )
    )

    # ------------------------------------------------------------------
    # STAGE 8: Multi-Omic & Functional Validation (VUS / Novel Genes)
    # ------------------------------------------------------------------
    for v in s7_pass:
        if v.acmg_class == "VUS" and (v.primary_inheritance in {"DE_NOVO", "X_LINKED_DENOVO"} or v.constrained_gene) and not v.ps3_upgraded:
            v.genematcher_eligible = True

    funnel.append(
        StageFunnelMetric(
            stage_number=8,
            stage_name="Multi-Omic Functional Validation (DROP / GeneMatcher)",
            input_count=len(s7_pass),
            retained_count=len(s7_pass),
            filtered_count=0,
            retention_pct=100.0 if s7_pass else 0.0,
            cutoff_summary=f"OUTRIDER |Z|>{config.rna_z_min} or FRASER |ΔΨ|≥{config.rna_dpsi_min} (FDR<{config.rna_fdr_max}) -> PS3/PVS1_RNA | GeneMatcher",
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

    visualizations_catalog = [
        VisualizationDescriptor(
            chart_id="stage_funnel",
            title="8-Stage Variant Attrition & Filtering Funnel",
            subtitle="Step-down across Technical QC, AF Tracks, MANE, In Silico, Segregation, ClinGen ACMG & Tier I–IV",
            clinical_insight="Quantifies diagnostic noise removal across germline and somatic scopes and verifies stage calibration.",
        ),
        VisualizationDescriptor(
            chart_id="acmg_exomiser_quadrant",
            title="ClinGen ACMG Points vs. Exomiser Phenotype Score",
            subtitle="Decision quadrants separating Class 5/4 (Pathogenic/LP), Class 3 VUS, and Target-Gene / Tier I–II hits",
            clinical_insight="Pinpoints top diagnostic and actionable candidates and flags VUS matching HPO terms for RNA-seq/GeneMatcher follow-up.",
        ),
        VisualizationDescriptor(
            chart_id="af_constraint_landscape",
            title="Population AF_popmax vs. Gene Constraint (LOEUF)",
            subtitle="ClinGen Dominant (<1e-4) vs. Recessive (<1e-2) tracks against haploinsufficiency (LOEUF < 0.35)",
            clinical_insight="Reveals whether rare variants hit constrained haploinsufficient genes and visually verifies Track A vs. Track B separation.",
        ),
        VisualizationDescriptor(
            chart_id="insilico_heatmap",
            title="ClinGen In-Silico Consensus & Multi-Evidence Heatmap",
            subtitle="REVEL, AlphaMissense, CADD, SpliceAI, PhyloP, LOEUF & Exomiser across top candidates",
            clinical_insight="Displays predictor concordance (Pejaver 2022 calibrated PP3) alongside constraint and phenotype scores.",
        ),
        VisualizationDescriptor(
            chart_id="genotype_ab_qc",
            title="Genotype QC: Allele Balance / Tumor VAF vs. Read Depth (DP)",
            subtitle="Germline Het (0.25–0.75) / Hom (≥0.85), Somatic VAF (≥0.05), vs. Parental Ref (≤0.05)",
            clinical_insight="Exposes low-level parental mosaicism (>0.05), subclonal somatic VAFs, and variants requiring Sanger confirmation.",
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
            title="Publication-Grade 6-Panel Master Summary Figure",
            subtitle="Unified multi-panel layout (300 DPI PNG / Vector PDF / Lossless TIFF) for clinical boards & manuscripts",
            clinical_insight="Combines funnel, ACMG-Exomiser quadrant, AF-LOEUF landscape, QC scatter, in-silico heatmap, and genomic distribution.",
        ),
    ]

    summary_stats = {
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
        analysis_context=ctx,
        input_schema=input_schema if input_schema in {"VEP", "ANNOVAR", "HYBRID"} else "VEP",  # type: ignore[arg-type]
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
