// VarPrio Assay-Calibrated Variant Prioritization Workbench Controller

let CURRENT_RUN = null;
let ACTIVE_CHART_ID = "composite_summary";
let SELECTED_ASSAY = null;
let SELECTED_STEP = 1; // 1..8 or "ALL"
let STEP_ENABLED = { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true, 8: true };
let LAST_UPLOADED_FILE_SIG = null;

// Extra step-level metrics not directly duplicated in Section 4 inputs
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
const BACKEND_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? ""
    : REMOTE_BACKEND_URL;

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

const STEP_META = {
  1: {
    title: "Step 1: Technical QC & Alignment Filtering",
    operation: "Evaluates sequencing depth, call confidence (GQ or Mutect2 TLOD/GERMQ), AB/VAF, strand bias, PoN/F1R2, and GIAB masking.",
    defaultStat: "DP • GQ/TLOD • AB/VAF",
  },
  2: {
    title: "Step 2: Population Allele Frequency (gnomAD v4.1) & Whitelists",
    operation: "Applies Dominant/De Novo & Recessive AF cutoffs alongside ClinVar/founder rescue or somatic COSMIC/OncoKB/CHIP whitelists.",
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
    operation: "Routes Trio De Novo/Recessive/Comp-Het or Singleton zygosity/WhatsHap phasing, or Tumor-Normal CCF & 2-hit TSG LOH.",
    defaultStat: ".PED Trio • Clonality/LOH",
  },
  6: {
    title: "Step 6: Phenotype Ranking & Clinical Classification (ACMG / Tier I–IV)",
    operation: "Computes Exomiser HPO rank, ClinGen SVI Class 1–5 (PM2+1, no PP5/BP6), and Somatic VICC + AMP Tiers I–IV.",
    defaultStat: "Exomiser • VICC • AMP",
  },
  7: {
    title: "Step 7: Parallel SV/CNV Integration & Visual / Orthogonal QC",
    operation: "Integrates AnnotSV Class 4–5 SVs/CNVs, flags homology/read-end visual artifacts, and triggers Sanger confirmation rules.",
    defaultStat: "AnnotSV • Visual QC",
  },
  8: {
    title: "Step 8: Multi-Omic RNA-seq Functional Validation (DROP)",
    operation: "Evaluates OUTRIDER |Z| & FRASER |ΔΨ| for PS3/PVS1_RNA refinement and flags unsolved constrained VUS for GeneMatcher.",
    defaultStat: "DROP PS3 • GeneMatcher",
  },
  ALL: {
    title: "Connected Pipeline: Steps 1–8 End-to-End Integration",
    operation: "Connects all checked stages sequentially so optimized Stage 1–8 cutoffs flow into final prioritization and Publication Quality exports.",
    defaultStat: "End-to-End Pipeline",
  },
};

function apiUrl(path) {
  return `${BACKEND_URL}${path}`;
}

async function pingBackend() {
  const pill = document.getElementById("apiStatusPill");
  const txt = document.getElementById("apiStatusText");
  try {
    const res = await fetch(apiUrl("/api/health"));
    if (!res.ok) throw new Error("Bad status");
    const data = await res.json();
    pill.classList.remove("offline");
    pill.classList.add("online");
    txt.textContent = `FastAPI Engine Online (v${data.version})`;
  } catch {
    pill.classList.remove("online");
    pill.classList.add("offline");
    txt.textContent = "Backend Offline";
  }
}

function selectAssayProfile(profileId, applyDefaults = true) {
  if (!ASSAY_DEFAULTS[profileId]) return;
  SELECTED_ASSAY = profileId;

  document.querySelectorAll(".assay-card").forEach((card) => {
    const match = card.dataset.assay === profileId;
    card.classList.toggle("selected", match);
    const radio = card.querySelector("input[type='radio']");
    if (radio) radio.checked = match;
  });

  const spec = ASSAY_DEFAULTS[profileId];
  document.getElementById("assayBenchmarkNote").innerHTML =
    `Selected: <strong>${spec.display_name}</strong> • Benchmarks ready in tab <em>Assay Benchmarks</em>`;

  if (applyDefaults) {
    document.getElementById("minDp").value = spec.min_dp;
    document.getElementById("minGq").value = spec.min_gq;
    document.getElementById("parentAbMax").value = spec.parent_ref_ab_max;
    document.getElementById("somaticMinVaf").value = spec.somatic_min_vaf;
    document.getElementById("domAf").value = spec.dom_af_popmax;
    document.getElementById("recAf").value = spec.rec_af_popmax;
    document.getElementById("loeufMax").value = spec.loeuf_max;
  }
  renderActiveStepCard();
}

function resolveActiveStages(overrideStages = null) {
  if (Array.isArray(overrideStages) && overrideStages.length) {
    return [...new Set(overrideStages)].sort((a, b) => a - b);
  }
  const mode = document.getElementById("stepExecMode").value;
  if (SELECTED_STEP === "ALL") {
    return [1, 2, 3, 4, 5, 6, 7, 8];
  }
  if (mode === "single") {
    return [Number(SELECTED_STEP)];
  }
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
        const parsed = targetKey === "sanger_dp_threshold" || targetKey === "sv_min_annotsv_class"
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

  const val = (id) => document.getElementById(id)?.value ?? "";
  const chk = (id) => (document.getElementById(id)?.checked ? "checked" : "");
  const eChk = (k) => (EXTRA_STEP_METRICS[k] ? "checked" : "");

  let metricsHtml = "";
  const stepNum = SELECTED_STEP === "ALL" ? "ALL" : Number(SELECTED_STEP);

  if (stepNum === 1) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label for="stepMinDp">Minimum Read Depth (DP)</label>
          <input type="number" id="stepMinDp" value="${val("minDp")}" min="1" />
          <small>Synced with Section 4 Min DP</small>
        </div>
        <div class="step-metric-field">
          <label for="stepMinGq">Min Germline GQ (0 for Somatic)</label>
          <input type="number" id="stepMinGq" value="${val("minGq")}" min="0" />
          <small>Synced with Section 4 Min GQ</small>
        </div>
        <div class="step-metric-field">
          <label for="stepMinVaf">Somatic Tumor VAF ≥</label>
          <input type="number" id="stepMinVaf" value="${val("somaticMinVaf")}" step="0.01" min="0" max="1" />
          <small>Synced with Section 4 Somatic VAF</small>
        </div>
        <div class="step-metric-field">
          <label for="stepMinTlod">Somatic Mutect2 TLOD ≥</label>
          <input type="number" id="stepMinTlod" value="${EXTRA_STEP_METRICS.min_tlod}" step="0.5" min="0" />
          <small>Standard somatic log-odds threshold</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepMaskGiab" ${eChk("mask_giab_low_complexity")} /> Mask GIAB Low-Complexity (WGS)</label>
          <small>Excludes hard-to-map tandem/segdup artifacts</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepFilterPon" ${eChk("filter_pon")} /> Filter PoN &amp; F1R2 Artifacts</label>
          <small>Somatic Panel of Normals &amp; orientation bias</small>
        </div>
      </div>`;
  } else if (stepNum === 2) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label for="stepDomAf">Dominant / De Novo AF_popmax &lt;</label>
          <input type="number" id="stepDomAf" value="${val("domAf")}" step="0.00005" />
          <small>Synced with Section 4 Dom AF</small>
        </div>
        <div class="step-metric-field">
          <label for="stepRecAf">Recessive AF_popmax &lt;</label>
          <input type="number" id="stepRecAf" value="${val("recAf")}" step="0.001" />
          <small>Synced with Section 4 Rec AF</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepFounderRescue" ${eChk("enable_founder_rescue")} /> Germline Founder / ClinVar Rescue</label>
          <small>Protects hypomorphic &amp; founder alleles ≤5%</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepHotspotWhitelist" ${eChk("enable_hotspot_whitelist")} /> Somatic COSMIC/OncoKB Whitelist</label>
          <small>Shields known oncogenic &amp; TERT drivers from AF drop</small>
        </div>
      </div>`;
  } else if (stepNum === 3) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepRequireMane" ${eChk("require_mane_when_present")} /> Prioritize MANE Select / Plus Clinical</label>
          <small>Canonical GRCh38 clinical transcript selection</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepConservedFilter" ${eChk("enable_conservation_filter")} /> WGS Conserved Non-Coding Rescue</label>
          <small>Retains UTR/deep-intronic/promoter conserved hits</small>
        </div>
        <div class="step-metric-field">
          <label for="stepPhylopMin">Non-Coding PhyloP100way &gt;</label>
          <input type="number" id="stepPhylopMin" value="${EXTRA_STEP_METRICS.noncoding_phylop_min}" step="0.5" />
          <small>Critical threshold for WGS regulatory triage</small>
        </div>
      </div>`;
  } else if (stepNum === 4) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepInsilicoFilter" ${eChk("enable_insilico_filter")} /> Enable In-Silico Filtering Gate</label>
          <small>Disable to pass all Stage 3 coding/conserved hits</small>
        </div>
        <div class="step-metric-field">
          <label for="stepRevelMin">REVEL Supporting PP3 ≥</label>
          <input type="number" id="stepRevelMin" value="${val("revelMin")}" step="0.01" />
          <small>Synced with Section 4 REVEL PP3</small>
        </div>
        <div class="step-metric-field">
          <label for="stepAmMin">AlphaMissense Cutoff ≥</label>
          <input type="number" id="stepAmMin" value="${EXTRA_STEP_METRICS.alphamissense_min}" step="0.01" />
          <small>Native LP ≥0.564 (SVI PP3 ≥0.792)</small>
        </div>
        <div class="step-metric-field">
          <label for="stepSpliceAiMin">SpliceAI Sensitivity ≥</label>
          <input type="number" id="stepSpliceAiMin" value="${val("spliceaiMin")}" step="0.05" />
          <small>Synced with Section 4 SpliceAI</small>
        </div>
        <div class="step-metric-field">
          <label for="stepLoeufMax">gnomAD v4.1 LOEUF &lt; (AD Priority)</label>
          <input type="number" id="stepLoeufMax" value="${val("loeufMax")}" step="0.05" />
          <small>Synced with Section 4 LOEUF</small>
        </div>
      </div>`;
  } else if (stepNum === 5) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label for="stepForceMode">Pedigree / Segregation Mode</label>
          <select id="stepForceMode">
            <option value="auto" ${val("forceMode") === "auto" ? "selected" : ""}>Auto (.PED)</option>
            <option value="trio" ${val("forceMode") === "trio" ? "selected" : ""}>Force Trio</option>
            <option value="singleton" ${val("forceMode") === "singleton" ? "selected" : ""}>Force Singleton</option>
          </select>
          <small>Synced with Section 4 Pedigree Mode</small>
        </div>
        <div class="step-metric-field">
          <label for="stepParentAbMax">Parental Ref Mosaic AB ≤</label>
          <input type="number" id="stepParentAbMax" value="${val("parentAbMax")}" step="0.01" />
          <small>Synced with Section 4 Parent AB</small>
        </div>
        <div class="step-metric-field">
          <label for="stepTumorPurity">Estimated Tumor Purity</label>
          <input type="number" id="stepTumorPurity" value="${val("tumorPurity")}" min="0.1" max="1" step="0.05" />
          <small>Used for CCF clonality &amp; 2-hit TSG LOH</small>
        </div>
      </div>`;
  } else if (stepNum === 6) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label for="stepExomiserMin">Exomiser HPO Priority ≥</label>
          <input type="number" id="stepExomiserMin" value="${val("exomiserMin")}" step="0.05" />
          <small>Synced with Section 4 Exomiser</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepParentageConf" ${chk("parentageConfirmed")} /> Parentage Confirmed (PS2 vs PM6)</label>
          <small>Synced with Section 4 Parentage check</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepDiscardBenign" ${eChk("discard_benign_acmg")} /> Discard Class 1–2 / Somatic Tier IV</label>
          <small>Uncheck to retain benign variants for review</small>
        </div>
      </div>`;
  } else if (stepNum === 7) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepEnableSv" ${eChk("enable_sv_integration")} /> Enable AnnotSV SV/CNV Integration</label>
          <small>Surfaces structural variants in KPIs &amp; table</small>
        </div>
        <div class="step-metric-field">
          <label for="stepSvClassMin">Min AnnotSV Class</label>
          <input type="number" id="stepSvClassMin" value="${EXTRA_STEP_METRICS.sv_min_annotsv_class}" min="1" max="5" />
          <small>Class 4 (LP) or 5 (Pathogenic) recommended</small>
        </div>
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepEnableSangerQc" ${eChk("enable_sanger_qc")} /> Visual IGV &amp; Sanger QC Rules</label>
          <small>Flags low-DP/AB, indels &gt;10bp &amp; pseudogenes</small>
        </div>
        <div class="step-metric-field">
          <label for="stepSangerDp">Orthogonal Sanger DP &lt;</label>
          <input type="number" id="stepSangerDp" value="${EXTRA_STEP_METRICS.sanger_dp_threshold}" min="5" />
          <small>Triggers orthogonal validation flag</small>
        </div>
      </div>`;
  } else if (stepNum === 8) {
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label class="step-metric-check"><input type="checkbox" id="stepEnableRna" ${eChk("enable_rna_validation")} /> Enable DROP RNA-seq Validation (PS3)</label>
          <small>Applies OUTRIDER/FRASER outliers to ACMG</small>
        </div>
        <div class="step-metric-field">
          <label for="stepRnaZ">OUTRIDER |Z| Threshold &gt;</label>
          <input type="number" id="stepRnaZ" value="${EXTRA_STEP_METRICS.rna_z_min}" step="0.5" />
          <small>Expression outlier statistical significance</small>
        </div>
        <div class="step-metric-field">
          <label for="stepRnaDpsi">FRASER |ΔΨ| Splicing Threshold ≥</label>
          <input type="number" id="stepRnaDpsi" value="${EXTRA_STEP_METRICS.rna_dpsi_min}" step="0.05" />
          <small>Aberrant splicing inclusion cutoff</small>
        </div>
      </div>`;
  } else {
    const activeList = [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => STEP_ENABLED[s]).map((s) => `S${s}`).join(" → ");
    metricsHtml = `
      <div class="step-metrics-grid">
        <div class="step-metric-field">
          <label>Connected Steps Queue</label>
          <div><strong>${activeList || "S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8"}</strong></div>
          <small>Toggle any step checkbox horizontally above to include/exclude steps.</small>
        </div>
        <div class="step-metric-field">
          <label>Active Assay &amp; Mode</label>
          <div><strong>${assayLabel}</strong> • ${val("forceMode").toUpperCase()}</div>
          <small>ClinGen SVI (PM2+1, PP5/BP6 removed) enforced across S1–S8.</small>
        </div>
      </div>`;
  }

  let liveResultHtml = "";
  if (CURRENT_RUN && stepNum !== "ALL") {
    const st = getFunnelStageMetric(stepNum);
    if (st) {
      liveResultHtml = `
        <div class="step-result-strip">
          <span><strong>Operation Status (${st.stage_enabled ? "Active" : "Bypassed"}):</strong> Input ${st.input_count} → Retained <strong>${st.retained_count}</strong> (Filtered ${st.filtered_count}, ${st.retention_pct.toFixed(1)}%)</span>
          <span><strong>Rule Applied:</strong> ${st.cutoff_summary}</span>
        </div>`;
    }
  } else if (CURRENT_RUN && stepNum === "ALL") {
    liveResultHtml = `
      <div class="step-result-strip">
        <span><strong>Full Pipeline Status:</strong> Stages [${(CURRENT_RUN.active_stages || [1,2,3,4,5,6,7,8]).join(", ")}] active • In-Scope ${CURRENT_RUN.in_scope_variants_count} → Final <strong>${CURRENT_RUN.prioritized_count}</strong> SNVs/Indels + ${CURRENT_RUN.sv_prioritized_count || 0} SVs</span>
        <span><strong>Assay:</strong> ${CURRENT_RUN.assay_display_name}</span>
      </div>`;
  }

  card.innerHTML = `
    <div class="step-card-header">
      <div>
        <h3>${meta.title} <span class="badge badge-germline">${assayLabel}</span></h3>
        <p>${meta.operation}</p>
      </div>
    </div>
    ${metricsHtml}
    ${liveResultHtml}
  `;

  // Wire bidirectional listeners for rendered controls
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
        ? `${st.input_count} → ${st.retained_count} (${st.retention_pct.toFixed(0)}%)`
        : "Bypassed (Skipped)";
      if (pill) pill.classList.toggle("disabled-step", !st.stage_enabled);
    } else if (statEl) {
      statEl.textContent = STEP_META[n].defaultStat;
      if (pill) pill.classList.toggle("disabled-step", !STEP_ENABLED[n]);
    }
  });
  const allStat = document.getElementById("stepStatAll");
  if (allStat && run) {
    allStat.textContent = `${run.in_scope_variants_count} → ${run.prioritized_count} hits`;
  }
}

async function runPipelineRequest({ presetCohort = null, assayOverride = null, overrideStages = null } = {}) {
  if (assayOverride) {
    selectAssayProfile(assayOverride, true);
  }

  if (!presetCohort) {
    const vcf = document.getElementById("vcfFile").files[0];
    if (!vcf) {
      alert("Please select an annotated VCF file (.vcf / .vcf.gz) or launch a Reference Clinical Cohort.");
      return;
    }
    if (!SELECTED_ASSAY) {
      alert("Please select the assay classification for your VCF: Germline WES, Germline WGS, Somatic WES, or Somatic WGS.");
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
    CURRENT_RUN = await res.json();
    renderAll(CURRENT_RUN);
  } catch (err) {
    alert(`Error: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

async function reoptimizeCurrentRun(overrideStages = null) {
  if (!CURRENT_RUN) return;
  if (!SELECTED_ASSAY) {
    selectAssayProfile(CURRENT_RUN.assay_profile, false);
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
    CURRENT_RUN = await res.json();
    renderAll(CURRENT_RUN);
  } catch (err) {
    alert(`Re-optimize error: ${err.message}`);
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
  if (CURRENT_RUN) {
    await reoptimizeCurrentRun(overrideStages);
    return;
  }
  if (vcf) {
    await runPipelineRequest({ overrideStages });
    return;
  }
  alert("Upload an annotated VCF and select an assay (or click a Reference Clinical Cohort) before executing Steps 1–8.");
}

function activateTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === tabId));
}

function openBenchmarksView() {
  if (!CURRENT_RUN) {
    document.getElementById("emptyState").classList.add("hidden");
    document.getElementById("resultsContainer").classList.remove("hidden");
    document.getElementById("kpiStrip").classList.add("hidden");
    document.getElementById("assayBanner").classList.add("hidden");
    document.querySelectorAll(".tab-btn").forEach((b) => {
      if (b.dataset.tab !== "tabGuidelines") b.classList.add("hidden");
    });
    document.getElementById("btnCloseBenchmarks").classList.remove("hidden");
  }
  activateTab("tabGuidelines");
}

function closeBenchmarksView() {
  if (!CURRENT_RUN) {
    document.getElementById("resultsContainer").classList.add("hidden");
    document.getElementById("emptyState").classList.remove("hidden");
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("hidden"));
    document.getElementById("kpiStrip").classList.remove("hidden");
  }
}

function setLoading(isLoading) {
  document.body.style.cursor = isLoading ? "wait" : "default";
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
  return `<span class="badge ${map[cls] || "badge-vus"}">${label} (${pts >= 0 ? "+" : ""}${pts})</span>`;
}

function tierBadge(v) {
  if (v.somatic_tier_id) {
    const cls = v.somatic_tier_id.startsWith("Tier I") && !v.somatic_tier_id.startsWith("Tier II") && v.somatic_tier_id !== "Tier III" && v.somatic_tier_id !== "Tier IV"
      ? "badge-tier1"
      : v.somatic_tier_id.startsWith("Tier II") && v.somatic_tier_id !== "Tier III"
      ? "badge-tier2"
      : v.somatic_tier_id === "Tier IV"
      ? "badge-lb"
      : "badge-vus";
    return `<span class="badge ${cls}">${v.unified_tier_id}</span>`;
  }
  return `<span class="badge badge-vus">${v.unified_tier_id}</span>`;
}

function originBadge(origin) {
  if (origin === "Somatic") return `<span class="badge badge-somatic">Somatic</span>`;
  if (origin === "SV/CNV") return `<span class="badge badge-sv">SV/CNV</span>`;
  return `<span class="badge badge-germline">${origin}</span>`;
}

function renderAll(run) {
  document.getElementById("emptyState").classList.add("hidden");
  document.getElementById("resultsContainer").classList.remove("hidden");
  document.getElementById("kpiStrip").classList.remove("hidden");
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("hidden"));
  document.getElementById("btnCloseBenchmarks").classList.add("hidden");
  document.getElementById("btnReoptimize").disabled = false;

  // Ensure a data tab is active if returning from standalone benchmark view
  const guidelinesActive = document.getElementById("tabGuidelines").classList.contains("active");
  if (guidelinesActive) {
    activateTab("tabOverview");
  }

  if (run.assay_profile && SELECTED_ASSAY !== run.assay_profile) {
    selectAssayProfile(run.assay_profile, false);
  }

  renderKpis(run);
  renderAssayBanner(run);
  renderFunnel(run);
  renderVariants(run);
  renderGeneSummary(run);
  renderVizCatalog(run);
  renderAudit(run);
  updateStepBarFromRun(run);
  renderActiveStepCard();

  document.getElementById("masterCompositePreview").src = apiUrl(
    `/api/export/chart/${run.run_id}?chart_id=composite_summary&format=png&dpi=150&inline=true&t=${Date.now()}`
  );
  selectViz(ACTIVE_CHART_ID);
}

function renderKpis(run) {
  const s = run.summary_stats || {};
  const oosSub = run.out_of_scope_label ? run.out_of_scope_label : `Raw: ${run.total_raw_variants} (All In-Scope)`;
  const isSomatic = run.analysis_context === "somatic";
  const kpis = [
    { label: "Assay Profile", val: run.assay_display_name || run.analysis_context.toUpperCase(), sub: `${run.mode.toUpperCase()} • ${run.input_schema}` },
    { label: "In-Scope Funnel", val: `${run.in_scope_variants_count} → ${run.prioritized_count}`, sub: oosSub },
    { label: "Prioritized Variants", val: `SNVs: ${run.prioritized_count} | SVs: ${run.sv_prioritized_count || 0}`, sub: `Germline: ${s.germline_count || 0} | Somatic: ${s.somatic_count || 0}` },
    isSomatic
      ? { label: "Somatic Tier I / II", val: `${s.tier_1_count || 0} / ${s.tier_2_count || 0}`, sub: "AMP/ASCO/CAP Actionable" }
      : { label: "Class 5/4 (P/LP)", val: `${(s.pathogenic_count || 0) + (s.likely_pathogenic_count || 0)}`, sub: `${s.vus_count || 0} Class 3 VUS` },
    { label: "Target / RNA / Sanger", val: `${s.target_gene_hits || 0} / ${s.rna_ps3_upgraded_count || 0} / ${s.sanger_required_count || 0}`, sub: "Targets / PS3 / Orthogonal QC" },
  ];
  document.getElementById("kpiStrip").innerHTML = kpis
    .map(
      (k) => `<div class="kpi-card">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-val">${k.val}</div>
        <div class="kpi-sub">${k.sub}</div>
      </div>`
    )
    .join("");
}

function renderAssayBanner(run) {
  const banner = document.getElementById("assayBanner");
  const sig = (run.summary_stats || {}).somatic_signatures || {};
  let html = `<strong>${run.assay_display_name} Calibration:</strong> ${run.assay_benchmark_summary || ""}`;
  if (run.analysis_context === "somatic" && sig.msi_status) {
    html += `<div class="mt-xs"><strong>Oncology Genomic Signatures:</strong> Driver Burden = ${sig.somatic_driver_burden} | ${sig.msi_status} | ${sig.hrd_status}${sig.chip_flagged_genes && sig.chip_flagged_genes.length ? ` | CHIP Warning: ${sig.chip_flagged_genes.join(", ")}` : ""}</div>`;
  }
  banner.innerHTML = html;
  banner.classList.remove("hidden");
}

function renderFunnel(run) {
  const tbody = document.querySelector("#funnelTable tbody");
  tbody.innerHTML = run.stage_funnel
    .map(
      (st) => `<tr class="clickable-row" onclick="selectPipelineStep(${st.stage_number})">
        <td><strong>Stage ${st.stage_number}</strong> <span class="badge ${st.stage_enabled ? "badge-pass" : "badge-skipped"}">${st.stage_enabled ? "Active" : "Bypassed"}</span></td>
        <td>${st.stage_name}</td>
        <td class="mono">${st.input_count}</td>
        <td class="mono"><strong>${st.retained_count}</strong></td>
        <td class="mono">${st.filtered_count}</td>
        <td class="mono">${st.retention_pct.toFixed(1)}%</td>
        <td>${st.cutoff_summary}</td>
        <td><small>${st.primary_tools}</small></td>
      </tr>`
    )
    .join("");
}

function renderVariants(run) {
  const search = (document.getElementById("variantSearch").value || "").trim().toLowerCase();
  const originFlt = document.getElementById("originFilter").value;
  const acmgFlt = document.getElementById("acmgFilter").value;
  const tbody = document.querySelector("#variantsTable tbody");

  const filtered = run.candidates.filter((v) => {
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
      const hay = `${v.gene} ${v.variant_id} ${v.consequence} ${v.primary_inheritance} ${v.phasing_note || ""} ${v.acmg_class} ${v.unified_tier_id} ${v.biomarker_note || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const rowsHtml = filtered.map((v, idx) => {
    const targetBadge = v.gene_of_interest_match ? `<span class="badge badge-target">★ TARGET</span>` : "";
    const ps3Badge = v.ps3_upgraded ? `<span class="badge badge-ps3">${v.ps3_strength || "PS3+"}</span>` : "";
    const chipBadge = v.chip_flag ? `<span class="badge badge-chip">CHIP?</span>` : "";
    const clinvarBadge = v.clinvar_sig ? `<br/><small>ClinVar (Info): ${v.clinvar_sig}</small>` : "";
    const sangerBadge = v.sanger_required
      ? `<span class="badge badge-sanger" title="${v.sanger_reasons.join("; ")}">Orthogonal QC</span>`
      : `<span class="badge badge-pass">NGS OK</span>`;
    const afTxt = v.af_popmax !== null && v.af_popmax !== undefined ? v.af_popmax.toExponential(1) : "0";
    const gtTxt = `P:${v.proband_gt} DP=${v.proband_dp ?? "?"} AB=${v.proband_ab ?? "?"}` +
      (v.mother_gt ? `<br/><small>M:${v.mother_gt}(${v.mother_ab ?? "?"}) F:${v.father_gt}(${v.father_ab ?? "?"})</small>` : "");
    const insilico = [
      v.is_lof ? `LoF(${v.loftee || "HC"})` : null,
      v.revel !== null ? `REVEL:${v.revel.toFixed(2)}` : null,
      v.alphamissense !== null ? `AM:${v.alphamissense.toFixed(2)}` : null,
      v.spliceai_max !== null && v.spliceai_max > 0 ? `Splice:${v.spliceai_max.toFixed(2)}` : null,
      v.loeuf !== null ? `LOEUF:${v.loeuf.toFixed(2)}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return `<tr class="clickable-row" onclick="showVariantDetail('${v.variant_id}')">
      <td>${idx + 1}</td>
      <td><strong>${v.gene}</strong> ${targetBadge} ${chipBadge}</td>
      <td>${originBadge(v.variant_origin)}</td>
      <td class="mono">${v.variant_id}${v.hgvsp ? `<br/><small>${v.hgvsp}</small>` : ""}</td>
      <td>${v.consequence}<br/><small>${v.mane_select || v.transcript || ""}</small></td>
      <td><strong>${v.primary_inheritance}</strong>${v.phasing_note ? `<br/><small>${v.phasing_note}</small>` : ""}</td>
      <td class="mono">${gtTxt}</td>
      <td class="mono">${afTxt}</td>
      <td><small>${insilico || "—"}</small></td>
      <td>${acmgBadge(v.acmg_class, v.acmg_points, v.acmg_tier_id)}<br/><small>Post. Prob: ${v.acmg_posterior_prob} | ${v.acmg_criteria.join(", ")}</small>${clinvarBadge}</td>
      <td>${tierBadge(v)}${v.biomarker_note ? `<br/><small>${v.biomarker_note}</small>` : ""}</td>
      <td>${sangerBadge} ${ps3Badge}</td>
    </tr>`;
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
    const targetBadge = sv.gene_of_interest_match ? `<span class="badge badge-target">★ TARGET</span>` : "";
    rowsHtml.push(`<tr>
      <td>${rankNum}</td>
      <td><strong>${sv.genes.join(", ") || "Intergenic"}</strong> ${targetBadge}</td>
      <td>${originBadge("SV/CNV")}</td>
      <td class="mono">${sv.chrom}:${sv.start}-${sv.end}<br/><small>${sv.sv_id}</small></td>
      <td>${sv.sv_type} (${sv.size_bp.toLocaleString()} bp)<br/><small>AnnotSV Class ${sv.annotsv_class}</small></td>
      <td><strong>SV/CNV (Stage 7)</strong></td>
      <td class="mono">—</td>
      <td class="mono">${sv.gnomad_sv_af.toExponential(1)}</td>
      <td><small>Size ≥ 50 bp | AnnotSV</small></td>
      <td><span class="badge ${sv.annotsv_class === 5 ? "badge-p" : "badge-lp"}">${sv.acmg_label}</span></td>
      <td><span class="badge badge-tier1">${sv.sv_tier_id}</span></td>
      <td><span class="badge badge-sanger">${sv.orthogonal_qc}</span></td>
    </tr>`);
  });

  tbody.innerHTML = rowsHtml.join("");
}

function showVariantDetail(variantId) {
  if (!CURRENT_RUN) return;
  const v = CURRENT_RUN.candidates.find((c) => c.variant_id === variantId);
  if (!v) return;
  const drawer = document.getElementById("variantDetailDrawer");
  drawer.classList.remove("hidden");
  document.getElementById("detailTitle").textContent = `${v.gene} (${v.variant_origin}) — ${v.variant_id} | ${v.unified_tier_id}`;
  document.getElementById("detailBody").innerHTML = `
    <div class="detail-box">
      <h4>Stage 1–2: Technical QC &amp; AF</h4>
      <div>Origin: ${v.variant_origin} | Tumor VAF=${v.tumor_vaf ?? "—"} | Normal VAF=${v.normal_vaf ?? "—"}</div>
      <div>Proband: ${v.proband_gt} | DP=${v.proband_dp} | GQ=${v.proband_gq ?? "—"} | AB=${v.proband_ab}</div>
      <div>TLOD=${v.tlod ?? "—"} | GERMQ=${v.germq ?? "—"} | MQ=${v.mq} | FS=${v.fs} | SOR=${v.sor}</div>
      <div>AF_popmax=${v.af_popmax ?? 0} | Founder Rescue=${v.founder_whitelist_rescue} | CHIP=${v.chip_flag}</div>
    </div>
    <div class="detail-box">
      <h4>Stage 3–4: Transcript &amp; ClinGen In Silico</h4>
      <div>Consequence: ${v.consequence} (${v.impact}) | MANE: ${v.mane_select || "—"}</div>
      <div>REVEL=${v.revel ?? "—"} | AlphaMiss=${v.alphamissense ?? "—"} (${v.alphamissense_calibrated_tier || "—"})</div>
      <div>CADD=${v.cadd ?? "—"} | SpliceAI=${v.spliceai_max ?? "—"} | PhyloP=${v.phylop100 ?? "—"}</div>
      <div>gnomAD v4.1 LOEUF=${v.loeuf ?? "—"} | pLI=${v.pli ?? "—"} | Gnocchi=${v.gnocchi_score ?? "—"}</div>
    </div>
    <div class="detail-box">
      <h4>Stage 5–6: ClinGen SVI, Clonality &amp; Tier</h4>
      <div>ACMG: ${v.acmg_tier_id} (${v.acmg_points} pts, Post. Prob ${v.acmg_posterior_prob})</div>
      <div>Criteria: ${v.acmg_criteria.join(", ")} | ClinVar (Info): ${v.clinvar_sig || "—"}</div>
      <div>Somatic Tier: ${v.somatic_tier_id || "—"} (${v.somatic_oncogenicity || "N/A"}) ${v.vicc_criteria.length ? " | VICC: " + v.vicc_criteria.join(", ") : ""}</div>
      <div>CCF≈${v.ccf_estimate ?? "—"} (${v.clonality_label || "—"}) | 2-Hit LOH=${v.loh_flag}</div>
      <div>Independence Audit: ${v.acmg_independence_notes.join(" ; ") || "No overlapping evidence conflicts"}</div>
    </div>
    <div class="detail-box">
      <h4>Stage 7–8: Lab QC &amp; Multi-Omics</h4>
      <div>Orthogonal QC Required: ${v.sanger_required ? v.sanger_reasons.join("; ") : "No (NGS high-confidence)"}</div>
      <div>Biomarker / COSMIC: ${v.biomarker_note || "—"} ${v.cosmic_id ? "(" + v.cosmic_id + ")" : ""}</div>
      <div>RNA OUTRIDER Z=${v.rna_z_score ?? "—"} | FRASER ΔΨ=${v.rna_dpsi ?? "—"} | FDR=${v.rna_fdr ?? "—"}</div>
      <div>PS3 Strength: ${v.ps3_strength || "—"} | GeneMatcher Eligible: ${v.genematcher_eligible}</div>
    </div>
  `;
}

function renderGeneSummary(run) {
  const tbody = document.querySelector("#geneSummaryTable tbody");
  tbody.innerHTML = run.gene_summary
    .map(
      (g) => `<tr>
        <td><strong>${g.gene}</strong></td>
        <td>${g.origins.map(originBadge).join(" ")}</td>
        <td>${g.gene_of_interest ? `<span class="badge badge-target">★ TARGET</span>` : "—"}</td>
        <td class="mono">${g.variant_count}</td>
        <td>${acmgBadge(g.best_acmg_class, g.max_acmg_points, g.best_tier_id)}</td>
        <td class="mono">${g.max_acmg_points}</td>
        <td class="mono">${g.max_exomiser.toFixed(2)}</td>
        <td class="mono">${g.loeuf !== null ? g.loeuf.toFixed(2) : "—"}</td>
        <td>${g.inheritance_modes.join(", ")}</td>
        <td>${g.rna_validated ? `<span class="badge badge-ps3">PS3+</span>` : "—"}</td>
      </tr>`
    )
    .join("");
}

function renderVizCatalog(run) {
  const list = document.getElementById("vizCatalogList");
  list.innerHTML = run.visualizations_catalog
    .map(
      (viz) => `<div class="viz-item ${viz.chart_id === ACTIVE_CHART_ID ? "active" : ""}" onclick="selectViz('${viz.chart_id}')">
        <h4>${viz.title}</h4>
        <p>${viz.clinical_insight}</p>
      </div>`
    )
    .join("");
}

function selectViz(chartId) {
  ACTIVE_CHART_ID = chartId;
  if (!CURRENT_RUN) return;
  const desc = CURRENT_RUN.visualizations_catalog.find((v) => v.chart_id === chartId) || CURRENT_RUN.visualizations_catalog[0];
  if (!desc) return;
  document.getElementById("activeVizTitle").textContent = desc.title;
  document.getElementById("activeVizInsight").textContent = desc.clinical_insight;
  document.getElementById("activeVizImg").src = apiUrl(
    `/api/export/chart/${CURRENT_RUN.run_id}?chart_id=${chartId}&format=png&dpi=150&inline=true&t=${Date.now()}`
  );
  renderVizCatalog(CURRENT_RUN);
}

function renderAudit(run) {
  const svBody = document.querySelector("#svTable tbody");
  if (!run.sv_candidates.length) {
    svBody.innerHTML = `<tr><td colspan="8">No SV/CNV candidates provided. Upload an AnnotSV TSV or load a reference cohort.</td></tr>`;
  } else {
    svBody.innerHTML = run.sv_candidates
      .map(
        (sv) => `<tr>
          <td class="mono">${sv.sv_id}</td>
          <td class="mono">${sv.chrom}:${sv.start}-${sv.end}</td>
          <td>${sv.sv_type}</td>
          <td class="mono">${sv.size_bp.toLocaleString()}</td>
          <td><strong>${sv.genes.join(", ")}</strong></td>
          <td class="mono">${sv.gnomad_sv_af}</td>
          <td>${sv.sv_tier_id}</td>
          <td>${sv.passed_stage7 ? `<span class="badge badge-pass">PASS</span>` : `<span class="badge badge-lb">Filtered</span>`}</td>
        </tr>`
      )
      .join("");
  }

  const auditBody = document.querySelector("#auditTable tbody");
  const allRejected = [...(run.filtered_variants_sample || []), ...(run.out_of_scope_sample || [])];
  auditBody.innerHTML = allRejected
    .map(
      (v) => `<tr>
        <td><strong>${v.gene}</strong></td>
        <td>${originBadge(v.variant_origin)}</td>
        <td class="mono">${v.variant_id}</td>
        <td>${v.stage_reached === 0 ? "Out-of-Scope" : "Stage " + v.stage_reached}</td>
        <td class="mono">${v.proband_gt} | DP=${v.proband_dp ?? "?"} | AB=${v.proband_ab ?? "?"}</td>
        <td>${v.filter_reasons.join("; ") || "Excluded in Stage 6"}</td>
      </tr>`
    )
    .join("");
}

function exportChart(chartId, format, dpiOverride = null) {
  if (!CURRENT_RUN) return;
  const dpi = dpiOverride || parseInt(document.getElementById("exportDpi").value || "300", 10);
  const url = apiUrl(`/api/export/chart/${CURRENT_RUN.run_id}?chart_id=${chartId}&format=${format}&dpi=${dpi}`);
  window.open(url, "_blank");
}

function exportPdfReport() {
  if (!CURRENT_RUN) return;
  window.open(apiUrl(`/api/export/report/${CURRENT_RUN.run_id}`), "_blank");
}

function exportTable(format) {
  if (!CURRENT_RUN) return;
  window.open(apiUrl(`/api/export/table/${CURRENT_RUN.run_id}?format=${format}`), "_blank");
}

document.addEventListener("DOMContentLoaded", () => {
  pingBackend();
  renderActiveStepCard();
  updateStepBarFromRun(null);

  document.querySelectorAll(".assay-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectAssayProfile(card.dataset.assay, true);
    });
  });

  // Horizontal step bar navigation & step checkbox controls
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

  // Sync changes from untouched Section 4 controls back into active step card
  [
    "parentageConfirmed",
    "forceMode",
    "minDp",
    "minGq",
    "parentAbMax",
    "somaticMinVaf",
    "tumorPurity",
    "domAf",
    "recAf",
    "revelMin",
    "spliceaiMin",
    "loeufMax",
    "exomiserMin",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", renderActiveStepCard);
  });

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
});
