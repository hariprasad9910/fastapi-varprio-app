// Isomorphic deterministic 4-domain scoring & wet-lab engine (exact mirror of backend/app/scoring.py)
import type { CalibratedPredictor, EvidenceCriterion, GermlineAssessment, SomaticAssessment } from "../types/case";
import { ACMG_SF_V33_GENES, CHIP_CONTEXT_GENES, CHIP_TIER1_GENES, GENE_CONSTRAINTS, getCancerGeneRole } from "./referenceData";

export const STRENGTH_POINTS: Record<string, number> = {
  "Very Strong": 8,
  Strong: 4,
  "Moderate+": 3,
  Moderate: 2,
  Supporting: 1,
  "Stand-Alone": 0,
  Excluded: 0,
  Unmet: 0,
};

export function calibrateRevel(score: number | null | undefined): CalibratedPredictor {
  if (score === null || score === undefined) return { score: null, calibrated_code: "Missing", points: 0 };
  if (score >= 0.932) return { score, calibrated_code: "PP3_Strong", points: 4 };
  if (score >= 0.773) return { score, calibrated_code: "PP3_Moderate", points: 2 };
  if (score >= 0.644) return { score, calibrated_code: "PP3_Supporting", points: 1 };
  if (score <= 0.003) return { score, calibrated_code: "BP4_VeryStrong", points: -8 };
  if (score <= 0.016) return { score, calibrated_code: "BP4_Strong", points: -4 };
  if (score <= 0.183) return { score, calibrated_code: "BP4_Moderate", points: -2 };
  if (score <= 0.290) return { score, calibrated_code: "BP4_Supporting", points: -1 };
  return { score, calibrated_code: "Indeterminate", points: 0 };
}

export function calibrateAlphaMissense(score: number | null | undefined): CalibratedPredictor {
  if (score === null || score === undefined) return { score: null, calibrated_code: "Missing", points: 0 };
  if (score >= 0.990) return { score, calibrated_code: "PP3_Strong", points: 4 };
  if (score >= 0.972) return { score, calibrated_code: "PP3_Moderate+", points: 3 };
  if (score >= 0.906) return { score, calibrated_code: "PP3_Moderate", points: 2 };
  if (score >= 0.792) return { score, calibrated_code: "PP3_Supporting", points: 1 };
  if (score <= 0.070) return { score, calibrated_code: "BP4_Moderate+", points: -3 };
  if (score <= 0.099) return { score, calibrated_code: "BP4_Moderate", points: -2 };
  if (score <= 0.169) return { score, calibrated_code: "BP4_Supporting", points: -1 };
  return { score, calibrated_code: "Indeterminate", points: 0 };
}

export function calibrateSpliceAI(maxDelta: number | null | undefined): CalibratedPredictor {
  if (maxDelta === null || maxDelta === undefined) return { max_delta: null, calibrated_code: "Missing", points: 0 };
  if (maxDelta >= 0.20) return { max_delta: maxDelta, calibrated_code: "PP3_Supporting", points: 1 };
  if (maxDelta <= 0.10) return { max_delta: maxDelta, calibrated_code: "BP4_Supporting", points: -1 };
  return { max_delta: maxDelta, calibrated_code: "Indeterminate", points: 0 };
}

export function resolveLoeuf(gene: string, chrom: string, loeufV4?: number | null, loeufV2?: number | null) {
  const ref = GENE_CONSTRAINTS[gene.toUpperCase()];
  const isSex = ["x", "y"].includes(chrom.toLowerCase().replace("chr", ""));
  const v4 = loeufV4 ?? ref?.loeuf_v4 ?? null;
  const v2 = loeufV2 ?? ref?.loeuf_v2 ?? null;
  if (!isSex && v4 !== null) {
    return {
      loeuf_v4: v4,
      loeuf_source: "gnomAD_v4.1_autosome",
      loeuf_decile: ref?.decile ?? null,
      pli: ref?.pli ?? null,
      missense_z: ref?.missense_z ?? null,
      constrained: v4 < 0.60,
    };
  }
  if (v2 !== null) {
    return {
      loeuf_v4: v2,
      loeuf_source: "gnomAD_v2.1.1_sex_chrom",
      loeuf_decile: ref?.decile ?? null,
      pli: ref?.pli ?? null,
      missense_z: ref?.missense_z ?? null,
      constrained: v2 < 0.35,
    };
  }
  return {
    loeuf_v4: v4,
    loeuf_source: "unavailable",
    loeuf_decile: null,
    pli: ref?.pli ?? null,
    missense_z: ref?.missense_z ?? null,
    constrained: false,
  };
}

export function classifyBayesianPoints(total: number, ba1Met = false, somatic = false): string {
  if (ba1Met && !somatic) return "Benign";
  if (total >= 10) return somatic ? "Oncogenic" : "Pathogenic";
  if (total >= 6) return somatic ? "Likely Oncogenic" : "Likely Pathogenic";
  if (total >= 0) return "VUS";
  if (total >= -6) return "Likely Benign";
  return "Benign";
}

export function applyCriteriaOverrides(
  criteria: EvidenceCriterion[],
  overrides?: Record<string, { strength: string; status: string; direction?: string; reason?: string }>
): EvidenceCriterion[] {
  if (!overrides) return criteria;
  const out = [...criteria];
  const idxMap = new Map(out.map((c, i) => [c.code, i]));
  for (const [code, ov] of Object.entries(overrides)) {
    if (code === "PP5" || code === "BP6") continue;
    const direction = (ov.direction || (code.startsWith("B") || code.startsWith("SB") ? "benign" : "pathogenic")) as
      | "pathogenic"
      | "benign"
      | "neutral";
    const status = ov.status as EvidenceCriterion["status"];
    const strength = ov.strength as EvidenceCriterion["strength"];
    let pts = 0;
    if ((status === "met" || status === "benign_met") && strength !== "Stand-Alone") {
      const mag = STRENGTH_POINTS[strength] ?? 0;
      pts = direction === "benign" ? -mag : mag;
    }
    const next: EvidenceCriterion = {
      code,
      strength,
      points: pts,
      status,
      direction,
      source: "Curator override",
      reason: ov.reason || "Manual VCI strength override",
    };
    const i = idxMap.get(code);
    if (i !== undefined) out[i] = next;
    else out.push(next);
  }
  return out;
}

export function recomputeGermlineFromCriteria(
  existing: GermlineAssessment,
  overrides: Record<string, { strength: string; status: string; direction?: string; reason?: string }>
): GermlineAssessment {
  const criteria = applyCriteriaOverrides(existing.criteria, overrides);
  const pathPts = criteria.filter((c) => c.points > 0).reduce((a, c) => a + c.points, 0);
  const benignPts = criteria.filter((c) => c.points < 0).reduce((a, c) => a + c.points, 0);
  const total = pathPts + benignPts;
  const ba1 = criteria.some((c) => c.code === "BA1" && c.status === "benign_met");
  return {
    ...existing,
    criteria,
    pathogenic_points: pathPts,
    benign_points: benignPts,
    total_points: total,
    conflicting_evidence: pathPts >= 4 && benignPts <= -4,
    ba1_met: ba1,
    class: classifyBayesianPoints(total, ba1, false),
  };
}

export function recomputeSomaticFromCriteria(
  existing: SomaticAssessment,
  overrides: Record<string, { strength: string; status: string; direction?: string; reason?: string }>
): SomaticAssessment {
  const criteria = applyCriteriaOverrides(existing.horak_oncogenicity.criteria, overrides);
  const total = criteria.reduce((a, c) => a + c.points, 0);
  return {
    ...existing,
    horak_oncogenicity: {
      ...existing.horak_oncogenicity,
      criteria,
      total_points: total,
      class: classifyBayesianPoints(total, false, true),
    },
  };
}

export function calculateDiploidCn(tumorPurityPct: number, foldChange: number, isMaleSexChrom = false): number {
  const tp = Math.max(1, Math.min(100, tumorPurityPct));
  const cn = isMaleSexChrom
    ? (100 * foldChange - 1 * (100 - tp)) / tp
    : (200 * foldChange - 2 * (100 - tp)) / tp;
  return Number(Math.max(0, cn).toFixed(2));
}

export function calculateCcf(vaf: number, tumorPurityPct: number, ct = 2, cnNormal = 2, multiplicity = 1) {
  const rho = Math.max(0.01, Math.min(1.0, tumorPurityPct / 100));
  const m = Math.max(1, multiplicity);
  const ccf = (vaf * (rho * ct + (1 - rho) * cnNormal)) / (rho * m);
  const rounded = Number(Math.min(1.5, Math.max(0, ccf)).toFixed(2));
  const ambiguous = tumorPurityPct >= 42 && tumorPurityPct <= 58;

  let loh_status = "Subclonal / Low-Purity";
  if (vaf > (rho / 2) * 1.35) loh_status = "CN-LOH (2:0) / Amp (2:1)";
  else if (vaf >= (rho / 2) * 0.7) loh_status = "Diploid_Het";

  const clonality_label = rounded >= 0.8 ? "Clonal" : rounded < 0.5 ? "Subclonal" : "Intermediate";
  return {
    local_cn: ct,
    multiplicity: m,
    ccf: rounded,
    clonality_label,
    loh_status,
    ambiguous_multiplicity: ambiguous,
    ambiguous_warning: ambiguous
      ? `Ambiguous Multiplicity near ${Math.round(tumorPurityPct)}% purity — binomial peaks overlap (~15–40% of loci).`
      : null,
  };
}

export function detectChipFlag(gene: string, vaf: number) {
  const g = gene.toUpperCase();
  if (CHIP_TIER1_GENES.has(g) && vaf >= 0.02 && vaf <= 0.20) {
    return {
      is_chip_gene: true,
      chip_status: "CHIP_CANDIDATE",
      warning: `Canonical Tier 1 CHIP gene (${g}) at ${(vaf * 100).toFixed(1)}% VAF — evaluate leukocyte origin.`,
    };
  }
  if (CHIP_CONTEXT_GENES.has(g) && vaf >= 0.02 && vaf <= 0.20) {
    return {
      is_chip_gene: true,
      chip_status: "CHIP_CONTEXT_REVIEW",
      warning: `DNA-damage gene (${g}) at ${(vaf * 100).toFixed(1)}% VAF overlaps solid tumor, CHIP & germline.`,
    };
  }
  return { is_chip_gene: CHIP_TIER1_GENES.has(g) || CHIP_CONTEXT_GENES.has(g), chip_status: null, warning: null };
}

export function calculateNextcladeQc(penalties: Record<string, number>) {
  const score = Number(
    Object.values(penalties)
      .reduce((acc, v) => acc + (v * v) / 100, 0)
      .toFixed(2)
  );
  const status: "good" | "mediocre" | "bad" = score < 30 ? "good" : score < 100 ? "mediocre" : "bad";
  return { score, status, penalties };
}

export function scoreGermline(inp: Record<string, any>): GermlineAssessment {
  const gene = String(inp.gene || "UNKNOWN").toUpperCase();
  const chrom = String(inp.chrom || "chr1");
  const cons = String(inp.consequence || "").toLowerCase();
  const isLof = Boolean(
    inp.is_lof || ["stop_gained", "frameshift", "splice_acceptor", "splice_donor"].some((k) => cons.includes(k))
  );

  const revelCal = calibrateRevel(inp.revel);
  const amCal = calibrateAlphaMissense(inp.alphamissense);
  const spliceCal = calibrateSpliceAI(inp.spliceai_max);
  const constraint = resolveLoeuf(gene, chrom, inp.loeuf_v4, inp.loeuf_v2);
  const af = inp.gnomad_v4_grpmax_faf95 as number | null | undefined;
  const an = inp.gnomad_v4_an as number | null | undefined;
  const nhom = (inp.gnomad_v4_nhomalt as number | undefined) ?? 0;

  const criteria: EvidenceCriterion[] = [];
  let ba1Met = false;
  if (af != null && af > 0.05 && (an == null || an >= 2000) && !inp.bottlenecked_pop_only) {
    ba1Met = true;
    criteria.push({ code: "BA1", strength: "Stand-Alone", points: -8, status: "benign_met", direction: "benign" });
  }
  const bs1Met = Boolean(inp.bs1_met || (!ba1Met && af != null && af >= 0.0002 && !inp.bottlenecked_pop_only && !isLof));
  if (bs1Met) {
    criteria.push({ code: "BS1", strength: "Strong", points: -4, status: "benign_met", direction: "benign" });
  }

  let pvs1Applied = false;
  if (isLof) {
    const plus2 = String(inp.hgvs_c || "").toUpperCase().includes("+2T>C");
    if (plus2 && (inp.spliceai_max == null || inp.spliceai_max < 0.8) && !inp.rna_confirmed) {
      criteria.push({ code: "PVS1", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" });
    } else {
      pvs1Applied = true;
      criteria.push({ code: "PVS1", strength: "Very Strong", points: 8, status: "met", direction: "pathogenic" });
    }
  }
  if (inp.de_novo_confirmed) {
    criteria.push({ code: "PS2", strength: "Strong", points: 4, status: "met", direction: "pathogenic" });
  }

  const chosenPred = revelCal.score != null ? revelCal : amCal.score != null ? amCal : null;
  const predPts = chosenPred?.points ?? 0;
  const splicePts = spliceCal.points;
  const pm1Pts = inp.pm1_met ? 2 : 0;
  if (pm1Pts) criteria.push({ code: "PM1", strength: "Moderate", points: 2, status: "met", direction: "pathogenic" });

  const rawPp3 = Math.max(0, predPts, splicePts);
  if (pvs1Applied && rawPp3 > 0) {
    criteria.push({ code: "PP3", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" });
  } else if (rawPp3 > 0) {
    const capped = Math.min(rawPp3, Math.max(0, 4 - pm1Pts));
    if (capped > 0) {
      const lbl = ({ 4: "Strong", 3: "Moderate+", 2: "Moderate", 1: "Supporting" } as const)[capped as 1 | 2 | 3 | 4];
      criteria.push({ code: "PP3", strength: lbl, points: capped, status: "met", direction: "pathogenic" });
    }
  }

  const rawBp4 = Math.min(0, predPts, splicePts);
  if (rawBp4 < 0 && rawPp3 === 0 && !pvs1Applied) {
    const lbl = ({ [-8]: "Very Strong", [-4]: "Strong", [-3]: "Moderate+", [-2]: "Moderate", [-1]: "Supporting" } as const)[
      rawBp4 as -8 | -4 | -3 | -2 | -1
    ];
    criteria.push({ code: "BP4", strength: lbl, points: rawBp4, status: "benign_met", direction: "benign" });
  }

  const pp1Raw = Number(inp.pp1_points || 0);
  const pp4Raw = Number(inp.pp4_points || 0);
  if (pp1Raw > 0) criteria.push({ code: "PP1", strength: pp1Raw >= 4 ? "Strong" : pp1Raw >= 2 ? "Moderate" : "Supporting", points: pp1Raw, status: "met", direction: "pathogenic" });
  if (pp4Raw > 0) {
    const capPp4 = Math.min(pp4Raw, Math.max(0, 5 - pp1Raw));
    criteria.push({ code: "PP4", strength: capPp4 >= 2 ? "Moderate" : capPp4 === 1 ? "Supporting" : "Excluded", points: capPp4, status: capPp4 > 0 ? "met" : "excluded", direction: "pathogenic" });
  }
  if (inp.pp5_clinvar) criteria.push({ code: "PP5", strength: "Excluded", points: 0, status: "excluded", direction: "neutral" });

  const prelim = criteria.filter((c) => c.code !== "PM2").reduce((a, c) => a + c.points, 0);
  if ((af == null || af < 0.0002) && nhom === 0 && !ba1Met) {
    if (prelim === -1 && !pvs1Applied) {
      criteria.push({ code: "PM2", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" });
    } else {
      criteria.push({ code: "PM2", strength: "Supporting", points: 1, status: "met", direction: "pathogenic" });
    }
  }

  const pathPts = criteria.filter((c) => c.points > 0).reduce((a, c) => a + c.points, 0);
  const benignPts = criteria.filter((c) => c.points < 0).reduce((a, c) => a + c.points, 0);
  const total = pathPts + benignPts;
  return {
    class: classifyBayesianPoints(total, ba1Met, false),
    total_points: total,
    pathogenic_points: pathPts,
    benign_points: benignPts,
    conflicting_evidence: pathPts >= 4 && benignPts <= -4,
    ba1_met: ba1Met,
    is_acmg_sf_v33: ACMG_SF_V33_GENES.has(gene),
    constraint,
    criteria,
  };
}

export function scoreSomatic(inp: Record<string, any>, tumorPurityPct = 60): SomaticAssessment {
  const gene = String(inp.gene || "UNKNOWN").toUpperCase();
  const role = getCancerGeneRole(gene);
  const isLof = Boolean(inp.is_lof);
  const vaf = Number(inp.vaf || 0);
  const criteria: EvidenceCriterion[] = [];

  if (isLof) {
    if (role === "TSG" || role === "Dual") {
      criteria.push({ code: "OVS1", strength: "Very Strong", points: 8, status: "met", direction: "pathogenic" });
    } else {
      criteria.push({ code: "OVS1", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" });
    }
  }
  const os1 = Boolean(inp.os1_met);
  if (os1) criteria.push({ code: "OS1", strength: "Strong", points: 4, status: "met", direction: "pathogenic" });
  const posN = Number(inp.hotspot_pos_samples || 0);
  const aaN = Number(inp.hotspot_same_aa_samples || 0);
  const os3 = posN >= 50 && aaN >= 10;
  const om3 = !os3 && ((posN < 50 && aaN >= 10) || (posN >= 10 && posN < 50 && aaN < 10));
  if (os3) criteria.push({ code: "OS3", strength: "Strong", points: 4, status: "met", direction: "pathogenic" });
  else if (om3) criteria.push({ code: "OM3", strength: "Moderate", points: 2, status: "met", direction: "pathogenic" });
  else if (aaN > 0 && aaN < 10) criteria.push({ code: "OP3", strength: "Supporting", points: 1, status: "met", direction: "pathogenic" });

  if (inp.om1_domain) {
    criteria.push(
      os1 || os3
        ? { code: "OM1", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" }
        : { code: "OM1", strength: "Moderate", points: 2, status: "met", direction: "pathogenic" }
    );
  }
  const om1Active = criteria.some((c) => c.code === "OM1" && c.status === "met");
  if (inp.om4_missense_same_residue) {
    criteria.push(
      os1 || os3 || om1Active
        ? { code: "OM4", strength: "Excluded", points: 0, status: "excluded", direction: "pathogenic" }
        : { code: "OM4", strength: "Moderate", points: 2, status: "met", direction: "pathogenic" }
    );
  }

  if ((inp.revel != null && inp.revel > 0.75) || (inp.alphamissense != null && inp.alphamissense >= 0.792) || (inp.spliceai_max != null && inp.spliceai_max >= 0.2)) {
    criteria.push({ code: "OP1", strength: "Supporting", points: 1, status: "met", direction: "pathogenic" });
  }
  const af = inp.gnomad_non_cancer_af ?? inp.gnomad_v4_grpmax_faf95;
  if (af == null || af < 0.0001) criteria.push({ code: "OP4", strength: "Supporting", points: 1, status: "met", direction: "pathogenic" });

  const total = criteria.reduce((a, c) => a + c.points, 0);
  return {
    gene_cancer_role: role,
    horak_oncogenicity: { class: classifyBayesianPoints(total, false, true), total_points: total, criteria },
    amp_actionability: { tier: "Tier III", therapies: [] },
    clonality: calculateCcf(vaf, tumorPurityPct),
    chip_flag: detectChipFlag(gene, vaf),
    suspected_germline_flag: vaf > 0.4,
  };
}

export function recommendOrthogonalValidation(inp: Record<string, any>) {
  const domain = String(inp.domain || "germline");
  const vclass = String(inp.variant_class || "SNV").toUpperCase();
  const filt = String(inp.filter || "PASS").toUpperCase();
  const dp = Number(inp.dp || 0);
  const vaf = Number(inp.vaf || 0);
  const qual = inp.qual as number | null | undefined;
  const spliceai = Number(inp.spliceai_max || 0);
  const inRep = Boolean(inp.in_homopolymer || inp.in_pseudogene || inp.in_segdup);

  if (domain === "pathogen" || vclass === "AMR") return { required: true, method: "Phenotypic AST / DST (EUCAST/CLSI)", rationale: "Confirm WGS AMR via phenotypic AST." };
  if (vclass === "CNV" || (inp.exon_count_cnv || 0) >= 2) return { required: true, method: "MLPA / qPCR", rationale: "Dosage validation required." };
  if (vclass === "SV" || (inp.sv_size_bp || 0) > 300) return { required: true, method: "Optical Genome Mapping / Long-Read", rationale: "Large SV exceeds Sanger range." };
  if (vclass === "FUSION" || spliceai >= 0.2) return { required: true, method: "Targeted RNA-seq / RT-PCR", rationale: "Splicing/fusion RNA confirmation." };
  if (domain === "somatic" && vaf < 0.15) return { required: true, method: "Droplet Digital PCR (ddPCR)", rationale: "Low-VAF (<15%) requires ddPCR." };
  if (
    domain === "germline" &&
    vclass === "SNV" &&
    filt === "PASS" &&
    dp >= 20 &&
    ((vaf >= 0.3 && vaf <= 0.6) || vaf >= 0.9) &&
    (qual == null || qual >= 100) &&
    !inRep
  ) {
    return { required: false, method: "No Routine Confirmation Required", rationale: "High-confidence germline SNV (~$240 saved).", estimated_savings_usd: 240 };
  }
  return { required: true, method: "Bidirectional Sanger Sequencing", rationale: "Indel/borderline/repeat requires Sanger." };
}
