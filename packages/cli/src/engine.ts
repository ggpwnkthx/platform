import { sh } from './settings.ts'

/**
 * The Compose command that runs the stack. Docker Compose and Podman Compose are both
 * Compose, and a machine may have either, or both: the one that answers is the one used.
 */
const ENGINES: Record<string, string[][]> = {
  auto: [['docker', 'compose'], ['podman', 'compose'], ['docker-compose'], ['podman-compose']],
  docker: [['docker', 'compose'], ['docker-compose']],
  podman: [['podman', 'compose'], ['podman-compose']],
}

/**
 * The Compose command to run the stack with, or an error that says what to install.
 * The engine is asked for by name, or `auto` to take the first one that works.
 */
export async function composeTool(engine: string | undefined): Promise<string[]> {
  const candidates = ENGINES[engine ?? 'auto']
  if (!candidates) throw new Error('--engine must be auto, docker or podman')
  for (const candidate of candidates) {
    if (!Bun.which(candidate[0]!)) continue
    if ((await sh([...candidate, 'version'], { quiet: true })) === 0) return candidate
  }
  throw new Error(
    'No working Compose command found. Install Docker Compose or Podman Compose, or select --engine.'
  )
}
