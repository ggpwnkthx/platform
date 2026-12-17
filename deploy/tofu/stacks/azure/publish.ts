/**
 * Publish the site to the stack's static web app: `bun deploy/tofu/stacks/azure/publish.ts`.
 *
 * The repository's `Site` workflow builds the site from the settings the stack says it is
 * built with, and uploads it with the app's deployment token. This reads the settings and the
 * token from the stack, keeps the token in the repository's secrets, starts the workflow and
 * waits for it. It needs `tofu`, and `gh` signed in with rights to the repository's secrets
 * and workflows.
 */
import { join } from 'node:path'

const stack = import.meta.dir
const root = join(stack, '../../../..')
const workflow = 'site.yml'
const secret = 'AZURE_STATIC_WEB_APPS_API_TOKEN'

const tofu = Bun.spawnSync(['tofu', `-chdir=${stack}`, 'output', '-json'])
if (!tofu.success) {
  console.error(tofu.stderr.toString().trim() || 'tofu could not read the stack outputs')
  process.exit(1)
}
const outputs = JSON.parse(tofu.stdout.toString()) as {
  site_build?: { value: Record<string, string> }
  site_deployment_token?: { value: string }
}
const settings = outputs.site_build?.value
const token = outputs.site_deployment_token?.value
if (!settings || !token) {
  console.error('The stack does not say how the site is built, or has no site to publish to.')
  process.exit(1)
}

/** One `gh` command in the repository, with what it is given on its standard input. */
const gh = (args: string[], stdin?: string) =>
  Bun.spawnSync(['gh', ...args], {
    cwd: root,
    ...(stdin === undefined ? {} : { stdin: new Blob([stdin]) }),
  })
const said = (run: Bun.SyncSubprocess) => run.stdout?.toString().trim() ?? ''

const named = gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])
const repository = said(named)
if (!named.success || !repository) {
  console.error('gh could not say which repository this is. Sign in with `gh auth login`.')
  process.exit(1)
}

// The token is the app's alone, and the workflow takes it from the repository's secrets.
const kept = gh(['secret', 'set', secret, '--repo', repository], token)
if (!kept.success) {
  console.error(`gh could not keep the deployment token in ${repository}.`)
  process.exit(1)
}

const started = Date.now()
const launched = gh([
  'workflow',
  'run',
  workflow,
  '--repo',
  repository,
  '--ref',
  'main',
  '-f',
  `settings=${JSON.stringify(settings)}`,
])
if (!launched.success) {
  console.error(`gh could not start the ${workflow} workflow.`)
  process.exit(1)
}
console.log(
  `Started ${workflow} for ${repository}: publishing with ${Object.keys(settings).sort().join(', ')}`
)

// The run appears a moment after it is started; one started before this is not it.
let run: string | undefined
for (let at = 0; at < 30 && !run; at++) {
  await Bun.sleep(2000)
  const listed = gh([
    'run',
    'list',
    '--repo',
    repository,
    '--workflow',
    workflow,
    '--event',
    'workflow_dispatch',
    '--limit',
    '5',
    '--json',
    'databaseId,createdAt',
    '--jq',
    '.[] | select((.createdAt | fromdateiso8601) * 1000 > ' + (started - 10000) + ') | .databaseId',
  ])
  run = said(listed).split('\n')[0]
}
if (!run) {
  console.error(`The ${workflow} run was started but did not appear.`)
  process.exit(1)
}
const watched = Bun.spawnSync(['gh', 'run', 'watch', run, '--repo', repository, '--exit-status'], {
  cwd: root,
  stdout: 'inherit',
  stderr: 'inherit',
})
console.log(`https://github.com/${repository}/actions/runs/${run}`)
process.exit(watched.exitCode)
