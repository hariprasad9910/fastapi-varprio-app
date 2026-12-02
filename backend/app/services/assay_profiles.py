"""Assay-specific benchmark profiles (Germline WES, Germline WGS, Somatic WES, Somatic WGS)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

AssayProfileId = Literal["germline_wes", "germline_wgs", "somatic_wes", "somatic_wgs"]


@dataclass(frozen=True)
class AssayProfileSpec:
    profile_id: AssayProfileId
    display_name: str
    analysis_context: Literal["germline", "somatic"]
    seq_type: Literal["WES", "WGS"]
    min_dp: int
    min_normal_dp: int
    min_alt_reads: int
    require_diploid_gq: bool
    min_gq: int
    min_tlod: float
    min_germq: float
    het_ab_min: float
    het_ab_max: float
    indel_ab_min: float
    indel_ab_max: float
    hom_ab_min: float
    parent_ref_ab_max: float
    parent_max_alt_reads: int
    somatic_min_vaf: float
    somatic_ultradeep_vaf: float
    somatic_ultradeep_dp: int
    somatic_max_normal_vaf: float
    min_mq: float
    max_fs_snv: float
    max_fs_indel: float
    max_sor_snv: float
    max_sor_indel: float
    dom_af_popmax: float
    rec_af_popmax: float
    rec_nhomalt_max: int
    somatic_paired_af_max: float
    somatic_tumor_only_af_max: float
    loeuf_max: float
    enforce_loeuf_on_ad_only: bool
    spliceai_pp3_min: float
    spliceai_strict_min: float
    noncoding_phylop_min: float
    allow_noncoding_drivers: bool
    benchmark_summary: str


ASSAY_PROFILES: dict[str, AssayProfileSpec] = {
    "germline_wes": AssayProfileSpec(
        profile_id="germline_wes",
        display_name="Germline WES",
        analysis_context="germline",
        seq_type="WES",
        min_dp=15,
        min_normal_dp=15,
        min_alt_reads=4,
        require_diploid_gq=True,
        min_gq=20,
        min_tlod=6.3,
        min_germq=20.0,
        het_ab_min=0.25,
        het_ab_max=0.75,
        indel_ab_min=0.20,
        indel_ab_max=0.80,
        hom_ab_min=0.85,
        parent_ref_ab_max=0.02,
        parent_max_alt_reads=1,
        somatic_min_vaf=0.05,
        somatic_ultradeep_vaf=0.02,
        somatic_ultradeep_dp=200,
        somatic_max_normal_vaf=0.02,
        min_mq=40.0,
        max_fs_snv=60.0,
        max_fs_indel=200.0,
        max_sor_snv=3.0,
        max_sor_indel=10.0,
        dom_af_popmax=0.0001,
        rec_af_popmax=0.01,
        rec_nhomalt_max=1,
        somatic_paired_af_max=0.01,
        somatic_tumor_only_af_max=0.001,
        loeuf_max=0.60,
        enforce_loeuf_on_ad_only=True,
        spliceai_pp3_min=0.20,
        spliceai_strict_min=0.50,
        noncoding_phylop_min=2.0,
        allow_noncoding_drivers=False,
        benchmark_summary=(
            "DP≥15x (AD≥4), GQ≥20, Het AB 0.25–0.75 (0.20–0.80 indels), Parent Ref AB≤0.02 (AD_alt≤1), "
            "MQ≥40, SOR≤3.0, FS≤60; gnomAD v4.1 LOEUF<0.60 (AD priority), REVEL/AlphaMissense ClinGen SVI, "
            "Exomiser HPO + Tavtigian Bayesian Class 1–5."
        ),
    ),
    "germline_wgs": AssayProfileSpec(
        profile_id="germline_wgs",
        display_name="Germline WGS",
        analysis_context="germline",
        seq_type="WGS",
        min_dp=10,
        min_normal_dp=10,
        min_alt_reads=3,
        require_diploid_gq=True,
        min_gq=20,
        min_tlod=6.3,
        min_germq=20.0,
        het_ab_min=0.25,
        het_ab_max=0.75,
        indel_ab_min=0.20,
        indel_ab_max=0.80,
        hom_ab_min=0.85,
        parent_ref_ab_max=0.02,
        parent_max_alt_reads=1,
        somatic_min_vaf=0.05,
        somatic_ultradeep_vaf=0.02,
        somatic_ultradeep_dp=200,
        somatic_max_normal_vaf=0.01,
        min_mq=40.0,
        max_fs_snv=60.0,
        max_fs_indel=200.0,
        max_sor_snv=3.0,
        max_sor_indel=10.0,
        dom_af_popmax=0.0001,
        rec_af_popmax=0.01,
        rec_nhomalt_max=1,
        somatic_paired_af_max=0.01,
        somatic_tumor_only_af_max=0.001,
        loeuf_max=0.60,
        enforce_loeuf_on_ad_only=True,
        spliceai_pp3_min=0.20,
        spliceai_strict_min=0.50,
        noncoding_phylop_min=2.0,
        allow_noncoding_drivers=True,
        benchmark_summary=(
            "PCR-free 30x WGS: DP≥10x (AD≥3), GQ≥20, GIAB low-complexity/SegDup masking, "
            "gnomAD v4.1 genomes+exomes AF_popmax, deep-intronic/UTR/promoter PhyloP>2.0 + SpliceAI≥0.20/0.50, "
            "Gnocchi non-coding constraint, WhatsHap multi-kb phasing, Exomiser + Class 1–5."
        ),
    ),
    "somatic_wes": AssayProfileSpec(
        profile_id="somatic_wes",
        display_name="Somatic WES",
        analysis_context="somatic",
        seq_type="WES",
        min_dp=30,
        min_normal_dp=15,
        min_alt_reads=4,
        require_diploid_gq=False,
        min_gq=0,
        min_tlod=6.3,
        min_germq=20.0,
        het_ab_min=0.05,
        het_ab_max=1.0,
        indel_ab_min=0.05,
        indel_ab_max=1.0,
        hom_ab_min=0.85,
        parent_ref_ab_max=0.02,
        parent_max_alt_reads=1,
        somatic_min_vaf=0.05,
        somatic_ultradeep_vaf=0.015,
        somatic_ultradeep_dp=200,
        somatic_max_normal_vaf=0.02,
        min_mq=40.0,
        max_fs_snv=60.0,
        max_fs_indel=200.0,
        max_sor_snv=3.0,
        max_sor_indel=10.0,
        dom_af_popmax=0.001,
        rec_af_popmax=0.01,
        rec_nhomalt_max=2,
        somatic_paired_af_max=0.01,
        somatic_tumor_only_af_max=0.001,
        loeuf_max=0.60,
        enforce_loeuf_on_ad_only=False,
        spliceai_pp3_min=0.20,
        spliceai_strict_min=0.50,
        noncoding_phylop_min=2.0,
        allow_noncoding_drivers=False,
        benchmark_summary=(
            "SEQC2 Somatic WES: Tumor DP≥30x (AD≥4), Normal DP≥15x, TLOD≥6.3 & GERMQ≥20 (no diploid GQ), "
            "VAF≥0.05 (≥0.015 at ≥200x), Normal VAF≤0.02, F1R2/F2R1 + PoN artifact filters, "
            "Hotspot/CHIP awareness, CCF & two-hit LOH, VICC Oncogenicity + AMP/ASCO/CAP Tiers I–IV."
        ),
    ),
    "somatic_wgs": AssayProfileSpec(
        profile_id="somatic_wgs",
        display_name="Somatic WGS",
        analysis_context="somatic",
        seq_type="WGS",
        min_dp=20,
        min_normal_dp=15,
        min_alt_reads=3,
        require_diploid_gq=False,
        min_gq=0,
        min_tlod=6.3,
        min_germq=20.0,
        het_ab_min=0.05,
        het_ab_max=1.0,
        indel_ab_min=0.05,
        indel_ab_max=1.0,
        hom_ab_min=0.85,
        parent_ref_ab_max=0.01,
        parent_max_alt_reads=1,
        somatic_min_vaf=0.05,
        somatic_ultradeep_vaf=0.05,
        somatic_ultradeep_dp=200,
        somatic_max_normal_vaf=0.01,
        min_mq=40.0,
        max_fs_snv=60.0,
        max_fs_indel=200.0,
        max_sor_snv=3.0,
        max_sor_indel=10.0,
        dom_af_popmax=0.001,
        rec_af_popmax=0.01,
        rec_nhomalt_max=2,
        somatic_paired_af_max=0.01,
        somatic_tumor_only_af_max=0.001,
        loeuf_max=0.60,
        enforce_loeuf_on_ad_only=False,
        spliceai_pp3_min=0.20,
        spliceai_strict_min=0.50,
        noncoding_phylop_min=2.0,
        allow_noncoding_drivers=True,
        benchmark_summary=(
            "60–90x Somatic WGS: Tumor DP≥20x (AD≥3), Normal DP≥15x, TLOD≥6.3 & GERMQ≥20, "
            "VAF≥0.05, Normal VAF≤0.01, PoN + repeat/LCR + F1R2/F2R1 filters, non-coding TERT promoter/regulatory "
            "drivers, CCF/LOH & TMB/MSI/HRD signatures, VICC Oncogenicity + AMP/ASCO/CAP Tiers I–IV."
        ),
    ),
}


def get_assay_profile(profile_id: str) -> AssayProfileSpec:
    if profile_id not in ASSAY_PROFILES:
        raise ValueError(f"Unsupported assay_profile '{profile_id}'. Must be one of {list(ASSAY_PROFILES.keys())}.")
    return ASSAY_PROFILES[profile_id]
