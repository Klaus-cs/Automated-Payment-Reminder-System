$ErrorActionPreference = 'Stop'

function Read-RequiredValue([string]$label) {
  do {
    $value = Read-Host $label
    if ([string]::IsNullOrWhiteSpace($value)) { Write-Host 'This value is required.' -ForegroundColor Yellow }
  } while ([string]::IsNullOrWhiteSpace($value))
  return $value.Trim()
}

function Read-SecretValue([string]$label) {
  $secure = Read-Host $label -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$env:FEISHU_MODE = 'live'
$env:FEISHU_FORCE_CONFIG = '1'
$env:FEISHU_APP_ID = Read-RequiredValue 'Feishu App ID (starts with cli_)'
$env:FEISHU_APP_SECRET = Read-SecretValue 'Feishu App Secret (hidden input)'
$env:FEISHU_TENANT_KEY = Read-Host 'Feishu Tenant Key (optional, OAuth can fill it later)'
$env:SOURCE_URL = Read-RequiredValue 'Read-only source URL (local: http://127.0.0.1:18765/source)'
$env:SOURCE_AUTH = Read-Host 'Source Authorization (optional)'
$env:FEISHU_GROUP_CHAT_ID = Read-Host 'Feishu reminder group chat ID (optional, can configure in the desk)'

Write-Host ''
Write-Host 'Running live preflight. Secrets are not printed.' -ForegroundColor Cyan
npm run preflight:live
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host 'Preflight passed. Starting the local Feishu desk. Values remain in this process only.' -ForegroundColor Green
npm start
