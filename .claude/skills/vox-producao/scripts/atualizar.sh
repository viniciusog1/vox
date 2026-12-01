#!/usr/bin/env bash
# Atualiza o servidor do Vox na nuvem com o código commitado do HEAD (que precisa estar na main).
# Backup antes; monta o código novo em /opt/vox.novo; troca e reinicia; se não responder em 30 s,
# volta sozinho para o anterior. --simular faz tudo menos trocar e reiniciar.
# Uso (na raiz do repositório): bash .claude/skills/vox-producao/scripts/atualizar.sh [--simular] [--forcar]
set -euo pipefail
KEY="${VOX_SSH_KEY:-$HOME/.ssh/vox_oracle}"
HOST="${VOX_HOST:-ubuntu@163.176.78.237}"
URL="${VOX_URL:-https://163-176-78-237.sslip.io}"
SIMULAR=0; FORCAR=0
for a in "$@"; do case "$a" in --simular) SIMULAR=1 ;; --forcar) FORCAR=1 ;; *) echo "opção desconhecida: $a"; exit 2 ;; esac; done

[ -f src/server/cli.js ] || { echo "Rode na raiz do repositório do Vox."; exit 2; }
git fetch -q origin
if [ "$FORCAR" = 0 ]; then
  if ! git diff --quiet HEAD -- package.json package-lock.json src assets; then
    echo "Há mudanças não commitadas em src/, assets/ ou package*.json. Commit (e merge) antes, ou use --forcar."; exit 1
  fi
  if ! git merge-base --is-ancestor HEAD origin/main; then
    echo "O HEAD ($(git rev-parse --short HEAD)) não está na origin/main. A produção só recebe código já juntado na main (use --forcar só se o usuário pedir)."; exit 1
  fi
fi
VERSAO=$(node -p "require('./package.json').version")
COMMIT=$(git rev-parse --short HEAD)
PACOTE=$(mktemp -d)/vox-codigo.tar.gz
git archive --format=tar.gz -o "$PACOTE" HEAD package.json package-lock.json src assets
echo "Código: $VERSAO ($COMMIT), $(du -h "$PACOTE" | cut -f1). Simulação: $SIMULAR"
scp -q -i "$KEY" "$PACOTE" "$HOST:/tmp/vox-codigo.tar.gz"
rm -f "$PACOTE"

ssh -i "$KEY" -o BatchMode=yes "$HOST" "SIMULAR=$SIMULAR COMMIT=$COMMIT bash -s" <<'REMOTO'
set -euo pipefail
echo "== backup antes"
sudo systemctl start vox-backup
echo "backup: $(readlink /var/backups/vox/ultimo.tar.gz)"
echo "== montando /opt/vox.novo"
sudo rm -rf /opt/vox.novo && sudo mkdir /opt/vox.novo
sudo tar -xzf /tmp/vox-codigo.tar.gz -C /opt/vox.novo && rm -f /tmp/vox-codigo.tar.gz
echo "$COMMIT" | sudo tee /opt/vox.novo/COMMIT >/dev/null
cd /opt/vox.novo
sudo npm ci --omit=dev --no-audit --no-fund --loglevel=error
node --check src/server/cli.js && node --check src/server/vox-server.js
if [ "$SIMULAR" = 1 ]; then
  sudo rm -rf /opt/vox.novo
  echo "== simulação ok: código novo instalou e passou no node --check; nada foi trocado"
  exit 0
fi
echo "== trocando e reiniciando"
sudo rm -rf /opt/vox.anterior
sudo mv /opt/vox /opt/vox.anterior
sudo mv /opt/vox.novo /opt/vox
sudo systemctl restart vox
for i in $(seq 1 30); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:3000/socket.io/?EIO=4&transport=polling')" = 200 ]; then
    echo "respondeu em ${i} s"; exit 0
  fi
  sleep 1
done
echo "!! não respondeu em 30 s: voltando para o anterior"
sudo journalctl -u vox -n 20 --no-pager
sudo rm -rf /opt/vox.falhou && sudo mv /opt/vox /opt/vox.falhou && sudo mv /opt/vox.anterior /opt/vox
sudo systemctl restart vox
exit 1
REMOTO

if [ "$SIMULAR" = 0 ]; then
  echo "== de fora"
  echo "site: $(curl -s -o /dev/null -w '%{http_code}' "$URL/")  socket.io: $(curl -s -o /dev/null -w '%{http_code}' "$URL/socket.io/?EIO=4&transport=polling")"
  echo "versão no ar: $(ssh -i "$KEY" -o BatchMode=yes "$HOST" "grep -m1 '\"version\"' /opt/vox/package.json | tr -d ' ,'; cat /opt/vox/COMMIT")"
fi
