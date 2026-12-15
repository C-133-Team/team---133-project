# Tempo: build frontend and serve everything at http://127.0.0.1:8000
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1
#         (or double-click start.cmd)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Write-Host "== Tempo: setup and launch ==" -ForegroundColor Cyan

# 1) Backend Python environment
if (-not (Test-Path 'backend\.venv\Scripts\python.exe')) {
    Write-Host "[1/4] Creating Python virtual environment..." -ForegroundColor Yellow
    python -m venv backend\.venv
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create venv: Python 3.11+ must be in PATH' }
}
& backend\.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r backend\requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'pip install failed' }

# 2) npm dependencies (first run only)
if (-not (Test-Path 'frontend\node_modules')) {
    Write-Host "[2/4] Installing npm dependencies (first run, 1-2 min)..." -ForegroundColor Yellow
    Push-Location frontend
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'npm install failed' }
    Pop-Location
}

# 3) Build SPA (on failure fall back to existing frontend\dist if present)
Write-Host "[3/4] Building frontend (npm run build)..." -ForegroundColor Yellow
Push-Location frontend
npm run build
$buildOk = $LASTEXITCODE -eq 0
Pop-Location
if (-not $buildOk) {
    if (Test-Path 'frontend\dist\index.html') {
        Write-Warning 'Build failed - using the already built frontend\dist'
    } else {
        throw 'Build failed and no ready-made frontend\dist exists'
    }
}

# 4) FastAPI serves both API and SPA
$env:FRONTEND_DIST = Join-Path $PSScriptRoot 'frontend\dist'
$env:TEMPO_ALLOW_SEED = '1'
Write-Host "[4/4] Server: http://127.0.0.1:8000  (Ctrl+C to stop)" -ForegroundColor Green
if ($env:TEMPO_NO_BROWSER -ne '1') {
    $null = Start-Job { Start-Sleep -Seconds 3; Start-Process 'http://127.0.0.1:8000' }
}
Push-Location backend
& .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
