import React from "react";
import { FileText, History, Upload, Dna, Menu } from "lucide-react";
import type { Domain } from "../types/case";

export interface CohortOption {
  id: string;
  label: string;
  domain: Domain;
  file: string;
}

export const COHORT_OPTIONS: CohortOption[] = [
  { id: "VP-2026-DRAVET-01", label: "VP-2026-DRAVET-01 (Germline Trio)", domain: "germline", file: "/cohorts/v2/germline_dravet_trio.json" },
  { id: "CASE-NSCLC-042", label: "CASE-NSCLC-042 (Somatic NSCLC)", domain: "somatic", file: "/cohorts/v2/somatic_nsclc_042.json" },
  { id: "VP-2026-MTB-009", label: "VP-2026-MTB-009 (M. tb MDR-TB)", domain: "pathogen", file: "/cohorts/v2/pathogen_tb_amr.json" },
  { id: "VP-2026-CMD-1250", label: "VP-2026-CMD-1250 (Cohort n=1,250)", domain: "cohort", file: "/cohorts/v2/cohort_cardiometabolic.json" },
];

interface Props {
  activeCaseId: string;
  activeDomain: Domain;
  apiOnline: boolean;
  apiRssMb: number | null;
  onSelectCohort: (opt: CohortOption) => void;
  onSwitchDomain: (domain: Domain) => void;
  onOpenUpload: () => void;
  onOpenAudit: () => void;
  onOpenReport: () => void;
  onToggleRail: () => void;
}

const DOMAIN_LABELS: Array<{ id: Domain; label: string }> = [
  { id: "germline", label: "Germline" },
  { id: "somatic", label: "Somatic" },
  { id: "pathogen", label: "Pathogen" },
  { id: "cohort", label: "Cohort" },
];

export const TopNav: React.FC<Props> = ({
  activeCaseId,
  activeDomain,
  apiOnline,
  apiRssMb,
  onSelectCohort,
  onSwitchDomain,
  onOpenUpload,
  onOpenAudit,
  onOpenReport,
  onToggleRail,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 w-full border-b border-slate-200 bg-white/95 backdrop-blur no-print">
      <div className="flex h-full items-center justify-between gap-2 px-3 lg:px-4">
        {/* Left: Logo + Case Selector + Upload */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleRail}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Toggle filter rail"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm">
              <Dna className="h-4 w-4" />
            </div>
            <div className="hidden leading-tight sm:block">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-tight text-slate-900">VarPrio</span>
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200">v2.0</span>
              </div>
            </div>
          </div>

          <select
            aria-label="Active Case Selector"
            value={COHORT_OPTIONS.some((c) => c.id === activeCaseId) ? activeCaseId : COHORT_OPTIONS[0].id}
            onChange={(e) => {
              const found = COHORT_OPTIONS.find((c) => c.id === e.target.value);
              if (found) onSelectCohort(found);
            }}
            className="max-w-[160px] truncate rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 sm:max-w-[230px]"
          >
            {COHORT_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Upload VCF</span>
          </button>
        </div>

        {/* Center: 4-Domain Switcher */}
        <nav className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5 xl:flex" aria-label="Domain Switcher">
          {DOMAIN_LABELS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onSwitchDomain(d.id)}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                activeDomain === d.id
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {d.label}
            </button>
          ))}
        </nav>

        {/* Right: Health Pill + Audit Log + Generate Report */}
        <div className="flex shrink-0 items-center gap-2">
          <div
            title={apiOnline ? `Render FastAPI online (RSS: ${apiRssMb ?? "?"} MB / 512 MB)` : "Running on instant CDN cohorts while Render wakes"}
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold md:inline-flex ${
              apiOnline
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${apiOnline ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`} />
            {apiOnline ? "Cloud API Online" : "Edge Demo · Waking Cloud API"}
          </div>

          <button
            type="button"
            onClick={onOpenAudit}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Audit Log</span>
          </button>

          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Generate Report</span>
          </button>
        </div>
      </div>
    </header>
  );
};
