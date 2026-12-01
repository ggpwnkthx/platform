#!/bin/sh
# Generate certificates for the loopback-only Compose stack.
set -eu

dir=${1:-deploy/compose/certs}
domain=${PLATFORM_DOMAIN:-localhost}
app=${PLATFORM_APP_HOST:-app}.$domain
api=${PLATFORM_API_HOST:-api}.$domain
idp=${PLATFORM_IDP_HOST:-idp}.$domain
mkdir -m 0755 "$dir"
umask 077

openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=Platform local CA' \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$dir/ca.key" -out "$dir/ca.crt"
openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$app" \
  -keyout "$dir/server.key" -out "$dir/server.csr"
printf 'subjectAltName=DNS:%s,DNS:%s,DNS:%s,DNS:postgres,DNS:relay,DNS:localhost\nextendedKeyUsage=serverAuth\n' \
  "$app" "$api" "$idp" > "$dir/server.ext"
openssl x509 -req -in "$dir/server.csr" -CA "$dir/ca.crt" -CAkey "$dir/ca.key" \
  -CAcreateserial -days 30 -extfile "$dir/server.ext" -out "$dir/server.crt"
# The unprivileged relay needs to read the disposable server key from its bind mount.
chmod 0644 "$dir/ca.crt" "$dir/server.crt" "$dir/server.key"
rm "$dir/ca.key" "$dir/ca.srl" "$dir/server.csr" "$dir/server.ext"
