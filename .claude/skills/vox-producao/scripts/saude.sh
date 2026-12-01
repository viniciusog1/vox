#!/usr/bin/env bash
# Saúde do servidor do Vox na nuvem. Só lê: não muda nada, não cria conta.
# Uso: bash .claude/skills/vox-producao/scripts/saude.sh
set -u
KEY="${VOX_SSH_KEY:-$HOME/.ssh/vox_oracle}"
HOST="${VOX_HOST:-ubuntu@163.176.78.237}"
URL="${VOX_URL:-https://163-176-78-237.sslip.io}"
GIST_RAW="https://gist.githubusercontent.com/viniciusog1/e93e05ed683540098fb31ad6862aa632/raw/vox-endereco.json"

echo "== De fora (internet)"
echo "site:      $(curl -s -o /dev/null -w '%{http_code} em %{time_total}s' "$URL/")"
echo "socket.io: $(curl -s -o /dev/null -w '%{http_code} em %{time_total}s' "$URL/socket.io/?EIO=4&transport=polling")"
echo "gist:      $(curl -s "$GIST_RAW?t=$(date +%s)" | tr -d '\n' | head -c 160)"
echo "página fixa: $(curl -s -o /dev/null -w '%{http_code}' https://viniciusog1.github.io/vox/)"

echo
echo "== Dentro da máquina"
ssh -i "$KEY" -o ConnectTimeout=15 -o BatchMode=yes "$HOST" 'bash -s' <<'REMOTO'
echo "versão em /opt/vox: $(grep -m1 '"version"' /opt/vox/package.json | tr -d ' ,')"
for u in vox caddy vox-ativo vox-backup.timer; do printf '%-17s %s\n' "$u:" "$(systemctl is-active $u)"; done
echo "ligado desde: $(systemctl show vox -p ActiveEnterTimestamp --value)"
echo "CPU (5 s):  $(top -bn2 -d5 | grep '^%Cpu' | tail -1)"
echo "memória:    $(free -m | awk '/Mem:/ {print $3" de "$2" MB usados"}')  disco: $(df -h / | awk 'NR==2 {print $3" de "$2}')"
echo "dados:      $(sudo du -sh /var/lib/vox | cut -f1)"
echo "último backup: $(readlink /var/backups/vox/ultimo.tar.gz) ($(ls /var/backups/vox/vox-*.tar.gz 2>/dev/null | wc -l) guardados)"
echo "próximo backup: $(systemctl show vox-backup.timer -p NextElapseUSecRealtime --value)"
echo "erros do Vox (24 h):"
sudo journalctl -u vox --since '-24h' --no-pager -p warning | tail -n 10
echo "conexões nas últimas 24 h: $(sudo journalctl -u vox --since '-24h' --no-pager | grep -c 'Conectado:')"
REMOTO

echo
echo "== Cópia do backup no PC"
LOG="$HOME/Documents/vox-backups/copiar-backup.log"
if [ -f "$LOG" ]; then tail -n 3 "$LOG"; else echo "sem $LOG (a cópia só existe no PC Windows do usuário)"; fi
