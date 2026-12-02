"""Publication-quality Matplotlib/Seaborn + ReportLab figure & report exporter (PNG, Vector PDF, LZW TIFF)."""
from __future__ import annotations

import io
import math
from typing import Literal

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np
from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.schemas import PipelineRunResponse, VariantCandidate

ACMG_COLORS = {
    "Pathogenic": "#D62728",
    "Likely Pathogenic": "#FF7F0E",
    "VUS": "#1F77B4",
    "Likely Benign": "#7F7F7F",
    "Benign": "#BDBDBD",
}

CONCISE_STAGE_LABELS = {
    1: "S1: Technical QC",
    2: "S2: Population AF",
    3: "S3: Consequence/MANE",
    4: "S4: In Silico/LOEUF",
    5: "S5: Segregation/CCF",
    6: "S6: Phenotype/Tier",
    7: "S7: SV & Visual QC",
    8: "S8: RNA-seq/Functional",
}

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9.5,
    "axes.titlesize": 11,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.5,
    "xtick.labelsize": 8.5,
    "ytick.labelsize": 8.5,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "figure.facecolor": "white",
    "axes.facecolor": "#FAFBFD",
})


def _chrom_to_num(chrom: str) -> int:
    c = chrom.lower().replace("chr", "")
    if c == "x":
        return 23
    if c == "y":
        return 24
    if c in {"m", "mt"}:
        return 25
    try:
        return int(c)
    except ValueError:
        return 26


def _all_variants_pool(result: PipelineRunResponse) -> list[VariantCandidate]:
    seen: dict[str, VariantCandidate] = {}
    for v in result.out_of_scope_sample + result.filtered_variants_sample + result.candidates:
        seen[v.variant_id] = v
    return list(seen.values())


def _background_variants(result: PipelineRunResponse) -> list[VariantCandidate]:
    cand_ids = {v.variant_id for v in result.candidates}
    seen: dict[str, VariantCandidate] = {}
    for v in result.out_of_scope_sample + result.filtered_variants_sample:
        if v.variant_id not in cand_ids:
            seen[v.variant_id] = v
    return list(seen.values())


def _draw_stage_funnel(ax: plt.Axes, result: PipelineRunResponse) -> None:
    stages = result.stage_funnel
    labels = [CONCISE_STAGE_LABELS.get(s.stage_number, f"S{s.stage_number}: {s.stage_name[:20]}") for s in stages]
    counts = [s.retained_count for s in stages]
    y = np.arange(len(stages))[::-1]

    palette = plt.cm.viridis(np.linspace(0.18, 0.85, len(stages)))
    bars = ax.barh(y, counts, color=palette, edgecolor="#1E293B", linewidth=0.6, height=0.62)
    ax.set_yticks(y)
    ax.set_yticklabels(labels, fontsize=8.5)
    ax.set_xlabel("Retained Variant Count")
    scope_tag = f" | {result.out_of_scope_label}" if result.out_of_scope_label else ""
    ax.set_title(f"8-Stage Funnel ({result.assay_display_name} | {result.mode.upper()}{scope_tag})")
    ax.grid(axis="x", linestyle="--", alpha=0.35)

    max_c = max(counts) if counts else 1
    for bar, st in zip(bars, stages):
        w = bar.get_width()
        ax.text(
            w + max(max_c * 0.02, 0.15),
            bar.get_y() + bar.get_height() / 2,
            f"{st.retained_count} ({st.retention_pct:.0f}%)",
            va="center",
            fontsize=8,
            color="#0F172A",
            fontweight="bold",
        )
    ax.set_xlim(0, max_c * 1.28 + 1)


def _variant_color(v: VariantCandidate, is_somatic: bool) -> str:
    if is_somatic and v.somatic_oncogenicity:
        if v.somatic_oncogenicity == "Oncogenic":
            return ACMG_COLORS["Pathogenic"]
        if v.somatic_oncogenicity == "Likely Oncogenic":
            return ACMG_COLORS["Likely Pathogenic"]
        if v.somatic_oncogenicity == "VUS":
            return ACMG_COLORS["VUS"]
    return ACMG_COLORS.get(v.acmg_class, "#1F77B4")


def _draw_acmg_exomiser_quadrant(
    ax: plt.Axes, result: PipelineRunResponse, highlight_genes: set[str]
) -> None:
    cands = result.candidates
    bg_vars = _background_variants(result)
    is_somatic = result.analysis_context.value == "somatic"

    if bg_vars:
        bg_x = [v.exomiser_score if v.exomiser_score is not None else 0.20 for v in bg_vars]
        bg_y = [
            (v.vicc_points if (is_somatic and v.vicc_points is not None) else (v.acmg_points if v.acmg_points != 0 else (-2 if v.af_popmax and v.af_popmax >= 0.01 else 0)))
            for v in bg_vars
        ]
        ax.scatter(bg_x, bg_y, c="#94A3B8", s=25, alpha=0.35, zorder=2, label="Filtered / Background")

    if not cands and not bg_vars:
        ax.text(0.5, 0.5, "No prioritized variants passed Stage 6", ha="center", va="center")
        ax.set_title("Classification Points vs. Priority Score")
        return

    y_vals: list[int] = []
    placed_pts: list[tuple[float, float]] = []
    for v in cands:
        exo = v.exomiser_score if v.exomiser_score is not None else 0.0
        pts = v.vicc_points if (is_somatic and v.vicc_points is not None) else v.acmg_points
        y_vals.append(pts)
        color = _variant_color(v, is_somatic)
        is_hl = v.gene_of_interest_match or v.gene.upper() in highlight_genes
        size = 155 if is_hl else 120
        edge = "#000000" if is_hl else "#1E293B"
        lw = 1.4 if is_hl else 0.8
        ax.scatter(exo, pts, c=color, marker="*", s=size, edgecolors=edge, linewidths=lw, alpha=0.95, zorder=5)

        if is_hl or pts >= 6 or exo >= result.config.exomiser_score_min or len(cands) <= 8:
            tag = f"{v.gene}*" if is_hl else v.gene
            # Stagger annotation offset if another marker is nearby
            clash = sum(1 for px, py in placed_pts if abs(px - exo) < 0.08 and abs(py - pts) < 1.2)
            dx, dy = (6, 5) if clash % 2 == 0 else (-42, -12 - 8 * (clash // 2))
            placed_pts.append((exo, float(pts)))
            ax.annotate(
                f"{tag} ({pts:+d})",
                (exo, pts),
                xytext=(dx, dy),
                textcoords="offset points",
                fontsize=7.8,
                fontweight="bold" if (is_hl or pts >= 6) else "normal",
                color="#0F172A",
                zorder=6,
            )

    ax.axvline(result.config.exomiser_score_min, color="#0284C7", linestyle="--", linewidth=1.1, label=f"Priority ≥ {result.config.exomiser_score_min}")
    ax.axhline(6, color="#DC2626", linestyle="--", linewidth=1.1, label="Likely Onc/Path (≥6)")
    ax.axhline(10, color="#991B1B", linestyle=":", linewidth=1.1, label="Oncogenic/Path (≥10)")
    ax.axvspan(result.config.exomiser_score_min, 1.05, ymin=0.45, color="#FEF2F2", alpha=0.30, zorder=1)

    ax.set_xlim(-0.04, 1.06)
    all_y = y_vals + ([v.acmg_points for v in bg_vars] if bg_vars else []) + [-2, 12]
    ax.set_ylim(min(all_y) - 1.5, max(all_y) + 2.5)
    ax.set_xlabel("Phenotype / Biomarker Priority Score")
    ax.set_ylabel("VICC Oncogenicity Pts" if is_somatic else "ClinGen ACMG Points")
    ax.set_title("VICC Oncogenicity vs. Biomarker Priority" if is_somatic else "ACMG Points vs. Phenotype Priority")
    ax.grid(True, linestyle="--", alpha=0.3)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=2, fontsize=7.5, framealpha=0.92)


def _draw_af_constraint_landscape(
    ax: plt.Axes, result: PipelineRunResponse, highlight_genes: set[str]
) -> None:
    pool = _all_variants_pool(result)
    if not pool:
        ax.text(0.5, 0.5, "No variant frequency data", ha="center", va="center")
        return

    is_somatic = result.analysis_context.value == "somatic"
    bg_x, bg_y = [], []
    placed_af: list[tuple[float, float]] = []
    for v in pool:
        af = v.af_popmax if (v.af_popmax is not None and v.af_popmax > 0) else 1e-7
        log_af = math.log10(af)
        loeuf = v.loeuf if v.loeuf is not None else 0.75
        if v.passed_pipeline:
            c = _variant_color(v, is_somatic)
            s = 145 if (v.gene_of_interest_match or v.gene.upper() in highlight_genes) else 120
            ax.scatter(log_af, loeuf, c=c, marker="*", s=s, alpha=0.95, edgecolors="#0F172A", linewidths=0.8, zorder=5)
            clash = sum(1 for px, py in placed_af if abs(px - log_af) < 0.45 and abs(py - loeuf) < 0.06)
            dy = 5 if clash == 0 else (-11 if clash == 1 else 13)
            placed_af.append((log_af, loeuf))
            ax.annotate(v.gene, (log_af, loeuf), xytext=(5, dy), textcoords="offset points", fontsize=7.8, fontweight="bold", zorder=6)
        else:
            bg_x.append(log_af)
            bg_y.append(loeuf)

    if bg_x:
        ax.scatter(bg_x, bg_y, c="#94A3B8", s=25, alpha=0.35, zorder=2, label="Filtered / Background")

    ax.axvline(math.log10(max(result.config.dom_af_popmax, 1e-7)), color="#DC2626", linestyle="--", linewidth=1.1, label=f"Track A Dom <{result.config.dom_af_popmax}")
    ax.axvline(math.log10(max(result.config.rec_af_popmax, 1e-7)), color="#2563EB", linestyle="--", linewidth=1.1, label=f"Track B Rec <{result.config.rec_af_popmax}")
    ax.axhline(result.config.loeuf_max, color="#7C3AED", linestyle="-.", linewidth=1.1, label=f"gnomAD v4.1 LOEUF < {result.config.loeuf_max}")

    ax.set_xlabel("log10(gnomAD AF_popmax) [1e-7 = Absent]")
    ax.set_ylabel("gnomAD Gene Constraint (LOEUF)")
    ax.set_title("Population AF Tracks vs. Haploinsufficiency Constraint")
    ax.grid(True, linestyle="--", alpha=0.3)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=2, fontsize=7.5, framealpha=0.92)


def _draw_insilico_heatmap(ax: plt.Axes, result: PipelineRunResponse) -> None:
    top = result.candidates[:15]
    if not top:
        ax.text(0.5, 0.5, "No prioritized variants for heatmap", ha="center", va="center")
        ax.set_title("In-Silico Consensus Heatmap")
        return

    metrics = ["REVEL", "AlphaMiss", "CADD/40", "SpliceAI", "PhyloP/10", "1-LOEUF", "Priority"]
    mat = np.full((len(top), len(metrics)), np.nan)
    row_labels = []
    for i, v in enumerate(top):
        star = "* " if v.gene_of_interest_match else ""
        row_labels.append(f"{star}{v.gene} ({v.primary_inheritance[:7]})")
        if v.revel is not None:
            mat[i, 0] = min(1.0, max(0.0, v.revel))
        if v.alphamissense is not None:
            mat[i, 1] = min(1.0, max(0.0, v.alphamissense))
        if v.cadd is not None:
            mat[i, 2] = min(1.0, max(0.0, v.cadd / 40.0))
        if v.spliceai_max is not None:
            mat[i, 3] = min(1.0, max(0.0, v.spliceai_max))
        if v.phylop100 is not None:
            mat[i, 4] = min(1.0, max(0.0, v.phylop100 / 10.0))
        if v.loeuf is not None:
            mat[i, 5] = min(1.0, max(0.0, 1.0 - min(1.0, v.loeuf)))
        if v.exomiser_score is not None:
            mat[i, 6] = min(1.0, max(0.0, v.exomiser_score))

    masked = np.ma.masked_invalid(mat)
    cmap = plt.cm.YlOrRd.with_extremes(bad="#E2E8F0")
    im = ax.imshow(masked, cmap=cmap, aspect="auto", vmin=0, vmax=1)
    ax.set_xticks(np.arange(len(metrics)))
    ax.set_xticklabels(metrics, rotation=25, ha="right", fontsize=8)
    ax.set_yticks(np.arange(len(top)))
    ax.set_yticklabels(row_labels, fontsize=8.2)
    ax.set_title("ClinGen In-Silico & Constraint Consensus")

    for i in range(len(top)):
        for j in range(len(metrics)):
            val = mat[i, j]
            txt = "—" if np.isnan(val) else f"{val:.2f}"
            color = "white" if (not np.isnan(val) and val > 0.65) else "#0F172A"
            ax.text(j, i, txt, ha="center", va="center", fontsize=7.2, color=color)

    plt.colorbar(im, ax=ax, fraction=0.035, pad=0.03, label="Normalized Score")


def _draw_genotype_ab_qc(ax: plt.Axes, result: PipelineRunResponse) -> None:
    pool = _all_variants_pool(result)
    pts_par = []
    bg_pts = []
    pass_pts = []

    for v in pool:
        vaf_ab = v.tumor_vaf if (v.variant_origin == "Somatic" and v.tumor_vaf is not None) else v.proband_ab
        if v.proband_dp is not None and vaf_ab is not None:
            if v.passed_pipeline:
                pass_pts.append((v.proband_dp, vaf_ab, v.gene, v.sanger_required, v.acmg_class))
            else:
                bg_pts.append((v.proband_dp, vaf_ab))
        if result.mode == "trio":
            for pdp, pab in ((v.mother_dp, v.mother_ab), (v.father_dp, v.father_ab)):
                if pdp is not None and pab is not None and pab > 0:
                    pts_par.append((pdp, pab))

    if bg_pts:
        ax.scatter([p[0] for p in bg_pts], [p[1] for p in bg_pts], c="#94A3B8", s=25, alpha=0.35, zorder=2, label="Filtered / Background")

    if pts_par:
        ax.scatter([p[0] for p in pts_par], [p[1] for p in pts_par], c="#9333EA", marker="^", s=45, alpha=0.65, zorder=3, label="Parental Calls (AB)")

    for dp, ab, gene, sanger, acmg_cls in pass_pts:
        c = "#D62728" if acmg_cls == "Pathogenic" else ("#F59E0B" if sanger else "#16A34A")
        ax.scatter(dp, ab, c=c, marker="*", s=120, alpha=0.95, edgecolors="#0F172A", linewidths=0.7, zorder=5)
        lbl = f"{gene} (QC)" if sanger else gene
        ax.annotate(lbl, (dp, ab), xytext=(5, 4), textcoords="offset points", fontsize=7.5, fontweight="bold", color="#0F172A", zorder=6)

    if result.analysis_context.value == "somatic":
        s_vaf = result.config.effective_somatic_min_vaf()
        s_dp = result.config.effective_somatic_min_dp()
        ax.axhline(s_vaf, color="#15803D", linestyle="--", linewidth=1.1, label=f"Somatic VAF ≥ {s_vaf}")
        ax.axvline(s_dp, color="#2563EB", linestyle="--", linewidth=1.0, label=f"Tumor DP ≥ {s_dp}x")
    else:
        ax.axhspan(result.config.het_ab_min, result.config.het_ab_max, color="#DCFCE7", alpha=0.25, label=f"Het AB [{result.config.het_ab_min}-{result.config.het_ab_max}]")
        ax.axhline(result.config.hom_ab_min, color="#15803D", linestyle="--", linewidth=1.0, label=f"Hom AB ≥ {result.config.hom_ab_min}")
        ax.axhline(result.config.parent_ref_ab_max, color="#9333EA", linestyle=":", linewidth=1.1, label=f"Parent Ref ≤ {result.config.parent_ref_ab_max}")
        ax.axvline(result.config.sanger_dp_threshold, color="#D97706", linestyle="--", linewidth=1.0, label=f"Sanger DP < {result.config.sanger_dp_threshold}x")

    ax.set_ylim(-0.04, 1.06)
    ax.set_xlabel("Read Depth (DP)")
    ax.set_ylabel("Allele Balance / Tumor VAF")
    ax.set_title("Stage 1 & 7 Genotype QC: VAF / AB vs. Depth")
    ax.grid(True, linestyle="--", alpha=0.3)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=3, fontsize=7.2, framealpha=0.92)


def _draw_genome_architecture(ax: plt.Axes, result: PipelineRunResponse) -> None:
    cands = result.candidates
    chroms = list(range(1, 24))
    chrom_labels = [str(i) for i in range(1, 23)] + ["X"]
    ax.set_xticks(chroms)
    ax.set_xticklabels(chrom_labels, fontsize=7.5)
    for c in chroms:
        ax.axvline(c, color="#E2E8F0", linewidth=0.8, zorder=1)

    if not cands:
        ax.text(12, 0.5, "No prioritized variants", ha="center", va="center")
        ax.set_title("Genomic Architecture of Prioritized Candidates")
        return

    is_somatic = result.analysis_context.value == "somatic"
    placed_arch: list[tuple[int, float]] = []
    for v in cands:
        cnum = _chrom_to_num(v.chrom)
        if cnum > 23:
            cnum = 23
        y = v.composite_rank_score
        color = _variant_color(v, is_somatic)
        ax.scatter(cnum, y, c=color, marker="*", s=140 if v.gene_of_interest_match else 115, edgecolors="#0F172A", linewidths=0.7, zorder=4)
        clash = sum(1 for px, py in placed_arch if abs(px - cnum) <= 1 and abs(py - y) < 0.05)
        dy = 7 if clash % 2 == 0 else -13
        placed_arch.append((cnum, y))
        ax.annotate(v.gene, (cnum, y), xytext=(0, dy), textcoords="offset points", ha="center", fontsize=7.8, fontweight="bold" if v.gene_of_interest_match else "normal")

    ax.set_xlim(0.3, 23.8)
    ys = [v.composite_rank_score for v in cands]
    ax.set_ylim(min(ys) - 0.15, max(ys) + 0.18)
    ax.set_xlabel("Chromosome")
    ax.set_ylabel("Composite Priority Score")
    ax.set_title("Genomic Architecture of Prioritized Candidates")
    lbls = (
        [("Oncogenic", ACMG_COLORS["Pathogenic"]), ("Likely Oncogenic", ACMG_COLORS["Likely Pathogenic"]), ("VUS", ACMG_COLORS["VUS"])]
        if is_somatic
        else list(ACMG_COLORS.items())[:3]
    )
    patches = [mpatches.Patch(color=col, label=lbl) for lbl, col in lbls]
    ax.legend(handles=patches, loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=3, fontsize=7.8, framealpha=0.92)


def _draw_multiomic_rna(ax: plt.Axes, result: PipelineRunResponse) -> None:
    rna_vars = [v for v in result.candidates if v.rna_z_score is not None or v.rna_dpsi is not None]
    if not rna_vars:
        ax.text(
            0.5,
            0.5,
            "No DROP RNA-seq (OUTRIDER/FRASER) data attached.\nUpload RNA-seq TSV or load a reference Trio cohort with RNA-seq data.",
            ha="center",
            va="center",
            fontsize=9,
            color="#475569",
        )
        ax.set_title("Stage 8 Multi-Omic Validation (OUTRIDER |Z| vs. FRASER |ΔΨ|)")
        return

    for v in rna_vars:
        z = abs(v.rna_z_score) if v.rna_z_score is not None else 0.0
        dpsi = abs(v.rna_dpsi) if v.rna_dpsi is not None else 0.0
        c = "#DC2626" if v.ps3_upgraded else "#64748B"
        ax.scatter(z, dpsi, c=c, marker="*" if v.ps3_upgraded else "o", s=140 if v.ps3_upgraded else 65, edgecolors="#0F172A", linewidths=0.8, zorder=4)
        label = f"{v.gene} ({'PS3+' if v.ps3_upgraded else 'NS'})"
        ax.annotate(label, (z, dpsi), xytext=(5, 4), textcoords="offset points", fontsize=8, fontweight="bold" if v.ps3_upgraded else "normal")

    ax.axvline(result.config.rna_z_min, color="#2563EB", linestyle="--", linewidth=1.1, label=f"OUTRIDER |Z| > {result.config.rna_z_min}")
    ax.axhline(result.config.rna_dpsi_min, color="#DC2626", linestyle="--", linewidth=1.1, label=f"FRASER |ΔΨ| ≥ {result.config.rna_dpsi_min}")
    ax.set_xlabel("OUTRIDER Expression Outlier |Z-score|")
    ax.set_ylabel("FRASER Splicing Outlier |ΔΨ|")
    ax.set_title("Stage 8 Multi-Omic RNA-seq Rescue (PS3 Functional Validation)")
    ax.grid(True, linestyle="--", alpha=0.3)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=2, fontsize=7.8, framealpha=0.92)


def render_chart_bytes(
    result: PipelineRunResponse,
    chart_id: str,
    fmt: Literal["png", "pdf", "tiff"] = "png",
    dpi: int = 300,
    highlight_genes: list[str] | None = None,
) -> bytes:
    """Render any single figure or the 6-panel composite figure in Publication Quality PNG, Vector PDF, or Lossless LZW TIFF."""
    hl_set = {g.strip().upper() for g in (highlight_genes or []) if g.strip()}

    if chart_id == "composite_summary":
        fig, axes = plt.subplots(3, 2, figsize=(16, 14), constrained_layout=True)
        fig.get_layout_engine().set(w_pad=0.06, h_pad=0.08, hspace=0.08, wspace=0.06)
        _draw_stage_funnel(axes[0, 0], result)
        _draw_acmg_exomiser_quadrant(axes[0, 1], result, hl_set)
        _draw_af_constraint_landscape(axes[1, 0], result, hl_set)
        _draw_genotype_ab_qc(axes[1, 1], result)
        _draw_insilico_heatmap(axes[2, 0], result)
        _draw_genome_architecture(axes[2, 1], result)
        oos = f" ({result.out_of_scope_label})" if result.out_of_scope_label else ""
        fig.suptitle(
            f"VarPrio Publication Quality Report — {result.assay_display_name} | {result.mode.upper()} ({result.input_schema}) | "
            f"In-Scope: {result.in_scope_variants_count} → {result.prioritized_count} SNVs{oos} | SVs: {result.sv_prioritized_count}",
            fontsize=12.5,
            fontweight="bold",
        )
    else:
        figsize = (10.5, 6.5) if chart_id == "insilico_heatmap" else (9.5, 6.0)
        fig, ax = plt.subplots(figsize=figsize, constrained_layout=True)
        if chart_id == "stage_funnel":
            _draw_stage_funnel(ax, result)
        elif chart_id == "acmg_exomiser_quadrant":
            _draw_acmg_exomiser_quadrant(ax, result, hl_set)
        elif chart_id == "af_constraint_landscape":
            _draw_af_constraint_landscape(ax, result, hl_set)
        elif chart_id == "insilico_heatmap":
            _draw_insilico_heatmap(ax, result)
        elif chart_id == "genotype_ab_qc":
            _draw_genotype_ab_qc(ax, result)
        elif chart_id == "genome_architecture":
            _draw_genome_architecture(ax, result)
        elif chart_id == "multiomic_rna_volcano":
            _draw_multiomic_rna(ax, result)
        else:
            _draw_stage_funnel(ax, result)

    buf = io.BytesIO()
    if fmt == "pdf":
        fig.savefig(buf, format="pdf", bbox_inches="tight")
    elif fmt == "tiff":
        png_buf = io.BytesIO()
        fig.savefig(png_buf, format="png", dpi=dpi, bbox_inches="tight")
        png_buf.seek(0)
        img = Image.open(png_buf).convert("RGB")
        img.save(buf, format="TIFF", compression="tiff_lzw", dpi=(dpi, dpi))
    else:
        fig.savefig(buf, format="png", dpi=dpi, bbox_inches="tight")

    plt.close(fig)
    buf.seek(0)
    return buf.getvalue()


def render_pdf_clinical_report(
    result: PipelineRunResponse,
    highlight_genes: list[str] | None = None,
) -> bytes:
    """Generate a publication-quality multi-page PDF report with tables + embedded composite figures."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=0.55 * inch, bottomMargin=0.55 * inch, leftMargin=0.55 * inch, rightMargin=0.55 * inch)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleCustom", parent=styles["Title"], fontSize=16, textColor=colors.HexColor("#0F172A"), spaceAfter=6)
    h2_style = ParagraphStyle("H2Custom", parent=styles["Heading2"], fontSize=12, textColor=colors.HexColor("#1E3A8A"), spaceBefore=10, spaceAfter=4)
    body_style = ParagraphStyle("BodyCustom", parent=styles["BodyText"], fontSize=9, leading=12)

    story = []
    story.append(Paragraph(f"VarPrio Clinical Variant Prioritization Report — {result.assay_display_name}", title_style))
    oos_txt = f" ({result.out_of_scope_label})" if result.out_of_scope_label else ""
    story.append(
        Paragraph(
            f"<b>Run ID:</b> {result.run_id} &nbsp;|&nbsp; <b>Assay:</b> {result.assay_display_name} &nbsp;|&nbsp; "
            f"<b>Mode:</b> {result.mode.upper()} &nbsp;|&nbsp; <b>Input Schema:</b> {result.input_schema} &nbsp;|&nbsp; "
            f"<b>In-Scope Funnel:</b> {result.in_scope_variants_count} → {result.prioritized_count} SNVs/Indels{oos_txt} "
            f"&nbsp;|&nbsp; <b>SVs/CNVs:</b> {result.sv_prioritized_count}",
            body_style,
        )
    )
    if result.config.target_genes:
        story.append(
            Paragraph(
                f"<b>Gene-of-Interest Optimization ({result.config.gene_optimization_mode.value}):</b> "
                + ", ".join(result.config.target_genes),
                body_style,
            )
        )
    if result.hpo_terms:
        story.append(Paragraph(f"<b>HPO Phenotype Terms:</b> {', '.join(result.hpo_terms)}", body_style))
    story.append(Spacer(1, 8))

    # Stage Funnel Table
    story.append(Paragraph("1. Stage-by-Stage Attrition Summary", h2_style))
    funnel_data = [["Stage", "Name", "In", "Retained", "Filtered", "Retention %"]]
    for st in result.stage_funnel:
        funnel_data.append([str(st.stage_number), st.stage_name[:42], str(st.input_count), str(st.retained_count), str(st.filtered_count), f"{st.retention_pct:.1f}%"])
    ft = Table(funnel_data, colWidths=[0.5 * inch, 2.9 * inch, 0.7 * inch, 0.8 * inch, 0.8 * inch, 0.9 * inch])
    ft.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ])
    )
    story.append(ft)
    story.append(Spacer(1, 10))

    # Top Candidates Table
    story.append(Paragraph("2. Top Prioritized Variants (Germline Class 1–5 & Somatic Tier I–IV)", h2_style))
    cand_data = [["Gene", "Origin", "Variant", "Inheritance / VAF", "AF_popmax", "Classification & Tier ID", "QC"]]
    for v in result.candidates[:20]:
        af_s = f"{v.af_popmax:.2e}" if v.af_popmax is not None else "0"
        qc_s = "Sanger" if v.sanger_required else "NGS OK"
        gene_lbl = f"*{v.gene}" if v.gene_of_interest_match else v.gene
        inh_s = v.phasing_note if (v.variant_origin == "Somatic" and v.phasing_note) else v.primary_inheritance[:16]
        cand_data.append([gene_lbl, v.variant_origin[:8], v.variant_id[:20], inh_s[:18], af_s, f"{v.unified_tier_id[:26]} ({v.acmg_points:+d})", qc_s])

    ct = Table(cand_data, colWidths=[0.7 * inch, 0.65 * inch, 1.35 * inch, 1.15 * inch, 0.7 * inch, 1.85 * inch, 0.55 * inch])
    ct.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ])
    )
    story.append(ct)
    story.append(Spacer(1, 12))

    story.append(Paragraph("3. Integrated Multi-Panel Analytical Visualizations (Publication Quality)", h2_style))
    comp_png = render_chart_bytes(result, "composite_summary", fmt="png", dpi=300, highlight_genes=highlight_genes)
    img_stream = io.BytesIO(comp_png)
    story.append(RLImage(img_stream, width=7.2 * inch, height=6.3 * inch))

    doc.build(story)
    buf.seek(0)
    return buf.getvalue()
