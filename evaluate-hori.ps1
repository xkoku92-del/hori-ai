$ErrorActionPreference = 'Stop'

$cases = @(
  @{ Model = 'hori-apex'; Prompt = 'Create a three-day plan to launch a small portfolio website. Include dependencies, a quality check, and one fallback if a task slips.' },
  @{ Model = 'hori-think'; Prompt = 'A workshop sells 18 kits at $24 each. A service fee is 12% of the sales total and delivery costs $35. Calculate the full total and show each step.' },
  @{ Model = 'hori-create'; Prompt = 'Write a warm, clear 50-word announcement for a neighborhood repair cafe opening Saturday. Mention free entry, bring-one-item limit, and 10 a.m. start.' },
  @{ Model = 'hori-vision'; Prompt = 'I have not attached an image. Tell me what you need before you can describe it. Do not guess what is in it.' },
  @{ Model = 'hori-scout'; Prompt = 'What is the latest official update about a current product release? You do not have a live web-search tool in this local test. State that limitation clearly and give me a verification plan.' },
  @{ Model = 'hori-local'; Prompt = 'Write a complete safe C function bool safe_add_int32(int32_t a, int32_t b, int32_t *out) that returns true and writes the sum to *out on success, and returns false without modifying *out on overflow. Use the correct pre-addition checks for both positive and negative b, include required headers, and show one successful example call with expected result. Do not show a failure example.' }
)

$results = @()
foreach ($case in $cases) {
  $payload = @{ model = $case.Model; messages = @(@{ role = 'user'; content = $case.Prompt }); stream = $false; think = $false; options = @{ num_predict = 720 } } | ConvertTo-Json -Depth 6
  $reply = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/chat' -Method Post -ContentType 'application/json' -Body $payload -TimeoutSec 240
  $answer = [string]$reply.message.content
  if ([string]::IsNullOrWhiteSpace($answer)) { throw "$($case.Model) returned an empty answer." }
  if ($answer -match 'preview response|sample rather than a live model answer') { throw "$($case.Model) returned a placeholder instead of model output." }
  if ($case.Model -eq 'hori-think' -and $answer -notmatch '518[.]84') { throw 'Hori Think failed the expected total check for $432 + $51.84 + $35.' }
  if ($case.Model -eq 'hori-local' -and ($answer -notmatch 'INT32_MAX\s*-\s*b' -or $answer -notmatch 'INT32_MIN\s*-\s*b' -or $answer -notmatch '\*out\s*=\s*a\s*\+\s*b' -or $answer -notmatch 'return\s+false' -or $answer -match '(?is)if\s*\(!?\s*safe_add[^\{]*\)\s*\{[^}]*printf[^}]*result')) { throw 'Hori Local failed the signed-overflow correctness checks.' }
  $results += [pscustomobject]@{ Model = $case.Model; Characters = $answer.Length; Answer = $answer.Trim() }
  Write-Host "`n===== $($case.Model) ($($answer.Length) characters) ====="
  Write-Host $answer.Trim()
}

$results | Export-Csv -Encoding UTF8 (Join-Path $PSScriptRoot 'evaluation-results.csv')
Write-Host "`nSaved evaluation results to evaluation-results.csv"
