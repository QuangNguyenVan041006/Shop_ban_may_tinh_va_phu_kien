param([switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Test-LocalPort([int]$Port, [string]$Address = 'localhost') {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connection = $client.ConnectAsync($Address, $Port)
        if (-not $connection.Wait(1000)) { return $false }
        return $client.Connected
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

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

    $backendPort = 'import { getConfig } from "./src/backend/config/env.js"; console.log(getConfig().PORT);' | & node --input-type=module
    if ($LASTEXITCODE -ne 0 -or "$backendPort" -notmatch '^\d+$') {
        throw 'Khong doc duoc cong backend. Kiem tra cau hinh src/backend/.env.'
    }
    $frontendResponse = $null
    try {
        $frontendResponse = Invoke-WebRequest -Uri 'http://localhost:5173/@vite/client' -UseBasicParsing -TimeoutSec 3
        $frontendRunning = $true
    } catch {
        $frontendRunning = ($null -ne $_.Exception.Response) -or (Test-LocalPort 5173)
    }
    try {
        $null = Invoke-WebRequest -Uri "http://127.0.0.1:$backendPort/api/v1/health/ready" -UseBasicParsing -TimeoutSec 3
        $backendRunning = $true
    } catch {
        $backendRunning = ($null -ne $_.Exception.Response) -or (Test-LocalPort ([int]$backendPort) '127.0.0.1')
    }
    if ($frontendRunning) {
        if (-not $frontendResponse -or $frontendResponse.Content -notmatch 'createHotContext') {
            throw 'Cong 5173 dang duoc ung dung khac su dung. Hay dong ung dung do roi thu lai.'
        }
        Write-Host 'Frontend da bat: giu nguyen, khong chay them.' -ForegroundColor Green
    }
    if ($backendRunning) {
        $null = Invoke-WebRequest -Uri "http://127.0.0.1:$backendPort/api/v1/health/ready" -UseBasicParsing -TimeoutSec 5
        Write-Host 'Backend da bat va san sang: giu nguyen, khong chay them.' -ForegroundColor Green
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
    Write-Host "Backend: http://127.0.0.1:$backendPort"
    Write-Host 'Doi frontend hien Ready roi mo dia chi website.'
    Write-Host 'Giu cac cua so dang chay. Ctrl+C chi dung tien trinh duoc bat trong cua so nay.'
    Write-Host ''

    if ($frontendRunning -and $backendRunning) {
        Write-Host 'Ca frontend va backend deu da bat. Ban co the mo website ngay.' -ForegroundColor Green
        exit 0
    } elseif ($frontendRunning) {
        Write-Host 'Chi bat backend...' -ForegroundColor Cyan
        & npm.cmd run dev:backend
    } elseif ($backendRunning) {
        Write-Host 'Chi bat frontend...' -ForegroundColor Cyan
        & npm.cmd run dev:frontend
    } else {
        & npm.cmd run dev:all
    }
    exit $LASTEXITCODE
} catch {
    Write-Host "LOI: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
