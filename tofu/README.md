# OpenTofu

OpenTofu provisions what a deployment runs on: the host a Compose stack runs on, or the
Kubernetes cluster the manifests are applied to, with the storage and the addresses each needs.
It makes the ground; it does not deploy the platform.

The platform itself is deployed in one of two ways, whichever the ground is:

| Target           | What it is                                   | Where it is described                              |
| ---------------- | -------------------------------------------- | -------------------------------------------------- |
| Docker or Podman | The Compose stack on one host                | [`deploy/compose`](../deploy/compose/compose.yaml) |
| Kubernetes       | The same services as manifests, on a cluster | [`deploy/k8s`](../deploy/k8s)                      |

Both run the same images — `deploy/images/postgres`, and the `auth`, `relay` and `site` targets of
[deploy/images/Dockerfile](../deploy/images/Dockerfile) — with the same environment and the same certificate paths,
so a deployment differs from one target to the other in its edge, its storage and nothing else.
The [operations guide](../docs/operations.md) is the contract both follow.

## What a stack makes

A stack is one platform, under `stacks/`, and makes what the target needs to exist:

- the host or the cluster, sized as the deployment asks;
- the storage the database and the issuer keep their data on;
- the addresses the deployment is reached at: `id.` for the issuer, `rx.` for the relay — where
  the browser opens its sessions — `ui.` for the site, and `db.` for PostgreSQL, under the
  deployment's domain.

Nothing in a stack knows what the platform is: no database schema, no sign-in registration, no
site files. Those are the deployment's own, made by the Compose stack or by the manifests.

## State

A stack keeps its state in `terraform.tfstate` beside its configuration, which Git ignores. A
deployment that is shared or run from more than one machine wants a remote backend; add the
`backend` block to the stack's `versions.tf` and run `tofu init` again.
