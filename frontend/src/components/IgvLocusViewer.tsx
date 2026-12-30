import React, { useEffect, useRef, useState } from "react";
import type { PrioritizedVariant } from "../types/case";

interface Props {
  variant: PrioritizedVariant;
  genomeBuild: string;
}

export const IgvLocusViewer: React.FC<Props> = ({ variant, genomeBuild }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [slice, setSlice] = useState<{ ref_context: string; depth: number; alt_reads: number; strand_fwd: number; strand_rev: number } | null>(null);
  const [igvReady, setIgvReady] = useState(false);

  useEffect(() => {
    fetch("/cohorts/v2/tracks/demo_grch38_ref.json")
      .then((r) => r.json())
      .then((data) => {
        const key = `${variant.identity.chrom}:${variant.identity.pos}`;
        setSlice(data.tracks?.[key] || null);
      })
      .catch(() => setSlice(null));
  }, [variant.identity.chrom, variant.identity.pos]);

  useEffect(() => {
    let browser: any = null;
    let cancelled = false;
    async function mountIgv() {
      if (!hostRef.current || !genomeBuild.startsWith("GRCh")) return;
      try {
        const mod = await import("igv");
        const igv = mod.default || mod;
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = "";
        browser = await igv.createBrowser(hostRef.current, {
          genome: genomeBuild === "GRCh38" ? "hg38" : "hg19",
          locus: `${variant.identity.chrom}:${Math.max(1, variant.identity.pos - 60)}-${variant.identity.pos + 60}`,
          tracks: [
            {
              name: "VarPrio Demo Regions",
              type: "annotation",
              format: "bed",
              url: "/cohorts/v2/tracks/demo_regions.bed",
            },
          ],
        });
        if (!cancelled) setIgvReady(true);
      } catch {
        setIgvReady(false);
      }
    }
    mountIgv();
    return () => {
      cancelled = true;
      if (browser && typeof browser.removeAllTracks === "function") {
        try {
          browser.removeAllTracks();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, [variant.identity.chrom, variant.identity.pos, genomeBuild]);

  const dp = slice?.depth ?? variant.sample_qc.dp;
  const alt = slice?.alt_reads ?? variant.sample_qc.alt_reads ?? Math.round(dp * variant.sample_qc.vaf);
  const altFrac = dp > 0 ? Math.min(100, (alt / dp) * 100) : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-700">
        <span>
          Embedded Locus Viewer ({genomeBuild}) — {variant.identity.chrom}:{variant.identity.pos}
        </span>
        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 border border-slate-200">
          {variant.identity.ref} → {variant.identity.alt}
        </span>
      </div>

      {/* Live igv.js mount container (graceful compact pileup preview if offline) */}
      <div ref={hostRef} className={igvReady ? "min-h-[200px] w-full overflow-hidden rounded border border-slate-200 bg-white" : "hidden"} />

      {!igvReady && (
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="mb-2 text-[10.5px] font-semibold text-slate-500">
            Static Edge Pileup Slice (zero external bandwidth) · DP {dp}× · Alt {alt} ({altFrac.toFixed(1)}%)
          </div>
          <div className="space-y-1 font-mono text-[10px]">
            {Array.from({ length: 6 }).map((_, idx) => {
              const isAltRead = idx < Math.max(1, Math.round((altFrac / 100) * 6));
              return (
                <div key={idx} className="flex h-3 items-center gap-0.5">
                  <span className={`h-2.5 flex-1 rounded-sm ${idx % 2 === 0 ? "bg-sky-200" : "bg-indigo-200"}`} />
                  <span className={`h-2.5 w-3 rounded-sm text-center text-[8px] font-bold leading-[10px] ${isAltRead ? "bg-red-500 text-white" : "bg-slate-300 text-slate-700"}`}>
                    {isAltRead ? variant.identity.alt[0] : variant.identity.ref[0]}
                  </span>
                  <span className={`h-2.5 flex-1 rounded-sm ${idx % 2 === 0 ? "bg-sky-200" : "bg-indigo-200"}`} />
                </div>
              );
            })}
          </div>
          {slice && (
            <div className="mt-2 truncate rounded bg-slate-100 px-2 py-1 font-mono text-[9.5px] text-slate-600">
              {slice.ref_context}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
