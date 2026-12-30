import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { AnalysisCase, CustomFilterPreset, Domain, PrioritizedVariant, ReportingBin, ReviewState } from "./types/case";
import { TopNav, COHORT_OPTIONS, type CohortOption } from "./components/TopNav";
import { ExecutiveKpiStrip } from "./components/ExecutiveKpiStrip";
import { FilterRail, type FacetState } from "./components/FilterRail";
import { VariantTable } from "./components/VariantTable";
import { EvidenceDrawer } from "./components/EvidenceDrawer";
import { UploadVcfModal } from "./components/UploadVcfModal";
import { AuditLogDrawer } from "./components/AuditLogDrawer";
import { ClinicalReportModal } from "./components/ClinicalReportModal";
import { pingCloudHealth } from "./lib/api";
import { listPresetsLocal, loadCaseLocal, saveCaseLocal, savePresetLocal } from "./lib/idb";
import { recomputeGermlineFromCriteria, recomputeSomaticFromCriteria } from "./engine/scoring";

const EMPTY_FACETS: FacetState = {
  tier: "",
  maxAf: "",
  minVaf: 0,
  minDp: 0,
  consequence: "",
  onlyAcmgSf: false,
  excludeChip: false,
  onlyWetLab: false,
};

export default function App() {
  const [analysisCase, setAnalysisCase] = useState<AnalysisCase | null>(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [apiRssMb, setApiRssMb] = useState<number | null>(null);
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
  const [tumorPurityPct, setTumorPurityPct] = useState(60);
  const [facets, setFacets] = useState<FacetState>(EMPTY_FACETS);
  const [activePresetId, setActivePresetId] = useState<string | null>("all");
  const [checkedPresetIds, setCheckedPresetIds] = useState<Set<string>>(new Set());
  const [customPresets, setCustomPresets] = useState<CustomFilterPreset[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const loadCohort = useCallback(async (opt: CohortOption) => {
    const cached = await loadCaseLocal(opt.id);
    if (cached) {
      setAnalysisCase(cached);
      setTumorPurityPct(cached.sample_metadata.tumor_purity_pct ?? 60);
    } else {
      const resp = await fetch(opt.file);
      const data = (await resp.json()) as AnalysisCase;
      setAnalysisCase(data);
      setTumorPurityPct(data.sample_metadata.tumor_purity_pct ?? 60);
    }
    setSelectedVariantId(null);
    setFacets(EMPTY_FACETS);
    setActivePresetId("all");
    setNeedsReviewOnly(false);
    const savedPresets = await listPresetsLocal(opt.domain);
    setCustomPresets(savedPresets);
  }, []);

  // Load default NSCLC Somatic cohort instantaneously from Netlify CDN + wake Render silently
  useEffect(() => {
    loadCohort(COHORT_OPTIONS[1]);

    let cancelled = false;
    let attempts = 0;
    const check = async () => {
      const res = await pingCloudHealth();
      if (cancelled) return;
      if (res && res.status === "healthy") {
        setApiOnline(true);
        setApiRssMb(res.rss_mb);
        return;
      }
      attempts += 1;
      if (attempts < 8) setTimeout(check, 8000);
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [loadCohort]);

  const handleSwitchDomain = (domain: Domain) => {
    const opt = COHORT_OPTIONS.find((c) => c.domain === domain);
    if (opt) loadCohort(opt);
  };

  const handleSaveOverride = (
    variantId: string,
    patch: {
      criteria_overrides?: Record<string, { strength: string; status: string; direction?: string; reason?: string }>;
      reporting_bin?: ReportingBin;
      curator_notes?: string;
      interpretation_text?: string;
      review_state?: ReviewState;
    }
  ) => {
    setAnalysisCase((prev) => {
      if (!prev) return prev;
      const now = new Date().toISOString();
      const variants = prev.variants.map((v) => {
        if (v.variant_id !== variantId) return v;
        const mergedOv = { ...(v.curation.criteria_overrides || {}), ...(patch.criteria_overrides || {}) };
        return {
          ...v,
          germline_assessment: v.germline_assessment && patch.criteria_overrides
            ? recomputeGermlineFromCriteria(v.germline_assessment, patch.criteria_overrides)
            : v.germline_assessment,
          somatic_assessment: v.somatic_assessment && patch.criteria_overrides
            ? recomputeSomaticFromCriteria(v.somatic_assessment, patch.criteria_overrides)
            : v.somatic_assessment,
          curation: {
            ...v.curation,
            criteria_overrides: mergedOv,
            reporting_bin: patch.reporting_bin ?? v.curation.reporting_bin,
            curator_notes: patch.curator_notes ?? v.curation.curator_notes,
            interpretation_text: patch.interpretation_text ?? v.curation.interpretation_text,
            review_state: patch.review_state ?? v.curation.review_state,
            last_updated_by: "Curator (Local IndexedDB)",
            last_updated_at: now,
          },
        };
      });
      const updated: AnalysisCase = {
        ...prev,
        variants,
        audit_log: [
          {
            event_id: `evt_${Math.random().toString(36).slice(2, 10)}`,
            timestamp: now,
            user: "Curator (Local)",
            entity_type: "variant",
            entity_id: variantId,
            event_name: patch.criteria_overrides ? "CRITERIA_OVERRIDE" : "ASSESSMENT_UPDATED",
            description: patch.criteria_overrides
              ? `Updated rules: ${Object.keys(patch.criteria_overrides).join(", ")}`
              : `Bin=${patch.reporting_bin || "unchanged"}, state=${patch.review_state || "unchanged"}`,
          },
          ...prev.audit_log,
        ],
      };
      saveCaseLocal(updated);
      return updated;
    });
  };

  const handleRecordReportAction = (action: "draft" | "approve" | "revise", editReason: string, signoff: string[]) => {
    setAnalysisCase((prev) => {
      if (!prev) return prev;
      const history = [...(prev.report_history || [])];
      const version = `v${history.length + 1}.0`;
      const now = new Date().toISOString();
      history.push({ version, action, timestamp: now, user: signoff[0] || "Director", edit_reason: editReason || null, signoff_names: signoff });
      const updated: AnalysisCase = {
        ...prev,
        report_version: version,
        report_state: action === "approve" ? "approved" : action === "revise" ? "revised" : "draft",
        report_history: history,
        audit_log: [
          {
            event_id: `evt_${Math.random().toString(36).slice(2, 10)}`,
            timestamp: now,
            user: signoff[0] || "Director",
            entity_type: "report",
            entity_id: version,
            event_name: `REPORT_${action.toUpperCase()}`,
            description: editReason ? `Reason: ${editReason}` : `Signed ${version}`,
          },
          ...prev.audit_log,
        ],
      };
      saveCaseLocal(updated);
      return updated;
    });
  };

  const handleSaveCustomPreset = async (name: string) => {
    if (!analysisCase) return;
    const preset: CustomFilterPreset = {
      id: `custom_${Date.now()}`,
      name,
      domain: analysisCase.domain,
      checked: false,
      filters: {
        tiers: facets.tier ? [facets.tier] : [],
        maxAf: facets.maxAf ? Number(facets.maxAf) : null,
        minVaf: facets.minVaf,
        minDp: facets.minDp,
        onlyAcmgSf: facets.onlyAcmgSf,
        excludeChip: facets.excludeChip,
        onlyWetLab: facets.onlyWetLab,
        onlyNeedsReview: needsReviewOnly,
        consequence: facets.consequence,
      },
    };
    await savePresetLocal(preset);
    setCustomPresets((p) => [...p, preset]);
  };

  const filteredVariants = useMemo<PrioritizedVariant[]>(() => {
    if (!analysisCase) return [];
    const maxAfVal = facets.maxAf.trim() ? Number(facets.maxAf) : null;
    return analysisCase.variants.filter((v) => {
      if (needsReviewOnly && v.curation.review_state !== "needs_review") return false;
      if (facets.onlyAcmgSf && !v.identity.is_acmg_sf_v33) return false;
      if (facets.excludeChip && v.somatic_assessment?.chip_flag.chip_status) return false;
      if (facets.onlyWetLab && !v.orthogonal_validation.required && !v.pathogen_assessment?.is_minor_variant) return false;
      if (v.sample_qc.vaf < facets.minVaf) return false;
      if (v.sample_qc.dp < facets.minDp) return false;
      if (maxAfVal !== null && Number.isFinite(maxAfVal)) {
        const af = v.population_and_constraint.gnomad_v4_grpmax_faf95;
        if (af != null && af > maxAfVal) return false;
      }
      if (facets.consequence.trim() && !v.identity.consequence.toLowerCase().includes(facets.consequence.trim().toLowerCase())) {
        return false;
      }
      if (facets.tier.trim()) {
        const tierStr = `${v.somatic_assessment?.amp_actionability.tier || ""} ${v.germline_assessment?.class || ""} ${v.pathogen_assessment?.card_bin || ""} ${v.cohort_assessment?.tier || ""}`.toLowerCase();
        if (!tierStr.includes(facets.tier.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [analysisCase, facets, needsReviewOnly]);

  const selectedVariant = useMemo(
    () => analysisCase?.variants.find((v) => v.variant_id === selectedVariantId) || null,
    [analysisCase, selectedVariantId]
  );

  if (!analysisCase) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Loading VarPrio v2.0 Edge Sample Cohort...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <TopNav
        activeCaseId={analysisCase.case_id}
        activeDomain={analysisCase.domain}
        apiOnline={apiOnline}
        apiRssMb={apiRssMb}
        onSelectCohort={loadCohort}
        onSwitchDomain={handleSwitchDomain}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenAudit={() => setAuditOpen(true)}
        onOpenReport={() => setReportOpen(true)}
        onToggleRail={() => setRailOpen((o) => !o)}
      />

      {/* Mobile Domain Switcher */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-1.5 xl:hidden no-print">
        {(["germline", "somatic", "pathogen", "cohort"] as Domain[]).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleSwitchDomain(d)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold capitalize ${
              analysisCase.domain === d ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {/* Main Layout: Left Collapsible Filter Rail + Center Triage Surface */}
      <div className="flex min-h-[calc(100vh-56px)] flex-1">
        <FilterRail
          open={railOpen}
          domain={analysisCase.domain}
          facets={facets}
          onChangeFacets={setFacets}
          activePresetId={activePresetId}
          checkedPresetIds={checkedPresetIds}
          customPresets={customPresets}
          onApplyPreset={(id, patch) => {
            setActivePresetId(id);
            setFacets({ ...EMPTY_FACETS, ...patch });
          }}
          onTogglePresetChecked={(id) =>
            setCheckedPresetIds((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onSaveCustomPreset={handleSaveCustomPreset}
          onCloseMobile={() => setRailOpen(false)}
        />

        <main className="flex min-w-0 flex-1 flex-col gap-3 p-3 pb-16 lg:p-4 lg:pb-16">
          <ExecutiveKpiStrip
            analysisCase={analysisCase}
            needsReviewOnly={needsReviewOnly}
            onToggleNeedsReview={setNeedsReviewOnly}
            tumorPurityPct={tumorPurityPct}
            onChangePurity={setTumorPurityPct}
          />

          <VariantTable
            variants={filteredVariants}
            domain={analysisCase.domain}
            tumorPurityPct={tumorPurityPct}
            selectedVariantId={selectedVariantId}
            onSelectVariant={(v) => setSelectedVariantId(v.variant_id)}
          />
        </main>
      </div>

      {selectedVariant && (
        <EvidenceDrawer
          variant={selectedVariant}
          genomeBuild={analysisCase.genome_build}
          tumorPurityPct={tumorPurityPct}
          onClose={() => setSelectedVariantId(null)}
          onSaveOverride={handleSaveOverride}
        />
      )}

      {uploadOpen && (
        <UploadVcfModal
          domain={analysisCase.domain}
          apiOnline={apiOnline}
          onClose={() => setUploadOpen(false)}
          onCaseLoaded={(c) => {
            setAnalysisCase(c);
            saveCaseLocal(c);
          }}
        />
      )}

      {auditOpen && (
        <AuditLogDrawer
          events={analysisCase.audit_log}
          caseId={analysisCase.case_id}
          onClose={() => setAuditOpen(false)}
        />
      )}

      {reportOpen && (
        <ClinicalReportModal
          analysisCase={analysisCase}
          onClose={() => setReportOpen(false)}
          onRecordReportAction={handleRecordReportAction}
        />
      )}
    </div>
  );
}
