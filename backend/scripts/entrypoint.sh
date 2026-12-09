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

# Extrair apenas o endereço de e-mail do from (suporte a "Nome <endereço>")
SMTP_FROM_ADDR="${SMTP_FROM}"
case "${SMTP_FROM}" in
    *'<'*'>'*)
        SMTP_FROM_ADDR="$(echo "${SMTP_FROM}" | sed -n 's/.*<\([^>]*\)>.*/\1/p')"
        [ -z "${SMTP_FROM_ADDR}" ] && SMTP_FROM_ADDR="${SMTP_FROM}"
        ;;
esac
SMTP_FROM_ADDR="$(echo "${SMTP_FROM_ADDR}" | tr -d ' ')"

# Configurar msmtp para envio de email via SMTP
if [ -n "${SMTP_HOST}" ] && [ -n "${SMTP_PORT}" ] && [ -n "${SMTP_USER}" ] && [ -n "${SMTP_PASSWORD}" ] && [ -n "${SMTP_FROM_ADDR}" ]; then
    # Definir TLS baseado na variável de ambiente (padrão: true)
    # Nota: no msmtp o comando "tls" aceita apenas "on" ou "off" (não existe "force").
    # Com "tls on" o msmtp aborta se o servidor não suportar TLS.
    SMTP_TLS_VALUE="${SMTP_TLS:-true}"
    case "$(echo "${SMTP_TLS_VALUE}" | tr '[:upper:]' '[:lower:]')" in
        false|off|0|no|nao)
            TLS_CONFIG="off"
            TLS_STARTTLS="on"
            TLS_CERTCHECK="off"
            ;;
        true|on|1|yes|sim)
            TLS_CONFIG="on"
            TLS_STARTTLS="on"
            TLS_CERTCHECK="on"
            ;;
        *)
            echo "AVISO: SMTP_TLS inválido ('${SMTP_TLS_VALUE}'). Usando TLS obrigatório."
            TLS_CONFIG="on"
            TLS_STARTTLS="on"
            TLS_CERTCHECK="on"
            ;;
    esac

    cat > /etc/msmtprc << EOF
# Configuração do msmtp para envio de email via SMTP
# Gerado automaticamente pelo entrypoint.sh - não editar manualmente
# Nota: o msmtp NÃO possui comando "debug" no arquivo de configuração.
# Os únicos comandos de log aceitos são: logfile, logfile_time_format e syslog.
# O modo verboso existe apenas na linha de comando (-d/--debug) e NÃO deve ser
# usado, pois imprime a senha do SMTP em texto legível nos logs.
defaults
auth           on
tls            ${TLS_CONFIG}
tls_starttls   ${TLS_STARTTLS}
tls_certcheck  ${TLS_CERTCHECK}
tls_trust_file /etc/ssl/certs/ca-certificates.crt
logfile        /var/log/backup/msmtp.log

account        default
host           "${SMTP_HOST}"
port           ${SMTP_PORT}
from           "${SMTP_FROM_ADDR}"
user           "${SMTP_USER}"
password       "${SMTP_PASSWORD}"

# Configuração de entrega
timeout        30
EOF
    chmod 600 /etc/msmtprc

    # Criar arquivo de log do msmtp dentro do volume persistente
    touch /var/log/backup/msmtp.log
    chmod 644 /var/log/backup/msmtp.log

    echo "Configuração do msmtp criada com sucesso."
    echo "MSMTP_HOST=${SMTP_HOST} MSMTP_PORT=${SMTP_PORT} MSMTP_USER=${SMTP_USER} MSMTP_FROM=${SMTP_FROM_ADDR} MSMTP_TLS=${TLS_CONFIG}"

    # Validar a configuração do msmtp (parse + conectividade) sem interromper o container
    if msmtp --serverinfo --timeout=10 > /tmp/msmtp-serverinfo.log 2>&1; then
        echo "Validação SMTP: conexão com ${SMTP_HOST}:${SMTP_PORT} OK."
    else
        echo "AVISO: validação SMTP falhou (o container continua rodando):"
        cat /tmp/msmtp-serverinfo.log
    fi
    rm -f /tmp/msmtp-serverinfo.log
else
    echo "AVISO: Variáveis SMTP não configuradas completamente. Email não será enviado."
fi

# Salvar variáveis de ambiente para o cron (que não herda o ambiente do container)
# Filtrar apenas as variáveis relevantes do backup (incluindo fuso horário)
# Usar export com aspas para preservar valores que contêm espaços (ex: SMTP_PASSWORD, SMTP_FROM)
env | grep -E '^(MYSQL_|BACKUP_|SMTP_|TZ_)' | while IFS='=' read -r key value; do
    echo "export ${key}='${value}'"
done > /etc/environment

# Escrever o arquivo crontab (system crontab com campo user)
# O cron deve fazer source de /etc/environment para ter acesso às variáveis
cat > /etc/cron.d/backup-cron << EOF
0 2 * * 0 root . /etc/environment && /app/backup.sh >> /var/log/backup/cron.log 2>&1
EOF

chmod 0644 /etc/cron.d/backup-cron

# Inicializar o cron em foreground (mantém o container vivo)
echo "Container de backup iniciado. Cron agendado para executar semanalmente (domingo) às 02:00."
exec cron -f
