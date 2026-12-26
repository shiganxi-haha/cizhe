param(
  [ValidateRange(1,65535)][int]$Port = 4173,
  [switch]$NoOpen,
  [switch]$Lan
)

# Windows PowerShell 5.1+, no dependencies. For local previews only.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
$address = if ($Lan) { [Net.IPAddress]::Any } else { [Net.IPAddress]::Loopback }
$listener = [Net.Sockets.TcpListener]::new($address, $Port)
$waiting = [Collections.Generic.List[object]]::new()
$types = @{
  '.html'='text/html; charset=utf-8'
  '.css'='text/css; charset=utf-8'
  '.js'='application/javascript; charset=utf-8'
  '.mjs'='application/javascript; charset=utf-8'
  '.json'='application/json; charset=utf-8'
  '.webmanifest'='application/manifest+json; charset=utf-8'
  '.txt'='text/plain; charset=utf-8'
  '.md'='text/markdown; charset=utf-8'
  '.svg'='image/svg+xml; charset=utf-8'
  '.png'='image/png'
  '.ico'='image/x-icon'
  '.webp'='image/webp'
  '.woff2'='font/woff2'
  '.zip'='application/zip'
  '.wasm'='application/wasm'
}

function Send-PreviewResponse($stream, $method, $status, $mime, [byte[]]$bytes, [string]$extra='') {
  $header = "HTTP/1.1 $status`r`nContent-Type: $mime`r`nContent-Length: $($bytes.Length)`r`n" +
    "Cache-Control: no-cache`r`nX-Content-Type-Options: nosniff`r`n" + $extra + "Connection: close`r`n`r`n"
  $encoded = [Text.Encoding]::ASCII.GetBytes($header)
  $stream.Write($encoded,0,$encoded.Length)
  if ($method -ne 'HEAD' -and $bytes.Length) { $stream.Write($bytes,0,$bytes.Length) }
  $stream.Flush()
}

function Invoke-PreviewRequest($client) {
  $client.ReceiveTimeout = 2500
  $client.SendTimeout = 8000
  $stream = $client.GetStream()
  $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
  try {
    $line = $reader.ReadLine()
    if (!$line -or $line.Length -gt 8192) { return }
    $parts = $line.Split(' ')
    $method = $parts[0]
    for ($j=0; $j -lt 100; $j++) {
      $header = $reader.ReadLine()
      if ([string]::IsNullOrEmpty($header)) { break }
    }
    if ($method -notin 'GET','HEAD') {
      Send-PreviewResponse $stream $method '405 Method Not Allowed' 'text/plain' ([byte[]]@()) "Allow: GET, HEAD`r`n"
      return
    }
    $target = $parts[1]
    if ($target -notmatch '^/[^/]' -and $target -ne '/') { $target = '/invalid' }
    $pathOnly = $target.Split('?')[0]
    $path = [Uri]::UnescapeDataString($pathOnly).TrimStart('/')
    $file = $null
    if ($path -notmatch '[\\:\x00-\x1F]' -and $path -notmatch '(^|/)\.\.?(/|$)') {
      $file = [IO.Path]::GetFullPath($root + $path)
      if (!$file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { $file=$null }
    }
    if ($file -and [IO.Directory]::Exists($file)) {
      if (!$pathOnly.EndsWith('/')) {
        $location = $pathOnly + '/' + $target.Substring($pathOnly.Length)
        Send-PreviewResponse $stream $method '308 Permanent Redirect' 'text/plain' ([byte[]]@()) "Location: $location`r`n"
        return
      }
      $file = [IO.Path]::Combine($file,'index.html')
    }
    if (!$file -or ![IO.File]::Exists($file)) {
      Send-PreviewResponse $stream $method '404 Not Found' 'text/plain' ([Text.Encoding]::ASCII.GetBytes('Not found'))
      return
    }
    $mime = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]
    if (!$mime) { $mime = 'application/octet-stream' }
    Send-PreviewResponse $stream $method '200 OK' $mime ([IO.File]::ReadAllBytes($file))
  } finally {
    $reader.Dispose()
  }
}

try {
  $listener.Start()
} catch {
  Write-Host "Port $Port unavailable. Try: powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 -Port 4180" -ForegroundColor Red
  if (!$NoOpen) { [void](Read-Host 'Press Enter to exit') }
  exit 1
}

try {
  # The existing 3.7.3 extension permits this specific local address.
  $local = if ($Port -eq 8791) { "http://127.0.0.1:8791/" } else { "http://localhost:$Port/" }
  Write-Host "Cizhe preview: $local" -ForegroundColor Green
  if ($Lan) {
    Write-Host 'LAN access enabled for this preview. Use on a trusted network.'
    [Net.Dns]::GetHostAddresses([Net.Dns]::GetHostName()) | Where-Object {
      $_.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and ![Net.IPAddress]::IsLoopback($_)
    } | ForEach-Object { Write-Host "LAN: http://$($_.IPAddressToString):$Port/" }
  }
  Write-Host 'Press Ctrl+C to stop.'
  if (!$NoOpen) { Start-Process $local }

  while ($true) {
    # Keep speculative browser preconnects out of the request queue.
    if (!$waiting.Count -and !$listener.Pending()) { Start-Sleep -Milliseconds 24; continue }
    while ($listener.Pending() -and $waiting.Count -lt 32) {
      $waiting.Add(@{Client=$listener.AcceptTcpClient(); Deadline=[DateTime]::UtcNow.AddSeconds(5)})
    }
    for ($i=$waiting.Count-1; $i -ge 0; $i--) {
      $pending = $waiting[$i]
      $client = $pending.Client
      try {
        if (!$client.Client.Poll(0,[Net.Sockets.SelectMode]::SelectRead) -and [DateTime]::UtcNow -lt $pending.Deadline) { continue }
        if ($client.Available) { Invoke-PreviewRequest $client }
      } catch {
        Write-Verbose $_.Exception.Message
      }
      $client.Close()
      $waiting.RemoveAt($i)
    }
    if ($waiting.Count -and !$listener.Pending()) { Start-Sleep -Milliseconds 5 }
  }
} finally {
  foreach ($pending in $waiting) { $pending.Client.Close() }
  $listener.Stop()
}
