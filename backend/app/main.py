"""Production FastAPI application for Dual-Mode Human Variant Prioritization (Stages 1-8)."""
from __future__ import annotations

from collections import OrderedDict
import csv
import io
import json
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from dataclasses import asdict
from app.models.schemas import AssayProfile, PipelineConfig, PipelineRunResponse
from app.services.assay_profiles import ASSAY_PROFILES
from app.services.pipeline_engine import run_prioritization_pipeline
from app.services.sample_data import (
    GERMLINE_WGS_VCF,
    SINGLETON_ANNOVAR_VCF,
    SINGLETON_HPO,
    SINGLETON_RNA_TSV,
    SOMATIC_HPO,
    SOMATIC_ONCOLOGY_VCF,
    SOMATIC_SV_TSV,
    SOMATIC_WGS_VCF,
    TRIO_HPO,
    TRIO_PED,
    TRIO_RNA_TSV,
    TRIO_SV_TSV,
    TRIO_VEP_VCF,
)
from app.services.vcf_parser import (
    decode_vcf_bytes,
    parse_annotsv_tsv,
    parse_drop_rnaseq_tsv,
    parse_hpo_terms,
    parse_ped,
    parse_vcf,
)
from app.services.visualizer import render_chart_bytes, render_pdf_clinical_report

app = FastAPI(
    title="VarPrio Assay-Calibrated Variant Prioritization API",
    description=(
        "Production 8-Stage Assay-Calibrated (Germline WES, Germline WGS, Somatic WES, Somatic WGS) "
        "Human Variant Prioritization Engine supporting VEP & ANNOVAR VCFs, ClinGen SVI rules, "
        "AMP/ASCO/CAP Tiers I–IV, Gene-of-Interest Optimization, and Publication Quality PNG / PDF / LZW TIFF exports."
    ),
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Bounded in-memory store of raw inputs + latest run results for instant re-optimization & exports
MAX_CACHED_RUNS = 30
RUN_STORE: OrderedDict[str, dict] = OrderedDict()


def _cache_run(run_id: str, payload: dict) -> None:
    RUN_STORE[run_id] = payload
    RUN_STORE.move_to_end(run_id)
    while len(RUN_STORE) > MAX_CACHED_RUNS:
        RUN_STORE.popitem(last=False)


def _get_cached_run(run_id: str) -> dict:
    entry = RUN_STORE.get(run_id)
    if not entry:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found or expired. Please re-run the pipeline.")
    RUN_STORE.move_to_end(run_id)
    return entry


@app.get("/api/health")
def health_check() -> dict:
    return {"status": "healthy", "service": "varprio-fastapi", "version": "1.2.0", "cached_runs": len(RUN_STORE)}


@app.get("/api/assay-profiles")
def list_assay_profiles() -> dict:
    """Return benchmark configuration profiles for Germline WES, Germline WGS, Somatic WES, and Somatic WGS."""
    return {k: asdict(v) for k, v in ASSAY_PROFILES.items()}


@app.get("/api/config/defaults", response_model=PipelineConfig)
def get_default_config() -> PipelineConfig:
    return PipelineConfig()


@app.post("/api/pipeline/run", response_model=PipelineRunResponse)
async def run_pipeline(
    vcf_file: Optional[UploadFile] = File(default=None),
    ped_file: Optional[UploadFile] = File(default=None),
    hpo_file: Optional[UploadFile] = File(default=None),
    sv_file: Optional[UploadFile] = File(default=None),
    rna_file: Optional[UploadFile] = File(default=None),
    hpo_text: Optional[str] = Form(default=None),
    assay_profile: Optional[str] = Form(default=None),
    config_json: Optional[str] = Form(default=None),
    preset_cohort: Optional[str] = Form(default=None),
    demo_dataset: Optional[str] = Form(default=None),
) -> PipelineRunResponse:
    """Execute the 8-stage pipeline from uploaded VCF/PED/HPO/SV/RNA files or a reference clinical cohort."""
    try:
        config = PipelineConfig(**json.loads(config_json)) if config_json else PipelineConfig()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid config_json: {exc}") from exc

    if assay_profile:
        try:
            config.assay_profile = AssayProfile(assay_profile)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid assay_profile '{assay_profile}'. Must be germline_wes, germline_wgs, somatic_wes, or somatic_wgs.") from exc

    ped_text = ""
    hpo_raw = hpo_text or ""
    sv_raw = ""
    rna_raw = ""
    cohort_key = preset_cohort or demo_dataset

    if cohort_key == "trio_vep":
        vcf_text = TRIO_VEP_VCF
        ped_text = TRIO_PED
        if not hpo_raw.strip():
            hpo_raw = TRIO_HPO
        sv_raw = TRIO_SV_TSV
        rna_raw = TRIO_RNA_TSV
        if config.assay_profile is None:
            config.assay_profile = AssayProfile.GERMLINE_WES
    elif cohort_key == "singleton_annovar":
        vcf_text = SINGLETON_ANNOVAR_VCF
        if not hpo_raw.strip():
            hpo_raw = SINGLETON_HPO
        rna_raw = SINGLETON_RNA_TSV
        if config.assay_profile is None:
            config.assay_profile = AssayProfile.GERMLINE_WES
    elif cohort_key == "germline_wgs":
        vcf_text = GERMLINE_WGS_VCF
        ped_text = TRIO_PED
        if not hpo_raw.strip():
            hpo_raw = TRIO_HPO
        sv_raw = TRIO_SV_TSV
        rna_raw = TRIO_RNA_TSV
        if config.assay_profile is None:
            config.assay_profile = AssayProfile.GERMLINE_WGS
    elif cohort_key in {"somatic_oncology", "somatic_wes"}:
        vcf_text = SOMATIC_ONCOLOGY_VCF
        if not hpo_raw.strip():
            hpo_raw = SOMATIC_HPO
        sv_raw = SOMATIC_SV_TSV
        if config.assay_profile is None and "analysis_context" not in (config_json or ""):
            config.assay_profile = AssayProfile.SOMATIC_WES
    elif cohort_key == "somatic_wgs":
        vcf_text = SOMATIC_WGS_VCF
        if not hpo_raw.strip():
            hpo_raw = SOMATIC_HPO
        sv_raw = SOMATIC_SV_TSV
        if config.assay_profile is None:
            config.assay_profile = AssayProfile.SOMATIC_WGS
    elif vcf_file is not None:
        raw_bytes = await vcf_file.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Uploaded VCF file is empty.")
        vcf_text = decode_vcf_bytes(raw_bytes)
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide vcf_file (with assay_profile: germline_wes, germline_wgs, somatic_wes, or somatic_wgs) or preset_cohort.",
        )

    if ped_file is not None:
        ped_text = (await ped_file.read()).decode("utf-8", errors="replace")
    if hpo_file is not None:
        hpo_raw = (hpo_raw + "\n" + (await hpo_file.read()).decode("utf-8", errors="replace")).strip()
    if sv_file is not None:
        sv_raw = (await sv_file.read()).decode("utf-8", errors="replace")
    if rna_file is not None:
        rna_raw = (await rna_file.read()).decode("utf-8", errors="replace")

    ped = parse_ped(ped_text)
    hpo_terms = parse_hpo_terms(hpo_raw)
    sv_candidates = parse_annotsv_tsv(sv_raw)
    rna_outliers = parse_drop_rnaseq_tsv(rna_raw)

    variants, input_schema, ped = parse_vcf(
        vcf_text=vcf_text,
        ped=ped,
        require_mane=config.require_mane_when_present,
        proband_override=config.proband_id,
    )

    result = run_prioritization_pipeline(
        variants=variants,
        ped=ped,
        hpo_terms=hpo_terms,
        config=config,
        input_schema=input_schema,
        sv_candidates=sv_candidates,
        rna_outliers=rna_outliers,
    )

    _cache_run(
        result.run_id,
        {
            "vcf_text": vcf_text,
            "ped_text": ped_text,
            "hpo_raw": hpo_raw,
            "sv_raw": sv_raw,
            "rna_raw": rna_raw,
            "result": result,
        },
    )
    return result


@app.post("/api/pipeline/reoptimize/{run_id}", response_model=PipelineRunResponse)
def reoptimize_run(run_id: str, config: PipelineConfig) -> PipelineRunResponse:
    """Re-run prioritization on an existing uploaded dataset with updated thresholds or Gene-of-Interest settings."""
    cached = _get_cached_run(run_id)
    ped = parse_ped(cached["ped_text"])
    hpo_terms = parse_hpo_terms(cached["hpo_raw"])
    sv_candidates = parse_annotsv_tsv(cached["sv_raw"])
    rna_outliers = parse_drop_rnaseq_tsv(cached["rna_raw"])

    variants, input_schema, ped = parse_vcf(
        vcf_text=cached["vcf_text"],
        ped=ped,
        require_mane=config.require_mane_when_present,
        proband_override=config.proband_id,
    )

    result = run_prioritization_pipeline(
        variants=variants,
        ped=ped,
        hpo_terms=hpo_terms,
        config=config,
        input_schema=input_schema,
        sv_candidates=sv_candidates,
        rna_outliers=rna_outliers,
    )

    _cache_run(
        result.run_id,
        {
            "vcf_text": cached["vcf_text"],
            "ped_text": cached["ped_text"],
            "hpo_raw": cached["hpo_raw"],
            "sv_raw": cached["sv_raw"],
            "rna_raw": cached["rna_raw"],
            "result": result,
        },
    )
    return result


@app.get("/api/runs/{run_id}", response_model=PipelineRunResponse)
def get_run(run_id: str) -> PipelineRunResponse:
    return _get_cached_run(run_id)["result"]


@app.get("/api/export/chart/{run_id}")
def export_chart(
    run_id: str,
    chart_id: str = Query(default="composite_summary"),
    format: Literal["png", "pdf", "tiff"] = Query(default="png"),
    dpi: int = Query(default=300, ge=150, le=600),
    highlight_genes: Optional[str] = Query(default=None),
    inline: bool = Query(default=False),
) -> Response:
    """Export any visualization in Publication Quality PNG, Vector PDF, or Lossless LZW TIFF."""
    result: PipelineRunResponse = _get_cached_run(run_id)["result"]
    hl = [g.strip() for g in highlight_genes.split(",")] if highlight_genes else result.config.target_genes

    data = render_chart_bytes(
        result=result,
        chart_id=chart_id,
        fmt=format,
        dpi=dpi,
        highlight_genes=hl,
    )

    media_types = {
        "png": "image/png",
        "pdf": "application/pdf",
        "tiff": "image/tiff",
    }
    disp = "inline" if inline else "attachment"
    quality_tag = "publication_quality" if dpi >= 300 else "standard_preview"
    filename = f"varprio_{run_id}_{chart_id}_{quality_tag}.{format}"
    return Response(
        content=data,
        media_type=media_types[format],
        headers={"Content-Disposition": f'{disp}; filename="{filename}"'},
    )


@app.get("/api/export/report/{run_id}")
def export_pdf_report(
    run_id: str,
    highlight_genes: Optional[str] = Query(default=None),
) -> Response:
    """Export complete multi-section PDF Clinical & Pipeline Report with Publication Quality composite figures."""
    result: PipelineRunResponse = _get_cached_run(run_id)["result"]
    hl = [g.strip() for g in highlight_genes.split(",")] if highlight_genes else result.config.target_genes
    pdf_bytes = render_pdf_clinical_report(result=result, highlight_genes=hl)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="varprio_clinical_report_{run_id}.pdf"'},
    )


@app.get("/api/export/table/{run_id}")
def export_table(
    run_id: str,
    format: Literal["csv", "tsv", "json"] = Query(default="csv"),
) -> Response:
    """Export prioritized variants table as CSV, TSV, or JSON."""
    result: PipelineRunResponse = _get_cached_run(run_id)["result"]
    if format == "json":
        return Response(
            content=result.model_dump_json(indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="varprio_results_{run_id}.json"'},
        )

    delimiter = "\t" if format == "tsv" else ","
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=delimiter)
    writer.writerow([
        "Rank", "Assay_Profile", "Gene", "Gene_of_Interest", "Variant_Origin", "Variant_ID", "Chrom", "Pos", "Ref", "Alt",
        "Consequence", "Impact", "MANE_Select", "Primary_Inheritance", "Phasing_Note",
        "Proband_GT", "Proband_DP", "Proband_AB", "Mother_GT", "Mother_AB", "Father_GT", "Father_AB",
        "AF_popmax", "nhomalt", "REVEL", "AlphaMissense", "AlphaMissense_SVI_Tier", "CADD", "SpliceAI_max", "LOEUF",
        "Exomiser_Score", "ACMG_Class", "ACMG_Tier_ID", "Posterior_Prob", "ACMG_Points", "ACMG_Criteria",
        "Somatic_Tier_ID", "Somatic_Oncogenicity", "CCF_Estimate", "Clonality", "LOH_Flag", "CHIP_Flag",
        "Unified_Tier_ID", "Biomarker",
        "Sanger_Required", "Sanger_Reasons", "RNA_Z", "RNA_dPSI", "PS3_Upgraded", "ACMG_Independence_Notes", "Composite_Score",
    ])
    for idx, v in enumerate(result.candidates, start=1):
        writer.writerow([
            idx, result.assay_profile, v.gene, v.gene_of_interest_match, v.variant_origin, v.variant_id, v.chrom, v.pos, v.ref, v.alt,
            v.consequence, v.impact, v.mane_select or "", v.primary_inheritance, v.phasing_note or "",
            v.proband_gt, v.proband_dp or "", v.proband_ab or "", v.mother_gt or "", v.mother_ab or "", v.father_gt or "", v.father_ab or "",
            v.af_popmax if v.af_popmax is not None else "", v.nhomalt if v.nhomalt is not None else "",
            v.revel or "", v.alphamissense or "", v.alphamissense_calibrated_tier or "", v.cadd or "", v.spliceai_max or "", v.loeuf or "",
            v.exomiser_score or "", v.acmg_class, v.acmg_tier_id, v.acmg_posterior_prob, v.acmg_points, ";".join(v.acmg_criteria),
            v.somatic_tier_id or "", v.somatic_oncogenicity or "", v.ccf_estimate or "", v.clonality_label or "", v.loh_flag, v.chip_flag,
            v.unified_tier_id, v.biomarker_note or "",
            v.sanger_required, ";".join(v.sanger_reasons), v.rna_z_score or "", v.rna_dpsi or "", v.ps3_upgraded, ";".join(v.acmg_independence_notes), v.composite_rank_score,
        ])

    buf.seek(0)
    media = "text/tab-separated-values" if format == "tsv" else "text/csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="varprio_candidates_{run_id}.{format}"'},
    )


# Serve static frontend when running locally as a unified FastAPI server
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
if FRONTEND_DIR.exists():
    @app.get("/")
    def serve_index() -> FileResponse:
        return FileResponse(FRONTEND_DIR / "index.html")

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
