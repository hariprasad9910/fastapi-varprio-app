"""Ephemeral /tmp/varprio_jobs.db SQLite store with 2-hour TTL eviction & immutable AuditEvent log."""
from __future__ import annotations

import json
import os
import sqlite3
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

DB_PATH = Path(os.getenv("VARPRIO_JOBS_DB", str(Path("/tmp") if Path("/tmp").exists() else Path(tempfile.gettempdir())))) / "varprio_jobs.db"
DEFAULT_TTL_SECONDS = 7200


def _conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = _conn()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS jobs (
            job_id TEXT PRIMARY KEY,
            case_id TEXT NOT NULL,
            domain TEXT NOT NULL,
            status TEXT NOT NULL,
            created_ts REAL NOT NULL,
            case_json TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS variants_index (
            job_id TEXT NOT NULL,
            case_id TEXT NOT NULL,
            variant_id TEXT NOT NULL,
            clinical_tier TEXT,
            gene TEXT,
            vaf REAL,
            gnomad_af REAL,
            PRIMARY KEY (job_id, variant_id)
        )
        """
    )
    cur.execute(
        "CREATE INDEX IF NOT EXISTS idx_var_lookup ON variants_index(case_id, clinical_tier, gene, vaf, gnomad_af)"
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS audit_events (
            event_id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            user TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            event_name TEXT NOT NULL,
            description TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()


def evict_expired(ttl_seconds: int = DEFAULT_TTL_SECONDS) -> int:
    cutoff = time.time() - ttl_seconds
    conn = _conn()
    cur = conn.cursor()
    old_ids = [r["job_id"] for r in cur.execute("SELECT job_id FROM jobs WHERE created_ts < ?", (cutoff,))]
    for jid in old_ids:
        cur.execute("DELETE FROM variants_index WHERE job_id = ?", (jid,))
        cur.execute("DELETE FROM audit_events WHERE job_id = ?", (jid,))
        cur.execute("DELETE FROM jobs WHERE job_id = ?", (jid,))
    conn.commit()
    conn.close()
    return len(old_ids)


def append_audit(
    job_id: str,
    user: str,
    entity_type: str,
    entity_id: str,
    event_name: str,
    description: str,
) -> dict[str, Any]:
    evt = {
        "event_id": f"evt_{uuid.uuid4().hex[:8]}",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user": user,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "event_name": event_name,
        "description": description,
    }
    conn = _conn()
    conn.execute(
        """
        INSERT INTO audit_events (event_id, job_id, timestamp, user, entity_type, entity_id, event_name, description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (evt["event_id"], job_id, evt["timestamp"], evt["user"], evt["entity_type"], evt["entity_id"], evt["event_name"], evt["description"]),
    )
    conn.commit()
    conn.close()
    return evt


def save_job(job_id: str, case_obj: dict[str, Any], ttl_seconds: int = DEFAULT_TTL_SECONDS) -> None:
    evict_expired(ttl_seconds)
    conn = _conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT OR REPLACE INTO jobs (job_id, case_id, domain, status, created_ts, case_json)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (job_id, case_obj["case_id"], case_obj["domain"], case_obj["status"], time.time(), json.dumps(case_obj)),
    )
    cur.execute("DELETE FROM variants_index WHERE job_id = ?", (job_id,))
    idx_rows = []
    for v in case_obj.get("variants", []):
        tier = (
            (v.get("somatic_assessment") or {}).get("amp_actionability", {}).get("tier")
            or (v.get("germline_assessment") or {}).get("class")
            or (v.get("pathogen_assessment") or {}).get("card_bin")
            or (v.get("cohort_assessment") or {}).get("tier")
            or "VUS"
        )
        idx_rows.append((
            job_id,
            case_obj["case_id"],
            v["variant_id"],
            tier,
            v["identity"]["gene"],
            v["sample_qc"]["vaf"],
            v["population_and_constraint"].get("gnomad_v4_grpmax_faf95"),
        ))
    if idx_rows:
        cur.executemany(
            """
            INSERT INTO variants_index (job_id, case_id, variant_id, clinical_tier, gene, vaf, gnomad_af)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            idx_rows,
        )
    conn.commit()
    conn.close()


def load_job(job_id: str) -> Optional[dict[str, Any]]:
    conn = _conn()
    row = conn.execute("SELECT case_json FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
    conn.close()
    if not row:
        return None
    return json.loads(row["case_json"])


def list_audit_events(
    job_id: str,
    entity_type: Optional[str] = None,
    event_name: Optional[str] = None,
    from_ts: Optional[str] = None,
    to_ts: Optional[str] = None,
    limit: int = 10000,
) -> list[dict[str, Any]]:
    sql = "SELECT event_id, timestamp, user, entity_type, entity_id, event_name, description FROM audit_events WHERE job_id = ?"
    params: list[Any] = [job_id]
    if entity_type:
        sql += " AND entity_type = ?"
        params.append(entity_type)
    if event_name:
        sql += " AND event_name = ?"
        params.append(event_name)
    if from_ts:
        sql += " AND timestamp >= ?"
        params.append(from_ts)
    if to_ts:
        sql += " AND timestamp <= ?"
        params.append(to_ts)
    sql += " ORDER BY timestamp DESC LIMIT ?"
    params.append(min(10000, max(1, limit)))
    conn = _conn()
    rows = [dict(r) for r in conn.execute(sql, params)]
    conn.close()
    return rows
