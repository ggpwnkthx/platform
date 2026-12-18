# Deploying Platform

A deployment is four containers and four names. The containers are the platform's own images;
the names are `id.` for the issuer, `rx.` for the relay, `ui.` for the site and `db.` for
PostgreSQL, under one domain. One file, `deploy/platform.env`, says what they are called and
how they are reached, and the two targets read it:

| Target           | What it is                      | Applied with                         |
| ---------------- | ------------------------------- | ------------------------------------ |
| Docker or Podman | The four containers on one host | `deploy/compose/compose.deploy.yaml` |
| Kubernetes       | The same four, as manifests     | `deploy/k8s/apply.sh`                |

Both run the same images with the same environment and the same certificate paths, so a
deployment differs from one target to the other in its edge, its storage, and where the
certificates and the install SQL come from. The local stack,
[`deploy/compose/compose.yaml`](compose/compose.yaml), runs the same images and is what
[`e2e/compose.ts`](../e2e/compose.ts) checks; a change that breaks a deployment breaks it there
first.

## What is here

| Path                   | What it holds                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform.env.example` | the contract both targets read                                                                                                                                                                                                                                |
| `images/`              | everything an image is built from: `Dockerfile` for the issuer, the relay and the site, `postgres/` for the database and the SQL its cluster is given, `auth/` for the issuer's configuration and its views, and `site/serve.ts` for the server the site runs |
| `compose/`             | one host: the local stack, `compose.deploy.yaml`, and the scripts each runs                                                                                                                                                                                   |
| `k8s/`                 | a cluster: the manifests, `apply.sh`, and `render.ts`, which writes what they mount                                                                                                                                                                           |
| `edge/`                | the edge's configuration: `local.yaml` for the local stack, `deploy.yaml` for a deployment                                                                                                                                                                    |

What a deployment is made of is here and nowhere else. Two things it refers to live outside
it: [static hosting](../docs/static-hosting.md), for a site served by a static host rather than
by the site image, and [OpenTofu](../tofu/README.md), which provisions the host or cluster.

## The three stages

1. **One host** — Docker or Podman, one PostgreSQL container on a named volume. It scales by
   giving the host more CPU, more memory and a larger disk.
2. **Kubernetes, a StatefulSet of one** — the same container on a PersistentVolume, with the
   other three as Deployments and a Gateway in front. It scales the same way: bigger pod, bigger
   volume.
3. **Kubernetes, a CloudNativePG cluster** — several PostgreSQL instances, failover, backups to
   object storage. This stage is not written here yet; what stage 2 leaves behind for it is in
   [Moving to the third stage](#moving-to-the-third-stage).

Each stage is a superset of the one before it in what it needs, and the data moves between them
the same way every time: a dump and a restore.

## The contract

Copy `deploy/platform.env.example` to `deploy/platform.env` and fill it in. It is both the
containers' environment and the input of the Kubernetes manifests. What it holds:

- **The names** — the domain and the four hosts. `AUTH_ISSUER`, `PLATFORM_PUBLIC_ORIGIN`,
  `RELAY_ORIGINS` and `PLATFORM_OIDC_ISSUER` are written out in full, because they are what the
  pages and the database are told, and an address that is derived at run time is an address
  that can be wrong.
- **The images** — one per container.
- **The certificates** — a directory, described below.
- **The administrator** — the role the issuer names (`PLATFORM_ADMIN`) and the addresses they
  log in from (`PLATFORM_ADMIN_FROM`). No login has a password: over the network a token from
  the issuer is the only way in.
- **PostgreSQL, the issuer and the relay** — their own settings, in the names they read.
- **The site**, as it is built: the issuer, the client, the claim, the scope and the relay's
  WebSocket address.

### Certificates

`PLATFORM_CERTIFICATES` names a directory holding:

| File                                         | For                                                  | Names it must be valid for   |
| -------------------------------------------- | ---------------------------------------------------- | ---------------------------- |
| `edge/tls.crt`, `edge/tls.key`               | the edge, which ends TLS for the issuer and the site | `id.<domain>`, `ui.<domain>` |
| `relay/tls.crt`, `relay/tls.key`             | the relay, which ends TLS for the browser            | `rx.<domain>`                |
| `postgres/ca.crt`                            | the authority the relay verifies the database by     | —                            |
| `postgres/server.crt`, `postgres/server.key` | the database                                         | `db.<domain>` and `postgres` |

The first two are what a browser trusts. The database's are its own, signed by an authority of
your own, because the relay reaches it by the name `postgres` inside the deployment and no
public authority will sign that. `deploy/compose/certs.sh` makes a set for a local stack; a
deployment's are made however you make certificates (an ACME client, or your own authority).

The database fetches the issuer's discovery document and its keys over TLS at
`PLATFORM_OIDC_ISSUER`, each time a token is presented, so that name has to reach the issuer
from inside the deployment. On one host it does: the edge answers `id.<domain>` on the
deployment's own network. On Kubernetes the name resolves from the cluster to the Gateway. Where
the edge's certificate is signed by an authority of your own rather than a public one,
`PLATFORM_OIDC_CA` names that authority's PEM file as the database container sees it — on
Kubernetes, where the database is given `postgres/` alone, `/etc/certs/postgres/ca.crt`.

### The edge

The edge is the only part of a deployment that differs between the two targets, and it does
three things:

- it **ends TLS** for `id.` and `ui.`;
- it **passes TLS through** for `rx.`, so the relay ends it and nothing between the browser and
  the relay sees a token or a statement, and no edge timeout can bound a session;
- it does **not** touch `db.`: PostgreSQL is published as it is and ends TLS itself.

What passing TLS through costs is the client's address: the relay counts sessions by the
address it sees, which is the edge's. `RELAY_PER_IP` and `RELAY_UPGRADES_PER_IP` are therefore
the limits of the whole relay, and the database's own limits are what bound a role. A
deployment that wants per-client limits instead has the edge end TLS for `rx.` and the relay run
with `RELAY_TLS=off` and `RELAY_PEER=forwarded`, as
[operations](../docs/operations.md#run-the-relay-behind-a-terminating-edge) describes; the edge
then sees the token, and its idle timeout bounds a session.

## The images

The database is [`deploy/images/postgres`](images/postgres/Dockerfile); the other three are
targets of [`deploy/images/Dockerfile`](images/Dockerfile). Both are built from the repository
root, which is the context they read the workspace from:

```bash
docker build -t "$PLATFORM_POSTGRES_IMAGE" deploy/images/postgres
docker build -f deploy/images/Dockerfile --target auth  -t "$PLATFORM_AUTH_IMAGE"  .
docker build -f deploy/images/Dockerfile --target relay -t "$PLATFORM_RELAY_IMAGE" .
docker build -f deploy/images/Dockerfile --target site  -t "$PLATFORM_SITE_IMAGE"  \
  --build-arg PLATFORM_ISSUER="$PLATFORM_ISSUER" \
  --build-arg PLATFORM_RELAY_URL="$PLATFORM_RELAY_URL" \
  --build-arg PLATFORM_DATABASE_NAME="$PLATFORM_DATABASE_NAME" .
```

The site is built for the deployment's addresses, so it is made once per deployment and not
once per commit. Its client, claim and scope default to `platform-console`, `email` and
`openid email`, which is what the issuer's configuration
([`deploy/images/auth/config.ts`](images/auth/config.ts)) defines.

## A first deployment on one host

1. Fill in `deploy/platform.env`, put the certificates where it says, and point `id.`, `ui.` and
   `rx.` at the host and `db.` at it as well.

2. Start it:

   ```bash
   docker compose --env-file deploy/platform.env -f deploy/compose/compose.deploy.yaml up -d
   ```

   The database makes its cluster on the empty volume and applies
   [`deploy/compose/install.sh`](compose/install.sh) once: the platform's installer, the
   scheduler, and — with `PLATFORM_HARDEN=1` — `harden.sql` and `guard.sql`.

   The edge answers on ports 80 and 443. A rootless Podman cannot publish those unless the host
   sets `net.ipv4.ip_unprivileged_port_start` to 80 or lower; Podman as root and Docker can.
   Inside its container the edge keeps `NET_BIND_SERVICE` and no other capability, which is
   what binding them takes.

3. Make a role for each person who signs in, named as the issuer names them, and give it the
   platform's groups:

   ```sql
   CREATE ROLE "alice@example.com" LOGIN;
   GRANT platform_users TO "alice@example.com";
   ```

   The administrator does not sign in at the site: the database refuses the administrator's
   token from the relay's network (`PLATFORM_TOKEN_ONLY_FROM`), which is where the site's
   sessions come from, so the site is for everyone else. An operator reaches the database with
   `psql` and a token from the issuer's device flow, from an address `PLATFORM_ADMIN_FROM`
   names — and not from the deployment's own host, whose connections to the published port the
   database sees as the relay's network. The container's own socket is the other way in:
   `docker compose -f deploy/compose/compose.deploy.yaml exec postgres psql -U postgres platform`.

   The issuer's configuration ([`deploy/images/auth/config.ts`](images/auth/config.ts)) names
   the upstream sign-in systems people use, and the one the image ships names none; its storage
   is SQLite, which no page manages. Until a connector is configured the only account is the
   administrator's, and nobody signs in at the site.

## A first deployment on Kubernetes

1. The same `deploy/platform.env`, and a cluster with Gateway API v1.5 or newer and a controller
   that passes TLS through for a `TLSRoute`; `PLATFORM_GATEWAY_CLASS` names its class. `db.` is
   a LoadBalancer Service, so the cluster needs a load balancer.

2. Apply it:

   ```bash
   deploy/k8s/apply.sh            # namespace `platform`, or name one
   ```

   It renders the ConfigMaps and Secrets from `deploy/platform.env`
   ([`deploy/k8s/render.ts`](k8s/render.ts)), fills the images, storage class and hostnames into the
   manifests, and applies both. Nothing is applied if a certificate is missing.

3. Point `id.`, `ui.` and `rx.` at the Gateway's address and `db.` at the LoadBalancer of
   `postgres-public`, then make a role for each person who signs in, as above.

The database's volume is a `volumeClaimTemplate` of the StatefulSet, so it is `data-postgres-0`;
the issuer's is the `auth` claim.

## Moving a deployment

The data moves the same way between every pair of stages: a dump from the running database, a
restore into the new one. Both are done over the container's own socket, as the cluster's
superuser, so no token is needed.

**From one host to Kubernetes.** Stop the site and the relay first, so nothing writes:

```bash
# on the host
docker compose -f deploy/compose/compose.deploy.yaml stop relay site
docker compose -f deploy/compose/compose.deploy.yaml exec -T postgres \
  pg_dump -U postgres -d platform -Fc > platform.dump
docker compose -f deploy/compose/compose.deploy.yaml cp auth:/var/lib/auth/auth.db .
```

Apply the Kubernetes deployment as above — it makes a new cluster and installs the platform into
it — then put the data in:

```bash
kubectl -n platform exec -i postgres-0 -- pg_restore -U postgres -d platform --clean --if-exists < platform.dump
kubectl -n platform cp auth.db auth-0:/var/lib/auth/auth.db
kubectl -n platform rollout restart deployment/auth
```

The issuer's SQLite file carries the accounts, the connectors and the keys it signs tokens
with; without it every session that was signed in is signed out, and the database's roles still
exist. The certificates are the same files, now in Secrets. Then point the names at the new
deployment and build the site again only if an address changed — with the same domain and the
same four names, it has not.

**Into a deployment that already exists** — a dump from anywhere, restored the same way. The
first-boot script does not run again on a volume that has a cluster, so a restored database is
left as it is.

**Moving to the third stage.** A CloudNativePG cluster needs its own image: the operator runs
its instance manager inside the container, and `deploy/images/postgres` has none, so a new image is
built on CloudNativePG's base with the same validator, scheduler and PostGIS. The data moves as
it does above, into a cluster that `bootstrap.initdb` made; the settings that the image's
entrypoint takes from the environment become the cluster's `postgresql` section; and the
service the relay reaches becomes the cluster's `-rw` endpoint, which is the one line that
changes in `PLATFORM_ENV`. The volume of stage 2 is not reused — a StatefulSet's
`volumeClaimTemplates` are not a cluster's volumes — so the dump is what carries the data
across.

## Checking a deployment

```bash
curl https://id.<domain>/.well-known/openid-configuration
curl https://rx.<domain>/ready        # the relay's own TLS; -k if its CA is private to you
curl https://ui.<domain>/config.json
```

`config.json` should name the issuer and `wss://rx.<domain>/pg`; the page's Content Security
Policy should name the relay's origin in `connect-src`. Then sign in as an ordinary account and
read a table, and run [`deploy/images/postgres/sql/doctor.sql`](sql/doctor.sql) as the administrator — it
reports what a server is missing, and a deployment with `PLATFORM_HARDEN=1` should report
neither the guard nor the role catalogs.
