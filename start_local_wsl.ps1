# Start VarPrio FastAPI + Frontend locally on http://localhost:8000 (WSL / Linux / macOS)
$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting VarPrio FastAPI server on http://localhost:8000 ..." -ForegroundColor Cyan
wsl bash -c "cd /mnt/c/Users/acer/.gemini/antigravity/scratch/variant-prioritization-platform/backend && ~/venvs/varprio/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000"
