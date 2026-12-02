# Start VarPrio FastAPI + Frontend locally on http://localhost:8000 (WSL)
Write-Host "Starting VarPrio FastAPI server on http://localhost:8000 ..." -ForegroundColor Cyan
wsl bash -c "cd /mnt/c/Users/acer/.gemini/antigravity/scratch/fastapi-varprio-app/backend && ~/venvs/varprio/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000"
