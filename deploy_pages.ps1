# Deploy Fair Padel + Courtside to Cloudflare Pages: https://fair-padel.pages.dev
# Copies only the public files (no tests, READMEs, git or config files) to a temp folder and runs
# `wrangler pages deploy` on it. Run: powershell -File padel\deploy_pages.ps1
# (Not Python: the Microsoft Store Python redirects AppData for its child processes, so wrangler
#  started from it cannot see its own login.)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$files = @(
  'index.html', 'app.js', 'logic.js', 'style.css',
  'score/index.html', 'score/app.js', 'score/score.js', 'score/stats.js', 'score/i18n.js',
  'score/style.css', 'score/sw.js', 'score/icon.svg', 'score/manifest.webmanifest'
)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('fair-padel-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$site = Join-Path $tmp 'site'
try {
  foreach ($f in $files) {
    $dst = Join-Path $site $f
    New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
    Copy-Item (Join-Path $here $f) $dst
  }
  # run outside the repo so wrangler does not read this folder's git state
  Push-Location $tmp
  try {
    & npx --yes wrangler@4 pages deploy $site --project-name fair-padel --branch main --commit-dirty=true
    if ($LASTEXITCODE -ne 0) { throw "wrangler exited with $LASTEXITCODE" }
  } finally { Pop-Location }
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
