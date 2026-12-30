import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { AnalysisCase } from "../types/case";
import { calculateDiploidCn } from "../engine/scoring";

interface Props {
  analysisCase: AnalysisCase;
  needsReviewOnly: boolean;
  onToggleNeedsReview: (val: boolean) => void;
  tumorPurityPct: number;
  onChangePurity: (val: number) => void;
}

export const ExecutiveKpiStrip: React.FC<Props> = ({
  analysisCase,
  needsReviewOnly,
  onToggleNeedsReview,
  tumorPurityPct,
  onChangePurity,
}) => {
  const sm = analysisCase.sample_metadata;
  const bm = analysisCase.biomarkers;
  const vars = analysisCase.variants;

  const reviewedCount = vars.filter((v) => v.curation.review_state === "final").length;
  const needsReviewCount = vars.filter((v) => v.curation.review_state === "needs_review").length;
  const pctReviewed = vars.length ? Math.round((reviewedCount / vars.length) * 100) : 0;

  const causalOrTier12 = vars.filter((v) =>
    ["causal", "tier1_actionable", "tier2_actionable"].includes(v.curation.reporting_bin)
  ).length;
  const secondaryCount = vars.filter(
    (v) => v.curation.reporting_bin === "secondary_finding" || v.identity.is_acmg_sf_v33
  ).length;
  const vusCount = vars.filter((v) => v.curation.reporting_bin === "vus_to_report").length;

  const cnvSample = vars.find((v) => v.sample_qc.fold_change != null);
  const adjustedCn = cnvSample?.sample_qc.fold_change
    ? calculateDiploidCn(tumorPurityPct, cnvSample.sample_qc.fold_change)
    : null;

  return (
    <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4 no-print" aria-label="Executive Clinical KPIs">
      {/* Card 1: Case Progress */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Case Progress</span>
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => onToggleNeedsReview(true)}
              className={`rounded px-1.5 py-0.5 ${needsReviewOnly ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
            >
              Needs Review ({needsReviewCount})
            </button>
            <button
              type="button"
              onClick={() => onToggleNeedsReview(false)}
              className={`rounded px-1.5 py-0.5 ${!needsReviewOnly ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
            >
              All ({vars.length})
            </button>
          </div>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between">
          <div className="text-xl font-extrabold text-slate-900">
            {reviewedCount} / {vars.length} <span className="text-xs font-semibold text-slate-500">Finalized</span>
          </div>
          <span className="text-xs font-bold text-blue-700">{pctReviewed}%</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${pctReviewed}%` }} />
        </div>
      </div>

      {/* Card 2: Lab QC Verdict */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Lab QC Verdict</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
              sm.lab_qc_status === "PASS"
                ? "bg-emerald-100 text-emerald-800"
                : sm.lab_qc_status === "WARN"
                ? "bg-amber-100 text-amber-800"
                : "bg-red-100 text-red-800"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {sm.lab_qc_status}
          </span>
        </div>
        <div className="mt-1.5 text-xl font-extrabold text-slate-900">
          {sm.median_exon_coverage.toFixed(1)}× <span className="text-xs font-semibold text-slate-500">Median Depth</span>
        </div>
        <div className="mt-1 text-[11px] text-slate-600">
          % ≥ 20×: <strong>{sm.pct_bases_ge_20x ?? "—"}%</strong>
          {sm.total_raw_variants ? ` · Raw: ${sm.total_raw_variants.toLocaleString()}` : ""}
        </div>
      </div>

      {/* Card 3: Domain-Adaptive Biomarker Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        {analysisCase.domain === "somatic" && bm.tmb ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">TMB / MSI / HRD &amp; Purity</span>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                {bm.tmb.status}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="text-lg font-extrabold text-slate-900">{bm.tmb.score_mut_mb} mut/Mb</span>
              {bm.tmb.ci_overlaps_cutoff && (
                <span
                  title={`95% CI [${bm.tmb.ci_95[0]}, ${bm.tmb.ci_95[1]}] overlaps 10 mut/Mb cutoff`}
                  className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 border border-red-200"
                >
                  <AlertTriangle className="h-3 w-3" /> CI overlaps 10
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-2 text-[10.5px] text-slate-600">
              <span>MSI: <strong>{bm.msi?.unstable_pct}% ({bm.msi?.status})</strong></span>
              <span>HRD GIS: <strong>{bm.hrd?.gis_score} ({bm.hrd?.status === "HRD-POSITIVE" ? "Pos" : "Neg"})</strong></span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <label htmlFor="puritySlider" className="shrink-0 text-[10px] font-bold text-slate-600">
                TP: {tumorPurityPct}%
              </label>
              <input
                id="puritySlider"
                type="range"
                min={35}
                max={100}
                step={1}
                value={tumorPurityPct}
                onChange={(e) => onChangePurity(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-blue-600"
              />
              {adjustedCn !== null && (
                <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-800 border border-indigo-200">
                  {cnvSample?.identity.gene} CN={adjustedCn}
                </span>
              )}
            </div>
          </>
        ) : analysisCase.domain === "germline" && bm.germline_top_match ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Top HPO / Exomiser</span>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                Score {bm.germline_top_match.exomiser_score.toFixed(2)}
              </span>
            </div>
            <div className="mt-1.5 text-lg font-extrabold text-slate-900">{bm.germline_top_match.gene}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-600">{bm.germline_top_match.condition}</div>
            <div className="mt-1 text-[10.5px] font-semibold text-emerald-700">
              {bm.germline_top_match.matched_hpo_count}/{bm.germline_top_match.total_hpo_count} HPO features matched
            </div>
          </>
        ) : analysisCase.domain === "pathogen" && bm.pathogen_qc ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Nextclade v3 QC</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                  bm.pathogen_qc.nextclade_status === "good"
                    ? "bg-emerald-100 text-emerald-800"
                    : bm.pathogen_qc.nextclade_status === "mediocre"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-red-100 text-red-800"
                }`}
              >
                {bm.pathogen_qc.nextclade_status} ({bm.pathogen_qc.nextclade_score})
              </span>
            </div>
            <div className="mt-1 truncate text-sm font-extrabold text-slate-900">{bm.pathogen_qc.lineage}</div>
            <div className="mt-1 text-[10.5px] font-semibold text-teal-800">{bm.pathogen_qc.resistance_summary}</div>
          </>
        ) : bm.cohort_qc ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">SKAT-O / PRS / λ_GC</span>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-800">
                λ_GC {bm.cohort_qc.lambda_gc} {bm.cohort_qc.lambda_gc_status}
              </span>
            </div>
            <div className="mt-1 text-base font-extrabold text-slate-900">
              {bm.cohort_qc.top_skato_gene} <span className="text-xs font-mono text-indigo-700">p={bm.cohort_qc.top_skato_p.toExponential(1)}</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              {bm.cohort_qc.prs_trait}: <strong>{bm.cohort_qc.prs_percentile}th %ile</strong> (Z={bm.cohort_qc.prs_z_norm2})
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-500">No domain biomarker summary loaded.</div>
        )}
      </div>

      {/* Card 4: Reportable Findings Segmented by Reporting Bin */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Reportable Findings</span>
          <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg border border-blue-100 bg-blue-50 px-1.5 py-1">
            <div className="text-base font-extrabold text-blue-800">{causalOrTier12}</div>
            <div className="text-[9.5px] font-bold leading-tight text-blue-700">Causal / I–II</div>
          </div>
          <div className="rounded-lg border border-amber-100 bg-amber-50 px-1.5 py-1">
            <div className="text-base font-extrabold text-amber-800">{secondaryCount}</div>
            <div className="text-[9.5px] font-bold leading-tight text-amber-700">ACMG SF v3.3</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1">
            <div className="text-base font-extrabold text-slate-800">{vusCount}</div>
            <div className="text-[9.5px] font-bold leading-tight text-slate-600">VUS Report</div>
          </div>
        </div>
      </div>
    </section>
  );
};
