$ErrorActionPreference = 'Stop'

$ollama = Get-Command 'ollama' -ErrorAction SilentlyContinue
if (-not $ollama) { throw 'Ollama is not available on PATH.' }

$expected = @('hori-apex', 'hori-think', 'hori-create', 'hori-vision', 'hori-scout', 'hori-local')
$installed = @(& $ollama.Source list | Select-Object -Skip 1 | ForEach-Object { ($_ -split '\s+')[0] })
$missing = @($expected | Where-Object { $_ -notin $installed -and "$($_):latest" -notin $installed })
if ($missing.Count -gt 0) { throw "Missing Hori model variants: $($missing -join ', '). Run setup-local-models.ps1 first." }

foreach ($model in $expected) {
  $payload = @{ model = $model; messages = @(@{ role = 'user'; content = 'Reply with the exact word READY.' }); stream = $false; think = $false; options = @{ num_predict = 32 } } | ConvertTo-Json -Depth 5
  $reply = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/chat' -Method Post -ContentType 'application/json' -Body $payload -TimeoutSec 120
  if ([string]::IsNullOrWhiteSpace($reply.message.content)) { throw "$model returned an empty answer." }
  Write-Host "$model responded: $($reply.message.content.Trim())"
}

Write-Host 'All six local Hori variants responded.'
