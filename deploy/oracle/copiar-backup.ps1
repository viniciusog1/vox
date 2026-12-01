# Copia o backup mais recente do servidor do Vox (Oracle) para esta pasta. Guarda 30.
# Rodado pela tarefa agendada "Vox - copiar backup da nuvem".
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$key = "$env:USERPROFILE\.ssh\vox_oracle"
$log = Join-Path $dir 'copiar-backup.log'
try {
  $name = (& ssh -i $key -o BatchMode=yes -o ConnectTimeout=20 ubuntu@163.176.78.237 'readlink /var/backups/vox/ultimo.tar.gz').Trim()
  if ($name -notmatch '^vox-\d{8}-\d{4}\.tar\.gz$') { throw "nome inesperado: $name" }
  $dest = Join-Path $dir $name
  if (-not (Test-Path $dest)) {
    & scp -i $key -o BatchMode=yes -q "ubuntu@163.176.78.237:/var/backups/vox/$name" "$dest.tmp"
    if ($LASTEXITCODE -ne 0) { throw "scp falhou ($LASTEXITCODE)" }
    Move-Item "$dest.tmp" $dest
  }
  Get-ChildItem $dir -Filter 'vox-*.tar.gz' | Sort-Object Name -Descending | Select-Object -Skip 30 | Remove-Item
  "$(Get-Date -Format s) ok $name" | Add-Content $log
} catch {
  "$(Get-Date -Format s) ERRO $_" | Add-Content $log
  exit 1
}
