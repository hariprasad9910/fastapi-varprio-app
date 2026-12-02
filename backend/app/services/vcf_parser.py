"""Unified VEP + ANNOVAR VCF, PED, HPO, AnnotSV, and DROP RNA-seq parser."""
from __future__ import annotations

import gzip
import io
import re
from typing import Any, Optional

from app.models.schemas import PedigreeInfo, SampleGenotype, SVCandidate, VariantCandidate

HIGH_IMPACT_SO = {
    "transcript_ablation",
    "splice_acceptor_variant",
    "splice_donor_variant",
    "stop_gained",
    "frameshift_variant",
    "stop_lost",
    "start_lost",
    "transcript_amplification",
}

MODERATE_IMPACT_SO = {
    "inframe_insertion",
    "inframe_deletion",
    "missense_variant",
    "protein_altering_variant",
}

LOF_CONSEQUENCES = {
    "stop_gained",
    "frameshift_variant",
    "splice_acceptor_variant",
    "splice_donor_variant",
    "start_lost",
    "stop_lost",
}

ANNOVAR_TO_SO = {
    "nonsynonymous SNV": ("missense_variant", "MODERATE"),
    "nonsynonymous_SNV": ("missense_variant", "MODERATE"),
    "stopgain": ("stop_gained", "HIGH"),
    "stoploss": ("stop_lost", "HIGH"),
    "startloss": ("start_lost", "HIGH"),
    "frameshift deletion": ("frameshift_variant", "HIGH"),
    "frameshift insertion": ("frameshift_variant", "HIGH"),
    "frameshift substitution": ("frameshift_variant", "HIGH"),
    "frameshift_deletion": ("frameshift_variant", "HIGH"),
    "frameshift_insertion": ("frameshift_variant", "HIGH"),
    "nonframeshift deletion": ("inframe_deletion", "MODERATE"),
    "nonframeshift insertion": ("inframe_insertion", "MODERATE"),
    "nonframeshift_deletion": ("inframe_deletion", "MODERATE"),
    "nonframeshift_insertion": ("inframe_insertion", "MODERATE"),
    "synonymous SNV": ("synonymous_variant", "LOW"),
    "synonymous_SNV": ("synonymous_variant", "LOW"),
}

ANNOVAR_FUNC_TO_SO = {
    "splicing": ("splice_donor_variant", "HIGH"),
    "exonic;splicing": ("splice_donor_variant", "HIGH"),
    "intronic": ("intron_variant", "MODIFIER"),
    "UTR5": ("5_prime_UTR_variant", "MODIFIER"),
    "UTR3": ("3_prime_UTR_variant", "MODIFIER"),
    "upstream": ("upstream_gene_variant", "MODIFIER"),
    "downstream": ("downstream_gene_variant", "MODIFIER"),
    "intergenic": ("intergenic_variant", "MODIFIER"),
    "ncRNA_exonic": ("non_coding_transcript_exon_variant", "MODIFIER"),
}


def decode_vcf_bytes(raw_bytes: bytes) -> str:
    """Decode plain or gzipped VCF bytes into UTF-8 text."""
    if raw_bytes[:2] == b"\x1f\x8b":
        with gzip.GzipFile(fileobj=io.BytesIO(raw_bytes)) as gz:
            return gz.read().decode("utf-8", errors="replace")
    return raw_bytes.decode("utf-8", errors="replace")


def _safe_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    s = str(val).strip()
    if s in {"", ".", "NA", "NaN", "nan", "None"}:
        return None
    # Handle comma/ampersand multi-values by taking max numeric where appropriate
    if "," in s:
        nums = [_safe_float(x) for x in s.split(",")]
        nums = [n for n in nums if n is not None]
        return max(nums) if nums else None
    try:
        return float(s)
    except ValueError:
        return None


def _safe_int(val: Any) -> Optional[int]:
    f = _safe_float(val)
    if f is None:
        return None
    return int(round(f))


def parse_ped(ped_text: Optional[str]) -> PedigreeInfo:
    """Parse standard 6-column PED file to detect Trio relationships."""
    if not ped_text or not ped_text.strip():
        return PedigreeInfo(detected=False)

    samples: list[dict[str, Any]] = []
    proband: Optional[dict[str, Any]] = None

    for line in ped_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = re.split(r"\s+", line)
        if len(parts) < 6:
            continue
        fam_id, ind_id, pat_id, mat_id, sex, pheno = parts[:6]
        entry = {
            "family_id": fam_id,
            "sample_id": ind_id,
            "paternal_id": pat_id if pat_id not in {"0", "."} else None,
            "maternal_id": mat_id if mat_id not in {"0", "."} else None,
            "sex": "male" if sex == "1" else ("female" if sex == "2" else "unknown"),
            "affected": pheno == "2",
        }
        samples.append(entry)
        if entry["affected"] and entry["paternal_id"] and entry["maternal_id"]:
            proband = entry

    if proband is None:
        # Fallback: first affected sample or first sample with parents
        for s in samples:
            if s["affected"]:
                proband = s
                break
        if proband is None and samples:
            proband = samples[0]

    has_trio = bool(proband and proband.get("father_id" if "father_id" in proband else "paternal_id") and proband.get("maternal_id"))
    return PedigreeInfo(
        detected=has_trio,
        family_id=proband["family_id"] if proband else None,
        proband_id=proband["sample_id"] if proband else None,
        father_id=proband["paternal_id"] if proband else None,
        mother_id=proband["maternal_id"] if proband else None,
        samples=samples,
    )


def parse_hpo_terms(hpo_text: Optional[str]) -> list[str]:
    """Parse HPO term IDs or phenotype labels from newline/comma/tab separated text."""
    if not hpo_text:
        return []
    terms: list[str] = []
    for line in hpo_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        for token in re.split(r"[,;\t]+", line):
            tok = token.strip()
            if tok and tok not in terms:
                terms.append(tok)
    return terms


def _parse_info_field(info_str: str) -> dict[str, str]:
    info: dict[str, str] = {}
    if not info_str or info_str == ".":
        return info
    for item in info_str.split(";"):
        if "=" in item:
            k, v = item.split("=", 1)
            info[k] = v
        else:
            info[item] = "1"
    return info


def _extract_vep_csq_fields(header_lines: list[str]) -> list[str]:
    for h in header_lines:
        if h.startswith("##INFO=<ID=CSQ"):
            m = re.search(r"Format:\s*([^\"'>]+)", h)
            if m:
                return [c.strip() for c in m.group(1).split("|")]
    return []


def _pick_best_vep_transcript(
    csq_raw: str,
    csq_fields: list[str],
    alt_allele: str,
    require_mane: bool = True,
) -> dict[str, str]:
    """Select the clinically most relevant CSQ entry (MANE Select > MANE Plus Clinical > Highest Impact)."""
    if not csq_raw or not csq_fields:
        return {}

    impact_rank = {"HIGH": 4, "MODERATE": 3, "LOW": 2, "MODIFIER": 1, "": 0}
    candidates: list[tuple[tuple[int, int, int, int], dict[str, str]]] = []

    for entry in csq_raw.split(","):
        vals = entry.split("|")
        row = {csq_fields[i]: vals[i] if i < len(vals) else "" for i in range(len(csq_fields))}
        allele = row.get("Allele", "")
        if allele and alt_allele and allele != alt_allele and len(alt_allele) == 1 and len(allele) == 1:
            # Keep matching allele when cleanly comparable
            pass
        mane_sel = 1 if row.get("MANE_SELECT", "").strip() else 0
        mane_plus = 1 if row.get("MANE_PLUS_CLINICAL", "").strip() else 0
        canonical = 1 if row.get("CANONICAL", "").upper() == "YES" else 0
        imp = impact_rank.get(row.get("IMPACT", "").upper(), 0)
        score = (
            mane_sel if require_mane else 0,
            mane_plus if require_mane else 0,
            imp,
            canonical,
        )
        candidates.append((score, row))

    if not candidates:
        return {}
    candidates.sort(key=lambda x: x[0], reverse=True)
    return candidates[0][1]


def _parse_sample_genotypes(
    sample_names: list[str],
    fmt_str: str,
    sample_cols: list[str],
    ped: PedigreeInfo,
    alt_idx: int = 1,
) -> dict[str, SampleGenotype]:
    fmt_keys = fmt_str.split(":") if fmt_str else []
    gt_map: dict[str, SampleGenotype] = {}

    for idx, sample_id in enumerate(sample_names):
        raw_val = sample_cols[idx] if idx < len(sample_cols) else "./."
        parts = raw_val.split(":")
        kv = {fmt_keys[i]: parts[i] if i < len(parts) else "." for i in range(len(fmt_keys))}

        gt = kv.get("GT", "./.")
        dp = _safe_int(kv.get("DP"))
        gq = _safe_int(kv.get("GQ"))

        ad_ref: Optional[int] = None
        ad_alt: Optional[int] = None
        ab: Optional[float] = None
        ad_raw = kv.get("AD")
        if ad_raw and "," in ad_raw:
            ad_parts = ad_raw.split(",")
            ad_ref = _safe_int(ad_parts[0])
            if alt_idx < len(ad_parts):
                ad_alt = _safe_int(ad_parts[alt_idx])
            elif len(ad_parts) > 1:
                ad_alt = _safe_int(ad_parts[1])
            if ad_ref is not None and ad_alt is not None and (ad_ref + ad_alt) > 0:
                ab = round(ad_alt / (ad_ref + ad_alt), 4)
        if ab is None:
            ab = _safe_float(kv.get("AB") or kv.get("VAF"))

        role: str = "singleton"
        s_upper = sample_id.upper()
        if not ped.detected and ("TUMOR" in s_upper or "TUMOUR" in s_upper):
            role = "tumor"
        elif not ped.detected and ("NORMAL" in s_upper or "BLOOD" in s_upper or "GERMLINE" in s_upper):
            role = "normal"
        elif ped.detected or ped.proband_id:
            if sample_id == ped.proband_id:
                role = "proband"
            elif sample_id == ped.mother_id:
                role = "mother"
            elif sample_id == ped.father_id:
                role = "father"
            else:
                role = "other"
        elif len(sample_names) == 1:
            role = "singleton"
        elif idx == 0:
            role = "proband"

        gt_map[sample_id] = SampleGenotype(
            sample_id=sample_id,
            role=role,  # type: ignore[arg-type]
            gt=gt,
            dp=dp,
            gq=gq,
            ad_ref=ad_ref,
            ad_alt=ad_alt,
            ab=ab,
        )
    return gt_map


def parse_vcf(
    vcf_text: str,
    ped: PedigreeInfo,
    require_mane: bool = True,
    proband_override: Optional[str] = None,
) -> tuple[list[VariantCandidate], str, PedigreeInfo]:
    """Parse VEP or ANNOVAR annotated VCF text into normalized VariantCandidate records."""
    header_lines: list[str] = []
    sample_names: list[str] = []
    records: list[VariantCandidate] = []
    saw_vep = False
    saw_annovar = False

    for line in vcf_text.splitlines():
        if not line.strip():
            continue
        if line.startswith("##"):
            header_lines.append(line)
            continue
        if line.startswith("#CHROM"):
            cols = line.lstrip("#").split("\t")
            if len(cols) > 9:
                sample_names = cols[9:]
            continue

        cols = line.split("\t")
        if len(cols) < 8:
            continue

        chrom, pos_s, rsid_s, ref, alt_s, _qual, vcf_flt, info_s = cols[:8]
        fmt_str = cols[8] if len(cols) > 8 else "GT"
        sample_cols = cols[9:] if len(cols) > 9 else []
        pos = int(pos_s)
        rsid = None if rsid_s in {".", ""} else rsid_s
        info = _parse_info_field(info_s)
        flt_upper = (vcf_flt or "").upper()

        csq_fields = _extract_vep_csq_fields(header_lines)
        has_csq = "CSQ" in info and bool(csq_fields)
        has_annovar = any(k in info for k in ("Func.refGene", "Gene.refGene", "ExonicFunc.refGene", "ANNOVAR_DATE"))
        if has_csq:
            saw_vep = True
        if has_annovar:
            saw_annovar = True

        # Update pedigree proband override if supplied
        effective_ped = ped
        if proband_override and proband_override in sample_names:
            effective_ped = ped.model_copy(update={"proband_id": proband_override})
        elif not effective_ped.proband_id and sample_names:
            effective_ped = ped.model_copy(update={"proband_id": sample_names[0]})

        alts = alt_s.split(",")
        for alt_idx, alt in enumerate(alts, start=1):
            is_indel = len(ref) != 1 or len(alt) != 1
            vtype = "INDEL" if is_indel else "SNV"
            vid = f"{chrom}:{pos}:{ref}>{alt}"

            # Parse genotypes
            gt_map = _parse_sample_genotypes(sample_names, fmt_str, sample_cols, effective_ped, alt_idx=alt_idx)

            proband_sg = None
            mother_sg = None
            father_sg = None
            tumor_sg = None
            normal_sg = None
            for sg in gt_map.values():
                if sg.role == "tumor":
                    tumor_sg = sg
                    if proband_sg is None:
                        proband_sg = sg
                elif sg.role == "normal":
                    normal_sg = sg
                elif sg.role == "proband" or (proband_sg is None and sg.role == "singleton"):
                    proband_sg = sg
                elif sg.role == "mother":
                    mother_sg = sg
                elif sg.role == "father":
                    father_sg = sg
            if proband_sg is None and gt_map:
                proband_sg = next(iter(gt_map.values()))

            # Harmonize VEP CSQ & ANNOVAR flat annotations
            csq = _pick_best_vep_transcript(info.get("CSQ", ""), csq_fields, alt, require_mane=require_mane) if has_csq else {}

            # Gene symbol
            gene = (
                csq.get("SYMBOL")
                or info.get("Gene.refGene")
                or info.get("Gene_refGene")
                or info.get("GENE")
                or "UNKNOWN"
            )
            if ";" in gene:
                gene = gene.split(";")[0]
            if "," in gene:
                gene = gene.split(",")[0]

            # Consequence & Impact
            if csq:
                consequence = csq.get("Consequence", "unknown").split("&")[0]
                impact = csq.get("IMPACT", "MODIFIER").upper() or "MODIFIER"
            elif has_annovar:
                ex_func = info.get("ExonicFunc.refGene", "").replace("_", " ").strip()
                func = info.get("Func.refGene", "").strip()
                if ex_func and ex_func != "." and ex_func in ANNOVAR_TO_SO:
                    consequence, impact = ANNOVAR_TO_SO[ex_func]
                elif func in ANNOVAR_FUNC_TO_SO:
                    consequence, impact = ANNOVAR_FUNC_TO_SO[func]
                else:
                    consequence = ex_func or func or "unknown"
                    impact = "MODERATE" if "exonic" in func.lower() else "MODIFIER"
            else:
                consequence = info.get("Consequence", "unknown")
                impact = info.get("IMPACT", "MODIFIER").upper()

            is_lof = (
                impact == "HIGH"
                or consequence in LOF_CONSEQUENCES
                or any(c in consequence for c in LOF_CONSEQUENCES)
            )

            mane_select = (csq.get("MANE_SELECT") or info.get("MANE_SELECT") or "").strip() or None
            mane_plus = (csq.get("MANE_PLUS_CLINICAL") or info.get("MANE_PLUS_CLINICAL") or "").strip() or None
            transcript = (csq.get("Feature") or info.get("Transcript") or mane_select or "").strip() or None

            # Population AF & counts
            af_popmax = _safe_float(
                csq.get("gnomAD41_AF_popmax")
                or csq.get("gnomAD_AF_popmax")
                or csq.get("MAX_AF")
                or info.get("AF_popmax")
                or info.get("gnomAD41_exome_AF_popmax")
                or info.get("gnomAD_exome_ALL")
                or info.get("gnomAD_genome_ALL")
                or info.get("AF")
            )
            faf95 = _safe_float(csq.get("faf95") or info.get("faf95") or info.get("gnomAD_faf95"))
            non_cancer_af = _safe_float(
                csq.get("gnomAD_non_cancer_AF_popmax")
                or info.get("non_cancer_AF_popmax")
                or info.get("gnomAD_non_cancer_AF")
            )
            nhomalt = _safe_int(
                csq.get("gnomAD_nhomalt")
                or info.get("nhomalt")
                or info.get("gnomAD_nhomalt")
                or info.get("gnomAD41_nhomalt")
            )
            ac_gnomad = _safe_int(
                csq.get("gnomAD_AC")
                or info.get("AC_gnomAD")
                or info.get("gnomAD_AC")
            )

            # In silico scores
            revel = _safe_float(csq.get("REVEL") or info.get("REVEL_score") or info.get("REVEL"))
            alphamissense = _safe_float(
                csq.get("AlphaMissense") or csq.get("am_pathogenicity") or info.get("AlphaMissense_score") or info.get("AlphaMissense")
            )
            plddt_score = _safe_float(csq.get("pLDDT") or info.get("pLDDT") or info.get("AF2_pLDDT"))
            cadd = _safe_float(csq.get("CADD_PHRED") or info.get("CADD_phred") or info.get("CADD"))
            splice_vals = [
                _safe_float(csq.get("SpliceAI_pred_DS_AG") or info.get("SpliceAI_pred_DS_AG")),
                _safe_float(csq.get("SpliceAI_pred_DS_AL") or info.get("SpliceAI_pred_DS_AL")),
                _safe_float(csq.get("SpliceAI_pred_DS_DG") or info.get("SpliceAI_pred_DS_DG")),
                _safe_float(csq.get("SpliceAI_pred_DS_DL") or info.get("SpliceAI_pred_DS_DL")),
                _safe_float(csq.get("SpliceAI_DS_max") or info.get("SpliceAI_DS_max") or info.get("SpliceAI")),
            ]
            splice_nums = [s for s in splice_vals if s is not None]
            spliceai_max = max(splice_nums) if splice_nums else None

            gerp_rs = _safe_float(csq.get("GERP++_RS") or info.get("GERP++_RS") or info.get("GERP_RS"))
            phylop100 = _safe_float(
                csq.get("PhyloP100way") or csq.get("phyloP100way_vertebrate") or info.get("phyloP100way_vertebrate") or info.get("PhyloP")
            )
            loeuf = _safe_float(csq.get("LOEUF") or csq.get("gnomAD_LOEUF") or info.get("LOEUF") or info.get("gnomAD_LOEUF"))
            pli = _safe_float(csq.get("pLI") or info.get("pLI") or info.get("gnomAD_pLI"))
            gnocchi_score = _safe_float(csq.get("Gnocchi") or info.get("Gnocchi") or info.get("GNOCCHI"))
            loftee = (csq.get("LoF") or info.get("LoF") or info.get("LOFTEE") or "").strip() or None

            # Technical INFO metrics (Germline + Somatic Mutect2/artifact flags)
            mq = _safe_float(info.get("MQ") or info.get("MMQ"))
            fs = _safe_float(info.get("FS"))
            sor = _safe_float(info.get("SOR"))
            tlod = _safe_float(info.get("TLOD"))
            germq = _safe_float(info.get("GERMQ"))
            orientation_artifact = (
                "ORIENTATION" in flt_upper
                or "STRAND_BIAS" in flt_upper
                or info.get("OB_ARTIFACT") in {"1", "true", "TRUE"}
                or info.get("F1R2_BIAS") in {"1", "true", "TRUE"}
                or info.get("OXOG") in {"1", "true", "TRUE"}
            )
            pon_flag = (
                "PANEL_OF_NORMALS" in flt_upper
                or "PON" in flt_upper.split(";")
                or info.get("PON") in {"1", "true", "TRUE"}
            )
            low_complexity = (
                "LCR" in flt_upper
                or "SEGDUP" in flt_upper
                or info.get("LCR") in {"1", "true", "TRUE"}
                or info.get("SEGDUP") in {"1", "true", "TRUE"}
                or info.get("GIAB_DIFFICULT") in {"1", "true", "TRUE"}
            )
            loh_flag = info.get("LOH") in {"1", "true", "TRUE"} or info.get("CN_LOH") in {"1", "true", "TRUE"}
            ccf_val = _safe_float(info.get("CCF"))

            clinvar_sig = (csq.get("CLIN_SIG") or info.get("CLNSIG") or info.get("ClinVar_SIG") or "").strip() or None
            omim_inh = (csq.get("OMIM_INH") or info.get("OMIM_INH") or info.get("OMIM_mode") or "").strip() or None
            exomiser_score = _safe_float(info.get("EXOMISER_SCORE") or info.get("Exomiser_score"))
            read_end_bias = info.get("READ_END_BIAS") in {"1", "true", "TRUE", "True"}

            # Somatic / ClinGen SVI context fields
            raw_origin = (info.get("ORIGIN") or "").strip().lower()
            is_somatic_flag = info.get("SOMATIC") in {"1", "true", "TRUE", "True"} or raw_origin == "somatic"
            tumor_vaf = _safe_float(info.get("TUMOR_VAF")) or (tumor_sg.ab if tumor_sg else None)
            normal_vaf = _safe_float(info.get("NORMAL_VAF")) or (normal_sg.ab if normal_sg else None)
            normal_dp = _safe_int(info.get("NORMAL_DP")) or (normal_sg.dp if normal_sg else None)
            if is_somatic_flag or (tumor_sg is not None and (normal_sg is None or (normal_sg.ab is not None and normal_sg.ab <= 0.02))):
                variant_origin = "Somatic"
            elif raw_origin in {"germline/somatic", "dual"}:
                variant_origin = "Germline/Somatic"
            else:
                variant_origin = "Germline"

            schema_label: str = "HYBRID" if (has_csq and has_annovar) else ("VEP" if has_csq else ("ANNOVAR" if has_annovar else "VEP"))

            records.append(
                VariantCandidate(
                    variant_id=vid,
                    chrom=chrom,
                    pos=pos,
                    ref=ref,
                    alt=alt,
                    rsid=rsid,
                    variant_type=vtype,  # type: ignore[arg-type]
                    source_schema=schema_label,  # type: ignore[arg-type]
                    variant_origin=variant_origin,  # type: ignore[arg-type]
                    tumor_vaf=tumor_vaf,
                    normal_vaf=normal_vaf,
                    normal_dp=normal_dp,
                    proband_alt_reads=proband_sg.ad_alt if proband_sg else None,
                    tlod=tlod,
                    germq=germq,
                    orientation_artifact_flag=orientation_artifact,
                    pon_flag=pon_flag,
                    low_complexity_flag=low_complexity,
                    ccf_estimate=ccf_val,
                    loh_flag=loh_flag,
                    gene=gene,
                    transcript=transcript,
                    mane_select=mane_select,
                    mane_plus_clinical=mane_plus,
                    consequence=consequence,
                    impact=impact,
                    hgvsc=(csq.get("HGVSc") or info.get("AAChange.refGene") or "").strip() or None,
                    hgvsp=(csq.get("HGVSp") or "").strip() or None,
                    is_lof=is_lof,
                    loftee=loftee,
                    in_repeat_region=info.get("REPEAT_REGION") in {"1", "true", "TRUE"},
                    gof_mechanism=info.get("GOF_MECHANISM") in {"1", "true", "TRUE"},
                    pm1_domain=(info.get("PM1_DOMAIN") or "").strip() or None,
                    ps1_same_aa=info.get("PS1_SAME_AA") in {"1", "true", "TRUE"},
                    pm5_diff_aa=info.get("PM5_DIFF_AA") in {"1", "true", "TRUE"},
                    missense_z=_safe_float(info.get("MISSENSE_Z") or csq.get("missense_z")),
                    pp1_seg_points=_safe_float(info.get("PP1_SEG_PTS")),
                    ps4_proband_count=_safe_int(info.get("PS4_PROBANDS")),
                    oncokb_level=(info.get("ONCOKB_LEVEL") or "").strip() or None,
                    amp_tier_hint=(info.get("AMP_TIER") or "").strip() or None,
                    cosmic_id=(info.get("COSMIC") or "").strip() or None,
                    somatic_hotspot=info.get("HOTSPOT") in {"1", "true", "TRUE"},
                    biomarker_note=(info.get("BIOMARKER") or "").replace("_", " ").strip() or None,
                    mq=mq,
                    fs=fs,
                    sor=sor,
                    genotypes=gt_map,
                    proband_gt=proband_sg.gt if proband_sg else "./.",
                    proband_dp=proband_sg.dp if proband_sg else None,
                    proband_gq=proband_sg.gq if proband_sg else None,
                    proband_ab=proband_sg.ab if proband_sg else None,
                    mother_gt=mother_sg.gt if mother_sg else None,
                    mother_ab=mother_sg.ab if mother_sg else None,
                    mother_dp=mother_sg.dp if mother_sg else None,
                    mother_alt_reads=mother_sg.ad_alt if mother_sg else None,
                    father_gt=father_sg.gt if father_sg else None,
                    father_ab=father_sg.ab if father_sg else None,
                    father_dp=father_sg.dp if father_sg else None,
                    father_alt_reads=father_sg.ad_alt if father_sg else None,
                    af_popmax=af_popmax,
                    faf95=faf95,
                    non_cancer_af_popmax=non_cancer_af,
                    nhomalt=nhomalt,
                    ac_gnomad=ac_gnomad,
                    revel=revel,
                    alphamissense=alphamissense,
                    plddt_score=plddt_score,
                    cadd=cadd,
                    spliceai_max=spliceai_max,
                    gerp_rs=gerp_rs,
                    phylop100=phylop100,
                    loeuf=loeuf,
                    pli=pli,
                    gnocchi_score=gnocchi_score,
                    constrained_gene=False,
                    clinvar_sig=clinvar_sig,
                    omim_inheritance=omim_inh,
                    exomiser_score=exomiser_score,
                    read_end_bias_flag=read_end_bias,
                )
            )

    overall_schema = "HYBRID" if (saw_vep and saw_annovar) else ("ANNOVAR" if saw_annovar else "VEP")
    return records, overall_schema, ped


def parse_annotsv_tsv(sv_text: Optional[str]) -> list[SVCandidate]:
    """Parse optional AnnotSV TSV table into SVCandidate objects."""
    if not sv_text or not sv_text.strip():
        return []
    lines = [ln for ln in sv_text.splitlines() if ln.strip()]
    if len(lines) < 2:
        return []
    headers = [h.strip() for h in lines[0].split("\t")]
    out: list[SVCandidate] = []
    for ln in lines[1:]:
        vals = ln.split("\t")
        row = {headers[i]: vals[i].strip() if i < len(vals) else "" for i in range(len(headers))}
        chrom = row.get("SV_chrom") or row.get("chrom") or "chr1"
        start = _safe_int(row.get("SV_start") or row.get("start")) or 0
        end = _safe_int(row.get("SV_end") or row.get("end")) or 0
        sv_type = row.get("SV_type") or row.get("sv_type") or "DEL"
        size_bp = _safe_int(row.get("SV_length") or row.get("size_bp")) or abs(end - start)
        genes_raw = row.get("Gene_name") or row.get("genes") or ""
        genes = [g.strip() for g in re.split(r"[,;/]+", genes_raw) if g.strip()]
        gnomad_af = _safe_float(row.get("gnomAD_AF") or row.get("gnomad_sv_af")) or 0.0
        cls = _safe_int(row.get("AnnotSV_ranking_score_class") or row.get("AnnotSV_class") or row.get("annotsv_class")) or 3
        sv_id = row.get("AnnotSV_ID") or row.get("sv_id") or f"{chrom}:{start}-{end}:{sv_type}"
        acmg_map = {5: "Pathogenic", 4: "Likely Pathogenic", 3: "VUS", 2: "Likely Benign", 1: "Benign"}
        tier_map = {
            5: "Class 5 / Tier I (Pathogenic)",
            4: "Class 4 / Tier II (Likely Pathogenic)",
            3: "Class 3 / Tier III (VUS)",
            2: "Class 2 / Tier IV (Likely Benign)",
            1: "Class 1 / Tier IV (Benign)",
        }
        out.append(
            SVCandidate(
                sv_id=sv_id,
                chrom=chrom,
                start=start,
                end=end,
                sv_type=sv_type,
                size_bp=abs(size_bp),
                genes=genes,
                gnomad_sv_af=gnomad_af,
                annotsv_class=cls,
                acmg_label=acmg_map.get(cls, "VUS"),
                sv_tier_id=tier_map.get(cls, "Class 3 / Tier III (VUS)"),
            )
        )
    return out


def parse_drop_rnaseq_tsv(rna_text: Optional[str]) -> dict[str, dict[str, Optional[float]]]:
    """Parse optional DROP (OUTRIDER + FRASER) RNA-seq outlier table keyed by gene symbol."""
    if not rna_text or not rna_text.strip():
        return {}
    lines = [ln for ln in rna_text.splitlines() if ln.strip()]
    if len(lines) < 2:
        return {}
    headers = [h.strip() for h in lines[0].split("\t")]
    out: dict[str, dict[str, Optional[float]]] = {}
    for ln in lines[1:]:
        vals = ln.split("\t")
        row = {headers[i]: vals[i].strip() if i < len(vals) else "" for i in range(len(headers))}
        gene = (row.get("hgncSymbol") or row.get("gene") or row.get("Gene") or "").strip().upper()
        if not gene:
            continue
        out[gene] = {
            "z_score": _safe_float(row.get("zScore") or row.get("z_score")),
            "dpsi": _safe_float(row.get("deltaPsi") or row.get("dpsi")),
            "fdr": _safe_float(row.get("padjust") or row.get("fdr") or row.get("FDR")),
        }
    return out
