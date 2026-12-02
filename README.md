# VarPrio — Assay-Calibrated Human Variant Prioritization Platform (FastAPI)

Production-grade **8-stage clinical variant prioritization platform** calibrated across **4 assay workflows** (**Germline WES**, **Germline WGS**, **Somatic WES**, **Somatic WGS**) starting directly from **VEP (`CSQ`)** or **ANNOVAR (`Func.refGene`)** annotated VCF files.

## Key Capabilities
- **4-Assay Automatic Benchmark Calibration**:
  - **Germline WES**: `DP ≥ 15x` (`AD ≥ 4`), `GQ ≥ 20`, `Het AB 0.25–0.75` (`0.20–0.80` indels), parental `AB ≤ 0.02` (`AD ≤ 1`), `gnomAD v4.1 LOEUF < 0.60` (AD priority only), ClinGen SVI Class 1–5.
  - **Germline WGS**: `DP ≥ 10x` (`AD ≥ 3`) at 30x PCR-free coverage, GIAB low-complexity/SegDup masking, non-coding `PhyloP > 2.0`, `Gnocchi` constraint, `SpliceAI ≥ 0.20 / 0.50`, multi-kb WhatsHap phasing.
  - **Somatic WES**: Tumor `DP ≥ 30x` (`VAF ≥ 5%`, or `≥ 1.5%` at `≥ 200x`), Normal `DP ≥ 15x` (`VAF ≤ 2%`), Mutect2 `TLOD ≥ 6.3` & `GERMQ ≥ 20` (no diploid GQ), `F1R2/F2R1` & PoN filters, Hotspot/CHIP awareness, CCF/LOH & Dual-Axis VICC Oncogenicity + AMP/ASCO/CAP Tiers I–IV.
  - **Somatic WGS**: Tumor `DP ≥ 20x` (`AD ≥ 3`), Normal `VAF ≤ 1%`, PoN + LCR masking, non-coding *TERT* promoter drivers (`c.-124C>T`, `c.-146C>T`), CCF/LOH, and TMB/MSI/HRD genomic signatures.
- **ClinGen SVI Rules Enforced**: Strict `PM2_Supporting (+1)` cap, `PP5/BP6` removed (ClinVar shown as informational badge only), Pejaver REVEL & Bergquist AlphaMissense calibrated tiers, Walker RNA `PVS1_Strength(RNA)` independence, and `PP1 + PP4 ≤ +5` cap.
- **Publication Quality Exports**: Export any of the 8 analytical figures (plus a 6-panel master composite) as **Publication Quality PNG**, **Vector PDF**, **Lossless LZW TIFF**, **Multi-Page Clinical PDF Report**, or **CSV / TSV / JSON**.

---

## Run & Test Locally

### Using WSL Ubuntu
```powershell
.\start_local_wsl.ps1
```
Then open **http://localhost:8000** (Swagger API docs at **http://localhost:8000/docs**).

### Standard Python 3.12
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --port 8000
```
