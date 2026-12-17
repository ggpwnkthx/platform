/**
 * Build the site from a stack's outputs: `bun deploy/tofu/build.ts stacks/azure`.
 *
 * Every stack says the same thing about itself, whatever vendor it is made of: the `site_build`
 * output is the environment the site is built with. This reads it and runs the build with it,
 * so that the issuer, the relay and the database the site is built against are the ones the
 * stack made. A stack's directory is named from this one, `deploy/tofu`; a command may follow
 * it, and without one `bun run build` runs.
 */
import { join } from 'node:path'

const root = join(import.meta.dir, '../..')
const [stack, ...command] = process.argv.slice(2)
if (!stack) {
  console.error('usage: bun deploy/tofu/build.ts <stack directory> [command…]')
  console.error('       bun deploy/tofu/build.ts stacks/azure')
  console.error('The stack directory is named from deploy/tofu.')
  process.exit(1)
}

// A named output is its value: the environment itself, every value a string.
let environment: Record<string, string>
try {
  const read = Bun.spawnSync([
    'tofu',
    `-chdir=${join(import.meta.dir, stack)}`,
    'output',
    '-json',
    'site_build',
  ])
  if (!read.success) {
    console.error(read.stderr.toString().trim() || `tofu could not read site_build from ${stack}`)
    process.exit(1)
  }
  const parsed: unknown = JSON.parse(read.stdout.toString())
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Object.values(parsed).some((value) => typeof value !== 'string')
  ) {
    console.error(`site_build of ${stack} is not an environment of strings`)
    process.exit(1)
  }
  environment = parsed as Record<string, string>
} catch (error) {
  console.error(`tofu could not be run: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}

console.log(`Building with ${Object.keys(environment).sort().join(', ')}`)
const build = Bun.spawnSync(command.length ? command : ['bun', 'run', 'build'], {
  cwd: root,
  env: { ...process.env, ...environment },
  stdout: 'inherit',
  stderr: 'inherit',
})
process.exit(build.exitCode)
