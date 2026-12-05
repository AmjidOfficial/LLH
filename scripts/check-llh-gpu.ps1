$ErrorActionPreference = "Continue"

Write-Host ""
Write-Host "LLH GPU CHECK" -ForegroundColor Cyan
Write-Host "This check does not install software or change your PC."
Write-Host ""

$nvidia = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($nvidia) {
  Write-Host "NVIDIA driver tool found:" -ForegroundColor Green
  & nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
  if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "If the GPU reports 8 GiB or more, it may be suitable for local model testing."
  }
} else {
  Write-Host "nvidia-smi was not found." -ForegroundColor Yellow
  Write-Host "This can mean there is no NVIDIA GPU, or the NVIDIA driver is not installed."
}

Write-Host ""
Write-Host "Display adapters detected by Windows:"
Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion | Format-Table -AutoSize

Write-Host ""
Write-Host "System memory:"
Get-CimInstance Win32_ComputerSystem | Select-Object @{Name="Installed RAM (GB)";Expression={[math]::Round($_.TotalPhysicalMemory / 1GB, 1)}} | Format-Table -AutoSize

Write-Host "GPU check finished. Send the output to LLH support. Do not send passwords or secret keys."
