"""Reproducible builder for backend/data/ref_bundle.sqlite from shared/fixtures/reference_genes.json."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF_JSON = ROOT / "shared" / "fixtures" / "reference_genes.json"
OUT_DB = Path(__file__).resolve().parent / "data" / "ref_bundle.sqlite"


def build_bundle() -> None:
    data = json.loads(REF_JSON.read_text(encoding="utf-8"))
    OUT_DB.parent.mkdir(parents=True, exist_ok=True)
    if OUT_DB.exists():
        OUT_DB.unlink()

    conn = sqlite3.connect(OUT_DB)
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    cur.executemany(
        "INSERT INTO meta (key, value) VALUES (?, ?)",
        list(data["versions"].items()),
    )

    cur.execute(
        """
        CREATE TABLE acmg_sf_v33 (
            gene TEXT PRIMARY KEY,
            added_in_v33 INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    added_v33 = set(data.get("acmg_sf_v33_added_2025", []))
    cur.executemany(
        "INSERT INTO acmg_sf_v33 (gene, added_in_v33) VALUES (?, ?)",
        [(g, 1 if g in added_v33 else 0) for g in data["acmg_sf_v33_genes"]],
    )

    cur.execute(
        """
        CREATE TABLE chip_genes (
            gene TEXT PRIMARY KEY,
            tier TEXT NOT NULL
        )
        """
    )
    cur.executemany(
        "INSERT INTO chip_genes (gene, tier) VALUES (?, ?)",
        [(g, "tier1") for g in data["chip_tier1_genes"]]
        + [(g, "context") for g in data["chip_context_genes"]],
    )

    cur.execute(
        """
        CREATE TABLE cancer_gene_roles (
            gene TEXT PRIMARY KEY,
            role TEXT NOT NULL
        )
        """
    )
    tsgs = set(data["bona_fide_tsg_genes"])
    oncs = set(data["oncogene_genes"])
    all_cancer = sorted(tsgs | oncs)
    rows = []
    for g in all_cancer:
        if g in tsgs and g in oncs:
            role = "Dual"
        elif g in tsgs:
            role = "TSG"
        else:
            role = "Oncogene"
        rows.append((g, role))
    cur.executemany("INSERT INTO cancer_gene_roles (gene, role) VALUES (?, ?)", rows)

    cur.execute(
        """
        CREATE TABLE gene_constraints (
            gene TEXT PRIMARY KEY,
            chrom TEXT NOT NULL,
            loeuf_v4 REAL,
            loeuf_v2 REAL,
            pli REAL,
            missense_z REAL,
            decile INTEGER,
            mane_select TEXT
        )
        """
    )
    for g, c in data["gene_constraints"].items():
        cur.execute(
            """
            INSERT INTO gene_constraints
            (gene, chrom, loeuf_v4, loeuf_v2, pli, missense_z, decile, mane_select)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (g, c["chrom"], c["loeuf_v4"], c["loeuf_v2"], c["pli"], c["missense_z"], c["decile"], c["mane"]),
        )

    cur.execute(
        """
        CREATE TABLE amr_catalog (
            marker_key TEXT PRIMARY KEY,
            gene TEXT NOT NULL,
            drug_class TEXT NOT NULL,
            card_aro TEXT,
            vfdb_class TEXT,
            default_tier TEXT NOT NULL
        )
        """
    )
    amr_rows = [
        ("rpoB:p.Ser450Leu", "rpoB", "Rifampicin", "ARO:3004443", None, "Perfect"),
        ("katG:p.Ser315Thr", "katG", "Isoniazid", "ARO:3003953", None, "Perfect"),
        ("gyrA:p.Asp94Gly", "gyrA", "Fluoroquinolones", "ARO:3003922", None, "Strict"),
        ("embB:p.Met306Val", "embB", "Ethambutol", "ARO:3003981", None, "Strict"),
        ("fabG1:c.-15C>T", "fabG1", "Isoniazid / Ethionamide", "ARO:3004056", None, "Strict"),
        ("blaKPC-2", "blaKPC-2", "Carbapenems", "ARO:3002312", None, "ALLELE"),
        ("esxA", "esxA", "Virulence (ESAT-6)", None, "Offensive", "VFDB-Core"),
    ]
    cur.executemany(
        "INSERT INTO amr_catalog (marker_key, gene, drug_class, card_aro, vfdb_class, default_tier) VALUES (?, ?, ?, ?, ?, ?)",
        amr_rows,
    )

    cur.execute("CREATE INDEX idx_constraints_chrom ON gene_constraints(chrom)")
    conn.commit()
    conn.close()
    print(f"Built {OUT_DB} ({OUT_DB.stat().st_size} bytes)")


if __name__ == "__main__":
    build_bundle()
