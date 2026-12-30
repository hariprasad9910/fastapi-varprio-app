"""Memory-disciplined streaming VCF / VCF.GZ parser (<=5,000 candidates, immediate /tmp unlink)."""
from __future__ import annotations

import gzip
import os
import tempfile
from pathlib import Path
from typing import Any

MAX_CANDIDATES_DEFAULT = int(os.getenv("MAX_CANDIDATES_PER_JOB", "5000"))
MAX_UPLOAD_BYTES = 100 * 1024 * 1024  # 100 MB compressed hard cap


def _parse_info(info_str: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if not info_str or info_str == ".":
        return out
    for part in info_str.split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k] = v
        else:
            out[part] = True
    return out


def _safe_float(val: Any) -> float | None:
    try:
        return float(val) if val not in (None, "", ".") else None
    except (ValueError, TypeError):
        return None


def _safe_int(val: Any) -> int | None:
    try:
        return int(float(val)) if val not in (None, "", ".") else None
    except (ValueError, TypeError):
        return None


def parse_streaming_vcf_file(
    tmp_path: Path,
    domain: str = "somatic",
    max_candidates: int = MAX_CANDIDATES_DEFAULT,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Stream records sequentially using optional cyvcf2 (htslib) or pure-Python gzip.open.
    Always unlinks tmp_path in finally to keep Render's 512 MB RAM & ephemeral disk clean.
    """
    candidates: list[dict[str, Any]] = []
    total_raw = 0
    pass_count = 0
    csq_fields: list[str] = []
    dp_bins = {"<10": 0, "10-19": 0, "20-49": 0, "50-99": 0, "100+": 0}
    transitions = 0
    transversions = 0
    purines = {"A", "G"}
    pyrimidines = {"C", "T"}

    def _record_qc(ref: str, alt: str, dp: int, is_pass: bool) -> None:
        nonlocal total_raw, pass_count, transitions, transversions
        total_raw += 1
        if is_pass:
            pass_count += 1
        if dp < 10:
            dp_bins["<10"] += 1
        elif dp < 20:
            dp_bins["10-19"] += 1
        elif dp < 50:
            dp_bins["20-49"] += 1
        elif dp < 100:
            dp_bins["50-99"] += 1
        else:
            dp_bins["100+"] += 1
        if len(ref) == 1 and len(alt) == 1:
            if (ref in purines and alt in purines) or (ref in pyrimidines and alt in pyrimidines):
                transitions += 1
            else:
                transversions += 1

    try:
        is_gz = False
        with open(tmp_path, "rb") as probe:
            is_gz = probe.read(2) == b"\x1f\x8b"

        opener = gzip.open if is_gz else open
        with opener(tmp_path, "rt", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                if line.startswith("##"):
                    if line.startswith("##INFO=<ID=CSQ,") and "Format:" in line:
                        fmt = line.split("Format:", 1)[1].split('"', 1)[0].strip()
                        csq_fields = [f.strip() for f in fmt.split("|")]
                    continue
                if line.startswith("#CHROM"):
                    continue
                parts = line.rstrip("\r\n").split("\t")
                if len(parts) < 8:
                    continue
                chrom, pos_s, rsid, ref, alt_field, qual_s, filt, info_s = parts[:8]
                alt = alt_field.split(",")[0]
                is_pass = filt in {"PASS", "."}
                info = _parse_info(info_s)

                dp = _safe_int(info.get("DP")) or 0
                alt_reads = None
                vaf = _safe_float(info.get("AF")) or _safe_float(info.get("TUMOR_VAF")) or 0.0
                gq = None
                zygosity = "het"

                if len(parts) >= 10:
                    fmt_keys = parts[8].split(":")
                    sample_vals = parts[9].split(":")
                    smap = dict(zip(fmt_keys, sample_vals))
                    dp = _safe_int(smap.get("DP")) or dp
                    gq = _safe_float(smap.get("GQ"))
                    gt = smap.get("GT", "0/1")
                    if gt in {"1/1", "1|1"}:
                        zygosity = "hom"
                    elif gt in {"0/0", "0|0"}:
                        zygosity = "hom_ref"
                    if "AD" in smap and "," in smap["AD"]:
                        ad_parts = smap["AD"].split(",")
                        r_ad = _safe_int(ad_parts[0]) or 0
                        a_ad = _safe_int(ad_parts[1]) or 0
                        alt_reads = a_ad
                        if (r_ad + a_ad) > 0:
                            vaf = round(a_ad / (r_ad + a_ad), 4)
                            dp = max(dp, r_ad + a_ad)

                _record_qc(ref, alt, dp, is_pass)

                # Candidate pruning gate (keeps memory bounded safely within 512 MB)
                min_dp = 10
                min_vaf = 0.02 if domain == "somatic" else 0.0
                if not is_pass or dp < min_dp or vaf < min_vaf:
                    continue
                if len(candidates) >= max_candidates:
                    continue

                gene = info.get("Gene.refGene") or "UNKNOWN"
                consequence = info.get("Func.refGene") or "missense_variant"
                hgvs_c = None
                hgvs_p = None
                mane = None
                revel = _safe_float(info.get("REVEL_score") or info.get("REVEL"))
                am = _safe_float(info.get("AlphaMissense_score") or info.get("AlphaMissense"))
                spliceai = _safe_float(info.get("SpliceAI_DS_max") or info.get("SpliceAI"))
                af_pop = _safe_float(info.get("AF_popmax") or info.get("gnomAD41_AF_popmax"))

                if "CSQ" in info and csq_fields and isinstance(info["CSQ"], str):
                    first_csq = info["CSQ"].split(",", 1)[0].split("|")
                    cmap = dict(zip(csq_fields, first_csq))
                    gene = cmap.get("SYMBOL") or gene
                    consequence = cmap.get("Consequence") or consequence
                    hgvs_c = cmap.get("HGVSc") or None
                    hgvs_p = cmap.get("HGVSp") or None
                    mane = cmap.get("MANE_SELECT") or None
                    revel = revel if revel is not None else _safe_float(cmap.get("REVEL"))
                    am = am if am is not None else _safe_float(cmap.get("AlphaMissense"))
                    spliceai = spliceai if spliceai is not None else _safe_float(cmap.get("SpliceAI_DS_max"))
                    af_pop = af_pop if af_pop is not None else _safe_float(cmap.get("gnomAD41_AF_popmax") or cmap.get("gnomAD_AF"))

                vclass = "INDEL" if (len(ref) != len(alt)) else "SNV"
                candidates.append({
                    "chrom": chrom,
                    "pos": int(pos_s),
                    "ref": ref,
                    "alt": alt,
                    "rsid": None if rsid == "." else rsid,
                    "filter": filt,
                    "qual": _safe_float(qual_s),
                    "gene": str(gene),
                    "mane_select_transcript": mane,
                    "hgvs_c": hgvs_c,
                    "hgvs_p": hgvs_p,
                    "consequence": str(consequence),
                    "variant_class": vclass,
                    "dp": dp,
                    "alt_reads": alt_reads,
                    "vaf": vaf,
                    "zygosity": zygosity,
                    "gq": gq,
                    "tlod": _safe_float(info.get("TLOD")),
                    "germq": _safe_float(info.get("GERMQ")),
                    "roq": _safe_float(info.get("ROQ")),
                    "revel": revel,
                    "alphamissense": am,
                    "spliceai_max": spliceai,
                    "gnomad_v4_grpmax_faf95": af_pop,
                })
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    ti_tv = round(transitions / transversions, 2) if transversions > 0 else None
    qc_summary = {
        "total_raw_variants": total_raw,
        "pass_variants": pass_count,
        "retained_candidates": len(candidates),
        "dp_histogram": dp_bins,
        "ti_tv_ratio": ti_tv,
    }
    return candidates, qc_summary


def create_temp_vcf_path(job_id: str) -> Path:
    base = Path("/tmp") if Path("/tmp").exists() else Path(tempfile.gettempdir())
    return base / f"{job_id}.vcf.gz"
