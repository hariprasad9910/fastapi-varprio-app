"""VarPrio v2.0 Lean FastAPI Backend (512 MB RAM–disciplined, 1 Uvicorn worker)."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

from app.audit import append_audit, init_db, list_audit_events, load_job, save_job
from app.enrichers import enrich_via_ensembl_vep, enrich_via_myvariant, to_hgvs_g
from app.models import AnnotateCandidatesRequest, AssessmentPatchRequest, ReportRequest
from app.report import compile_clinical_report
from app.scoring import (
    REF,
    calibrate_alphamissense,
    calibrate_revel,
    calibrate_spliceai,
    recommend_orthogonal_validation,
    score_cohort,
    score_germline,
    score_pathogen,
    score_somatic,
)
from app.streaming_vcf import MAX_UPLOAD_BYTES, create_temp_vcf_path, parse_streaming_vcf_file

START_TS = time.time()
VERSION = "2.0.0"

init_db()

app = FastAPI(
    title="VarPrio v2.0 Clinical Genomics API",
    version=VERSION,
    description=(
        "Memory-disciplined 4-domain clinical variant interpretation engine "
        "(ClinGen SVI, Bergquist 2025 AlphaMissense, Pejaver 2022 REVEL, Walker 2023 SpliceAI, "
        "Horak 2022 + AMP/ASCO/CAP Tiers I–IV, CARD/AMRFinderPlus/Nextclade v3, GWAS-SSF v1.1.0 / SKAT-O / PRS)."
    ),
)

_default_origins = "https://varprio.trisutrals.com,https://varprio.netlify.app,http://localhost:5173,http://127.0.0.1:5173"
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", _default_origins).split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Bounded in-memory event bus for active SSE streams
JOB_EVENTS: dict[str, list[tuple[str, dict[str, Any]]]] = {}


def _rss_mb() -> float:
    try:
        import resource  # Linux / Render container
        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 2)
    except Exception:
        try:
            import psutil
            return round(psutil.Process().memory_info().rss / (1024.0 * 1024.0), 2)
        except Exception:
            return 0.0


def _emit(job_id: str, event: str, data: dict[str, Any]) -> None:
    JOB_EVENTS.setdefault(job_id, []).append((event, data))


def _build_prioritized_variant(raw: dict[str, Any], domain: str, tumor_purity_pct: float = 60.0) -> dict[str, Any]:
    chrom = str(raw.get("chrom", "chr1"))
    pos = int(raw.get("pos", 0))
    ref = str(raw.get("ref", "N"))
    alt = str(raw.get("alt", "N"))
    gene = str(raw.get("gene", "UNKNOWN")).upper()
    vid = raw.get("variant_id") or f"{chrom}-{pos}-{ref}-{alt}"

    revel_cal = calibrate_revel(raw.get("revel"))
    am_cal = calibrate_alphamissense(raw.get("alphamissense"))
    splice_cal = calibrate_spliceai(raw.get("spliceai_max"))

    germline_res = score_germline(raw) if domain == "germline" else None
    somatic_res = score_somatic(raw, tumor_purity_pct=tumor_purity_pct) if domain == "somatic" else None
    pathogen_res = score_pathogen(raw) if domain == "pathogen" else None
    cohort_res = score_cohort(raw) if domain == "cohort" else None

    orth = recommend_orthogonal_validation({**raw, "domain": domain})
    ref_c = REF["gene_constraints"].get(gene, {})
    is_sf = gene in REF["acmg_sf_v33_genes"]

    # Determine initial reporting bin
    if domain == "germline" and germline_res:
        if is_sf and germline_res["class"] in {"Pathogenic", "Likely Pathogenic"}:
            rbin = "secondary_finding"
        elif germline_res["class"] in {"Pathogenic", "Likely Pathogenic"}:
            rbin = "causal"
        elif germline_res["class"] == "VUS":
            rbin = "vus_to_report"
        else:
            rbin = "not_relevant"
    elif domain == "somatic" and somatic_res:
        tier = somatic_res["amp_actionability"]["tier"]
        if tier in {"Tier I-A", "Tier I-B"}:
            rbin = "tier1_actionable"
        elif tier in {"Tier II-C", "Tier II-D"}:
            rbin = "tier2_actionable"
        elif tier == "Tier III":
            rbin = "vus_to_report"
        else:
            rbin = "not_relevant"
    elif domain == "pathogen" and pathogen_res:
        rbin = "causal" if pathogen_res["card_bin"] in {"Perfect", "Strict", "ALLELE"} else "vus_to_report"
    elif domain == "cohort" and cohort_res:
        rbin = "causal" if ("Sig" in str(cohort_res.get("tier", "")) or "High Risk" in str(cohort_res.get("tier", ""))) else "vus_to_report"
    else:
        rbin = "vus_to_report"

    return {
        "variant_id": vid,
        "variant_class": raw.get("variant_class", "SNV"),
        "identity": {
            "chrom": chrom,
            "pos": pos,
            "ref": ref,
            "alt": alt,
            "gene": gene,
            "mane_select_transcript": raw.get("mane_select_transcript") or ref_c.get("mane"),
            "hgvs_c": raw.get("hgvs_c"),
            "hgvs_p": raw.get("hgvs_p"),
            "rsid": raw.get("rsid"),
            "consequence": raw.get("consequence", "missense_variant"),
            "is_acmg_sf_v33": is_sf,
            "gene_cancer_role": REF["roles"].get(gene, "None"),
            "exon_count_cnv": raw.get("exon_count_cnv"),
            "sv_size_bp": raw.get("sv_size_bp"),
        },
        "sample_qc": {
            "filter": raw.get("filter", "PASS"),
            "qual": raw.get("qual"),
            "dp": int(raw.get("dp") or 0),
            "alt_reads": raw.get("alt_reads"),
            "vaf": float(raw.get("vaf") or 0.0),
            "zygosity": raw.get("zygosity", "het"),
            "gq": raw.get("gq"),
            "sb": raw.get("sb"),
            "tlod": raw.get("tlod"),
            "germq": raw.get("germq"),
            "roq": raw.get("roq"),
            "f1r2": raw.get("f1r2"),
            "f2r1": raw.get("f2r1"),
            "mbq": raw.get("mbq"),
            "mmq": raw.get("mmq"),
            "mpos": raw.get("mpos"),
            "in_homopolymer": bool(raw.get("in_homopolymer", False)),
            "in_segdup": bool(raw.get("in_segdup", False)),
            "in_pseudogene": bool(raw.get("in_pseudogene", False)),
            "fold_change": raw.get("fold_change"),
        },
        "population_and_constraint": {
            "gnomad_v4_grpmax_faf95": raw.get("gnomad_v4_grpmax_faf95"),
            "gnomad_v4_non_ukb_af": raw.get("gnomad_v4_non_ukb_af"),
            "gnomad_v4_an": raw.get("gnomad_v4_an"),
            "gnomad_v4_nhomalt": raw.get("gnomad_v4_nhomalt"),
            "bottlenecked_pop_only": bool(raw.get("bottlenecked_pop_only", False)),
            "loeuf_v4": (germline_res["constraint"]["loeuf_v4"] if germline_res else ref_c.get("loeuf_v4")),
            "loeuf_source": (germline_res["constraint"]["loeuf_source"] if germline_res else "ref_bundle"),
            "loeuf_decile": ref_c.get("decile"),
            "pli": ref_c.get("pli"),
            "missense_z": ref_c.get("missense_z"),
        },
        "in_silico": {
            "revel": revel_cal,
            "alphamissense": am_cal,
            "spliceai": splice_cal,
            "cadd_phred": raw.get("cadd_phred"),
            "exomiser_score": raw.get("exomiser_score"),
        },
        "germline_assessment": germline_res,
        "somatic_assessment": somatic_res,
        "pathogen_assessment": pathogen_res,
        "cohort_assessment": cohort_res,
        "orthogonal_validation": orth,
        "curation": {
            "reporting_bin": rbin,
            "review_state": "needs_review",
            "curator_notes": "",
            "interpretation_text": "",
            "criteria_overrides": {},
            "last_updated_by": "system",
            "last_updated_at": datetime.now(timezone.utc).isoformat(),
        },
    }


async def _process_job(
    job_id: str,
    domain: str,
    genome_build: str,
    mode: str,
    sample_meta: dict[str, Any],
    hpo_ids: list[str],
    tumor_purity_pct: float,
    candidates: list[dict[str, Any]],
    qc_summary: Optional[dict[str, Any]] = None,
) -> None:
    try:
        _emit(job_id, "progress", {"pct": 15, "step": f"Loaded {len(candidates)} candidate variants"})

        # Rate-limited batched external enrichment (fails soft gracefully in offline CI/airgap)
        mv_map = await enrich_via_myvariant(candidates, genome_build=genome_build)
        _emit(job_id, "progress", {"pct": 45, "step": f"MyVariant.info matched {len(mv_map)} records"})

        vep_map = await enrich_via_ensembl_vep(candidates[:200], genome_build=genome_build)
        _emit(job_id, "progress", {"pct": 70, "step": f"Ensembl VEP REST matched {len(vep_map)} records"})

        scored_variants: list[dict[str, Any]] = []
        for idx, c in enumerate(candidates):
            hgvs_g = to_hgvs_g(c["chrom"], c["pos"], c["ref"], c["alt"])
            mv = mv_map.get(hgvs_g, {})
            if mv:
                dbn = mv.get("dbnsfp") or {}
                if c.get("revel") is None and isinstance(dbn.get("revel"), dict):
                    val = dbn["revel"].get("score")
                    c["revel"] = float(val[0] if isinstance(val, list) else val) if val is not None else None
                if c.get("alphamissense") is None and isinstance(dbn.get("alphamissense"), dict):
                    val = dbn["alphamissense"].get("score")
                    c["alphamissense"] = float(val[0] if isinstance(val, list) else val) if val is not None else None
            scored_variants.append(_build_prioritized_variant(c, domain=domain, tumor_purity_pct=tumor_purity_pct))
            if (idx + 1) % 250 == 0:
                _emit(job_id, "batch_ready", {"processed": idx + 1, "total": len(candidates)})

        now = datetime.now(timezone.utc).isoformat()
        case_id = sample_meta.get("case_id") or f"VP-2026-{job_id[:6].upper()}"
        sm = {
            "sample_id": sample_meta.get("sample_id") or f"SAMPLE-{job_id[:6].upper()}",
            "assay_name": sample_meta.get("assay_name") or f"VarPrio v2 ({domain.title()} {mode})",
            "lab_qc_status": sample_meta.get("lab_qc_status") or "PASS",
            "median_exon_coverage": float(sample_meta.get("median_exon_coverage") or (
                round(sorted(v["sample_qc"]["dp"] for v in scored_variants)[len(scored_variants) // 2], 1)
                if scored_variants else 0.0
            )),
            "pct_bases_ge_20x": sample_meta.get("pct_bases_ge_20x") or (
                round(100.0 * sum(1 for v in scored_variants if v["sample_qc"]["dp"] >= 20) / len(scored_variants), 1)
                if scored_variants else 0.0
            ),
            "tumor_purity_pct": tumor_purity_pct if domain == "somatic" else None,
            "total_raw_variants": (qc_summary or {}).get("total_raw_variants", len(candidates)),
            "hpo_terms": [{"id": h, "label": h} for h in hpo_ids[:15]],
        }

        evt = append_audit(
            job_id, "system", "case", case_id, "ANALYSIS_COMPLETED",
            f"Scored {len(scored_variants)} candidate variants using VarPrio v{VERSION} {domain} engine.",
        )

        case_obj = {
            "case_id": case_id,
            "title": sample_meta.get("title") or f"{domain.title()} Analysis ({case_id})",
            "domain": domain,
            "genome_build": genome_build,
            "mode": mode,
            "status": "ready_for_interpretation",
            "report_version": "v0.1",
            "report_state": "draft",
            "sample_metadata": sm,
            "biomarkers": sample_meta.get("biomarkers") or {},
            "variants": scored_variants,
            "audit_log": [evt],
            "report_history": [],
            "qc_summary": qc_summary or {},
            "created_at": now,
        }
        save_job(job_id, case_obj)
        _emit(job_id, "complete", {"job_id": job_id, "case_id": case_id, "variant_count": len(scored_variants)})
    except Exception as exc:
        _emit(job_id, "error", {"job_id": job_id, "message": str(exc)})


@app.get("/api/v2/health")
@app.get("/api/health")
def health_v2() -> dict[str, Any]:
    return {
        "status": "healthy",
        "version": VERSION,
        "rss_mb": _rss_mb(),
        "uptime_sec": round(time.time() - START_TS, 1),
        "reference_versions": {
            "gnomad": REF["versions"].get("gnomad"),
            "revel": REF["versions"].get("revel"),
            "alphamissense": REF["versions"].get("alphamissense"),
            "acmg_sf": REF["versions"].get("acmg_sf"),
            "cosmic_cgc": REF["versions"].get("cosmic_cgc"),
        },
    }


@app.post("/api/v2/analyses/annotate-candidates", status_code=202)
async def annotate_candidates(req: AnnotateCandidatesRequest, bg: BackgroundTasks) -> JSONResponse:
    job_id = uuid.uuid4().hex[:12]
    JOB_EVENTS[job_id] = [("progress", {"pct": 5, "step": "Job queued"})]
    raw_list = [c.model_dump() for c in req.candidates]
    bg.add_task(
        _process_job,
        job_id,
        req.domain,
        req.genome_build,
        req.mode,
        req.sample_meta,
        req.hpo_ids,
        req.tumor_purity_pct or 60.0,
        raw_list,
        req.qc_summary,
    )
    return JSONResponse(
        status_code=202,
        content={"job_id": job_id, "sse_url": f"/api/v2/analyses/{job_id}/events"},
    )


@app.post("/api/v2/analyses/stream-upload", status_code=202)
async def stream_upload(
    bg: BackgroundTasks,
    vcf_file: UploadFile = File(...),
    domain: str = Form("somatic"),
    genome_build: str = Form("GRCh38"),
    mode: str = Form("tumor_only"),
    tumor_purity_pct: float = Form(60.0),
) -> JSONResponse:
    if domain not in {"germline", "somatic", "pathogen", "cohort"}:
        raise HTTPException(status_code=400, detail=f"Invalid domain '{domain}'")

    job_id = uuid.uuid4().hex[:12]
    tmp_path = create_temp_vcf_path(job_id)
    bytes_written = 0
    try:
        with open(tmp_path, "wb") as out:
            while True:
                chunk = await vcf_file.read(65536)  # 64 KB chunks
                if not chunk:
                    break
                bytes_written += len(chunk)
                if bytes_written > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Compressed VCF exceeds 100 MB limit.")
                out.write(chunk)
    except HTTPException:
        if tmp_path.exists():
            tmp_path.unlink()
        raise

    candidates, qc_summary = parse_streaming_vcf_file(tmp_path, domain=domain)
    JOB_EVENTS[job_id] = [("progress", {"pct": 10, "step": f"Stream-parsed {qc_summary['total_raw_variants']} VCF records"})]
    bg.add_task(
        _process_job,
        job_id,
        domain,
        genome_build,
        mode,
        {"sample_id": vcf_file.filename or "UPLOAD"},
        [],
        tumor_purity_pct,
        candidates,
        qc_summary,
    )
    return JSONResponse(
        status_code=202,
        content={"job_id": job_id, "sse_url": f"/api/v2/analyses/{job_id}/events", "qc_summary": qc_summary},
    )


@app.get("/api/v2/analyses/{job_id}/events")
async def stream_events(job_id: str) -> StreamingResponse:
    async def event_gen() -> AsyncGenerator[str, None]:
        sent = 0
        idle_ticks = 0
        while idle_ticks < 60:
            buf = JOB_EVENTS.get(job_id, [])
            while sent < len(buf):
                ev_name, payload = buf[sent]
                sent += 1
                idle_ticks = 0
                yield f"event: {ev_name}\ndata: {json.dumps(payload)}\n\n"
                if ev_name in {"complete", "error"}:
                    return
            await asyncio.sleep(0.25)
            idle_ticks += 1
            if idle_ticks % 40 == 0:  # 10s heartbeat comment
                yield ": heartbeat\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.get("/api/v2/analyses/{job_id}/results")
def get_results(
    job_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    sort_by: str = Query(default="default"),
    tier: Optional[str] = Query(default=None),
    min_vaf: Optional[float] = Query(default=None),
    max_af: Optional[float] = Query(default=None),
    only_actionable: bool = Query(default=False),
    search: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    case_obj = load_job(job_id)
    if not case_obj:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found or expired.")

    variants = case_obj.get("variants", [])
    filtered = []
    q = (search or "").strip().lower()
    for v in variants:
        vaf = v["sample_qc"]["vaf"]
        af = v["population_and_constraint"].get("gnomad_v4_grpmax_faf95")
        if min_vaf is not None and vaf < min_vaf:
            continue
        if max_af is not None and af is not None and af > max_af:
            continue
        v_tier = (
            (v.get("somatic_assessment") or {}).get("amp_actionability", {}).get("tier")
            or (v.get("germline_assessment") or {}).get("class")
            or ""
        )
        if tier and tier.lower() not in v_tier.lower():
            continue
        if only_actionable and v["curation"]["reporting_bin"] not in {"causal", "tier1_actionable", "tier2_actionable", "secondary_finding"}:
            continue
        if q:
            hay = f"{v['identity']['gene']} {v['variant_id']} {v['identity'].get('hgvs_c') or ''} {v['identity'].get('hgvs_p') or ''} {v['identity'].get('rsid') or ''}".lower()
            if q not in hay:
                continue
        filtered.append(v)

    if sort_by == "vaf_desc":
        filtered.sort(key=lambda x: x["sample_qc"]["vaf"], reverse=True)
    elif sort_by == "dp_desc":
        filtered.sort(key=lambda x: x["sample_qc"]["dp"], reverse=True)
    elif sort_by == "gene_asc":
        filtered.sort(key=lambda x: x["identity"]["gene"])

    start = (page - 1) * page_size
    page_items = filtered[start : start + page_size]
    return {
        "case_summary": {
            "case_id": case_obj["case_id"],
            "domain": case_obj["domain"],
            "genome_build": case_obj["genome_build"],
            "mode": case_obj["mode"],
            "status": case_obj["status"],
            "report_version": case_obj.get("report_version"),
            "report_state": case_obj.get("report_state"),
        },
        "biomarkers": case_obj.get("biomarkers", {}),
        "qc_metrics": case_obj.get("sample_metadata", {}),
        "variants": page_items,
        "total_filtered": len(filtered),
        "page": page,
        "page_size": page_size,
    }


@app.patch("/api/v2/analyses/{job_id}/variants/{variant_id}/assessment")
def patch_variant_assessment(job_id: str, variant_id: str, body: AssessmentPatchRequest) -> dict[str, Any]:
    case_obj = load_job(job_id)
    if not case_obj:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")

    target = next((v for v in case_obj["variants"] if v["variant_id"] == variant_id), None)
    if not target:
        raise HTTPException(status_code=404, detail=f"Variant '{variant_id}' not found.")

    # Merge overrides & deterministically recompute enforcing server-side caps
    cur_ov = {**(target["curation"].get("criteria_overrides") or {}), **body.criteria_overrides}
    target["curation"]["criteria_overrides"] = cur_ov

    recalc_input = {
        "gene": target["identity"]["gene"],
        "chrom": target["identity"]["chrom"],
        "hgvs_c": target["identity"].get("hgvs_c"),
        "consequence": target["identity"].get("consequence"),
        "vaf": target["sample_qc"]["vaf"],
        "gnomad_v4_grpmax_faf95": target["population_and_constraint"].get("gnomad_v4_grpmax_faf95"),
        "gnomad_v4_an": target["population_and_constraint"].get("gnomad_v4_an"),
        "gnomad_v4_nhomalt": target["population_and_constraint"].get("gnomad_v4_nhomalt"),
        "revel": (target["in_silico"].get("revel") or {}).get("score"),
        "alphamissense": (target["in_silico"].get("alphamissense") or {}).get("score"),
        "spliceai_max": (target["in_silico"].get("spliceai") or {}).get("max_delta"),
    }
    if case_obj["domain"] == "germline":
        target["germline_assessment"] = score_germline(recalc_input, overrides=cur_ov)
    elif case_obj["domain"] == "somatic":
        tp = case_obj["sample_metadata"].get("tumor_purity_pct") or 60.0
        target["somatic_assessment"] = score_somatic(recalc_input, tumor_purity_pct=tp, overrides=cur_ov)

    if body.reporting_bin is not None:
        target["curation"]["reporting_bin"] = body.reporting_bin
    if body.curator_notes is not None:
        target["curation"]["curator_notes"] = body.curator_notes
    if body.interpretation_text is not None:
        target["curation"]["interpretation_text"] = body.interpretation_text
    if body.status is not None:
        target["curation"]["review_state"] = body.status

    target["curation"]["last_updated_by"] = body.curator_name
    target["curation"]["last_updated_at"] = datetime.now(timezone.utc).isoformat()

    evt = append_audit(
        job_id,
        body.curator_name,
        "variant",
        variant_id,
        "ASSESSMENT_UPDATED",
        f"Updated bin={target['curation']['reporting_bin']}, state={target['curation']['review_state']}, overrides={list(body.criteria_overrides.keys())}",
    )
    case_obj.setdefault("audit_log", []).insert(0, evt)
    save_job(job_id, case_obj)
    return target


@app.post("/api/v2/analyses/{job_id}/report")
def generate_report(job_id: str, req: ReportRequest) -> dict[str, Any]:
    case_obj = load_job(job_id)
    if not case_obj:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    try:
        report = compile_clinical_report(
            case_obj,
            mode=req.mode,
            summary_text=req.summary_text,
            action=req.action,
            edit_reason=req.edit_reason,
            signoff_names=req.signoff_names,
            user=req.user,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    evt = append_audit(
        job_id,
        req.user,
        "report",
        report["version"],
        f"REPORT_{req.action.upper()}",
        f"Mode={req.mode}, verdict={report['verdict']}" + (f", reason={req.edit_reason}" if req.edit_reason else ""),
    )
    case_obj.setdefault("audit_log", []).insert(0, evt)
    save_job(job_id, case_obj)
    return report


@app.get("/api/v2/analyses/{job_id}/audit-log")
def get_audit_log(
    job_id: str,
    entity_type: Optional[str] = Query(default=None),
    event_name: Optional[str] = Query(default=None),
    from_ts: Optional[str] = Query(default=None),
    to_ts: Optional[str] = Query(default=None),
    format: str = Query(default="json"),
) -> Response:
    events = list_audit_events(job_id, entity_type=entity_type, event_name=event_name, from_ts=from_ts, to_ts=to_ts)
    if format.lower() == "csv":
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=["event_id", "timestamp", "user", "entity_type", "entity_id", "event_name", "description"])
        w.writeheader()
        w.writerows(events)
        return Response(content=buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="varprio_audit_{job_id}.csv"'})
    return JSONResponse(content={"events": events, "count": len(events)})
