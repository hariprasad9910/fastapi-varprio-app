"""Structured Clinical Report JSON + print-ready HTML compiler (RUO & CLIA/CAP LDT Preview)."""
from __future__ import annotations

import html
from datetime import datetime, timezone
from typing import Any

from app.scoring import REF


def compile_clinical_report(
    case_obj: dict[str, Any],
    mode: str = "ruo",
    summary_text: str = "",
    action: str = "draft",
    edit_reason: str | None = None,
    signoff_names: list[str] | None = None,
    user: str = "Lead Director",
) -> dict[str, Any]:
    """Generate structured report payload + lightweight @media print HTML (no headless Chromium)."""
    now = datetime.now(timezone.utc).isoformat()
    history = list(case_obj.get("report_history", []))
    ver_num = len(history) + 1
    version = f"v{ver_num}.0"

    if action == "revise" and not (edit_reason and edit_reason.strip()):
        raise ValueError("Mandatory edit_reason is required when revising an approved report.")

    record = {
        "version": version,
        "action": action,
        "timestamp": now,
        "user": user,
        "edit_reason": edit_reason,
        "signoff_names": signoff_names or [],
    }
    history.append(record)
    case_obj["report_history"] = history
    case_obj["report_version"] = version
    case_obj["report_state"] = "approved" if action == "approve" else ("revised" if action == "revise" else "draft")

    variants = case_obj.get("variants", [])
    reportable = [v for v in variants if v["curation"]["reporting_bin"] in {"causal", "tier1_actionable", "tier2_actionable"}]
    secondary = [v for v in variants if v["curation"]["reporting_bin"] == "secondary_finding" or v["identity"].get("is_acmg_sf_v33")]
    vus_list = [v for v in variants if v["curation"]["reporting_bin"] == "vus_to_report"]

    verdict = "POSITIVE" if reportable else ("INCONCLUSIVE" if vus_list else "NEGATIVE")
    banner = (
        "CLIA/CAP LDT FORMAT PREVIEW — NOT A DIAGNOSTIC REPORT"
        if mode == "clia_preview"
        else "RESEARCH USE ONLY — DEMONSTRATION REPORT (NOT FOR DIAGNOSTIC PROCEDURES)"
    )

    sm = case_obj["sample_metadata"]
    rows_html = "".join(
        f"<tr>"
        f"<td><b>{html.escape(v['identity']['gene'])}</b><br/><small>{html.escape(v['identity'].get('mane_select_transcript') or '')}</small></td>"
        f"<td>{html.escape(v['identity'].get('hgvs_c') or '')} / {html.escape(v['identity'].get('hgvs_p') or '')}</td>"
        f"<td>{v['sample_qc']['vaf']*100:.1f}% / {v['sample_qc']['dp']}x</td>"
        f"<td>{html.escape(v['curation']['reporting_bin'])}</td>"
        f"<td>{html.escape(v['orthogonal_validation']['method'])}</td>"
        f"</tr>"
        for v in reportable + secondary + vus_list
    )

    report_html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>VarPrio Report {html.escape(case_obj['case_id'])} {version}</title>
<style>
@page {{ size: A4; margin: 15mm 14mm; }}
body {{ font-family: Inter, Arial, sans-serif; font-size: 11px; color: #0f172a; }}
.banner {{ background: #fef3c7; border: 1px solid #d97706; padding: 6px 10px; font-weight: 700; text-align: center; margin-bottom: 10px; }}
table {{ width: 100%; border-collapse: collapse; margin-top: 8px; }}
th, td {{ border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }}
th {{ background: #f1f5f9; }}
.sig {{ display: flex; justify-content: space-between; margin-top: 28px; }}
.sig div {{ width: 45%; border-top: 1px solid #0f172a; padding-top: 4px; }}
</style></head><body>
<div class="banner">{html.escape(banner)}</div>
<h2>VarPrio v2.0 Clinical Genomics Report — {html.escape(case_obj['case_id'])} ({version} · {html.escape(case_obj['report_state'].upper())})</h2>
<p><b>Sample:</b> {html.escape(sm.get('sample_id', ''))} | <b>Assay:</b> {html.escape(sm.get('assay_name', ''))} | <b>QC:</b> {html.escape(sm.get('lab_qc_status', ''))} | <b>Verdict:</b> {verdict}</p>
<p>{html.escape(summary_text or 'Deterministic clinical interpretation compiled from canonical AnalysisCase JSON.')}</p>
<table><thead><tr><th>Gene / MANE</th><th>HGVS c./p.</th><th>VAF / DP</th><th>Reporting Bin</th><th>Orthogonal Validation</th></tr></thead><tbody>{rows_html}</tbody></table>
<p><small><b>Reference Versions:</b> {html.escape(', '.join(f'{k}: {v}' for k, v in REF['versions'].items()))}</small></p>
<p><small><b>Disclaimer (42 CFR § 493.1291 / Sept 2025 FDA LDT Baseline):</b> Developed under CLIA/CAP LDT demonstration formatting. VUS findings are not clinically actionable on their own.</small></p>
<div class="sig"><div>Lab Director Sign-Off: {html.escape((signoff_names or [''])[0] if signoff_names else '')}</div><div>Secondary Reviewer: {html.escape((signoff_names or ['', ''])[1] if signoff_names and len(signoff_names) > 1 else '')}</div></div>
</body></html>"""

    return {
        "case_id": case_obj["case_id"],
        "version": version,
        "state": case_obj["report_state"],
        "mode": mode,
        "verdict": verdict,
        "banner": banner,
        "reportable_count": len(reportable),
        "secondary_findings_count": len(secondary),
        "vus_count": len(vus_list),
        "version_history": history,
        "reference_versions": REF["versions"],
        "html": report_html,
    }
