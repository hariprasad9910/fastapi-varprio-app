import React, { useState } from "react";
import { Check, Filter, BookmarkPlus, X } from "lucide-react";
import type { CustomFilterPreset, Domain } from "../types/case";

export interface FacetState {
  tier: string;
  maxAf: string;
  minVaf: number;
  minDp: number;
  consequence: string;
  onlyAcmgSf: boolean;
  excludeChip: boolean;
  onlyWetLab: boolean;
}

interface Props {
  open: boolean;
  domain: Domain;
  facets: FacetState;
  onChangeFacets: (next: FacetState) => void;
  activePresetId: string | null;
  checkedPresetIds: Set<string>;
  customPresets: CustomFilterPreset[];
  onApplyPreset: (id: string, patch: Partial<FacetState>) => void;
  onTogglePresetChecked: (id: string) => void;
  onSaveCustomPreset: (name: string) => void;
  onCloseMobile: () => void;
}

const DOMAIN_PRESETS: Record<Domain, Array<{ id: string; label: string; patch: Partial<FacetState> }>> = {
  germline: [
    { id: "all", label: "All Prioritized", patch: { tier: "", maxAf: "", minVaf: 0, minDp: 0, onlyAcmgSf: false, excludeChip: false, onlyWetLab: false, consequence: "" } },
    { id: "g_plp", label: "Causal P / LP", patch: { tier: "Pathogenic", maxAf: "0.001" } },
    { id: "g_sf33", label: "ACMG SF v3.3 (84 genes)", patch: { onlyAcmgSf: true } },
    { id: "g_splice", label: "Splice / RNA-seq Flag", patch: { onlyWetLab: true } },
  ],
  somatic: [
    { id: "all", label: "All Passing", patch: { tier: "", maxAf: "", minVaf: 0, minDp: 0, onlyAcmgSf: false, excludeChip: false, onlyWetLab: false, consequence: "" } },
    { id: "s_t12", label: "Actionable (Tier I–II)", patch: { tier: "Tier I", excludeChip: true } },
    { id: "s_nochip", label: "Exclude CHIP Artifacts", patch: { excludeChip: true } },
    { id: "s_ddpcr", label: "Low-VAF / Wet-Lab Flag", patch: { onlyWetLab: true } },
  ],
  pathogen: [
    { id: "all", label: "All AMR / Virulence", patch: { tier: "", maxAf: "", minVaf: 0, minDp: 0, onlyAcmgSf: false, excludeChip: false, onlyWetLab: false, consequence: "" } },
    { id: "p_perf", label: "CARD Perfect / Strict", patch: { tier: "Perfect" } },
    { id: "p_minor", label: "Minor iSNVs (<50% VAF)", patch: { onlyWetLab: true } },
  ],
  cohort: [
    { id: "all", label: "All Signals", patch: { tier: "", maxAf: "", minVaf: 0, minDp: 0, onlyAcmgSf: false, excludeChip: false, onlyWetLab: false, consequence: "" } },
    { id: "c_sig", label: "Exome/Genome-Wide Sig", patch: { tier: "Sig" } },
    { id: "c_prs", label: "High PRS (≥95th %ile)", patch: { consequence: "polygenic" } },
  ],
};

export const FilterRail: React.FC<Props> = ({
  open,
  domain,
  facets,
  onChangeFacets,
  activePresetId,
  checkedPresetIds,
  customPresets,
  onApplyPreset,
  onTogglePresetChecked,
  onSaveCustomPreset,
  onCloseMobile,
}) => {
  const [presetName, setPresetName] = useState("");
  const presets = DOMAIN_PRESETS[domain];

  const baseClasses =
    "w-[280px] shrink-0 overflow-y-auto thin-scroll border-r border-slate-200 bg-white p-3.5 pb-16 no-print";

  return (
    <aside
      className={`${
        open ? "fixed inset-y-14 left-0 z-20 shadow-xl lg:static lg:shadow-none" : "hidden lg:block"
      } ${baseClasses}`}
      aria-label="Filter Rail"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
          <Filter className="h-3.5 w-3.5 text-blue-600" />
          Quick Filter Presets
        </div>
        <button type="button" onClick={onCloseMobile} className="rounded p-1 text-slate-400 hover:bg-slate-100 lg:hidden">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Domain Quick Presets + Mark as checked tick */}
      <div className="space-y-1.5">
        {presets.map((p) => {
          const active = activePresetId === p.id;
          const ticked = checkedPresetIds.has(p.id);
          return (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition ${
                active
                  ? "border-blue-600 bg-blue-50 font-bold text-blue-800"
                  : "border-slate-200 bg-slate-50 font-medium text-slate-700 hover:border-blue-300"
              }`}
            >
              <button
                type="button"
                onClick={() => onApplyPreset(p.id, p.patch)}
                className="flex-1 truncate text-left"
              >
                {p.label}
              </button>
              <button
                type="button"
                title="Mark as checked"
                onClick={() => onTogglePresetChecked(p.id)}
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                  ticked
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-300 bg-white text-slate-400 hover:border-emerald-500"
                }`}
              >
                <Check className="h-3 w-3" />
              </button>
            </div>
          );
        })}

        {customPresets.map((cp) => (
          <div key={cp.id} className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-xs font-semibold text-indigo-800">
            <button
              type="button"
              className="flex-1 truncate text-left"
              onClick={() =>
                onApplyPreset(cp.id, {
                  tier: cp.filters.tiers[0] || "",
                  maxAf: cp.filters.maxAf != null ? String(cp.filters.maxAf) : "",
                  minVaf: cp.filters.minVaf,
                  minDp: cp.filters.minDp,
                  onlyAcmgSf: cp.filters.onlyAcmgSf,
                  excludeChip: cp.filters.excludeChip,
                  onlyWetLab: cp.filters.onlyWetLab,
                  consequence: cp.filters.consequence,
                })
              }
            >
              ★ {cp.name}
            </button>
          </div>
        ))}
      </div>

      {/* Dynamic Facets */}
      <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Active Facets</div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Tier / Classification</label>
          <input
            type="text"
            value={facets.tier}
            onChange={(e) => onChangeFacets({ ...facets, tier: e.target.value })}
            placeholder="e.g. Pathogenic, Tier I"
            className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Max gnomAD faf95</label>
            <input
              type="text"
              value={facets.maxAf}
              onChange={(e) => onChangeFacets({ ...facets, maxAf: e.target.value })}
              placeholder="0.001"
              className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Min Depth (DP)</label>
            <input
              type="number"
              min={0}
              value={facets.minDp}
              onChange={(e) => onChangeFacets({ ...facets, minDp: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
            <span>Min VAF</span>
            <span className="font-mono text-blue-700">{(facets.minVaf * 100).toFixed(0)}%</span>
          </label>
          <input
            type="range"
            min={0}
            max={0.5}
            step={0.01}
            value={facets.minVaf}
            onChange={(e) => onChangeFacets({ ...facets, minVaf: Number(e.target.value) })}
            className="w-full accent-blue-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Consequence Filter</label>
          <input
            type="text"
            value={facets.consequence}
            onChange={(e) => onChangeFacets({ ...facets, consequence: e.target.value })}
            placeholder="missense, splice, stop_gained"
            className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs"
          />
        </div>

        <div className="space-y-1.5 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={facets.onlyAcmgSf}
              onChange={(e) => onChangeFacets({ ...facets, onlyAcmgSf: e.target.checked })}
              className="rounded accent-blue-600"
            />
            ACMG SF v3.3 Genes Only
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={facets.excludeChip}
              onChange={(e) => onChangeFacets({ ...facets, excludeChip: e.target.checked })}
              className="rounded accent-blue-600"
            />
            CHIP Exclusion (Hide Tier 1 CH)
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={facets.onlyWetLab}
              onChange={(e) => onChangeFacets({ ...facets, onlyWetLab: e.target.checked })}
              className="rounded accent-blue-600"
            />
            Wet-Lab Validation Flagged
          </label>
        </div>
      </div>

      {/* Save Custom Preset to Browser IndexedDB */}
      <div className="mt-4 border-t border-slate-200 pt-3">
        <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
          Save Preset (IndexedDB)
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name..."
            className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs"
          />
          <button
            type="button"
            disabled={!presetName.trim()}
            onClick={() => {
              onSaveCustomPreset(presetName.trim());
              setPresetName("");
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
