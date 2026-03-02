param(
  [Parameter(Mandatory=$true)][string]$ProjectPath,
  [string]$TaskName = "PM2 Resurrect"
)

$ErrorActionPreference = "Stop"

# 用「網域\使用者」比較穩
$userId = "$env:USERDOMAIN\$env:USERNAME"

$runner = Join-Path $ProjectPath "pm2-resurrect-runner.ps1"
if (-not (Test-Path -LiteralPath $runner)) {
  throw "Runner not found: $runner"
}

$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$runner`" -ProjectPath `"$ProjectPath`""

# ✅ 登入觸發，不用存密碼，也避免 init system / startup 那些問題
$trigger = New-ScheduledTaskTrigger -AtLogOn

# ✅ 不要最高權限（Limited）
$principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited

# 若已存在就覆蓋
try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch {}

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Force

Write-Host "OK - Installed scheduled task: $TaskName"
Write-Host "OK - Runner: $runner"
