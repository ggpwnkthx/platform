#!/bin/sh
# Apply the Kubernetes deployment: `deploy/k8s/apply.sh [namespace]`.
#
# The manifests name their images, storage class and hosts with ${…}, which this fills in from
# `deploy/platform.env`; `deploy/k8s/render.ts` writes the ConfigMaps and Secrets the same file
# asks for. Nothing is applied until both have run, so a missing certificate stops the run
# before the cluster is touched.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
env_file=${PLATFORM_ENV:-$here/../platform.env}
namespace=${1:-platform}

[ -f "$env_file" ] || {
  echo "There is no $env_file: copy deploy/platform.env.example and fill it in." >&2
  exit 1
}
command -v envsubst >/dev/null || {
  echo "envsubst is needed to fill the manifests in (gettext)." >&2
  exit 1
}

bun "$here/render.ts" "$env_file"

# The same file is the containers' environment, so it is read here as a shell reads it.
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

kubectl create namespace "$namespace" --dry-run=client -o yaml | kubectl apply -f -
for manifest in "$here"/*.yaml; do
  envsubst < "$manifest" | kubectl apply -n "$namespace" -f -
done
kubectl apply -n "$namespace" -f "$here/generated"

echo
echo "Applied to namespace $namespace. The database's address is the LoadBalancer of"
echo "postgres-public; point db.\$PLATFORM_DOMAIN at it, and the gateway's address at"
echo "id.\$PLATFORM_DOMAIN, ui.\$PLATFORM_DOMAIN and rx.\$PLATFORM_DOMAIN."
