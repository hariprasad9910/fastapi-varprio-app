// Zero-RAM Streaming VCF / VCF.GZ Web Worker using native DecompressionStream('gzip')
// Computes whole-VCF QC histograms client-side and emits <= 5,000 filtered candidate variants.

export interface WorkerProgressMsg {
  type: "progress";
  scanned: number;
  retained: number;
}

export interface WorkerDoneMsg {
  type: "done";
  candidates: any[];
  qc_summary: {
    total_raw_variants: number;
    pass_variants: number;
    retained_candidates: number;
    ti_tv_ratio: number | null;
    dp_histogram: Record<string, number>;
  };
}

export interface WorkerErrorMsg {
  type: "error";
  message: string;
}

const MAX_CANDIDATES = 5000;

self.onmessage = async (ev: MessageEvent<{ file: File; domain: string }>) => {
  try {
    const { file, domain } = ev.data;
    const isGz = file.name.toLowerCase().endsWith(".gz") || file.type === "application/gzip";
    const textStream = isGz
      ? file.stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream())
      : file.stream().pipeThrough(new TextDecoderStream());

    const reader = textStream.getReader();
    let buffer = "";
    let csqFields: string[] = [];
    let totalRaw = 0;
    let passCount = 0;
    let transitions = 0;
    let transversions = 0;
    const dpBins: Record<string, number> = { "<10": 0, "10-19": 0, "20-49": 0, "50-99": 0, "100+": 0 };
    const candidates: any[] = [];
    const purines = new Set(["A", "G"]);
    const pyrimidines = new Set(["C", "T"]);

    const parseLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;
      if (line.startsWith("##")) {
        if (line.startsWith("##INFO=<ID=CSQ,") && line.includes("Format:")) {
          const fmt = line.split("Format:")[1].split('"')[0].trim();
          csqFields = fmt.split("|").map((s) => s.trim());
        }
        return;
      }
      if (line.startsWith("#CHROM")) return;

      const parts = line.split("\t");
      if (parts.length < 8) return;
      const [chrom, posS, rsid, ref, altField, qualS, filter, infoS] = parts;
      const alt = altField.split(",")[0];
      const isPass = filter === "PASS" || filter === ".";
      totalRaw += 1;
      if (isPass) passCount += 1;

      const info: Record<string, string> = {};
      if (infoS && infoS !== ".") {
        for (const token of infoS.split(";")) {
          const eq = token.indexOf("=");
          if (eq > 0) info[token.slice(0, eq)] = token.slice(eq + 1);
          else info[token] = "true";
        }
      }

      let dp = Number(info.DP || 0);
      let altReads: number | null = null;
      let vaf = Number(info.TUMOR_VAF || info.AF || 0);
      let gq: number | null = null;
      let zygosity = "het";

      if (parts.length >= 10) {
        const fkeys = parts[8].split(":");
        const svals = parts[9].split(":");
        const smap: Record<string, string> = {};
        fkeys.forEach((k, i) => {
          smap[k] = svals[i] ?? "";
        });
        if (smap.DP) dp = Math.max(dp, Number(smap.DP) || 0);
        if (smap.GQ) gq = Number(smap.GQ) || null;
        if (smap.GT === "1/1" || smap.GT === "1|1") zygosity = "hom";
        if (smap.AD && smap.AD.includes(",")) {
          const [rStr, aStr] = smap.AD.split(",");
          const rAd = Number(rStr) || 0;
          const aAd = Number(aStr) || 0;
          altReads = aAd;
          if (rAd + aAd > 0) {
            vaf = Number((aAd / (rAd + aAd)).toFixed(4));
            dp = Math.max(dp, rAd + aAd);
          }
        }
      }

      if (dp < 10) dpBins["<10"] += 1;
      else if (dp < 20) dpBins["10-19"] += 1;
      else if (dp < 50) dpBins["20-49"] += 1;
      else if (dp < 100) dpBins["50-99"] += 1;
      else dpBins["100+"] += 1;

      if (ref.length === 1 && alt.length === 1) {
        if ((purines.has(ref) && purines.has(alt)) || (pyrimidines.has(ref) && pyrimidines.has(alt))) {
          transitions += 1;
        } else {
          transversions += 1;
        }
      }

      const minVaf = domain === "somatic" ? 0.02 : 0.0;
      if (!isPass || dp < 10 || vaf < minVaf || candidates.length >= MAX_CANDIDATES) return;

      let gene = info["Gene.refGene"] || "UNKNOWN";
      let consequence = info["Func.refGene"] || "missense_variant";
      let hgvs_c: string | null = null;
      let hgvs_p: string | null = null;
      let mane: string | null = null;
      let revel = info.REVEL_score || info.REVEL ? Number(info.REVEL_score || info.REVEL) : null;
      let alphamissense = info.AlphaMissense_score || info.AlphaMissense ? Number(info.AlphaMissense_score || info.AlphaMissense) : null;
      let spliceai_max = info.SpliceAI_DS_max || info.SpliceAI ? Number(info.SpliceAI_DS_max || info.SpliceAI) : null;
      let gnomad_af = info.AF_popmax || info.gnomAD41_AF_popmax ? Number(info.AF_popmax || info.gnomAD41_AF_popmax) : null;

      if (info.CSQ && csqFields.length) {
        const vals = info.CSQ.split(",")[0].split("|");
        const cmap: Record<string, string> = {};
        csqFields.forEach((f, idx) => (cmap[f] = vals[idx] ?? ""));
        gene = cmap.SYMBOL || gene;
        consequence = cmap.Consequence || consequence;
        hgvs_c = cmap.HGVSc || null;
        hgvs_p = cmap.HGVSp || null;
        mane = cmap.MANE_SELECT || null;
        if (revel == null && cmap.REVEL) revel = Number(cmap.REVEL);
        if (alphamissense == null && cmap.AlphaMissense) alphamissense = Number(cmap.AlphaMissense);
        if (spliceai_max == null && cmap.SpliceAI_DS_max) spliceai_max = Number(cmap.SpliceAI_DS_max);
        if (gnomad_af == null && (cmap.gnomAD41_AF_popmax || cmap.gnomAD_AF)) {
          gnomad_af = Number(cmap.gnomAD41_AF_popmax || cmap.gnomAD_AF);
        }
      }

      candidates.push({
        chrom,
        pos: Number(posS),
        ref,
        alt,
        rsid: rsid === "." ? null : rsid,
        filter,
        qual: qualS === "." ? null : Number(qualS),
        gene,
        mane_select_transcript: mane,
        hgvs_c,
        hgvs_p,
        consequence,
        variant_class: ref.length !== alt.length ? "INDEL" : "SNV",
        dp,
        alt_reads: altReads,
        vaf,
        zygosity,
        gq,
        tlod: info.TLOD ? Number(info.TLOD) : null,
        germq: info.GERMQ ? Number(info.GERMQ) : null,
        roq: info.ROQ ? Number(info.ROQ) : null,
        revel: Number.isFinite(revel) ? revel : null,
        alphamissense: Number.isFinite(alphamissense) ? alphamissense : null,
        spliceai_max: Number.isFinite(spliceai_max) ? spliceai_max : null,
        gnomad_v4_grpmax_faf95: Number.isFinite(gnomad_af) ? gnomad_af : null,
      });
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) parseLine(line);
      if (totalRaw % 5000 === 0) {
        self.postMessage({ type: "progress", scanned: totalRaw, retained: candidates.length } satisfies WorkerProgressMsg);
      }
    }
    if (buffer) parseLine(buffer);

    self.postMessage({
      type: "done",
      candidates,
      qc_summary: {
        total_raw_variants: totalRaw,
        pass_variants: passCount,
        retained_candidates: candidates.length,
        ti_tv_ratio: transversions > 0 ? Number((transitions / transversions).toFixed(2)) : null,
        dp_histogram: dpBins,
      },
    } satisfies WorkerDoneMsg);
  } catch (err: any) {
    self.postMessage({ type: "error", message: err?.message || "Streaming VCF parse failed" } satisfies WorkerErrorMsg);
  }
};
