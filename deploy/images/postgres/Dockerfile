# PostgreSQL 18 with the OAuth token validator that Platform's logins depend on.
# PostgreSQL ships the oauth authentication method but no validator; this adds
# https://github.com/percona/pg_oidc_validator, built from a pinned, checksummed release.
# The base image is named by digest as well as by tag: the tag follows every minor release,
# the digest is one build of it. A newer PostgreSQL 18 is a new digest here.
ARG POSTGRES_VERSION=18
ARG POSTGRES_DIGEST=sha256:eb63372c1e05c755f55fa30cbd07aecc443676fc6c0fa90b9002d01537841e1a
FROM docker.io/library/postgres:${POSTGRES_VERSION}@${POSTGRES_DIGEST} AS validator
ARG VALIDATOR_VERSION=1.1.0
ARG VALIDATOR_SHA256=6e2fc7f6b15dae6a006a32665426bb9f5ccce22890c684ccb078c35b0fc9d578
# APT::Sandbox::User=root: apt's unprivileged download user does not exist in a rootless build
# that maps a single UID.
RUN apt-get -o APT::Sandbox::User=root update \
 && apt-get -o APT::Sandbox::User=root install -y --no-install-recommends ca-certificates curl g++ make \
      libcurl4-openssl-dev libssl-dev "postgresql-server-dev-${PG_MAJOR}" \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSL -o validator.tar.gz \
      "https://github.com/percona/pg_oidc_validator/archive/refs/tags/${VALIDATOR_VERSION}.tar.gz" \
 && echo "${VALIDATOR_SHA256}  validator.tar.gz" | sha256sum -c - \
 && tar xzf validator.tar.gz --strip-components=1 \
 && make USE_PGXS=1 with_llvm=no -j"$(nproc)" \
 && make USE_PGXS=1 with_llvm=no install DESTDIR=/out

# pg_cron, built the same way as the validator: from a pinned, checksummed release. PostgreSQL 18
# support is pg_cron 1.6.6 and later. The library is in the image for every deployment, and the
# entrypoint preloads it unless PLATFORM_PG_CRON is 0; deploy/images/postgres/sql/pg_cron.sql creates the
# extension. See docs/operations.md.
FROM docker.io/library/postgres:${POSTGRES_VERSION}@${POSTGRES_DIGEST} AS cron
ARG PGCRON_VERSION=v1.6.8
ARG PGCRON_SHA256=c19ab9bb35406c60fb51ecda993737c083850abe424acb6c1030439d00a1f8e4
RUN apt-get -o APT::Sandbox::User=root update \
 && apt-get -o APT::Sandbox::User=root install -y --no-install-recommends ca-certificates curl g++ make \
      "postgresql-server-dev-${PG_MAJOR}" \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSL -o pg_cron.tar.gz \
      "https://github.com/citusdata/pg_cron/archive/refs/tags/${PGCRON_VERSION}.tar.gz" \
 && echo "${PGCRON_SHA256}  pg_cron.tar.gz" | sha256sum -c - \
 && tar xzf pg_cron.tar.gz --strip-components=1 \
 && make USE_PGXS=1 with_llvm=no -j"$(nproc)" \
 && make USE_PGXS=1 with_llvm=no install DESTDIR=/out

FROM docker.io/library/postgres:${POSTGRES_VERSION}@${POSTGRES_DIGEST}
# PostGIS, from the PostgreSQL project's own packages the image is built on: a site's SQL may
# CREATE EXTENSION postgis, as the campaigns example does. Nothing installs it by itself.
RUN apt-get -o APT::Sandbox::User=root update \
 && apt-get -o APT::Sandbox::User=root install -y --no-install-recommends ca-certificates libcurl4t64 \
      "postgresql-${PG_MAJOR}-postgis-3" \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -o postgres -g postgres -m 0700 /etc/platform
COPY --from=validator /out/usr/lib/postgresql/ /usr/lib/postgresql/
# pg_cron's library, and the extension's own files: its control file and SQL are in the share
# directory, beside the ones PostgreSQL ships, and the library alone would not install.
COPY --from=cron /out/usr/lib/postgresql/ /usr/lib/postgresql/
COPY --from=cron /out/usr/share/postgresql/ /usr/share/postgresql/
COPY --chmod=0755 entrypoint.sh /usr/local/bin/platform-postgres
# Not executable, so the image's entrypoint reads it into its own shell when it makes a cluster.
COPY --chmod=0644 init.sh /docker-entrypoint-initdb.d/00-platform.sh
ENTRYPOINT ["platform-postgres"]
CMD ["postgres"]
