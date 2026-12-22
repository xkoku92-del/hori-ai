$ErrorActionPreference = 'Stop'

$ollamaCommand = Get-Command 'ollama' -ErrorAction SilentlyContinue
$ollama = if ($ollamaCommand) { $ollamaCommand.Source } else { Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe' }
if (-not (Test-Path -LiteralPath $ollama)) {
  throw 'Ollama is not installed. Install it from https://ollama.com/download, then run this script again.'
}

$modelStore = Join-Path $PSScriptRoot 'models\store'
New-Item -ItemType Directory -Force -Path $modelStore | Out-Null
$env:OLLAMA_MODELS = $modelStore
$env:OLLAMA_HOST = '127.0.0.1:11434'

$available = $false
try {
  Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 | Out-Null
  $available = $true
} catch {}

if (-not $available) {
  Write-Host 'Starting the local Ollama service...'
  Start-Process -FilePath $ollama -ArgumentList 'serve' -WindowStyle Hidden
  for ($attempt = 0; $attempt -lt 12; $attempt++) {
    Start-Sleep -Milliseconds 750
    try {
      Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 | Out-Null
      $available = $true
      break
    } catch {}
  }
}

if (-not $available) { throw 'Ollama is installed, but this environment could not reach its local service at 127.0.0.1:11434. Start Ollama normally, then rerun this script.' }

Write-Host 'Downloading the Qwen3.5 4B base model (about 3–4 GB)...'
& $ollama pull 'qwen3.5:4b'
if ($LASTEXITCODE -ne 0) { throw 'The base model download failed.' }

$profiles = @(
  @{ Name = 'hori-apex'; File = 'Hori-Apex.Modelfile' },
  @{ Name = 'hori-think'; File = 'Hori-Think.Modelfile' },
  @{ Name = 'hori-create'; File = 'Hori-Create.Modelfile' },
  @{ Name = 'hori-vision'; File = 'Hori-Vision.Modelfile' },
  @{ Name = 'hori-scout'; File = 'Hori-Scout.Modelfile' },
  @{ Name = 'hori-local'; File = 'Hori-Local.Modelfile' }
)

foreach ($profile in $profiles) {
  $modelfile = Join-Path $PSScriptRoot (Join-Path 'models\profiles' $profile.File)
  Write-Host "Creating $($profile.Name)..."
  & $ollama create $profile.Name -f $modelfile
  if ($LASTEXITCODE -ne 0) { throw "Could not create $($profile.Name)." }
}

Write-Host 'All six Hori variants are ready. Start the web app with: npm start'
