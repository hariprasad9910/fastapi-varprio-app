"""Comprehensive tests for Dual-Mode, Dual-Context (Germline+Somatic), ClinGen SVI Rules, Tier I-IV & 300 DPI Exports."""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIR = BACKEND_DIR.parent / "frontend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_and_defaults() -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"

    d = client.get("/api/config/defaults")
    assert d.status_code == 200
    cfg = d.json()
    assert cfg["revel_supporting"] == 0.644
    assert cfg["revel_moderate"] == 0.773
    assert cfg["revel_strong"] == 0.932
    assert cfg["pm2_supporting_only"] is True
    assert cfg["disable_pp5_bp6"] is True
    assert cfg["parentage_confirmed"] is True


def test_trio_vep_full_8_stages_and_clingen_rules() -> None:
    r = client.post("/api/pipeline/run", data={"preset_cohort": "trio_vep"})
    assert r.status_code == 200
    data = r.json()

    assert data["mode"] == "trio"
    assert data["input_schema"] == "VEP"
    assert data["pedigree"]["detected"] is True
    assert len(data["stage_funnel"]) == 8

    genes = [c["gene"] for c in data["candidates"]]
    assert "SCN1A" in genes
    assert "PMM2" in genes
    assert "ARX" in genes
    assert "ABCA4" in genes
    assert "CACNA1A" not in genes  # Parental mosaic AB=0.067 > 0.05
    assert "PMS2" not in genes     # Stage 7 pseudogene/read-end bias

    # ClinGen SVI checks on SCN1A (de novo + PM2_Supporting + PS2 + PP3_Moderate + PP4, PP5 disabled)
    scn1a = next(c for c in data["candidates"] if c["gene"] == "SCN1A")
    assert scn1a["acmg_tier_id"] == "Class 5 (Pathogenic)"
    assert scn1a["acmg_posterior_prob"] == ">99%"
    assert any("PM2_Supporting(+1)" in cr for cr in scn1a["acmg_criteria"])
    assert any("PS2(" in cr for cr in scn1a["acmg_criteria"])
    assert not any("PP5" in cr for cr in scn1a["acmg_criteria"])
    assert any("PP5/BP6 removed" in n for n in scn1a["acmg_independence_notes"])

    # Toggle parentage_confirmed=False -> PM6 replaces PS2
    r_pm6 = client.post(
        f"/api/pipeline/reoptimize/{data['run_id']}",
        json={"parentage_confirmed": False},
    )
    assert r_pm6.status_code == 200
    scn1a_pm6 = next(c for c in r_pm6.json()["candidates"] if c["gene"] == "SCN1A")
    assert any("PM6(" in cr for cr in scn1a_pm6["acmg_criteria"])
    assert not any("PS2(" in cr for cr in scn1a_pm6["acmg_criteria"])

    # Verify ABCA4 Stage 8 RNA-seq FRASER PS3 rescue
    abca4_intronic = [c for c in data["candidates"] if c["gene"] == "ABCA4" and "intron" in c["consequence"]]
    assert abca4_intronic and abca4_intronic[0]["ps3_upgraded"] is True
    assert any("PS3_" in crit for crit in abca4_intronic[0]["acmg_criteria"])

    # Verify Stage 7 SV filtering & Tier ID
    sv_passed = [sv for sv in data["sv_candidates"] if sv["passed_stage7"]]
    assert {sv["sv_id"] for sv in sv_passed} == {"SV_1", "SV_2"}
    assert "Tier I" in sv_passed[0]["sv_tier_id"]


def test_somatic_and_dual_screening_tier_i_to_iv() -> None:
    # Dual Germline + Somatic
    r_dual = client.post(
        "/api/pipeline/run",
        data={
            "preset_cohort": "somatic_oncology",
            "config_json": json.dumps({"analysis_context": "dual"}),
        },
    )
    assert r_dual.status_code == 200
    d_dual = r_dual.json()
    by_gene = {c["gene"]: c for c in d_dual["candidates"]}

    assert by_gene["EGFR"]["variant_origin"] == "Somatic"
    assert by_gene["EGFR"]["somatic_tier_id"] == "Tier IA"
    assert by_gene["EGFR"]["somatic_oncogenicity"] == "Oncogenic"

    assert by_gene["BRAF"]["somatic_tier_id"] == "Tier IA"
    assert by_gene["BRCA1"]["variant_origin"] == "Germline"
    assert "Class 5" in by_gene["BRCA1"]["acmg_tier_id"]
    assert by_gene["BRCA1"]["somatic_tier_id"] == "Tier IA"

    assert by_gene["PIK3CA"]["somatic_tier_id"] == "Tier IIC"
    assert by_gene["TP53"]["somatic_tier_id"] == "Tier IID"
    assert by_gene["ATR"]["somatic_tier_id"] == "Tier III"
    assert "MTHFR" not in by_gene  # Tier IV polymorphism excluded

    # Somatic-only scope excludes germline BRCA1
    r_som = client.post(
        f"/api/pipeline/reoptimize/{d_dual['run_id']}",
        json={"analysis_context": "somatic"},
    )
    assert r_som.status_code == 200
    som_genes = {c["gene"] for c in r_som.json()["candidates"]}
    assert "EGFR" in som_genes
    assert "BRCA1" not in som_genes

    # Germline-only scope excludes somatic EGFR/BRAF from Stage 1 funnel denominator and keeps germline BRCA1
    r_germ = client.post(
        f"/api/pipeline/reoptimize/{d_dual['run_id']}",
        json={"analysis_context": "germline"},
    )
    assert r_germ.status_code == 200
    d_germ = r_germ.json()
    assert d_germ["in_scope_variants_count"] == 2
    assert d_germ["out_of_scope_count"] == 5
    assert d_germ["out_of_scope_label"] == "5 Somatic Out-of-Scope"
    assert d_germ["stage_funnel"][0]["input_count"] == 2
    assert d_germ["prioritized_count"] == 1
    assert d_germ["sv_prioritized_count"] == 1
    germ_genes = {c["gene"] for c in d_germ["candidates"]}
    assert germ_genes == {"BRCA1"}

    # Sparse single-hit 300 DPI composite figure renders cleanly with background gray points
    comp_res = client.get(f"/api/export/chart/{d_germ['run_id']}?chart_id=composite_summary&format=png&dpi=300")
    assert comp_res.status_code == 200
    c_img = Image.open(io.BytesIO(comp_res.content))
    assert round(c_img.info.get("dpi", (0, 0))[0]) == 300


def test_clingen_brca1_5266dupc_and_strict_svi_caps() -> None:
    """Verify BRCA1 c.5266dupC scores PVS1(+8)+PM2_Supporting(+1)+PP4(+1)=+10 pts with PP5 disabled and PM2 capped at +1."""
    brca_vcf = (
        "##fileformat=VCFv4.2\n"
        "##INFO=<ID=MQ,Number=1,Type=Float,Description=\"MQ\">\n"
        "##INFO=<ID=CSQ,Number=.,Type=String,Description=\"Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|HGVSc|LoF|gnomAD41_AF_popmax|LOEUF|pLI|CLIN_SIG\">\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPROBAND_BRCA\n"
        "chr17\t43057051\trs80357906\tG\tGC\t990\tPASS\tMQ=60.0;CSQ=GC|frameshift_variant|HIGH|BRCA1|ENST00000357654|NM_007294.4|c.5266dupC|HC|0.00001|0.26|0.95|pathogenic\tGT:DP:GQ:AD\t0/1:65:99:33,32\n"
    )
    # Even if disable_pp5_bp6=False or pm2_supporting_only=False are passed, ClinGen SVI rules are strictly enforced
    r = client.post(
        "/api/pipeline/run",
        files={"vcf_file": ("brca1.vcf", brca_vcf.encode(), "text/plain")},
        data={
            "hpo_text": "HP:0003002\tBreast carcinoma",
            "config_json": json.dumps({"disable_pp5_bp6": False, "pm2_supporting_only": False}),
        },
    )
    assert r.status_code == 200
    d = r.json()
    assert len(d["candidates"]) == 1
    brca = d["candidates"][0]
    assert brca["gene"] == "BRCA1"
    assert brca["acmg_points"] == 10
    assert brca["acmg_class"] == "Pathogenic"
    assert brca["acmg_tier_id"] == "Class 5 (Pathogenic)"
    assert brca["acmg_criteria"] == ["PVS1(+8)", "PM2_Supporting(+1)", "PP4(+1)"]
    assert not any("PP5" in c for c in brca["acmg_criteria"])
    assert any("informational badge only" in n for n in brca["acmg_independence_notes"])


def test_singleton_annovar_and_gene_optimization() -> None:
    r = client.post("/api/pipeline/run", data={"preset_cohort": "singleton_annovar"})
    assert r.status_code == 200
    data = r.json()

    assert data["mode"] == "singleton"
    assert data["input_schema"] == "ANNOVAR"
    genes = [c["gene"] for c in data["candidates"]]
    assert "MYH7" in genes
    assert "TTN" in genes
    assert "MYBPC3" in genes
    assert "APOE" not in genes
    assert "HLA-B" not in genes

    run_id = data["run_id"]
    r2 = client.post(
        f"/api/pipeline/reoptimize/{run_id}",
        json={"target_genes": ["SCN5A"], "gene_optimization_mode": "filter_only"},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert all(c["gene"] == "SCN5A" for c in d2["candidates"])
    assert d2["candidates"][0]["gene_of_interest_match"] is True
    assert d2["candidates"][0]["sanger_required"] is True


def test_high_res_exports_and_clean_frontend() -> None:
    r = client.post("/api/pipeline/run", data={"preset_cohort": "trio_vep"})
    assert r.status_code == 200
    run_id = r.json()["run_id"]

    png_res = client.get(f"/api/export/chart/{run_id}?chart_id=acmg_exomiser_quadrant&format=png&dpi=300")
    assert png_res.status_code == 200
    img = Image.open(io.BytesIO(png_res.content))
    assert round(img.info.get("dpi", (0, 0))[0]) == 300

    pdf_res = client.get(f"/api/export/chart/{run_id}?chart_id=composite_summary&format=pdf&dpi=300")
    assert pdf_res.status_code == 200 and pdf_res.content[:4] == b"%PDF"

    tiff_res = client.get(f"/api/export/chart/{run_id}?chart_id=insilico_heatmap&format=tiff&dpi=300")
    assert tiff_res.status_code == 200
    t_img = Image.open(io.BytesIO(tiff_res.content))
    assert t_img.format == "TIFF"

    rep_res = client.get(f"/api/export/report/{run_id}")
    assert rep_res.status_code == 200 and rep_res.content[:4] == b"%PDF"

    csv_res = client.get(f"/api/export/table/{run_id}?format=csv")
    assert csv_res.status_code == 200
    assert "Unified_Tier_ID" in csv_res.text

    # Verify frontend tab text & absence of "demo" / deployment block
    index_txt = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    assert "Prioritized Variants &amp; Tier I–IV" in index_txt
    assert "Tier I–V" not in index_txt

    for fname in ("index.html", "app.js", "style.css"):
        txt = (FRONTEND_DIR / fname).read_text(encoding="utf-8").lower()
        assert "demo" not in txt, f"Found 'demo' in {fname}"
        assert "netlify" not in txt, f"Found 'netlify' in {fname}"
        assert "hugging face" not in txt, f"Found 'hugging face' in {fname}"
