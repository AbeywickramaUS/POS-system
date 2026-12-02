param(
  [string]$MongoD = 'C:\mongodb\mongodb-win32-x86_64-windows-9.0.8\bin\mongod.exe',
  [string]$MongoSh = 'mongosh',
  [string]$MongoDump = 'mongodump',
  [string]$DbPath = 'C:\mongodb\data\db',
  [string]$LogPath = 'C:\mongodb\logs\mongod.log'
)

$ErrorActionPreference = 'Stop'
$server = (Get-Command $MongoD -CommandType Application -ErrorAction Stop).Source
$shell = (Get-Command $MongoSh -CommandType Application -ErrorAction Stop).Source
$dump = (Get-Command $MongoDump -CommandType Application -ErrorAction Stop).Source
if (-not (Test-Path -LiteralPath (Join-Path $DbPath 'WiredTiger.wt'))) {
  throw "Existing MongoDB data was not found at $DbPath. Check the path before continuing."
}
if (-not (Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue)) {
  throw 'Start the existing standalone MongoDB first so this script can make a verified pre-conversion backup.'
}
$liveDbPath = & $shell '--quiet' '--host' '127.0.0.1' '--port' '27017' '--eval' 'db.serverCmdLineOpts().parsed.storage.dbPath'
if ($LASTEXITCODE -ne 0 -or -not $liveDbPath) { throw 'Could not verify the running MongoDB data folder. No conversion was attempted.' }
$expectedPath = [System.IO.Path]::GetFullPath($DbPath).TrimEnd('\')
$actualPath = [System.IO.Path]::GetFullPath(($liveDbPath | Out-String).Trim()).TrimEnd('\')
if ($actualPath -ine $expectedPath) {
  throw "Running MongoDB uses $actualPath, but the conversion was given $expectedPath. Correct -DbPath before continuing."
}
$currentReplica = & $shell '--quiet' '--host' '127.0.0.1' '--port' '27017' '--eval' 'db.hello().setName || ""'
if (($currentReplica | Out-String).Trim()) { throw 'MongoDB is already a replica set. No conversion is needed.' }

$backupDir = Join-Path $env:APPDATA 'POS-system\pre-replica-backup'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$archive = Join-Path $backupDir ('pos-system-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.archive.gz')
Write-Host "Saving local database backup to $archive"
& $dump '--uri=mongodb://127.0.0.1:27017/pos_system' ('--archive=' + $archive) '--gzip'
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $archive) -or (Get-Item -LiteralPath $archive).Length -lt 100) {
  throw 'The pre-conversion backup failed. MongoDB was left running; no conversion was attempted.'
}

Write-Host 'Backup saved. Stopping the standalone MongoDB gracefully.'
try { & $shell '--quiet' '--host' '127.0.0.1' '--port' '27017' '--eval' 'db.getSiblingDB("admin").adminCommand({shutdown:1})' | Out-Null }
catch { }
Start-Sleep -Seconds 3
if (Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue) {
  throw 'MongoDB did not stop. Stop the existing mongod gracefully, then run the new start script and initialize rs0 manually.'
}

$starter = Join-Path $PSScriptRoot 'start-mongo-replica.ps1'
& $starter -MongoD $server -DbPath $DbPath -LogPath $LogPath
Start-Sleep -Seconds 4
& $shell '--quiet' '--host' '127.0.0.1' '--port' '27017' '--eval' 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Replica initialization failed. Review MongoDB logs before starting the POS.' }
Start-Sleep -Seconds 4
$primary = & $shell '--quiet' '--host' '127.0.0.1' '--port' '27017' '--eval' 'db.hello().isWritablePrimary'
if ($LASTEXITCODE -ne 0 -or ($primary | Out-String).Trim() -ne 'true') {
  throw 'MongoDB did not become primary. Review MongoDB logs before starting the POS.'
}
Write-Host 'Local replica set rs0 is ready. The original database folder was retained.'
Write-Host "Keep the pre-conversion backup at $archive until you verify the POS and a restore copy."
Write-Host 'On future boots, use scripts\start-mongo-replica.ps1 instead of the old standalone mongod command.'
