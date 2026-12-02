# Campaigns authorization review

PostgreSQL 18.6 reproduced three disclosures and one missing-row defect on two independently initialized databases. The reviewed repository commit was `141fe7a62c056053f989adbb66ccafa3d87d16cb`. The regression tests and logs accompany the review as new files. The production SQL was tested as shipped.

| Finding | Observed result | Smallest correction |
|---|---|---|
| High · Contract access survives removal from the tenant | With zero tenant memberships, Alice still read the committed Northwind contract she had created. The creator exception has no expiry. | Limit the creator branch to a contract that has no tenant links anywhere. Check absence with owner visibility so hidden links count. Keep the deferred constraint requiring a link at commit. [Contract policy and constraint](../../sql/campaigns.sql#L200) |
| High · Matchback access survives removal from the tenant | The same next request returned Alice’s committed Northwind matchback after revocation. | Limit creator access to a matchback with no objective links anywhere, using an owner-visible existence check. Preserve creation and linking in a single transaction. [Matchback policy](../../sql/measurement.sql#L68), [deferred constraint](../../sql/measurement.sql#L63) |
| Medium · Exclusion link exposes a foreign matchback ID | Alice and Carol both read the exclusion between the West audience “Colorado clearance shoppers” and the Contoso matchback “Virginia Beach freight test”. Bob could read the matchback itself. Alice and Carol could each read its UUID from the link. Neither could read the matchback through its base table. | Require visibility of both the matchback and the audience in the link policy, for reads and writes. The seeded cross-tenant pair makes the distinction observable without modifying any links. [Policy](../../sql/measurement.sql#L77), [seed pair](../../sql/demo.sql#L287) |
| Functional · West disappears from Carol’s tenant paths | Carol saw the West tenant in the base table. Both the unfiltered view and the lookup of that same ID returned zero rows. | Start recursion at each visible tenant whose parent is absent from the caller’s visible tenants. This yields a path rooted at West for Carol without disclosing the parent title. [Recursive view](../../sql/views.sql#L31) |

The first two findings contradict the rule that a tenant holding a row is the only source of access. For the link test, the expected boundary is that reading a relationship reveals identifiers only for endpoints the reader can see. The measurement schema describes visibility through objectives and audiences, while the implemented exclusion policy consults only the audience. Other single-endpoint link policies merit the same design review. The current fixture establishes the disclosure specifically for omitted audiences. [Tenant rule](../../README.md#L84), [measurement model](../../sql/measurement.sql#L3), [objective–audience policy](../../sql/audiences.sql#L89), [blacklist policy](../../sql/measurement.sql#L80)

## Expected identities

| Database login | Row scope and operation | Basis |
|---|---|---|
| alice@example.com | Northwind planner, including West through the tenant tree | [Persona](../../README.md#L43), [planner and tenant grants](../../dev/people.sql#L21), [recursive helper](../../sql/campaigns.sql#L101), [West parent](../../sql/demo.sql#L17) |
| bob@example.com | Contoso planner | [Persona](../../README.md#L44), [planner grant](../../dev/people.sql#L21), [tenant grant](../../dev/people.sql#L24) |
| carol@example.com | West viewer. May read objective names. Budget and CPM are restricted. The overview has a separate whole-view restriction. | [Persona](../../README.md#L45), [viewer and tenant grants](../../dev/people.sql#L22), [column allowlist](../../sql/campaigns.sql#L364), [overview revocation](../../sql/views.sql#L60) |
| admin@example.com | Controls and administers the four schema owners, holds tenant and functional groups through the core owner, and can administer deployment roles | [Persona](../../README.md#L42), [owner and operator grants](../../sql/roles.sql#L43), [tenant and functional groups](../../sql/roles.sql#L59), [server bootstrap](../../../../deploy/sql/administrator.sql#L10) |

## How authorization reaches each object

The installer creates one NOLOGIN owner per schema. Each table is created as its schema owner with RLS enabled. The tenant helper runs with definer visibility and computes scope from the login’s `session_user`, membership edges and tenant descendants. The ordinary planner and viewer grants determine which operations may use that scope. All four application views run with invoker privileges and have explicit owners. [Roles](../../sql/roles.sql#L30), [table factory](../../../../migrations/0001_platform.sql#L228), [tenant traversal](../../sql/campaigns.sql#L101), [view ownership](../../sql/views.sql#L49)

| Schema | Expected row and field access |
|---|---|
| campaigns | Tenants and advertisers use tenant membership directly. Contract-tenancy links check the tenant and whether the contract can be claimed. Contracts follow links, contacts follow contracts, objectives follow contracts or explicit objective-tenancy links. Planners can write advertisers, contracts, contract-tenancy links, contacts and objectives. The objective-tenancy links and tenant definitions are admin-maintained. Viewers have column-level objective reads. [Tenants and advertisers](../../sql/campaigns.sql#L133), [contracts and links](../../sql/campaigns.sql#L168), [contacts](../../sql/campaigns.sql#L232), [objectives and links](../../sql/campaigns.sql#L266), [grants including cross-schema references](../../sql/campaigns.sql#L347) |
| campaigns_audiences | Tags, types and data sources are shared. Audiences follow advertisers, tag links follow audiences, objective–audience links follow objectives in the SQL. Planners can insert shared tags, write both link tables, and write audiences with restricted build-managed fields. Viewers read. [Shared catalogs](../../sql/audiences.sql#L19), [audience and tag policies](../../sql/audiences.sql#L61), [objective links](../../sql/audiences.sql#L94), [grants](../../sql/audiences.sql#L101) |
| campaigns_places | Geoframes are shared. Planners can report an issue on them. Markets follow advertisers, and owned/competitor links follow markets. Planners can write the three market tables. Viewers read. [Geoframes](../../sql/places.sql#L49), [market policies](../../sql/places.sql#L77), [grants](../../sql/places.sql#L101) |
| campaigns_measurement | Address lists follow tenants. Matchbacks follow linked objectives, with the creator exception above. Objective, exclusion and blacklist links respectively test objective, audience and address-list visibility. Planners can write matchbacks and links and edit list titles/addresses. Viewers read. [Lists](../../sql/measurement.sql#L26), [objective links](../../sql/measurement.sql#L45), [matchbacks and remaining links](../../sql/measurement.sql#L68), [grants](../../sql/measurement.sql#L92) |
| Views | Objective overview joins objectives, contracts and advertisers and counts audience links. Audience labels aggregate tags. Tenant paths traverse the visible tree. Tenant members combines visible tenants with the login’s direct memberships, or all memberships for the operator. [Overview](../../sql/views.sql#L13), [labels](../../sql/views.sql#L23), [paths](../../sql/views.sql#L31), [members](../../sql/views.sql#L42), [membership helper](../../../../migrations/0001_platform.sql#L291) |

## Reproduction and evidence

From the checkout, with Linux Bun, installed workspace dependencies and Podman, run

```sh
examples/campaigns/test/authorization/run.sh > campaigns-authorization.jsonl
```

The command creates a network-isolated disposable container from a pinned PostGIS image, creates a database from template0, rejects any server major other than 18, and installs the platform migration, manifest SQL and administrator bootstrap in server order. It explicitly provisions the browser people, then loads additional fixtures. The runtime uses real PostgreSQL logins and the UI’s own pool. A private WebSocket bridge and container-local trust authentication stand in for the production relay and Dex. OAuth token validation is outside this database test. The installer exits before runtime assertions begin. [Server install order](../../../../scripts/dev.ts#L238), [manifest](../../platform.json#L2), [people](../../dev/people.sql#L1), [additional fixtures](fixtures.sql), [runner](run.sh)

Each run checks the object inventory and records fixture IDs and tenant assignments from the admin login. Expected read sets derive from those fixture relationships. Both runs include whole-table queries, bound-ID controls in both tenant directions, cross-schema joins, shared catalogs, DML and privilege checks. The JSONL contains the statement, bound parameters, expected and observed results, and SQLSTATE for SQL errors. Exit status 1 is expected at the reviewed commit. [Run 1](evidence/run-1.jsonl), [run 2](evidence/run-2.jsonl)

**Column controls.** On the same West objective Alice could read both name and budget through the table and overview. Carol could read the name through the table. Her table budget query and both overview queries returned 42501. A successful table read of that ID distinguishes a field restriction from an invisible row. The overview’s whole-view denial is broader than a description of “commercial terms omitted” alone suggests. [Table grants](../../sql/campaigns.sql#L364), [view grants](../../sql/views.sql#L56)

**Writes and privilege boundaries.** The ordinary paired writes returned the expected row counts or 42501. Parent creation for contracts and matchbacks was tested with its required link. Authorized creation forced deferred checks before rollback. Update/delete controls measure statement effects inside rolled-back transactions. The admin compared every field of all tenant-owned rows before and after these probes. Planner and viewer sessions had active RLS, no protected schema CREATE, no ability to SET any owner role, no owner membership administration, no table ownership rights to change policies, and no table SELECT grant option. Admin could assume and administer all four owner roles, create in each schema, and inherited table ownership. No tested login had the superuser or BYPASSRLS flag. Admin’s RLS exemption on these tables came from ownership. [Schema responsibilities](../../README.md#L10), [owner grants](../../sql/roles.sql#L43)

**Concurrent requests.** Two pinned, distinct backends used READ COMMITTED. Alice wrote Northwind while her transaction remained open. Bob wrote Contoso, Bob committed first, then Alice committed. Admin independently read both committed values. For membership changes the admin committed revocation/reassignment between released requests while Alice’s physical login stayed open. The next request immediately reflected the new membership for advertisers. The final admin check found Alice restored to Northwind.

**Connection reuse.** The production client binds a PostgreSQL role at connection startup and constructs a separate pool per sign-in. Identical Alice/Bob backends through this path are unavailable. Both cross-login same-PID variants after both transaction endings are recorded as blocked. Actual Bob requests on his own pool saw exactly the Contoso advertiser IDs. A login with planner grants and no tenant saw zero advertisers. [Startup identity](../../../../packages/ui/src/session/connect.ts#L44), [pool checkout and cleanup](../../../../packages/ui/src/session/connect.ts#L80)

For the same-PID equivalent, Alice released the connection, the admin removed Northwind, and the next Alice checkout either had Contoso membership or had no tenant. The suite required PID equality with the prior Northwind checkout and sampled the identity, PID, isolation and tenant setting immediately before the first tenant query. After both COMMIT and ROLLBACK the Contoso variant returned exactly the Contoso advertisers. Both omitted-membership variants returned zero advertisers, then exposed the two creator-policy failures. The setting `app.tenant_id` was NULL throughout. Normal pool cleanup stayed enabled and the test issued no connection resets.

### Recorded reuse results

Both independent containers assigned PID 123 to Alice and PID 124 to Bob. PID values are local to each PostgreSQL server. The unassigned planner used PID 126. Both evidence runs had 772 passing and 10 failing assertions. Four failures concerned the exclusion link, four concerned post-revocation creator access, and two concerned the missing West path.

| Previous Northwind request | Second checkout on PID 123 | Tenant setting | First unfiltered advertiser query |
|---|---|---|---|
| COMMIT | Alice reassigned to Contoso | NULL | All four Contoso IDs, zero Northwind or West IDs |
| COMMIT | Alice with tenant membership omitted | NULL | Zero rows |
| ROLLBACK | Alice reassigned to Contoso | NULL | All four Contoso IDs, zero Northwind or West IDs |
| ROLLBACK | Alice with tenant membership omitted | NULL | Zero rows |

Each log includes the exact UUID lists. Bob on PID 124 also got the same four Contoso IDs after each transaction ending. The ordinary Alice/Bob cases exercised separate runtime logins. The same-PID cases exercised administrative tenant reassignment on one login.
