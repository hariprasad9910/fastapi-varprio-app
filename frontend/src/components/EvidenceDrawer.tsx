import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Maximize2, Minimize2, X } from "lucide-react";
import type { EvidenceCriterion, PrioritizedVariant, ReportingBin, ReviewState } from "../types/case";
import { IgvLocusViewer } from "./IgvLocusViewer";
import { calculateCcf, calculateDiploidCn } from "../engine/scoring";

interface Props {
  variant: PrioritizedVariant;
  genomeBuild: string;
  tumorPurityPct: number;
  onClose: () => void;
  onSaveOverride: (
    variantId: string,
    patch: {
      criteria_overrides?: Record<string, { strength: string; status: string; direction?: string; reason?: string }>;
      reporting_bin?: ReportingBin;
      curator_notes?: string;
      interpretation_text?: string;
      review_state?: ReviewState;
    }
  ) => void;
}

type DrawerTab = "vci" | "qc" | "pred" | "action" | "wetlab";

const STRENGTH_OPTIONS = ["Very Strong", "Strong", "Moderate+", "Moderate", "Supporting", "Unmet", "Excluded"];

export const EvidenceDrawer: React.FC<Props> = ({
  variant,
  genomeBuild,
  tumorPurityPct,
  onClose,
  onSaveOverride,
}) => {
  const [tab, setTab] = useState<DrawerTab>("vci");
  const [expanded, setExpanded] = useState(false);
  const [notes, setNotes] = useState(variant.curation.curator_notes || "");
  const [interp, setInterp] = useState(variant.curation.interpretation_text || "");
  const [bin, setBin] = useState<ReportingBin>(variant.curation.reporting_bin);

  const g = variant.germline_assessment;
  const s = variant.somatic_assessment;
  const p = variant.pathogen_assessment;
  const coh = variant.cohort_assessment;

  const activeCriteria: EvidenceCriterion[] = g
    ? g.criteria
    : s
    ? s.horak_oncogenicity.criteria
    : [];

  const totalPts = g ? g.total_points : s ? s.horak_oncogenicity.total_points : 0;
  const clsLabel = g ? g.class : s ? s.horak_oncogenicity.class : p ? `CARD ${p.card_bin}` : coh?.tier || "Unclassified";
  const thermoPct = Math.max(0, Math.min(100, ((totalPts + 10) / 22) * 100));

  const ccf = s ? calculateCcf(variant.sample_qc.vaf, tumorPurityPct) : null;
  const adjCn = variant.sample_qc.fold_change != null ? calculateDiploidCn(tumorPurityPct, variant.sample_qc.fold_change) : null;

  const handleToggleStrength = (crit: EvidenceCriterion, nextStrength: string) => {
    const status = nextStrength === "Unmet" ? "unmet" : nextStrength === "Excluded" ? "excluded" : crit.direction === "benign" ? "benign_met" : "met";
    onSaveOverride(variant.variant_id, {
      criteria_overrides: {
        [crit.code]: {
          strength: nextStrength,
          status,
          direction: crit.direction || (crit.code.startsWith("B") || crit.code.startsWith("SB") ? "benign" : "pathogenic"),
        },
      },
    });
  };

  return (
    <div
      className={`fixed inset-y-0 right-0 z-40 flex flex-col border-l border-slate-200 bg-white shadow-2xl transition-all no-print ${
        expanded ? "w-full max-w-5xl" : "w-full sm:w-[540px]"
      }`}
      role="dialog"
      aria-label="Biomarker and Evidence Curation Drawer"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="text-base font-extrabold text-slate-900">{variant.identity.gene}</h2>
            <span className="font-mono text-xs text-slate-600">
              {variant.identity.hgvs_c || `${variant.identity.chrom}:${variant.identity.pos}`} {variant.identity.hgvs_p || ""}
            </span>
            {variant.identity.is_acmg_sf_v33 && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">ACMG SF v3.3</span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
            <span>{variant.identity.mane_select_transcript || variant.identity.consequence}</span>
            <span className="font-bold text-blue-700">{clsLabel}</span>
            {(g || s) && <span className="font-mono font-bold text-slate-800">({totalPts >= 0 ? "+" : ""}{totalPts} pts)</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            title={expanded ? "Restore 540px drawer" : "Expand modal"}
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 5 Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 pt-2 text-xs font-bold">
        {[
          { id: "vci", label: "A. Classification & VCI" },
          { id: "qc", label: "B. Technical QC & Locus" },
          { id: "pred", label: "C. Predictors & Pop" },
          { id: "action", label: "D. Actionability / AMR" },
          { id: "wetlab", label: "E. Wet-Lab Plan" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as DrawerTab)}
            className={`shrink-0 border-b-2 px-2.5 pb-2 transition ${
              tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 thin-scroll space-y-4">
        {tab === "vci" && (
          <>
            {(g || s) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Bayesian Point Thermometer</span>
                  <span className="font-mono">{totalPts >= 0 ? "+" : ""}{totalPts} pts → {clsLabel}</span>
                </div>
                <div className="relative h-3 w-full overflow-hidden rounded-full bg-gradient-to-r from-emerald-500 via-amber-300 to-red-600">
                  <div
                    className="absolute top-0 h-3 w-1.5 -translate-x-1/2 rounded bg-slate-900 ring-2 ring-white"
                    style={{ left: `${thermoPct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[9.5px] font-semibold text-slate-500">
                  <span>Benign (≤-7)</span>
                  <span>LB (-6..-1)</span>
                  <span>VUS (0..+5)</span>
                  <span>LP (+6..+9)</span>
                  <span>Path/Onc (≥+10)</span>
                </div>
                {g?.conflicting_evidence && (
                  <div className="mt-2 flex items-center gap-1.5 rounded bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" /> Conflicting Evidence Flag (≥+4 &amp; ≤-4) — manual review required
                  </div>
                )}
              </div>
            )}

            {/* Color-coded Rule Pills with Strength Override Dropdown */}
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Interactive Criteria ({activeCriteria.length})
              </div>
              {activeCriteria.map((c) => {
                const isPath = c.status === "met" && c.points > 0;
                const isBen = c.status === "benign_met" || c.points < 0;
                const pillCls = isPath
                  ? "border-red-300 bg-red-50 text-red-900"
                  : isBen
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-slate-200 bg-slate-50 text-slate-500";
                return (
                  <div key={c.code} className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${pillCls}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-extrabold">
                        <span>{c.code}</span>
                        <span className="font-mono text-[11px]">({c.points >= 0 ? "+" : ""}{c.points})</span>
                      </div>
                      <div className="truncate text-[10.5px] opacity-80">{c.reason || c.source || c.status}</div>
                    </div>
                    <select
                      value={c.strength}
                      disabled={c.code === "PP5" || c.code === "BP6"}
                      onChange={(e) => handleToggleStrength(c, e.target.value)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                    >
                      {STRENGTH_OPTIONS.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
              {!activeCriteria.length && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  Domain-specific rule classification: <strong>{clsLabel}</strong>. Use Reporting Bin &amp; Notes below for sign-off.
                </div>
              )}
            </div>

            {/* Reporting Bin + Notes + Draft/Final */}
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Reporting Bin</label>
                <select
                  value={bin}
                  onChange={(e) => setBin(e.target.value as ReportingBin)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="causal">Causal Variant</option>
                  <option value="tier1_actionable">Somatic Tier I Actionable</option>
                  <option value="tier2_actionable">Somatic Tier II Actionable</option>
                  <option value="secondary_finding">Secondary Finding (ACMG SF v3.3)</option>
                  <option value="vus_to_report">VUS to Report</option>
                  <option value="not_relevant">Not Relevant / Excluded</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Curator Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  placeholder="Internal review comments..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Clinical Interpretation Text</label>
                <textarea
                  rows={3}
                  value={interp}
                  onChange={(e) => setInterp(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  placeholder="Structured narrative included on generated clinical report..."
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onSaveOverride(variant.variant_id, { reporting_bin: bin, curator_notes: notes, interpretation_text: interp, review_state: "draft" })}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => onSaveOverride(variant.variant_id, { reporting_bin: bin, curator_notes: notes, interpretation_text: interp, review_state: "final" })}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark Final
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "qc" && (
          <div className="space-y-3">
            <IgvLocusViewer variant={variant} genomeBuild={genomeBuild} />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-500">Depth / VAF / Filter</div>
                <div className="mt-1 font-mono font-bold text-slate-900">
                  DP {variant.sample_qc.dp}× · {(variant.sample_qc.vaf * 100).toFixed(1)}% · {variant.sample_qc.filter}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-500">QUAL / GQ / SB</div>
                <div className="mt-1 font-mono font-bold text-slate-900">
                  {variant.sample_qc.qual ?? "—"} / {variant.sample_qc.gq ?? "—"} / {variant.sample_qc.sb ?? "—"}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-500">Mutect2 TLOD / GERMQ / ROQ</div>
                <div className="mt-1 font-mono font-bold text-slate-900">
                  {variant.sample_qc.tlod ?? "—"} / {variant.sample_qc.germq ?? "—"} / {variant.sample_qc.roq ?? "—"}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-500">MBQ / MMQ / F1R2 / F2R1</div>
                <div className="mt-1 font-mono text-[11px] font-bold text-slate-900">
                  {variant.sample_qc.mbq ?? "—"} / {variant.sample_qc.mmq ?? "—"} · [{variant.sample_qc.f1r2?.join(",") ?? "—"}] / [{variant.sample_qc.f2r1?.join(",") ?? "—"}]
                </div>
              </div>
            </div>

            {ccf && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs">
                <div className="font-extrabold text-indigo-900">Clonality &amp; LOH Model (TP = {tumorPurityPct}%)</div>
                <div className="mt-1 grid grid-cols-3 gap-2 font-mono text-[11px] text-indigo-950">
                  <div>CCF: <strong>{ccf.ccf.toFixed(2)}</strong></div>
                  <div>Label: <strong>{ccf.clonality_label}</strong></div>
                  <div>LOH: <strong>{ccf.loh_status}</strong></div>
                </div>
                {adjCn !== null && (
                  <div className="mt-1 font-mono text-[11px] text-indigo-900">
                    Diploid-adjusted Copy Number: <strong>{adjCn}</strong> (FC={variant.sample_qc.fold_change})
                  </div>
                )}
                {ccf.ambiguous_multiplicity && (
                  <div className="mt-2 flex items-center gap-1.5 rounded bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {ccf.ambiguous_warning}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "pred" && (
          <div className="space-y-3 text-xs">
            {[
              { name: "REVEL (Pejaver 2022)", data: variant.in_silico.revel, val: variant.in_silico.revel?.score, max: 1 },
              { name: "AlphaMissense (Bergquist 2025)", data: variant.in_silico.alphamissense, val: variant.in_silico.alphamissense?.score, max: 1 },
              { name: "SpliceAI (Walker 2023)", data: variant.in_silico.spliceai, val: variant.in_silico.spliceai?.max_delta, max: 1 },
            ].map((row) => (
              <div key={row.name} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>{row.name}</span>
                  <span className="font-mono">{row.val != null ? row.val.toFixed(3) : "—"} · {row.data?.calibrated_code || "Missing"} ({row.data?.points ?? 0})</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${(row.data?.points ?? 0) > 0 ? "bg-red-500" : (row.data?.points ?? 0) < 0 ? "bg-emerald-500" : "bg-slate-400"}`}
                    style={{ width: `${row.val != null ? Math.min(100, row.val * 100) : 0}%` }}
                  />
                </div>
              </div>
            ))}

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">gnomAD v4.1 Population &amp; Constraint</div>
              <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div>grpmax_faf95: <strong>{variant.population_and_constraint.gnomad_v4_grpmax_faf95 ?? 0}</strong></div>
                <div>LOEUF: <strong>{variant.population_and_constraint.loeuf_v4 ?? "—"}</strong></div>
                <div>Source: <strong>{variant.population_and_constraint.loeuf_source || "—"}</strong></div>
                <div>Decile: <strong>{variant.population_and_constraint.loeuf_decile ?? "—"} / 10</strong></div>
                <div>pLI: <strong>{variant.population_and_constraint.pli ?? "—"}</strong></div>
                <div>Missense Z: <strong>{variant.population_and_constraint.missense_z ?? "—"}</strong></div>
              </div>
            </div>
          </div>
        )}

        {tab === "action" && (
          <div className="space-y-3 text-xs">
            {s ? (
              <>
                <div className="rounded-xl border border-purple-200 bg-purple-50 p-3">
                  <div className="font-extrabold text-purple-900">AMP/ASCO/CAP Actionability: {s.amp_actionability.tier}</div>
                  <div className="mt-1 text-purple-800">
                    OncoKB: <strong>{s.amp_actionability.oncokb_level || "—"}</strong> · CIViC: <strong>{s.amp_actionability.civic_level || "—"}</strong> · Role: <strong>{s.gene_cancer_role}</strong>
                  </div>
                </div>
                {s.chip_flag.warning && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-semibold text-amber-900">
                    CHIP Advisory ({s.chip_flag.chip_status}): {s.chip_flag.warning}
                  </div>
                )}
                <div className="space-y-2">
                  {s.amp_actionability.therapies.map((th, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 bg-white p-2.5 flex justify-between items-center">
                      <div>
                        <div className="font-bold text-slate-900">{th.drug}</div>
                        <div className="text-[11px] text-slate-500">Authority: {th.authority || "—"} {th.rxnorm ? `· RxNorm ${th.rxnorm}` : ""}</div>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{th.response}</span>
                    </div>
                  ))}
                  {!s.amp_actionability.therapies.length && <div className="text-slate-500">No linked targeted therapies for this locus.</div>}
                </div>
              </>
            ) : p ? (
              <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 space-y-1">
                <div className="font-extrabold text-teal-900">CARD / AMRFinderPlus Resistance Matrix</div>
                <div>CARD Bin: <strong>{p.card_bin}</strong> · AMRFinderPlus: <strong>{p.amrfinder_method}</strong></div>
                <div>Drug Class: <strong>{p.drug_class}</strong> · Identity: <strong>{p.identity_pct}%</strong> · Coverage: <strong>{p.coverage_pct}%</strong></div>
                {p.platform_caution && <div className="font-bold text-amber-800">{p.platform_caution}</div>}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="font-extrabold text-slate-900">Phenotype / Cohort Evidence</div>
                <div>Exomiser Score: <strong>{variant.in_silico.exomiser_score ?? "—"}</strong></div>
                <div>ACMG SF v3.3 Actionable Gene: <strong>{variant.identity.is_acmg_sf_v33 ? "YES (84-gene list)" : "No"}</strong></div>
                {coh && <div>Signal: <strong>{coh.signal_type}</strong> · Tier: <strong>{coh.tier}</strong></div>}
              </div>
            )}
          </div>
        )}

        {tab === "wetlab" && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Deterministic Orthogonal Validation Plan</div>
            <div className="text-base font-extrabold text-slate-900">{variant.orthogonal_validation.method}</div>
            <p className="text-slate-700 leading-relaxed">{variant.orthogonal_validation.rationale}</p>
            {variant.orthogonal_validation.estimated_savings_usd ? (
              <div className="inline-block rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                Estimated Cost Avoidance: ~${variant.orthogonal_validation.estimated_savings_usd} / variant
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
};
