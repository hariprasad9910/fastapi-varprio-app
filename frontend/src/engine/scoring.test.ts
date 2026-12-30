import { describe, expect, it } from "vitest";
import fixtures from "../../../shared/fixtures/golden_clinical_cases.json";
import { ACMG_SF_V33_GENES } from "./referenceData";
import {
  calculateCcf,
  calculateDiploidCn,
  calculateNextcladeQc,
  calibrateAlphaMissense,
  calibrateRevel,
  calibrateSpliceAI,
  recommendOrthogonalValidation,
  scoreGermline,
  scoreSomatic,
} from "./scoring";

describe("VarPrio v2.0 Isomorphic Clinical Scoring Fixtures", () => {
  it("contains all 84 exact ACMG SF v3.3 genes", () => {
    expect(ACMG_SF_V33_GENES.size).toBe(84);
    expect(ACMG_SF_V33_GENES.has("ABCD1")).toBe(true);
    expect(ACMG_SF_V33_GENES.has("CYP27A1")).toBe(true);
    expect(ACMG_SF_V33_GENES.has("PLN")).toBe(true);
  });

  it("matches Bergquist 2025 AlphaMissense calibration", () => {
    for (const c of fixtures.alphamissense_calibration) {
      const r = calibrateAlphaMissense(c.score);
      expect(r.calibrated_code).toBe(c.expected_code);
      expect(r.points).toBe(c.expected_points);
    }
  });

  it("matches Pejaver 2022 REVEL calibration", () => {
    for (const c of fixtures.revel_calibration) {
      const r = calibrateRevel(c.score);
      expect(r.calibrated_code).toBe(c.expected_code);
      expect(r.points).toBe(c.expected_points);
    }
  });

  it("matches Walker 2023 SpliceAI calibration", () => {
    for (const c of fixtures.spliceai_calibration) {
      const r = calibrateSpliceAI(c.score);
      expect(r.calibrated_code).toBe(c.expected_code);
      expect(r.points).toBe(c.expected_points);
    }
  });

  it("enforces ClinGen SVI germline rules", () => {
    for (const c of fixtures.germline_rules) {
      const r = scoreGermline(c.input as Record<string, any>);
      const exp = c.expected as Record<string, any>;
      const byCode = Object.fromEntries(r.criteria.map((x) => [x.code, x]));
      if ("pvs1_applied" in exp) expect(byCode.PVS1?.status === "met").toBe(exp.pvs1_applied);
      if ("pp3_applied" in exp) expect(byCode.PP3?.status === "met").toBe(exp.pp3_applied);
      if ("pm2_points" in exp) expect(byCode.PM2?.points ?? 0).toBe(exp.pm2_points);
      if ("pp5_excluded" in exp) expect(byCode.PP5?.points ?? 0).toBe(0);
      if ("total_points" in exp) expect(r.total_points).toBe(exp.total_points);
      if ("classification" in exp) expect(r.class).toBe(exp.classification);
      if ("conflicting_evidence" in exp) expect(r.conflicting_evidence).toBe(exp.conflicting_evidence);
      if ("loeuf_source" in exp) expect(r.constraint.loeuf_source).toBe(exp.loeuf_source);
    }
  });

  it("enforces Horak 2022 somatic TSG-only OVS1, exclusions, and CHIP flagging", () => {
    for (const c of fixtures.somatic_rules) {
      const r = scoreSomatic(c.input as Record<string, any>);
      const exp = c.expected as Record<string, any>;
      const byCode = Object.fromEntries(r.horak_oncogenicity.criteria.map((x) => [x.code, x]));
      if ("ovs1_applied" in exp) expect(byCode.OVS1?.status === "met").toBe(exp.ovs1_applied);
      if ("is_chip_candidate" in exp) expect(r.chip_flag.chip_status === "CHIP_CANDIDATE").toBe(exp.is_chip_candidate);
      if ("om1_excluded" in exp) expect(byCode.OM1?.status === "excluded").toBe(exp.om1_excluded);
      if ("om4_excluded" in exp) expect(byCode.OM4?.status === "excluded").toBe(exp.om4_excluded);
      if ("op1_count" in exp) {
        expect(r.horak_oncogenicity.criteria.filter((x) => x.code === "OP1" && x.status === "met").length).toBe(exp.op1_count);
      }
    }
  });

  it("computes diploid CN, CCF, and Ambiguous Multiplicity accurately", () => {
    for (const raw of fixtures.purity_and_ccf) {
      const c = raw as Record<string, any>;
      if ("fold_change" in c && c.fold_change != null) {
        expect(calculateDiploidCn(c.tumor_purity_pct, c.fold_change, c.is_male_sex_chrom)).toBe(c.expected_cn);
      } else {
        const res = calculateCcf(c.vaf, c.tumor_purity_pct, c.ct, c.cn_normal, c.multiplicity);
        expect(res.ccf).toBe(c.expected_ccf);
        expect(res.ambiguous_multiplicity).toBe(c.expected_ambiguous_multiplicity);
      }
    }
  });

  it("matches deterministic orthogonal wet-lab routing", () => {
    for (const c of fixtures.wet_lab_rules) {
      expect(recommendOrthogonalValidation(c.input).method).toBe(c.expected_method);
    }
  });

  it("computes Nextclade v3 quadratic QC score", () => {
    for (const c of fixtures.pathogen_nextclade_qc) {
      const r = calculateNextcladeQc(c.penalties);
      expect(r.score).toBe(c.expected_score);
      expect(r.status).toBe(c.expected_status);
    }
  });
});
