"""Comprehensive tests for 4-Assay Profiles (Germline/Somatic WES/WGS), ClinGen SVI, Tier I-IV & Publication Quality Exports."""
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


def test_health_defaults_and_assay_profiles() -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"

    p = client.get("/api/assay-profiles")
    assert p.status_code == 200
    profiles = p.json()
    assert set(profiles.keys()) == {"germline_wes", "germline_wgs", "somatic_wes", "somatic_wgs"}
    assert profiles["germline_wes"]["min_dp"] == 15
    assert profiles["germline_wgs"]["min_dp"] == 10
    assert profiles["somatic_wes"]["min_dp"] == 30
    assert profiles["somatic_wes"]["require_diploid_gq"] is False
    assert profiles["somatic_wgs"]["min_dp"] == 20
    assert profiles["germline_wes"]["loeuf_max"] == 0.60


def test_germline_wes_trio_and_clingen_svi_rules() -> None:
    r = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "trio_vep", "assay_profile": "germline_wes"},
    )
    assert r.status_code == 200
    data = r.json()

    assert data["assay_profile"] == "germline_wes"
    assert data["mode"] == "trio"
    assert data["input_schema"] == "VEP"
    assert data["pedigree"]["detected"] is True
    assert len(data["stage_funnel"]) == 8

    genes = [c["gene"] for c in data["candidates"]]
    assert "SCN1A" in genes
    assert "PMM2" in genes
    assert "ARX" in genes
    assert "ABCA4" in genes
    assert "CACNA1A" not in genes  # Parent AB=0.067 > 0.02 & AD=3 > 1
    assert "PMS2" not in genes     # Stage 7 pseudogene/read-end bias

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
        json={"assay_profile": "germline_wes", "parentage_confirmed": False},
    )
    assert r_pm6.status_code == 200
    scn1a_pm6 = next(c for c in r_pm6.json()["candidates"] if c["gene"] == "SCN1A")
    assert any("PM6(" in cr for cr in scn1a_pm6["acmg_criteria"])
    assert not any("PS2(" in cr for cr in scn1a_pm6["acmg_criteria"])

    # Verify Stage 7 SV integration
    sv_passed = [sv for sv in data["sv_candidates"] if sv["passed_stage7"]]
    assert {sv["sv_id"] for sv in sv_passed} == {"SV_1", "SV_2"}
    assert data["sv_prioritized_count"] == 2


def test_germline_wgs_noncoding_and_giab_masking() -> None:
    r = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "germline_wgs", "assay_profile": "germline_wgs"},
    )
    assert r.status_code == 200
    d = r.json()
    assert d["assay_profile"] == "germline_wgs"
    genes = {c["gene"] for c in d["candidates"]}

    # SCN1A at DP=12x passes Germline WGS (DP>=10x) whereas WES DP>=15x would drop it
    assert "SCN1A" in genes
    # Deep intronic ABCA4 + conserved 5'UTR PTEN (Gnocchi=4.1, PhyloP=5.6) retained
    assert "ABCA4" in genes
    assert "PTEN" in genes
    # GIAB_DIFFICULT PMS2 variant masked in Stage 1
    assert "PMS2" not in genes


def test_somatic_wes_and_somatic_wgs_dual_axis_and_funnel() -> None:
    # Somatic WES on oncology cohort
    r_swes = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "somatic_wes", "assay_profile": "somatic_wes"},
    )
    assert r_swes.status_code == 200
    d_swes = r_swes.json()
    assert d_swes["assay_profile"] == "somatic_wes"
    # Matched normal germline BRCA1 & MTHFR subtracted out-of-scope before Stage 1
    assert d_swes["out_of_scope_count"] == 2
    assert d_swes["out_of_scope_label"] == "2 Germline Out-of-Scope"
    assert d_swes["stage_funnel"][0]["input_count"] == 6

    by_gene = {c["gene"]: c for c in d_swes["candidates"]}
    assert by_gene["EGFR"]["somatic_tier_id"] == "Tier IA"
    assert by_gene["EGFR"]["somatic_oncogenicity"] == "Oncogenic"
    assert by_gene["BRAF"]["somatic_tier_id"] == "Tier IA"
    assert by_gene["PIK3CA"]["somatic_tier_id"] == "Tier IIC"
    assert by_gene["TP53"]["somatic_tier_id"] == "Tier IID"
    assert by_gene["TP53"]["loh_flag"] is True
    assert by_gene["ATR"]["somatic_tier_id"] == "Tier III"
    # F1R2_BIAS KRAS artifact rejected in Stage 1
    assert "KRAS" not in by_gene

    # Somatic WGS on TERT promoter + BRAF + TP53 + PON MSH6
    r_swgs = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "somatic_wgs", "assay_profile": "somatic_wgs"},
    )
    assert r_swgs.status_code == 200
    d_swgs = r_swgs.json()
    wgs_genes = {c["gene"]: c for c in d_swgs["candidates"]}
    assert "TERT" in wgs_genes
    assert wgs_genes["TERT"]["somatic_tier_id"] == "Tier IB"
    assert "BRAF" in wgs_genes
    assert "TP53" in wgs_genes
    assert "MSH6" not in wgs_genes  # PoN artifact rejected in Stage 1

    # Germline WES on oncology cohort separates 6 Somatic Out-of-Scope before Stage 1
    r_gwes = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "somatic_wes", "assay_profile": "germline_wes"},
    )
    assert r_gwes.status_code == 200
    d_gwes = r_gwes.json()
    assert d_gwes["in_scope_variants_count"] == 2
    assert d_gwes["out_of_scope_count"] == 6
    assert d_gwes["out_of_scope_label"] == "6 Somatic Out-of-Scope"
    assert d_gwes["stage_funnel"][0]["input_count"] == 2
    assert {c["gene"] for c in d_gwes["candidates"]} == {"BRCA1"}
    assert d_gwes["sv_prioritized_count"] == 1


def test_clingen_brca1_5266dupc_and_strict_svi_caps() -> None:
    """Verify BRCA1 c.5266dupC scores PVS1(+8)+PM2_Supporting(+1)+PP4(+1)=+10 pts with PP5 disabled and PM2 capped at +1."""
    brca_vcf = (
        "##fileformat=VCFv4.2\n"
        "##INFO=<ID=MQ,Number=1,Type=Float,Description=\"MQ\">\n"
        "##INFO=<ID=CSQ,Number=.,Type=String,Description=\"Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|HGVSc|LoF|gnomAD41_AF_popmax|LOEUF|pLI|CLIN_SIG\">\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPROBAND_BRCA\n"
        "chr17\t43057051\trs80357906\tG\tGC\t990\tPASS\tMQ=60.0;CSQ=GC|frameshift_variant|HIGH|BRCA1|ENST00000357654|NM_007294.4|c.5266dupC|HC|0.00001|0.26|0.95|pathogenic\tGT:DP:GQ:AD\t0/1:65:99:33,32\n"
    )
    r = client.post(
        "/api/pipeline/run",
        files={"vcf_file": ("brca1.vcf", brca_vcf.encode(), "text/plain")},
        data={
            "assay_profile": "germline_wes",
            "hpo_text": "HP:0003002\tBreast carcinoma",
            "config_json": json.dumps({"assay_profile": "germline_wes", "disable_pp5_bp6": False, "pm2_supporting_only": False}),
        },
    )
    assert r.status_code == 200
    d = r.json()
    brca = d["candidates"][0]
    assert brca["gene"] == "BRCA1"
    assert brca["acmg_points"] == 10
    assert brca["acmg_class"] == "Pathogenic"
    assert brca["acmg_tier_id"] == "Class 5 (Pathogenic)"
    assert brca["acmg_criteria"] == ["PVS1(+8)", "PM2_Supporting(+1)", "PP4(+1)"]
    assert not any("PP5" in c for c in brca["acmg_criteria"])


def test_singleton_annovar_and_gene_optimization() -> None:
    r = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "singleton_annovar", "assay_profile": "germline_wes"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["mode"] == "singleton"
    assert data["input_schema"] == "ANNOVAR"
    genes = [c["gene"] for c in data["candidates"]]
    assert {"MYH7", "TTN", "MYBPC3", "CFTR"}.issubset(set(genes))
    assert "APOE" not in genes
    assert "HLA-B" not in genes

    r2 = client.post(
        f"/api/pipeline/reoptimize/{data['run_id']}",
        json={"assay_profile": "germline_wes", "target_genes": ["SCN5A"], "gene_optimization_mode": "filter_only"},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert [c["gene"] for c in d2["candidates"]] == ["SCN5A"]
    assert d2["candidates"][0]["sanger_required"] is True


def test_publication_quality_exports_and_clean_frontend() -> None:
    r = client.post(
        "/api/pipeline/run",
        data={"preset_cohort": "trio_vep", "assay_profile": "germline_wes"},
    )
    assert r.status_code == 200
    run_id = r.json()["run_id"]

    png_res = client.get(f"/api/export/chart/{run_id}?chart_id=composite_summary&format=png&dpi=300")
    assert png_res.status_code == 200
    assert "publication_quality" in png_res.headers["content-disposition"]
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
    assert "Assay_Profile" in csv_res.text and "Unified_Tier_ID" in csv_res.text

    # Verify VarPrio v2.0 UI labels: 3-Phase, 4-Domain, 1-Click Demos, Publication Quality, Render backend preserved
    index_txt = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    assert "Prioritized Variants &amp; Tier I–IV" in index_txt
    assert "Publication Quality" in index_txt
    assert "Instant Clinical Demo Cases (1-Click)" in index_txt
    assert "Phase 1" in index_txt and "Phase 2" in index_txt and "Phase 3" in index_txt
    assert "Germline" in index_txt and "Oncology" in index_txt and "Pathogens" in index_txt and "Cohort" in index_txt
    assert "Waking Cloud Engine (~30s)" in index_txt

    app_txt = (FRONTEND_DIR / "app.js").read_text(encoding="utf-8")
    assert "https://varprio-fastapi-backend.onrender.com" in app_txt
    assert "API Engine Ready" in app_txt

    for fname in ("index.html", "app.js", "demos.js", "style.css"):
        txt = (FRONTEND_DIR / fname).read_text(encoding="utf-8").lower()
        assert "300 dpi" not in txt and "300dpi" not in txt, f"Found '300 dpi' in {fname}"
        assert "netlify" not in txt, f"Found 'netlify' in {fname}"


def test_step_by_step_execution_and_benchmark_layout() -> None:
    # Step 1 only: Stage 1 active, Stages 2-8 bypassed
    r_s1 = client.post(
        "/api/pipeline/run",
        data={
            "preset_cohort": "trio_vep",
            "assay_profile": "germline_wes",
            "config_json": json.dumps({"assay_profile": "germline_wes", "active_stages": [1]}),
        },
    )
    assert r_s1.status_code == 200
    d1 = r_s1.json()
    assert d1["active_stages"] == [1]
    assert d1["stage_funnel"][0]["stage_enabled"] is True
    assert all(st["stage_enabled"] is False for st in d1["stage_funnel"][1:])
    assert d1["sv_candidates"] == []

    # Steps 1 -> 2 progressive: Stages 1-2 active, Stages 3-8 bypassed
    r_s12 = client.post(
        f"/api/pipeline/reoptimize/{d1['run_id']}",
        json={"assay_profile": "germline_wes", "active_stages": [1, 2]},
    )
    assert r_s12.status_code == 200
    d12 = r_s12.json()
    assert d12["active_stages"] == [1, 2]
    assert d12["stage_funnel"][0]["stage_enabled"] is True
    assert d12["stage_funnel"][1]["stage_enabled"] is True
    assert all(st["stage_enabled"] is False for st in d12["stage_funnel"][2:])

    # All 8 steps connected: Stages 1-8 active and SVs integrated
    r_all = client.post(
        f"/api/pipeline/reoptimize/{d1['run_id']}",
        json={"assay_profile": "germline_wes", "active_stages": [1, 2, 3, 4, 5, 6, 7, 8]},
    )
    assert r_all.status_code == 200
    d_all = r_all.json()
    assert d_all["active_stages"] == [1, 2, 3, 4, 5, 6, 7, 8]
    assert all(st["stage_enabled"] is True for st in d_all["stage_funnel"])
    assert d_all["sv_prioritized_count"] == 2

    # Verify collapsible 8-stage drawer, horizontal step bar, action box, and 4-Assay Benchmark tables in frontend
    index_txt = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    assert 'id="thresholdDrawer"' in index_txt
    assert "Customize Statistical &amp; Assay Thresholds (8 Stages)" in index_txt
    assert 'id="stepPipelineBar"' in index_txt
    assert 'id="activeStepCard"' in index_txt
    assert 'id="clinicalActionBox"' in index_txt
    assert 'id="btnReoptimize"' in index_txt
    assert "4-Assay Benchmark Calibration &amp; ClinGen SVI Standards" in index_txt
    assert "Stage 1: Technical Quality &amp; Alignment Filtering" in index_txt
    assert "Stage 6: Prioritization &amp; Clinical Classification" in index_txt
