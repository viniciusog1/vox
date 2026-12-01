#!/usr/bin/env bash
# Depois que o usuário publica: confere que a release mais recente do GitHub é a nova e que o
# atualizador automático vai achá-la (latest.yml baixável, mesma versão e sha512 do build local).
# Uso (na raiz do repositório): bash .claude/skills/vox-release/scripts/conferir-publicada.sh
set -u
V=$(node -p "require('./package.json').version")
BASE="https://github.com/viniciusog1/vox/releases/latest/download"
REMOTO=$(curl -sL "$BASE/latest.yml")
if [ -z "$REMOTO" ] || ! echo "$REMOTO" | grep -q '^version:'; then
  echo "ERRO: a release mais recente não tem latest.yml (o atualizador de todos recebe 404). Anexe os três arquivos."; exit 1
fi
RV=$(echo "$REMOTO" | sed -n 's/^version: *//p' | head -1)
RSHA=$(echo "$REMOTO" | sed -n 's/^sha512: *//p' | head -1)
LSHA=$(sed -n 's/^sha512: *//p' dist/latest.yml 2>/dev/null | head -1)
echo "release mais recente: $RV (local: $V)"
[ "$RV" = "$V" ] || { echo "ERRO: a mais recente não é a $V (publicou como pre-release ou draft?)"; exit 1; }
if [ -n "$LSHA" ]; then [ "$RSHA" = "$LSHA" ] && echo "ok   latest.yml publicado = o do build local" || { echo "ERRO: latest.yml publicado é de outro build"; exit 1; }; fi
for f in "Vox-Setup-$V.exe" "Vox-Setup-$V.exe.blockmap"; do
  C=$(curl -sIL -o /dev/null -w '%{http_code}' "$BASE/$f")
  [ "$C" = 200 ] && echo "ok   $f baixável" || { echo "ERRO: $f -> HTTP $C"; exit 1; }
done
C=$(curl -sIL -o /dev/null -w '%{http_code}' "$BASE/Vox-$V.apk")
[ "$C" = 200 ] && echo "ok   Vox-$V.apk anexado" || echo "aviso: Vox-$V.apk ainda não está lá (o Actions anexa alguns minutos depois; confira de novo)"
echo "Release $V publicada certa: os Vox instalados vão avisar da atualização em até 4 h (ou ao abrir)."
