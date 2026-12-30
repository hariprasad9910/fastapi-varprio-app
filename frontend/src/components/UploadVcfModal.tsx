import React, { useState } from "react";
import { Upload, X } from "lucide-react";
import type { AnalysisCase, Domain } from "../types/case";
import { fetchJobResults, submitCandidates, subscribeJobEvents } from "../lib/api";

interface Props {
  domain: Domain;
  apiOnline: boolean;
  onClose: () => void;
  onCaseLoaded: (c: AnalysisCase) => void;
}

export const UploadVcfModal: React.FC<Props> = ({ domain, apiOnline, onClose, onCaseLoaded }) => {
  const [selectedDomain, setSelectedDomain] = useState<Domain>(domain);
  const [status, setStatus] = useState<string>("Select a .vcf or .vcf.gz file. Your browser Web Worker streams gzip locally (zero RAM spikes).");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [qcHist, setQcHist] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    setBusy(true);
    setProgressPct(10);
    setStatus(`Streaming ${file.name} inside Web Worker...`);

    const worker = new Worker(new URL("../workers/vcfParser.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = async (ev: MessageEvent<any>) => {
      const msg = ev.data;
      if (msg.type === "progress") {
        setStatus(`Scanned ${msg.scanned.toLocaleString()} records · retained ${msg.retained.toLocaleString()} candidates`);
        setProgressPct(Math.min(55, 10 + msg.retained / 100));
      } else if (msg.type === "done") {
        worker.terminate();
        setQcHist(msg.qc_summary.dp_histogram);
        setProgressPct(65);
        setStatus(`Pre-filtered ${msg.qc_summary.total_raw_variants.toLocaleString()} → ${msg.candidates.length} candidates (Ti/Tv=${msg.qc_summary.ti_tv_ratio ?? "—"}). Sending to Render FastAPI...`);

        if (!apiOnline) {
          setBusy(false);
          setStatus(`Pre-filtered ${msg.candidates.length} candidates locally. Cloud API is still waking—retry submit once pill turns green.`);
          return;
        }

        try {
          const { job_id } = await submitCandidates({
            domain: selectedDomain,
            genome_build: selectedDomain === "pathogen" ? "H37Rv" : "GRCh38",
            mode: selectedDomain === "somatic" ? "tumor_only" : "singleton",
            tumor_purity_pct: 60,
            sample_meta: { sample_id: file.name, total_raw_variants: msg.qc_summary.total_raw_variants },
            candidates: msg.candidates,
            qc_summary: msg.qc_summary,
          });
          setStatus(`Job ${job_id} accepted. Listening to live SSE enrichment stream...`);
          subscribeJobEvents(job_id, {
            onProgress: (p) => {
              if (p.pct) setProgressPct(p.pct);
              if (p.step) setStatus(p.step);
            },
            onComplete: async () => {
              const res = await fetchJobResults(job_id, 500);
              onCaseLoaded({
                case_id: res.case_summary.case_id,
                title: file.name,
                domain: res.case_summary.domain,
                genome_build: res.case_summary.genome_build,
                mode: res.case_summary.mode,
                status: res.case_summary.status,
                sample_metadata: res.qc_metrics,
                biomarkers: res.biomarkers,
                variants: res.variants,
                audit_log: [],
              });
              setBusy(false);
              onClose();
            },
            onError: (err) => {
              setBusy(false);
              setStatus(`Stream error: ${err}`);
            },
          });
        } catch (err: any) {
          setBusy(false);
          setStatus(`Upload failed: ${err?.message || "Unknown error"}`);
        }
      } else if (msg.type === "error") {
        worker.terminate();
        setBusy(false);
        setStatus(`Worker error: ${msg.message}`);
      }
    };
    worker.postMessage({ file, domain: selectedDomain });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print" role="dialog" aria-label="Upload VCF">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-base font-extrabold text-slate-900">Streaming Gzip VCF Upload (Web Worker)</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-bold text-slate-700">Target Interpretation Domain</label>
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value as Domain)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold"
            >
              <option value="germline">Domain 1 — Human Germline &amp; Rare Disease</option>
              <option value="somatic">Domain 2 — Clinical Oncology / Somatic</option>
              <option value="pathogen">Domain 3 — Pathogens &amp; Infectious Disease</option>
              <option value="cohort">Domain 4 — Cohort &amp; Population Discovery</option>
            </select>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-7 text-center hover:bg-blue-50">
            <Upload className="h-6 w-6 text-blue-600" />
            <span className="font-bold text-slate-800">Drop or choose annotated .vcf / .vcf.gz</span>
            <span className="text-[11px] text-slate-500">Decompresses locally via DecompressionStream(&apos;gzip&apos;) · posts ≤ 5,000 candidates</span>
            <input
              type="file"
              accept=".vcf,.gz,.vcf.gz"
              disabled={busy}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-semibold text-slate-700">{status}</div>
            {progressPct > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
            )}
          </div>

          {qcHist && (
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="mb-1.5 text-[10.5px] font-bold uppercase text-slate-500">Whole-VCF Depth Histogram (Client-Side)</div>
              <div className="grid grid-cols-5 gap-1 text-center font-mono text-[10px]">
                {Object.entries(qcHist).map(([k, v]) => (
                  <div key={k} className="rounded bg-slate-100 p-1">
                    <div className="font-bold text-slate-800">{v}</div>
                    <div className="text-slate-500">{k}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
