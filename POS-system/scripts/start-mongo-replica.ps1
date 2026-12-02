param(
  [string]$MongoD = 'C:\mongodb\mongodb-win32-x86_64-windows-9.0.8\bin\mongod.exe',
  [string]$DbPath = 'C:\mongodb\data\db',
  [string]$LogPath = 'C:\mongodb\logs\mongod.log'
)

$ErrorActionPreference = 'Stop'
$server = (Get-Command $MongoD -CommandType Application -ErrorAction Stop).Source
if (-not (Test-Path -LiteralPath (Join-Path $DbPath 'WiredTiger.wt'))) {
  throw "Existing MongoDB data was not found at $DbPath. Check the path before starting."
}
$listener = Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue
if ($listener) { throw 'Port 27017 is already in use. Check whether MongoDB is already running.' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $LogPath) | Out-Null
$args = @('--dbpath', ('"' + $DbPath + '"'), '--logpath', ('"' + $LogPath + '"'),
  '--logappend', '--bind_ip', '127.0.0.1', '--replSet', 'rs0')
Start-Process -FilePath $server -ArgumentList $args -WindowStyle Hidden | Out-Null
Write-Host 'Started local MongoDB replica set on 127.0.0.1:27017.'
