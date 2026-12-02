param(
  [string]$Remote = 'posdrive-crypt:pos-system-backups',
  [string]$MongoDump = 'mongodump',
  [string]$Rclone = 'rclone'
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -CommandType Application -ErrorAction Stop).Source
$dump = (Get-Command $MongoDump -CommandType Application -ErrorAction Stop).Source
$rcloneExe = (Get-Command $Rclone -CommandType Application -ErrorAction Stop).Source

if ($Remote -notmatch '^[\w.-]+:[\w./-]+$' -or $Remote.Contains('..')) {
  throw 'Remote must be an rclone crypt remote and folder, for example posdrive-crypt:pos-system-backups.'
}
$remoteName = $Remote.Split(':')[0]
$remoteDefinition = (& $rcloneExe config show $remoteName | Out-String)
if ($LASTEXITCODE -ne 0 -or $remoteDefinition -notmatch '(?m)^type\s*=\s*crypt\s*$') {
  throw "Create the rclone crypt remote '$remoteName' before installing the backup task."
}
$baseName = [regex]::Match($remoteDefinition, '(?m)^remote\s*=\s*([\w.-]+):').Groups[1].Value
if (-not $baseName) { throw 'Crypt remote must point to a Google Drive remote.' }
$baseDefinition = (& $rcloneExe config show $baseName | Out-String)
if ($LASTEXITCODE -ne 0 -or $baseDefinition -notmatch '(?m)^type\s*=\s*drive\s*$') {
  throw 'Crypt remote must point to a Google Drive remote.'
}
& $rcloneExe lsf $Remote --max-depth 1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Google Drive connection failed. Complete rclone authorization first.' }

$dataDir = Join-Path $env:APPDATA 'POS-system'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$configFile = Join-Path $dataDir 'backup.json'
if (-not (Test-Path -LiteralPath $configFile)) {
  $backupConfig = @{
    remote = $Remote
    mongodump = $dump
    rclone = $rcloneExe
    mongoUri = 'mongodb://127.0.0.1:27017/pos_system'
    localDirectory = (Join-Path $dataDir 'backups')
    retentionDays = 30
  }
  [System.IO.File]::WriteAllText($configFile, ($backupConfig | ConvertTo-Json), (New-Object System.Text.UTF8Encoding $false))
} elseif ((Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json).remote -ne $Remote) {
  throw "Existing backup configuration uses a different remote. Review $configFile before continuing."
}

$script = Join-Path $project 'server\backup.js'
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $script + '"') -WorkingDirectory $project
$trigger = New-ScheduledTaskTrigger -Daily -At '9:00 PM'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Hours 1) -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$userId = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'POS Nightly Google Drive Backup' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Daily 9:00 PM backup task installed for $userId."
Write-Host "Configuration: $configFile"
Write-Host 'Run node server/backup.js once after closing the POS and check Settings for Last verified upload.'
