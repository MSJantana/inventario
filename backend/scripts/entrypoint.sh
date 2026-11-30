#!/bin/bash
#
# Entrypoint do container de backup
# Inicializa o cron e mantém o container rodando
#

set -e

# Carregar variáveis de ambiente do .env se existir
if [ -f /app/.env.backup ]; then
    set -a
    . /app/.env.backup
    set +a
fi

# Criar diretórios necessários
mkdir -p /backup/inventario /var/log/backup

# Use the authenticated account as sender when SMTP_FROM is omitted.
SMTP_FROM="${SMTP_FROM:-${SMTP_USER:-}}"

# Configurar msmtp para envio de email via SMTP
if [ -n "${SMTP_HOST}" ] && [ -n "${SMTP_PORT}" ] && [ -n "${SMTP_USER}" ] && [ -n "${SMTP_PASSWORD}" ] && [ -n "${SMTP_FROM}" ]; then
    # Definir TLS baseado na variável de ambiente (padrão: true)
    SMTP_TLS_VALUE="${SMTP_TLS:-true}"
    
    cat > /etc/msmtprc << EOF
# Configuração do msmtp para envio de email via SMTP
defaults
auth           on
tls            ${SMTP_TLS_VALUE}
tls_trust_file /etc/ssl/certs/ca-certificates.crt
logfile        /var/log/msmtp.log

account        default
host           ${SMTP_HOST}
port           ${SMTP_PORT}
from           ${SMTP_FROM}
user           ${SMTP_USER}
password       ${SMTP_PASSWORD}

# Configuração de entrega
timeout        30
EOF
    chmod 600 /etc/msmtprc
    echo "Configuração do msmtp criada com sucesso."
else
    echo "AVISO: Variáveis SMTP não configuradas completamente. Email não será enviado."
fi

# Criar arquivo de log do msmtp
touch /var/log/msmtp.log
chmod 644 /var/log/msmtp.log

# Escrever o arquivo crontab
cat > /etc/cron.d/backup-cron << EOF
0 2 * * * root /app/backup.sh >> /var/log/backup/cron.log 2>&1
EOF

chmod 0644 /etc/cron.d/backup-cron
crontab /etc/cron.d/backup-cron

# Inicializar o cron
service cron start

# Manter o container rodando
echo "Container de backup iniciado. Cron agendado para executar diariamente às 02:00."
tail -f /var/log/backup/cron.log 2>/dev/null || tail -f /dev/null
