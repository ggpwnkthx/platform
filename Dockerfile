ARG BUN_VERSION=1.4.4
ARG BUN_DIGEST=sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d
ARG BUN_DISTROLESS_DIGEST=sha256:153a951ae40106e125898103e6e990ee0f38e6aee7f561029e26cf9fbed23470

# The site of the local stack: a built folder, served as the files it is. A real deployment
# publishes the folder to a CDN.
FROM docker.io/oven/bun:${BUN_VERSION}-distroless@${BUN_DISTROLESS_DIGEST} AS site
WORKDIR /app
COPY --chown=65532:65532 packages/cli/src/serve.ts ./packages/cli/src/serve.ts
USER 65532:65532
ENTRYPOINT ["bun"]

# The relay's own dependencies, installed where a shell is to be had: the image it runs in
# holds no shell. The relay reads the token's expiry from the core, so the core goes with it.
# A workspace is a symlink, which does not survive the copy into the image: so the core is
# copied in as a directory of its own, and the relay reads it from there.
FROM docker.io/oven/bun:${BUN_VERSION}@${BUN_DIGEST} AS relay-deps
WORKDIR /app
COPY --chown=65532:65532 package.json bun.lock ./
COPY --chown=65532:65532 packages/core ./packages/core
COPY --chown=65532:65532 packages/relay ./packages/relay
RUN bun install --frozen-lockfile --production && \
    rm -rf node_modules/@platform/core && \
    mkdir -p node_modules/@platform && \
    cp -r packages/core node_modules/@platform/core

FROM docker.io/oven/bun:${BUN_VERSION}-distroless@${BUN_DISTROLESS_DIGEST} AS relay
WORKDIR /app
COPY --from=relay-deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --chown=65532:65532 packages/relay ./packages/relay
USER 65532:65532
ENTRYPOINT ["bun", "packages/relay/src/server.ts"]
