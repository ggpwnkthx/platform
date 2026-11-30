/**
 * The relay's counters, in the Prometheus text exposition format. The relay carries no runtime
 * dependencies, so the format is written here rather than pulled in. Nothing is labelled with a
 * role, a user or an address: a label's value is a series, and those would be unbounded.
 */

export type Labels = Record<string, string>

/** One measured series: a value and the labels that name it. */
interface Series {
  labels: Labels
  value: number
}

/** A counter or a gauge: a named family of series that share a set of label names. */
export class Metric {
  readonly #series = new Map<string, Series>()
  #names: string[] | null = null

  constructor(
    readonly type: 'counter' | 'gauge',
    readonly name: string,
    readonly help: string
  ) {}

  /** Add to a counter, or set a gauge's value. */
  add(labels: Labels, value = 1): void {
    if (this.type === 'gauge') {
      this.set(labels, value)
      return
    }
    // A counter only goes up: a negative addition is not a thing that happened.
    if (value < 0) return
    this.#seriesOf(labels).value += value
  }

  /** Set a value, for a gauge or for a counter that has been read elsewhere. */
  set(labels: Labels, value: number): void {
    this.#seriesOf(labels).value = value
  }

  inc(labels: Labels): void {
    this.add(labels, 1)
  }

  dec(labels: Labels): void {
    this.add(labels, -1)
  }

  /** What a series is worth now. */
  value(labels: Labels): number {
    const named = this.#normalize(labels)
    return this.#series.get(this.#key(named))?.value ?? 0
  }

  /** The family, as the exposition says it. */
  lines(): string[] {
    const out = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} ${this.type}`]
    for (const series of this.#series.values()) {
      const labels = Object.entries(series.labels)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([name, value]) => `${name}="${escapeValue(value)}"`)
        .join(',')
      out.push(`${this.name}${labels ? `{${labels}}` : ''} ${series.value}`)
    }
    return out
  }

  #seriesOf(labels: Labels): Series {
    const named = this.#normalize(labels)
    const key = this.#key(named)
    const existing = this.#series.get(key)
    if (existing) return existing
    const series: Series = { labels: named, value: 0 }
    this.#series.set(key, series)
    return series
  }

  /** Every series of a family carries the same label names, as Prometheus expects. */
  #normalize(labels: Labels): Labels {
    if (!this.#names) this.#names = Object.keys(labels).sort()
    const named: Labels = {}
    for (const name of this.#names) named[name] = labels[name] ?? ''
    return named
  }

  #key(labels: Labels): string {
    return Object.entries(labels)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, value]) => `${name}="${escapeValue(value)}"`)
      .join(',')
  }
}

/** A label's value, as the exposition says it. */
function escapeValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

/** The relay's metrics: a set of families, rendered for a scrape. */
export class Metrics {
  readonly #metrics: Metric[] = []

  counter(name: string, help: string): Metric {
    const metric = new Metric('counter', name, help)
    this.#metrics.push(metric)
    return metric
  }

  gauge(name: string, help: string): Metric {
    const metric = new Metric('gauge', name, help)
    this.#metrics.push(metric)
    return metric
  }

  /** The exposition, as Prometheus reads it. */
  render(): string {
    const lines: string[] = []
    for (const metric of this.#metrics) lines.push(...metric.lines())
    return `${lines.join('\n')}\n`
  }
}
