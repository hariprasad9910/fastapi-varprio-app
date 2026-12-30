# VarPrio v2.0 — Clinical Genomics Interpretation Platform

[![CI](https://github.com/hariprasad9910/fastapi-varprio-app/actions/workflows/ci.yml/badge.svg)](https://github.com/hariprasad9910/fastapi-varprio-app/actions)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![React 18 + TypeScript](https://img.shields.io/badge/Frontend-Vite%20%2B%20React%20%2B%20TS-61DAFB.svg)](https://vitejs.dev/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20v2-009688.svg)](https://fastapi.tiangolo.com/)

**VarPrio v2.0** is an enterprise-modeled clinical genomics tertiary interpretation platform built around three architectural pillars:
1. **Progressive-Disclosure Clinical Workspace (`frontend/`)** modeled on **Illumina Connected Insights, QCI Interpret, Franklin by QIAGEN, VarSome Clinical, and ONT EPI2ME**.
2. **Mathematically Calibrated 4-Domain Scoring & Wet-Lab Engine** implemented isomorphically in **TypeScript (`frontend/src/engine/scoring.ts`)** and **Python (`backend/app/scoring.py`)**, validated against shared golden clinical regression fixtures (`shared/fixtures/golden_clinical_cases.json`).
3. **512 MB RAM–Disciplined Streaming Architecture** engineered explicitly for **GitHub Actions + Netlify (Free Static CDN) + Render (Free Docker FastAPI, 0.1 CPU, 15-min spin-down)**.

---

## System Architecture

```mermaid
flowchart TD
    U["Clinical Geneticist / Molecular Pathologist"] --> CDN["Netlify CDN (frontend/dist + public/cohorts/v2/)"]

    subgraph CLIENT["Browser Runtime (Zero-Wait Edge Sample Mode)"]
        UI["3-Layer React 18 + Tailwind + igv.js Workspace"]
        TS["Isomorphic TS Scoring Engine (scoring.ts)"]
        WW["Web Worker: DecompressionStream('gzip') VCF Pre-Filter"]
        IDB["Browser IndexedDB (Overrides, Presets, Draft Reports)"]
        UI <--> TS
        UI <--> IDB
        UI --> WW
    end

    CDN --> UI
    WW -->|"POST <= 5,000 candidates (direct HTTPS, bypasses 26s proxy)"| API["Render Free Docker FastAPI (1 Uvicorn worker, 512 MB RAM)"]
    UI -.->|"Silent GET /api/v2/health wake-up ping"| API
    API -->|"SSE /api/v2/analyses/{job_id}/events (10s heartbeats)"| UI

    subgraph BACKEND["Lean FastAPI Backend (backend/)"]
        STREAM["64 KB Streaming Upload -> /tmp -> Unlink"]
        REF["Read-Only data/ref_bundle.sqlite (ACMG SF v3.3, CHIP, TSGs, LOEUF)"]
        JOBS["Ephemeral /tmp/varprio_jobs.db (2-hr TTL + Audit Log)"]
        SCORE["Deterministic scoring.py + Report Compiler"]
        ENRICH["Rate-Limited Batch Clients: MyVariant (250) & Ensembl VEP (200, <12 req/s)"]
    end

    API --> STREAM
    API --> SCORE
    SCORE <--> REF
    API <--> JOBS
    API --> ENRICH
```

---

## 3-Layer Progressive-Disclosure UI/UX

- **Layer 1 — Sticky Top Bar (`56px`) & 4 Executive KPI Cards:** Active Case Selector (4 instant edge cohorts + streaming `+ Upload VCF`), 4-Domain Switcher, live Health Pill (`Edge Demo · Waking Cloud API` → `Cloud API Online`), `Audit Log` drawer, and `Generate Report` button. KPIs surface **Case Progress** (`Needs Review` / `All`), **Lab QC Verdict**, **Domain-Adaptive Biomarkers** (including an interactive **Tumor Purity slider 35–100%** dynamically recalculating diploid-adjusted copy number `CN = [(200 × FC) − 2 × (100 − TP)] / TP` and CCF, plus TMB 95% CI overlap alert at `10 mut/Mb`), and **Reportable Findings** segmented by Reporting Bin.
- **Layer 2 — Collapsible Filter Rail (`280px`) & 7-Column Virtualized Table/Tile View:** Domain Quick Filter Presets with `Mark as checked` triage tick, dynamic facets (`Tier/Class`, `gnomAD grpmax_faf95`, `VAF`, `Depth`, `Consequence`, `ACMG SF v3.3`, `CHIP Exclusion`, `Wet-Lab Flag`), IndexedDB custom preset persistence, `pb-16` bottom-left clearance for floating portfolio navigation badges, and `@tanstack/react-table` + `@tanstack/react-virtual` triage grid.
- **Layer 3 — Slide-Over Biomarker & Evidence Drawer (`540px`, expandable):**
  - **Tab A (Classification & VCI):** Interactive ACMG/Horak rule pills with strength override dropdowns, live Bayesian point thermometer, Curator Notes, Interpretation Text, and Draft/Final controls.
  - **Tab B (Technical QC & Locus):** Embedded **igv.js** viewer (with offline static pileup fallback), Mutect2 (`TLOD`, `GERMQ`, `ROQ`, `F1R2/F2R1`, `MBQ`, `MMQ`) or germline `GQ/SB`, and LOH/CCF modeling with **Ambiguous Multiplicity** warning near 50% purity.
  - **Tab C (Predictors & Population):** Calibrated `REVEL`, `AlphaMissense`, `SpliceAI` gauges + `gnomAD v4.1 grpmax_faf95` & `LOEUF` decile.
  - **Tab D (Actionability / Phenotype / AMR):** OncoKB/CIViC/CKB therapies, Exomiser/ACMG SF v3.3, or CARD/AMRFinderPlus resistance matrix.
  - **Tab E (Orthogonal Wet-Lab Plan):** Deterministic confirmatory assay & rationale.

---

## Calibrated 2023–2026 Clinical Standards

| Domain | Core Standards & Exact Guardrails |
| :--- | :--- |
| **1. Germline & Rare Disease** | ClinGen SVI Bayesian points (`±8/±4/±2/±1`; `Pathogenic ≥ +10`, `LP +6..+9`, `VUS 0..+5`, `LB −1..−6`, `Benign ≤ −7`, `BA1` Stand-Alone); `PM2_Supporting (+1)` cap; `PP5/BP6` excluded; `PP1+PP4 ≤ +5`; `PM1+PP3 ≤ +4`; never stack `PP3` with `PVS1`; **Pejaver (2022) REVEL**; **Bergquist (2025) AlphaMissense** (`PP3_Strong ≥ 0.990`, `0.650 → Indeterminate`); **Walker (2023) SpliceAI** (`≥ 0.20` PP3_Supp, `≤ 0.10` BP4_Supp); **gnomAD v4.1** autosomal `LOEUF < 0.60` (`v2.1.1` fallback on chrX/Y); **ACMG SF v3.3 (84 genes, incl. `ABCD1`, `CYP27A1`, `PLN`)**. |
| **2. Oncology / Somatic** | **Horak et al. (2022)** oncogenicity (`OVS1 +8` restricted strictly to bona fide TSGs, mutual exclusion across `OS3/OM3/OP3`, single collapsed `OP1 +1`) decoupled from **AMP/ASCO/CAP Tiers I–IV** (OncoKB / CIViC / JAX-CKB); **13-gene Tier 1 CHIP flagging** (`VAF 2–20%`, plus `TP53/ATM` context); diploid-adjusted CN & CCF with Ambiguous Multiplicity alert near 50% purity; TMB/MSI/HRD cards. |
| **3. Pathogens & AMR** | **CARD** (`Perfect`/`Strict`) & **AMRFinderPlus** (`ALLELE`/`EXACT`), **VFDB** virulence classes, **Nextclade v3 quadratic QC** (`S = Σ S_i² / 100`), and intra-host minor variant detection (`VAF ≥ 3%` at `DP ≥ 100×` Illumina; `≥ 5–10%` w/ homopolymer caution ONT R10.4.1). |
| **4. Cohort & Population** | **GWAS-SSF v1.1.0** schema validation (`p < 5e-8`, allele-swap sign inversion, `z_score` fallback without zero-coercing SE), **SKAT-O / Burden** exome-wide thresholds (`2.5e-6` single-mask, `2.5e-8` multi-mask), **PGS Catalog (`pgsc_calc`)** `Z_norm2` & `percentile_MostSimilarPop`, PCA `λ_GC < 1.1`. |
| **Orthogonal Wet-Lab Routing** | High-conf germline SNV (`PASS`, `DP ≥ 20×`, `VAF 30–60%`, `QUAL ≥ 100`, non-repeat) → `No Routine Confirmation Required` (~$240 saved); Indels/borderline SNVs → `Bidirectional Sanger Sequencing`; Low-VAF somatic (`< 15%`) → `Droplet Digital PCR (ddPCR)`; Multi-exon CNV → `MLPA / qPCR`; Large SV → `Optical Genome Mapping / Long-Read`; Splice VUS (`SpliceAI ≥ 0.20`) / fusion → `Targeted RNA-seq / RT-PCR`; Pathogen AMR → `Phenotypic AST / DST (EUCAST/CLSI)`. |

---

## Monorepo Structure

```text
fastapi-varprio-app/
├── .github/workflows/ci.yml              # Golden clinical pytest + Vitest + Vite build + Docker check
├── shared/
│   ├── schemas/case_v2.schema.json       # Canonical Draft 2020-12 AnalysisCase JSON Schema
│   └── fixtures/
│       ├── golden_clinical_cases.json    # Shared regression fixtures (TS & Python)
│       └── reference_genes.json          # ACMG SF v3.3 (84 genes), CHIP, TSGs, Oncogenes, LOEUF
├── backend/
│   ├── Dockerfile                        # Lean python:3.12-slim, 1 Uvicorn worker (512 MB RAM)
│   ├── render.yaml                       # Render Free Docker blueprint
│   ├── build_ref_bundle.py               # Reproducible SQLite reference builder
│   ├── data/ref_bundle.sqlite            # Read-only reference pack
│   ├── app/                              # main.py, models.py, scoring.py, streaming_vcf.py, enrichers.py, audit.py, report.py
│   └── tests/                            # test_scoring_golden.py, test_api_v2.py
└── frontend/
    ├── netlify.toml                      # Immutable /assets/* & /cohorts/v2/* CDN headers + SPA fallback
    ├── public/cohorts/v2/                # 4 zero-latency sample cohorts + static IGV slices
    └── src/                              # types/, engine/, workers/, lib/, components/, App.tsx
```

---

## Local Setup & Verification

### Backend (Python 3.12)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python build_ref_bundle.py
pytest -v
uvicorn app.main:app --reload --port 10000
```

### Frontend (Node 20+)
```bash
cd frontend
npm install
npm test
npm run build
npm run dev
```

### Docker (Render 512 MB Free Tier Profile)
```bash
docker build -t varprio-v2-api ./backend
docker run -p 10000:10000 varprio-v2-api
```

---

## Disclaimer
**Research Use Only (RUO)** — Clinical report generation defaults to a `RESEARCH USE ONLY` watermark with a toggleable `CLIA/CAP LDT FORMAT PREVIEW` structured around **42 CFR § 493.1291** and the **September 19, 2025 FDA LDT baseline**. Not cleared or approved for diagnostic use.
