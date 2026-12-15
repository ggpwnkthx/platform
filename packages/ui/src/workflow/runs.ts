import type { JobRunInfo } from '@platform/core'

/**
 * What a job's run took, in words: milliseconds under a second, then seconds, then minutes
 * and seconds, then hours and minutes. A run the scheduler has not ended has not ended, and
 * a length the page cannot read — a moment written in a way it does not know — is unknown
 * rather than a wrong length.
 */
export function took(run: Pick<JobRunInfo, 'start_time' | 'end_time'>): string {
  if (!run.end_time) return 'not ended'
  const ms = Date.parse(run.end_time) - Date.parse(run.start_time)
  if (!Number.isFinite(ms) || ms < 0) return 'unknown'
  if (ms < 1_000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1_000)} s`
  return `${Math.floor(ms / 3_600_000)} h ${Math.round((ms % 3_600_000) / 60_000)} min`
}
