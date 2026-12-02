// VarPrio Assay-Calibrated Variant Prioritization Workbench Controller

let CURRENT_RUN = null;
let ACTIVE_CHART_ID = "composite_summary";
let SELECTED_ASSAY = null;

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
    summary:
      "Germline WES: DP≥15x (AD≥4), GQ≥20, Het AB 0.25–0.75 (0.20–0.80 indels), Parent Ref AB≤0.02 (AD≤1), gnomAD v4.1 LOEUF<0.60 (AD priority), ClinGen SVI Class 1–5.",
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
    summary:
      "Germline WGS (30x PCR-free): DP≥10x (AD≥3), GQ≥20, GIAB LCR/SegDup masking, non-coding PhyloP>2.0 + Gnocchi + SpliceAI≥0.20/0.50, multi-kb WhatsHap phasing.",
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
    summary:
      "Somatic WES (SEQC2): Tumor DP≥30x (AD≥4), TLOD≥6.3 & GERMQ≥20 (no diploid GQ), VAF≥0.05 (≥0.015 at ≥200x), F1R2/PoN filters, Hotspot/CHIP + CCF/LOH + VICC/AMP Tier I–IV.",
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
    summary:
      "Somatic WGS (60–90x): Tumor DP≥20x (AD≥3), Normal VAF≤0.01, PoN + LCR masking, non-coding TERT promoter drivers, CCF/LOH & TMB/MSI/HRD signatures + Tier I–IV.",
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
  document.getElementById("assayBenchmarkNote").innerHTML = `<strong>${spec.display_name} Active:</strong> ${spec.summary}`;

  if (applyDefaults) {
    document.getElementById("minDp").value = spec.min_dp;
    document.getElementById("minGq").value = spec.min_gq;
    document.getElementById("parentAbMax").value = spec.parent_ref_ab_max;
    document.getElementById("somaticMinVaf").value = spec.somatic_min_vaf;
    document.getElementById("domAf").value = spec.dom_af_popmax;
    document.getElementById("recAf").value = spec.rec_af_popmax;
    document.getElementById("loeufMax").value = spec.loeuf_max;
  }
}

function collectConfig() {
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
  };
}

async function runPipelineRequest({ presetCohort = null, assayOverride = null } = {}) {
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
  fd.append("config_json", JSON.stringify(collectConfig()));

  if (presetCohort) {
    fd.append("preset_cohort", presetCohort);
  } else {
    const vcf = document.getElementById("vcfFile").files[0];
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

async function reoptimizeCurrentRun() {
  if (!CURRENT_RUN) return;
  if (!SELECTED_ASSAY) {
    selectAssayProfile(CURRENT_RUN.assay_profile, false);
  }
  setLoading(true);
  try {
    const res = await fetch(apiUrl(`/api/pipeline/reoptimize/${CURRENT_RUN.run_id}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(collectConfig()),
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
  document.getElementById("btnReoptimize").disabled = false;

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
      (st) => `<tr>
        <td><strong>Stage ${st.stage_number}</strong></td>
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

  document.querySelectorAll(".assay-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectAssayProfile(card.dataset.assay, true);
    });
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
  document.getElementById("btnReoptimize").addEventListener("click", reoptimizeCurrentRun);

  document.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("targetGenesInput").value = btn.dataset.genes;
    });
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
    });
  });

  document.getElementById("variantSearch").addEventListener("input", () => CURRENT_RUN && renderVariants(CURRENT_RUN));
  document.getElementById("originFilter").addEventListener("change", () => CURRENT_RUN && renderVariants(CURRENT_RUN));
  document.getElementById("acmgFilter").addEventListener("change", () => CURRENT_RUN && renderVariants(CURRENT_RUN));

  document.getElementById("btnExportPng").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "png"));
  document.getElementById("btnExportPdf").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "pdf"));
  document.getElementById("btnExportTiff").addEventListener("click", () => exportChart(ACTIVE_CHART_ID, "tiff"));
});
