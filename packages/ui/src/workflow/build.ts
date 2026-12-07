import {
  InvalidName,
  routineKinds,
  routineStatement,
  type Scheduler,
  triggerEvents,
  triggerStatement,
  triggerTimings,
  viewStatement,
  volatilities,
} from '@platform/core'
import type { Statements } from '../change/run.ts'
import type { Schema, UiSchema } from '../form/Form.tsx'
import { choice, fields, flag, word, words } from '../kinds/kind.ts'
import type { Signed } from '../session/session.ts'
import {
  addToPublicationStatements,
  declareStatements,
  publicationStatements,
  scheduleStatements,
} from './actions.ts'
import type { WorkflowNode } from './model.ts'

/**
 * What a workflow is made of, and the statements that make one.
 *
 * The graph is drawn from what PostgreSQL already holds, so building a workflow is making
 * the things it is drawn from: a routine, a trigger that fires it, a view that reads, a
 * publication that carries, a job that runs it on a schedule, and a declaration for what a
 * body cannot say. Each is a form and the statements it comes to — shown before they run,
 * as the reader, like every other change.
 */

/** What a build reads of the reader: who they are to PostgreSQL, and what the scheduler is. */
export interface BuildContext {
  signed: Signed
  scheduler: Scheduler
}

/** One thing a workflow may be made of. */
export interface Build {
  /** What one of them is called: "trigger". */
  noun: string
  title: string
  /** What it makes, and what PostgreSQL asks of the reader for it. */
  note: string
  /** The form that asks for one, from what the catalog says the reader may name. */
  form(context: BuildContext): { schema: Schema; uiSchema?: UiSchema }
  /** What the form holds before the reader writes in it. */
  draft: Record<string, unknown>
  statements(form: Record<string, unknown>, context: BuildContext): Statements
  /** Whether the reader may make one at all, as far as the catalog and the scheduler say. */
  may?(context: BuildContext): boolean
  /** Whether making one changes the catalog the graph is drawn from. */
  model: boolean
}

const area = { 'ui:widget': 'textarea', 'ui:options': { rows: 8 } }

const text = (value: unknown) => String(value ?? '').trim()
const many = (value: unknown) => (Array.isArray(value) ? value.map((one) => String(one)) : [])

/** The schemas the reader may create in. */
const creatable = (signed: Signed) =>
  signed.catalog.schemas
    .filter((one) => one.can_create && one.kind === 'user')
    .map((one) => one.name)

/** The tables the reader may alter: what a trigger may be put on, and what a publication may carry. */
const alterable = (signed: Signed) =>
  signed.catalog.tables.filter((table) => table.can_alter && !table.system)

/** The routines the reader may run. */
const runnable = (signed: Signed) => signed.catalog.routines.filter((one) => one.can_execute)

const qualified = (table: { schema: string; name: string }) => `${table.schema}.${table.name}`

/** A table named `schema.name`, as the catalog holds it. */
const tableNamed = (signed: Signed, name: string) =>
  signed.catalog.tables.find((table) => qualified(table) === name)

/** A job: a command the server runs on a schedule, as the reader. */
const job: Build = {
  noun: 'job',
  title: 'A scheduled job',
  note: 'A command the server runs on a schedule, as you. It needs the scheduler (pg_cron) and its schema.',
  form: () => ({
    schema: fields(
      {
        name: word('Name'),
        schedule: word('When, as a cron schedule'),
        command: word('The command it runs'),
      },
      ['name', 'schedule', 'command']
    ),
    uiSchema: { command: area },
  }),
  draft: { name: '', schedule: '17 3 * * *', command: '' },
  statements: (form) =>
    scheduleStatements(text(form.name), text(form.schedule), text(form.command)),
  may: ({ scheduler }) => scheduler.installed && scheduler.readable,
  model: false,
}

/** A trigger: what runs when a row of a table is written. */
const trigger: Build = {
  noun: 'trigger',
  title: 'A trigger',
  note: 'What runs when a row of a table is written. PostgreSQL asks that you may alter the table, and that the function return trigger.',
  form: ({ signed }) => ({
    schema: fields(
      {
        table: choice('On the table', alterable(signed).map(qualified)),
        name: word('Name'),
        timing: choice('When', triggerTimings),
        events: words('On', triggerEvents),
        row: flag('For each row'),
        function: choice(
          'Function',
          signed.catalog.routines
            .filter((one) => one.returns === 'trigger')
            .map((one) => one.signature)
        ),
        when: word('Only when, in SQL'),
      },
      ['table', 'name', 'timing', 'events', 'function']
    ),
  }),
  draft: { table: '', name: '', timing: 'BEFORE', events: ['INSERT'], row: true, function: '' },
  statements: (form, { signed }) => {
    const table = tableNamed(signed, text(form.table))
    if (!table?.can_alter) throw new InvalidName('Choose a table you may alter.')
    return [
      triggerStatement({
        schema: table.schema,
        table: table.name,
        name: text(form.name),
        timing: text(form.timing) as (typeof triggerTimings)[number],
        events: many(form.events),
        row: !!form.row,
        function: text(form.function),
        when: text(form.when) || undefined,
      }),
    ]
  },
  may: ({ signed }) => alterable(signed).length > 0,
  model: true,
}

/** A routine: a function or a procedure, in the reader's own SQL. */
const routine: Build = {
  noun: 'routine',
  title: 'A function or procedure',
  note: 'A routine in a schema you may create in. Its body is your own SQL: PostgreSQL parses it, and is the judge of it.',
  form: ({ signed }) => ({
    schema: fields(
      {
        schema: choice('In the schema', creatable(signed)),
        name: word('Name'),
        kind: choice('Kind', routineKinds),
        arguments: word('Arguments, as PostgreSQL writes them'),
        returns: word("A function's result type"),
        language: choice('Language', ['sql', 'plpgsql']),
        body: word('Body'),
        volatility: choice('Volatility', volatilities),
        definer: flag('Runs with its owner’s rights (SECURITY DEFINER)'),
      },
      ['schema', 'name', 'kind', 'language', 'body']
    ),
    uiSchema: { body: area },
  }),
  draft: {
    schema: '',
    name: '',
    kind: 'function',
    arguments: '',
    returns: 'void',
    language: 'sql',
    body: '',
    volatility: 'volatile',
    definer: false,
  },
  statements: (form) => [
    routineStatement({
      schema: text(form.schema),
      name: text(form.name),
      kind: text(form.kind) as (typeof routineKinds)[number],
      arguments: text(form.arguments),
      returns: text(form.returns),
      language: text(form.language),
      body: text(form.body),
      volatility: text(form.volatility) as (typeof volatilities)[number],
      securityDefiner: !!form.definer,
    }),
  ],
  may: ({ signed }) => creatable(signed).length > 0,
  model: true,
}

/** A view: a query kept under a name, which the graph draws as reading what it names. */
const view: Build = {
  noun: 'view',
  title: 'A view',
  note: 'A query kept under a name. It reads as its caller unless you say otherwise, so a reader meets the grants and row policies of what it reads.',
  form: ({ signed }) => ({
    schema: fields(
      {
        schema: choice('In the schema', creatable(signed)),
        name: word('Name'),
        query: word('Query'),
        materialized: flag('Keep its rows (materialized)'),
        invoker: flag('Reads as its caller'),
      },
      ['schema', 'name', 'query']
    ),
    uiSchema: { query: area },
  }),
  draft: { schema: '', name: '', query: '', materialized: false, invoker: true },
  statements: (form) => [
    viewStatement({
      schema: text(form.schema),
      name: text(form.name),
      query: text(form.query),
      materialized: !!form.materialized,
      securityInvoker: !!form.invoker,
    }),
  ],
  may: ({ signed }) => creatable(signed).length > 0,
  model: true,
}

/** A publication: the tables it carries, and the operations it carries. */
const publication: Build = {
  noun: 'publication',
  title: 'A publication',
  note: 'What a subscription elsewhere may read: the tables you choose, and the operations on them. PostgreSQL asks that you own every table it carries.',
  form: ({ signed }) => ({
    schema: fields(
      {
        name: word('Name'),
        tables: words('Tables', alterable(signed).map(qualified)),
        operations: words('Carries', ['insert', 'update', 'delete', 'truncate']),
      },
      ['name', 'tables']
    ),
  }),
  draft: { name: '', tables: [], operations: ['insert', 'update', 'delete'] },
  statements: (form, { signed }) => {
    const tables = many(form.tables).map((name) => tableNamed(signed, name))
    if (tables.some((table) => !table?.can_alter))
      throw new InvalidName('Choose tables you may alter.')
    return publicationStatements(
      text(form.name),
      tables as { schema: string; name: string }[],
      many(form.operations)
    )
  },
  may: ({ signed }) => alterable(signed).length > 0,
  model: true,
}

/** A declaration: what a routine touches, where its body cannot say. */
const declaration: Build = {
  noun: 'declaration',
  title: 'A declaration',
  note: 'What a routine reads, writes or calls, said by you, where its body does not say: PostgreSQL keeps no dependency for a body. It is drawn as a dotted line, and stays until you take it away.',
  form: ({ signed }) => ({
    schema: fields(
      {
        routine: choice(
          'The routine',
          runnable(signed).map((one) => one.signature)
        ),
        target: choice('What it touches', [
          ...signed.catalog.tables.filter((one) => one.can_select && !one.system).map(qualified),
          ...runnable(signed).map((one) => one.signature),
        ]),
        kind: choice('How', ['reads', 'writes', 'calls']),
        note: word('A note, if you would'),
      },
      ['routine', 'target', 'kind']
    ),
  }),
  draft: { routine: '', target: '', kind: 'reads', note: '' },
  statements: (form, { signed }) => {
    const target = text(form.target)
    const isRoutine = runnable(signed).some((one) => one.signature === target)
    return declareStatements(
      text(form.routine),
      isRoutine ? 'routine' : 'relation',
      target,
      text(form.kind),
      text(form.note) || null
    )
  },
  may: ({ signed }) => runnable(signed).length > 0,
  model: false,
}

/** Everything a workflow may be made of, in the order they are offered. */
export const builds: Build[] = [job, trigger, routine, view, publication, declaration]

/** One build, by its noun. */
export const buildOf = (noun: string) => builds.find((one) => one.noun === noun)

/** What a build asks for, before the reader writes in it. */
export interface BuildRequest {
  build?: Build
  /** What the form is filled with, over the build's own draft. */
  draft?: Record<string, unknown>
}

/** What wiring two cards of the graph makes: a form to fill, or the statements themselves. */
export interface Wire {
  title: string
  build?: Build
  draft?: Record<string, unknown>
  statements?: Statements
  model?: boolean
}

/**
 * What dragging from one card to another makes. The graph is drawn from what schedules and
 * fires to what it touches, so the pair says what the link would be: a routine that touches
 * a relation or calls a routine is a declaration; a table that fires a routine is a trigger;
 * a table carried by a publication is one statement. A pair that means nothing — a job to
 * anything, a relation to a relation — makes nothing, and is said so.
 */
export function wireOf(from: WorkflowNode, to: WorkflowNode): Wire | null {
  if (from.system || to.system) return null
  if (from.kind === 'routine' && (to.kind === 'relation' || to.kind === 'routine')) {
    return {
      title: `Declare what ${from.title} touches`,
      build: declaration,
      draft: {
        routine: from.name,
        target: to.name,
        kind: to.kind === 'routine' ? 'calls' : 'reads',
      },
    }
  }
  if (from.kind === 'relation' && to.kind === 'routine') {
    if (!from.can.alter) return null
    return {
      title: `Fire ${to.title} from ${from.title}`,
      build: trigger,
      draft: {
        table: from.name,
        function: to.name,
        name: `${from.title}_${to.title}`,
        timing: 'BEFORE',
        events: ['INSERT'],
        row: true,
      },
    }
  }
  if (from.kind === 'relation' && to.kind === 'publication') {
    if (!from.can.alter) return null
    return {
      title: `Carry ${from.title} in ${to.title}`,
      statements: addToPublicationStatements(to.title, from.schema ?? 'public', from.title),
      model: true,
    }
  }
  return null
}
