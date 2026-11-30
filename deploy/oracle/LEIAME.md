# Vox na Oracle Cloud (Always Free)

Como o servidor do Vox foi posto no ar 24/7 numa máquina grátis da Oracle, sem depender do PC do host. Medido em 2026-11-30.

## Máquina

- Conta Free Tier, região **Brazil East (São Paulo)** (a região não muda depois).
- **VM.Standard.E2.1.Micro** (AMD, ~1 GB de RAM, Always Free), Ubuntu 24.04. A ARM **A1.Flex** (mais memória) respondeu "Out of capacity" em São Paulo; vale tentar de novo um dia.
- Rede nova com sub-rede pública; IP público **efêmero** ligado depois de criar (na VNIC: IP administration → Edit → Ephemeral public IP). O formulário de criação não deixa ligar com uma sub-rede que ainda vai ser criada.
- Security List da rede: entrada TCP 22 (já vem), **80 e 443** de `0.0.0.0/0`.
- A estimativa de custo mostra o disco (46,6 GB) como pago, mas ela ignora o Always Free (200 GB de disco no total).

## Dentro do Ubuntu

```bash
# 2 GB de swap (a Micro tem 1 GB de RAM)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab

# A imagem da Oracle rejeita tudo menos SSH no iptables: libera 80 e 443
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# Node 22 (NodeSource) e Caddy (repositório oficial)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
# Caddy: https://caddyserver.com/docs/install#debian-ubuntu-raspbian

# Código em /opt/vox, dados em /var/lib/vox (só o usuário vox lê)
sudo useradd --system --home /var/lib/vox --shell /usr/sbin/nologin vox
sudo mkdir -p /opt/vox /var/lib/vox && sudo chown vox:vox /var/lib/vox && sudo chmod 700 /var/lib/vox
# copie package.json, package-lock.json, src/ e assets/ para /opt/vox, depois:
cd /opt/vox && sudo npm ci --omit=dev

sudo cp vox.service /etc/systemd/system/ && sudo systemctl enable --now vox
sudo cp Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

- `vox.service`: o Vox só escuta em `127.0.0.1:3000`; quem fala com a internet é o Caddy. Retransmissão (TURN) opcional em `/etc/vox.env` (`VOX_CF_TURN_KEY_ID`, `VOX_CF_TURN_API_TOKEN`; ver `src/server/cli.js`).
- `Caddyfile`: HTTPS com certificado automático no nome `sslip.io` do IP (grátis, sem comprar domínio).

## Atualizar o servidor

Mande o código novo para `/opt/vox`, rode `sudo npm ci --omit=dev` e `sudo systemctl restart vox`. Não mexa em `/var/lib/vox` sem backup.

## Migrar os dados do PC

Copie de `%APPDATA%\Vox` só os dados do servidor: `users.json`, `messages.json`, `servers.json`, `friends.json`, `sessions.json` (mantém quem já estava logado), `music-history.json`, `soundboard.json` e as pastas `uploads/`, `avatars/`, `soundboard/`. Com o serviço parado, ponha em `/var/lib/vox`, `chown -R vox:vox` e suba de novo. `link-fixo.json`, `retransmissao.json` e `sessao.json` são do app do Windows e ficam no PC.

Para os amigos irem para a nuvem sem trocar nada: desligue no PC o link fixo (senão ele regrava o Gist com o túnel) e edite o Gist (`vox-endereco.json`) com o endereço da nuvem.

## Riscos

- A Oracle pode recuperar máquina Always Free ociosa (CPU no percentil 95 abaixo de 20% por 7 dias). O Vox usa pouquíssima CPU.
- Os dados ficam só no disco da máquina: faça backup de `/var/lib/vox`.
