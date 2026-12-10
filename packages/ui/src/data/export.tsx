import { Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { batches, broken, describe, sqlState, type SqlStatement, TooMany } from '@platform/core'
import Papa from 'papaparse'
import type { Signed } from '../session/session.ts'
import { ToolButton } from '../ui/controls.tsx'
import { save } from '../ui/download.ts'

/**
 * Every row of a read, as a CSV file, however many there are. PostgreSQL holds the rows and
 * the page reads them a batch at a time through a cursor, on a login of its own; each batch
 * is written to the file and let go, so the page never holds more than one.
 *
 * Nothing bounds the rows. What bounds an export is time: a batch may take as long as a
 * statement may, and the whole of it as long as a session lasts. When one of those ends it,
 * the reader is told which, and how far it had come, and nothing is written to the file: a
 * file that held the first rows of a longer read would look like all of them.
 */

/** Where the file is written as it is read: the disk, where the browser gives one. */
interface Sink {
  write(text: string): Promise<void>
  done(): Promise<void>
  abort(): Promise<void>
  /** Whether the file is held in the page until it is whole, for want of a disk to write to. */
  held: boolean
}

interface Writable {
  write(text: string): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}
type Picker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<{ createWritable(): Promise<Writable> }>

/** The reader chose no file: nothing is exported, and nothing is said of it. */
const dismissed = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/**
 * The file the rows go to. A browser that lets a page write a file the reader chose writes
 * each batch to the disk; one that does not is given the file whole at the end, and holds it
 * until then.
 */
async function sink(name: string): Promise<Sink | null> {
  const pick = (globalThis as { showSaveFilePicker?: Picker }).showSaveFilePicker
  if (typeof pick === 'function') {
    try {
      const file = await pick({
        suggestedName: name,
        types: [{ description: 'CSV', accept: { 'text/csv': ['.csv'] } }],
      })
      const to = await file.createWritable()
      return {
        held: false,
        write: (text) => to.write(text),
        done: () => to.close(),
        abort: () => to.abort(),
      }
    } catch (error) {
      if (dismissed(error)) return null
      throw error
    }
  }
  let parts: Blob[] = []
  return {
    held: true,
    write: async (text) => void parts.push(new Blob([text])),
    done: async () => save(name, new Blob(parts, { type: 'text/csv' })),
    abort: async () => {
      parts = []
    },
  }
}

/** The reader stopped the export themself. */
class Stopped extends Error {}

const n = (count: number) => count.toLocaleString('en-US')

/**
 * Why an export ended before its rows did, as the reader is told it: what ended it, what
 * that bound is, and what to do instead. Every way an export is known to end is said here.
 */
export function ended(error: unknown, read: number): string {
  const far = `${n(read)} ${read === 1 ? 'row' : 'rows'} had been read, and nothing was written to the file.`
  if (error instanceof Stopped) return `You stopped it. ${far}`
  if (error instanceof TooMany)
    return `One batch of rows was larger than the page holds at once (${Math.round(error.most.bytes / (1024 * 1024))} MB): the rows are too wide to read here. ${far} Export fewer columns, or use psql’s \\copy.`
  const code = sqlState(error)
  if (code === '57014')
    return `PostgreSQL stopped the read: one batch took longer than this site lets a statement run. On a large table that is a sort or a filter by a column with no index. ${far} Sort by an indexed column or narrow the filter, or use psql’s \\copy.`
  if (code === '25P03')
    return `PostgreSQL ended the session: it waited between two batches for longer than this site lets a transaction wait, which happens when the browser puts the tab to sleep or the disk is slow. ${far} Keep the tab in front and start again.`
  if (broken(error))
    return `The session ended before the read did. The relay ends a session when its lifetime is over (fifteen minutes, unless the site says otherwise) and when the token of your sign-in ends, and an export cannot go on in another. ${far} Narrow the filter to export fewer rows at a time, or use psql’s \\copy.`
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return `The disk has no room left for the file. ${far}`
  if (error instanceof DOMException && /NotAllowed|Security|InvalidState/.test(error.name))
    return `The browser stopped the page writing to the file: ${error.message} ${far}`
  if (error instanceof RangeError || (error instanceof Error && /memory/i.test(error.message)))
    return `The browser ran out of memory. ${far} A browser that cannot write a file as it is read holds all of it: use Chrome or Edge, which write it to the disk, or psql’s \\copy.`
  const said = describe(error)
  return `${said.title}${said.detail ? ` ${said.detail}` : ''} ${far}`
}

/** A cell of the file: a value as it is written, and one that is a thing of parts as JSON. */
const cell = (value: unknown) =>
  value !== null && typeof value === 'object' ? JSON.stringify(value) : value

/**
 * Exports every row a statement answers with to a CSV file of the reader's choosing. The
 * columns are the ones named, or the answer's own. The reader sees how far it has come, may
 * stop it, and is told how it ended.
 */
export async function exportRows(
  signed: Signed,
  name: string,
  statement: SqlStatement,
  columns?: string[]
) {
  const to = await sink(name).catch((error: unknown) => {
    notifications.show({
      color: 'red',
      autoClose: false,
      title: `The export of ${name} did not start`,
      message: ended(error, 0),
    })
    return null
  })
  if (!to) return
  const id = `export:${name}:${Date.now()}`
  let read = 0
  let stopped = false
  const stop = () => {
    stopped = true
  }
  const progress = () => (
    <Stack gap={4} align="flex-start">
      <Text size="sm">{n(read)} rows read.</Text>
      {to.held && (
        <Text size="xs" c="dimmed">
          This browser cannot write a file as it is read, so the page holds it until it is whole: a
          very long export may run out of memory here. Chrome and Edge write it to the disk.
        </Text>
      )}
      <ToolButton onClick={stop}>Stop</ToolButton>
    </Stack>
  )
  notifications.show({
    id,
    loading: true,
    autoClose: false,
    withCloseButton: false,
    title: `Exporting ${name}`,
    message: progress(),
  })
  try {
    await signed.db.own(
      async (db) => {
        let fields = columns
        for await (const batch of batches(db, statement.sql, statement.parameters)) {
          if (stopped) throw new Stopped()
          const first = read === 0
          fields ??= [...new Set(batch.fields.map((f) => f.name))]
          const names = fields
          const data = batch.rows.map((row) => names.map((c) => cell(row[c])))
          // The headings are written once, before the first rows; a batch after it is rows alone.
          if (first) await to.write(Papa.unparse({ fields: names, data }))
          else if (data.length) await to.write(`\r\n${Papa.unparse(data)}`)
          read += data.length
          notifications.update({ id, message: progress() })
        }
      },
      // The rows are read and nothing is written: the transaction is the cursor's, and is undone.
      { atomic: true, undo: true }
    )
    await to.done()
    notifications.update({
      id,
      loading: false,
      color: 'teal',
      autoClose: 6000,
      withCloseButton: true,
      title: `Exported ${name}`,
      message: `${n(read)} ${read === 1 ? 'row' : 'rows'}, every one the read answered with.`,
    })
  } catch (error) {
    await to.abort().catch(() => undefined)
    notifications.update({
      id,
      loading: false,
      color: error instanceof Stopped ? 'gray' : 'red',
      autoClose: false,
      withCloseButton: true,
      title: `The export of ${name} did not finish`,
      message: ended(error, read),
    })
  }
}
