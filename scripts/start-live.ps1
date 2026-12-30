$ErrorActionPreference = 'Stop'

function Read-RequiredValue([string]$label) {
  do {
    $value = Read-Host $label
    if ([string]::IsNullOrWhiteSpace($value)) { Write-Host '该项不能为空' -ForegroundColor Yellow }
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
$env:FEISHU_APP_ID = Read-RequiredValue '飞书 App ID（cli_ 开头）'
$env:FEISHU_APP_SECRET = Read-SecretValue '飞书 App Secret（输入时不回显）'
$env:FEISHU_TENANT_KEY = Read-RequiredValue '飞书 Tenant Key'
$env:SOURCE_URL = Read-RequiredValue '只读数据源 URL（本地模拟可填 http://127.0.0.1:18765/source）'
$env:SOURCE_AUTH = Read-Host '数据源 Authorization（可留空）'

Write-Host ''
Write-Host '正在执行 live 配置预检，不会输出密钥。' -ForegroundColor Cyan
npm run preflight:live
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '预检通过，正在启动本地飞书工作台。关闭工作台后，当前窗口中的配置不会保存到文件。' -ForegroundColor Green
npm start
