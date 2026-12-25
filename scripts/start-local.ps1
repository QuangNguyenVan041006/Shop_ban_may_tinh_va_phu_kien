param([switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

try {
    foreach ($command in @('node', 'npm.cmd', 'docker')) {
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
            throw "Khong tim thay $command. Hay cai Node.js va Docker Desktop, roi mo lai file BAT-WEBSITE.bat."
        }
    }

    if (-not (Test-Path -LiteralPath 'node_modules/.bin/concurrently.cmd')) {
        throw 'Chua cai thu vien. Mo terminal tai thu muc du an va chay: npm.cmd ci'
    }
    if (-not (Test-Path -LiteralPath 'src/backend/.env')) {
        throw 'Chua co cau hinh backend. Lam theo muc Cai dat lan dau trong README.md.'
    }

    $ErrorActionPreference = 'Continue'
    & docker info --format '{{.ServerVersion}}' *> $null
    $dockerExitCode = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($dockerExitCode -ne 0) {
        throw 'Docker Desktop chua san sang. Hay mo Docker Desktop, doi engine chay xong roi thu lai.'
    }

    if ($CheckOnly) {
        Write-Host 'Kiem tra dieu kien khoi dong: DAT.' -ForegroundColor Green
        exit 0
    }

    Write-Host 'Dang bat database...' -ForegroundColor Cyan
    & npm.cmd run db:up
    if ($LASTEXITCODE -ne 0) {
        throw 'Khong khoi dong duoc database. Kiem tra thong bao Docker o tren.'
    }

    Write-Host ''
    Write-Host 'Website: http://localhost:5173' -ForegroundColor Green
    Write-Host 'Backend mac dinh: http://127.0.0.1:3001'
    Write-Host 'Doi frontend hien Ready roi mo dia chi website.'
    Write-Host 'Giu cua so nay trong khi su dung. Nhan Ctrl+C de tat ca frontend va backend.'
    Write-Host 'Neu bao cong da duoc su dung, dung cua so cu truoc khi bat lai.'
    Write-Host ''

    & npm.cmd run dev:all
    exit $LASTEXITCODE
} catch {
    Write-Host "LOI: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
