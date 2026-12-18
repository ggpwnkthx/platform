ARG BUN_VERSION=1.4.4
ARG BUN_DIGEST=sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d
ARG BUN_DISTROLESS_DIGEST=sha256:153a951ae40106e125898103e6e990ee0f38e6aee7f561029e26cf9fbed23470

FROM docker.io/oven/bun:${BUN_VERSION}@${BUN_DIGEST} AS workspace
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY packages/auth/package.json packages/auth/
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
# The site bundles the issuer's client (`@platform/auth/client`, which the interface signs
# in with and the sign-in page asks its state of) and the relay's (`@platform/relay/client`)
# with its own code, so their sources are here to be bundled: without them the sign-in page
# fails to build, and the site's own bundle keeps an import the browser cannot load.
COPY packages/auth packages/auth/
COPY packages/core packages/core/
COPY packages/relay packages/relay/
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
COPY deploy/images/site/serve.ts ./serve.ts
USER 65532:65532
ENTRYPOINT ["bun", "serve.ts", ".dist", "8080"]

# An empty data folder the issuer's user owns: a named volume mounted there starts as this.
FROM docker.io/oven/bun:${BUN_VERSION}@${BUN_DIGEST} AS auth-data
RUN mkdir -p /data

# The issuer's own dependencies: the production ones of packages/auth (openid-client for the
# upstream sign-in, jose for the tokens it signs), installed from the workspace's lockfile.
FROM docker.io/oven/bun:${BUN_VERSION}@${BUN_DIGEST} AS auth-deps
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY packages/auth/package.json packages/auth/
RUN bun install --production --frozen-lockfile && rm -rf node_modules/@platform

# The issuer (packages/auth), whose source runs as it is, with the dependencies it needs; and
# its configuration (deploy/images/auth/config.ts), which reads the environment. The sign-in pages
# are the site's own (packages/ui), and the issuer sends the browser to them. `bun run dev`
# runs this image too, with the working tree's source over the image's.
FROM docker.io/oven/bun:${BUN_VERSION}-distroless@${BUN_DISTROLESS_DIGEST} AS auth
WORKDIR /app
COPY --from=auth-data --chown=65532:65532 /data /var/lib/auth
COPY --from=auth-deps /app/node_modules ./node_modules
COPY packages/auth/package.json ./
COPY packages/auth/src ./src
COPY deploy/images/auth/config.ts /etc/auth/config.ts
USER 65532:65532
EXPOSE 5556
ENTRYPOINT ["bun", "/app/src/main.ts"]
CMD ["serve", "/etc/auth/config.ts"]
