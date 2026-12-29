# VarPrio v2.0 — 3-Phase Clinical & Genomic Variant Interpretation Platform

[![CI/CD Pipeline](https://github.com/hariprasad9910/fastapi-varprio-app/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/hariprasad9910/fastapi-varprio-app/actions)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Production-009688.svg)](https://fastapi.tiangolo.com/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg)](https://www.docker.com/)

**VarPrio v2.0** transforms raw post-annotation VCF calls (`VEP CSQ` or `ANNOVAR Func.refGene`) into **clinically actionable, orthogonally validated findings** through a unified **3-Phase, 4-Domain Interpretation Architecture** backed by a production FastAPI Docker engine and instant zero-latency clinical demo presets.

---

## Why VarPrio v2.0?

### The Problem
Clinical sequencing pipelines routinely emit **30,000–180,000+ annotated variants** per case or cohort. Analysts face three chronic bottlenecks:
1. **Cognitive overload** across rigid, single-assay scripts that mix germline, somatic, microbial, and population thresholds.
2. **Inconsistent clinical scoring** (e.g., outdated `PM2` moderate inflation, double-counting ClinVar `PP5/BP6`, misapplying `LOEUF` to recessive or somatic calls).
3. **Slow cloud cold starts** that stall interactive reviews and live demonstrations.

### The Solution
VarPrio v2.0 cleanly separates **universal refinement** from **domain-specific clinical interpretation** and **wet-lab action routing**:
- **Zero-Wait First Load:** 4 realistic **1-Click Instant Clinical Demo Cases** render client-side immediately—even while Render's free-tier Docker backend wakes up.
- **CORS-Free Proxy Routing:** Netlify redirects `/api/*` straight to the Render FastAPI backend (`status = 200`, `force = true`), surfacing live readiness (`"API Engine Ready"` vs. `"Waking Cloud Engine (~30s) — Instant Demo Active"`).
- **Full Publication & Clinical Export Pipeline:** Preserves all 8 Matplotlib/Seaborn analytical figures, the 6-Panel Master Composite (PNG / Vector PDF / Lossless LZW TIFF), multi-page ReportLab Clinical PDF Reports, and CSV/TSV/JSON tables.

---

## System Architecture

```mermaid
flowchart TD
    U["Clinical Analyst / Reviewer"] --> FE["VarPrio v2.0 Static Frontend (Netlify CDN)"]
    FE --> DEMO["Instant Local Fallback Datasets (4 Domains, Zero Wait)"]
    FE -->|"Same-origin /api/* proxy (status 200, force = true)"| API["FastAPI Docker Engine (Render)"]

    subgraph P1["Phase 1: Universal Post-Annotation Refinement"]
        IN["VEP (CSQ) / ANNOVAR (Func.refGene) PASS VCF + Optional .PED / HPO / SV / RNA"]
        QC["Tabular Parsing + QC (DP, GQ, TLOD, AB) + Consequence + In Silico + Conservation"]
        DR["Collapsible Drawer: Customize Statistical & Assay Thresholds (S1-S8)"]
        IN --> QC
        DR -.-> QC
    end

    subgraph P2["Phase 2: 4 Domain-Specific Interpretation Modules"]
        D1["Domain 1: Germline & Rare Disease (WES / WGS)"]
        D2["Domain 2: Clinical Oncology / Somatic (WES / WGS)"]
        D3["Domain 3: Pathogens & Infectious Disease (Microbial WGS)"]
        D4["Domain 4: Cohort & Population Discovery (SKAT-O / PRS)"]
    end

    subgraph P3["Phase 3: Clinical Action & Reporting"]
        KPI["4 Executive KPI Cards"]
        ACT["Wet-Lab & Clinical Action Box (Sanger / ddPCR / RNA-seq / DST)"]
        EXP["Interactive Expandable Table + Exports (PDF, 6-Panel, PNG/PDF/TIFF, CSV/TSV/JSON)"]
    end

    FE --> P1
    API --> P1
    QC --> P2
    DEMO --> P2
    P2 --> P3
```

---

## The 3-Phase, 4-Domain Workflow

### Phase 1 — Universal Post-Annotation Refinement (All Domains)
- Accepts **VEP (`CSQ`)** or **ANNOVAR (`Func.refGene`)** `PASS` VCFs (`.vcf` / `.vcf.gz`) plus optional `.ped` trio pedigree, HPO phenotype terms, Stage 7 AnnotSV TSV, and Stage 8 DROP RNA-seq TSV.
- Automates **5 refinement steps**: Tabular Parsing → Technical QC (`DP`, `GQ`, Allelic Balance) → Consequence Filtering (`MANE Select`) → *In Silico* Deleteriousness (`REVEL`, `AlphaMissense`, `SpliceAI`, `CADD`) → Conservation (`PhyloP100way`, `GERP++`).
- Keeps the default UI clean and overflow-free by tucking the **8-stage parameter controls (`S1–S8`)**, **Gene-of-Interest Optimizer**, and **ClinGen SVI toggles** inside a collapsible **"Customize Statistical & Assay Thresholds (8 Stages)"** drawer.

### Phase 2 — Domain-Specific Interpretation (4 Selectable Cards + 1-Click Demos)

| Domain | Pipeline & Standards | 1-Click Instant Clinical Demo | Highlighted Top Finding |
| :--- | :--- | :--- | :--- |
| **1. Human Germline & Rare Disease (WES/WGS)** | gnomAD v4.1 AF (`<0.1%` / AD `<0.01%`), Trio *de novo* / AR / AD segregation, HPO Exomiser ranking, ClinGen SVI Class 1–5 (`PM2_Supporting` cap, Pejaver REVEL) | **Pediatric Dravet Syndrome Trio** (`48,320` → `12` candidates) | *SCN1A* `c.4933C>T` (`p.Arg1645*`), *de novo* het (`VAF 0.48`, `DP 64x`, `gnomAD AF 0`, `LOEUF 0.12`), **Pathogenic (Class 5: PVS1 + PS2 + PM2_Supporting)** |
| **2. Clinical Oncology / Somatic (WES/WGS)** | Tumor-Normal subtraction, Mutect2 `TLOD ≥ 6.3` & `GERMQ ≥ 20`, CHIP flagging (*DNMT3A/TET2*), VAF/CCF/LOH clonality, TMB/MSI/HRD signatures, VICC + AMP/ASCO/CAP Tiers I–IV | **Lung Adenocarcinoma Tumor-Normal** (`31,450` → `8` somatic drivers) | *EGFR* `c.2573T>G` (`p.Leu858Arg`, VAF `34.2%`, `CCF 0.88`, **Tier I-A** Osimertinib), *DNMT3A* `p.Arg882His` (`VAF 2.1%` CHIP flag), `TMB: 14.2 mut/Mb` |
| **3. Pathogens & Infectious Disease (Microbial WGS)** | AMR SNP/gene profiling (CARD / ResFinder / WHO Catalogue), virulence/serotyping markers, intra-host minor variant detection (`VAF < 50%` emerging resistance) | ***Mycobacterium tuberculosis* Clinical Isolate** (`4,180` → `6` markers) | *rpoB* `p.Ser450Leu` (`96%`, RIF-R) + *katG* `p.Ser315Thr` (`98%`, INH-R, **MDR-TB**) + emerging *gyrA* `p.Asp94Gly` (`12%` minor subclone) |
| **4. Cohort & Population Discovery** | Rare-variant gene burden enrichment (`SKAT-O` / Firth OR), Polygenic Risk Score (PRS) percentile calibration, PCA stratification (`PC1–PC4`, `λ_GC`) | **Cardiometabolic Cohort (`n = 1,250`)** (`186,420` → `9` signals) | *LDLR* rare pLoF burden (`p = 2.4e-8`, `OR = 4.6`) + High **LDL-C PRS (`96th percentile`)** |

### Phase 3 — Clinical Action, Orthogonal Validation & Reporting
- **4 Executive KPI Cards:** `Raw Input Variants`, `Noise Filtered %`, `Prioritized Candidates`, and `Top Actionable Finding`.
- **Dynamic Wet-Lab & Clinical Action Box:**
  - *Germline SNV/Indel* → **Sanger Sequencing** confirmation & parental segregation counseling.
  - *Low-VAF Somatic (`<10%`)* → **ddPCR** orthogonal validation & Molecular Tumor Board review.
  - *Splice-site VUS (`SpliceAI ≥ 0.20`)* → **Targeted RNA-seq / RT-PCR** functional assay.
  - *Pathogen AMR* → **Phenotypic Drug Susceptibility Testing (DST)** & infection control isolation.
- **Interactive Variant Table:** Searchable, filterable rows with **expandable inline stage-by-stage evidence breakdowns**, plus Gene/Signal summary, SV/CNV integration, and filtered audit logs.
- **Publication-Quality Exports:** Clinical PDF Report, 6-Panel Master Composite, PNG / Vector PDF / Lossless LZW TIFF, and CSV / TSV / JSON.

---

## Clinical & Statistical Standards Enforced

- **ClinGen SVI / ACMG-AMP (Germline):**
  - Tavtigian Bayesian scale (`Class 5` ≥ +10 pts, `>99%` posterior; `Class 4` +6 to +9 pts, `90–99%`).
  - Strict **`PM2_Supporting (+1)`** cap (ClinGen SVI 2020).
  - **`PP5 / BP6` removed** from point totals; ClinVar shown strictly as an informational badge (Biesecker & Harrison 2018).
  - Pejaver (2022) **REVEL** & Bergquist (2024/2025) **AlphaMissense** calibrated thresholds; Walker (2023) `PVS1_Strength(RNA)` non-double-counting; `PS2` vs. `PM6` confirmed parentage rule; `gnomAD v4.1 LOEUF < 0.60` (AD priority only).
- **VICC Oncogenicity + AMP/ASCO/CAP Tiers I–IV (Somatic):**
  - Mutect2 `TLOD ≥ 6.3` & `GERMQ ≥ 20` (no diploid GQ requirement), `F1R2/F2R1` & PoN artifact filtering, CHIP flagging, diploid CCF & two-hit TSG LOH estimation, plus TMB / MSI / HRD genomic signatures.
- **CARD / ResFinder / WHO AMR Catalogue v2 (Pathogen WGS):**
  - Fixed clonal AMR calls (`VAF ≥ 80%`) and emerging intra-host heteroresistance (`VAF < 50%`), paired with lineage/virulence markers.
- **Population Genetics QC (Cohort Discovery):**
  - `SKAT-O` rare-variant burden enrichment, Firth-corrected odds ratios, ancestry-adjusted PRS percentiles, and `PC1–PC4` genomic inflation check (`λ_GC`).

---

## FastAPI Backend Endpoints (Preserved)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health & cached run count |
| `GET` | `/api/assay-profiles` | Benchmark specs (`germline_wes`, `germline_wgs`, `somatic_wes`, `somatic_wgs`) |
| `GET` | `/api/config/defaults` | Default `PipelineConfig` Pydantic schema |
| `POST` | `/api/pipeline/run` | Run 8-stage engine on uploaded VCF/PED/HPO/SV/RNA or reference cohort |
| `POST` | `/api/pipeline/reoptimize/{run_id}` | Live re-optimization across stages, cutoffs, or target genes |
| `GET` | `/api/runs/{run_id}` | Retrieve cached run payload |
| `GET` | `/api/export/chart/{run_id}` | Export any of the 8 figures (`png`, `pdf`, `tiff`, Publication Quality) |
| `GET` | `/api/export/report/{run_id}` | Export multi-page ReportLab Clinical PDF Report |
| `GET` | `/api/export/table/{run_id}` | Export prioritized variant table (`csv`, `tsv`, `json`) |

---

## Deployment Routing

- **Frontend (`frontend/`):** Static CDN via Netlify (`netlify.toml` proxies `/api/*` → `https://varprio-fastapi-backend.onrender.com/api/:splat`, `status = 200`, `force = true` for zero-CORS requests).
- **Backend (`backend/`):** Dockerized FastAPI service deployed on Render (`render.yaml`, health check at `/api/health`).
- **CI/CD (`.github/workflows/ci-cd.yml`):** Automated `pytest -v`, Docker image build validation, and Netlify production deploy on pushes to `main`.

---

## Local Setup & Testing

### Option 1: Python 3.12 (Recommended)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --port 8000
```
Open **http://localhost:8000** (interactive Swagger API docs at **http://localhost:8000/docs**).

### Option 2: Windows WSL Helper
```powershell
.\start_local_wsl.ps1
```

### Option 3: Docker
```bash
docker build -t varprio-v2 .
docker run -p 8000:7860 varprio-v2
```

---

## Repository Structure
```text
fastapi-varprio-app/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI routes & static frontend serving
│   │   ├── models/schemas.py      # Pydantic v2 models & PipelineConfig
│   │   └── services/              # assay_profiles, vcf_parser, pipeline_engine, sample_data, visualizer
│   ├── requirements.txt
│   └── tests/test_pipeline.py     # End-to-end backend, ClinGen SVI, Somatic, Export & UI tests
├── frontend/
│   ├── index.html                 # 3-Phase, 4-Domain VarPrio v2.0 workbench
│   ├── style.css                  # Responsive, overflow-free clinical UI + print stylesheet
│   ├── demos.js                   # 4 instant client-side fallback cohorts + Canvas renderer
│   └── app.js                     # Proxy-aware controller, status polling, expandable table & exports
├── Dockerfile
├── netlify.toml                   # Netlify CDN + /api/* -> Render proxy (CORS-free)
├── render.yaml                    # Render Docker web service spec
└── .github/workflows/ci-cd.yml    # pytest, Docker build & Netlify deploy workflow
```

## License & Disclaimer
Open-source clinical research software. **For research and educational demonstration only** — clinical diagnostic reporting requires laboratory validation under CAP/CLIA or equivalent regulatory frameworks.
