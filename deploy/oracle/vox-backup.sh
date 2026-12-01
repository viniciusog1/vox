#!/bin/sh
# Backup diário de /var/lib/vox: um .tar.gz por dia em /var/backups/vox, guarda 14.
set -eu
DEST=/var/backups/vox
KEEP=14
mkdir -p "$DEST"
chown root:ubuntu "$DEST"
chmod 750 "$DEST"
NAME="vox-$(date -u +%Y%m%d-%H%M).tar.gz"
tar -czf "$DEST/$NAME.tmp" -C /var/lib vox
mv "$DEST/$NAME.tmp" "$DEST/$NAME"
chown root:ubuntu "$DEST/$NAME"
chmod 640 "$DEST/$NAME"
ln -sf "$NAME" "$DEST/ultimo.tar.gz"
ls -1t "$DEST"/vox-*.tar.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "backup: $DEST/$NAME ($(du -h "$DEST/$NAME" | cut -f1))"
