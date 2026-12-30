import React, { useState } from "react";
import { Download, X } from "lucide-react";
import type { AuditEvent } from "../types/case";

interface Props {
  events: AuditEvent[];
  caseId: string;
  onClose: () => void;
}

export const AuditLogDrawer: React.FC<Props> = ({ events, caseId, onClose }) => {
  const [entityFilter, setEntityFilter] = useState("ALL");
  const filtered = events.filter((e) => entityFilter === "ALL" || e.entity_type === entityFilter);

  const exportCsv = () => {
    const hdr = ["event_id", "timestamp", "user", "entity_type", "entity_id", "event_name", "description"];
    const lines = filtered.map((e) => hdr.map((k) => `"${String((e as any)[k] || "").replace(/"/g, '""')}"`).join(","));
    const blob = new Blob([[hdr.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `varprio_audit_${caseId}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl no-print" role="dialog" aria-label="Audit Log">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900">Immutable Audit Log</h2>
          <p className="text-[11px] text-slate-500">CAP/CLIA chain-of-custody ({filtered.length} events)</p>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-slate-200">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-3">
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold"
        >
          <option value="ALL">All Entities</option>
          <option value="case">Case</option>
          <option value="variant">Variant</option>
          <option value="report">Report</option>
          <option value="filter">Filter</option>
        </select>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 thin-scroll space-y-2">
        {filtered.map((evt) => (
          <div key={evt.event_id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
            <div className="flex items-center justify-between font-bold text-slate-900">
              <span>{evt.event_name}</span>
              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[9.5px] uppercase text-blue-800">{evt.entity_type}</span>
            </div>
            <div className="mt-1 text-slate-700">{evt.description}</div>
            <div className="mt-1 font-mono text-[10px] text-slate-500">
              {evt.user} · {new Date(evt.timestamp).toLocaleString()}
            </div>
          </div>
        ))}
        {!filtered.length && <div className="py-10 text-center text-xs text-slate-500">No matching audit events recorded.</div>}
      </div>
    </div>
  );
};
