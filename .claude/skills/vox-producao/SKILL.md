---
name: vox-producao
description: Cuida do servidor do Vox na nuvem (Oracle, https://163-176-78-237.sslip.io) - ver a saúde (serviços, CPU, backups, erros), atualizar com o código da main (backup antes, volta sozinho se falhar), restaurar backup e ler logs. Use depois de cada merge que mexa em src/server, src/shared, src/renderer, assets ou package.json (a nuvem também entrega o site), e quando alguém disser que o Vox está fora do ar.
---

# Servidor do Vox na nuvem

Máquina Oracle Always Free (São Paulo), SSH `ubuntu@163.176.78.237` com a chave `~/.ssh/vox_oracle` (no Windows: `C:\Users\Usuario\.ssh\vox_oracle`). Código em `/opt/vox` (serviço `vox`, usuário `vox`, `127.0.0.1:3000` atrás do Caddy com https), dados em `/var/lib/vox`. Montagem e medições: `deploy/oracle/LEIAME.md`.

## Regras

- **Nunca** criar conta, mandar mensagem ou entrar em voz em produção para testar: são as pessoas de verdade. Teste em `vox-teste-local`.
- Produção só recebe código **já juntado na `main`** (o script recusa outra coisa). Avise o usuário antes de atualizar: quem estiver na voz cai por alguns segundos.
- Nunca mexer em `/var/lib/vox` sem backup (`sudo systemctl start vox-backup`). Nunca apagar `/var/backups/vox`.
- Atualizar o site e o servidor é a mesma coisa: a nuvem entrega a interface web (`src/renderer`) além do Socket.io.

## Saúde (só lê)

```bash
bash .claude/skills/vox-producao/scripts/saude.sh
```

Mostra: site, Socket.io, Gist e página fixa respondendo de fora; versão em `/opt/vox`; serviços (`vox`, `caddy`, `vox-ativo`, `vox-backup.timer`); CPU (o `ni` deve ficar ~25%: é a carga do `vox-ativo` contra a recuperação por ociosidade); memória, disco, tamanho dos dados; último e próximo backup; avisos do Vox nas últimas 24 h; e a cópia do backup no PC (`Documents\vox-backups\copiar-backup.log`).

Normal: o Ubuntu instala atualizações de segurança sozinho (`unattended-upgrades`, ~06:40 UTC) e às vezes reinicia o `vox` (todo mundo reconecta sozinho em segundos).

## Atualizar

Depois do merge, num worktree com a `main` atualizada (`git checkout --detach origin/main`):

```bash
bash .claude/skills/vox-producao/scripts/atualizar.sh --simular   # instala ao lado e confere, sem trocar
bash .claude/skills/vox-producao/scripts/atualizar.sh             # de verdade
```

O script: recusa se o HEAD não está na `origin/main` ou tem mudança não commitada (`--forcar` só se o usuário pedir); empacota com `git archive` só `package.json`, `package-lock.json`, `src/` e `assets/`; faz backup; monta `/opt/vox.novo` com `npm ci --omit=dev` e `node --check`; troca (`/opt/vox` → `/opt/vox.anterior`), reinicia e espera responder em até 30 s; se não responder, volta para o anterior e mostra o log. Grava o commit em `/opt/vox/COMMIT`. Leva ~15 s.

Depois: rode `saude.sh` e abra o site no navegador embutido para conferir a versão no canto (sem entrar em conta).

Voltar à versão anterior à mão: `sudo systemctl stop vox && sudo mv /opt/vox /opt/vox.ruim && sudo mv /opt/vox.anterior /opt/vox && sudo systemctl start vox`.

## Backup e restauração

- Automático: todo dia 07:00 UTC, 14 guardados em `/var/backups/vox` (`ultimo.tar.gz` = mais novo); cópia no PC do usuário pela tarefa agendada "Vox - copiar backup da nuvem" (30 guardados).
- Na hora: `sudo systemctl start vox-backup`.
- Restaurar (só com o usuário pedindo): passo a passo em `deploy/oracle/LEIAME.md` → Backup.

## Logs

```bash
ssh -i ~/.ssh/vox_oracle ubuntu@163.176.78.237 "sudo journalctl -u vox --since '-1h' --no-pager | tail -50"
```

O Vox loga conexões (`[SOCKET] Conectado/Desconectado`) e erros; não loga mensagens.

## Se estiver fora do ar

1. `saude.sh`: qual parte falha (site de fora, `vox`, `caddy`)?
2. `vox` parado: `sudo journalctl -u vox -n 50`; `sudo systemctl restart vox`.
3. Nada responde nem SSH: a máquina pode ter sido parada ou recuperada pela Oracle. Peça ao usuário para olhar o console da Oracle (Compute → Instances); não tente recriar sozinho.
4. O IP público é efêmero: se a máquina for recriada, o endereço muda. Atualize o Gist (`vox-endereco.json`) com o novo `https://<ip-com-hifens>.sslip.io` e todos acham sozinhos.
