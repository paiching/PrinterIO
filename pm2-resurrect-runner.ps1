param(
  [Parameter(Mandatory=$true)][string]$ProjectPath,
  [string]$Pm2Home = "$env:USERPROFILE\.pm2",
  [string]$Pm2Cmd  = "$env:APPDATA\npm\pm2.cmd"
)

$ErrorActionPreference = "Stop"

$logDir  = Join-Path $ProjectPath "logs"
$logPath = Join-Path $logDir "pm2-resurrect.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Log([string]$msg) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  Add-Content -Path $logPath -Value "[$ts] $msg"
}

Log "=== Runner start ==="
Log "ProjectPath=$ProjectPath"
Log "Pm2Home=$Pm2Home"
Log "Pm2Cmd=$Pm2Cmd"

# ✅ 強制指定 PM2_HOME，避免排程用到別的帳號資料夾（dump 找不到）
$env:PM2_HOME = $Pm2Home

# ✅ 確保 pm2.cmd 存在
if (-not (Test-Path -LiteralPath $Pm2Cmd)) {
  Log "ERROR: pm2.cmd not found"
  throw "pm2.cmd not found at $Pm2Cmd"
}

# ✅ 切到專案目錄（避免 ecosystem 相對路徑出錯）
Set-Location -LiteralPath $ProjectPath

# ✅ 開機/登入後稍等一下（避免網路/磁碟還沒 ready）
Start-Sleep -Seconds 5

Log "Run: pm2 resurrect"
& $Pm2Cmd resurrect 2>&1 | ForEach-Object { Log $_ }

Log "Run: pm2 status"
& $Pm2Cmd status 2>&1 | ForEach-Object { Log $_ }

Log "=== Runner end ==="
