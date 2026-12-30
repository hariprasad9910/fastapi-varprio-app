"""Canonical Pydantic v2 models for VarPrio v2.0 mirroring shared/schemas/case_v2.schema.json."""
from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

Domain = Literal["germline", "somatic", "pathogen", "cohort"]
GenomeBuild = Literal["GRCh38", "GRCh37", "H37Rv", "MN908947.3"]
AnalysisMode = Literal[
    "trio", "singleton", "tumor_normal", "tumor_only",
    "illumina_wgs", "ont_r10_4_1", "cohort_exwas",
]
ReportingBin = Literal[
    "causal", "tier1_actionable", "tier2_actionable",
    "secondary_finding", "vus_to_report", "not_relevant",
]
ReviewState = Literal["needs_review", "draft", "final"]


class RawVariantCandidate(BaseModel):
    """Lightweight variant record emitted by the browser Web Worker or server streaming VCF parser."""
    chrom: str
    pos: int
    ref: str
    alt: str
    rsid: Optional[str] = None
    filter: str = "PASS"
    qual: Optional[float] = None
    gene: str = "UNKNOWN"
    mane_select_transcript: Optional[str] = None
    hgvs_c: Optional[str] = None
    hgvs_p: Optional[str] = None
    consequence: str = "missense_variant"
    variant_class: Literal["SNV", "INDEL", "CNV", "SV", "SPLICE", "FUSION", "AMR", "BURDEN", "PRS", "GWAS"] = "SNV"
    dp: int = 0
    alt_reads: Optional[int] = None
    vaf: float = 0.0
    zygosity: str = "het"
    gq: Optional[float] = None
    sb: Optional[float] = None
    tlod: Optional[float] = None
    germq: Optional[float] = None
    roq: Optional[float] = None
    f1r2: Optional[list[int]] = None
    f2r1: Optional[list[int]] = None
    mbq: Optional[float] = None
    mmq: Optional[float] = None
    mpos: Optional[float] = None
    in_homopolymer: bool = False
    in_segdup: bool = False
    in_pseudogene: bool = False
    fold_change: Optional[float] = None
    exon_count_cnv: Optional[int] = None
    sv_size_bp: Optional[int] = None
    gnomad_v4_grpmax_faf95: Optional[float] = None
    gnomad_v4_non_ukb_af: Optional[float] = None
    gnomad_v4_an: Optional[int] = None
    gnomad_v4_nhomalt: Optional[int] = None
    bottlenecked_pop_only: bool = False
    revel: Optional[float] = None
    alphamissense: Optional[float] = None
    spliceai_max: Optional[float] = None
    cadd_phred: Optional[float] = None
    exomiser_score: Optional[float] = None
    de_novo_confirmed: bool = False
    pm1_met: bool = False
    pp1_points: int = 0
    pp4_points: int = 0
    bs1_met: bool = False
    pp5_clinvar: bool = False
    bp6_clinvar: bool = False
    hotspot_pos_samples: int = 0
    hotspot_same_aa_samples: int = 0
    os1_met: bool = False
    om1_domain: bool = False
    om4_missense_same_residue: bool = False
    oncokb_level: Optional[str] = None
    civic_level: Optional[str] = None
    ckb_level: Optional[str] = None
    therapies: list[dict[str, Any]] = Field(default_factory=list)
    card_tier: Optional[str] = None
    amrfinder_method: Optional[str] = None
    identity_pct: Optional[float] = None
    coverage_pct: Optional[float] = None
    drug_class: Optional[str] = None
    vfdb_class: Optional[str] = None
    p_value: Optional[float] = None
    beta: Optional[float] = None
    odds_ratio: Optional[float] = None
    standard_error: Optional[float] = None
    z_score: Optional[float] = None
    effect_allele_frequency: Optional[float] = None
    prs_percentile: Optional[float] = None
    prs_z_norm2: Optional[float] = None


class AnnotateCandidatesRequest(BaseModel):
    domain: Domain
    genome_build: GenomeBuild = "GRCh38"
    mode: AnalysisMode = "tumor_only"
    sample_meta: dict[str, Any] = Field(default_factory=dict)
    hpo_ids: list[str] = Field(default_factory=list)
    tumor_purity_pct: Optional[float] = Field(default=60.0, ge=1.0, le=100.0)
    candidates: list[RawVariantCandidate] = Field(..., max_length=5000)
    qc_summary: Optional[dict[str, Any]] = None


class AssessmentPatchRequest(BaseModel):
    criteria_overrides: dict[str, dict[str, Any]] = Field(default_factory=dict)
    reporting_bin: Optional[ReportingBin] = None
    curator_notes: Optional[str] = None
    interpretation_text: Optional[str] = None
    status: Optional[Literal["draft", "final", "needs_review"]] = None
    curator_name: str = "Clinical Curator"


class ReportRequest(BaseModel):
    mode: Literal["ruo", "clia_preview"] = "ruo"
    template: str = "standard_v2"
    summary_text: str = ""
    action: Literal["draft", "approve", "revise"] = "draft"
    edit_reason: Optional[str] = None
    signoff_names: list[str] = Field(default_factory=list)
    user: str = "Lead Director"
