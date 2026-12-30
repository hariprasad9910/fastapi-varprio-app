"""Deterministic, calibrated 4-domain scoring & wet-lab engine (mirrors frontend/src/engine/scoring.ts)."""
from __future__ import annotations

import json
import math
import sqlite3
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[2]
REF_JSON_PATH = REPO_ROOT / "shared" / "fixtures" / "reference_genes.json"
REF_DB_PATH = Path(__file__).resolve().parents[1] / "data" / "ref_bundle.sqlite"


def _load_reference_data() -> dict[str, Any]:
    """Load read-only reference lists from SQLite bundle if present, else shared JSON."""
    if REF_DB_PATH.exists():
        conn = sqlite3.connect(f"file:{REF_DB_PATH}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        acmg_sf = {r["gene"] for r in cur.execute("SELECT gene FROM acmg_sf_v33")}
        chip_t1 = {r["gene"] for r in cur.execute("SELECT gene FROM chip_genes WHERE tier='tier1'")}
        chip_ctx = {r["gene"] for r in cur.execute("SELECT gene FROM chip_genes WHERE tier='context'")}
        roles = {r["gene"]: r["role"] for r in cur.execute("SELECT gene, role FROM cancer_gene_roles")}
        constraints = {
            r["gene"]: {
                "chrom": r["chrom"],
                "loeuf_v4": r["loeuf_v4"],
                "loeuf_v2": r["loeuf_v2"],
                "pli": r["pli"],
                "missense_z": r["missense_z"],
                "decile": r["decile"],
                "mane": r["mane_select"],
            }
            for r in cur.execute("SELECT * FROM gene_constraints")
        }
        versions = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM meta")}
        conn.close()
        return {
            "versions": versions,
            "acmg_sf_v33_genes": acmg_sf,
            "chip_tier1_genes": chip_t1,
            "chip_context_genes": chip_ctx,
            "roles": roles,
            "gene_constraints": constraints,
        }

    raw = json.loads(REF_JSON_PATH.read_text(encoding="utf-8"))
    tsgs = set(raw["bona_fide_tsg_genes"])
    oncs = set(raw["oncogene_genes"])
    roles = {g: ("Dual" if (g in tsgs and g in oncs) else ("TSG" if g in tsgs else "Oncogene")) for g in (tsgs | oncs)}
    return {
        "versions": raw["versions"],
        "acmg_sf_v33_genes": set(raw["acmg_sf_v33_genes"]),
        "chip_tier1_genes": set(raw["chip_tier1_genes"]),
        "chip_context_genes": set(raw["chip_context_genes"]),
        "roles": roles,
        "gene_constraints": raw["gene_constraints"],
    }


REF = _load_reference_data()
STRENGTH_POINTS = {
    "Very Strong": 8,
    "Strong": 4,
    "Moderate+": 3,
    "Moderate": 2,
    "Supporting": 1,
    "Stand-Alone": 0,
    "Excluded": 0,
    "Unmet": 0,
}

# ----------------------------------------------------------------------
# Calibrated In Silico Predictors (Pejaver 2022, Bergquist 2025, Walker 2023)
# ----------------------------------------------------------------------
def calibrate_revel(score: Optional[float]) -> dict[str, Any]:
    if score is None:
        return {"score": None, "calibrated_code": "Missing", "points": 0}
    if score >= 0.932:
        return {"score": score, "calibrated_code": "PP3_Strong", "points": 4}
    if score >= 0.773:
        return {"score": score, "calibrated_code": "PP3_Moderate", "points": 2}
    if score >= 0.644:
        return {"score": score, "calibrated_code": "PP3_Supporting", "points": 1}
    if score <= 0.003:
        return {"score": score, "calibrated_code": "BP4_VeryStrong", "points": -8}
    if score <= 0.016:
        return {"score": score, "calibrated_code": "BP4_Strong", "points": -4}
    if score <= 0.183:
        return {"score": score, "calibrated_code": "BP4_Moderate", "points": -2}
    if score <= 0.290:
        return {"score": score, "calibrated_code": "BP4_Supporting", "points": -1}
    return {"score": score, "calibrated_code": "Indeterminate", "points": 0}


def calibrate_alphamissense(score: Optional[float]) -> dict[str, Any]:
    """Bergquist et al. (2025) PMID:40084623 calibrated Bayesian point intervals."""
    if score is None:
        return {"score": None, "calibrated_code": "Missing", "points": 0}
    if score >= 0.990:
        return {"score": score, "calibrated_code": "PP3_Strong", "points": 4}
    if score >= 0.972:
        return {"score": score, "calibrated_code": "PP3_Moderate+", "points": 3}
    if score >= 0.906:
        return {"score": score, "calibrated_code": "PP3_Moderate", "points": 2}
    if score >= 0.792:
        return {"score": score, "calibrated_code": "PP3_Supporting", "points": 1}
    if score <= 0.070:
        return {"score": score, "calibrated_code": "BP4_Moderate+", "points": -3}
    if score <= 0.099:
        return {"score": score, "calibrated_code": "BP4_Moderate", "points": -2}
    if score <= 0.169:
        return {"score": score, "calibrated_code": "BP4_Supporting", "points": -1}
    return {"score": score, "calibrated_code": "Indeterminate", "points": 0}


def calibrate_spliceai(max_delta: Optional[float]) -> dict[str, Any]:
    """Walker et al. (2023) ClinGen SVI splicing calibration."""
    if max_delta is None:
        return {"max_delta": None, "calibrated_code": "Missing", "points": 0}
    if max_delta >= 0.20:
        return {"max_delta": max_delta, "calibrated_code": "PP3_Supporting", "points": 1}
    if max_delta <= 0.10:
        return {"max_delta": max_delta, "calibrated_code": "BP4_Supporting", "points": -1}
    return {"max_delta": max_delta, "calibrated_code": "Indeterminate", "points": 0}


def resolve_loeuf(gene: str, chrom: str, loeuf_v4: Optional[float] = None, loeuf_v2: Optional[float] = None) -> dict[str, Any]:
    g = gene.upper()
    ref_c = REF["gene_constraints"].get(g, {})
    is_sex_chrom = chrom.lower().replace("chr", "") in {"x", "y"}

    v4 = loeuf_v4 if loeuf_v4 is not None else ref_c.get("loeuf_v4")
    v2 = loeuf_v2 if loeuf_v2 is not None else ref_c.get("loeuf_v2")

    if not is_sex_chrom and v4 is not None:
        return {
            "loeuf_v4": v4,
            "loeuf_source": "gnomAD_v4.1_autosome",
            "loeuf_decile": ref_c.get("decile"),
            "pli": ref_c.get("pli"),
            "missense_z": ref_c.get("missense_z"),
            "constrained": v4 < 0.60,
        }
    if v2 is not None:
        return {
            "loeuf_v4": v2,
            "loeuf_source": "gnomAD_v2.1.1_sex_chrom",
            "loeuf_decile": ref_c.get("decile"),
            "pli": ref_c.get("pli"),
            "missense_z": ref_c.get("missense_z"),
            "constrained": v2 < 0.35,
        }
    return {
        "loeuf_v4": v4,
        "loeuf_source": "unavailable",
        "loeuf_decile": None,
        "pli": ref_c.get("pli"),
        "missense_z": ref_c.get("missense_z"),
        "constrained": False,
    }


def _classify_bayesian_points(total: int, ba1_met: bool = False, somatic: bool = False) -> str:
    if ba1_met and not somatic:
        return "Benign"
    if total >= 10:
        return "Oncogenic" if somatic else "Pathogenic"
    if total >= 6:
        return "Likely Oncogenic" if somatic else "Likely Pathogenic"
    if total >= 0:
        return "VUS"
    if total >= -6:
        return "Likely Benign"
    return "Benign"


def _apply_criteria_overrides(criteria: list[dict[str, Any]], overrides: Optional[dict[str, Any]]) -> list[dict[str, Any]]:
    if not overrides:
        return criteria
    by_code = {c["code"]: c for c in criteria}
    for code, ov in overrides.items():
        if code in {"PP5", "BP6"}:
            continue  # Strictly excluded under ClinGen SVI
        strength = ov.get("strength", "Unmet")
        status = ov.get("status", "met" if strength not in {"Unmet", "Excluded"} else "unmet")
        direction = ov.get("direction", "benign" if code.startswith(("B", "SB")) else "pathogenic")
        pts = 0
        if status in {"met", "benign_met"} and strength != "Stand-Alone":
            mag = STRENGTH_POINTS.get(strength, 0)
            pts = -mag if direction == "benign" else mag
        entry = {
            "code": code,
            "strength": strength,
            "points": pts,
            "status": status,
            "direction": direction,
            "source": ov.get("source", "Curator override"),
            "reason": ov.get("reason", "Manual VCI strength override"),
        }
        if code in by_code:
            by_code[code] = entry
        else:
            criteria.append(entry)
    return [by_code.get(c["code"], c) for c in criteria]


# ----------------------------------------------------------------------
# Domain 1: Human Germline & Rare Disease (ClinGen SVI Bayesian Points)
# ----------------------------------------------------------------------
def score_germline(inp: dict[str, Any], overrides: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    gene = str(inp.get("gene", "UNKNOWN")).upper()
    chrom = str(inp.get("chrom", "chr1"))
    cons = str(inp.get("consequence", "")).lower()
    is_lof = bool(inp.get("is_lof") or any(k in cons for k in ("stop_gained", "frameshift", "splice_acceptor", "splice_donor")))

    revel_cal = calibrate_revel(inp.get("revel"))
    am_cal = calibrate_alphamissense(inp.get("alphamissense"))
    splice_cal = calibrate_spliceai(inp.get("spliceai_max"))
    constraint = resolve_loeuf(gene, chrom, inp.get("loeuf_v4"), inp.get("loeuf_v2"))

    af = inp.get("gnomad_v4_grpmax_faf95")
    an = inp.get("gnomad_v4_an")
    bottlenecked_only = bool(inp.get("bottlenecked_pop_only", False))
    nhom = inp.get("gnomad_v4_nhomalt") or 0

    criteria: list[dict[str, Any]] = []
    ba1_met = False

    # BA1 Stand-Alone (>5% AF, AN>=2000, non-bottlenecked)
    if af is not None and af > 0.05 and (an is None or an >= 2000) and not bottlenecked_only:
        ba1_met = True
        criteria.append({
            "code": "BA1", "strength": "Stand-Alone", "points": -8, "status": "benign_met",
            "direction": "benign", "source": "gnomAD v4.1 grpmax_faf95 > 5% (AN ≥ 2000)",
        })

    # BS1 (explicit flag or >0.02% non-bottlenecked)
    bs1_met = bool(inp.get("bs1_met") or (not ba1_met and af is not None and af >= 0.0002 and not bottlenecked_only and not is_lof))
    if bs1_met:
        criteria.append({
            "code": "BS1", "strength": "Strong", "points": -4, "status": "benign_met",
            "direction": "benign", "source": "gnomAD v4.1 non-bottlenecked AF exceeds BS1",
        })

    # PVS1 (canonical +2T>C splice requires SpliceAI >= 0.8 or RNA evidence)
    pvs1_applied = False
    hgvs_c = str(inp.get("hgvs_c") or "")
    canonical_plus2 = "+2T>C" in hgvs_c.upper()
    if is_lof:
        if canonical_plus2 and (inp.get("spliceai_max") is None or inp.get("spliceai_max") < 0.8) and not inp.get("rna_confirmed"):
            criteria.append({
                "code": "PVS1", "strength": "Excluded", "points": 0, "status": "excluded",
                "direction": "pathogenic", "reason": "Canonical +2T>C donor with SpliceAI < 0.8 withheld pending RNA",
            })
        else:
            pvs1_applied = True
            criteria.append({
                "code": "PVS1", "strength": "Very Strong", "points": 8, "status": "met",
                "direction": "pathogenic", "source": "Null variant in LOF-constrained gene",
            })

    # PS2 confirmed de novo
    if inp.get("de_novo_confirmed"):
        criteria.append({
            "code": "PS2", "strength": "Strong", "points": 4, "status": "met",
            "direction": "pathogenic", "source": "Confirmed maternity & paternity de novo",
        })

    # PM1 & Single Calibrated PP3/BP4 (never stack REVEL + AM; never stack PP3 with PVS1; cap PM1 + PP3 <= 4)
    chosen_pred = None
    chosen_pred_name = None
    if revel_cal["score"] is not None:
        chosen_pred, chosen_pred_name = revel_cal, f"REVEL {revel_cal['score']:.3f}"
    elif am_cal["score"] is not None:
        chosen_pred, chosen_pred_name = am_cal, f"AlphaMissense {am_cal['score']:.3f}"

    splice_pts = splice_cal["points"]
    pred_pts = chosen_pred["points"] if chosen_pred else 0

    pm1_pts = 2 if inp.get("pm1_met") else 0
    if pm1_pts:
        criteria.append({
            "code": "PM1", "strength": "Moderate", "points": 2, "status": "met",
            "direction": "pathogenic", "source": "Critical functional domain / hotspot",
        })

    # PP3 pathogenic branch
    raw_pp3 = max(0, pred_pts, splice_pts)
    if pvs1_applied and raw_pp3 > 0:
        criteria.append({
            "code": "PP3", "strength": "Excluded", "points": 0, "status": "excluded",
            "direction": "pathogenic", "reason": "ClinGen SVI: Never stack PP3 with PVS1",
        })
    elif raw_pp3 > 0:
        capped_pp3 = min(raw_pp3, max(0, 4 - pm1_pts))
        reason = f"Capped so PM1 + PP3 ≤ +4 (raw {raw_pp3})" if capped_pp3 < raw_pp3 else (chosen_pred_name or f"SpliceAI {inp.get('spliceai_max')}")
        if capped_pp3 > 0:
            strength_lbl = {4: "Strong", 3: "Moderate+", 2: "Moderate", 1: "Supporting"}[capped_pp3]
            criteria.append({
                "code": "PP3", "strength": strength_lbl, "points": capped_pp3, "status": "met",
                "direction": "pathogenic", "source": chosen_pred_name if pred_pts >= splice_pts else f"SpliceAI {inp.get('spliceai_max')}",
                "reason": reason,
            })
        else:
            criteria.append({
                "code": "PP3", "strength": "Excluded", "points": 0, "status": "excluded",
                "direction": "pathogenic", "reason": reason,
            })

    # BP4 benign branch (do not deduct SpliceAI BP4 on canonical LOF/nonsense variants with PVS1)
    raw_bp4 = min(0, pred_pts, splice_pts)
    if raw_bp4 < 0 and raw_pp3 == 0 and not pvs1_applied:
        bp4_pts = raw_bp4
        strength_lbl = {-8: "Very Strong", -4: "Strong", -3: "Moderate+", -2: "Moderate", -1: "Supporting"}[bp4_pts]
        criteria.append({
            "code": "BP4", "strength": strength_lbl, "points": bp4_pts, "status": "benign_met",
            "direction": "benign", "source": chosen_pred_name if pred_pts <= splice_pts else f"SpliceAI {inp.get('spliceai_max')}",
        })
        if inp.get("synonymous_bp7") and splice_cal["max_delta"] is not None and splice_cal["max_delta"] <= 0.10:
            criteria.append({
                "code": "BP7", "strength": "Supporting", "points": -1, "status": "benign_met",
                "direction": "benign", "source": "Synonymous/+7-21 intronic with SpliceAI ≤ 0.10",
            })

    # PP1 + PP4 combined cap <= +5
    pp1_raw = int(inp.get("pp1_points") or 0)
    pp4_raw = int(inp.get("pp4_points") or 0)
    if pp1_raw > 0:
        criteria.append({
            "code": "PP1", "strength": "Strong" if pp1_raw >= 4 else ("Moderate" if pp1_raw >= 2 else "Supporting"),
            "points": pp1_raw, "status": "met", "direction": "pathogenic", "source": "Family co-segregation",
        })
    if pp4_raw > 0:
        capped_pp4 = min(pp4_raw, max(0, 5 - pp1_raw))
        reason = f"Capped so PP1 + PP4 ≤ +5 (raw {pp4_raw})" if capped_pp4 < pp4_raw else "Specific HPO/phenotype match"
        criteria.append({
            "code": "PP4", "strength": "Moderate" if capped_pp4 >= 2 else ("Supporting" if capped_pp4 == 1 else "Excluded"),
            "points": capped_pp4, "status": "met" if capped_pp4 > 0 else "excluded",
            "direction": "pathogenic", "source": "Phenotype specificity", "reason": reason,
        })

    # PP5 / BP6 strictly excluded
    if inp.get("pp5_clinvar"):
        criteria.append({
            "code": "PP5", "strength": "Excluded", "points": 0, "status": "excluded",
            "direction": "neutral", "reason": "Excluded per ClinGen SVI (Biesecker & Harrison 2018); ClinVar informational only",
        })
    if inp.get("bp6_clinvar"):
        criteria.append({
            "code": "BP6", "strength": "Excluded", "points": 0, "status": "excluded",
            "direction": "neutral", "reason": "Excluded per ClinGen SVI; ClinVar informational only",
        })

    # Apply curator overrides before computing PM2 safeguard & totals
    criteria = _apply_criteria_overrides(criteria, overrides)

    # PM2_Supporting (+1) cap; never solely push an otherwise Likely Benign variant into VUS
    prelim_total = sum(c["points"] for c in criteria if c["code"] != "PM2")
    pm2_rare = (af is None or af < 0.0002) and nhom == 0
    if pm2_rare and not ba1_met:
        if -1 <= prelim_total <= -1 and not pvs1_applied:
            # Adding +1 would flip Likely Benign (-1) -> VUS (0)
            criteria.append({
                "code": "PM2", "strength": "Excluded", "points": 0, "status": "excluded",
                "direction": "pathogenic", "reason": "PM2 withheld: cannot solely push Likely Benign into VUS",
            })
        elif not any(c["code"] == "PM2" for c in criteria):
            criteria.append({
                "code": "PM2", "strength": "Supporting", "points": 1, "status": "met",
                "direction": "pathogenic", "source": "gnomAD v4.1 grpmax_faf95 rare/absent (capped at Supporting +1)",
            })

    path_pts = sum(c["points"] for c in criteria if c["points"] > 0)
    benign_pts = sum(c["points"] for c in criteria if c["points"] < 0)
    total_pts = path_pts + benign_pts
    conflicting = path_pts >= 4 and benign_pts <= -4
    cls = _classify_bayesian_points(total_pts, ba1_met=ba1_met, somatic=False)

    return {
        "class": cls,
        "total_points": total_pts,
        "pathogenic_points": path_pts,
        "benign_points": benign_pts,
        "conflicting_evidence": conflicting,
        "ba1_met": ba1_met,
        "is_acmg_sf_v33": gene in REF["acmg_sf_v33_genes"],
        "constraint": constraint,
        "criteria": criteria,
    }


# ----------------------------------------------------------------------
# Domain 2: Clinical Oncology / Somatic (Horak 2022 + AMP/ASCO/CAP I-IV)
# ----------------------------------------------------------------------
def calculate_diploid_cn(tumor_purity_pct: float, fold_change: float, is_male_sex_chrom: bool = False) -> float:
    tp = max(1.0, min(100.0, float(tumor_purity_pct)))
    if is_male_sex_chrom:
        cn = ((100.0 * fold_change) - 1.0 * (100.0 - tp)) / tp
    else:
        cn = ((200.0 * fold_change) - 2.0 * (100.0 - tp)) / tp
    return round(max(0.0, cn), 2)


def calculate_ccf(vaf: float, tumor_purity_pct: float, ct: float = 2.0, cn_normal: float = 2.0, multiplicity: float = 1.0) -> dict[str, Any]:
    rho = max(0.01, min(1.0, float(tumor_purity_pct) / 100.0))
    m = max(1.0, float(multiplicity))
    ccf = (vaf * (rho * ct + (1.0 - rho) * cn_normal)) / (rho * m)
    ccf_rounded = round(min(1.5, max(0.0, ccf)), 2)
    ambiguous = 42.0 <= tumor_purity_pct <= 58.0

    if vaf > (rho / 2.0) * 1.35:
        loh_status = "CN-LOH (2:0) / Amp (2:1)"
    elif vaf >= (rho / 2.0) * 0.70:
        loh_status = "Diploid_Het"
    else:
        loh_status = "Subclonal / Low-Purity"

    if ccf_rounded >= 0.80:
        clonality_label = "Clonal"
    elif ccf_rounded < 0.50:
        clonality_label = "Subclonal"
    else:
        clonality_label = "Intermediate"

    return {
        "local_cn": ct,
        "multiplicity": multiplicity,
        "ccf": ccf_rounded,
        "clonality_label": clonality_label,
        "loh_status": loh_status,
        "ambiguous_multiplicity": ambiguous,
        "ambiguous_warning": (
            f"Ambiguous Multiplicity near {tumor_purity_pct:.0f}% purity — binomial peaks overlap (~15–40% of loci)."
            if ambiguous else None
        ),
    }


def detect_chip_flag(gene: str, vaf: float, paired_normal_vaf: Optional[float] = None) -> dict[str, Any]:
    g = gene.upper()
    is_t1 = g in REF["chip_tier1_genes"]
    is_ctx = g in REF["chip_context_genes"]
    if is_t1 and 0.02 <= vaf <= 0.20 and (paired_normal_vaf is None or paired_normal_vaf > 0.005):
        return {
            "is_chip_gene": True,
            "chip_status": "CHIP_CANDIDATE",
            "warning": f"Canonical Tier 1 CHIP gene ({g}) at {vaf * 100:.1f}% VAF — evaluate leukocyte origin before solid-tumor reporting.",
        }
    if is_ctx and 0.02 <= vaf <= 0.20:
        return {
            "is_chip_gene": True,
            "chip_status": "CHIP_CONTEXT_REVIEW",
            "warning": f"DNA-damage gene ({g}) at {vaf * 100:.1f}% VAF overlaps solid tumor, CHIP, and germline predisposition.",
        }
    return {"is_chip_gene": is_t1 or is_ctx, "chip_status": None, "warning": None}


def map_amp_tier(oncokb_level: Optional[str], civic_level: Optional[str] = None, ckb_level: Optional[str] = None) -> str:
    okb = (oncokb_level or "").upper().replace("LEVEL ", "").strip()
    civ = (civic_level or "").upper().replace("LEVEL ", "").strip()
    if okb in {"1", "2", "2A", "R1"} or civ == "A" or (ckb_level or "").lower().startswith(("fda", "guideline")):
        return "Tier I-A"
    if okb in {"3A"} or civ == "B":
        return "Tier I-B"
    if okb in {"3B", "2B", "R2"} or civ == "C":
        return "Tier II-C"
    if okb == "4" or civ in {"D", "E"}:
        return "Tier II-D"
    return "Tier III"


def score_somatic(inp: dict[str, Any], tumor_purity_pct: float = 60.0, overrides: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    gene = str(inp.get("gene", "UNKNOWN")).upper()
    role = REF["roles"].get(gene, "None")
    cons = str(inp.get("consequence", "")).lower()
    is_lof = bool(inp.get("is_lof") or any(k in cons for k in ("stop_gained", "frameshift", "splice_acceptor", "splice_donor")))
    vaf = float(inp.get("vaf") or 0.0)
    non_cancer_af = inp.get("gnomad_non_cancer_af")
    if non_cancer_af is None:
        non_cancer_af = inp.get("gnomad_v4_grpmax_faf95")

    criteria: list[dict[str, Any]] = []

    # 1. OVS1 (+8): STRICTLY bona fide TSGs only — NEVER oncogenes
    ovs1_met = False
    if is_lof:
        if role in {"TSG", "Dual"}:
            ovs1_met = True
            criteria.append({
                "code": "OVS1", "strength": "Very Strong", "points": 8, "status": "met",
                "direction": "pathogenic", "source": f"Null variant in bona fide TSG ({gene}, CGC∩OncoKB)",
            })
        else:
            criteria.append({
                "code": "OVS1", "strength": "Excluded", "points": 0, "status": "excluded",
                "direction": "pathogenic", "reason": f"OVS1 restricted to bona fide TSGs; {gene} role is {role}",
            })

    # 2. OS1 / OS2
    os1_met = bool(inp.get("os1_met"))
    if os1_met:
        criteria.append({"code": "OS1", "strength": "Strong", "points": 4, "status": "met", "direction": "pathogenic", "source": "Same AA change as established oncogenic variant"})
    if inp.get("os2_functional"):
        criteria.append({"code": "OS2", "strength": "Strong", "points": 4, "status": "met", "direction": "pathogenic", "source": "Well-established functional oncogenic assay"})

    # 3. Mutual exclusion across OS3 / OM3 / OP3 (cancerhotspots)
    pos_n = int(inp.get("hotspot_pos_samples") or 0)
    aa_n = int(inp.get("hotspot_same_aa_samples") or 0)
    os3_met = pos_n >= 50 and aa_n >= 10
    om3_met = not os3_met and ((pos_n < 50 and aa_n >= 10) or (10 <= pos_n < 50 and aa_n < 10))
    op3_met = not os3_met and not om3_met and (0 < aa_n < 10)

    if os3_met:
        criteria.append({"code": "OS3", "strength": "Strong", "points": 4, "status": "met", "direction": "pathogenic", "source": f"cancerhotspots (pos={pos_n}≥50, AA={aa_n}≥10)"})
    elif om3_met:
        criteria.append({"code": "OM3", "strength": "Moderate", "points": 2, "status": "met", "direction": "pathogenic", "source": f"cancerhotspots moderate (pos={pos_n}, AA={aa_n})"})
    elif op3_met:
        criteria.append({"code": "OP3", "strength": "Supporting", "points": 1, "status": "met", "direction": "pathogenic", "source": f"cancerhotspots supporting (AA={aa_n}<10)"})

    # 4. Exclude OM1 when OS1 or OS3 applies
    if inp.get("om1_domain"):
        if os1_met or os3_met:
            criteria.append({"code": "OM1", "strength": "Excluded", "points": 0, "status": "excluded", "direction": "pathogenic", "reason": "Barred when OS1 or OS3 applies"})
        else:
            criteria.append({"code": "OM1", "strength": "Moderate", "points": 2, "status": "met", "direction": "pathogenic", "source": "Critical somatic functional domain"})

    # Exclude OM4 when OS1, OS3, or OM1 applies
    om1_active = any(c["code"] == "OM1" and c["status"] == "met" for c in criteria)
    if inp.get("om4_missense_same_residue"):
        if os1_met or os3_met or om1_active:
            criteria.append({"code": "OM4", "strength": "Excluded", "points": 0, "status": "excluded", "direction": "pathogenic", "reason": "Barred when OS1, OS3, or OM1 applies"})
        else:
            criteria.append({"code": "OM4", "strength": "Moderate", "points": 2, "status": "met", "direction": "pathogenic", "source": "Missense change at known oncogenic residue"})

    # 5. Single OP1 (+1) collapse across REVEL / AlphaMissense / SpliceAI
    revel = inp.get("revel")
    am = inp.get("alphamissense")
    spl = inp.get("spliceai_max")
    in_silico_hits = []
    if revel is not None and revel > 0.75:
        in_silico_hits.append(f"REVEL {revel:.3f}")
    if am is not None and am >= 0.792:
        in_silico_hits.append(f"AM {am:.3f}")
    if spl is not None and spl >= 0.20:
        in_silico_hits.append(f"SpliceAI {spl:.2f}")
    if in_silico_hits:
        criteria.append({
            "code": "OP1", "strength": "Supporting", "points": 1, "status": "met",
            "direction": "pathogenic", "source": f"Single collapsed OP1 ({', '.join(in_silico_hits)})",
        })

    # 6. Population gnomAD non-cancer OP4 / SBS1 / SBVS1
    if non_cancer_af is not None and non_cancer_af > 0.05:
        criteria.append({"code": "SBVS1", "strength": "Very Strong", "points": -8, "status": "benign_met", "direction": "benign", "source": "gnomAD non-cancer MAF > 5%"})
    elif non_cancer_af is not None and non_cancer_af > 0.01:
        criteria.append({"code": "SBS1", "strength": "Strong", "points": -4, "status": "benign_met", "direction": "benign", "source": "gnomAD non-cancer MAF > 1%"})
    elif non_cancer_af is None or non_cancer_af < 0.0001:
        criteria.append({"code": "OP4", "strength": "Supporting", "points": 1, "status": "met", "direction": "pathogenic", "source": "Absent/ultra-rare in gnomAD v4.1 non-cancer"})

    criteria = _apply_criteria_overrides(criteria, overrides)
    total_pts = sum(c["points"] for c in criteria)
    onc_class = _classify_bayesian_points(total_pts, somatic=True)
    amp_tier = map_amp_tier(inp.get("oncokb_level"), inp.get("civic_level"), inp.get("ckb_level"))
    chip = detect_chip_flag(gene, vaf, inp.get("normal_vaf"))
    clonality = calculate_ccf(vaf, tumor_purity_pct, ct=float(inp.get("local_cn") or 2.0), multiplicity=float(inp.get("multiplicity") or 1.0))

    return {
        "gene_cancer_role": role,
        "horak_oncogenicity": {"class": onc_class, "total_points": total_pts, "criteria": criteria},
        "amp_actionability": {
            "tier": amp_tier,
            "oncokb_level": inp.get("oncokb_level"),
            "civic_level": inp.get("civic_level"),
            "ckb_level": inp.get("ckb_level"),
            "therapies": inp.get("therapies") or [],
        },
        "clonality": clonality,
        "chip_flag": chip,
        "suspected_germline_flag": vaf > 0.40 and inp.get("normal_vaf") is None,
    }


# ----------------------------------------------------------------------
# Domain 3: Pathogens & Infectious Disease (CARD / AMRFinderPlus / Nextclade v3)
# ----------------------------------------------------------------------
def calculate_nextclade_qc(penalties: dict[str, float]) -> dict[str, Any]:
    """Nextclade v3 quadratic aggregation: S = sum(S_i^2 / 100)."""
    score = round(sum((float(v) ** 2) / 100.0 for v in penalties.values()), 2)
    status = "good" if score < 30 else ("mediocre" if score < 100 else "bad")
    return {"score": score, "status": status, "penalties": penalties}


def score_pathogen(inp: dict[str, Any]) -> dict[str, Any]:
    id_pct = float(inp.get("identity_pct") or 100.0)
    cov_pct = float(inp.get("coverage_pct") or 100.0)
    dp = int(inp.get("dp") or 0)
    vaf = float(inp.get("vaf") or 0.0)
    platform = str(inp.get("platform") or "illumina_wgs")

    card_bin = inp.get("card_tier")
    if not card_bin:
        if id_pct >= 99.0 and cov_pct >= 98.0:
            card_bin = "Perfect"
        elif id_pct >= 90.0 and cov_pct >= 60.0:
            card_bin = "Strict"
        else:
            card_bin = "Loose"

    is_minor = vaf < 0.50
    minor_pass = (vaf >= 0.03 and dp >= 100) if "illumina" in platform else (vaf >= 0.05 and dp >= 50)
    homopolymer_caution = ("ont" in platform) and (bool(inp.get("in_homopolymer")) or vaf < 0.10)

    return {
        "card_bin": card_bin,
        "amrfinder_method": inp.get("amrfinder_method") or ("ALLELE" if id_pct >= 100 and cov_pct >= 100 else "EXACT"),
        "drug_class": inp.get("drug_class") or "Unknown",
        "vfdb_class": inp.get("vfdb_class"),
        "identity_pct": id_pct,
        "coverage_pct": cov_pct,
        "is_minor_variant": is_minor,
        "minor_variant_pass": minor_pass if is_minor else True,
        "platform_caution": "ONT R10.4.1 homopolymer/sub-10% iSNV caution — verify orthogonally" if homopolymer_caution else None,
    }


# ----------------------------------------------------------------------
# Domain 4: Cohort & Population Discovery (GWAS-SSF v1.1.0, SKAT-O, PRS)
# ----------------------------------------------------------------------
GWAS_MANDATORY_COLS = [
    "chromosome", "base_pair_location", "effect_allele", "other_allele",
    "beta", "standard_error", "effect_allele_frequency", "p_value",
]


def swap_gwas_alleles(beta: Optional[float], odds_ratio: Optional[float], eaf: float) -> dict[str, Optional[float]]:
    return {
        "beta": round(-beta, 6) if beta is not None else None,
        "odds_ratio": round(1.0 / odds_ratio, 6) if odds_ratio not in (None, 0) else None,
        "eaf": round(1.0 - eaf, 6),
    }


def validate_gwas_ssf_v110(columns: list[str], row: dict[str, Any]) -> dict[str, Any]:
    cols_l = [c.lower() for c in columns]
    has_required_shape = all(
        (c in cols_l) or (c == "beta" and ("odds_ratio" in cols_l or "hazard_ratio" in cols_l))
        for c in GWAS_MANDATORY_COLS
    )
    has_z_fallback = row.get("beta") is None and row.get("standard_error") is None and row.get("z_score") is not None
    p_val = float(row.get("p_value") if row.get("p_value") is not None else 1.0)
    return {
        "valid": has_required_shape and (row.get("standard_error") is not None or has_z_fallback),
        "se_coerced_to_zero": False,
        "used_z_score_fallback": has_z_fallback,
        "genome_wide_sig": p_val < 5e-8,
        "p_value": p_val,
    }


def score_cohort(inp: dict[str, Any]) -> dict[str, Any]:
    p_val = float(inp.get("p_value") if inp.get("p_value") is not None else 1.0)
    multi_mask = bool(inp.get("multi_mask", True))
    vtype = str(inp.get("variant_class", "BURDEN")).upper()
    if vtype == "PRS":
        pct = float(inp.get("prs_percentile") or 50.0)
        return {
            "signal_type": "PRS",
            "prs_percentile": pct,
            "prs_z_norm2": inp.get("prs_z_norm2"),
            "tier": "High Risk (≥95th %ile)" if pct >= 95 else ("Elevated (≥80th %ile)" if pct >= 80 else "Average"),
        }
    if vtype == "GWAS":
        return {
            "signal_type": "GWAS-SSF v1.1.0",
            "p_value": p_val,
            "odds_ratio": inp.get("odds_ratio"),
            "significant": p_val < 5e-8,
            "tier": "Genome-Wide Sig (<5e-8)" if p_val < 5e-8 else "Suggestive",
        }
    cutoff = 2.5e-8 if multi_mask else 2.5e-6
    return {
        "signal_type": "SKAT-O / Burden",
        "p_value": p_val,
        "odds_ratio": inp.get("odds_ratio"),
        "cutoff": cutoff,
        "significant": p_val < cutoff,
        "tier": "Exome-Wide Sig" if p_val < cutoff else ("Suggestive" if p_val < 5e-4 else "Null"),
    }


# ----------------------------------------------------------------------
# Deterministic Wet-Lab Orthogonal Validation Recommender
# ----------------------------------------------------------------------
def recommend_orthogonal_validation(inp: dict[str, Any]) -> dict[str, Any]:
    domain = str(inp.get("domain", "germline"))
    vclass = str(inp.get("variant_class", "SNV")).upper()
    filt = str(inp.get("filter", "PASS")).upper()
    dp = int(inp.get("dp") or 0)
    vaf = float(inp.get("vaf") or 0.0)
    qual = inp.get("qual")
    spliceai = inp.get("spliceai_max") or 0.0
    in_rep = bool(inp.get("in_homopolymer") or inp.get("in_pseudogene") or inp.get("in_segdup"))

    if domain == "pathogen" or vclass == "AMR":
        return {
            "required": True,
            "method": "Phenotypic AST / DST (EUCAST/CLSI)",
            "rationale": "WGS AMR calls require phenotypic broth microdilution / disk diffusion confirmation (EA ≥90%, CA ≥90%, <3% VME/ME).",
            "estimated_savings_usd": 0,
        }
    if vclass == "CNV" or (inp.get("exon_count_cnv") or 0) >= 2:
        return {
            "required": True,
            "method": "MLPA / qPCR",
            "rationale": "Multi-exon or focal copy-number variant requires dosage validation (watch FFPE reference-gene bias).",
            "estimated_savings_usd": 0,
        }
    if vclass == "SV" or (inp.get("sv_size_bp") or 0) > 300:
        return {
            "required": True,
            "method": "Optical Genome Mapping / Long-Read",
            "rationale": "Large SV (>300 bp to Mb) or translocation exceeds short-amplicon Sanger resolution.",
            "estimated_savings_usd": 0,
        }
    if vclass == "FUSION" or spliceai >= 0.20:
        return {
            "required": True,
            "method": "Targeted RNA-seq / RT-PCR",
            "rationale": f"Splicing alert (SpliceAI={spliceai:.2f} ≥ 0.20) or fusion requires transcript-level confirmation (DV200/RINe QC).",
            "estimated_savings_usd": 0,
        }
    if domain == "somatic" and vaf < 0.15:
        return {
            "required": True,
            "method": "Droplet Digital PCR (ddPCR)",
            "rationale": f"Low-VAF somatic/ctDNA call ({vaf * 100:.1f}% < 15%) lies below Sanger sensitivity; ddPCR detects down to <1% VAF.",
            "estimated_savings_usd": 0,
        }
    if domain == "cohort" or vclass in {"BURDEN", "PRS", "GWAS"}:
        return {
            "required": False,
            "method": "External Cohort Replication",
            "rationale": "Statistical population discovery requires independent ancestry-matched replication prior to clinical translation.",
            "estimated_savings_usd": 0,
        }
    # High-confidence germline SNV bypass saves ~$240/variant
    high_conf_germline_snv = (
        domain == "germline"
        and vclass == "SNV"
        and filt == "PASS"
        and dp >= 20
        and ((0.30 <= vaf <= 0.60) or vaf >= 0.90)
        and (qual is None or qual >= 100)
        and not in_rep
    )
    if high_conf_germline_snv:
        return {
            "required": False,
            "method": "No Routine Confirmation Required",
            "rationale": f"PASS germline SNV (DP={dp}x, VAF={vaf * 100:.1f}%, QUAL={qual}, outside repeats/pseudogenes) meets 99.7–100% Sanger concordance.",
            "estimated_savings_usd": 240,
        }
    return {
        "required": True,
        "method": "Bidirectional Sanger Sequencing",
        "rationale": "Indels, borderline SNVs (VAF ≥ 15%), low depth/QUAL, or repeat/pseudogene overlap require orthogonal Sanger confirmation.",
        "estimated_savings_usd": 0,
    }
