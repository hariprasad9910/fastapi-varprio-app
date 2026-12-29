// VarPrio v2.0 — 3-Phase, 4-Domain Clinical & Genomic Interpretation Workbench Controller

let CURRENT_RUN = null;
let ACTIVE_CHART_ID = "composite_summary";
let ACTIVE_DOMAIN = "germline"; // germline | somatic | pathogen | cohort
let SELECTED_ASSAY = "germline_wes";
let SELECTED_STEP = 1; // 1..8 or "ALL"
let STEP_ENABLED = { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true, 8: true };
let EXPANDED_VARIANT_IDS = new Set();
let LAST_UPLOADED_FILE_SIG = null;
let API_ONLINE = false;
let PING_ATTEMPTS = 0;
let TOAST_TIMER = null;

// Extra step-level metrics preserved for the FastAPI 8-stage engine
const EXTRA_STEP_METRICS = {
  filter_orientation_artifacts: true,
  filter_pon: true,
  min_tlod: 6.3,
  mask_giab_low_complexity: true,
  enable_hotspot_whitelist: true,
  enable_founder_rescue: true,
  require_mane_when_present: true,
  enable_conservation_filter: true,
  noncoding_phylop_min: 2.0,
  enable_insilico_filter: true,
  alphamissense_min: 0.564,
  cadd_min: 20.0,
  discard_benign_acmg: true,
  enable_sv_integration: true,
  enable_sanger_qc: true,
  sanger_dp_threshold: 20,
  sv_min_annotsv_class: 4,
  enable_rna_validation: true,
  rna_z_min: 2.0,
  rna_dpsi_min: 0.20,
};

const REMOTE_BACKEND_URL = "https://varprio-fastapi-backend.onrender.com";
const USE_SAME_ORIGIN_PROXY =
  window.location.protocol !== "file:" &&
  !window.location.hostname.endsWith("github.io");
const BACKEND_URL = USE_SAME_ORIGIN_PROXY ? "" : REMOTE_BACKEND_URL;

const ASSAY_DEFAULTS = {
  germline_wes: {
    display_name: "Germline WES",
    min_dp: 15,
    min_gq: 20,
    parent_ref_ab_max: 0.02,
    somatic_min_vaf: 0.05,
    dom_af_popmax: 0.0001,
    rec_af_popmax: 0.01,
    loeuf_max: 0.60,
  },
  germline_wgs: {
    display_name: "Germline WGS",
    min_dp: 10,
    min_gq: 20,
    parent_ref_ab_max: 0.02,
    somatic_min_vaf: 0.05,
    dom_af_popmax: 0.0001,
    rec_af_popmax: 0.01,
    loeuf_max: 0.60,
  },
  somatic_wes: {
    display_name: "Somatic WES",
    min_dp: 30,
    min_gq: 0,
    parent_ref_ab_max: 0.02,
    somatic_min_vaf: 0.05,
    dom_af_popmax: 0.001,
    rec_af_popmax: 0.01,
    loeuf_max: 0.60,
  },
  somatic_wgs: {
    display_name: "Somatic WGS",
    min_dp: 20,
    min_gq: 0,
    parent_ref_ab_max: 0.01,
    somatic_min_vaf: 0.05,
    dom_af_popmax: 0.001,
    rec_af_popmax: 0.01,
    loeuf_max: 0.60,
  },
};

const DOMAIN_META = {
  germline: { label: "Domain 1 — Germline & Rare Disease", defaultAssay: "germline_wes" },
  somatic: { label: "Domain 2 — Oncology / Somatic", defaultAssay: "somatic_wes" },
  pathogen: { label: "Domain 3 — Pathogen AMR", defaultAssay: "germline_wes" },
  cohort: { label: "Domain 4 — Cohort & Population", defaultAssay: "germline_wes" },
};

const STEP_META = {
  1: {
    title: "Step 1: Technical QC & Alignment Filtering",
    operation: "Evaluates depth (DP), call confidence (GQ or Mutect2 TLOD/GERMQ), AB/VAF, strand bias, PoN/F1R2, and GIAB masking.",
    defaultStat: "DP • GQ/TLOD • AB/VAF",
  },
  2: {
    title: "Step 2: Population Allele Frequency (gnomAD v4.1) & Whitelists",
    operation: "Applies Dominant/De Novo & Recessive AF cutoffs alongside founder rescue or somatic COSMIC/OncoKB/CHIP whitelists.",
    defaultStat: "gnomAD v4.1 • Whitelists",
  },
  3: {
    title: "Step 3: Transcript Consequence (MANE) & Evolutionary Conservation",
    operation: "Selects HIGH/MODERATE coding & near-splice impacts on MANE transcripts plus WGS non-coding conserved loci (PhyloP/Gnocchi).",
    defaultStat: "SO Impact • PhyloP100",
  },
  4: {
    title: "Step 4: ClinGen-Calibrated In Silico, SpliceAI & v4.1 Constraint",
    operation: "Scores REVEL, AlphaMissense, CADD, SpliceAI, LOFTEE HC, and gnomAD v4.1 LOEUF constraint (AD priority only).",
    defaultStat: "REVEL • AM • SpliceAI",
  },
  5: {
    title: "Step 5: Inheritance Segregation (.PED) & Somatic Clonality (CCF / LOH)",
    operation: "Routes Trio De Novo/Recessive/Comp-Het or Singleton phasing, or Tumor-Normal CCF & 2-hit TSG LOH.",
    defaultStat: ".PED Trio • Clonality/LOH",
  },
  6: {
    title: "Step 6: Phenotype Ranking & Clinical Classification (ACMG / Tier I–IV)",
    operation: "Computes Exomiser HPO rank, ClinGen SVI Class 1–5 (PM2+1, no PP5/BP6), and Somatic VICC + AMP Tiers I–IV.",
    defaultStat: "Exomiser • VICC • AMP",
  },
  7: {
    title: "Step 7: Parallel SV/CNV Integration & Visual / Orthogonal QC",
    operation: "Integrates AnnotSV Class 4–5 SVs/CNVs, flags homology/read-end visual artifacts, and triggers Sanger/ddPCR checks.",
    defaultStat: "AnnotSV • Visual QC",
  },
  8: {
    title: "Step 8: Multi-Omic RNA-seq Functional Validation (DROP)",
    operation: "Evaluates OUTRIDER |Z| & FRASER |ΔΨ| for PS3/PVS1_RNA refinement and flags unsolved constrained VUS for GeneMatcher.",
    defaultStat: "DROP PS3 • GeneMatcher",
  },
  ALL: {
    title: "Connected Pipeline: Steps 1–8 End-to-End Integration",
    operation: "Connects all checked stages sequentially so optimized Stage 1–8 cutoffs flow into Phase 3 prioritization & exports.",
    defaultStat: "End-to-End Pipeline",
  },
};

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, durationMs = 4200) {
  const el = document.getElementById("toastMsg");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(TOAST_TIMER);
  TOAST_TIMER = setTimeout(() => el.classList.add("hidden"), durationMs);
}

function apiUrl(path) {
  return `${BACKEND_URL}${path}`;
}

async function pingBackend(isRetry = false) {
  const pill = document.getElementById("apiStatusPill");
  const txt = document.getElementById("apiStatusText");
  if (!isRetry) {
    pill.classList.remove("online");
    pill.classList.add("waking");
    txt.textContent = "Waking Cloud Engine (~30s) — Instant Demo Active";
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(apiUrl("/api/health"), { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    API_ONLINE = true;
    pill.classList.remove("waking");
    pill.classList.add("online");
    pill.title = `Connected to VarPrio FastAPI v${data.version || "2.0"} (${USE_SAME_ORIGIN_PROXY ? "same-origin proxy" : REMOTE_BACKEND_URL})`;
    txt.textContent = "API Engine Ready";
  } catch {
    clearTimeout(timeout);
    API_ONLINE = false;
    pill.classList.remove("online");
    pill.classList.add("waking");
    txt.textContent = "Waking Cloud Engine (~30s) — Instant Demo Active";
    PING_ATTEMPTS += 1;
    if (PING_ATTEMPTS <= 6) {
      setTimeout(() => pingBackend(true), 8000);
    }
  }
}

function selectDomainCard(domainId, updateAssay = true) {
  if (!DOMAIN_META[domainId]) return;
  ACTIVE_DOMAIN = domainId;

  document.querySelectorAll(".domain-card").forEach((card) => {
    const active = card.dataset.domain === domainId;
    card.classList.toggle("selected", active);
    const chk = card.querySelector(".active-check");
    if (chk) chk.classList.toggle("hidden", !active);
  });

  document.getElementById("activeDomainPill").textContent = `Active: ${DOMAIN_META[domainId].label}`;

  if (updateAssay && (domainId === "germline" || domainId === "somatic")) {
    const activeToggle = document.querySelector(`.assay-toggle[data-toggle-domain="${domainId}"] .assay-toggle-btn.active`);
    const desiredAssay = activeToggle ? activeToggle.dataset.assayBtn : DOMAIN_META[domainId].defaultAssay;
    selectAssayProfile(desiredAssay, true);
  }
}

function selectAssayProfile(profileId, applyDefaults = true) {
  if (!ASSAY_DEFAULTS[profileId]) return;
  SELECTED_ASSAY = profileId;
  const spec = ASSAY_DEFAULTS[profileId];

  const activeAssayPill = document.getElementById("activeAssayPill");
  if (activeAssayPill) activeAssayPill.textContent = `Active Assay: ${spec.display_name}`;

  const note = document.getElementById("assayBenchmarkNote");
  if (note) note.innerHTML = `Selected Assay: <strong>${escHtml(spec.display_name)}</strong>`;

  // Sync Phase 2 WES/WGS toggle pills
  const isSomatic = profileId.startsWith("somatic");
  const toggleDomain = isSomatic ? "somatic" : "germline";
  document.querySelectorAll(`.assay-toggle[data-toggle-domain="${toggleDomain}"] .assay-toggle-btn`).forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.assayBtn === profileId);
  });

  if (applyDefaults) {
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    setVal("minDp", spec.min_dp);
    setVal("minGq", spec.min_gq);
    setVal("parentAbMax", spec.parent_ref_ab_max);
    setVal("somaticMinVaf", spec.somatic_min_vaf);
    setVal("domAf", spec.dom_af_popmax);
    setVal("recAf", spec.rec_af_popmax);
    setVal("loeufMax", spec.loeuf_max);
  }
  renderActiveStepCard();
}

function resolveActiveStages(overrideStages = null) {
  if (Array.isArray(overrideStages) && overrideStages.length) {
    return [...new Set(overrideStages)].sort((a, b) => a - b);
  }
  const mode = document.getElementById("stepExecMode").value;
  if (SELECTED_STEP === "ALL") return [1, 2, 3, 4, 5, 6, 7, 8];
  if (mode === "single") return [Number(SELECTED_STEP)];
  if (mode === "progressive") {
    const n = Number(SELECTED_STEP);
    return Array.from({ length: n }, (_, i) => i + 1);
  }
  const checked = [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => STEP_ENABLED[s]);
  return checked.length ? checked : [1, 2, 3, 4, 5, 6, 7, 8];
}

function collectConfig(overrideStages = null) {
  const rawGenes = document.getElementById("targetGenesInput").value || "";
  const targetGenes = rawGenes
    .split(/[,;\s]+/)
    .map((g) => g.trim().toUpperCase())
    .filter(Boolean);

  const profileId = SELECTED_ASSAY || "germline_wes";
  const isSomatic = profileId.startsWith("somatic");
  const isWgs = profileId.endsWith("wgs");

  return {
    assay_profile: profileId,
    analysis_context: isSomatic ? "somatic" : "germline",
    seq_type: isWgs ? "WGS" : "WES",
    active_stages: resolveActiveStages(overrideStages),
    force_mode: document.getElementById("forceMode").value,
    min_dp: parseInt(document.getElementById("minDp").value || (isSomatic ? "30" : "15"), 10),
    min_gq: parseInt(document.getElementById("minGq").value || (isSomatic ? "0" : "20"), 10),
    parent_ref_ab_max: parseFloat(document.getElementById("parentAbMax").value || "0.02"),
    somatic_min_vaf: parseFloat(document.getElementById("somaticMinVaf").value || "0.05"),
    estimated_tumor_purity: parseFloat(document.getElementById("tumorPurity").value || "0.60"),
    dom_af_popmax: parseFloat(document.getElementById("domAf").value || "0.0001"),
    rec_af_popmax: parseFloat(document.getElementById("recAf").value || "0.01"),
    revel_supporting: parseFloat(document.getElementById("revelMin").value || "0.644"),
    spliceai_sensitivity: parseFloat(document.getElementById("spliceaiMin").value || "0.20"),
    loeuf_max: parseFloat(document.getElementById("loeufMax").value || "0.60"),
    exomiser_score_min: parseFloat(document.getElementById("exomiserMin").value || "0.80"),
    parentage_confirmed: document.getElementById("parentageConfirmed").checked,
    target_genes: targetGenes,
    gene_optimization_mode: document.getElementById("geneOptMode").value,
    gene_priority_bonus: parseFloat(document.getElementById("genePriorityBonus").value || "0.25"),
    relaxed_af_for_target_genes: document.getElementById("relaxedTargetAf").checked,
    filter_orientation_artifacts: EXTRA_STEP_METRICS.filter_orientation_artifacts,
    filter_pon: EXTRA_STEP_METRICS.filter_pon,
    min_tlod: EXTRA_STEP_METRICS.min_tlod,
    mask_giab_low_complexity: EXTRA_STEP_METRICS.mask_giab_low_complexity,
    enable_hotspot_whitelist: EXTRA_STEP_METRICS.enable_hotspot_whitelist,
    enable_founder_rescue: EXTRA_STEP_METRICS.enable_founder_rescue,
    require_mane_when_present: EXTRA_STEP_METRICS.require_mane_when_present,
    enable_conservation_filter: EXTRA_STEP_METRICS.enable_conservation_filter,
    noncoding_phylop_min: EXTRA_STEP_METRICS.noncoding_phylop_min,
    enable_insilico_filter: EXTRA_STEP_METRICS.enable_insilico_filter,
    alphamissense_min: EXTRA_STEP_METRICS.alphamissense_min,
    cadd_min: EXTRA_STEP_METRICS.cadd_min,
    discard_benign_acmg: EXTRA_STEP_METRICS.discard_benign_acmg,
    enable_sv_integration: EXTRA_STEP_METRICS.enable_sv_integration,
    enable_sanger_qc: EXTRA_STEP_METRICS.enable_sanger_qc,
    sanger_dp_threshold: EXTRA_STEP_METRICS.sanger_dp_threshold,
    sv_min_annotsv_class: EXTRA_STEP_METRICS.sv_min_annotsv_class,
    enable_rna_validation: EXTRA_STEP_METRICS.enable_rna_validation,
    rna_z_min: EXTRA_STEP_METRICS.rna_z_min,
    rna_dpsi_min: EXTRA_STEP_METRICS.rna_dpsi_min,
  };
}

function bindStepSyncInput(stepInputId, targetKind, targetKey, isCheckbox = false) {
  const el = document.getElementById(stepInputId);
  if (!el) return;
  el.addEventListener("change", () => {
    const val = isCheckbox ? el.checked : el.value;
    if (targetKind === "dom") {
      const domEl = document.getElementById(targetKey);
      if (domEl) {
        if (isCheckbox) domEl.checked = Boolean(val);
        else domEl.value = val;
      }
    } else if (targetKind === "extra") {
      if (isCheckbox) {
        EXTRA_STEP_METRICS[targetKey] = Boolean(val);
      } else {
        const parsed =
          targetKey === "sanger_dp_threshold" || targetKey === "sv_min_annotsv_class"
            ? parseInt(val || "0", 10)
            : parseFloat(val || "0");
        EXTRA_STEP_METRICS[targetKey] = Number.isNaN(parsed) ? EXTRA_STEP_METRICS[targetKey] : parsed;
      }
    }
  });
}

function getFunnelStageMetric(stageNum) {
  if (!CURRENT_RUN || !CURRENT_RUN.stage_funnel) return null;
  return CURRENT_RUN.stage_funnel.find((s) => s.stage_number === stageNum) || null;
}

function renderActiveStepCard() {
  const card = document.getElementById("activeStepCard");
  if (!card) return;
  const meta = STEP_META[SELECTED_STEP] || STEP_META[1];
  const assayLabel = ASSAY_DEFAULTS[SELECTED_ASSAY || "germline_wes"].display_name;

  const val = (id) => escHtml(document.getElementById(id)?.value ?? "");
  const chk = (id) => (document.getElementById(id)?.checked ? "checked" : "");
  const eChk = (k) => (EXTRA_STEP_METRICS[k] ? "checked" : "");
  const stepNum = SELECTED_STEP === "ALL" ? "ALL" : Number(SELECTED_STEP);

  let metricsHtml = "";
  if (stepNum === 1) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label for="stepMinDp">Minimum Read Depth (DP)</label><input type="number" id="stepMinDp" value="${val("minDp")}" min="1" /><small>Synced with core cutoffs</small></div>
        <div class="step-metric-field"><label for="stepMinGq">Min Germline GQ (0 Somatic)</label><input type="number" id="stepMinGq" value="${val("minGq")}" min="0" /><small>Diploid genotype confidence</small></div>
        <div class="step-metric-field"><label for="stepMinVaf">Somatic Tumor VAF ≥</label><input type="number" id="stepMinVaf" value="${val("somaticMinVaf")}" step="0.01" min="0" max="1" /><small>Somatic alternate fraction</small></div>
        <div class="step-metric-field"><label for="stepMinTlod">Mutect2 TLOD ≥</label><input type="number" id="stepMinTlod" value="${EXTRA_STEP_METRICS.min_tlod}" step="0.5" min="0" /><small>Somatic log-odds threshold</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepMaskGiab" ${eChk("mask_giab_low_complexity")} /> Mask GIAB Low-Complexity (WGS)</label><small>Drops tandem/segdup artifacts</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepFilterPon" ${eChk("filter_pon")} /> Filter PoN &amp; F1R2 Artifacts</label><small>Panel of Normals &amp; FFPE bias</small></div>
      </div>`;
  } else if (stepNum === 2) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label for="stepDomAf">Dominant / De Novo AF_popmax &lt;</label><input type="number" id="stepDomAf" value="${val("domAf")}" step="0.00005" /><small>gnomAD v4.1 popmax limit</small></div>
        <div class="step-metric-field"><label for="stepRecAf">Recessive AF_popmax &lt;</label><input type="number" id="stepRecAf" value="${val("recAf")}" step="0.001" /><small>Carrier / AR track limit</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepFounderRescue" ${eChk("enable_founder_rescue")} /> Germline Founder / ClinVar Rescue</label><small>Protects hypomorphic alleles ≤5%</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepHotspotWhitelist" ${eChk("enable_hotspot_whitelist")} /> Somatic COSMIC/OncoKB Whitelist</label><small>Shields hotspot &amp; TERT drivers</small></div>
      </div>`;
  } else if (stepNum === 3) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepRequireMane" ${eChk("require_mane_when_present")} /> Prioritize MANE Select / Plus Clinical</label><small>Canonical GRCh38 transcript</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepConservedFilter" ${eChk("enable_conservation_filter")} /> WGS Conserved Non-Coding Rescue</label><small>Retains conserved UTR/promoter</small></div>
        <div class="step-metric-field"><label for="stepPhylopMin">Non-Coding PhyloP100way &gt;</label><input type="number" id="stepPhylopMin" value="${EXTRA_STEP_METRICS.noncoding_phylop_min}" step="0.5" /><small>Evolutionary conservation gate</small></div>
      </div>`;
  } else if (stepNum === 4) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepInsilicoFilter" ${eChk("enable_insilico_filter")} /> Enable In-Silico Filtering Gate</label><small>Pass all Stage 3 hits if off</small></div>
        <div class="step-metric-field"><label for="stepRevelMin">REVEL Supporting PP3 ≥</label><input type="number" id="stepRevelMin" value="${val("revelMin")}" step="0.01" /><small>Pejaver 2022 calibrated cutoff</small></div>
        <div class="step-metric-field"><label for="stepAmMin">AlphaMissense Cutoff ≥</label><input type="number" id="stepAmMin" value="${EXTRA_STEP_METRICS.alphamissense_min}" step="0.01" /><small>Native LP ≥0.564 (SVI ≥0.792)</small></div>
        <div class="step-metric-field"><label for="stepSpliceAiMin">SpliceAI Sensitivity ≥</label><input type="number" id="stepSpliceAiMin" value="${val("spliceaiMin")}" step="0.05" /><small>Triggers RNA-seq/RT-PCR action</small></div>
        <div class="step-metric-field"><label for="stepLoeufMax">gnomAD v4.1 LOEUF &lt;</label><input type="number" id="stepLoeufMax" value="${val("loeufMax")}" step="0.05" /><small>AD haploinsufficiency priority</small></div>
      </div>`;
  } else if (stepNum === 5) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label for="stepForceMode">Pedigree / Segregation Mode</label><select id="stepForceMode"><option value="auto" ${val("forceMode") === "auto" ? "selected" : ""}>Auto (.PED)</option><option value="trio" ${val("forceMode") === "trio" ? "selected" : ""}>Force Trio</option><option value="singleton" ${val("forceMode") === "singleton" ? "selected" : ""}>Force Singleton</option></select><small>Synced with core cutoffs</small></div>
        <div class="step-metric-field"><label for="stepParentAbMax">Parental Ref Mosaic AB ≤</label><input type="number" id="stepParentAbMax" value="${val("parentAbMax")}" step="0.01" /><small>Excludes parental mosaicism</small></div>
        <div class="step-metric-field"><label for="stepTumorPurity">Estimated Tumor Purity</label><input type="number" id="stepTumorPurity" value="${val("tumorPurity")}" min="0.1" max="1" step="0.05" /><small>Diploid CCF &amp; LOH estimation</small></div>
      </div>`;
  } else if (stepNum === 6) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label for="stepExomiserMin">Exomiser HPO Priority ≥</label><input type="number" id="stepExomiserMin" value="${val("exomiserMin")}" step="0.05" /><small>Phenotype ranking gate</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepParentageConf" ${chk("parentageConfirmed")} /> Parentage Confirmed (PS2 vs PM6)</label><small>ClinGen SVI v1.1 rule</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepDiscardBenign" ${eChk("discard_benign_acmg")} /> Discard Class 1–2 / Tier IV</label><small>Uncheck to retain benign hits</small></div>
      </div>`;
  } else if (stepNum === 7) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepEnableSv" ${eChk("enable_sv_integration")} /> Enable AnnotSV SV/CNV Integration</label><small>Merges Class 4–5 SVs</small></div>
        <div class="step-metric-field"><label for="stepSvClassMin">Min AnnotSV Class</label><input type="number" id="stepSvClassMin" value="${EXTRA_STEP_METRICS.sv_min_annotsv_class}" min="1" max="5" /><small>4 (LP) or 5 (P) recommended</small></div>
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepEnableSangerQc" ${eChk("enable_sanger_qc")} /> Orthogonal Sanger / ddPCR QC</label><small>Flags low-DP/AB &amp; pseudogenes</small></div>
        <div class="step-metric-field"><label for="stepSangerDp">Orthogonal DP Threshold &lt;</label><input type="number" id="stepSangerDp" value="${EXTRA_STEP_METRICS.sanger_dp_threshold}" min="5" /><small>Validation trigger depth</small></div>
      </div>`;
  } else if (stepNum === 8) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label class="step-metric-check"><input type="checkbox" id="stepEnableRna" ${eChk("enable_rna_validation")} /> Enable DROP RNA-seq Validation (PS3)</label><small>OUTRIDER / FRASER outliers</small></div>
        <div class="step-metric-field"><label for="stepRnaZ">OUTRIDER |Z| Threshold &gt;</label><input type="number" id="stepRnaZ" value="${EXTRA_STEP_METRICS.rna_z_min}" step="0.5" /><small>Expression outlier cutoff</small></div>
        <div class="step-metric-field"><label for="stepRnaDpsi">FRASER |ΔΨ| Splicing Threshold ≥</label><input type="number" id="stepRnaDpsi" value="${EXTRA_STEP_METRICS.rna_dpsi_min}" step="0.05" /><small>Aberrant splicing cutoff</small></div>
      </div>`;
  } else {
    const activeList = [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => STEP_ENABLED[s]).map((s) => `S${s}`).join(" → ");
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field"><label>Connected Steps Queue</label><div><strong>${activeList || "S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8"}</strong></div><small>Toggle any stage checkbox above to include/exclude.</small></div>
        <div class="step-metric-field"><label>Active Assay &amp; Mode</label><div><strong>${escHtml(assayLabel)}</strong> • ${val("forceMode").toUpperCase()}</div><small>ClinGen SVI (PM2+1, PP5/BP6 removed) enforced.</small></div>
      </div>`;
  }

  let liveResultHtml = "";
  if (CURRENT_RUN && stepNum !== "ALL") {
    const st = getFunnelStageMetric(stepNum);
    if (st) {
      liveResultHtml = `
        <div class="step-result-strip">
          <span><strong>Stage ${st.stage_number} (${st.stage_enabled ? "Active" : "Bypassed"}):</strong> ${st.input_count.toLocaleString()} → <strong>${st.retained_count.toLocaleString()}</strong> (${st.retention_pct.toFixed(1)}% retained)</span>
          <span><strong>Rule:</strong> ${escHtml(st.cutoff_summary)}</span>
        </div>`;
    }
  } else if (CURRENT_RUN && stepNum === "ALL") {
    liveResultHtml = `
      <div class="step-result-strip">
        <span><strong>Full Pipeline:</strong> Stages [${(CURRENT_RUN.active_stages || [1, 2, 3, 4, 5, 6, 7, 8]).join(", ")}] • ${CURRENT_RUN.in_scope_variants_count.toLocaleString()} → <strong>${CURRENT_RUN.prioritized_count}</strong> candidates</span>
        <span><strong>Assay:</strong> ${escHtml(CURRENT_RUN.assay_display_name)}</span>
      </div>`;
  }

  card.innerHTML = `
    <div class="step-card-header">
      <div>
        <h3>${escHtml(meta.title)} <span class="badge badge-germline">${escHtml(assayLabel)}</span></h3>
        <p>${escHtml(meta.operation)}</p>
      </div>
    </div>
    ${metricsHtml}
    ${liveResultHtml}
  `;

  bindStepSyncInput("stepMinDp", "dom", "minDp");
  bindStepSyncInput("stepMinGq", "dom", "minGq");
  bindStepSyncInput("stepMinVaf", "dom", "somaticMinVaf");
  bindStepSyncInput("stepMinTlod", "extra", "min_tlod");
  bindStepSyncInput("stepMaskGiab", "extra", "mask_giab_low_complexity", true);
  bindStepSyncInput("stepFilterPon", "extra", "filter_pon", true);
  bindStepSyncInput("stepDomAf", "dom", "domAf");
  bindStepSyncInput("stepRecAf", "dom", "recAf");
  bindStepSyncInput("stepFounderRescue", "extra", "enable_founder_rescue", true);
  bindStepSyncInput("stepHotspotWhitelist", "extra", "enable_hotspot_whitelist", true);
  bindStepSyncInput("stepRequireMane", "extra", "require_mane_when_present", true);
  bindStepSyncInput("stepConservedFilter", "extra", "enable_conservation_filter", true);
  bindStepSyncInput("stepPhylopMin", "extra", "noncoding_phylop_min");
  bindStepSyncInput("stepInsilicoFilter", "extra", "enable_insilico_filter", true);
  bindStepSyncInput("stepRevelMin", "dom", "revelMin");
  bindStepSyncInput("stepAmMin", "extra", "alphamissense_min");
  bindStepSyncInput("stepSpliceAiMin", "dom", "spliceaiMin");
  bindStepSyncInput("stepLoeufMax", "dom", "loeufMax");
  bindStepSyncInput("stepForceMode", "dom", "forceMode");
  bindStepSyncInput("stepParentAbMax", "dom", "parentAbMax");
  bindStepSyncInput("stepTumorPurity", "dom", "tumorPurity");
  bindStepSyncInput("stepExomiserMin", "dom", "exomiserMin");
  bindStepSyncInput("stepParentageConf", "dom", "parentageConfirmed", true);
  bindStepSyncInput("stepDiscardBenign", "extra", "discard_benign_acmg", true);
  bindStepSyncInput("stepEnableSv", "extra", "enable_sv_integration", true);
  bindStepSyncInput("stepSvClassMin", "extra", "sv_min_annotsv_class");
  bindStepSyncInput("stepEnableSangerQc", "extra", "enable_sanger_qc", true);
  bindStepSyncInput("stepSangerDp", "extra", "sanger_dp_threshold");
  bindStepSyncInput("stepEnableRna", "extra", "enable_rna_validation", true);
  bindStepSyncInput("stepRnaZ", "extra", "rna_z_min");
  bindStepSyncInput("stepRnaDpsi", "extra", "rna_dpsi_min");
}

function selectPipelineStep(stepKey) {
  SELECTED_STEP = stepKey === "ALL" ? "ALL" : Number(stepKey);
  document.querySelectorAll(".step-pill").forEach((pill) => {
    const k = pill.dataset.step === "ALL" ? "ALL" : Number(pill.dataset.step);
    pill.classList.toggle("selected", k === SELECTED_STEP);
  });
  renderActiveStepCard();
}

function updateStepBarFromRun(run) {
  [1, 2, 3, 4, 5, 6, 7, 8].forEach((n) => {
    const statEl = document.getElementById(`stepStat${n}`);
    const pill = document.querySelector(`.step-pill[data-step="${n}"]`);
    const st = run ? getFunnelStageMetric(n) : null;
    if (st && statEl) {
      statEl.textContent = st.stage_enabled
        ? `${st.input_count.toLocaleString()} → ${st.retained_count.toLocaleString()}`
        : "Bypassed";
      if (pill) pill.classList.toggle("disabled-step", !st.stage_enabled);
    } else if (statEl) {
      statEl.textContent = STEP_META[n].defaultStat;
      if (pill) pill.classList.toggle("disabled-step", !STEP_ENABLED[n]);
    }
  });
  const allStat = document.getElementById("stepStatAll");
  if (allStat && run) {
    allStat.textContent = `${run.in_scope_variants_count.toLocaleString()} → ${run.prioritized_count} hits`;
  }
}

function loadInstantDemo(demoKey, shouldScroll = false) {
  const dataset = INSTANT_DEMOS[demoKey];
  if (!dataset) return;
  CURRENT_RUN = JSON.parse(JSON.stringify(dataset));
  EXPANDED_VARIANT_IDS.clear();

  document.querySelectorAll(".demo-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.demo === demoKey);
  });

  selectDomainCard(dataset.domain_id, false);
  if (dataset.assay_profile && ASSAY_DEFAULTS[dataset.assay_profile]) {
    selectAssayProfile(dataset.assay_profile, true);
  } else {
    const pill = document.getElementById("activeAssayPill");
    if (pill) pill.textContent = `Active Profile: ${dataset.assay_display_name}`;
  }

  document.getElementById("variantSearch").value = "";
  document.getElementById("originFilter").value = "ALL";
  document.getElementById("acmgFilter").value = "ALL";

  renderAll(CURRENT_RUN);
  if (shouldScroll) {
    document.getElementById("phase3Section").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

async function runPipelineRequest({ presetCohort = null, assayOverride = null, overrideStages = null } = {}) {
  if (assayOverride) {
    selectAssayProfile(assayOverride, true);
    selectDomainCard(assayOverride.startsWith("somatic") ? "somatic" : "germline", false);
  }

  if (!presetCohort) {
    const vcf = document.getElementById("vcfFile").files[0];
    if (!vcf) {
      showToast("Select an annotated VCF file first, or click any 1-Click Clinical Demo above.");
      return;
    }
  }

  const fd = new FormData();
  fd.append("assay_profile", SELECTED_ASSAY || "germline_wes");
  fd.append("config_json", JSON.stringify(collectConfig(overrideStages)));

  if (presetCohort) {
    fd.append("preset_cohort", presetCohort);
    LAST_UPLOADED_FILE_SIG = null;
  } else {
    const vcf = document.getElementById("vcfFile").files[0];
    LAST_UPLOADED_FILE_SIG = `${vcf.name}:${vcf.size}:${vcf.lastModified}`;
    fd.append("vcf_file", vcf);
    const ped = document.getElementById("pedFile").files[0];
    const hpoFile = document.getElementById("hpoFile").files[0];
    const svFile = document.getElementById("svFile").files[0];
    const rnaFile = document.getElementById("rnaFile").files[0];
    if (ped) fd.append("ped_file", ped);
    if (hpoFile) fd.append("hpo_file", hpoFile);
    if (svFile) fd.append("sv_file", svFile);
    if (rnaFile) fd.append("rna_file", rnaFile);
  }

  const hpoText = document.getElementById("hpoText").value.trim();
  if (hpoText) fd.append("hpo_text", hpoText);

  setLoading(true);
  try {
    const res = await fetch(apiUrl("/api/pipeline/run"), { method: "POST", body: fd });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || "Pipeline execution failed");
    }
    const payload = await res.json();
    payload.source = "backend";
    payload.domain_id = payload.analysis_context === "somatic" ? "somatic" : "germline";
    payload.case_title = `${payload.assay_display_name} (${payload.mode.toUpperCase()} • ${payload.input_schema})`;
    CURRENT_RUN = payload;
    EXPANDED_VARIANT_IDS.clear();
    document.querySelectorAll(".demo-btn").forEach((b) => b.classList.remove("active"));
    renderAll(CURRENT_RUN);
    showToast(`Live FastAPI run completed: ${payload.prioritized_count} prioritized candidates.`);
    document.getElementById("phase3Section").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showToast(`Cloud engine unavailable (${err.message}). Instant Clinical Demos remain active.`);
  } finally {
    setLoading(false);
  }
}

async function reoptimizeCurrentRun(overrideStages = null) {
  if (!CURRENT_RUN) return;
  if (CURRENT_RUN.source !== "backend") {
    if (CURRENT_RUN.backend_cohort && API_ONLINE) {
      await runPipelineRequest({
        presetCohort: CURRENT_RUN.backend_cohort,
        assayOverride: CURRENT_RUN.assay_profile,
        overrideStages,
      });
      return;
    }
    showToast("Live S1–S8 re-optimization runs on uploaded VCFs or Live FastAPI Cohorts once API Engine Ready.");
    return;
  }

  setLoading(true);
  try {
    const res = await fetch(apiUrl(`/api/pipeline/reoptimize/${CURRENT_RUN.run_id}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(collectConfig(overrideStages)),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || "Re-optimization failed");
    }
    const payload = await res.json();
    payload.source = "backend";
    payload.domain_id = payload.analysis_context === "somatic" ? "somatic" : "germline";
    payload.case_title = `${payload.assay_display_name} (${payload.mode.toUpperCase()} • ${payload.input_schema})`;
    CURRENT_RUN = payload;
    EXPANDED_VARIANT_IDS.clear();
    renderAll(CURRENT_RUN);
    showToast(`Re-optimized across active stages [${(payload.active_stages || []).join(", ")}].`);
  } catch (err) {
    showToast(`Re-optimize error: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

async function executeStepAction(overrideStages = null) {
  const vcf = document.getElementById("vcfFile").files[0];
  const fileSig = vcf ? `${vcf.name}:${vcf.size}:${vcf.lastModified}` : null;
  if (vcf && fileSig !== LAST_UPLOADED_FILE_SIG) {
    await runPipelineRequest({ overrideStages });
    return;
  }
  await reoptimizeCurrentRun(overrideStages);
}

function activateTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === tabId));
}

function openBenchmarksView() {
  document.getElementById("emptyState").classList.add("hidden");
  document.getElementById("resultsContainer").classList.remove("hidden");
  document.getElementById("btnCloseBenchmarks").classList.remove("hidden");
  activateTab("tabGuidelines");
  document.getElementById("tabGuidelines").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeBenchmarksView() {
  document.getElementById("btnCloseBenchmarks").classList.add("hidden");
  activateTab("tabVariants");
}

function setLoading(isLoading) {
  document.body.style.cursor = isLoading ? "wait" : "default";
}

function originBadge(origin) {
  if (origin === "Somatic") return `<span class="badge badge-somatic">Somatic</span>`;
  if (origin === "SV/CNV") return `<span class="badge badge-sv">SV/CNV</span>`;
  if (origin === "Pathogen AMR" || origin === "Virulence / Lineage") return `<span class="badge badge-pathogen">${escHtml(origin)}</span>`;
  if (origin === "Gene Burden" || origin === "Polygenic Score" || origin === "Stratification QC") return `<span class="badge badge-cohort">${escHtml(origin)}</span>`;
  return `<span class="badge badge-germline">${escHtml(origin)}</span>`;
}

function acmgBadge(cls, pts, tierId = null) {
  const map = {
    Pathogenic: "badge-p",
    "Likely Pathogenic": "badge-lp",
    VUS: "badge-vus",
    "Likely Benign": "badge-lb",
    Benign: "badge-lb",
  };
  const label = tierId || cls;
  const ptsStr = Number.isFinite(pts) ? ` (${pts >= 0 ? "+" : ""}${pts})` : "";
  return `<span class="badge ${map[cls] || "badge-vus"}">${escHtml(label)}${ptsStr}</span>`;
}

function tierBadge(v) {
  const label = v.unified_tier_id || v.acmg_tier_id || "Class 3";
  if (v.chip_flag) return `<span class="badge badge-chip">${escHtml(label)}</span>`;
  if (v.somatic_tier_id) {
    const cls =
      v.somatic_tier_id.startsWith("Tier I") && !v.somatic_tier_id.startsWith("Tier II") && v.somatic_tier_id !== "Tier III" && v.somatic_tier_id !== "Tier IV"
        ? "badge-tier1"
        : v.somatic_tier_id.startsWith("Tier II") && v.somatic_tier_id !== "Tier III"
        ? "badge-tier2"
        : v.somatic_tier_id === "Tier IV"
        ? "badge-lb"
        : "badge-vus";
    return `<span class="badge ${cls}">${escHtml(label)}</span>`;
  }
  if (v.variant_origin === "Pathogen AMR" && v.tumor_vaf !== null && v.tumor_vaf < 0.5) {
    return `<span class="badge badge-minor">${escHtml(label)}</span>`;
  }
  if (v.variant_origin === "Pathogen AMR") {
    return `<span class="badge badge-p">${escHtml(label)}</span>`;
  }
  if (v.variant_origin === "Gene Burden" || v.variant_origin === "Polygenic Score") {
    return `<span class="badge badge-cohort">${escHtml(label)}</span>`;
  }
  return `<span class="badge badge-vus">${escHtml(label)}</span>`;
}

function renderAll(run) {
  document.getElementById("emptyState").classList.add("hidden");
  document.getElementById("resultsContainer").classList.remove("hidden");

  const isBackend = run.source === "backend";
  document.getElementById("btnReoptimize").disabled = !isBackend && !run.backend_cohort;
  document.getElementById("runSourceBadge").textContent = isBackend
    ? `Live FastAPI Run • ${run.run_id}`
    : `Instant Clinical Demo • ${run.case_title || run.assay_display_name}`;
  document.getElementById("phase3Subtitle").textContent =
    `${run.case_title || run.assay_display_name} — ${run.total_raw_variants.toLocaleString()} raw variants refined to ${run.prioritized_count} prioritized finding(s).`;

  renderKpis(run);
  renderAssayBanner(run);
  renderClinicalActionBox(run);
  renderFunnel(run);
  renderVariants(run);
  renderGeneSummary(run);
  renderVizCatalog(run);
  renderAudit(run);
  updateStepBarFromRun(run);
  renderActiveStepCard();
  renderMasterPreview(run);
  selectViz(ACTIVE_CHART_ID);
}

function renderKpis(run) {
  const s = run.summary_stats || {};
  const raw = run.total_raw_variants || 0;
  const kept = run.prioritized_count || 0;
  const noiseFilteredPct = raw > 0 ? (((raw - kept) / raw) * 100).toFixed(raw >= 1000 ? 2 : 1) : "0.0";

  let topTitle = s.top_actionable_title;
  let topSub = s.top_actionable_sub;
  if (!topTitle && run.candidates && run.candidates.length) {
    const top = run.candidates[0];
    topTitle = `${top.gene} ${top.hgvsp || top.hgvsc || ""}`.trim();
    topSub = `${top.unified_tier_id || top.acmg_tier_id} • ${top.primary_inheritance}`;
  }
  if (!topTitle) {
    topTitle = "No Actionable Hit";
    topSub = "Relax filters in Phase 1 drawer";
  }

  const svNote = run.sv_prioritized_count ? ` + ${run.sv_prioritized_count} SV/CNV` : "";
  const kpis = [
    {
      label: "Raw Input Variants",
      val: raw.toLocaleString(),
      sub: `${run.input_schema} • ${run.assay_display_name}`,
      sm: false,
    },
    {
      label: "Noise Filtered %",
      val: `${noiseFilteredPct}%`,
      sub: run.out_of_scope_label ? run.out_of_scope_label : `${(raw - kept).toLocaleString()} background variants removed`,
      sm: false,
    },
    {
      label: "Prioritized Candidates",
      val: `${kept}${svNote}`,
      sub:
        run.domain_id === "pathogen"
          ? `${(run.candidates || []).filter((v) => v.tumor_vaf !== null && v.tumor_vaf < 0.5).length} minor subpopulation (VAF < 50%)`
          : run.domain_id === "cohort"
          ? `Cohort n = ${(s.cohort_summary || {}).sample_size || "1,250"} • λ_GC = ${(s.cohort_summary || {}).lambda_gc || "1.03"}`
          : `${s.pathogenic_count || 0} Class 5/P • ${s.likely_pathogenic_count || 0} Class 4/LP • ${s.vus_count || 0} VUS`,
      sm: false,
    },
    {
      label: "Top Actionable Finding",
      val: topTitle,
      sub: topSub || "",
      sm: true,
    },
  ];

  document.getElementById("kpiStrip").innerHTML = kpis
    .map(
      (k) => `<div class="kpi-card">
        <div class="kpi-label">${escHtml(k.label)}</div>
        <div class="kpi-val ${k.sm ? "kpi-val-sm" : ""}">${escHtml(k.val)}</div>
        <div class="kpi-sub">${escHtml(k.sub)}</div>
      </div>`
    )
    .join("");
}

function renderAssayBanner(run) {
  const banner = document.getElementById("assayBanner");
  const s = run.summary_stats || {};
  banner.className = "assay-banner";

  if (run.domain_id === "somatic" || run.analysis_context === "somatic") {
    banner.classList.add("domain-somatic");
    const sig = s.somatic_signatures || {};
    const chipStr = sig.chip_flagged_genes && sig.chip_flagged_genes.length ? sig.chip_flagged_genes.join(", ") : "None flagged";
    const tmbStr = sig.tmb_mut_per_mb ? `TMB: ${sig.tmb_mut_per_mb} mut/Mb` : `Driver Burden: ${sig.somatic_driver_burden ?? 0}`;
    banner.innerHTML =
      `<strong>${escHtml(run.assay_display_name)} Signatures:</strong> ${escHtml(tmbStr)} • ${escHtml(sig.msi_status || "MSS")} • ${escHtml(sig.hrd_status || "HRD-Low")} • <strong>CHIP Warning:</strong> ${escHtml(chipStr)}`;
  } else if (run.domain_id === "pathogen") {
    banner.classList.add("domain-pathogen");
    const ps = s.pathogen_summary || {};
    banner.innerHTML =
      `<strong>Microbial WGS Summary:</strong> ${escHtml(ps.species || "Pathogen Isolate")} • ${escHtml(ps.lineage || "Lineage typed")} • <strong>Resistance Profile:</strong> ${escHtml(ps.resistance_profile || "Review AMR calls")}`;
  } else if (run.domain_id === "cohort") {
    banner.classList.add("domain-cohort");
    const cs = s.cohort_summary || {};
    banner.innerHTML =
      `<strong>Population Cohort QC:</strong> n = ${cs.sample_size || 1250} (${cs.cases || 610} Cases / ${cs.controls || 640} Controls) • Genomic Inflation λ_GC = ${cs.lambda_gc || 1.03} (PC1–PC4 adjusted) • <strong>LDL-C PRS:</strong> ${cs.prs_percentile || 96}th Percentile`;
  } else {
    banner.innerHTML = `<strong>${escHtml(run.assay_display_name)} Calibration:</strong> ${escHtml(run.assay_benchmark_summary || "")}`;
  }
}

function renderClinicalActionBox(run) {
  const box = document.getElementById("clinicalActionBox");
  const cands = run.candidates || [];
  const actions = [];

  // Rule 1: Germline SNV/Indel -> Sanger Sequencing confirmation & parental segregation counseling
  const germlineHits = cands.filter(
    (v) => v.variant_origin === "Germline" && (v.acmg_class === "Pathogenic" || v.acmg_class === "Likely Pathogenic")
  );
  if (germlineHits.length) {
    actions.push({
      cls: "act-sanger",
      title: "Germline SNV / Indel Confirmation",
      assay: "Sanger Sequencing & Parental Segregation Counseling",
      desc: "Orthogonally confirm primary diagnostic variants and verify true de novo or trans-phased carrier status in parents before clinical sign-out.",
      hits: germlineHits.slice(0, 4).map((v) => `${v.gene} ${v.hgvsp || v.hgvsc || ""}`.trim()).join(" • "),
    });
  }

  // Rule 2: Low-VAF Somatic (<10%) -> ddPCR orthogonal validation & Molecular Tumor Board review
  const lowVafSomatic = cands.filter((v) => {
    const vaf = v.tumor_vaf ?? v.proband_ab;
    return v.variant_origin === "Somatic" && vaf !== null && vaf !== undefined && vaf < 0.10;
  });
  if (lowVafSomatic.length) {
    actions.push({
      cls: "act-ddpcr",
      title: "Low-VAF Somatic Variant (<10%)",
      assay: "ddPCR Orthogonal Validation & Molecular Tumor Board Review",
      desc: "Subclonal drivers or potential CHIP artifacts below 10% VAF require high-sensitivity droplet digital PCR and matched WBC/hematologic review prior to therapy change.",
      hits: lowVafSomatic
        .map((v) => `${v.gene} ${v.hgvsp || ""} (VAF ${((v.tumor_vaf ?? v.proband_ab) * 100).toFixed(1)}%${v.chip_flag ? ", CHIP" : ""})`)
        .join(" • "),
    });
  }

  // Rule 3: Splice-site VUS (SpliceAI >= 0.20) -> Targeted RNA-seq / RT-PCR functional assay
  const spliceHits = cands.filter((v) => v.spliceai_max !== null && v.spliceai_max !== undefined && v.spliceai_max >= 0.20);
  if (spliceHits.length) {
    actions.push({
      cls: "act-rna",
      title: "Splice-Site Alteration (SpliceAI ≥ 0.20)",
      assay: "Targeted RNA-seq / RT-PCR Functional Assay",
      desc: "Verify aberrant splicing (cryptic exon gain or exon skipping) to apply Walker 2023 PVS1_Strength(RNA) or confirm MET exon 14 skipping.",
      hits: spliceHits.map((v) => `${v.gene} ${v.hgvsc || ""} (Δ=${v.spliceai_max.toFixed(2)})`).join(" • "),
    });
  }

  // Rule 4: Pathogen AMR -> Phenotypic Drug Susceptibility Testing (DST) & infection control isolation
  const amrHits = cands.filter((v) => v.variant_origin === "Pathogen AMR");
  if (amrHits.length) {
    const minorHits = amrHits.filter((v) => v.tumor_vaf !== null && v.tumor_vaf < 0.5);
    actions.push({
      cls: "act-dst",
      title: minorHits.length ? "Pathogen AMR + Intra-Host Minor Subpopulation" : "Pathogen AMR Profiling",
      assay: "Phenotypic Drug Susceptibility Testing (DST) & Infection Control Isolation",
      desc: "Initiate airborne/contact isolation immediately for MDR-TB profiles, confirm fixed and emerging heteroresistant loci (VAF < 50%) via MGIT 960 phenotypic DST, and escalate to infectious disease.",
      hits: amrHits.slice(0, 4).map((v) => `${v.gene} ${v.hgvsp || v.hgvsc || ""} (${Math.round((v.tumor_vaf ?? v.proband_ab ?? 0) * 100)}%)`).join(" • "),
    });
  }

  // Rule 5: Cohort & Population Discovery -> Replication + Cascade Lipid Screening
  if (run.domain_id === "cohort") {
    actions.push({
      cls: "act-cohort",
      title: "Cohort Burden & High PRS Translation",
      assay: "External Replication, Cascade Screening & Preventive Counseling",
      desc: "Validate genome/exome-wide rare-variant burden hits in an independent ancestry-matched cohort; route monogenic LDLR carriers and ≥95th percentile PRS individuals for lipidology cascade screening.",
      hits: cands
        .filter((v) => v.variant_origin === "Gene Burden" || v.variant_origin === "Polygenic Score")
        .slice(0, 3)
        .map((v) => `${v.gene} (${v.p_value ? `p=${v.p_value}` : `${v.prs_percentile}th %ile`})`)
        .join(" • "),
    });
  }

  // Ensure somatic runs without <10% VAF still show MTB confirmation card
  if ((run.domain_id === "somatic" || run.analysis_context === "somatic") && !lowVafSomatic.length) {
    actions.push({
      cls: "act-ddpcr",
      title: "Oncology Actionability & Tumor Board",
      assay: "Molecular Tumor Board Review & Orthogonal Confirmation",
      desc: "Review Tier I–II actionable biomarkers, CCF clonality, and TMB/MSI/HRD status in MTB before initiating targeted therapy or clinical trial enrollment.",
      hits: cands.slice(0, 3).map((v) => `${v.gene} ${v.hgvsp || ""}`.trim()).join(" • "),
    });
  }

  if (!actions.length) {
    actions.push({
      cls: "act-sanger",
      title: "Routine Clinical Review",
      assay: "Standard Orthogonal Confirmation",
      desc: "No specialized escalation flags triggered; confirm reportable findings per CAP/CLIA laboratory validation SOP.",
      hits: `${cands.length} candidate(s) evaluated`,
    });
  }

  box.innerHTML = `
    <div class="clinical-action-header">
      <h3>Phase 3 Wet-Lab &amp; Clinical Action Recommendations</h3>
      <span>${actions.length} Triggered Rule${actions.length === 1 ? "" : "s"}</span>
    </div>
    <div class="action-cards-grid">
      ${actions
        .map(
          (a) => `<div class="action-card ${a.cls}">
            <div class="action-card-title">${escHtml(a.title)}</div>
            <div class="action-card-assay">${escHtml(a.assay)}</div>
            <p>${escHtml(a.desc)}</p>
            <div class="action-card-hits">${escHtml(a.hits)}</div>
          </div>`
        )
        .join("")}
    </div>
  `;
}

function renderFunnel(run) {
  const tbody = document.querySelector("#funnelTable tbody");
  tbody.innerHTML = (run.stage_funnel || [])
    .map(
      (st) => `<tr class="clickable-row" onclick="openThresholdStage(${st.stage_number})">
        <td><strong>Stage ${st.stage_number}</strong> <span class="badge ${st.stage_enabled ? "badge-pass" : "badge-skipped"}">${st.stage_enabled ? "Active" : "Bypassed"}</span></td>
        <td>${escHtml(st.stage_name)}</td>
        <td class="mono">${st.input_count.toLocaleString()}</td>
        <td class="mono"><strong>${st.retained_count.toLocaleString()}</strong></td>
        <td class="mono">${st.filtered_count.toLocaleString()}</td>
        <td class="mono">${st.retention_pct.toFixed(1)}%</td>
        <td>${escHtml(st.cutoff_summary)}</td>
        <td><small>${escHtml(st.primary_tools)}</small></td>
      </tr>`
    )
    .join("");
}

function openThresholdStage(stageNum) {
  const drawer = document.getElementById("thresholdDrawer");
  if (drawer) drawer.open = true;
  selectPipelineStep(stageNum);
  drawer?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function buildEvidenceExpansionHtml(v) {
  const qcLine =
    v.variant_origin === "Gene Burden" || v.variant_origin === "Polygenic Score" || v.variant_origin === "Stratification QC"
      ? `Stat: ${v.p_value ? `p = ${v.p_value}` : "—"} | OR = ${v.odds_ratio ?? "—"} | Carriers: ${v.carriers ?? "—"} | PRS: ${v.prs_percentile ? `${v.prs_percentile}th %ile` : "—"}`
      : `GT=${v.proband_gt} | DP=${v.proband_dp ?? "—"}x | VAF/AB=${v.tumor_vaf ?? v.proband_ab ?? "—"} | Norm VAF=${v.normal_vaf ?? "—"} | TLOD=${v.tlod ?? "—"} | GERMQ=${v.germq ?? "—"}`;

  const actionNote =
    v.sanger_reasons && v.sanger_reasons.length
      ? v.sanger_reasons.join("; ")
      : v.domain_action_tag === "rna"
      ? "Targeted RNA-seq / RT-PCR functional assay recommended (SpliceAI ≥ 0.20)"
      : v.domain_action_tag === "ddpcr"
      ? "ddPCR orthogonal validation & Molecular Tumor Board review (Low-VAF <10%)"
      : v.domain_action_tag === "dst"
      ? "Phenotypic Drug Susceptibility Testing (DST) & infection control isolation"
      : v.domain_action_tag === "sanger"
      ? "Sanger Sequencing confirmation & parental segregation counseling"
      : "Standard CAP/CLIA NGS review";

  return `
    <div class="detail-grid">
      <div class="detail-box">
        <h4>Phase 1: Technical QC &amp; Frequency</h4>
        <div>${escHtml(qcLine)}</div>
        <div>MQ=${v.mq ?? "—"} | FS=${v.fs ?? "—"} | SOR=${v.sor ?? "—"}</div>
        <div>gnomAD AF_popmax=${v.af_popmax ?? 0} | Founder Rescue=${v.founder_whitelist_rescue} | CHIP=${v.chip_flag}</div>
      </div>
      <div class="detail-box">
        <h4>Consequence, In Silico &amp; Conservation</h4>
        <div>${escHtml(v.consequence)} (${escHtml(v.impact)}) • MANE/Ref: ${escHtml(v.mane_select || v.transcript || "—")}</div>
        <div>REVEL=${v.revel ?? "—"} | AlphaMiss=${v.alphamissense ?? "—"} | CADD=${v.cadd ?? "—"}</div>
        <div>SpliceAI=${v.spliceai_max ?? "—"} | PhyloP100=${v.phylop100 ?? "—"} | GERP++=${v.gerp_rs ?? "—"} | LOEUF=${v.loeuf ?? "—"}</div>
      </div>
      <div class="detail-box">
        <h4>Phase 2: Evidence &amp; Classification</h4>
        <div><strong>${escHtml(v.acmg_tier_id || v.acmg_class)}</strong> (${v.acmg_points >= 0 ? "+" : ""}${v.acmg_points} pts • Post: ${escHtml(v.acmg_posterior_prob || "—")})</div>
        <div>Criteria: ${escHtml((v.acmg_criteria || []).join(", ") || "—")}</div>
        <div>${v.somatic_tier_id ? `AMP: ${escHtml(v.somatic_tier_id)} (${escHtml(v.somatic_oncogenicity || "")})` : `Track: ${escHtml(v.primary_inheritance)}`} ${v.ccf_estimate !== null ? `| CCF≈${v.ccf_estimate} (${escHtml(v.clonality_label || "")})` : ""}</div>
        ${v.clinvar_sig ? `<div>ClinVar (Info only): ${escHtml(v.clinvar_sig)}</div>` : ""}
      </div>
      <div class="detail-box">
        <h4>Phase 3: Orthogonal &amp; Clinical Action</h4>
        <div><strong>Biomarker / Drug / Trait:</strong> ${escHtml(v.biomarker_note || v.drug_class || "—")} ${v.card_aro ? `(${escHtml(v.card_aro)})` : ""}</div>
        <div><strong>Lab Routing:</strong> ${escHtml(actionNote)}</div>
        <div>RNA OUTRIDER Z=${v.rna_z_score ?? "—"} | FRASER ΔΨ=${v.rna_dpsi ?? "—"} | PS3=${escHtml(v.ps3_strength || "—")}</div>
      </div>
    </div>
  `;
}

function toggleVariantExpand(variantId) {
  if (EXPANDED_VARIANT_IDS.has(variantId)) {
    EXPANDED_VARIANT_IDS.delete(variantId);
  } else {
    EXPANDED_VARIANT_IDS.add(variantId);
  }
  if (CURRENT_RUN) renderVariants(CURRENT_RUN);
}

function renderVariants(run) {
  const search = (document.getElementById("variantSearch").value || "").trim().toLowerCase();
  const originFlt = document.getElementById("originFilter").value;
  const acmgFlt = document.getElementById("acmgFilter").value;
  const tbody = document.querySelector("#variantsTable tbody");

  const filtered = (run.candidates || []).filter((v) => {
    if (originFlt === "SV/CNV") return false;
    if (originFlt !== "ALL" && v.variant_origin !== originFlt) return false;
    if (acmgFlt !== "ALL") {
      if (acmgFlt.startsWith("Tier ")) {
        if (v.somatic_tier_id !== acmgFlt) return false;
      } else if (v.acmg_class !== acmgFlt) {
        return false;
      }
    }
    if (search) {
      const hay = `${v.gene} ${v.variant_id} ${v.hgvsc || ""} ${v.hgvsp || ""} ${v.consequence} ${v.primary_inheritance} ${v.phasing_note || ""} ${v.acmg_class} ${v.unified_tier_id} ${v.biomarker_note || ""} ${v.drug_class || ""} ${v.card_aro || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const rowsHtml = [];
  filtered.forEach((v, idx) => {
    const isExpanded = EXPANDED_VARIANT_IDS.has(v.variant_id);
    const targetBadge = v.gene_of_interest_match ? ` <span class="badge badge-target">★</span>` : "";
    const chipBadge = v.chip_flag ? ` <span class="badge badge-chip">CHIP</span>` : "";
    const ps3Badge = v.ps3_upgraded ? ` <span class="badge badge-ps3">${escHtml(v.ps3_strength || "PS3+")}</span>` : "";
    const minorBadge = v.variant_origin === "Pathogen AMR" && v.tumor_vaf !== null && v.tumor_vaf < 0.5
      ? ` <span class="badge badge-minor">Minor</span>`
      : "";

    const qcAction = (() => {
      if (v.domain_action_tag === "ddpcr") return `<span class="badge badge-p">ddPCR</span>`;
      if (v.domain_action_tag === "rna") return `<span class="badge badge-tier2">RNA-seq / RT-PCR</span>`;
      if (v.domain_action_tag === "dst") return `<span class="badge badge-pathogen">DST + Isolation</span>`;
      if (v.domain_action_tag === "cohort") return `<span class="badge badge-cohort">Cascade / Rep.</span>`;
      if (v.sanger_required) return `<span class="badge badge-sanger">Sanger QC</span>`;
      return `<span class="badge badge-pass">NGS OK</span>`;
    })();

    const afOrEffect =
      v.variant_origin === "Gene Burden"
        ? `p=${v.p_value || "—"}<br/><small>OR=${v.odds_ratio ?? "—"}</small>`
        : v.variant_origin === "Polygenic Score"
        ? `${v.prs_percentile ?? "—"}th %ile<br/><small>OR=${v.odds_ratio ?? "—"}</small>`
        : v.af_popmax !== null && v.af_popmax !== undefined
        ? v.af_popmax === 0 ? "0" : v.af_popmax.toExponential(1)
        : "0";

    const vafDisplay = v.tumor_vaf !== null && v.tumor_vaf !== undefined ? `${(v.tumor_vaf * 100).toFixed(1)}%` : v.proband_ab !== null && v.proband_ab !== undefined ? `${(v.proband_ab * 100).toFixed(0)}%` : "—";
    const gtTxt =
      v.variant_origin === "Gene Burden" || v.variant_origin === "Polygenic Score" || v.variant_origin === "Stratification QC"
        ? `<strong>${escHtml(v.proband_gt)}</strong>`
        : `${escHtml(v.proband_gt)} • DP ${v.proband_dp ?? "?"}x<br/><small>VAF ${vafDisplay}</small>` +
          (v.mother_gt ? `<br/><small>M:${escHtml(v.mother_gt)} F:${escHtml(v.father_gt)}</small>` : "");

    const insilico = [
      v.is_lof ? `LoF(${v.loftee || "HC"})` : null,
      v.revel !== null ? `REVEL:${v.revel.toFixed(2)}` : null,
      v.alphamissense !== null ? `AM:${v.alphamissense.toFixed(2)}` : null,
      v.spliceai_max !== null && v.spliceai_max > 0 ? `Splice:${v.spliceai_max.toFixed(2)}` : null,
      v.loeuf !== null ? `LOEUF:${v.loeuf.toFixed(2)}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    rowsHtml.push(`
      <tr class="clickable-row ${isExpanded ? "expanded-parent" : ""}" data-vid="${escHtml(v.variant_id)}" onclick="toggleVariantExpand(${JSON.stringify(v.variant_id).replace(/"/g, "&quot;")})">
        <td><span class="expand-chevron">▶</span>${idx + 1}</td>
        <td><strong>${escHtml(v.gene)}</strong>${targetBadge}${chipBadge}${minorBadge}</td>
        <td>${originBadge(v.variant_origin)}</td>
        <td class="mono">${escHtml(v.hgvsc || v.variant_id)}${v.hgvsp ? `<br/><small>${escHtml(v.hgvsp)}</small>` : ""}</td>
        <td>${escHtml(v.consequence)}<br/><small>${escHtml(v.mane_select || v.transcript || "")}</small></td>
        <td><strong>${escHtml(v.primary_inheritance)}</strong>${v.phasing_note ? `<br/><small>${escHtml(v.phasing_note)}</small>` : ""}</td>
        <td class="mono">${gtTxt}</td>
        <td class="mono">${afOrEffect}</td>
        <td><small>${escHtml(insilico || "—")}</small></td>
        <td>${acmgBadge(v.acmg_class, v.acmg_points, v.acmg_tier_id)}<br/><small>${escHtml((v.acmg_criteria || []).slice(0, 4).join(", "))}</small></td>
        <td>${tierBadge(v)}${v.biomarker_note ? `<br/><small>${escHtml(v.biomarker_note)}</small>` : ""}</td>
        <td><div class="qc-stack">${qcAction}${ps3Badge}</div></td>
      </tr>
    `);

    if (isExpanded) {
      rowsHtml.push(`<tr class="evidence-expand-row"><td colspan="12">${buildEvidenceExpansionHtml(v)}</td></tr>`);
    }
  });

  const passingSvs = (run.sv_candidates || []).filter((sv) => {
    if (!sv.passed_stage7) return false;
    if (originFlt !== "ALL" && originFlt !== "SV/CNV") return false;
    if (acmgFlt !== "ALL" && acmgFlt !== sv.acmg_label) return false;
    if (search) {
      const hay = `${sv.genes.join(" ")} ${sv.sv_id} ${sv.sv_type} ${sv.sv_tier_id} ${sv.chrom}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  passingSvs.forEach((sv, sIdx) => {
    const rankNum = filtered.length + sIdx + 1;
    rowsHtml.push(`
      <tr>
        <td>${rankNum}</td>
        <td><strong>${escHtml(sv.genes.join(", ") || "Intergenic")}</strong></td>
        <td>${originBadge("SV/CNV")}</td>
        <td class="mono">${escHtml(sv.chrom)}:${sv.start}-${sv.end}<br/><small>${escHtml(sv.sv_id)}</small></td>
        <td>${escHtml(sv.sv_type)} (${sv.size_bp.toLocaleString()} bp)<br/><small>AnnotSV Class ${sv.annotsv_class}</small></td>
        <td><strong>SV/CNV (Stage 7)</strong></td>
        <td class="mono">—</td>
        <td class="mono">${sv.gnomad_sv_af.toExponential(1)}</td>
        <td><small>Size ≥ 50 bp | AnnotSV</small></td>
        <td><span class="badge ${sv.annotsv_class === 5 ? "badge-p" : "badge-lp"}">${escHtml(sv.acmg_label)}</span></td>
        <td><span class="badge badge-tier1">${escHtml(sv.sv_tier_id)}</span></td>
        <td><span class="badge badge-sanger">${escHtml(sv.orthogonal_qc)}</span></td>
      </tr>
    `);
  });

  if (!rowsHtml.length) {
    rowsHtml.push(`<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:20px;">No variants match the current filter criteria.</td></tr>`);
  }

  tbody.innerHTML = rowsHtml.join("");
}

function renderGeneSummary(run) {
  const tbody = document.querySelector("#geneSummaryTable tbody");
  tbody.innerHTML = (run.gene_summary || [])
    .map(
      (g) => `<tr>
        <td><strong>${escHtml(g.gene)}</strong></td>
        <td>${(g.origins || []).map(originBadge).join(" ")}</td>
        <td>${g.gene_of_interest ? `<span class="badge badge-target">★ Priority</span>` : "—"}</td>
        <td class="mono">${g.variant_count}</td>
        <td>${acmgBadge(g.best_acmg_class, g.max_acmg_points, g.best_tier_id)}</td>
        <td class="mono">${g.max_acmg_points}</td>
        <td class="mono">${(g.max_exomiser || 0).toFixed(2)}</td>
        <td class="mono">${g.loeuf !== null && g.loeuf !== undefined ? g.loeuf.toFixed(2) : "—"}</td>
        <td>${escHtml((g.inheritance_modes || []).join(", "))}</td>
        <td>${g.rna_validated ? `<span class="badge badge-ps3">PS3+</span>` : "—"}</td>
      </tr>`
    )
    .join("");
}

function renderVizCatalog(run) {
  const list = document.getElementById("vizCatalogList");
  list.innerHTML = (run.visualizations_catalog || [])
    .map(
      (viz) => `<div class="viz-item ${viz.chart_id === ACTIVE_CHART_ID ? "active" : ""}" onclick="selectViz('${escHtml(viz.chart_id)}')">
        <h4>${escHtml(viz.title)}</h4>
        <p>${escHtml(viz.clinical_insight)}</p>
      </div>`
    )
    .join("");
}

function renderMasterPreview(run) {
  const img = document.getElementById("masterCompositePreview");
  const canvas = document.getElementById("masterCompositeCanvas");
  if (run.source === "backend") {
    canvas.classList.add("hidden");
    img.classList.remove("hidden");
    img.src = apiUrl(`/api/export/chart/${run.run_id}?chart_id=composite_summary&format=png&dpi=150&inline=true&t=${Date.now()}`);
  } else {
    img.classList.add("hidden");
    canvas.classList.remove("hidden");
    if (typeof drawDemoCanvasChart === "function") {
      drawDemoCanvasChart(canvas, run, "composite_summary");
    }
  }
}

function selectViz(chartId) {
  ACTIVE_CHART_ID = chartId;
  if (!CURRENT_RUN) return;
  const catalog = CURRENT_RUN.visualizations_catalog || [];
  const desc = catalog.find((v) => v.chart_id === chartId) || catalog[0];
  if (!desc) return;
  document.getElementById("activeVizTitle").textContent = desc.title;
  document.getElementById("activeVizInsight").textContent = desc.clinical_insight;

  const img = document.getElementById("activeVizImg");
  const canvas = document.getElementById("activeVizCanvas");
  if (CURRENT_RUN.source === "backend") {
    canvas.classList.add("hidden");
    img.classList.remove("hidden");
    img.src = apiUrl(`/api/export/chart/${CURRENT_RUN.run_id}?chart_id=${encodeURIComponent(chartId)}&format=png&dpi=150&inline=true&t=${Date.now()}`);
  } else {
    img.classList.add("hidden");
    canvas.classList.remove("hidden");
    if (typeof drawDemoCanvasChart === "function") {
      drawDemoCanvasChart(canvas, CURRENT_RUN, chartId);
    }
  }
  renderVizCatalog(CURRENT_RUN);
}

function renderAudit(run) {
  const svBody = document.querySelector("#svTable tbody");
  if (!run.sv_candidates || !run.sv_candidates.length) {
    svBody.innerHTML = `<tr><td colspan="8" style="color:var(--muted);">No SV/CNV candidates provided for this cohort. Upload an AnnotSV TSV in Phase 1 to integrate SVs.</td></tr>`;
  } else {
    svBody.innerHTML = run.sv_candidates
      .map(
        (sv) => `<tr>
          <td class="mono">${escHtml(sv.sv_id)}</td>
          <td class="mono">${escHtml(sv.chrom)}:${sv.start}-${sv.end}</td>
          <td>${escHtml(sv.sv_type)}</td>
          <td class="mono">${sv.size_bp.toLocaleString()}</td>
          <td><strong>${escHtml(sv.genes.join(", "))}</strong></td>
          <td class="mono">${sv.gnomad_sv_af}</td>
          <td>${escHtml(sv.sv_tier_id)}</td>
          <td>${sv.passed_stage7 ? `<span class="badge badge-pass">PASS</span>` : `<span class="badge badge-lb">Filtered</span>`}</td>
        </tr>`
      )
      .join("");
  }

  const auditBody = document.querySelector("#auditTable tbody");
  const allRejected = [...(run.filtered_variants_sample || []), ...(run.out_of_scope_sample || [])];
  if (!allRejected.length) {
    auditBody.innerHTML = `<tr><td colspan="6" style="color:var(--muted);">No rejected sample records cached for this run.</td></tr>`;
    return;
  }
  auditBody.innerHTML = allRejected
    .map(
      (v) => `<tr>
        <td><strong>${escHtml(v.gene)}</strong></td>
        <td>${originBadge(v.variant_origin)}</td>
        <td class="mono">${escHtml(v.variant_id)}</td>
        <td>${v.stage_reached === 0 ? "Out-of-Scope" : `Stage ${v.stage_reached}`}</td>
        <td class="mono">${escHtml(v.proband_gt)} | DP=${v.proband_dp ?? "?"} | AB=${v.proband_ab ?? "?"}</td>
        <td>${escHtml((v.filter_reasons || []).join("; ") || "Excluded in Stage 6")}</td>
      </tr>`
    )
    .join("");
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportChart(chartId, format, dpiOverride = null) {
  if (!CURRENT_RUN) return;
  const dpi = dpiOverride || parseInt(document.getElementById("exportDpi")?.value || "300", 10);

  if (CURRENT_RUN.source === "backend") {
    const url = apiUrl(`/api/export/chart/${CURRENT_RUN.run_id}?chart_id=${encodeURIComponent(chartId)}&format=${format}&dpi=${dpi}`);
    window.open(url, "_blank");
    return;
  }

  // Client-side instant fallback export for demo cohorts
  if (format === "png") {
    const offscreen = document.createElement("canvas");
    if (typeof drawDemoCanvasChart === "function") {
      drawDemoCanvasChart(offscreen, CURRENT_RUN, chartId);
      const a = document.createElement("a");
      a.href = offscreen.toDataURL("image/png");
      a.download = `varprio_${CURRENT_RUN.run_id}_${chartId}_publication_quality.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("Exported instant PNG figure (connect Cloud API via Phase 1 for Matplotlib/ReportLab outputs).");
    }
    return;
  }

  showToast(`Vector ${format.toUpperCase()} export uses the Cloud FastAPI engine. ${API_ONLINE ? "Load a Live FastAPI Cohort or upload a VCF in Phase 1." : "Engine is waking up (~30s) — use PNG or CSV/TSV/JSON right now."}`);
}

function exportPdfReport() {
  if (!CURRENT_RUN) return;
  if (CURRENT_RUN.source === "backend") {
    window.open(apiUrl(`/api/export/report/${CURRENT_RUN.run_id}`), "_blank");
    return;
  }
  showToast("Opening print-ready Clinical PDF view for instant demo (live ReportLab PDF available for Cloud API runs).");
  setTimeout(() => window.print(), 250);
}

function exportTable(format) {
  if (!CURRENT_RUN) return;
  if (CURRENT_RUN.source === "backend") {
    window.open(apiUrl(`/api/export/table/${CURRENT_RUN.run_id}?format=${format}`), "_blank");
    return;
  }

  if (format === "json") {
    downloadBlob(JSON.stringify(CURRENT_RUN, null, 2), `varprio_${CURRENT_RUN.run_id}.json`, "application/json");
    showToast("Downloaded JSON dataset.");
    return;
  }

  const delim = format === "tsv" ? "\t" : ",";
  const escCell = (val) => {
    const s = String(val ?? "");
    return format === "csv" && (s.includes(",") || s.includes('"') || s.includes("\n"))
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const header = [
    "Rank", "Domain", "Gene", "Origin", "Variant_ID", "HGVSc", "HGVSp", "Consequence",
    "Track_Clonality", "GT", "DP", "VAF_AB", "AF_popmax", "REVEL", "AlphaMissense", "SpliceAI", "LOEUF",
    "Classification", "Unified_Tier", "Biomarker_Action", "Orthogonal_QC",
  ];
  const lines = [header.join(delim)];
  (CURRENT_RUN.candidates || []).forEach((v, i) => {
    lines.push(
      [
        i + 1,
        CURRENT_RUN.domain_display || CURRENT_RUN.assay_display_name,
        v.gene,
        v.variant_origin,
        v.variant_id,
        v.hgvsc || "",
        v.hgvsp || "",
        v.consequence,
        v.primary_inheritance,
        v.proband_gt,
        v.proband_dp ?? "",
        v.tumor_vaf ?? v.proband_ab ?? "",
        v.af_popmax ?? "",
        v.revel ?? "",
        v.alphamissense ?? "",
        v.spliceai_max ?? "",
        v.loeuf ?? "",
        v.acmg_tier_id || v.acmg_class,
        v.unified_tier_id || "",
        v.biomarker_note || "",
        v.domain_action_tag || (v.sanger_required ? "sanger" : "ngs_ok"),
      ]
        .map(escCell)
        .join(delim)
    );
  });
  downloadBlob(lines.join("\n"), `varprio_${CURRENT_RUN.run_id}.${format}`, format === "tsv" ? "text/tab-separated-values" : "text/csv");
  showToast(`Downloaded ${format.toUpperCase()} table (${CURRENT_RUN.candidates.length} rows).`);
}

document.addEventListener("DOMContentLoaded", () => {
  pingBackend();
  renderActiveStepCard();
  updateStepBarFromRun(null);

  // Instant 1-Click Demo bar
  document.querySelectorAll(".demo-btn").forEach((btn) => {
    btn.addEventListener("click", () => loadInstantDemo(btn.dataset.demo, true));
  });

  // Phase 2 domain cards + internal buttons
  document.querySelectorAll(".domain-card").forEach((card) => {
    card.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-launch-demo]") || ev.target.closest(".assay-toggle")) return;
      selectDomainCard(card.dataset.domain, true);
    });
  });

  document.querySelectorAll("[data-launch-demo]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      loadInstantDemo(btn.dataset.launchDemo, true);
    });
  });

  document.querySelectorAll(".assay-toggle-btn").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const profileId = btn.dataset.assayBtn;
      selectAssayProfile(profileId, true);
      selectDomainCard(profileId.startsWith("somatic") ? "somatic" : "germline", false);
    });
  });

  // Horizontal/grid step bar inside collapsible drawer
  document.querySelectorAll(".step-pill").forEach((pill) => {
    pill.addEventListener("click", (ev) => {
      if (ev.target.closest(".step-chk-label")) return;
      selectPipelineStep(pill.dataset.step);
    });
  });

  document.querySelectorAll(".step-include-chk").forEach((chk) => {
    chk.addEventListener("change", () => {
      const s = Number(chk.dataset.stepChk);
      STEP_ENABLED[s] = chk.checked;
      updateStepBarFromRun(CURRENT_RUN);
      if (SELECTED_STEP === "ALL") renderActiveStepCard();
    });
  });

  document.getElementById("btnRunStep").addEventListener("click", () => executeStepAction());
  document.getElementById("btnRunAllSteps").addEventListener("click", () => {
    [1, 2, 3, 4, 5, 6, 7, 8].forEach((n) => {
      STEP_ENABLED[n] = true;
      const box = document.querySelector(`.step-include-chk[data-step-chk="${n}"]`);
      if (box) box.checked = true;
    });
    document.getElementById("stepExecMode").value = "connected";
    selectPipelineStep("ALL");
    executeStepAction([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  document.getElementById("btnOpenBenchmarks").addEventListener("click", openBenchmarksView);
  document.getElementById("btnCloseBenchmarks").addEventListener("click", closeBenchmarksView);

  [
    "parentageConfirmed", "forceMode", "minDp", "minGq", "parentAbMax",
    "somaticMinVaf", "tumorPurity", "domAf", "recAf", "revelMin",
    "spliceaiMin", "loeufMax", "exomiserMin",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", renderActiveStepCard);
  });

  // Live FastAPI reference cohorts
  document.getElementById("btnCohortGermlineWesTrio").addEventListener("click", () =>
    runPipelineRequest({ presetCohort: "trio_vep", assayOverride: "germline_wes" })
  );
  document.getElementById("btnCohortGermlineWesSingleton").addEventListener("click", () =>
    runPipelineRequest({ presetCohort: "singleton_annovar", assayOverride: "germline_wes" })
  );
  document.getElementById("btnCohortGermlineWgs").addEventListener("click", () =>
    runPipelineRequest({ presetCohort: "germline_wgs", assayOverride: "germline_wgs" })
  );
  document.getElementById("btnCohortSomaticWes").addEventListener("click", () =>
    runPipelineRequest({ presetCohort: "somatic_wes", assayOverride: "somatic_wes" })
  );
  document.getElementById("btnCohortSomaticWgs").addEventListener("click", () =>
    runPipelineRequest({ presetCohort: "somatic_wgs", assayOverride: "somatic_wgs" })
  );

  document.getElementById("btnRunCustom").addEventListener("click", () => runPipelineRequest());
  document.getElementById("btnReoptimize").addEventListener("click", () => reoptimizeCurrentRun());

  document.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("targetGenesInput").value = btn.dataset.genes;
    });
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  });

  document.getElementById("variantSearch").addEventListener("input", () => CURRENT_RUN && renderVariants(CURRENT_RUN));
  document.getElementById("originFilter").addEventListener("change", () => CURRENT_RUN && renderVariants(CURRENT_RUN));
  document.getElementById("acmgFilter").addEventListener("change", () => CURRENT_RUN && renderVariants(CURRENT_RUN));

  document.getElementById("btnExportPng").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "png"));
  document.getElementById("btnExportPdf").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "pdf"));
  document.getElementById("btnExportTiff").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "tiff"));

  // Immediately render Domain 1 Pediatric Dravet Syndrome Trio so visitors get instant value with zero wait
  loadInstantDemo("dravet_trio", false);
});
