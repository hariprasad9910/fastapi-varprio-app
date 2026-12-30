// Direct Render HTTPS client (bypasses Netlify 26s proxy timeout) + SSE stream subscriber
export const API_BASE_URL =
  (import.meta as any).env?.VITE_API_BASE_URL || "https://varprio-fastapi-backend.onrender.com";

export interface HealthStatus {
  status: string;
  version: string;
  rss_mb: number;
  uptime_sec: number;
  reference_versions?: Record<string, string>;
}

export async function pingCloudHealth(timeoutMs = 8000): Promise<HealthStatus | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}/api/v2/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as HealthStatus;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function submitCandidates(payload: {
  domain: string;
  genome_build: string;
  mode: string;
  tumor_purity_pct?: number;
  sample_meta: Record<string, any>;
  candidates: any[];
  qc_summary?: Record<string, any>;
}): Promise<{ job_id: string; sse_url: string }> {
  const res = await fetch(`${API_BASE_URL}/api/v2/analyses/annotate-candidates`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Annotation request failed");
  }
  return res.json();
}

export function subscribeJobEvents(
  jobId: string,
  handlers: {
    onProgress?: (data: any) => void;
    onComplete?: (data: any) => void;
    onError?: (msg: string) => void;
  }
): EventSource {
  const es = new EventSource(`${API_BASE_URL}/api/v2/analyses/${jobId}/events`);
  es.addEventListener("progress", (ev: MessageEvent) => {
    handlers.onProgress?.(JSON.parse(ev.data));
  });
  es.addEventListener("batch_ready", (ev: MessageEvent) => {
    handlers.onProgress?.(JSON.parse(ev.data));
  });
  es.addEventListener("complete", (ev: MessageEvent) => {
    handlers.onComplete?.(JSON.parse(ev.data));
    es.close();
  });
  es.addEventListener("error", () => {
    handlers.onError?.("SSE stream interrupted");
    es.close();
  });
  return es;
}

export async function fetchJobResults(jobId: string, pageSize = 500): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/api/v2/analyses/${jobId}/results?page=1&page_size=${pageSize}`);
  if (!res.ok) throw new Error(`Failed to fetch job results (${res.status})`);
  return res.json();
}
