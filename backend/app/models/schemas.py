"""Pydantic models for the 8-stage Germline/Somatic WES/WGS Variant Prioritization Pipeline."""
from __future__ import annotations

from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

from app.services.assay_profiles import ASSAY_PROFILES, AssayProfileSpec


class AssayProfile(str, Enum):
    GERMLINE_WES = "germline_wes"
    GERMLINE_WGS = "germline_wgs"
    SOMATIC_WES = "somatic_wes"
    SOMATIC_WGS = "somatic_wgs"


class SequencingType(str, Enum):
    WES = "WES"
    WGS = "WGS"


class AnalysisContext(str, Enum):
    GERMLINE = "germline"
    SOMATIC = "somatic"
    DUAL = "dual"


class GeneOptimizationMode(str, Enum):
    OFF = "off"
    BOOST_PRIORITY = "boost_priority"
    FILTER_ONLY = "filter_only"
    PANEL_PLUS_NOVEL = "panel_plus_novel"


class PipelineMode(str, Enum):
    AUTO = "auto"
    TRIO = "trio"
    SINGLETON = "singleton"


class PipelineConfig(BaseModel):
    """Configurable thresholds across Stages 1-8, 4-Assay Profiles, ClinGen SVI, Somatic Tier I-IV & Gene Opt."""

    # Primary Assay Profile Selection (Germline WES / Germline WGS / Somatic WES / Somatic WGS)
    assay_profile: Optional[AssayProfile] = Field(
        default=None,
        description="Primary clinical assay profile: germline_wes, germline_wgs, somatic_wes, or somatic_wgs",
    )
    analysis_context: AnalysisContext = AnalysisContext.GERMLINE
    seq_type: SequencingType = SequencingType.WES

    # Stage 1: Technical QC (Auto-derived from assay_profile unless explicitly overridden)
    min_dp: Optional[int] = Field(default=None, ge=1)
    min_normal_dp: Optional[int] = Field(default=None, ge=1)
    min_alt_reads: Optional[int] = Field(default=None, ge=1)
    min_gq: Optional[int] = Field(default=None, ge=0, le=99)
    min_tlod: float = Field(default=6.3, ge=0.0)
    min_germq: float = Field(default=20.0, ge=0.0)
    het_ab_min: float = Field(default=0.25, ge=0.0, le=0.5)
    het_ab_max: float = Field(default=0.75, ge=0.5, le=1.0)
    indel_ab_min: float = Field(default=0.20, ge=0.0, le=0.5)
    indel_ab_max: float = Field(default=0.80, ge=0.5, le=1.0)
    hom_ab_min: float = Field(default=0.85, ge=0.5, le=1.0)
    parent_ref_ab_max: float = Field(default=0.02, ge=0.0, le=0.25)
    parent_max_alt_reads: int = Field(default=1, ge=0)
    somatic_min_vaf: Optional[float] = Field(default=None, ge=0.005, le=0.5)
    somatic_min_dp: Optional[int] = Field(default=None, ge=5)
    somatic_max_normal_vaf: Optional[float] = Field(default=None, ge=0.0, le=0.25)
    min_mq: float = Field(default=40.0, ge=0.0)
    max_fs_snv: float = Field(default=60.0, ge=0.0)
    max_fs_indel: float = Field(default=200.0, ge=0.0)
    max_sor_snv: float = Field(default=3.0, ge=0.0)
    max_sor_indel: float = Field(default=10.0, ge=0.0)
    filter_orientation_artifacts: bool = True
    filter_pon: bool = True
    mask_giab_low_complexity: bool = True

    # Stage 2: Mode-Aware Population Allele Frequency
    dom_af_popmax: float = Field(default=0.0001, ge=0.0, le=1.0)
    dom_nhomalt_max: int = Field(default=0, ge=0)
    rec_af_popmax: float = Field(default=0.01, ge=0.0, le=1.0)
    rec_nhomalt_max: int = Field(default=1, ge=0)
    singleton_dom_af_max: float = Field(default=0.00005, ge=0.0, le=1.0)
    singleton_dom_ac_max: int = Field(default=2, ge=0)
    somatic_germline_af_exclude: float = Field(default=0.01, ge=0.0, le=1.0)
    somatic_tumor_only_af_exclude: float = Field(default=0.001, ge=0.0, le=1.0)
    enable_founder_rescue: bool = True
    enable_hotspot_whitelist: bool = True

    # Stage 3: Functional Consequence & Canonical Transcript
    require_mane_when_present: bool = True
    noncoding_gerp_min: float = Field(default=2.0)
    noncoding_phylop_min: float = Field(default=2.0)

    # Stage 4: ClinGen-Calibrated In Silico & Gene Constraint (Pejaver 2022, Walker 2023, Bergquist 2024/2025, gnomAD v4.1)
    revel_supporting: float = Field(default=0.644, ge=0.0, le=1.0)
    revel_moderate: float = Field(default=0.773, ge=0.0, le=1.0)
    revel_strong: float = Field(default=0.932, ge=0.0, le=1.0)
    revel_bp4_supporting_max: float = Field(default=0.290, ge=0.0, le=1.0)
    revel_bp4_moderate_max: float = Field(default=0.183, ge=0.0, le=1.0)
    revel_bp4_strong_max: float = Field(default=0.016, ge=0.0, le=1.0)
    revel_bp4_verystrong_max: float = Field(default=0.003, ge=0.0, le=1.0)
    alphamissense_min: float = Field(default=0.564, ge=0.0, le=1.0)
    alphamissense_svi_supporting: float = Field(default=0.792, ge=0.0, le=1.0)
    alphamissense_svi_moderate: float = Field(default=0.906, ge=0.0, le=1.0)
    alphamissense_svi_strong: float = Field(default=0.972, ge=0.0, le=1.0)
    cadd_min: float = Field(default=20.0, ge=0.0)
    spliceai_sensitivity: float = Field(default=0.20, ge=0.0, le=1.0)
    spliceai_strict: float = Field(default=0.50, ge=0.0, le=1.0)
    spliceai_bp4_max: float = Field(default=0.10, ge=0.0, le=1.0)
    loeuf_max: float = Field(default=0.60, ge=0.0, description="gnomAD v4.1 guidance <0.60 (legacy v2.1.1 <0.35)")
    pli_min: float = Field(default=0.90, ge=0.0, le=1.0)

    # Stage 5 & ClinGen SVI Evidence Controls
    force_mode: PipelineMode = PipelineMode.AUTO
    proband_id: Optional[str] = None
    parentage_confirmed: bool = Field(
        default=True,
        description="True applies PS2 (confirmed maternity & paternity); False applies PM6 (assumed de novo)",
    )
    pm2_supporting_only: bool = True
    disable_pp5_bp6: bool = True
    estimated_tumor_purity: float = Field(default=0.60, ge=0.05, le=1.0)

    # Stage 6: Phenotype Ranking & Automated ACMG
    exomiser_score_min: float = Field(default=0.80, ge=0.0, le=1.0)
    exomiser_top_n: int = Field(default=10, ge=1, le=100)
    acmg_min_points_keep: int = Field(default=0)
    discard_benign_acmg: bool = True

    # Stage 7: SV/CNV & Visual/Lab QC
    sv_min_size_bp: int = Field(default=50, ge=1)
    sv_gnomad_af_max: float = Field(default=0.01, ge=0.0, le=1.0)
    sv_min_annotsv_class: int = Field(default=4, ge=1, le=5)
    sanger_dp_threshold: int = Field(default=20, ge=1)
    sanger_ab_threshold: float = Field(default=0.30, ge=0.0, le=0.5)
    sanger_indel_bp: int = Field(default=10, ge=1)

    # Stage 8: Multi-Omic Functional Validation
    rna_z_min: float = Field(default=2.0, ge=0.0)
    rna_fdr_max: float = Field(default=0.05, ge=0.0, le=1.0)
    rna_dpsi_min: float = Field(default=0.30, ge=0.0, le=1.0)

    # Step-by-Step Execution Control (Selected Required Stages 1..8)
    active_stages: list[int] = Field(
        default_factory=lambda: [1, 2, 3, 4, 5, 6, 7, 8],
        description="Enabled pipeline stages (1..8) for step-by-step or full 8-step connected execution",
    )
    enable_conservation_filter: bool = True
    enable_insilico_filter: bool = True
    enable_sv_integration: bool = True
    enable_sanger_qc: bool = True
    enable_rna_validation: bool = True

    # Gene-of-Interest Selection Optimization
    target_genes: list[str] = Field(default_factory=list)
    gene_optimization_mode: GeneOptimizationMode = GeneOptimizationMode.BOOST_PRIORITY
    gene_priority_bonus: float = Field(default=0.25, ge=0.0, le=1.0)
    relaxed_af_for_target_genes: bool = Field(
        default=False,
        description="Allows target genes up to recessive AF (1%) for hypomorphic alleles",
    )

    def is_stage_active(self, stage_num: int) -> bool:
        return stage_num in self.active_stages

    def resolved_profile_id(self) -> str:
        if self.assay_profile is not None:
            return self.assay_profile.value
        if self.analysis_context == AnalysisContext.SOMATIC:
            return "somatic_wgs" if self.seq_type == SequencingType.WGS else "somatic_wes"
        return "germline_wgs" if self.seq_type == SequencingType.WGS else "germline_wes"

    def resolved_profile(self) -> AssayProfileSpec:
        return ASSAY_PROFILES[self.resolved_profile_id()]

    def effective_context(self) -> AnalysisContext:
        if self.assay_profile is not None:
            return AnalysisContext(self.resolved_profile().analysis_context)
        return self.analysis_context

    def effective_seq_type(self) -> SequencingType:
        if self.assay_profile is not None:
            return SequencingType(self.resolved_profile().seq_type)
        return self.seq_type

    def effective_min_dp(self) -> int:
        if self.min_dp is not None:
            return self.min_dp
        return self.resolved_profile().min_dp

    def effective_min_alt_reads(self) -> int:
        if self.min_alt_reads is not None:
            return self.min_alt_reads
        return self.resolved_profile().min_alt_reads

    def effective_min_gq(self) -> int:
        if self.min_gq is not None:
            return self.min_gq
        return self.resolved_profile().min_gq

    def effective_somatic_min_dp(self) -> int:
        if self.somatic_min_dp is not None:
            return self.somatic_min_dp
        return self.resolved_profile().min_dp

    def effective_somatic_min_vaf(self) -> float:
        if self.somatic_min_vaf is not None:
            return self.somatic_min_vaf
        return self.resolved_profile().somatic_min_vaf

    def effective_somatic_max_normal_vaf(self) -> float:
        if self.somatic_max_normal_vaf is not None:
            return self.somatic_max_normal_vaf
        return self.resolved_profile().somatic_max_normal_vaf


class SampleGenotype(BaseModel):
    sample_id: str
    role: Literal["proband", "mother", "father", "sibling", "singleton", "tumor", "normal", "other"] = "singleton"
    gt: str = "./."
    dp: Optional[int] = None
    gq: Optional[int] = None
    ad_ref: Optional[int] = None
    ad_alt: Optional[int] = None
    ab: Optional[float] = None


class VariantCandidate(BaseModel):
    variant_id: str
    chrom: str
    pos: int
    ref: str
    alt: str
    rsid: Optional[str] = None
    variant_type: Literal["SNV", "INDEL"] = "SNV"
    source_schema: Literal["VEP", "ANNOVAR", "HYBRID"] = "VEP"

    # Germline vs Somatic origin & clonal context
    variant_origin: Literal["Germline", "Somatic", "Germline/Somatic"] = "Germline"
    tumor_vaf: Optional[float] = None
    normal_vaf: Optional[float] = None
    normal_dp: Optional[int] = None
    proband_alt_reads: Optional[int] = None
    tlod: Optional[float] = None
    germq: Optional[float] = None
    orientation_artifact_flag: bool = False
    pon_flag: bool = False
    low_complexity_flag: bool = False
    ccf_estimate: Optional[float] = None
    clonality_label: Optional[str] = None
    loh_flag: bool = False
    hereditary_germline_flag: bool = False

    # Gene & Transcript (Stage 3)
    gene: str = "UNKNOWN"
    transcript: Optional[str] = None
    mane_select: Optional[str] = None
    mane_plus_clinical: Optional[str] = None
    consequence: str = "unknown"
    impact: str = "MODIFIER"
    hgvsc: Optional[str] = None
    hgvsp: Optional[str] = None
    is_lof: bool = False
    loftee: Optional[str] = None
    in_repeat_region: bool = False

    # Gene/Mechanism & ClinGen Context Hints
    gof_mechanism: bool = False
    pm1_domain: Optional[str] = None
    ps1_same_aa: bool = False
    pm5_diff_aa: bool = False
    missense_z: Optional[float] = None
    pp1_seg_points: Optional[float] = None
    ps4_proband_count: Optional[int] = None
    oncokb_level: Optional[str] = None
    amp_tier_hint: Optional[str] = None
    cosmic_id: Optional[str] = None
    somatic_hotspot: bool = False
    chip_flag: bool = False
    founder_whitelist_rescue: bool = False
    biomarker_note: Optional[str] = None

    # Technical Metrics (Stage 1)
    mq: Optional[float] = None
    fs: Optional[float] = None
    sor: Optional[float] = None
    genotypes: dict[str, SampleGenotype] = Field(default_factory=dict)
    proband_gt: str = "./."
    proband_dp: Optional[int] = None
    proband_gq: Optional[int] = None
    proband_ab: Optional[float] = None
    mother_gt: Optional[str] = None
    mother_ab: Optional[float] = None
    mother_dp: Optional[int] = None
    mother_alt_reads: Optional[int] = None
    father_gt: Optional[str] = None
    father_ab: Optional[float] = None
    father_dp: Optional[int] = None
    father_alt_reads: Optional[int] = None

    # Population AF (Stage 2)
    af_popmax: Optional[float] = None
    faf95: Optional[float] = None
    non_cancer_af_popmax: Optional[float] = None
    nhomalt: Optional[int] = None
    ac_gnomad: Optional[int] = None
    track_dominant_pass: bool = False
    track_recessive_pass: bool = False

    # In Silico & Constraint (Stage 4)
    revel: Optional[float] = None
    alphamissense: Optional[float] = None
    alphamissense_calibrated_tier: Optional[str] = None
    plddt_score: Optional[float] = None
    cadd: Optional[float] = None
    spliceai_max: Optional[float] = None
    gerp_rs: Optional[float] = None
    phylop100: Optional[float] = None
    loeuf: Optional[float] = None
    pli: Optional[float] = None
    gnocchi_score: Optional[float] = None
    constrained_gene: bool = False
    clinvar_sig: Optional[str] = None
    omim_inheritance: Optional[str] = None

    # Stage 5: Inheritance & Segregation
    inheritance_tracks: list[str] = Field(default_factory=list)
    primary_inheritance: str = "UNCLASSIFIED"
    phasing_note: Optional[str] = None

    # Stage 6: Phenotype, ClinGen ACMG/AMP (Class 1-5) & AMP/ASCO/CAP Somatic Tier I-IV
    exomiser_score: Optional[float] = None
    exomiser_rank: Optional[int] = None
    hpo_matched_terms: list[str] = Field(default_factory=list)
    acmg_points: int = 0
    acmg_class: str = "VUS"
    acmg_tier_id: str = "Class 3 (VUS)"
    acmg_posterior_prob: str = "10%–90%"
    acmg_criteria: list[str] = Field(default_factory=list)
    acmg_independence_notes: list[str] = Field(default_factory=list)

    somatic_tier_id: Optional[str] = None
    somatic_tier_label: Optional[str] = None
    somatic_oncogenicity: Optional[str] = None
    vicc_points: Optional[int] = None
    vicc_criteria: list[str] = Field(default_factory=list)
    unified_tier_id: str = "Class 3 / Tier III"

    gene_of_interest_match: bool = False
    composite_rank_score: float = 0.0

    # Stage 7: Visual / Lab QC
    pseudogene_cluster_flag: bool = False
    read_end_bias_flag: bool = False
    sanger_required: bool = False
    sanger_reasons: list[str] = Field(default_factory=list)

    # Stage 8: Multi-Omic RNA-seq Validation
    rna_z_score: Optional[float] = None
    rna_dpsi: Optional[float] = None
    rna_fdr: Optional[float] = None
    ps3_upgraded: bool = False
    ps3_strength: Optional[str] = None
    genematcher_eligible: bool = False

    # Pipeline Audit
    stage_reached: int = 1
    passed_pipeline: bool = False
    filter_reasons: list[str] = Field(default_factory=list)


class SVCandidate(BaseModel):
    sv_id: str
    chrom: str
    start: int
    end: int
    sv_type: str
    size_bp: int
    genes: list[str] = Field(default_factory=list)
    gnomad_sv_af: float = 0.0
    annotsv_class: int = 3
    acmg_label: str = "VUS"
    sv_tier_id: str = "Class 3 / Tier III (VUS)"
    gene_of_interest_match: bool = False
    orthogonal_qc: str = "MLPA / qPCR recommended"
    passed_stage7: bool = False


class StageFunnelMetric(BaseModel):
    stage_number: int
    stage_name: str
    stage_enabled: bool = True
    input_count: int
    retained_count: int
    filtered_count: int
    retention_pct: float
    cutoff_summary: str
    primary_tools: str


class GeneSummary(BaseModel):
    gene: str
    variant_count: int
    best_acmg_class: str
    best_tier_id: str = "Class 3"
    max_acmg_points: int
    max_exomiser: float
    loeuf: Optional[float] = None
    pli: Optional[float] = None
    inheritance_modes: list[str] = Field(default_factory=list)
    origins: list[str] = Field(default_factory=list)
    gene_of_interest: bool = False
    rna_validated: bool = False


class PedigreeInfo(BaseModel):
    detected: bool = False
    family_id: Optional[str] = None
    proband_id: Optional[str] = None
    father_id: Optional[str] = None
    mother_id: Optional[str] = None
    samples: list[dict[str, Any]] = Field(default_factory=list)


class VisualizationDescriptor(BaseModel):
    chart_id: str
    title: str
    subtitle: str
    clinical_insight: str
    recommended_formats: list[str] = Field(default_factory=lambda: ["png", "pdf", "tiff"])


class PipelineRunResponse(BaseModel):
    run_id: str
    timestamp_utc: str
    mode: Literal["trio", "singleton"]
    assay_profile: str = "germline_wes"
    assay_display_name: str = "Germline WES"
    assay_benchmark_summary: str = ""
    analysis_context: AnalysisContext
    active_stages: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5, 6, 7, 8])
    input_schema: Literal["VEP", "ANNOVAR", "HYBRID"]
    total_raw_variants: int
    in_scope_variants_count: int = 0
    out_of_scope_count: int = 0
    out_of_scope_label: Optional[str] = None
    prioritized_count: int
    sv_prioritized_count: int = 0
    pedigree: PedigreeInfo
    hpo_terms: list[str] = Field(default_factory=list)
    config: PipelineConfig
    stage_funnel: list[StageFunnelMetric]
    candidates: list[VariantCandidate]
    filtered_variants_sample: list[VariantCandidate] = Field(default_factory=list)
    out_of_scope_sample: list[VariantCandidate] = Field(default_factory=list)
    sv_candidates: list[SVCandidate] = Field(default_factory=list)
    gene_summary: list[GeneSummary] = Field(default_factory=list)
    visualizations_catalog: list[VisualizationDescriptor] = Field(default_factory=list)
    summary_stats: dict[str, Any] = Field(default_factory=dict)


class ExportChartRequest(BaseModel):
    run_id: str
    chart_id: str = "composite_summary"
    format: Literal["png", "pdf", "tiff"] = "png"
    dpi: int = Field(default=300, ge=150, le=600)
    highlight_genes: list[str] = Field(default_factory=list)
