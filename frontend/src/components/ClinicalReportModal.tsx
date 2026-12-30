import React, { useState } from "react";
import { Printer, X } from "lucide-react";
import type { AnalysisCase } from "../types/case";
import { REF_VERSIONS } from "../engine/referenceData";

interface Props {
  analysisCase: AnalysisCase;
  onClose: () => void;
  onRecordReportAction: (action: "draft" | "approve" | "revise", editReason: string, signoff: string[]) => void;
}

export const ClinicalReportModal: React.FC<Props> = ({ analysisCase, onClose, onRecordReportAction }) => {
  const [mode, setMode] = useState<"ruo" | "clia_preview">("ruo");
  const [editReason, setEditReason] = useState("");
  const [director, setDirector] = useState("Dr. Hari Prasad T, Clinical Bioinformatician");
  const [reviewer, setReviewer] = useState("Dr. Secondary Reviewer, FACMG");
  const [err, setErr] = useState("");

  const sm = analysisCase.sample_metadata;
  const bm = analysisCase.biomarkers;
  const causal = analysisCase.variants.filter((v) => ["causal", "tier1_actionable", "tier2_actionable"].includes(v.curation.reporting_bin));
  const sf33 = analysisCase.variants.filter((v) => v.curation.reporting_bin === "secondary_finding" || v.identity.is_acmg_sf_v33);
  const vus = analysisCase.variants.filter((v) => v.curation.reporting_bin === "vus_to_report");
  const verdict = causal.length ? "POSITIVE" : vus.length ? "INCONCLUSIVE" : "NEGATIVE";
  const isApproved = analysisCase.report_state === "approved";

  const triggerAction = (action: "draft" | "approve" | "revise") => {
    if (action === "revise" && !editReason.trim()) {
      setErr("Mandatory Reason of Editing is required to revise an approved report.");
      return;
    }
    setErr("");
    onRecordReportAction(action, editReason.trim(), [director, reviewer]);
    setEditReason("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="print-only-report relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-300 bg-white p-6 shadow-2xl thin-scroll">
        {/* Controls (hidden on print) */}
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("ruo")}
                className={`rounded px-2.5 py-1 ${mode === "ruo" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
              >
                RUO Watermark
              </button>
              <button
                type="button"
                onClick={() => setMode("clia_preview")}
                className={`rounded px-2.5 py-1 ${mode === "clia_preview" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                CLIA/CAP LDT Format Preview
              </button>
            </div>
            <button
              type="button"
              onClick={() => triggerAction(isApproved ? "revise" : "approve")}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {isApproved ? "Revise Report" : "Approve Report"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            <button type="button" onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mandatory edit reason bar */}
        {isApproved && (
          <div className="no-print mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs">
            <label className="block font-bold text-amber-900">Mandatory Reason of Editing (for Report Revision)</label>
            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="e.g. Updated clinical trial reference or orthogonal ddPCR result"
              className="mt-1 w-full rounded border border-amber-300 bg-white px-2 py-1"
            />
            {err && <div className="mt-1 font-bold text-red-700">{err}</div>}
          </div>
        )}

        {/* Watermark */}
        {!isApproved && (
          <div className="report-watermark hidden print:block">
            {analysisCase.report_version || "v1.0"} — DRAFT
          </div>
        )}

        {/* Mode Banner */}
        <div
          className={`mb-4 rounded-lg border px-3 py-2 text-center text-xs font-extrabold tracking-wide ${
            mode === "ruo" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-blue-300 bg-blue-50 text-blue-900"
          }`}
        >
          {mode === "ruo"
            ? "RESEARCH USE ONLY — DEMONSTRATION REPORT (NOT FOR DIAGNOSTIC PROCEDURES)"
            : "CLIA/CAP LDT FORMAT PREVIEW — 42 CFR § 493.1291 METADATA STRUCTURE"}
        </div>

        {/* 1. Header & Demographics */}
        <div className="mb-4 flex items-start justify-between border-b border-slate-300 pb-3">
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">VarPrio v2.0 Clinical Genomics Report</h1>
            <div className="text-xs text-slate-600">
              Case: <strong>{analysisCase.case_id}</strong> · Accession: <strong>{sm.accession_id || "—"}</strong> · Version:{" "}
              <strong>{analysisCase.report_version || "v1.0"} ({(analysisCase.report_state || "draft").toUpperCase()})</strong>
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-center">
            <div className="text-[10px] font-bold uppercase text-slate-500">Top-Line Verdict</div>
            <div className={`text-sm font-black ${verdict === "POSITIVE" ? "text-red-700" : verdict === "INCONCLUSIVE" ? "text-amber-700" : "text-emerald-700"}`}>
              {verdict}
            </div>
          </div>
        </div>

        {/* 2. Specimen & QC Strip */}
        <div className="mb-4 grid grid-cols-2 gap-3 text-[11px]">
          <table className="w-full border border-slate-300">
            <tbody>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">Patient / ID</th><td className="p-1.5">{sm.patient_name || sm.sample_id} ({sm.sample_id})</td></tr>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">DOB / Sex</th><td className="p-1.5">{sm.dob || "—"} / {sm.biological_sex || "unknown"}</td></tr>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">Specimen</th><td className="p-1.5">{sm.specimen_source || "—"}</td></tr>
              <tr><th className="bg-slate-50 p-1.5 text-left">Ordering Provider</th><td className="p-1.5">{sm.ordering_provider || "—"}</td></tr>
            </tbody>
          </table>
          <table className="w-full border border-slate-300">
            <tbody>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">Assay</th><td className="p-1.5">{sm.assay_name}</td></tr>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">QC Status</th><td className="p-1.5 font-bold">{sm.lab_qc_status} · Median {sm.median_exon_coverage}× ({sm.pct_bases_ge_20x ?? "—"}% ≥20×)</td></tr>
              <tr className="border-b border-slate-200"><th className="bg-slate-50 p-1.5 text-left">Build / Purity</th><td className="p-1.5">{analysisCase.genome_build} {sm.tumor_purity_pct != null ? `· Purity ${sm.tumor_purity_pct}%` : ""}</td></tr>
              <tr><th className="bg-slate-50 p-1.5 text-left">Report Date</th><td className="p-1.5">{sm.report_date || new Date().toISOString().slice(0, 10)}</td></tr>
            </tbody>
          </table>
        </div>

        {/* Biomarker Strip */}
        {bm.tmb && (
          <div className="mb-4 rounded-lg border border-slate-300 bg-slate-50 p-2.5 text-[11px] flex flex-wrap gap-4">
            <span><strong>TMB:</strong> {bm.tmb.score_mut_mb} mut/Mb ({bm.tmb.status}{bm.tmb.ci_overlaps_cutoff ? " ⚠ 95% CI overlaps 10" : ""})</span>
            <span><strong>MSI:</strong> {bm.msi?.unstable_pct}% ({bm.msi?.status})</span>
            <span><strong>HRD GIS:</strong> {bm.hrd?.gis_score} ({bm.hrd?.status})</span>
          </div>
        )}

        {/* 3. Primary Genomic Findings Table */}
        <div className="mb-4">
          <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">Primary Reportable Findings ({causal.length})</h3>
          <table className="w-full border border-slate-300 text-[10.5px]">
            <thead className="bg-slate-100">
              <tr>
                <th className="border p-1.5 text-left">Gene / MANE</th>
                <th className="border p-1.5 text-left">HGVS c. / p.</th>
                <th className="border p-1.5 text-left">VAF / DP</th>
                <th className="border p-1.5 text-left">Classification</th>
                <th className="border p-1.5 text-left">Orthogonal Validation</th>
              </tr>
            </thead>
            <tbody>
              {causal.map((v) => (
                <tr key={v.variant_id}>
                  <td className="border p-1.5"><strong>{v.identity.gene}</strong><br /><span className="font-mono text-[9.5px] text-slate-500">{v.identity.mane_select_transcript}</span></td>
                  <td className="border p-1.5 font-mono">{v.identity.hgvs_c} {v.identity.hgvs_p}</td>
                  <td className="border p-1.5 font-mono">{(v.sample_qc.vaf * 100).toFixed(1)}% / {v.sample_qc.dp}×</td>
                  <td className="border p-1.5">{v.somatic_assessment?.amp_actionability.tier || v.germline_assessment?.class || v.pathogen_assessment?.card_bin || v.cohort_assessment?.tier}</td>
                  <td className="border p-1.5">{v.orthogonal_validation.method}</td>
                </tr>
              ))}
              {!causal.length && <tr><td colSpan={5} className="p-2 text-center text-slate-500">No Tier I–II / Causal variants assigned.</td></tr>}
            </tbody>
          </table>
        </div>

        {/* 4. ACMG SF v3.3 Secondary Findings */}
        <div className="mb-4">
          <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">ACMG SF v3.3 Secondary Findings (84-Gene List)</h3>
          <table className="w-full border border-slate-300 text-[10.5px]">
            <thead className="bg-amber-50">
              <tr>
                <th className="border p-1.5 text-left">Gene</th>
                <th className="border p-1.5 text-left">Variant</th>
                <th className="border p-1.5 text-left">Classification</th>
                <th className="border p-1.5 text-left">Notes</th>
              </tr>
            </thead>
            <tbody>
              {sf33.map((v) => (
                <tr key={v.variant_id}>
                  <td className="border p-1.5 font-bold">{v.identity.gene}</td>
                  <td className="border p-1.5 font-mono">{v.identity.hgvs_c} {v.identity.hgvs_p}</td>
                  <td className="border p-1.5">{v.germline_assessment?.class || v.somatic_assessment?.horak_oncogenicity.class || "Review"}</td>
                  <td className="border p-1.5">{v.curation.curator_notes || "Opt-in secondary finding check"}</td>
                </tr>
              ))}
              {!sf33.length && <tr><td colSpan={4} className="p-2 text-center text-slate-500">No ACMG SF v3.3 secondary findings identified.</td></tr>}
            </tbody>
          </table>
        </div>

        {/* 5. Pertinent Negatives, Methodology & Disclaimers */}
        <div className="mb-4 space-y-1.5 rounded-lg border border-slate-300 bg-slate-50 p-3 text-[10px] text-slate-700">
          {sm.pertinent_negatives?.length ? <div><strong>Pertinent Negatives (Wild-Type):</strong> {sm.pertinent_negatives.join(", ")}</div> : null}
          <div><strong>Database &amp; Guideline Versions:</strong> {Object.entries(REF_VERSIONS).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
          <div><strong>Regulatory Disclaimer (Sept 19, 2025 FDA LDT Baseline / CLIA 42 CFR § 493.1291):</strong> This laboratory-developed test format demonstration is not cleared or approved by the U.S. FDA. VUS findings are not actionable on their own.</div>
        </div>

        {/* 6. Version History */}
        {analysisCase.report_history && analysisCase.report_history.length > 0 && (
          <div className="mb-4 text-[10px]">
            <div className="mb-1 font-bold uppercase text-slate-600">Report Revision History</div>
            {analysisCase.report_history.map((h, i) => (
              <div key={i} className="border-b border-slate-200 py-0.5 font-mono">
                {h.version} [{h.action.toUpperCase()}] {h.user} · {h.timestamp.slice(0, 19)}Z {h.edit_reason ? `— Reason: ${h.edit_reason}` : ""}
              </div>
            ))}
          </div>
        )}

        {/* Dual Electronic Sign-Off Lines */}
        <div className="mt-8 grid grid-cols-2 gap-8 text-[11px]">
          <div className="border-t border-slate-800 pt-1.5">
            <div className="font-bold">Laboratory Director Sign-Off</div>
            <input type="text" value={director} onChange={(e) => setDirector(e.target.value)} className="no-print mt-1 w-full rounded border border-slate-200 px-1.5 py-0.5 text-[10.5px]" />
            <div className="hidden print:block">{director}</div>
          </div>
          <div className="border-t border-slate-800 pt-1.5">
            <div className="font-bold">Secondary Clinical Reviewer</div>
            <input type="text" value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="no-print mt-1 w-full rounded border border-slate-200 px-1.5 py-0.5 text-[10.5px]" />
            <div className="hidden print:block">{reviewer}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
