param(
  [int]$Port = 4173,
  [switch]$NoOpen
)

$ErrorActionPreference = "Stop"
$root = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)

function Get-ContentType([string]$path) {
  switch ([System.IO.Path]::GetExtension($path).ToLowerInvariant()) {
    ".html" { return "text/html; charset=utf-8" }
    ".css"  { return "text/css; charset=utf-8" }
    ".js"   { return "application/javascript; charset=utf-8" }
    ".json" { return "application/json; charset=utf-8" }
    ".webmanifest" { return "application/manifest+json; charset=utf-8" }
    ".svg"  { return "image/svg+xml; charset=utf-8" }
    ".png"  { return "image/png" }
    default { return "application/octet-stream" }
  }
}

try {
  $listener.Start()
} catch {
  Write-Host "Could not start the preview server. Port $Port may already be in use." -ForegroundColor Red
  Write-Host "Try: powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 4180"
  Read-Host "Press Enter to exit"
  exit 1
}

$lanIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object {
    $_.IPAddress -notlike "127.*" -and
    $_.IPAddress -notlike "169.254.*" -and
    $_.InterfaceAlias -notlike "*Loopback*"
  } |
  Select-Object -First 1 -ExpandProperty IPAddress

Write-Host ""
Write-Host "Cizhe preview is running" -ForegroundColor Green
Write-Host "Local: http://localhost:$Port"
if ($lanIp) {
  Write-Host "iPad on the same Wi-Fi: http://${lanIp}:$Port"
}
Write-Host "Press Ctrl+C to stop the server."
Write-Host ""

if (-not $NoOpen) {
  Start-Process "http://localhost:$Port"
}

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $requestLine = $reader.ReadLine()
    if ([string]::IsNullOrWhiteSpace($requestLine)) {
      $client.Close()
      continue
    }

    while ($true) {
      $line = $reader.ReadLine()
      if ([string]::IsNullOrEmpty($line)) { break }
    }

    $parts = $requestLine.Split(" ")
    $relativePath = [System.Uri]::UnescapeDataString($parts[1].Split("?")[0]).TrimStart("/")
    if ([string]::IsNullOrWhiteSpace($relativePath)) { $relativePath = "index.html" }

    $candidatePath = [System.IO.Path]::GetFullPath((Join-Path $root $relativePath))
    if (-not $candidatePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $candidatePath -PathType Leaf)) {
      $body = [System.Text.Encoding]::UTF8.GetBytes("Not found")
      $header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
    } else {
      $body = [System.IO.File]::ReadAllBytes($candidatePath)
      $type = Get-ContentType $candidatePath
      $header = "HTTP/1.1 200 OK`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
    }

    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    $stream.Write($body, 0, $body.Length)
    $stream.Flush()
  } catch {
    # Ignore a broken browser connection and continue serving.
  } finally {
    $client.Close()
  }
}
