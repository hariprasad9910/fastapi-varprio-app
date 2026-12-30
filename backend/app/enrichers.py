"""Rate-limited batched external annotation clients (MyVariant.info & Ensembl VEP REST)."""
from __future__ import annotations

import asyncio
import os
import time
from typing import Any

import httpx

MYVARIANT_BATCH_SIZE = int(os.getenv("MYVARIANT_BATCH_SIZE", "250"))
ENSEMBL_BATCH_SIZE = 200
ENSEMBL_MAX_RPS = int(os.getenv("ENSEMBL_MAX_RPS", "12"))


def to_hgvs_g(chrom: str, pos: int, ref: str, alt: str) -> str:
    c = chrom if chrom.startswith("chr") else f"chr{chrom}"
    if len(ref) == 1 and len(alt) == 1:
        return f"{c}:g.{pos}{ref}>{alt}"
    if len(ref) > len(alt) and alt == ref[0]:
        start = pos + 1
        end = pos + len(ref) - 1
        return f"{c}:g.{start}_{end}del" if start != end else f"{c}:g.{start}del"
    if len(alt) > len(ref) and ref == alt[0]:
        return f"{c}:g.{pos}_{pos + 1}ins{alt[1:]}"
    return f"{c}:g.{pos}delins{alt}"


async def enrich_via_myvariant(
    candidates: list[dict[str, Any]],
    genome_build: str = "GRCh38",
    timeout_sec: float = 8.0,
) -> dict[str, dict[str, Any]]:
    """POST batches of <=250 HGVS IDs to MyVariant.info v1 API (fails soft if offline)."""
    assembly = "hg38" if genome_build == "GRCh38" else "hg19"
    url = f"https://myvariant.info/v1/variant?assembly={assembly}"
    results: dict[str, dict[str, Any]] = {}
    if not candidates or os.getenv("VARPRIO_DISABLE_EXTERNAL_ENRICH") == "1":
        return results

    ids = [to_hgvs_g(c["chrom"], c["pos"], c["ref"], c["alt"]) for c in candidates]
    async with httpx.AsyncClient(timeout=timeout_sec) as client:
        for i in range(0, len(ids), MYVARIANT_BATCH_SIZE):
            chunk = ids[i : i + MYVARIANT_BATCH_SIZE]
            try:
                resp = await client.post(
                    url,
                    data={
                        "ids": ",".join(chunk),
                        "fields": "clinvar.rcv.clinical_significance,dbnsfp.revel.score,dbnsfp.alphamissense.score,gnomad_genome.af.af,cadd.phred",
                    },
                )
                if resp.status_code != 200:
                    continue
                for row in resp.json():
                    if isinstance(row, dict) and not row.get("notfound") and row.get("query"):
                        results[row["query"]] = row
            except Exception:
                break
    return results


async def enrich_via_ensembl_vep(
    candidates: list[dict[str, Any]],
    genome_build: str = "GRCh38",
    timeout_sec: float = 10.0,
) -> dict[str, dict[str, Any]]:
    """POST batches of <=200 variants to Ensembl VEP REST (<12 req/s, honoring Retry-After & X-RateLimit-Remaining)."""
    if not candidates or os.getenv("VARPRIO_DISABLE_EXTERNAL_ENRICH") == "1":
        return {}
    base = "https://rest.ensembl.org" if genome_build == "GRCh38" else "https://grch37.rest.ensembl.org"
    url = f"{base}/vep/human/region?MANE=1&AlphaMissense=1&SpliceAI=1"
    min_interval = 1.0 / max(1, ENSEMBL_MAX_RPS)
    results: dict[str, dict[str, Any]] = {}
    last_call = 0.0

    async with httpx.AsyncClient(timeout=timeout_sec) as client:
        for i in range(0, len(candidates), ENSEMBL_BATCH_SIZE):
            chunk = candidates[i : i + ENSEMBL_BATCH_SIZE]
            elapsed = time.monotonic() - last_call
            if elapsed < min_interval:
                await asyncio.sleep(min_interval - elapsed)

            payload = {
                "variants": [
                    f"{c['chrom'].replace('chr', '')} {c['pos']} . {c['ref']} {c['alt']} . . ."
                    for c in chunk
                ]
            }
            try:
                resp = await client.post(url, json=payload, headers={"Content-Type": "application/json", "Accept": "application/json"})
                last_call = time.monotonic()
                if resp.status_code == 429:
                    wait_s = min(5.0, float(resp.headers.get("Retry-After", "1")))
                    await asyncio.sleep(wait_s)
                    continue
                if resp.headers.get("X-RateLimit-Remaining") == "0":
                    await asyncio.sleep(1.0)
                if resp.status_code != 200:
                    continue
                for row in resp.json():
                    key = row.get("input")
                    if key:
                        results[key] = row
            except Exception:
                break
    return results
