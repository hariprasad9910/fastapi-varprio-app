"""FastAPI v2 REST + SSE + Audit + Report + Cohort Schema Conformance Tests."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

os.environ["VARPRIO_DISABLE_EXTERNAL_ENRICH"] = "1"

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
import jsonschema  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_v2_and_alias() -> None:
    for path in ("/api/v2/health", "/api/health"):
        r = client.get(path)
        assert r.status_code == 200
        d = r.json()
        assert d["status"] == "healthy"
        assert d["version"] == "2.0.0"
        assert "acmg_sf" in d["reference_versions"]


def test_annotate_candidates_sse_results_override_report_audit() -> None:
    payload = {
        "domain": "somatic",
        "genome_build": "GRCh38",
        "mode": "tumor_only",
        "tumor_purity_pct": 60.0,
        "sample_meta": {"case_id": "VP-TEST-001", "sample_id": "FFPE-001"},
        "candidates": [
            {
                "chrom": "chr7", "pos": 55191822, "ref": "T", "alt": "G",
                "gene": "EGFR", "consequence": "missense_variant", "hgvs_c": "c.2573T>G", "hgvs_p": "p.Leu858Arg",
                "dp": 540, "alt_reads": 167, "vaf": 0.309, "revel": 0.941, "alphamissense": 0.994,
                "spliceai_max": 0.01, "hotspot_pos_samples": 120, "hotspot_same_aa_samples": 50,
                "oncokb_level": "1", "civic_level": "A", "gnomad_v4_grpmax_faf95": 0.0,
            },
            {
                "chrom": "chr12", "pos": 25245350, "ref": "C", "alt": "T",
                "gene": "KRAS", "consequence": "missense_variant", "dp": 949, "vaf": 0.03,
            },
            {
                "chrom": "chr2", "pos": 25234373, "ref": "C", "alt": "T",
                "gene": "DNMT3A", "consequence": "missense_variant", "dp": 410, "vaf": 0.04,
            },
        ],
    }
    r = client.post("/api/v2/analyses/annotate-candidates", json=payload)
    assert r.status_code == 202
    job_id = r.json()["job_id"]

    # SSE stream completes
    sse = client.get(f"/api/v2/analyses/{job_id}/events")
    assert sse.status_code == 200
    assert "event: complete" in sse.text

    # Results pagination & filtering
    res = client.get(f"/api/v2/analyses/{job_id}/results?page=1&page_size=10")
    assert res.status_code == 200
    variants = res.json()["variants"]
    assert len(variants) == 3
    by_gene = {v["identity"]["gene"]: v for v in variants}
    assert by_gene["EGFR"]["somatic_assessment"]["amp_actionability"]["tier"] == "Tier I-A"
    assert by_gene["KRAS"]["orthogonal_validation"]["method"] == "Droplet Digital PCR (ddPCR)"
    assert by_gene["DNMT3A"]["somatic_assessment"]["chip_flag"]["chip_status"] == "CHIP_CANDIDATE"

    # Curator PATCH override + immutable audit event
    vid = by_gene["EGFR"]["variant_id"]
    p = client.patch(
        f"/api/v2/analyses/{job_id}/variants/{vid}/assessment",
        json={
            "criteria_overrides": {"OS2": {"strength": "Strong", "status": "met", "direction": "pathogenic"}},
            "reporting_bin": "tier1_actionable",
            "curator_notes": "FDA 1L osimertinib matched.",
            "status": "final",
            "curator_name": "Dr. Rao",
        },
    )
    assert p.status_code == 200
    assert p.json()["curation"]["review_state"] == "final"

    # Report Draft -> Approve -> Revise (requires mandatory edit_reason)
    r_draft = client.post(f"/api/v2/analyses/{job_id}/report", json={"mode": "clia_preview", "action": "approve", "signoff_names": ["Dr. Rao", "Dr. Nair"]})
    assert r_draft.status_code == 200
    assert r_draft.json()["verdict"] == "POSITIVE"
    assert "CLIA/CAP LDT FORMAT PREVIEW" in r_draft.json()["banner"]

    r_bad_rev = client.post(f"/api/v2/analyses/{job_id}/report", json={"mode": "clia_preview", "action": "revise"})
    assert r_bad_rev.status_code == 400

    r_ok_rev = client.post(f"/api/v2/analyses/{job_id}/report", json={"mode": "clia_preview", "action": "revise", "edit_reason": "Added clinical trial link"})
    assert r_ok_rev.status_code == 200
    assert r_ok_rev.json()["version"] == "v2.0"

    # Audit log JSON & CSV
    al = client.get(f"/api/v2/analyses/{job_id}/audit-log")
    assert al.status_code == 200
    assert al.json()["count"] >= 3
    al_csv = client.get(f"/api/v2/analyses/{job_id}/audit-log?format=csv")
    assert al_csv.status_code == 200 and "ASSESSMENT_UPDATED" in al_csv.text


def test_stream_upload_vcf_and_cleanup() -> None:
    vcf = (
        "##fileformat=VCFv4.2\n"
        "##INFO=<ID=CSQ,Number=.,Type=String,Description=\"Format: Allele|Consequence|IMPACT|SYMBOL|MANE_SELECT|HGVSc|HGVSp|REVEL|AlphaMissense|SpliceAI_DS_max|gnomAD41_AF_popmax\">\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tSAMPLE1\n"
        "chr2\t166001520\trs121917953\tG\tA\t990\tPASS\tCSQ=A|stop_gained|HIGH|SCN1A|NM_001165963.4|c.4933C>T|p.Arg1645*|||0.02|0.0\tGT:DP:GQ:AD\t0/1:64:99:33,31\n"
    )
    r = client.post(
        "/api/v2/analyses/stream-upload",
        files={"vcf_file": ("dravet.vcf", vcf.encode(), "text/plain")},
        data={"domain": "germline", "genome_build": "GRCh38", "mode": "singleton"},
    )
    assert r.status_code == 202
    job_id = r.json()["job_id"]
    res = client.get(f"/api/v2/analyses/{job_id}/results")
    assert res.status_code == 200
    v = res.json()["variants"][0]
    assert v["identity"]["gene"] == "SCN1A"
    # Singleton with no PS2/PP4: PVS1(+8) + PM2_Supporting(+1) = +9 pts -> Likely Pathogenic (ClinGen SVI PM2 cap!)
    assert v["germline_assessment"]["total_points"] == 9
    assert v["germline_assessment"]["class"] == "Likely Pathogenic"
    assert v["orthogonal_validation"]["method"] == "No Routine Confirmation Required"


def test_edge_sample_cohorts_conform_to_case_v2_schema() -> None:
    schema = json.loads((REPO_ROOT / "shared" / "schemas" / "case_v2.schema.json").read_text(encoding="utf-8"))
    cohorts_dir = REPO_ROOT / "frontend" / "public" / "cohorts" / "v2"
    files = sorted(cohorts_dir.glob("*.json"))
    assert len(files) == 4, f"Expected 4 sample cohorts, found {len(files)}"
    for fp in files:
        data = json.loads(fp.read_text(encoding="utf-8"))
        jsonschema.validate(instance=data, schema=schema)
