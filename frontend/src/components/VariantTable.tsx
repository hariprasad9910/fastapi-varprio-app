import React, { useMemo, useRef, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, LayoutGrid, Search, Table2 } from "lucide-react";
import type { Domain, PrioritizedVariant } from "../types/case";
import { calculateCcf } from "../engine/scoring";

interface Props {
  variants: PrioritizedVariant[];
  domain: Domain;
  tumorPurityPct: number;
  selectedVariantId: string | null;
  onSelectVariant: (v: PrioritizedVariant) => void;
}

const BIN_STYLE: Record<string, string> = {
  causal: "bg-red-100 text-red-800 border-red-200",
  tier1_actionable: "bg-purple-100 text-purple-800 border-purple-200",
  tier2_actionable: "bg-indigo-100 text-indigo-800 border-indigo-200",
  secondary_finding: "bg-amber-100 text-amber-800 border-amber-200",
  vus_to_report: "bg-blue-100 text-blue-800 border-blue-200",
  not_relevant: "bg-slate-100 text-slate-500 border-slate-200",
};

const BIN_SHORT: Record<string, string> = {
  causal: "Causal",
  tier1_actionable: "Tier I",
  tier2_actionable: "Tier II",
  secondary_finding: "SF v3.3",
  vus_to_report: "VUS",
  not_relevant: "Excluded",
};

function getClassificationLabel(v: PrioritizedVariant): { label: string; cls: string } {
  if (v.somatic_assessment) {
    const t = v.somatic_assessment.amp_actionability.tier;
    return {
      label: `${t} · ${v.somatic_assessment.horak_oncogenicity.class}`,
      cls: t.startsWith("Tier I-") ? "bg-rose-100 text-rose-800" : t.startsWith("Tier II-") ? "bg-violet-100 text-violet-800" : "bg-blue-100 text-blue-800",
    };
  }
  if (v.germline_assessment) {
    const c = v.germline_assessment.class;
    return {
      label: `${c} (${v.germline_assessment.total_points >= 0 ? "+" : ""}${v.germline_assessment.total_points})`,
      cls: c === "Pathogenic" ? "bg-red-100 text-red-800" : c === "Likely Pathogenic" ? "bg-orange-100 text-orange-800" : c === "Benign" ? "bg-slate-200 text-slate-700" : "bg-blue-100 text-blue-800",
    };
  }
  if (v.pathogen_assessment) {
    return {
      label: `CARD ${v.pathogen_assessment.card_bin}${v.pathogen_assessment.is_minor_variant ? " · Minor" : ""}`,
      cls: v.pathogen_assessment.is_minor_variant ? "bg-amber-100 text-amber-800" : "bg-teal-100 text-teal-800",
    };
  }
  if (v.cohort_assessment) {
    return {
      label: v.cohort_assessment.tier,
      cls: "bg-indigo-100 text-indigo-800",
    };
  }
  return { label: "Unclassified", cls: "bg-slate-100 text-slate-600" };
}

function getEvidencePills(v: PrioritizedVariant): string[] {
  if (v.germline_assessment) {
    return v.germline_assessment.criteria.filter((c) => c.status === "met" || c.status === "benign_met").map((c) => c.code);
  }
  if (v.somatic_assessment) {
    const list = v.somatic_assessment.horak_oncogenicity.criteria
      .filter((c) => c.status === "met" || c.status === "benign_met")
      .map((c) => c.code);
    if (v.somatic_assessment.chip_flag.chip_status) list.unshift("CHIP!");
    return list;
  }
  if (v.pathogen_assessment) {
    return [v.pathogen_assessment.amrfinder_method, v.pathogen_assessment.drug_class].filter(Boolean);
  }
  if (v.cohort_assessment) {
    return [v.cohort_assessment.signal_type, v.cohort_assessment.p_value ? `p=${v.cohort_assessment.p_value.toExponential(1)}` : ""].filter(Boolean);
  }
  return [];
}

function getCalibratedScoreText(v: PrioritizedVariant): string {
  const am = v.in_silico.alphamissense;
  const rev = v.in_silico.revel;
  const spl = v.in_silico.spliceai;
  if (spl && spl.max_delta != null && spl.max_delta >= 0.2) return `SpliceAI ${spl.max_delta.toFixed(2)}`;
  if (am && am.score != null) return `AM ${am.score.toFixed(3)}`;
  if (rev && rev.score != null) return `REVEL ${rev.score.toFixed(3)}`;
  if (v.in_silico.exomiser_score != null) return `Exo ${v.in_silico.exomiser_score.toFixed(2)}`;
  return "—";
}

function exportRows(rows: PrioritizedVariant[], format: "tsv" | "json") {
  let content = "";
  let mime = "application/json";
  if (format === "json") {
    content = JSON.stringify(rows, null, 2);
  } else {
    mime = "text/tab-separated-values";
    const hdr = ["Variant_ID", "Gene", "HGVSc", "HGVSp", "Reporting_Bin", "VAF", "DP", "Orthogonal_Method"];
    const lines = rows.map((v) =>
      [v.variant_id, v.identity.gene, v.identity.hgvs_c || "", v.identity.hgvs_p || "", v.curation.reporting_bin, v.sample_qc.vaf, v.sample_qc.dp, v.orthogonal_validation.method].join("\t")
    );
    content = [hdr.join("\t"), ...lines].join("\n");
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `varprio_v2_variants.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const columnHelper = createColumnHelper<PrioritizedVariant>();

export const VariantTable: React.FC<Props> = ({
  variants,
  domain,
  tumorPurityPct,
  selectedVariantId,
  onSelectVariant,
}) => {
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"table" | "tile">("table");
  const [triageMode, setTriageMode] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (triageMode && v.curation.review_state === "final") return false;
      if (!q) return true;
      const hay = `${v.identity.gene} ${v.identity.hgvs_c || ""} ${v.identity.hgvs_p || ""} ${v.identity.rsid || ""} ${v.identity.chrom}:${v.identity.pos}`.toLowerCase();
      return hay.includes(q);
    });
  }, [variants, search, triageMode]);

  // Exactly 7 scannable clinical columns
  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "bin",
        header: "Bin",
        cell: (info) => {
          const v = info.row.original;
          const b = v.curation.reporting_bin;
          return (
            <div className="flex items-center gap-1.5">
              <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${BIN_STYLE[b] || BIN_STYLE.vus_to_report}`}>
                {BIN_SHORT[b] || b}
              </span>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "gene",
        header: "Gene & MANE HGVS",
        cell: (info) => {
          const v = info.row.original;
          return (
            <div className="min-w-[140px]">
              <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                {v.identity.gene}
                {v.identity.is_acmg_sf_v33 && (
                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">SF v3.3</span>
                )}
              </div>
              <div className="truncate font-mono text-[10.5px] text-slate-600">
                {v.identity.hgvs_c || `${v.identity.chrom}:${v.identity.pos}`} {v.identity.hgvs_p || ""}
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "tier",
        header: "Class / Tier",
        cell: (info) => {
          const badge = getClassificationLabel(info.row.original);
          return <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-bold ${badge.cls}`}>{badge.label}</span>;
        },
      }),
      columnHelper.display({
        id: "pills",
        header: "Evidence Rules",
        cell: (info) => {
          const pills = getEvidencePills(info.row.original);
          const shown = pills.slice(0, 4);
          const extra = pills.length - shown.length;
          return (
            <div className="flex flex-wrap gap-1">
              {shown.map((p) => (
                <span
                  key={p}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    p === "CHIP!" ? "bg-amber-200 text-amber-900" : p.startsWith("B") || p.startsWith("SB") ? "bg-emerald-100 text-emerald-800" : "bg-red-50 text-red-700 border border-red-200"
                  }`}
                >
                  {p}
                </span>
              ))}
              {extra > 0 && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">+{extra}</span>}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "vaf",
        header: domain === "somatic" ? "VAF / DP / CCF" : "VAF / DP",
        cell: (info) => {
          const v = info.row.original;
          const pct = Math.min(100, v.sample_qc.vaf * 100);
          const ccf = domain === "somatic" ? calculateCcf(v.sample_qc.vaf, tumorPurityPct) : null;
          return (
            <div className="w-28">
              <div className="flex justify-between font-mono text-[10.5px] font-bold text-slate-800">
                <span>{pct.toFixed(1)}%</span>
                <span className="font-normal text-slate-500">{v.sample_qc.dp}×</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div className={`h-full rounded-full ${pct < 15 && domain === "somatic" ? "bg-rose-500" : "bg-blue-600"}`} style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
              {ccf && (
                <div className="mt-0.5 font-mono text-[9.5px] text-slate-500">
                  CCF {ccf.ccf.toFixed(2)} {ccf.ambiguous_multiplicity ? "⚠" : ""}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "score",
        header: "Calibrated Score",
        cell: (info) => <span className="font-mono text-[11px] font-semibold text-slate-700">{getCalibratedScoreText(info.row.original)}</span>,
      }),
      columnHelper.display({
        id: "wetlab",
        header: "Wet-Lab Flag",
        cell: (info) => {
          const orth = info.row.original.orthogonal_validation;
          const shortMethod =
            orth.method === "No Routine Confirmation Required"
              ? "None Needed (~$240)"
              : orth.method.includes("ddPCR")
              ? "ddPCR"
              : orth.method.includes("RNA-seq")
              ? "RNA-seq / RT-PCR"
              : orth.method.includes("Sanger")
              ? "Sanger Seq"
              : orth.method.includes("AST")
              ? "Phenotypic AST"
              : orth.method.includes("MLPA")
              ? "MLPA / qPCR"
              : orth.method;
          return (
            <span
              title={orth.rationale}
              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                !orth.required ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : orth.method.includes("ddPCR") ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
              }`}
            >
              {shortMethod}
            </span>
          );
        },
      }),
    ],
    [domain, tumorPurityPct]
  );

  const table = useReactTable({ data: filtered, columns, getCoreRowModel: getCoreRowModel() });
  const parentRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 58,
    overscan: 8,
  });

  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-sm no-print">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search gene, HGVS, rsID, chr:pos..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTriageMode((t) => !t)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
              triageMode ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-600"
            }`}
          >
            Triage Mode {triageMode ? "ON" : "OFF"}
          </button>

          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded px-2 py-0.5 ${viewMode === "table" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}
              aria-label="Table view"
            >
              <Table2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("tile")}
              className={`rounded px-2 py-0.5 ${viewMode === "tile" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}
              aria-label="Tile view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => exportRows(filtered, "tsv")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> TSV
          </button>
          <button
            type="button"
            onClick={() => exportRows(filtered, "json")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
        </div>
      </div>

      {viewMode === "table" ? (
        <div ref={parentRef} className="max-h-[580px] w-full overflow-auto thin-scroll">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => (
                    <th key={h.id} className="px-3 py-2.5 whitespace-nowrap">
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {(() => {
                const vItems = virtualizer.getVirtualItems();
                const padTop = vItems.length ? vItems[0].start : 0;
                const padBottom = vItems.length ? virtualizer.getTotalSize() - vItems[vItems.length - 1].end : 0;
                return (
                  <>
                    {padTop > 0 && <tr><td colSpan={7} style={{ height: padTop }} /></tr>}
                    {vItems.map((vi) => {
                      const row = rows[vi.index];
                      const isSel = row.original.variant_id === selectedVariantId;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => onSelectVariant(row.original)}
                          className={`cursor-pointer border-b border-slate-100 transition hover:bg-blue-50/70 ${isSel ? "bg-blue-50" : "bg-white"}`}
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-3 py-2.5 align-middle">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    {padBottom > 0 && <tr><td colSpan={7} style={{ height: padBottom }} /></tr>}
                  </>
                );
              })()}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="py-12 text-center text-xs text-slate-500">No variants match the active search or filter presets.</div>
          )}
        </div>
      ) : (
        <div className="grid max-h-[580px] grid-cols-1 gap-2.5 overflow-y-auto p-3 thin-scroll md:grid-cols-2">
          {filtered.map((v) => {
            const badge = getClassificationLabel(v);
            const pills = getEvidencePills(v).slice(0, 4);
            const isSel = v.variant_id === selectedVariantId;
            return (
              <button
                key={v.variant_id}
                type="button"
                onClick={() => onSelectVariant(v)}
                className={`rounded-xl border p-3 text-left transition hover:border-blue-400 hover:shadow-sm ${
                  isSel ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-slate-50/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900">{v.identity.gene}</div>
                    <div className="font-mono text-[10.5px] text-slate-600">{v.identity.hgvs_c} {v.identity.hgvs_p}</div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {pills.map((p) => (
                    <span key={p} className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 border border-slate-200">
                      {p}
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex justify-between font-mono text-[10.5px] text-slate-600">
                  <span>VAF {(v.sample_qc.vaf * 100).toFixed(1)}% · DP {v.sample_qc.dp}×</span>
                  <span className="font-sans font-bold text-amber-800">{v.orthogonal_validation.method.split(" (")[0]}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
