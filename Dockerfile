ARG BUN_VERSION=1.4.4
ARG BUN_DIGEST=sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d
ARG BUN_DISTROLESS_DIGEST=sha256:153a951ae40106e125898103e6e990ee0f38e6aee7f561029e26cf9fbed23470
# Dex, by digest: deploy/compose/compose.yaml names it, and scripts/dev.ts runs the same one.
ARG DEX_IMAGE

FROM docker.io/oven/bun:${BUN_VERSION}@${BUN_DIGEST} AS workspace
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY packages/core/package.json packages/core/
COPY packages/relay/package.json packages/relay/
COPY packages/ui/package.json packages/ui/
COPY examples/campaigns/package.json examples/campaigns/
RUN bun install --frozen-lockfile

FROM workspace AS relay-build
COPY packages/core packages/core/
COPY packages/relay packages/relay/
RUN bun build packages/relay/src/server.ts --target=bun --outfile=/out/relay.js

FROM workspace AS site-build
COPY migrations migrations/
COPY packages/core packages/core/
COPY packages/ui packages/ui/
COPY examples/campaigns examples/campaigns/
ARG PLATFORM_ISSUER
ARG PLATFORM_RELAY_URL
ARG PLATFORM_DATABASE_NAME=platform
RUN bun run build

FROM docker.io/oven/bun:${BUN_VERSION}-distroless@${BUN_DISTROLESS_DIGEST} AS relay
WORKDIR /app
COPY --from=relay-build /out/relay.js ./
USER 65532:65532
ENTRYPOINT ["bun", "relay.js"]

FROM docker.io/oven/bun:${BUN_VERSION}-distroless@${BUN_DISTROLESS_DIGEST} AS site
WORKDIR /app
COPY --from=site-build /app/examples/campaigns/.dist ./.dist
COPY deploy/cdn/serve.ts ./serve.ts
USER 65532:65532
ENTRYPOINT ["bun", "serve.ts", ".dist", "8080"]

# Dex with the site's pages: the platform's password form, then the site's web folder over
# Dex's own (platform.json's `dex.web`), and the site's platform.json, from which
# deploy/dex/config.yaml.tmpl takes the pages' name, theme, logo and values.
FROM ${DEX_IMAGE} AS dex
COPY deploy/dex/password.html.tmpl /srv/dex/web/templates/password.html
COPY examples/campaigns/dex/ /srv/dex/web/
COPY examples/campaigns/platform.json /etc/dex/platform.json
