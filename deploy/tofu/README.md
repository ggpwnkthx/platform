# OpenTofu stacks

A Platform deployment as OpenTofu. A stack is one vendor, under `stacks/`, and is made of the
same pieces whichever vendor it is: the site, the relay, the database and the issuer. Each piece
is a module under `modules/<vendor>/`, and every stack says the same things about itself in its
outputs.

The Azure stack has been applied, in a Development subscription in Central US, and signed in
to through the relay by the repository's own live test. What applying it found is under
[what the first apply found](#what-the-first-apply-found).

## The pieces

| Module     | What it makes                                                      | On Azure                                                             |
| ---------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `site`     | The built site on an HTTPS origin, with the headers it asks for    | An Azure Static Web App, on its Free plan                            |
| `relay`    | The relay, with the limits it keeps                                | A container app behind the environment's HTTP ingress                |
| `database` | PostgreSQL 18 or newer, with the parameters the platform needs     | A flexible server that takes Microsoft Entra tokens                  |
| `issuer`   | The OpenID Connect issuer the site signs in to                     | An Entra application, of the single-page kind                        |
| `network`  | What the relay's environment runs in, and the address it leaves by | A virtual network and a NAT gateway                                  |
| `registry` | Where the deployment's images are kept                             | A container registry, unless `relay_image` names the image elsewhere |

## What a stack says about itself

| Output       | What it is                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `platform`   | The site's origin, the relay's URL, the issuer's URL and client, the claim, the scope, and the database's host and name. |
| `site_build` | The same, as the environment `bun run build` reads. `bun deploy/tofu/build.ts <stack>` builds with it.                   |

The Azure stack also gives the token its static web app is published with, as
`site_deployment_token`.

The SQL is not in OpenTofu. The installer, the site's SQL, the scheduler and the administrator
bootstrap are run by the database's administrator as [operations](../../docs/operations.md)
describes; a stack makes the server and says where it is.

## What differs between vendors

The relay and the site are the same everywhere: a container behind an edge that ends TLS, and
static files with their headers. Two things are not.

- **Who signs a person in.** Where PostgreSQL runs the token validator — the image in
  `deploy/postgres`, on Kubernetes or a virtual machine — the issuer is `packages/auth`, or any
  OpenID Connect issuer the validator accepts. A managed server checks the token with its own
  identity service instead, so there the issuer is that service: Microsoft Entra ID on Azure,
  and Google on Cloud SQL. Amazon RDS takes a SigV4 token, which a browser cannot get from an
  issuer, so a managed RDS is not a database a browser can sign in to.
- **How the relay reaches the database.** A managed server takes the token as a password, so
  the relay runs with `RELAY_UPSTREAM_AUTH=password`, and the role is named by whatever claim
  the service names its principals by.

|          | Azure           | Google Cloud     | AWS                            | Any Kubernetes                       |
| -------- | --------------- | ---------------- | ------------------------------ | ------------------------------------ |
| Site     | Static Web Apps | Firebase Hosting | Amplify Hosting                | the `site` image, or any static host |
| Relay    | Container Apps  | Cloud Run        | ECS                            | `deploy/k8s`                         |
| Database | Flexible Server | Cloud SQL        | the image, on EKS or EC2       | the `deploy/postgres` image          |
| Issuer   | Entra ID        | Google           | `packages/auth`, on ECS or EKS | `packages/auth`                      |

The Cloud SQL column is from its documentation: IAM database authentication takes a Google
OAuth 2.0 access token as the password. Whether the interface's sign-in can be made to ask for
that token has not been tried here.

The relay runs behind an edge that ends TLS on every managed container platform, which is why
it has `RELAY_TLS=off`; on Kubernetes it keeps TLS of its own. What running it behind an edge
asks of a deployment is in
[operations](../../docs/operations.md#run-the-relay-behind-a-terminating-edge).

## The Azure stack

### Before

- OpenTofu 1.10 or newer, and the Azure CLI signed in to the subscription the deployment goes
  in. `az account set --subscription <name>` chooses it; the stack takes the subscription from
  there unless `subscription_id` says otherwise.
- Rights to create resources in that subscription, and to register an application in the
  tenant.
- `gh`, signed in with rights to the repository's secrets and workflows, to publish the site.
- `cp terraform.tfvars.example terraform.tfvars` in `stacks/azure`, and the two values in it:
  the Entra user who administers the database, and the addresses the database is installed
  from (`curl -4 https://ifconfig.me` says yours). A dynamic address has to be put in again
  when it changes, and the stack applied.

### The relay's image

The relay runs from an image, and the stack takes it from wherever it is. With `relay_image` set
in `terraform.tfvars` the stack makes no registry of its own:

```hcl
relay_image = "ghcr.io/ggpwnkthx/platform/relay:<commit>"
```

The `Images` workflow in this repository builds that image on every push to `main` that touches
the relay, and pushes it to GitHub Container Registry as `ghcr.io/<owner>/<repository>/relay`,
named by its commit and as `latest`. The package has to be public: the environment pulls it
without credentials, and a private package would need a token that the stack does not hold.

With `relay_image` unset the stack makes a registry of its own in the resource group, and the
image is built and pushed to it. That is a registry more to run and pay for, and an image that
only this stack can use.

### Apply

1. `tofu init`, then `tofu apply`. It makes everything except the site's files. With
   `relay_image` unset, make the registry and push the image first — an app whose image is not
   there fails its first revision. The registry builds the image, so no container engine is
   needed locally:

   ```bash
   tofu apply -target=azurerm_resource_group.this -target=module.registry.azurerm_container_registry.this
   registry=$(tofu output -raw registry_login_server)
   az acr build --registry "${registry%%.*}" --image platform-relay:dev --target relay ../../../..
   tofu apply
   ```

2. Publish the site, from the repository root:

   ```bash
   bun deploy/tofu/stacks/azure/publish.ts
   ```

   It reads the settings the site is built with, and the app's deployment token, from the
   stack; keeps the token in the repository's `AZURE_STATIC_WEB_APPS_API_TOKEN` secret; starts
   the `Site` workflow and waits for it. The workflow builds the site with those settings,
   writes `staticwebapp.config.json` from the build's `_headers`, and uploads the files. The
   token is made again whenever the static web app is, and the next publish keeps the secret
   in step. `bun deploy/tofu/build.ts stacks/azure` builds the same site on this machine
   without publishing it.

3. Install the database, as the administrator the stack named. The server takes an Entra token
   as the password, and the role is the administrator's principal name exactly as Entra spells
   it.

   ```bash
   cd deploy/tofu/stacks/azure
   host=$(tofu output -json platform | jq -r .database_host)
   admin='you@example.com'
   export PGPASSWORD=$(az account get-access-token \
     --resource https://ossrdbms-aad.database.windows.net --query accessToken -o tsv)
   psql "host=$host dbname=postgres user=$admin sslmode=require" -c 'CREATE DATABASE platform'
   psql "host=$host dbname=platform user=$admin sslmode=require" -1 -v ON_ERROR_STOP=1 \
     -f ../../../../packages/core/install/platform.sql
   psql "host=$host dbname=platform user=$admin sslmode=require" -1 -v ON_ERROR_STOP=1 \
     -f ../../../../deploy/sql/pg_cron.sql
   PGOPTIONS="-c deployment.admin=$admin" \
     psql "host=$host dbname=platform user=$admin sslmode=require" -1 -v ON_ERROR_STOP=1 \
     -f ../../../../deploy/sql/administrator.sql
   ```

   Then make a role for each person who signs in, named exactly as Entra names them, and give
   it the platform's groups:

   ```sql
   CREATE ROLE "alice@contoso.com" LOGIN;
   GRANT platform_users TO "alice@contoso.com";
   ```

4. Open the site's origin — `tofu output -json platform | jq -r .site_origin` — and sign in.
   The first sign-in asks for consent to the database's API, where the tenant lets a person
   grant it; an administrator grants it for the tenant with
   `az ad app permission admin-consent --id "$(tofu output -raw entra_application_object_id)"`.

### What the first apply found

**The relay behind Container Apps.**

- The ingress closes a connection it has not heard on for four minutes: a session left idle
  was cut at 241 seconds, and one with a query every twenty seconds ran past five minutes. The
  idle timeout is four minutes to thirty in premium ingress, which needs a workload profile of
  its own. So `relay_session_seconds` is 200 by default: the relay ends a session itself, and
  the browser is told why.
- An HTTP scale rule does not count a session: three open sessions did not add a replica at a
  threshold of two. A TCP scale rule counts the connections, and added one within a minute.
- The relay counts the client's own address, which it takes from the `X-Forwarded-For` the
  ingress writes.
- An identity made with the app is given the registry's pull role only after the app exists,
  and a revision that cannot pull its image fails, so the app is given an identity that is made
  and given the role first.
- The environment is made with a workload profile named `Consumption`; stating it keeps every
  plan from proposing to take it away.

**The database.**

- A server delegated into a subnet cannot also answer on its public endpoint, and nothing here
  reaches a private one from inside the network. The server is on its public endpoint, and the
  firewall allows the address the relay leaves by and the operators' addresses.
- The server's name is its host, which is unique across Azure like a storage account's, so it
  carries the same suffix.
- Password authentication is off, as asked: `passwordAuth` is `Disabled`. The Entra
  administrator is not a superuser, and holds `CREATEROLE` and `CREATEDB`.
- The scheduler runs with the service's own settings, which leave `cron.use_background_workers`
  off; a job scheduled every ten seconds ran. The [doctor script](../sql/doctor.sql) reports
  what a managed server cannot have — the validator, the authentication rules, the guard — and
  that the scheduler's tables are readable, because the script does not own them.
- The [administrator bootstrap](../sql/administrator.sql) leaves what it finds: run by the role
  it names, as it must be on a managed server, it could not alter that role or grant it again
  what the installer had already granted.

**The site.**

- Azure Static Web Apps serves the files over HTTPS with a managed certificate, and applies
  the headers the build asks for from `staticwebapp.config.json`, on the Free plan. The content
  types are right for the fonts, styles, scripts and images.
- The files under `assets/` are named by their content, and the configuration tells the
  browser to keep them for a year. Everything else is revalidated, as the host has it.
- The Static Web Apps CLI uploads through a program of its own that needs OpenSSL 3, and did
  not run on a machine that has only OpenSSL 4. The site is published by the `Site` workflow
  with Microsoft's deployment action instead.

### What it costs

About 97 US dollars a month, at the defaults: the NAT gateway and its address about 36, the
load balancer and address the environment is given for its network about 22, one relay replica
about 19, the smallest flexible server and its storage about 19, and nothing for the static web
app on its Free plan. Two variables cut most of it for a development stack: `network_enabled =
false` (no network, no gateway — the database is then open to Azure as a whole) and
`relay_min_replicas = 0` (the relay stops when nobody is signed in). Neither has been applied.

### State

A stack keeps its state in `terraform.tfstate` beside its configuration, which Git ignores. A
deployment that is shared or run from more than one machine wants a remote backend; add the
`backend` block to the stack's `versions.tf` and run `tofu init` again.

## Adding a stack for another vendor

Make `modules/<vendor>/` with a module for each piece, taking the same inputs and giving the
same outputs as the Azure ones where the vendor's services allow it, and a `stacks/<vendor>/`
that composes them and has the two outputs above. A piece that a vendor's managed services
cannot provide — a database a browser can sign in to, on AWS — is made the portable way
instead: the `deploy/postgres` image, and `packages/auth` as the issuer. A site is a static
host that takes its headers as configuration and has an upload of its own, as the Azure one
is.
