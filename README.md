# VarPrio — Dual-Mode Human Variant Prioritization Platform (FastAPI)

Production-grade **8-stage human variant prioritization platform** supporting both **Family Trios (`.ped`)** and **Singletons** starting directly from **VEP (`CSQ`)** or **ANNOVAR (`Func.refGene`)** annotated VCF files.

## Key Capabilities
- **Dual-Mode Switching (Stages 1–8)**: Automatically activates **Stage 5A (Trio Segregation: De Novo, AR Hom, Trans Comp-Het, X-Linked)** when a `.ped` file is supplied, or **Stage 5B (Singleton Zygosity & WhatsHap Phasing Flagging)** when no `.ped` is present.
- **Unified VEP / ANNOVAR Schema Harmonizer**: Parses `##INFO=<ID=CSQ>` dynamically or ANNOVAR flat keys (`Func.refGene`, `ExonicFunc.refGene`, `AF_popmax`, `REVEL_score`, `AlphaMissense_score`, `CADD_phred`, `SpliceAI_DS_max`, `LOEUF`, `pLI`, `MANE_SELECT`, `CLNSIG`).
- **Gene-of-Interest Selection Optimizer**: Boost priority, rank target panel first alongside novel P/LP hits, filter strictly to target genes, or relax AF up to 1% for hypomorphic alleles—all with instant live re-optimization.
- **Publication-Grade High-Res Exports**: Export any of the 8 analytical figures (plus a 6-panel master composite) as **PNG (300/600 DPI)**, **Vector PDF**, **Lossless LZW TIFF (300/600 DPI)**, **Multi-Page Clinical PDF Report**, or **CSV / TSV / JSON**.
- **Stage 7 & 8 Integration**: Supports **AnnotSV** SV/CNV filtering, automated pseudogene/read-end bias IGV QC, Sanger confirmation rules, and **DROP (OUTRIDER + FRASER)** RNA-seq PS3 upgrades.

---

## Run & Test Locally

### Using WSL Ubuntu (Preconfigured on this machine)
```powershell
.\start_local_wsl.ps1
```
Then open **http://localhost:8000** (Swagger API docs at **http://localhost:8000/docs**).

### Standard Python 3.12 (Linux/macOS/Windows)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --port 8000
```

---

## Free Cloud Hosting & GitHub + Netlify CI/CD Architecture

Because **Netlify** is a static/JS serverless platform (it does not run persistent Python FastAPI + Matplotlib/ReportLab containers), deploy cleanly with this free split:

1. **GitHub (`main`)**: Push this repository to GitHub. `.github/workflows/ci-cd.yml` automatically runs `pytest` and validates the Docker build on every push.
2. **Frontend → Netlify (Free)**:
   - Connect your GitHub repo to Netlify (`netlify.toml` automatically publishes `frontend/`).
   - Or add `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` to GitHub Repository Secrets for automated GitHub Actions deployment.
3. **Backend (FastAPI + Visualizations) → Free Docker Platforms**:
   - **Option A (Recommended): Hugging Face Spaces (Docker)** — Free **16 GB RAM / 2 vCPU**, zero cold-start issues for Matplotlib/ReportLab, supports our `Dockerfile` directly on port `7860`.
   - **Option B: Render (Free Web Service)** — Uses the included `render.yaml` + `Dockerfile`.
   - **Option C: Koyeb (Free Tier)** — Deploys directly from GitHub `Dockerfile`.
4. **Connect Netlify UI to Backend**: Open your Netlify site, click **API Endpoint** in the top bar, and paste your live FastAPI URL (e.g., `https://username-varprio.hf.space`).
