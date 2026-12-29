// VarPrio v2.0 — Client-Side Instant Clinical Demo Datasets (4 Domains)
// Provides zero-latency, biologically & statistically realistic cohorts even during Render cold starts.

const STANDARD_VIZ_CATALOG = [
  {
    chart_id: "stage_funnel",
    title: "8-Stage Variant Attrition & Filtering Funnel",
    subtitle: "Step-down noise reduction across QC, AF, Consequence, In Silico, Domain Rules & Action",
    clinical_insight: "Quantifies diagnostic signal-to-noise refinement across the 3-phase workflow.",
  },
  {
    chart_id: "acmg_exomiser_quadrant",
    title: "Clinical Evidence Score vs. Priority Ranking Quadrant",
    subtitle: "Separates actionable Pathogenic / Tier I / AMR / Significant loci from VUS background",
    clinical_insight: "Highlights top diagnostic and actionable findings for clinical board triage.",
  },
  {
    chart_id: "af_constraint_landscape",
    title: "Population AF_popmax vs. Constraint / Effect Magnitude",
    subtitle: "Rare-variant allele frequency vs. gnomAD v4.1 LOEUF or domain effect size",
    clinical_insight: "Confirms benign common variants are separated from constrained disease drivers.",
  },
  {
    chart_id: "insilico_heatmap",
    title: "In-Silico Consensus & Multi-Evidence Heatmap",
    subtitle: "REVEL, AlphaMissense, SpliceAI, CADD, PhyloP & domain severity scores",
    clinical_insight: "Displays orthogonal predictor concordance across top prioritized findings.",
  },
  {
    chart_id: "genotype_ab_qc",
    title: "Allele Balance / Tumor VAF vs. Read Depth (DP)",
    subtitle: "Flags low-VAF clones (<10%), intra-host minor subpopulations (<50%), and low-depth calls",
    clinical_insight: "Drives Phase 3 orthogonal validation routing (Sanger vs. ddPCR vs. DST).",
  },
  {
    chart_id: "genome_architecture",
    title: "Genomic Architecture & Locus Distribution Map",
    subtitle: "Chromosomal / locus distribution colored by clinical tier or resistance class",
    clinical_insight: "Surfaces compound-het pairs, oncogenic hotspots, and AMR gene clusters.",
  },
  {
    chart_id: "multiomic_rna_volcano",
    title: "Functional Splicing / Multi-Omic Validation Profile",
    subtitle: "OUTRIDER |Z| vs. FRASER ΔΨ / SpliceAI delta supporting PS3 & RNA-seq triage",
    clinical_insight: "Identifies splice-site VUS candidates requiring Targeted RNA-seq / RT-PCR.",
  },
  {
    chart_id: "composite_summary",
    title: "Publication Quality 6-Panel Master Summary Figure",
    subtitle: "Unified multi-panel layout for Molecular Tumor Boards, clinical reviews & manuscripts",
    clinical_insight: "Combines funnel, evidence quadrant, AF landscape, VAF/DP QC, heatmap, and locus map.",
  },
];

function makeBaseVariant(overrides) {
  return {
    variant_id: "",
    chrom: "chr1",
    pos: 1,
    ref: "A",
    alt: "G",
    rsid: null,
    variant_type: "SNV",
    source_schema: "VEP",
    variant_origin: "Germline",
    tumor_vaf: null,
    normal_vaf: null,
    normal_dp: null,
    proband_alt_reads: null,
    tlod: null,
    germq: null,
    orientation_artifact_flag: false,
    pon_flag: false,
    low_complexity_flag: false,
    ccf_estimate: null,
    clonality_label: null,
    loh_flag: false,
    hereditary_germline_flag: false,
    gene: "UNKNOWN",
    transcript: null,
    mane_select: null,
    consequence: "missense_variant",
    impact: "MODERATE",
    hgvsc: null,
    hgvsp: null,
    is_lof: false,
    loftee: null,
    pm1_domain: null,
    oncokb_level: null,
    amp_tier_hint: null,
    cosmic_id: null,
    somatic_hotspot: false,
    chip_flag: false,
    founder_whitelist_rescue: false,
    biomarker_note: null,
    mq: 60.0,
    fs: 1.5,
    sor: 0.7,
    proband_gt: "0/1",
    proband_dp: 50,
    proband_gq: 99,
    proband_ab: 0.48,
    mother_gt: null,
    mother_ab: null,
    mother_dp: null,
    mother_alt_reads: null,
    father_gt: null,
    father_ab: null,
    father_dp: null,
    father_alt_reads: null,
    af_popmax: 0.0,
    nhomalt: 0,
    revel: null,
    alphamissense: null,
    alphamissense_calibrated_tier: null,
    cadd: null,
    spliceai_max: 0.0,
    gerp_rs: null,
    phylop100: null,
    loeuf: null,
    pli: null,
    gnocchi_score: null,
    constrained_gene: false,
    clinvar_sig: null,
    omim_inheritance: null,
    inheritance_tracks: [],
    primary_inheritance: "UNCLASSIFIED",
    phasing_note: null,
    exomiser_score: 0.5,
    hpo_matched_terms: [],
    acmg_points: 0,
    acmg_class: "VUS",
    acmg_tier_id: "Class 3 (VUS)",
    acmg_posterior_prob: "10%–90%",
    acmg_criteria: [],
    acmg_independence_notes: [],
    somatic_tier_id: null,
    somatic_tier_label: null,
    somatic_oncogenicity: null,
    vicc_points: null,
    vicc_criteria: [],
    unified_tier_id: "Class 3 (VUS)",
    gene_of_interest_match: false,
    composite_rank_score: 0.5,
    sanger_required: false,
    sanger_reasons: [],
    rna_z_score: null,
    rna_dpsi: null,
    rna_fdr: null,
    ps3_upgraded: false,
    ps3_strength: null,
    genematcher_eligible: false,
    stage_reached: 8,
    passed_pipeline: true,
    filter_reasons: [],
    // Extended domain fields for Domains 3 & 4
    drug_class: null,
    resistance_profile: null,
    card_aro: null,
    evidence_level: null,
    odds_ratio: null,
    p_value: null,
    carriers: null,
    prs_percentile: null,
    domain_action_tag: null,
    ...overrides,
  };
}

const INSTANT_DEMOS = {
  dravet_trio: {
    run_id: "demo_dravet_trio",
    source: "instant_demo",
    demo_key: "dravet_trio",
    backend_cohort: "trio_vep",
    domain_id: "germline",
    domain_display: "Domain 1 — Human Germline & Rare Disease",
    case_title: "Pediatric Dravet Syndrome Trio",
    timestamp_utc: "2026-12-29T12:00:00Z",
    mode: "trio",
    assay_profile: "germline_wes",
    assay_display_name: "Germline WES (Pediatric Trio)",
    assay_benchmark_summary:
      "gnomAD v4.1 AF_popmax (<0.1% / AD <0.01%), Trio de novo / AR / AD segregation (.ped), HPO phenotype ranking, ClinGen SVI 5-Tier (PM2_Supporting +1 cap, Pejaver REVEL, PP5/BP6 removed).",
    analysis_context: "germline",
    active_stages: [1, 2, 3, 4, 5, 6, 7, 8],
    input_schema: "VEP",
    total_raw_variants: 48320,
    in_scope_variants_count: 48320,
    out_of_scope_count: 0,
    out_of_scope_label: null,
    prioritized_count: 12,
    sv_prioritized_count: 2,
    pedigree: {
      detected: true,
      family_id: "FAM_DRAVET_01",
      proband_id: "PROBAND_01",
      mother_id: "MOTHER_01",
      father_id: "FATHER_01",
    },
    hpo_terms: ["HP:0001250 Seizures", "HP:0001263 Global developmental delay", "HP:0001252 Hypotonia", "HP:0002373 Febrile seizures"],
    stage_funnel: [
      { stage_number: 1, stage_name: "Technical QC (DP, GQ, AB, Strand)", stage_enabled: true, input_count: 48320, retained_count: 34110, filtered_count: 14210, retention_pct: 70.6, cutoff_summary: "DP≥15x, AD≥4, GQ≥20, Het AB 0.25–0.75, MQ≥40", primary_tools: "bcftools, GATK" },
      { stage_number: 2, stage_name: "Population AF (gnomAD v4.1)", stage_enabled: true, input_count: 34110, retained_count: 1420, filtered_count: 32690, retention_pct: 4.2, cutoff_summary: "AD/De novo AF<0.01% (<0.1% rare pool) | AR <1%", primary_tools: "slivar, gnomAD v4.1" },
      { stage_number: 3, stage_name: "MANE Transcript & Conservation", stage_enabled: true, input_count: 1420, retained_count: 318, filtered_count: 1102, retention_pct: 22.4, cutoff_summary: "MANE Select; HIGH/MODERATE SO + SpliceAI rescue", primary_tools: "VEP (--mane), PhyloP100" },
      { stage_number: 4, stage_name: "In Silico, SpliceAI & LOEUF", stage_enabled: true, input_count: 318, retained_count: 84, filtered_count: 234, retention_pct: 26.4, cutoff_summary: "REVEL≥0.644 | AM≥0.564 | SpliceAI≥0.20 | LOEUF<0.60 (AD)", primary_tools: "REVEL, AlphaMissense, SpliceAI" },
      { stage_number: 5, stage_name: "Trio Segregation (.PED)", stage_enabled: true, input_count: 84, retained_count: 29, filtered_count: 55, retention_pct: 34.5, cutoff_summary: "De novo (parent AB≤0.02, AD≤1), AR Hom/Comp-Het, XL", primary_tools: "slivar, WhatsHap" },
      { stage_number: 6, stage_name: "HPO Ranking & ClinGen SVI", stage_enabled: true, input_count: 29, retained_count: 15, filtered_count: 14, retention_pct: 51.7, cutoff_summary: "Exomiser≥0.80 / Class 3–5 (PM2_Supporting cap)", primary_tools: "Exomiser, ClinGen SVI" },
      { stage_number: 7, stage_name: "SV/CNV & Orthogonal Lab QC", stage_enabled: true, input_count: 15, retained_count: 12, filtered_count: 3, retention_pct: 80.0, cutoff_summary: "Pseudogene cluster & read-end mask + AnnotSV Class 4–5", primary_tools: "AnnotSV, IGV QC" },
      { stage_number: 8, stage_name: "Multi-Omic RNA-seq (DROP)", stage_enabled: true, input_count: 12, retained_count: 12, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "OUTRIDER |Z|>2.0 / FRASER |ΔΨ|≥0.30 (PS3 / PVS1_RNA)", primary_tools: "DROP, GeneMatcher" },
    ],
    candidates: [
      makeBaseVariant({
        variant_id: "chr2:166001520:G>A", chrom: "chr2", pos: 166001520, ref: "G", alt: "A", rsid: "rs121917953",
        gene: "SCN1A", mane_select: "NM_001165963.4", consequence: "stop_gained", impact: "HIGH",
        hgvsc: "c.4933C>T", hgvsp: "p.Arg1645*", is_lof: true, loftee: "HC",
        proband_gt: "0/1", proband_dp: 64, proband_gq: 99, proband_ab: 0.48, proband_alt_reads: 31,
        mother_gt: "0/0", mother_dp: 58, mother_ab: 0.0, mother_alt_reads: 0,
        father_gt: "0/0", father_dp: 61, father_ab: 0.0, father_alt_reads: 0,
        af_popmax: 0.0, nhomalt: 0, cadd: 39.0, spliceai_max: 0.02, gerp_rs: 5.8, phylop100: 8.6,
        loeuf: 0.12, pli: 1.0, constrained_gene: true, clinvar_sig: "Pathogenic (Info only)",
        primary_inheritance: "DE_NOVO", phasing_note: "Confirmed trio de novo (VAF 0.48, DP 64x, parent AD=0)",
        exomiser_score: 0.98, hpo_matched_terms: ["HP:0001250", "HP:0001263", "HP:0002373"],
        acmg_points: 13, acmg_class: "Pathogenic", acmg_tier_id: "Class 5 (Pathogenic)",
        acmg_posterior_prob: ">99%", acmg_criteria: ["PVS1(+8)", "PS2(+4)", "PM2_Supporting(+1)"],
        acmg_independence_notes: ["PM2 capped at Supporting (+1) per ClinGen SVI 2020", "PP5/BP6 removed; ClinVar shown as info only"],
        unified_tier_id: "Class 5 (Pathogenic)", composite_rank_score: 0.99,
        sanger_required: true, sanger_reasons: ["Primary diagnostic de novo SNV — confirm proband & parental segregation"],
        rna_z_score: -2.65, rna_dpsi: -0.08, rna_fdr: 0.0034, ps3_upgraded: true, ps3_strength: "PVS1_RNA",
        biomarker_note: "Dravet Syndrome (SCN1A haploinsufficiency) — avoid sodium channel blockers",
        domain_action_tag: "sanger",
      }),
      makeBaseVariant({
        variant_id: "chr16:8801420:C>T", chrom: "chr16", pos: 8801420, ref: "C", alt: "T", rsid: "rs28936415",
        gene: "PMM2", mane_select: "NM_000303.3", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.422G>A", hgvsp: "p.Arg141His", proband_gt: "0/1", proband_dp: 62, proband_gq: 99, proband_ab: 0.50,
        mother_gt: "0/1", mother_dp: 58, mother_ab: 0.48, father_gt: "0/0", father_dp: 60, father_ab: 0.0,
        af_popmax: 0.0041, nhomalt: 1, revel: 0.884, alphamissense: 0.941, alphamissense_calibrated_tier: "PP3_Moderate",
        cadd: 29.4, spliceai_max: 0.01, gerp_rs: 5.1, phylop100: 6.8, loeuf: 0.48, pli: 0.12,
        clinvar_sig: "Pathogenic (Info only)", primary_inheritance: "AR_COMP_HET", phasing_note: "Trans phased (Maternal allele)",
        exomiser_score: 0.82, hpo_matched_terms: ["HP:0001263", "HP:0001252"],
        acmg_points: 7, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        acmg_posterior_prob: "90%–99%", acmg_criteria: ["PM3_Strong(+4)", "PP3_Moderate(+2)", "PM2_Supporting(+1)"],
        unified_tier_id: "Class 4 (Likely Pathogenic)", composite_rank_score: 0.81,
        biomarker_note: "AR carrier / trans-phase check with c.691G>A",
        domain_action_tag: "sanger",
      }),
      makeBaseVariant({
        variant_id: "chr16:8809110:G>A", chrom: "chr16", pos: 8809110, ref: "G", alt: "A", rsid: "rs104894526",
        gene: "PMM2", mane_select: "NM_000303.3", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.691G>A", hgvsp: "p.Val231Met", proband_gt: "0/1", proband_dp: 45, proband_gq: 99, proband_ab: 0.49,
        mother_gt: "0/0", mother_dp: 50, mother_ab: 0.0, father_gt: "0/1", father_dp: 49, father_ab: 0.49,
        af_popmax: 0.0012, nhomalt: 0, revel: 0.792, alphamissense: 0.810, alphamissense_calibrated_tier: "PP3_Supporting",
        cadd: 26.8, spliceai_max: 0.03, gerp_rs: 4.8, phylop100: 5.9, loeuf: 0.48, pli: 0.12,
        primary_inheritance: "AR_COMP_HET", phasing_note: "Trans phased (Paternal allele)",
        exomiser_score: 0.80, hpo_matched_terms: ["HP:0001263", "HP:0001252"],
        acmg_points: 6, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        acmg_posterior_prob: "90%–99%", acmg_criteria: ["PM3_Moderate(+2)", "PP3_Moderate(+2)", "PM2_Supporting(+1)", "PP4(+1)"],
        unified_tier_id: "Class 4 (Likely Pathogenic)", composite_rank_score: 0.76,
        domain_action_tag: "sanger",
      }),
      makeBaseVariant({
        variant_id: "chr1:94021540:C>G", chrom: "chr1", pos: 94021540, ref: "C", alt: "G",
        gene: "ABCA4", mane_select: "NM_000350.3", consequence: "intron_variant", impact: "MODIFIER",
        hgvsc: "c.5196+1137G>C", proband_gt: "0/1", proband_dp: 44, proband_gq: 95, proband_ab: 0.50,
        mother_gt: "0/1", mother_dp: 41, mother_ab: 0.49, father_gt: "0/0", father_dp: 39, father_ab: 0.0,
        af_popmax: 0.00015, nhomalt: 0, cadd: 14.2, spliceai_max: 0.44, gerp_rs: 3.1, phylop100: 3.8,
        loeuf: 0.55, pli: 0.02, clinvar_sig: "Uncertain_significance",
        primary_inheritance: "AR_COMP_HET", phasing_note: "Splice-region deep intronic candidate (SpliceAI=0.44)",
        exomiser_score: 0.74, hpo_matched_terms: [],
        acmg_points: 3, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_posterior_prob: "10%–90%", acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)", "PP4(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.70,
        sanger_required: true, sanger_reasons: ["Splice-site VUS (SpliceAI 0.44 ≥ 0.20) — RT-PCR / Targeted RNA-seq functional assay"],
        rna_z_score: -1.45, rna_dpsi: -0.42, rna_fdr: 0.0012, ps3_upgraded: true, ps3_strength: "PS3_Moderate",
        biomarker_note: "Cryptic exon splice gain (SpliceAI Δ=0.44)",
        domain_action_tag: "rna",
      }),
      makeBaseVariant({
        variant_id: "chrX:25008112:C>T", chrom: "chrX", pos: 25008112, ref: "C", alt: "T",
        gene: "ARX", mane_select: "NM_139058.3", consequence: "stop_gained", impact: "HIGH",
        hgvsc: "c.1117G>A", hgvsp: "p.Gln373*", is_lof: true, loftee: "HC",
        proband_gt: "1/1", proband_dp: 38, proband_gq: 99, proband_ab: 0.97,
        mother_gt: "0/1", mother_dp: 46, mother_ab: 0.50, father_gt: "0/0", father_dp: 44, father_ab: 0.0,
        af_popmax: 0.0, cadd: 38.0, spliceai_max: 0.0, gerp_rs: 5.5, phylop100: 8.4, loeuf: 0.11, pli: 0.99,
        constrained_gene: true, primary_inheritance: "X_LINKED_REC", phasing_note: "Hemizygous X-linked maternal inheritance",
        exomiser_score: 0.85, hpo_matched_terms: ["HP:0001250"],
        acmg_points: 9, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        acmg_posterior_prob: "90%–99%", acmg_criteria: ["PVS1(+8)", "PM2_Supporting(+1)"],
        unified_tier_id: "Class 4 (Likely Pathogenic)", composite_rank_score: 0.84,
        domain_action_tag: "sanger",
      }),
      makeBaseVariant({
        variant_id: "chr5:141220400:G>A", chrom: "chr5", pos: 141220400, ref: "G", alt: "A",
        gene: "PCDH12", mane_select: "NM_016580.4", consequence: "stop_gained", impact: "HIGH",
        hgvsc: "c.2500C>T", hgvsp: "p.Arg834*", is_lof: true, loftee: "HC",
        proband_gt: "0/1", proband_dp: 42, proband_gq: 99, proband_ab: 0.50,
        mother_gt: "0/0", mother_dp: 40, mother_ab: 0.0, father_gt: "0/0", father_dp: 43, father_ab: 0.0,
        af_popmax: 0.0, cadd: 36.0, gerp_rs: 4.2, phylop100: 5.1, loeuf: 0.24, pli: 0.95,
        primary_inheritance: "DE_NOVO", phasing_note: "Secondary de novo candidate (lower HPO specificity)",
        exomiser_score: 0.68, acmg_points: 5, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PVS1_Strong(+4)", "PM2_Supporting(+1)"], unified_tier_id: "Class 3 (VUS)",
        genematcher_eligible: true, composite_rank_score: 0.64,
      }),
      makeBaseVariant({
        variant_id: "chr6:33409218:A>G", chrom: "chr6", pos: 33409218, ref: "A", alt: "G",
        gene: "SYNGAP1", mane_select: "NM_006772.3", consequence: "splice_region_variant", impact: "LOW",
        hgvsc: "c.1167-4A>G", proband_gt: "0/1", proband_dp: 51, proband_gq: 99, proband_ab: 0.47,
        mother_gt: "0/0", mother_dp: 48, mother_ab: 0.0, father_gt: "0/0", father_dp: 50, father_ab: 0.0,
        af_popmax: 0.0, cadd: 23.1, spliceai_max: 0.36, gerp_rs: 4.4, phylop100: 5.2, loeuf: 0.16, pli: 1.0,
        primary_inheritance: "DE_NOVO", phasing_note: "Near-splice VUS (SpliceAI=0.36)",
        exomiser_score: 0.72, hpo_matched_terms: ["HP:0001263"],
        acmg_points: 3, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)", "PP4(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.62,
        sanger_required: true, sanger_reasons: ["Splice-site VUS (SpliceAI 0.36 ≥ 0.20) — RNA-seq/RT-PCR check"],
        domain_action_tag: "rna",
      }),
      makeBaseVariant({
        variant_id: "chr20:63434120:C>T", chrom: "chr20", pos: 63434120, ref: "C", alt: "T",
        gene: "KCNQ2", mane_select: "NM_172107.4", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.638G>A", hgvsp: "p.Arg213Gln", proband_gt: "0/1", proband_dp: 57, proband_gq: 99, proband_ab: 0.49,
        mother_gt: "0/0", mother_dp: 52, mother_ab: 0.0, father_gt: "0/0", father_dp: 54, father_ab: 0.0,
        af_popmax: 0.00001, revel: 0.742, alphamissense: 0.803, cadd: 26.2, spliceai_max: 0.01,
        gerp_rs: 4.9, phylop100: 6.4, loeuf: 0.19, pli: 0.99, primary_inheritance: "DE_NOVO",
        exomiser_score: 0.71, hpo_matched_terms: ["HP:0001250"],
        acmg_points: 4, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)", "PM6(+2)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.59,
      }),
      makeBaseVariant({
        variant_id: "chr9:127676522:G>A", chrom: "chr9", pos: 127676522, ref: "G", alt: "A",
        gene: "STXBP1", mane_select: "NM_003165.6", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.874C>T", hgvsp: "p.Arg292Cys", proband_gt: "0/1", proband_dp: 49, proband_gq: 98, proband_ab: 0.46,
        mother_gt: "0/1", mother_dp: 51, mother_ab: 0.48, father_gt: "0/0", father_dp: 49, father_ab: 0.0,
        af_popmax: 0.00004, revel: 0.695, alphamissense: 0.712, cadd: 24.5, spliceai_max: 0.0,
        gerp_rs: 4.6, phylop100: 5.8, loeuf: 0.21, pli: 1.0, primary_inheritance: "AD_INHERITED",
        phasing_note: "Maternally inherited (incomplete penetrance check)",
        exomiser_score: 0.64, acmg_points: 2, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.53,
      }),
      makeBaseVariant({
        variant_id: "chrX:18602419:T>C", chrom: "chrX", pos: 18602419, ref: "T", alt: "C",
        gene: "CDKL5", mane_select: "NM_001323289.2", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.464T>C", hgvsp: "p.Leu155Pro", proband_gt: "0/1", proband_dp: 43, proband_gq: 96, proband_ab: 0.44,
        mother_gt: "0/0", mother_dp: 47, mother_ab: 0.0, father_gt: "0/0", father_dp: 44, father_ab: 0.0,
        af_popmax: 0.00002, revel: 0.661, alphamissense: 0.688, cadd: 23.8, spliceai_max: 0.02,
        gerp_rs: 4.2, phylop100: 5.0, loeuf: 0.14, pli: 0.99, primary_inheritance: "X_LINKED_DENOVO",
        exomiser_score: 0.62, acmg_points: 3, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)", "PP4(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.51,
      }),
      makeBaseVariant({
        variant_id: "chr22:31755210:C>T", chrom: "chr22", pos: 31755210, ref: "C", alt: "T",
        gene: "DEPDC5", mane_select: "NM_001242896.3", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.1501C>T", hgvsp: "p.Pro501Ser", proband_gt: "0/1", proband_dp: 53, proband_gq: 99, proband_ab: 0.51,
        mother_gt: "0/0", mother_dp: 49, mother_ab: 0.0, father_gt: "0/1", father_dp: 52, father_ab: 0.48,
        af_popmax: 0.00008, revel: 0.652, alphamissense: 0.594, cadd: 22.9, spliceai_max: 0.01,
        gerp_rs: 3.9, phylop100: 4.7, loeuf: 0.34, pli: 0.88, primary_inheritance: "AD_INHERITED",
        exomiser_score: 0.58, acmg_points: 2, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.48,
      }),
      makeBaseVariant({
        variant_id: "chr5:161862140:G>A", chrom: "chr5", pos: 161862140, ref: "G", alt: "A",
        gene: "GABRA1", mane_select: "NM_000806.6", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.965G>A", hgvsp: "p.Arg322His", proband_gt: "0/1", proband_dp: 47, proband_gq: 97, proband_ab: 0.49,
        mother_gt: "0/0", mother_dp: 44, mother_ab: 0.0, father_gt: "0/0", father_dp: 46, father_ab: 0.0,
        af_popmax: 0.00005, revel: 0.648, alphamissense: 0.571, cadd: 22.1, spliceai_max: 0.0,
        gerp_rs: 3.7, phylop100: 4.4, loeuf: 0.29, pli: 0.96, primary_inheritance: "DE_NOVO",
        exomiser_score: 0.56, acmg_points: 2, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        acmg_criteria: ["PP3_Supporting(+1)", "PM2_Supporting(+1)"],
        unified_tier_id: "Class 3 (VUS)", composite_rank_score: 0.45,
      }),
    ],
    sv_candidates: [
      { sv_id: "SV_DR_1", chrom: "chr2", start: 166010000, end: 166045000, sv_type: "DEL", size_bp: 35000, genes: ["SCN1A"], gnomad_sv_af: 0.0, annotsv_class: 5, acmg_label: "Pathogenic", sv_tier_id: "Class 5 (Pathogenic)", orthogonal_qc: "MLPA / qPCR confirmation", passed_stage7: true },
      { sv_id: "SV_DR_2", chrom: "chr16", start: 8851000, end: 8862000, sv_type: "DUP", size_bp: 11000, genes: ["PMM2"], gnomad_sv_af: 0.0002, annotsv_class: 4, acmg_label: "Likely Pathogenic", sv_tier_id: "Class 4 (Likely Pathogenic)", orthogonal_qc: "CMA / ddPCR check", passed_stage7: true },
    ],
    filtered_variants_sample: [
      makeBaseVariant({ variant_id: "chr19:13210440:G>T", gene: "CACNA1A", stage_reached: 5, proband_dp: 38, proband_ab: 0.50, filter_reasons: ["Parental mosaicism detected (Mother AB=0.067 > 0.02, AD_alt=3 > 1)"], passed_pipeline: false }),
      makeBaseVariant({ variant_id: "chr7:5982100:A>G", gene: "PMS2", stage_reached: 7, proband_dp: 32, proband_ab: 0.47, filter_reasons: ["Pseudogene SNV cluster (>3 SNVs/10bp) & read-end bias"], passed_pipeline: false }),
      makeBaseVariant({ variant_id: "chr11:66310200:A>G", gene: "ACTN3", stage_reached: 2, proband_dp: 48, proband_ab: 0.50, af_popmax: 0.042, filter_reasons: ["Common population allele (AF_popmax=0.042 >= 0.01)"], passed_pipeline: false }),
    ],
    out_of_scope_sample: [],
    gene_summary: [
      { gene: "SCN1A", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "Class 5 (Pathogenic)", max_acmg_points: 13, max_exomiser: 0.98, loeuf: 0.12, inheritance_modes: ["DE_NOVO"], origins: ["Germline"], gene_of_interest: true, rna_validated: true },
      { gene: "ARX", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "Class 4 (Likely Pathogenic)", max_acmg_points: 9, max_exomiser: 0.85, loeuf: 0.11, inheritance_modes: ["X_LINKED_REC"], origins: ["Germline"], gene_of_interest: false, rna_validated: false },
      { gene: "PMM2", variant_count: 2, best_acmg_class: "Likely Pathogenic", best_tier_id: "Class 4 (Likely Pathogenic)", max_acmg_points: 7, max_exomiser: 0.82, loeuf: 0.48, inheritance_modes: ["AR_COMP_HET"], origins: ["Germline"], gene_of_interest: false, rna_validated: false },
      { gene: "PCDH12", variant_count: 1, best_acmg_class: "VUS", best_tier_id: "Class 3 (VUS)", max_acmg_points: 5, max_exomiser: 0.68, loeuf: 0.24, inheritance_modes: ["DE_NOVO"], origins: ["Germline"], gene_of_interest: false, rna_validated: false },
      { gene: "KCNQ2", variant_count: 1, best_acmg_class: "VUS", best_tier_id: "Class 3 (VUS)", max_acmg_points: 4, max_exomiser: 0.71, loeuf: 0.19, inheritance_modes: ["DE_NOVO"], origins: ["Germline"], gene_of_interest: false, rna_validated: false },
      { gene: "ABCA4", variant_count: 1, best_acmg_class: "VUS", best_tier_id: "Class 3 (VUS)", max_acmg_points: 3, max_exomiser: 0.74, loeuf: 0.55, inheritance_modes: ["AR_COMP_HET"], origins: ["Germline"], gene_of_interest: false, rna_validated: true },
    ],
    visualizations_catalog: STANDARD_VIZ_CATALOG,
    summary_stats: {
      top_actionable_title: "SCN1A p.Arg1645*",
      top_actionable_sub: "Class 5 Pathogenic • de novo (VAF 0.48)",
      pathogenic_count: 1,
      likely_pathogenic_count: 3,
      vus_count: 8,
      germline_count: 12,
      somatic_count: 0,
      tier_1_count: 0,
      tier_2_count: 0,
      sanger_required_count: 3,
      rna_ps3_upgraded_count: 2,
    },
  },

  luad_somatic: {
    run_id: "demo_luad_somatic",
    source: "instant_demo",
    demo_key: "luad_somatic",
    backend_cohort: "somatic_wes",
    domain_id: "somatic",
    domain_display: "Domain 2 — Clinical Oncology / Somatic",
    case_title: "Lung Adenocarcinoma Tumor-Normal",
    timestamp_utc: "2026-12-29T12:00:00Z",
    mode: "singleton",
    assay_profile: "somatic_wes",
    assay_display_name: "Somatic WES (Tumor-Normal Paired)",
    assay_benchmark_summary:
      "Tumor-Normal subtraction, Mutect2 TLOD≥6.3 & GERMQ≥20, F1R2/PoN artifact filters, CHIP flagging (DNMT3A/TET2), VAF/CCF/LOH clonality, TMB/MSI/HRD signatures, Dual-Axis VICC + AMP/ASCO/CAP Tiers I–IV.",
    analysis_context: "somatic",
    active_stages: [1, 2, 3, 4, 5, 6, 7, 8],
    input_schema: "VEP",
    total_raw_variants: 31450,
    in_scope_variants_count: 22980,
    out_of_scope_count: 8470,
    out_of_scope_label: "8,470 Matched-Normal Germline Subtracted",
    prioritized_count: 8,
    sv_prioritized_count: 1,
    pedigree: { detected: false, family_id: null, proband_id: "LUAD_TUMOR_01" },
    hpo_terms: ["HP:0030078 Non-small cell lung carcinoma", "HP:0002664 Neoplasm"],
    stage_funnel: [
      { stage_number: 1, stage_name: "Mutect2 QC (TLOD, GERMQ, F1R2, PoN)", stage_enabled: true, input_count: 22980, retained_count: 1842, filtered_count: 21138, retention_pct: 8.0, cutoff_summary: "Tumor DP≥30x, Norm DP≥15x, TLOD≥6.3, GERMQ≥20, PoN/F1R2", primary_tools: "Mutect2, FilterMutectCalls" },
      { stage_number: 2, stage_name: "Germline AF & Hotspot/CHIP Tagging", stage_enabled: true, input_count: 1842, retained_count: 248, filtered_count: 1594, retention_pct: 13.5, cutoff_summary: "Paired AF<1%; COSMIC/OncoKB hotspot whitelist; CHIP flag", primary_tools: "gnomAD v4.1, COSMIC" },
      { stage_number: 3, stage_name: "MANE / OncoKB Transcript Impact", stage_enabled: true, input_count: 248, retained_count: 96, filtered_count: 152, retention_pct: 38.7, cutoff_summary: "HIGH in TSGs; MODERATE hotspots & splice-donor/ex14", primary_tools: "Ensembl VEP, OncoKB" },
      { stage_number: 4, stage_name: "In Silico & SpliceAI Scoring", stage_enabled: true, input_count: 96, retained_count: 42, filtered_count: 54, retention_pct: 43.8, cutoff_summary: "Retain somatic VUS/Tier III; REVEL/AM OP1 + SpliceAI", primary_tools: "REVEL, AlphaMissense, SpliceAI" },
      { stage_number: 5, stage_name: "VAF / CCF Clonality & 2-Hit LOH", stage_enabled: true, input_count: 42, retained_count: 21, filtered_count: 21, retention_pct: 50.0, cutoff_summary: "Purity=78% diploid CCF model; TSG LOH detection", primary_tools: "PyClone / PureCN" },
      { stage_number: 6, stage_name: "VICC + AMP/ASCO/CAP Tiers I–IV", stage_enabled: true, input_count: 21, retained_count: 11, filtered_count: 10, retention_pct: 52.4, cutoff_summary: "OncoKB / CIViC therapeutic matching; Tier IV drop", primary_tools: "OncoKB, CIViC, VICC" },
      { stage_number: 7, stage_name: "SV/CNV & Orthogonal ddPCR QC", stage_enabled: true, input_count: 11, retained_count: 8, filtered_count: 3, retention_pct: 72.7, cutoff_summary: "Low-VAF (<10%) ddPCR routing & CHIP separation", primary_tools: "AnnotSV, IGV" },
      { stage_number: 8, stage_name: "Signatures (TMB / MSI / HRD)", stage_enabled: true, input_count: 8, retained_count: 8, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "TMB 14.2 mut/Mb • MSS • HRD-Low (GIS 18)", primary_tools: "SigProfiler, MSIsensor" },
    ],
    candidates: [
      makeBaseVariant({
        variant_id: "chr7:55191822:T>G", chrom: "chr7", pos: 55191822, ref: "T", alt: "G", rsid: "rs121434568",
        variant_origin: "Somatic", gene: "EGFR", mane_select: "NM_005228.5", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.2573T>G", hgvsp: "p.Leu858Arg", tumor_vaf: 0.342, normal_vaf: 0.0, normal_dp: 120,
        proband_gt: "0/1", proband_dp: 184, proband_ab: 0.342, proband_alt_reads: 63, tlod: 94.6, germq: 68.0,
        af_popmax: 0.0, revel: 0.942, alphamissense: 0.991, cadd: 33.0, spliceai_max: 0.0, phylop100: 7.8, loeuf: 0.18,
        oncokb_level: "1", somatic_hotspot: true, cosmic_id: "COSV51765161", pm1_domain: "Tyrosine_kinase_domain",
        ccf_estimate: 0.88, clonality_label: "Clonal (Truncal)", primary_inheritance: "SOMATIC_PAIRED_CLONAL",
        phasing_note: "Tumor VAF 34.2% | CCF 0.88 (Clonal/Truncal)",
        exomiser_score: 0.97, acmg_points: 12, acmg_class: "Pathogenic", acmg_tier_id: "Class 5 (Pathogenic)",
        acmg_posterior_prob: ">99%", acmg_criteria: ["OS1(+4)", "OS3(+4)", "OM1(+2)", "OP1(+1)", "OP4(+1)"],
        somatic_tier_id: "Tier IA", somatic_oncogenicity: "Oncogenic", vicc_criteria: ["OS1", "OS3", "OM1", "OP1"],
        unified_tier_id: "Tier IA (FDA-Approved)", biomarker_note: "Osimertinib — FDA-Approved 1L Sensitizing EGFR Driver",
        gene_of_interest_match: true, composite_rank_score: 0.99,
      }),
      makeBaseVariant({
        variant_id: "chr7:116412044:G>A", chrom: "chr7", pos: 116412044, ref: "G", alt: "A",
        variant_origin: "Somatic", gene: "MET", mane_select: "NM_000245.4", consequence: "splice_donor_variant", impact: "HIGH",
        hgvsc: "c.3028+1G>A", hgvsp: "p.Exon14_skip", is_lof: true, tumor_vaf: 0.285, normal_vaf: 0.0, normal_dp: 108,
        proband_dp: 146, proband_ab: 0.285, tlod: 68.2, germq: 54.0,
        af_popmax: 0.0, cadd: 34.0, spliceai_max: 0.94, phylop100: 7.4, loeuf: 0.31,
        oncokb_level: "1", somatic_hotspot: true, cosmic_id: "COSV51203122",
        ccf_estimate: 0.73, clonality_label: "Clonal / Major", primary_inheritance: "SOMATIC_PAIRED_CLONAL",
        phasing_note: "Tumor VAF 28.5% | CCF 0.73 | Exon 14 skipping",
        exomiser_score: 0.92, acmg_points: 10, acmg_class: "Pathogenic", acmg_tier_id: "Class 5 (Pathogenic)",
        somatic_tier_id: "Tier IA", somatic_oncogenicity: "Oncogenic", vicc_criteria: ["OVS1", "OS3"],
        unified_tier_id: "Tier IA (FDA-Approved)", biomarker_note: "Capmatinib / Tepotinib (MET ex14 skipping)",
        sanger_required: true, sanger_reasons: ["Splice-site alteration (SpliceAI 0.94 ≥ 0.20) — confirm exon skipping by Targeted RNA-seq"],
        composite_rank_score: 0.94, domain_action_tag: "rna",
      }),
      makeBaseVariant({
        variant_id: "chr7:55181378:C>T", chrom: "chr7", pos: 55181378, ref: "C", alt: "T", rsid: "rs121434569",
        variant_origin: "Somatic", gene: "EGFR", mane_select: "NM_005228.5", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.2369C>T", hgvsp: "p.Thr790Met", tumor_vaf: 0.048, normal_vaf: 0.0, normal_dp: 122,
        proband_dp: 290, proband_ab: 0.048, proband_alt_reads: 14, tlod: 19.4, germq: 49.0,
        af_popmax: 0.0, revel: 0.871, alphamissense: 0.918, cadd: 28.6, spliceai_max: 0.0, phylop100: 6.9, loeuf: 0.18,
        oncokb_level: "1", somatic_hotspot: true, cosmic_id: "COSV51765164",
        ccf_estimate: 0.12, clonality_label: "Subclonal", primary_inheritance: "SOMATIC_PAIRED_SUBCLONAL",
        phasing_note: "Low-VAF 4.8% (290x ultra-deep) | CCF 0.12 (Subclonal resistance)",
        exomiser_score: 0.90, acmg_points: 9, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        somatic_tier_id: "Tier IA", somatic_oncogenicity: "Oncogenic", vicc_criteria: ["OS1", "OM1", "OP1"],
        unified_tier_id: "Tier IA (Resistance)", biomarker_note: "Low-VAF resistance subclone — Osimertinib retained efficacy",
        sanger_required: true, sanger_reasons: ["Low-VAF somatic (<10%: 4.8%) — ddPCR orthogonal validation & MTB review"],
        composite_rank_score: 0.91, domain_action_tag: "ddpcr",
      }),
      makeBaseVariant({
        variant_id: "chr17:7674220:C>T", chrom: "chr17", pos: 7674220, ref: "C", alt: "T", rsid: "rs28934576",
        variant_origin: "Somatic", gene: "TP53", mane_select: "NM_000546.6", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.743G>A", hgvsp: "p.Arg248Gln", tumor_vaf: 0.640, normal_vaf: 0.0, normal_dp: 108,
        proband_dp: 135, proband_ab: 0.640, tlod: 95.0, germq: 72.0, loh_flag: true,
        af_popmax: 0.00001, revel: 0.961, alphamissense: 0.993, cadd: 34.0, phylop100: 8.4, loeuf: 0.28,
        somatic_hotspot: true, cosmic_id: "COSV52661038", pm1_domain: "DNA_binding_domain",
        ccf_estimate: 1.0, clonality_label: "Clonal (Truncal)", primary_inheritance: "SOMATIC_PAIRED_CLONAL",
        phasing_note: "Tumor VAF 64.0% | CCF 1.00 | 2-Hit TSG LOH",
        exomiser_score: 0.87, acmg_points: 10, acmg_class: "Pathogenic", acmg_tier_id: "Class 5 (Pathogenic)",
        somatic_tier_id: "Tier IID", somatic_oncogenicity: "Oncogenic", vicc_criteria: ["OS1", "OS3", "OM1"],
        unified_tier_id: "Tier IID (Prognostic)", biomarker_note: "Co-mutation / prognostic marker with LOH",
        composite_rank_score: 0.83,
      }),
      makeBaseVariant({
        variant_id: "chr3:178952085:A>G", chrom: "chr3", pos: 178952085, ref: "A", alt: "G", rsid: "rs121913279",
        variant_origin: "Somatic", gene: "PIK3CA", mane_select: "NM_006218.4", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.3140A>G", hgvsp: "p.His1047Arg", tumor_vaf: 0.142, normal_vaf: 0.0, normal_dp: 112,
        proband_dp: 150, proband_ab: 0.142, tlod: 31.0, germq: 48.0,
        af_popmax: 0.0, revel: 0.885, alphamissense: 0.940, cadd: 29.5, phylop100: 7.2, loeuf: 0.21,
        oncokb_level: "3A", somatic_hotspot: true, cosmic_id: "COSV55873195",
        ccf_estimate: 0.36, clonality_label: "Subclonal", primary_inheritance: "SOMATIC_PAIRED_SUBCLONAL",
        phasing_note: "Tumor VAF 14.2% | CCF 0.36 (Subclonal)",
        exomiser_score: 0.84, acmg_points: 8, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        somatic_tier_id: "Tier IIC", somatic_oncogenicity: "Oncogenic", vicc_criteria: ["OS1", "OM1", "OP1"],
        unified_tier_id: "Tier IIC (Investigational)", biomarker_note: "PI3K inhibitor basket trial eligibility",
        composite_rank_score: 0.78,
      }),
      makeBaseVariant({
        variant_id: "chr19:1207021:C>T", chrom: "chr19", pos: 1207021, ref: "C", alt: "T",
        variant_origin: "Somatic", gene: "STK11", mane_select: "NM_000455.5", consequence: "stop_gained", impact: "HIGH",
        hgvsc: "c.109C>T", hgvsp: "p.Gln37*", is_lof: true, tumor_vaf: 0.228, normal_vaf: 0.0, normal_dp: 94,
        proband_dp: 118, proband_ab: 0.228, tlod: 44.1, germq: 52.0,
        af_popmax: 0.0, cadd: 37.0, phylop100: 7.1, loeuf: 0.23,
        ccf_estimate: 0.58, clonality_label: "Subclonal", primary_inheritance: "SOMATIC_PAIRED_SUBCLONAL",
        exomiser_score: 0.74, acmg_points: 7, acmg_class: "Likely Pathogenic", acmg_tier_id: "Class 4 (Likely Pathogenic)",
        somatic_tier_id: "Tier IID", somatic_oncogenicity: "Likely Oncogenic", vicc_criteria: ["OVS1", "OP4"],
        unified_tier_id: "Tier IID (Immune Mod)", biomarker_note: "Associated with blunted ICI monotherapy response",
        composite_rank_score: 0.72,
      }),
      makeBaseVariant({
        variant_id: "chr19:10491442:G>A", chrom: "chr19", pos: 10491442, ref: "G", alt: "A",
        variant_origin: "Somatic", gene: "KEAP1", mane_select: "NM_012289.4", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.958C>T", hgvsp: "p.Arg320Trp", tumor_vaf: 0.165, normal_vaf: 0.0, normal_dp: 101,
        proband_dp: 124, proband_ab: 0.165, tlod: 28.4, germq: 44.0,
        af_popmax: 0.00001, revel: 0.710, alphamissense: 0.764, cadd: 25.2, phylop100: 6.1, loeuf: 0.36,
        ccf_estimate: 0.42, clonality_label: "Subclonal", primary_inheritance: "SOMATIC_PAIRED_SUBCLONAL",
        exomiser_score: 0.61, acmg_points: 2, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        somatic_tier_id: "Tier III", somatic_oncogenicity: "VUS",
        unified_tier_id: "Tier III (VUS)", biomarker_note: "Oxidative stress pathway — monitor in trial",
        composite_rank_score: 0.56,
      }),
      makeBaseVariant({
        variant_id: "chr2:25234373:C>T", chrom: "chr2", pos: 25234373, ref: "C", alt: "T", rsid: "rs147001633",
        variant_origin: "Somatic", gene: "DNMT3A", mane_select: "NM_022552.5", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.2644C>T", hgvsp: "p.Arg882His", tumor_vaf: 0.021, normal_vaf: 0.012, normal_dp: 120,
        proband_dp: 242, proband_ab: 0.021, proband_alt_reads: 5, tlod: 8.4, germq: 26.0, chip_flag: true,
        af_popmax: 0.00019, revel: 0.892, alphamissense: 0.961, cadd: 31.0, phylop100: 7.9, loeuf: 0.14,
        ccf_estimate: 0.05, clonality_label: "CHIP Artifact?", primary_inheritance: "SOMATIC_CHIP_FLAG",
        phasing_note: "VAF 2.1% (Tumor) vs 1.2% (Normal WBC) — Clonal Hematopoiesis Artifact",
        exomiser_score: 0.42, acmg_points: 1, acmg_class: "VUS", acmg_tier_id: "Class 3 (VUS)",
        somatic_tier_id: "Tier III", somatic_oncogenicity: "CHIP Warning",
        unified_tier_id: "Tier III (CHIP Flag)", biomarker_note: "DO NOT report as solid-tumor driver without WBC confirmation",
        sanger_required: true, sanger_reasons: ["Low-VAF somatic (<10%: 2.1%) + CHIP gene (DNMT3A) — ddPCR / hematologic correlation & MTB review"],
        composite_rank_score: 0.44, domain_action_tag: "ddpcr",
      }),
    ],
    sv_candidates: [
      { sv_id: "SV_LUAD_1", chrom: "chr7", start: 55086700, end: 55275031, sv_type: "AMP", size_bp: 188331, genes: ["EGFR"], gnomad_sv_af: 0.0, annotsv_class: 4, acmg_label: "Likely Pathogenic", sv_tier_id: "Tier IIC (Copy Gain)", orthogonal_qc: "FISH / Optical Genome Mapping", passed_stage7: true },
    ],
    filtered_variants_sample: [
      makeBaseVariant({ variant_id: "chr12:25245350:C>T", variant_origin: "Somatic", gene: "KRAS", stage_reached: 1, proband_dp: 90, proband_ab: 0.07, filter_reasons: ["Read-orientation FFPE / 8-oxoG artifact (F1R2_BIAS)"], passed_pipeline: false }),
      makeBaseVariant({ variant_id: "chr1:11796321:G>A", variant_origin: "Germline", gene: "MTHFR", stage_reached: 0, proband_dp: 145, proband_ab: 0.50, af_popmax: 0.312, filter_reasons: ["Matched-normal germline variant subtracted pre-Stage 1"], passed_pipeline: false }),
    ],
    out_of_scope_sample: [],
    gene_summary: [
      { gene: "EGFR", variant_count: 2, best_acmg_class: "Pathogenic", best_tier_id: "Tier IA", max_acmg_points: 12, max_exomiser: 0.97, loeuf: 0.18, inheritance_modes: ["SOMATIC_PAIRED_CLONAL", "SOMATIC_PAIRED_SUBCLONAL"], origins: ["Somatic"], gene_of_interest: true, rna_validated: false },
      { gene: "MET", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "Tier IA", max_acmg_points: 10, max_exomiser: 0.92, loeuf: 0.31, inheritance_modes: ["SOMATIC_PAIRED_CLONAL"], origins: ["Somatic"], gene_of_interest: false, rna_validated: false },
      { gene: "TP53", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "Tier IID", max_acmg_points: 10, max_exomiser: 0.87, loeuf: 0.28, inheritance_modes: ["SOMATIC_PAIRED_CLONAL"], origins: ["Somatic"], gene_of_interest: false, rna_validated: false },
      { gene: "PIK3CA", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "Tier IIC", max_acmg_points: 8, max_exomiser: 0.84, loeuf: 0.21, inheritance_modes: ["SOMATIC_PAIRED_SUBCLONAL"], origins: ["Somatic"], gene_of_interest: false, rna_validated: false },
      { gene: "DNMT3A", variant_count: 1, best_acmg_class: "VUS", best_tier_id: "Tier III (CHIP)", max_acmg_points: 1, max_exomiser: 0.42, loeuf: 0.14, inheritance_modes: ["SOMATIC_CHIP_FLAG"], origins: ["Somatic"], gene_of_interest: false, rna_validated: false },
    ],
    visualizations_catalog: STANDARD_VIZ_CATALOG,
    summary_stats: {
      top_actionable_title: "EGFR p.Leu858Arg",
      top_actionable_sub: "Tier I-A • Osimertinib • CCF 0.88",
      pathogenic_count: 3,
      likely_pathogenic_count: 3,
      vus_count: 2,
      germline_count: 0,
      somatic_count: 8,
      tier_1_count: 3,
      tier_2_count: 3,
      sanger_required_count: 3,
      rna_ps3_upgraded_count: 0,
      somatic_signatures: {
        somatic_driver_burden: 8,
        tmb_mut_per_mb: 14.2,
        tmb_status: "TMB-High (14.2 mut/Mb)",
        msi_status: "MSS (Microsatellite Stable)",
        hrd_status: "HRD-Low (GIS 18)",
        chip_flagged_genes: ["DNMT3A (p.Arg882His, VAF 2.1%)"],
      },
    },
  },

  mtb_isolate: {
    run_id: "demo_mtb_isolate",
    source: "instant_demo",
    demo_key: "mtb_isolate",
    backend_cohort: null,
    domain_id: "pathogen",
    domain_display: "Domain 3 — Pathogens & Infectious Disease",
    case_title: "Mycobacterium tuberculosis Clinical Isolate",
    timestamp_utc: "2026-12-29T12:00:00Z",
    mode: "singleton",
    assay_profile: "pathogen_wgs",
    assay_display_name: "Microbial WGS (H37Rv Reference)",
    assay_benchmark_summary:
      "Antimicrobial Resistance (AMR) SNP/gene profiling (CARD / ResFinder / WHO Catalogue v2), Virulence & Lineage Serotyping markers, plus Intra-Host Minor Variant detection (VAF < 50% emerging resistance).",
    analysis_context: "pathogen",
    active_stages: [1, 2, 3, 4, 5, 6, 7, 8],
    input_schema: "VEP",
    total_raw_variants: 4180,
    in_scope_variants_count: 4180,
    out_of_scope_count: 0,
    out_of_scope_label: null,
    prioritized_count: 6,
    sv_prioritized_count: 0,
    pedigree: { detected: false, family_id: null, proband_id: "MTB_ISO_2026_09" },
    hpo_terms: ["Suspected Pulmonary TB", "WHO High-Burden MDR Screening"],
    stage_funnel: [
      { stage_number: 1, stage_name: "Microbial WGS QC & Contamination", stage_enabled: true, input_count: 4180, retained_count: 3490, filtered_count: 690, retention_pct: 83.5, cutoff_summary: "DP≥20x, MQ≥40, PPE/PE-PGRS repetitive mask", primary_tools: "BWA-MEM2, Kraken2" },
      { stage_number: 2, stage_name: "Lineage SNP Subtraction", stage_enabled: true, input_count: 3490, retained_count: 284, filtered_count: 3206, retention_pct: 8.1, cutoff_summary: "Filter neutral phylogeographic lineage polymorphisms", primary_tools: "TB-Profiler, Coll-2014" },
      { stage_number: 3, stage_name: "Coding / Promoter Consequence", stage_enabled: true, input_count: 284, retained_count: 94, filtered_count: 190, retention_pct: 33.1, cutoff_summary: "Nonsynonymous, frameshift, stop-gain & AMR promoters", primary_tools: "snpEff, H37Rv GFF3" },
      { stage_number: 4, stage_name: "AMR Database Match (CARD / ResFinder)", stage_enabled: true, input_count: 94, retained_count: 18, filtered_count: 76, retention_pct: 19.1, cutoff_summary: "CARD ARO / WHO Catalogue v2 / ResFinder match", primary_tools: "CARD RGI, ResFinder" },
      { stage_number: 5, stage_name: "Intra-Host Heteroresistance (VAF)", stage_enabled: true, input_count: 18, retained_count: 9, filtered_count: 9, retention_pct: 50.0, cutoff_summary: "Fixed (VAF≥80%) + Minor subpopulation (5%≤VAF<50%)", primary_tools: "LoFreq, BCFtools" },
      { stage_number: 6, stage_name: "MDR/XDR & Virulence Stratification", stage_enabled: true, input_count: 9, retained_count: 6, filtered_count: 3, retention_pct: 66.7, cutoff_summary: "High-confidence Group 1/2 AMR + RD105 virulence", primary_tools: "WHO v2, VFDB" },
      { stage_number: 7, stage_name: "Repeat/Paralog Visual QC", stage_enabled: true, input_count: 6, retained_count: 6, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "Confirm clean read support on minor FQ clone", primary_tools: "IGV, Samtools" },
      { stage_number: 8, stage_name: "Clinical DST & Isolation Routing", stage_enabled: true, input_count: 6, retained_count: 6, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "Flag MDR-TB & airborne isolation + DST confirmation", primary_tools: "Phase 3 Action Engine" },
    ],
    candidates: [
      makeBaseVariant({
        variant_id: "NC_000962.3:761155:C>T", chrom: "NC_000962.3", pos: 761155, ref: "C", alt: "T",
        variant_origin: "Pathogen AMR", gene: "rpoB", mane_select: "Rv0667", consequence: "missense_variant", impact: "HIGH",
        hgvsc: "c.1349C>T", hgvsp: "p.Ser450Leu", proband_gt: "1/1", proband_dp: 112, proband_ab: 0.96, proband_alt_reads: 108,
        tumor_vaf: 0.96, af_popmax: 0.0, cadd: 30.2, phylop100: 7.4,
        primary_inheritance: "FIXED_AMR (VAF 96%)", phasing_note: "RRDR hotspot • Fixed clonal mutation",
        exomiser_score: 0.98, acmg_points: 12, acmg_class: "Pathogenic", acmg_tier_id: "Resistant (WHO Grp 1)",
        acmg_posterior_prob: ">99%", acmg_criteria: ["WHO_Grp1", "CARD:ARO:3004443", "VAF_96%"],
        unified_tier_id: "MDR-TB: RIF-R", biomarker_note: "Rifampicin Resistance (High Confidence)",
        drug_class: "Rifampicin", resistance_profile: "Resistant (Fixed)", card_aro: "ARO:3004443",
        composite_rank_score: 0.99, sanger_required: true, sanger_reasons: ["Confirm with Phenotypic DST (MGIT 960) & airborne isolation"],
        domain_action_tag: "dst",
      }),
      makeBaseVariant({
        variant_id: "NC_000962.3:2155168:C>G", chrom: "NC_000962.3", pos: 2155168, ref: "C", alt: "G",
        variant_origin: "Pathogen AMR", gene: "katG", mane_select: "Rv1908c", consequence: "missense_variant", impact: "HIGH",
        hgvsc: "c.944G>C", hgvsp: "p.Ser315Thr", proband_gt: "1/1", proband_dp: 105, proband_ab: 0.98, proband_alt_reads: 103,
        tumor_vaf: 0.98, af_popmax: 0.0, cadd: 29.8, phylop100: 7.1,
        primary_inheritance: "FIXED_AMR (VAF 98%)", phasing_note: "Defines MDR-TB with rpoB p.Ser450Leu",
        exomiser_score: 0.97, acmg_points: 12, acmg_class: "Pathogenic", acmg_tier_id: "Resistant (WHO Grp 1)",
        acmg_posterior_prob: ">99%", acmg_criteria: ["WHO_Grp1", "CARD:ARO:3003953", "VAF_98%"],
        unified_tier_id: "MDR-TB: INH-R", biomarker_note: "Isoniazid High-Level Resistance (MDR-TB Profile)",
        drug_class: "Isoniazid", resistance_profile: "Resistant (Fixed)", card_aro: "ARO:3003953",
        composite_rank_score: 0.97, sanger_required: true, sanger_reasons: ["MDR-TB profile — escalate to Phenotypic DST & MDR regimen"],
        domain_action_tag: "dst",
      }),
      makeBaseVariant({
        variant_id: "NC_000962.3:7582:A>G", chrom: "NC_000962.3", pos: 7582, ref: "A", alt: "G",
        variant_origin: "Pathogen AMR", gene: "gyrA", mane_select: "Rv0006", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.281A>G", hgvsp: "p.Asp94Gly", proband_gt: "0/1", proband_dp: 98, proband_ab: 0.12, proband_alt_reads: 12,
        tumor_vaf: 0.12, af_popmax: 0.0, cadd: 27.6, phylop100: 6.8,
        primary_inheritance: "INTRA_HOST_MINOR (VAF 12%)", phasing_note: "Emerging subpopulation (VAF < 50%) • Pre-XDR alert!",
        exomiser_score: 0.93, acmg_points: 9, acmg_class: "Likely Pathogenic", acmg_tier_id: "Minor Subclone (Pre-XDR)",
        acmg_posterior_prob: "90%–99%", acmg_criteria: ["WHO_Grp1_Minor", "VAF_12%_<50%", "CARD:ARO:3003922"],
        unified_tier_id: "Pre-XDR Alert: FQ-R", biomarker_note: "Emerging Fluoroquinolone resistance subpopulation (VAF 12%)",
        drug_class: "Fluoroquinolones (Moxifloxacin / Levofloxacin)", resistance_profile: "Emerging Minor Subclone (12%)", card_aro: "ARO:3003922",
        composite_rank_score: 0.92, sanger_required: true, sanger_reasons: ["Intra-host heteroresistance (VAF 12%) — targeted deep-seq / phenotypic DST"],
        domain_action_tag: "dst",
      }),
      makeBaseVariant({
        variant_id: "NC_000962.3:4247429:A>G", chrom: "NC_000962.3", pos: 4247429, ref: "A", alt: "G",
        variant_origin: "Pathogen AMR", gene: "embB", mane_select: "Rv3795", consequence: "missense_variant", impact: "MODERATE",
        hgvsc: "c.916A>G", hgvsp: "p.Met306Val", proband_gt: "1/1", proband_dp: 92, proband_ab: 0.94,
        tumor_vaf: 0.94, af_popmax: 0.0, cadd: 24.4, phylop100: 5.9,
        primary_inheritance: "FIXED_AMR (VAF 94%)", exomiser_score: 0.78, acmg_points: 8,
        acmg_class: "Likely Pathogenic", acmg_tier_id: "Resistant (WHO Grp 1)",
        acmg_criteria: ["WHO_Grp1", "ResFinder:embB"], unified_tier_id: "EMB-R",
        biomarker_note: "Ethambutol Resistance", drug_class: "Ethambutol", resistance_profile: "Resistant (Fixed)",
        composite_rank_score: 0.79, domain_action_tag: "dst",
      }),
      makeBaseVariant({
        variant_id: "NC_000962.3:1673425:C>T", chrom: "NC_000962.3", pos: 1673425, ref: "C", alt: "T",
        variant_origin: "Pathogen AMR", gene: "fabG1 (inhA)", mane_select: "Rv1483", consequence: "upstream_gene_variant", impact: "MODIFIER",
        hgvsc: "c.-15C>T", hgvsp: "promoter", proband_gt: "1/1", proband_dp: 101, proband_ab: 0.95,
        tumor_vaf: 0.95, af_popmax: 0.0, spliceai_max: 0.0, cadd: 19.8,
        primary_inheritance: "FIXED_AMR (VAF 95%)", exomiser_score: 0.74, acmg_points: 6,
        acmg_class: "Likely Pathogenic", acmg_tier_id: "Low-Level INH / ETH",
        acmg_criteria: ["WHO_Grp1", "Promoter_UpReg"], unified_tier_id: "ETH / INH-R",
        biomarker_note: "Ethionamide cross-resistance / low-level INH boost", drug_class: "Ethionamide / Isoniazid",
        composite_rank_score: 0.71, domain_action_tag: "dst",
      }),
      makeBaseVariant({
        variant_id: "NC_000962.3:1834177:G>A", chrom: "NC_000962.3", pos: 1834177, ref: "G", alt: "A",
        variant_origin: "Virulence / Lineage", gene: "RD105 / esxA", mane_select: "Lineage 2", consequence: "lineage_marker", impact: "MODERATE",
        hgvsc: "Beijing_Marker", hgvsp: "Lineage 2.2.1", proband_gt: "1/1", proband_dp: 118, proband_ab: 0.99,
        tumor_vaf: 0.99, af_popmax: 0.0,
        primary_inheritance: "LINEAGE_TYPING (99%)", exomiser_score: 0.65, acmg_points: 2,
        acmg_class: "VUS", acmg_tier_id: "Virulence / Serotype",
        acmg_criteria: ["Lineage_2_Beijing", "High_Transmissibility"], unified_tier_id: "Lineage 2 (Beijing)",
        biomarker_note: "Associated with heightened virulence & MDR transmission risk",
        composite_rank_score: 0.58,
      }),
    ],
    sv_candidates: [],
    filtered_variants_sample: [
      makeBaseVariant({ variant_id: "NC_000962.3:392412:G>A", variant_origin: "Pathogen AMR", gene: "PPE18", stage_reached: 1, proband_dp: 9, proband_ab: 0.22, filter_reasons: ["Repetitive PE/PPE gene family masked (low mapping reliability)"], passed_pipeline: false }),
      makeBaseVariant({ variant_id: "NC_000962.3:931123:T>C", variant_origin: "Virulence / Lineage", gene: "gyrA", stage_reached: 2, proband_dp: 102, proband_ab: 0.99, filter_reasons: ["Neutral Ser95Thr phylogenetic polymorphism (susceptible)"], passed_pipeline: false }),
    ],
    out_of_scope_sample: [],
    gene_summary: [
      { gene: "rpoB", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "RIF-R (96%)", max_acmg_points: 12, max_exomiser: 0.98, loeuf: null, inheritance_modes: ["FIXED_AMR"], origins: ["Pathogen AMR"], gene_of_interest: true, rna_validated: false },
      { gene: "katG", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "INH-R (98%)", max_acmg_points: 12, max_exomiser: 0.97, loeuf: null, inheritance_modes: ["FIXED_AMR"], origins: ["Pathogen AMR"], gene_of_interest: true, rna_validated: false },
      { gene: "gyrA", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "FQ Minor (12%)", max_acmg_points: 9, max_exomiser: 0.93, loeuf: null, inheritance_modes: ["INTRA_HOST_MINOR"], origins: ["Pathogen AMR"], gene_of_interest: true, rna_validated: false },
      { gene: "embB", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "EMB-R (94%)", max_acmg_points: 8, max_exomiser: 0.78, loeuf: null, inheritance_modes: ["FIXED_AMR"], origins: ["Pathogen AMR"], gene_of_interest: false, rna_validated: false },
    ],
    visualizations_catalog: STANDARD_VIZ_CATALOG,
    summary_stats: {
      top_actionable_title: "MDR-TB (rpoB + katG)",
      top_actionable_sub: "RIF-R 96% • INH-R 98% • gyrA minor 12%",
      pathogenic_count: 2,
      likely_pathogenic_count: 3,
      vus_count: 1,
      germline_count: 0,
      somatic_count: 0,
      tier_1_count: 3,
      tier_2_count: 2,
      sanger_required_count: 5,
      rna_ps3_upgraded_count: 0,
      pathogen_summary: {
        species: "Mycobacterium tuberculosis (H37Rv)",
        lineage: "Lineage 2.2.1 (Beijing / RD105)",
        resistance_profile: "MDR-TB (RIF + INH) + Emerging FQ Minor Subclone (12%)",
      },
    },
  },

  cardiometabolic_cohort: {
    run_id: "demo_cardiometabolic_cohort",
    source: "instant_demo",
    demo_key: "cardiometabolic_cohort",
    backend_cohort: null,
    domain_id: "cohort",
    domain_display: "Domain 4 — Cohort & Population Discovery",
    case_title: "Cardiometabolic Cohort (n = 1,250)",
    timestamp_utc: "2026-12-29T12:00:00Z",
    mode: "singleton",
    assay_profile: "cohort_discovery",
    assay_display_name: "Cohort Discovery (n = 1,250 • SKAT-O / PRS)",
    assay_benchmark_summary:
      "Rare-variant gene burden enrichment (SKAT-O / Firth logistic burden), Polygenic Risk Score (PRS) percentile calibration, and population stratification QC (PC1–PC4, λ_GC = 1.03).",
    analysis_context: "cohort",
    active_stages: [1, 2, 3, 4, 5, 6, 7, 8],
    input_schema: "VEP",
    total_raw_variants: 186420,
    in_scope_variants_count: 186420,
    out_of_scope_count: 0,
    out_of_scope_label: null,
    prioritized_count: 9,
    sv_prioritized_count: 0,
    pedigree: { detected: false, family_id: "COHORT_CMD_1250", proband_id: "n=1,250 (610 Cases / 640 Controls)" },
    hpo_terms: ["Hypercholesterolemia", "Premature Coronary Artery Disease", "Elevated LDL-C"],
    stage_funnel: [
      { stage_number: 1, stage_name: "Sample & Site Call-Rate QC", stage_enabled: true, input_count: 186420, retained_count: 152880, filtered_count: 33540, retention_pct: 82.0, cutoff_summary: "Call rate ≥98%, HWE p>1e-6, relatedness KING<0.088", primary_tools: "PLINK2, Hail" },
      { stage_number: 2, stage_name: "Ultra-Rare Masking (AF < 0.1%)", stage_enabled: true, input_count: 152880, retained_count: 24610, filtered_count: 128270, retention_pct: 16.1, cutoff_summary: "gnomAD v4.1 AF_popmax < 0.001 for burden masks", primary_tools: "gnomAD v4.1, bcftools" },
      { stage_number: 3, stage_name: "pLoF & Damaging Missense Masks", stage_enabled: true, input_count: 24610, retained_count: 7420, filtered_count: 17190, retention_pct: 30.2, cutoff_summary: "MANE LOFTEE=HC + REVEL≥0.773 / SpliceAI≥0.20", primary_tools: "VEP, LOFTEE" },
      { stage_number: 4, stage_name: "PCA Stratification (PC1–PC4)", stage_enabled: true, input_count: 7420, retained_count: 7420, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "Ancestry covariates PC1–PC4 • λ_GC = 1.03 (Pass)", primary_tools: "PCA / FlashPCA2" },
      { stage_number: 5, stage_name: "Gene Burden & SKAT-O Testing", stage_enabled: true, input_count: 7420, retained_count: 184, filtered_count: 7236, retention_pct: 2.5, cutoff_summary: "18,412 genes tested • Firth-corrected OR", primary_tools: "SAIGE-GENE+, SKAT-O" },
      { stage_number: 6, stage_name: "PRS Percentile Estimation", stage_enabled: true, input_count: 184, retained_count: 18, filtered_count: 166, retention_pct: 9.8, cutoff_summary: "LDL-C PRS PGS000018 • 96th percentile (+2.14 SD)", primary_tools: "PRS-CS, PLINK2" },
      { stage_number: 7, stage_name: "Exome-Wide Significance & Replication", stage_enabled: true, input_count: 18, retained_count: 9, filtered_count: 9, retention_pct: 50.0, cutoff_summary: "Exome sig p<2.5e-6 or suggestive p<5e-4 + PRS", primary_tools: "REGENIE, Meta-QC" },
      { stage_number: 8, stage_name: "Clinical Cascade & Risk Action", stage_enabled: true, input_count: 9, retained_count: 9, filtered_count: 0, retention_pct: 100.0, cutoff_summary: "Lipidology cascade & PRS-guided prevention", primary_tools: "Phase 3 Action Engine" },
    ],
    candidates: [
      makeBaseVariant({
        variant_id: "chr19:11089432:LDLR_pLoF_BURDEN", chrom: "chr19", pos: 11089432, ref: "BURDEN", alt: "pLoF",
        variant_origin: "Gene Burden", gene: "LDLR", mane_select: "NM_000527.5", consequence: "rare_lof_burden_mask", impact: "HIGH",
        hgvsc: "19 distinct pLoF alleles", hgvsp: "SKAT-O p = 2.4e-8 | OR = 4.6", is_lof: true,
        proband_gt: "34/1,250", proband_dp: 54, proband_ab: 0.49, af_popmax: 0.00018, loeuf: 0.24,
        primary_inheritance: "SKAT-O BURDEN (EXOME-SIG)", phasing_note: "28 Cases / 6 Controls • 95% CI: 2.8–7.5",
        exomiser_score: 0.99, acmg_points: 11, acmg_class: "Pathogenic", acmg_tier_id: "Exome-Wide Sig (p=2.4e-8)",
        acmg_posterior_prob: ">99%", acmg_criteria: ["SKAT-O:2.4e-8", "OR=4.6", "PC1-4_Adjusted"],
        unified_tier_id: "Risk Locus (OR 4.6)", biomarker_note: "Familial Hypercholesterolemia / Premature CAD enrichment",
        p_value: "2.4e-8", odds_ratio: 4.6, carriers: "34 / 1,250",
        gene_of_interest_match: true, composite_rank_score: 0.99, domain_action_tag: "cohort",
      }),
      makeBaseVariant({
        variant_id: "PRS:PGS000018:LDL-C", chrom: "Genome-Wide", pos: 0, ref: "1.1M SNPs", alt: "PRS",
        variant_origin: "Polygenic Score", gene: "LDL-C PRS", mane_select: "PGS000018", consequence: "polygenic_risk_score", impact: "HIGH",
        hgvsc: "Top 4% tail risk", hgvsp: "96th Percentile (+2.14 SD)", proband_gt: "High Risk", proband_dp: 0, proband_ab: null,
        af_popmax: 0.04, primary_inheritance: "HIGH PRS (96th PCTL)", phasing_note: "Ancestry-adjusted (PC1–PC4) • OR = 3.1 vs median decile",
        exomiser_score: 0.95, acmg_points: 9, acmg_class: "Likely Pathogenic", acmg_tier_id: "High PRS (96th %ile)",
        acmg_posterior_prob: "High Tail Risk", acmg_criteria: ["96th_Percentile", "Z=+2.14", "OR=3.1"],
        unified_tier_id: "PRS 96th %ile", biomarker_note: "High LDL-C polygenic risk — additive with monogenic LDLR",
        p_value: "1.2e-11", odds_ratio: 3.1, prs_percentile: 96,
        gene_of_interest_match: true, composite_rank_score: 0.95, domain_action_tag: "cohort",
      }),
      makeBaseVariant({
        variant_id: "chr6:160585045:LPA_BURDEN", chrom: "chr6", pos: 160585045, ref: "BURDEN", alt: "Splice+LoF",
        variant_origin: "Gene Burden", gene: "LPA", mane_select: "NM_005577.4", consequence: "rare_splice_burden", impact: "HIGH",
        hgvsc: "11 alleles (Lp(a) elevated)", hgvsp: "SKAT-O p = 8.2e-7 | OR = 2.9",
        proband_gt: "27/1,250", proband_dp: 49, proband_ab: 0.50, af_popmax: 0.00042, spliceai_max: 0.34,
        primary_inheritance: "SKAT-O BURDEN (EXOME-SIG)", phasing_note: "Elevated Lipoprotein(a) cardiovascular risk",
        exomiser_score: 0.89, acmg_points: 8, acmg_class: "Likely Pathogenic", acmg_tier_id: "Exome-Wide Sig (p=8.2e-7)",
        acmg_criteria: ["SKAT-O:8.2e-7", "OR=2.9"], unified_tier_id: "Risk Locus (OR 2.9)",
        p_value: "8.2e-7", odds_ratio: 2.9, carriers: "27 / 1,250",
        biomarker_note: "Lp(a) targeted therapy screening candidate", composite_rank_score: 0.88, domain_action_tag: "rna",
      }),
      makeBaseVariant({
        variant_id: "chr2:21006281:APOB_MISSENSE", chrom: "chr2", pos: 21006281, ref: "BURDEN", alt: "Missense",
        variant_origin: "Gene Burden", gene: "APOB", mane_select: "NM_000384.3", consequence: "damaging_missense_mask", impact: "MODERATE",
        hgvsc: "14 alleles (REVEL≥0.773)", hgvsp: "SKAT-O p = 4.1e-6 | OR = 3.4",
        proband_gt: "19/1,250", proband_dp: 51, proband_ab: 0.48, af_popmax: 0.00025, revel: 0.84,
        primary_inheritance: "SKAT-O BURDEN (SUGGESTIVE)", exomiser_score: 0.83, acmg_points: 7,
        acmg_class: "Likely Pathogenic", acmg_tier_id: "Suggestive (p=4.1e-6)",
        acmg_criteria: ["SKAT-O:4.1e-6", "OR=3.4"], unified_tier_id: "Risk Locus (OR 3.4)",
        p_value: "4.1e-6", odds_ratio: 3.4, carriers: "19 / 1,250", composite_rank_score: 0.82, domain_action_tag: "cohort",
      }),
      makeBaseVariant({
        variant_id: "chr11:116829940:APOC3_SPLICE", chrom: "chr11", pos: 116829940, ref: "BURDEN", alt: "pLoF+Splice",
        variant_origin: "Gene Burden", gene: "APOC3", mane_select: "NM_000040.3", consequence: "protective_lof_burden", impact: "HIGH",
        hgvsc: "6 protective alleles", hgvsp: "SKAT-O p = 1.1e-5 | OR = 0.38",
        proband_gt: "14/1,250", proband_dp: 56, proband_ab: 0.50, af_popmax: 0.00051, spliceai_max: 0.48,
        primary_inheritance: "PROTECTIVE BURDEN", exomiser_score: 0.79, acmg_points: 6,
        acmg_class: "Likely Pathogenic", acmg_tier_id: "Protective (p=1.1e-5)",
        acmg_criteria: ["SKAT-O:1.1e-5", "OR=0.38_Prot"], unified_tier_id: "Protective (OR 0.38)",
        p_value: "1.1e-5", odds_ratio: 0.38, carriers: "14 / 1,250",
        biomarker_note: "Lower triglycerides & reduced CAD risk", composite_rank_score: 0.77, domain_action_tag: "rna",
      }),
      makeBaseVariant({
        variant_id: "chr1:55039974:PCSK9_PROTECT", chrom: "chr1", pos: 55039974, ref: "BURDEN", alt: "pLoF",
        variant_origin: "Gene Burden", gene: "PCSK9", mane_select: "NM_174936.4", consequence: "protective_lof_burden", impact: "HIGH",
        hgvsc: "8 rare LoF alleles", hgvsp: "SKAT-O p = 1.9e-5 | OR = 0.42",
        proband_gt: "12/1,250", proband_dp: 58, proband_ab: 0.49, af_popmax: 0.00033,
        primary_inheritance: "PROTECTIVE BURDEN", exomiser_score: 0.77, acmg_points: 5,
        acmg_class: "VUS", acmg_tier_id: "Protective (p=1.9e-5)",
        acmg_criteria: ["SKAT-O:1.9e-5", "OR=0.42_Prot"], unified_tier_id: "Protective (OR 0.42)",
        p_value: "1.9e-5", odds_ratio: 0.42, carriers: "12 / 1,250", composite_rank_score: 0.73,
      }),
      makeBaseVariant({
        variant_id: "chr9:104781000:ABCA1_BURDEN", chrom: "chr9", pos: 104781000, ref: "BURDEN", alt: "Missense",
        variant_origin: "Gene Burden", gene: "ABCA1", mane_select: "NM_005502.4", consequence: "damaging_missense_mask", impact: "MODERATE",
        hgvsc: "16 alleles", hgvsp: "SKAT-O p = 2.3e-4 | OR = 2.1",
        proband_gt: "21/1,250", proband_dp: 46, proband_ab: 0.48, af_popmax: 0.00062, revel: 0.74,
        primary_inheritance: "SKAT-O BURDEN (SUGGESTIVE)", exomiser_score: 0.65, acmg_points: 3,
        acmg_class: "VUS", acmg_tier_id: "Suggestive (p=2.3e-4)",
        acmg_criteria: ["SKAT-O:2.3e-4", "OR=2.1"], unified_tier_id: "Suggestive (OR 2.1)",
        p_value: "2.3e-4", odds_ratio: 2.1, carriers: "21 / 1,250", composite_rank_score: 0.62,
      }),
      makeBaseVariant({
        variant_id: "chr1:62597510:ANGPTL3_BURDEN", chrom: "chr1", pos: 62597510, ref: "BURDEN", alt: "pLoF",
        variant_origin: "Gene Burden", gene: "ANGPTL3", mane_select: "NM_014495.4", consequence: "protective_lof_burden", impact: "HIGH",
        hgvsc: "5 rare LoF alleles", hgvsp: "SKAT-O p = 3.6e-4 | OR = 0.49",
        proband_gt: "9/1,250", proband_dp: 52, proband_ab: 0.49, af_popmax: 0.00028,
        primary_inheritance: "PROTECTIVE BURDEN", exomiser_score: 0.63, acmg_points: 3,
        acmg_class: "VUS", acmg_tier_id: "Suggestive (p=3.6e-4)",
        acmg_criteria: ["SKAT-O:3.6e-4", "OR=0.49_Prot"], unified_tier_id: "Protective (OR 0.49)",
        p_value: "3.6e-4", odds_ratio: 0.49, carriers: "9 / 1,250", composite_rank_score: 0.59,
      }),
      makeBaseVariant({
        variant_id: "QC:PCA:PC1-PC4", chrom: "Genome-Wide", pos: 0, ref: "PCA", alt: "λ_GC=1.03",
        variant_origin: "Stratification QC", gene: "POP_STRAT_QC", mane_select: "PC1–PC4", consequence: "population_stratification_check", impact: "LOW",
        hgvsc: "λ_GC = 1.03 (No inflation)", hgvsp: "Ancestry matched", proband_gt: "PASS", proband_dp: 0, proband_ab: null,
        af_popmax: 0.0, primary_inheritance: "QC CHECK PASSED", exomiser_score: 0.50, acmg_points: 0,
        acmg_class: "Likely Benign", acmg_tier_id: "QC Pass (λ=1.03)",
        acmg_criteria: ["PC1-PC4_Covariates", "Lambda_GC_1.03"], unified_tier_id: "QC Pass",
        biomarker_note: "No systematic population structure confounding detected", composite_rank_score: 0.45,
      }),
    ],
    sv_candidates: [],
    filtered_variants_sample: [
      makeBaseVariant({ variant_id: "chr17:19284122:A>G", variant_origin: "Gene Burden", gene: "TTN_LOW_MASK", stage_reached: 1, proband_dp: 12, filter_reasons: ["Site missingness > 2% across controls — excluded to avoid batch inflation"], passed_pipeline: false }),
    ],
    out_of_scope_sample: [],
    gene_summary: [
      { gene: "LDLR", variant_count: 1, best_acmg_class: "Pathogenic", best_tier_id: "p = 2.4e-8 | OR 4.6", max_acmg_points: 11, max_exomiser: 0.99, loeuf: 0.24, inheritance_modes: ["SKAT-O_BURDEN"], origins: ["Gene Burden"], gene_of_interest: true, rna_validated: false },
      { gene: "LDL-C PRS", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "96th %ile | OR 3.1", max_acmg_points: 9, max_exomiser: 0.95, loeuf: null, inheritance_modes: ["POLYGENIC"], origins: ["Polygenic Score"], gene_of_interest: true, rna_validated: false },
      { gene: "LPA", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "p = 8.2e-7 | OR 2.9", max_acmg_points: 8, max_exomiser: 0.89, loeuf: null, inheritance_modes: ["SKAT-O_BURDEN"], origins: ["Gene Burden"], gene_of_interest: false, rna_validated: false },
      { gene: "APOB", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "p = 4.1e-6 | OR 3.4", max_acmg_points: 7, max_exomiser: 0.83, loeuf: 0.42, inheritance_modes: ["SKAT-O_BURDEN"], origins: ["Gene Burden"], gene_of_interest: false, rna_validated: false },
      { gene: "APOC3", variant_count: 1, best_acmg_class: "Likely Pathogenic", best_tier_id: "p = 1.1e-5 | OR 0.38", max_acmg_points: 6, max_exomiser: 0.79, loeuf: null, inheritance_modes: ["PROTECTIVE_BURDEN"], origins: ["Gene Burden"], gene_of_interest: false, rna_validated: false },
    ],
    visualizations_catalog: STANDARD_VIZ_CATALOG,
    summary_stats: {
      top_actionable_title: "LDLR Burden + PRS 96%",
      top_actionable_sub: "p = 2.4e-8 • OR = 4.6 • λ_GC = 1.03",
      pathogenic_count: 1,
      likely_pathogenic_count: 4,
      vus_count: 3,
      germline_count: 0,
      somatic_count: 0,
      tier_1_count: 2,
      tier_2_count: 3,
      sanger_required_count: 0,
      rna_ps3_upgraded_count: 0,
      cohort_summary: {
        sample_size: 1250,
        cases: 610,
        controls: 640,
        lambda_gc: 1.03,
        prs_percentile: 96,
        top_gene: "LDLR (p = 2.4e-8, OR = 4.6)",
      },
    },
  },
};

// Lightweight client-side Publication-Quality Canvas renderer for instant offline demo charts
function drawDemoCanvasChart(canvas, run, chartId) {
  if (!canvas || !run) return;
  const ctx = canvas.getContext("2d");
  const W = chartId === "composite_summary" ? 1320 : 960;
  const H = chartId === "composite_summary" ? 760 : 520;
  canvas.width = W;
  canvas.height = H;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Subtle header strip
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, W, 52);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px Inter, Segoe UI, sans-serif";
  ctx.fillText(`VarPrio v2.0 — ${run.case_title || run.assay_display_name}`, 22, 24);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "12px Inter, Segoe UI, sans-serif";
  const subTitle = (STANDARD_VIZ_CATALOG.find((c) => c.chart_id === chartId) || STANDARD_VIZ_CATALOG[7]).title;
  ctx.fillText(`${subTitle}  •  Raw: ${run.total_raw_variants.toLocaleString()} → Prioritized: ${run.prioritized_count}`, 22, 42);

  function drawFunnelPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("A. 8-Stage Attrition Funnel (log10 count)", x + 12, y + 20);
    const stages = run.stage_funnel || [];
    const maxLog = Math.max(1, ...stages.map((s) => Math.log10(Math.max(1, s.retained_count))));
    const rowH = (h - 44) / Math.max(1, stages.length);
    stages.forEach((s, i) => {
      const yy = y + 32 + i * rowH;
      const barMaxW = w - 195;
      const bw = Math.max(10, (Math.log10(Math.max(1, s.retained_count)) / maxLog) * barMaxW);
      const ratio = i / Math.max(1, stages.length - 1);
      const hue = 225 - ratio * 65;
      ctx.fillStyle = `hsl(${hue}, 68%, 45%)`;
      ctx.fillRect(x + 120, yy + 3, bw, Math.max(10, rowH - 10));
      ctx.fillStyle = "#334155";
      ctx.font = "11px Inter, Segoe UI, sans-serif";
      ctx.fillText(`S${s.stage_number}: ${s.stage_name.slice(0, 14)}`, x + 10, yy + rowH * 0.56);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10.5px ui-monospace, monospace";
      ctx.fillText(`${s.retained_count.toLocaleString()} (${s.retention_pct.toFixed(1)}%)`, x + 126 + bw, yy + rowH * 0.56);
    });
  }

  function drawQuadrantPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("B. Evidence Score vs. Priority Ranking", x + 12, y + 20);
    const px = x + 46, py = y + 36, pw = w - 70, ph = h - 72;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = "#94a3b8";
    ctx.strokeRect(px, py, pw, ph);
    // Threshold guides
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(px + pw * 0.55, py); ctx.lineTo(px + pw * 0.55, py + ph);
    ctx.moveTo(px, py + ph * 0.45); ctx.lineTo(px + pw, py + ph * 0.45);
    ctx.stroke();
    ctx.setLineDash([]);

    const cands = run.candidates || [];
    cands.forEach((v) => {
      const xv = Math.max(0.05, Math.min(0.98, (v.acmg_points + 2) / 16));
      const yv = Math.max(0.08, Math.min(0.96, v.exomiser_score ?? v.composite_rank_score ?? 0.5));
      const cx = px + xv * pw;
      const cy = py + ph - yv * ph;
      ctx.fillStyle = v.acmg_class === "Pathogenic" ? "#dc2626" : v.acmg_class === "Likely Pathogenic" ? "#d97706" : "#2563eb";
      ctx.beginPath();
      ctx.arc(cx, cy, v.chip_flag ? 5 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10px Inter, Segoe UI, sans-serif";
      ctx.fillText(v.gene.slice(0, 10), Math.min(cx + 8, px + pw - 58), cy + 3);
    });
    ctx.fillStyle = "#475569";
    ctx.font = "10.5px Inter, Segoe UI, sans-serif";
    ctx.fillText("Evidence / ACMG / VICC Points →", px + pw * 0.3, py + ph + 20);
  }

  function drawVafPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("C. Allele Fraction / VAF vs. Read Depth (DP)", x + 12, y + 20);
    const px = x + 46, py = y + 36, pw = w - 70, ph = h - 72;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = "#94a3b8";
    ctx.strokeRect(px, py, pw, ph);

    const cands = (run.candidates || []).filter((c) => (c.proband_dp || 0) > 0);
    const maxDp = Math.max(80, ...cands.map((c) => c.proband_dp || 0)) * 1.1;
    cands.forEach((v) => {
      const vaf = v.tumor_vaf ?? v.proband_ab ?? 0.5;
      const cx = px + (v.proband_dp / maxDp) * pw;
      const cy = py + ph - Math.min(1, vaf) * ph;
      ctx.fillStyle = v.chip_flag ? "#9a3412" : vaf < 0.15 ? "#dc2626" : "#0f766e";
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = "10px Inter, Segoe UI, sans-serif";
      ctx.fillText(`${v.gene.slice(0, 8)} (${Math.round(vaf * 100)}%)`, Math.min(cx + 8, px + pw - 74), cy + 3);
    });
    ctx.fillStyle = "#475569";
    ctx.font = "10.5px Inter, Segoe UI, sans-serif";
    ctx.fillText("Read Depth (DP) →", px + pw * 0.36, py + ph + 20);
  }

  function drawHeatmapPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("D. Multi-Evidence Consensus Heatmap", x + 12, y + 20);
    const rows = (run.candidates || []).slice(0, 7);
    const cols = ["REVEL", "AM", "CADD", "SpliceAI", "PhyloP", "Priority"];
    const startX = x + 90, startY = y + 42;
    const cw = (w - 110) / cols.length;
    const ch = (h - 62) / Math.max(1, rows.length);

    cols.forEach((c, ci) => {
      ctx.fillStyle = "#334155";
      ctx.font = "bold 10px Inter, Segoe UI, sans-serif";
      ctx.fillText(c, startX + ci * cw + 4, startY - 6);
    });
    rows.forEach((v, ri) => {
      const yy = startY + ri * ch;
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10.5px Inter, Segoe UI, sans-serif";
      ctx.fillText(v.gene.slice(0, 10), x + 10, yy + ch * 0.6);
      const vals = [
        v.revel ?? (v.is_lof ? 0.95 : 0.4),
        v.alphamissense ?? (v.is_lof ? 0.92 : 0.35),
        v.cadd ? Math.min(1, v.cadd / 40) : 0.5,
        v.spliceai_max ?? 0,
        v.phylop100 ? Math.min(1, v.phylop100 / 9) : 0.4,
        v.composite_rank_score ?? v.exomiser_score ?? 0.5,
      ];
      vals.forEach((val, ci) => {
        const clamped = Math.max(0, Math.min(1, val));
        const r = Math.round(239 - clamped * 180);
        const g = Math.round(246 - clamped * 145);
        const b = Math.round(255 - clamped * 45);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(startX + ci * cw + 1, yy + 2, cw - 3, ch - 4);
        ctx.fillStyle = clamped > 0.65 ? "#ffffff" : "#0f172a";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText(clamped.toFixed(2), startX + ci * cw + 6, yy + ch * 0.6);
      });
    });
  }

  function drawAfPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("E. Population AF / Effect Landscape", x + 12, y + 20);
    const cands = (run.candidates || []).slice(0, 8);
    const rowH = (h - 46) / Math.max(1, cands.length);
    cands.forEach((v, i) => {
      const yy = y + 34 + i * rowH;
      const metric = run.domain_id === "cohort" ? (v.odds_ratio ? Math.min(1, v.odds_ratio / 5) : 0.5) : Math.max(0.08, 1 - (v.loeuf ?? 0.4));
      const bw = metric * (w - 190);
      ctx.fillStyle = "#4f46e5";
      ctx.fillRect(x + 95, yy + 4, bw, Math.max(9, rowH - 10));
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10.5px Inter, Segoe UI, sans-serif";
      ctx.fillText(v.gene.slice(0, 10), x + 10, yy + rowH * 0.56);
      ctx.fillStyle = "#475569";
      ctx.font = "10px ui-monospace, monospace";
      const lbl = run.domain_id === "cohort" ? `OR=${v.odds_ratio ?? "—"}` : `AF=${(v.af_popmax ?? 0).toExponential(0)}`;
      ctx.fillText(lbl, x + 102 + bw, yy + rowH * 0.56);
    });
  }

  function drawLocusPanel(x, y, w, h) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
    ctx.fillText("F. Prioritized Candidate Tier Breakdown", x + 12, y + 20);
    const cands = run.candidates || [];
    const buckets = [
      { label: "Pathogenic / Tier I / Exome-Sig", count: cands.filter((c) => c.acmg_class === "Pathogenic").length, color: "#dc2626" },
      { label: "Likely Pathogenic / Tier II", count: cands.filter((c) => c.acmg_class === "Likely Pathogenic").length, color: "#d97706" },
      { label: "VUS / Tier III / Monitor", count: cands.filter((c) => c.acmg_class === "VUS").length, color: "#2563eb" },
      { label: "Orthogonal QC Flagged", count: cands.filter((c) => c.sanger_required || c.chip_flag).length, color: "#0f766e" },
    ];
    const maxB = Math.max(1, ...buckets.map((b) => b.count));
    buckets.forEach((b, i) => {
      const yy = y + 48 + i * 52;
      const bw = (b.count / maxB) * (w - 90);
      ctx.fillStyle = "#334155";
      ctx.font = "11px Inter, Segoe UI, sans-serif";
      ctx.fillText(b.label, x + 14, yy);
      ctx.fillStyle = b.color;
      ctx.fillRect(x + 14, yy + 7, Math.max(8, bw), 18);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 11.5px ui-monospace, monospace";
      ctx.fillText(String(b.count), x + 22 + Math.max(8, bw), yy + 20);
    });
  }

  if (chartId === "composite_summary") {
    drawFunnelPanel(18, 68, 418, 326);
    drawQuadrantPanel(450, 68, 418, 326);
    drawVafPanel(882, 68, 420, 326);
    drawHeatmapPanel(18, 410, 418, 326);
    drawAfPanel(450, 410, 418, 326);
    drawLocusPanel(882, 410, 420, 326);
  } else if (chartId === "stage_funnel") {
    drawFunnelPanel(24, 72, W - 48, H - 96);
  } else if (chartId === "acmg_exomiser_quadrant") {
    drawQuadrantPanel(24, 72, W - 48, H - 96);
  } else if (chartId === "genotype_ab_qc") {
    drawVafPanel(24, 72, W - 48, H - 96);
  } else if (chartId === "insilico_heatmap" || chartId === "multiomic_rna_volcano") {
    drawHeatmapPanel(24, 72, W - 48, H - 96);
  } else if (chartId === "af_constraint_landscape") {
    drawAfPanel(24, 72, W - 48, H - 96);
  } else {
    drawLocusPanel(24, 72, W - 48, H - 96);
  }
}
