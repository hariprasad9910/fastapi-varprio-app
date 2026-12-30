"""Golden clinical regression tests validating backend/app/scoring.py against shared/fixtures/."""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.scoring import (  # noqa: E402
    REF,
    calculate_ccf,
    calculate_diploid_cn,
    calculate_nextclade_qc,
    calibrate_alphamissense,
    calibrate_revel,
    calibrate_spliceai,
    recommend_orthogonal_validation,
    score_germline,
    score_somatic,
    swap_gwas_alleles,
    validate_gwas_ssf_v110,
)

FIXTURES = json.loads((REPO_ROOT / "shared" / "fixtures" / "golden_clinical_cases.json").read_text(encoding="utf-8"))


def test_acmg_sf_v33_has_exact_84_genes() -> None:
    assert len(REF["acmg_sf_v33_genes"]) == 84
    for g in ("ABCD1", "CYP27A1", "PLN", "BRCA1", "BRCA2", "TP53", "LDLR", "TTN", "HNF1A", "RPE65", "SMAD3"):
        assert g in REF["acmg_sf_v33_genes"], f"Missing ACMG SF v3.3 gene: {g}"


def test_alphamissense_bergquist_2025_fixtures() -> None:
    for case in FIXTURES["alphamissense_calibration"]:
        res = calibrate_alphamissense(case["score"])
        assert res["calibrated_code"] == case["expected_code"], f"{case['id']}: {res}"
        assert res["points"] == case["expected_points"], f"{case['id']}: {res}"


def test_revel_pejaver_2022_fixtures() -> None:
    for case in FIXTURES["revel_calibration"]:
        res = calibrate_revel(case["score"])
        assert res["calibrated_code"] == case["expected_code"], f"{case['id']}: {res}"
        assert res["points"] == case["expected_points"], f"{case['id']}: {res}"


def test_spliceai_walker_2023_fixtures() -> None:
    for case in FIXTURES["spliceai_calibration"]:
        res = calibrate_spliceai(case["score"])
        assert res["calibrated_code"] == case["expected_code"], f"{case['id']}: {res}"
        assert res["points"] == case["expected_points"], f"{case['id']}: {res}"


def test_germline_clin_gen_svi_rules() -> None:
    for case in FIXTURES["germline_rules"]:
        cid = case["id"]
        inp = case["input"]
        exp = case["expected"]
        res = score_germline(inp)
        by_code = {c["code"]: c for c in res["criteria"]}

        if "pvs1_applied" in exp:
            assert (by_code.get("PVS1", {}).get("status") == "met") is exp["pvs1_applied"], cid
        if "pp3_applied" in exp:
            assert (by_code.get("PP3", {}).get("status") == "met") is exp["pp3_applied"], cid
        if "pm2_points" in exp:
            assert by_code.get("PM2", {}).get("points", 0) == exp["pm2_points"], cid
        if "pp5_excluded" in exp:
            assert by_code.get("PP5", {}).get("points", 0) == 0, cid
            assert by_code.get("PP5", {}).get("status") == "excluded", cid
        if "min_total_points" in exp:
            assert res["total_points"] >= exp["min_total_points"], f"{cid}: {res}"
        if "total_points" in exp:
            assert res["total_points"] == exp["total_points"], f"{cid}: {res}"
        if "pm1_plus_pp3_points" in exp:
            pm1_p = by_code.get("PM1", {}).get("points", 0)
            pp3_p = by_code.get("PP3", {}).get("points", 0)
            assert pm1_p + pp3_p == exp["pm1_plus_pp3_points"], cid
        if "pp1_plus_pp4_points" in exp:
            pp1_p = by_code.get("PP1", {}).get("points", 0)
            pp4_p = by_code.get("PP4", {}).get("points", 0)
            assert pp1_p + pp4_p == exp["pp1_plus_pp4_points"], cid
        if "classification" in exp:
            assert res["class"] == exp["classification"], f"{cid}: {res}"
        if "conflicting_evidence" in exp:
            assert res["conflicting_evidence"] is exp["conflicting_evidence"], cid
        if "loeuf_source" in exp:
            assert res["constraint"]["loeuf_source"] == exp["loeuf_source"], cid
        if "constrained" in exp:
            assert res["constraint"]["constrained"] is exp["constrained"], cid


def test_somatic_horak_2022_and_chip_rules() -> None:
    for case in FIXTURES["somatic_rules"]:
        cid = case["id"]
        inp = case["input"]
        exp = case["expected"]
        res = score_somatic(inp)
        by_code = {c["code"]: c for c in res["horak_oncogenicity"]["criteria"]}

        if "ovs1_applied" in exp:
            assert (by_code.get("OVS1", {}).get("status") == "met") is exp["ovs1_applied"], cid
        if "gene_role" in exp:
            assert res["gene_cancer_role"] == exp["gene_role"], cid
        if "is_chip_candidate" in exp:
            assert (res["chip_flag"]["chip_status"] == "CHIP_CANDIDATE") is exp["is_chip_candidate"], cid
        if "os3_applied" in exp:
            assert (by_code.get("OS3", {}).get("status") == "met") is exp["os3_applied"], cid
        if "om3_applied" in exp:
            assert (by_code.get("OM3", {}).get("status") == "met") is exp["om3_applied"], cid
        if "op3_applied" in exp:
            assert (by_code.get("OP3", {}).get("status") == "met") is exp["op3_applied"], cid
        if "om1_excluded" in exp:
            assert (by_code.get("OM1", {}).get("status") == "excluded") is exp["om1_excluded"], cid
        if "om4_excluded" in exp:
            assert (by_code.get("OM4", {}).get("status") == "excluded") is exp["om4_excluded"], cid
        if "op1_count" in exp:
            assert sum(1 for c in res["horak_oncogenicity"]["criteria"] if c["code"] == "OP1" and c["status"] == "met") == exp["op1_count"], cid


def test_purity_cn_ccf_and_ambiguous_multiplicity() -> None:
    for case in FIXTURES["purity_and_ccf"]:
        if "fold_change" in case:
            cn = calculate_diploid_cn(case["tumor_purity_pct"], case["fold_change"], case["is_male_sex_chrom"])
            assert cn == case["expected_cn"], case["id"]
        else:
            ccf_res = calculate_ccf(case["vaf"], case["tumor_purity_pct"], case["ct"], case["cn_normal"], case["multiplicity"])
            assert ccf_res["ccf"] == case["expected_ccf"], case["id"]
            assert ccf_res["ambiguous_multiplicity"] is case["expected_ambiguous_multiplicity"], case["id"]


def test_wet_lab_orthogonal_validation_matrix() -> None:
    for case in FIXTURES["wet_lab_rules"]:
        res = recommend_orthogonal_validation(case["input"])
        assert res["method"] == case["expected_method"], f"{case['id']}: {res}"


def test_pathogen_nextclade_v3_quadratic_qc() -> None:
    for case in FIXTURES["pathogen_nextclade_qc"]:
        res = calculate_nextclade_qc(case["penalties"])
        assert res["score"] == case["expected_score"], case["id"]
        assert res["status"] == case["expected_status"], case["id"]


def test_cohort_gwas_ssf_v110() -> None:
    sw = FIXTURES["cohort_gwas_ssf"]["allele_swap_test"]
    out = swap_gwas_alleles(sw["beta"], sw["odds_ratio"], sw["eaf"])
    assert out["beta"] == sw["expected_swapped_beta"]
    assert out["odds_ratio"] == sw["expected_swapped_or"]
    assert out["eaf"] == sw["expected_swapped_eaf"]

    zf = FIXTURES["cohort_gwas_ssf"]["z_score_fallback"]
    val = validate_gwas_ssf_v110(zf["columns"], zf["row"])
    assert val["valid"] is zf["expected_valid"]
    assert val["se_coerced_to_zero"] is zf["expected_se_coerced_to_zero"]
    assert val["genome_wide_sig"] is zf["expected_genome_wide_sig"]
