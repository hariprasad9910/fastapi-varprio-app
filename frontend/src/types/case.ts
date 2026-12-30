export type Domain = "germline" | "somatic" | "pathogen" | "cohort";
export type GenomeBuild = "GRCh38" | "GRCh37" | "H37Rv" | "MN908947.3";
export type ReportingBin =
  | "causal"
  | "tier1_actionable"
  | "tier2_actionable"
  | "secondary_finding"
  | "vus_to_report"
  | "not_relevant";
export type ReviewState = "needs_review" | "draft" | "final";

export interface EvidenceCriterion {
  code: string;
  strength:
    | "Very Strong"
    | "Strong"
    | "Moderate+"
    | "Moderate"
    | "Supporting"
    | "Stand-Alone"
    | "Excluded"
    | "Unmet";
  points: number;
  status: "met" | "unmet" | "excluded" | "benign_met";
  direction?: "pathogenic" | "benign" | "neutral";
  source?: string;
  reason?: string;
}

export interface CalibratedPredictor {
  score?: number | null;
  max_delta?: number | null;
  calibrated_code: string;
  points: number;
}

export interface GermlineAssessment {
  class: string;
  total_points: number;
  pathogenic_points: number;
  benign_points: number;
  conflicting_evidence: boolean;
  ba1_met: boolean;
  is_acmg_sf_v33: boolean;
  constraint: {
    loeuf_v4: number | null;
    loeuf_source: string;
    loeuf_decile: number | null;
    pli: number | null;
    missense_z: number | null;
    constrained: boolean;
  };
  criteria: EvidenceCriterion[];
}

export interface SomaticClonality {
  local_cn: number;
  multiplicity: number;
  ccf: number;
  clonality_label: string;
  loh_status: string;
  ambiguous_multiplicity: boolean;
  ambiguous_warning: string | null;
}

export interface SomaticAssessment {
  gene_cancer_role: "TSG" | "Oncogene" | "Dual" | "None";
  horak_oncogenicity: {
    class: string;
    total_points: number;
    criteria: EvidenceCriterion[];
  };
  amp_actionability: {
    tier: string;
    oncokb_level?: string | null;
    civic_level?: string | null;
    ckb_level?: string | null;
    therapies: Array<{ drug: string; rxnorm?: string; response: string; authority?: string }>;
  };
  clonality: SomaticClonality;
  chip_flag: {
    is_chip_gene: boolean;
    chip_status: string | null;
    warning: string | null;
  };
  suspected_germline_flag: boolean;
}

export interface PathogenAssessment {
  card_bin: string;
  amrfinder_method: string;
  drug_class: string;
  vfdb_class?: string | null;
  identity_pct: number;
  coverage_pct: number;
  is_minor_variant: boolean;
  minor_variant_pass: boolean;
  platform_caution?: string | null;
}

export interface CohortAssessment {
  signal_type: string;
  p_value?: number;
  odds_ratio?: number | null;
  cutoff?: number;
  significant?: boolean;
  prs_percentile?: number;
  prs_z_norm2?: number | null;
  tier: string;
}

export interface PrioritizedVariant {
  variant_id: string;
  variant_class: "SNV" | "INDEL" | "CNV" | "SV" | "SPLICE" | "FUSION" | "AMR" | "BURDEN" | "PRS" | "GWAS";
  identity: {
    chrom: string;
    pos: number;
    ref: string;
    alt: string;
    gene: string;
    mane_select_transcript?: string | null;
    hgvs_c?: string | null;
    hgvs_p?: string | null;
    rsid?: string | null;
    consequence: string;
    is_acmg_sf_v33?: boolean;
    gene_cancer_role?: "TSG" | "Oncogene" | "Dual" | "None";
    exon_count_cnv?: number | null;
    sv_size_bp?: number | null;
  };
  sample_qc: {
    filter: string;
    qual?: number | null;
    dp: number;
    alt_reads?: number | null;
    vaf: number;
    zygosity?: string;
    gq?: number | null;
    sb?: number | null;
    tlod?: number | null;
    germq?: number | null;
    roq?: number | null;
    f1r2?: number[] | null;
    f2r1?: number[] | null;
    mbq?: number | null;
    mmq?: number | null;
    mpos?: number | null;
    in_homopolymer?: boolean;
    in_segdup?: boolean;
    in_pseudogene?: boolean;
    fold_change?: number | null;
  };
  population_and_constraint: {
    gnomad_v4_grpmax_faf95?: number | null;
    gnomad_v4_non_ukb_af?: number | null;
    gnomad_v4_an?: number | null;
    gnomad_v4_nhomalt?: number | null;
    bottlenecked_pop_only?: boolean;
    loeuf_v4?: number | null;
    loeuf_source?: string | null;
    loeuf_decile?: number | null;
    pli?: number | null;
    missense_z?: number | null;
  };
  in_silico: {
    revel?: CalibratedPredictor | null;
    alphamissense?: CalibratedPredictor | null;
    spliceai?: CalibratedPredictor | null;
    cadd_phred?: number | null;
    exomiser_score?: number | null;
  };
  germline_assessment: GermlineAssessment | null;
  somatic_assessment: SomaticAssessment | null;
  pathogen_assessment: PathogenAssessment | null;
  cohort_assessment: CohortAssessment | null;
  orthogonal_validation: {
    required: boolean;
    method: string;
    rationale: string;
    estimated_savings_usd?: number | null;
  };
  curation: {
    reporting_bin: ReportingBin;
    review_state: ReviewState;
    curator_notes?: string;
    interpretation_text?: string;
    criteria_overrides?: Record<string, { strength: string; status: string; direction?: string; reason?: string }>;
    last_updated_by?: string;
    last_updated_at?: string;
  };
}

export interface AuditEvent {
  event_id: string;
  timestamp: string;
  user: string;
  entity_type: "case" | "variant" | "report" | "filter" | "qc";
  entity_id: string;
  event_name: string;
  description: string;
}

export interface ReportHistoryEntry {
  version: string;
  action: "draft" | "approve" | "revise";
  timestamp: string;
  user: string;
  edit_reason?: string | null;
  signoff_names?: string[];
}

export interface AnalysisCase {
  case_id: string;
  title?: string;
  domain: Domain;
  genome_build: GenomeBuild;
  mode: string;
  status: string;
  report_version?: string;
  report_state?: "draft" | "approved" | "revised";
  sample_metadata: {
    sample_id: string;
    patient_name?: string;
    dob?: string;
    biological_sex?: "male" | "female" | "unknown";
    ordering_provider?: string;
    specimen_source?: string;
    collection_date?: string;
    receipt_date?: string;
    report_date?: string;
    accession_id?: string;
    disease_ontology?: { system: string; code: string; label: string } | null;
    hpo_terms?: Array<{ id: string; label: string; ic_score?: number }>;
    tumor_purity_pct?: number | null;
    assay_name: string;
    panel_footprint_mb?: number | null;
    lab_qc_status: "PASS" | "WARN" | "FAIL";
    median_exon_coverage: number;
    pct_bases_ge_20x?: number | null;
    pct_bases_ge_100x?: number | null;
    total_raw_variants?: number;
    cohort_size?: number | null;
    sequencing_platform?: string;
    pertinent_negatives?: string[];
  };
  biomarkers: {
    tmb?: { score_mut_mb: number; ci_95: [number, number]; status: string; ci_overlaps_cutoff: boolean; cutoff: number } | null;
    msi?: { unstable_pct: number; unstable_sites: number; assessed_sites: number; status: string; cutoff_pct: number } | null;
    hrd?: { gis_score: number; loh_pct: number; status: string; cutoff_gis: number } | null;
    germline_top_match?: { gene: string; condition: string; exomiser_score: number; matched_hpo_count: number; total_hpo_count: number } | null;
    pathogen_qc?: { species: string; lineage: string; resistance_summary: string; nextclade_score: number; nextclade_status: "good" | "mediocre" | "bad"; penalties: Record<string, number>; minor_variant_count: number } | null;
    cohort_qc?: { sample_size: number; cases: number; controls: number; lambda_gc: number; lambda_gc_status: string; top_skato_gene: string; top_skato_p: number; prs_id: string; prs_trait: string; prs_z_norm2: number; prs_percentile: number; gwas_ssf_version: string; gwas_ssf_valid: boolean } | null;
  };
  variants: PrioritizedVariant[];
  audit_log: AuditEvent[];
  report_history?: ReportHistoryEntry[];
}

export interface CustomFilterPreset {
  id: string;
  name: string;
  domain: Domain;
  checked: boolean;
  filters: {
    tiers: string[];
    maxAf: number | null;
    minVaf: number;
    minDp: number;
    onlyAcmgSf: boolean;
    excludeChip: boolean;
    onlyWetLab: boolean;
    onlyNeedsReview: boolean;
    consequence: string;
  };
}
