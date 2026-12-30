// Browser IndexedDB persistence for curator overrides, custom presets, and draft reports (.varprio.json export/import)
import type { AnalysisCase, CustomFilterPreset } from "../types/case";

const DB_NAME = "varprio_v2_workspace";
const DB_VERSION = 1;
const STORE_CASES = "cases";
const STORE_PRESETS = "presets";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CASES)) db.createObjectStore(STORE_CASES, { keyPath: "case_id" });
      if (!db.objectStoreNames.contains(STORE_PRESETS)) db.createObjectStore(STORE_PRESETS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCaseLocal(analysisCase: AnalysisCase): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CASES, "readwrite");
      tx.objectStore(STORE_CASES).put(analysisCase);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful no-op in restricted browsing contexts
  }
}

export async function loadCaseLocal(caseId: string): Promise<AnalysisCase | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CASES, "readonly");
      const req = tx.objectStore(STORE_CASES).get(caseId);
      req.onsuccess = () => resolve((req.result as AnalysisCase) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function savePresetLocal(preset: CustomFilterPreset): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PRESETS, "readwrite");
      tx.objectStore(STORE_PRESETS).put(preset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors
  }
}

export async function listPresetsLocal(domain?: string): Promise<CustomFilterPreset[]> {
  try {
    const db = await openDb();
    const all = await new Promise<CustomFilterPreset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PRESETS, "readonly");
      const req = tx.objectStore(STORE_PRESETS).getAll();
      req.onsuccess = () => resolve((req.result as CustomFilterPreset[]) || []);
      req.onerror = () => reject(req.error);
    });
    return domain ? all.filter((p) => p.domain === domain) : all;
  } catch {
    return [];
  }
}

export function exportWorkspaceJson(analysisCase: AnalysisCase) {
  const blob = new Blob([JSON.stringify(analysisCase, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${analysisCase.case_id}.varprio.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
