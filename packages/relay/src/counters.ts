/** How many slots each holder has, and how many are held in all. */
export class Slots {
  readonly #held = new Map<string, number>()
  /** The slots held by everyone together. */
  total = 0

  /** The slots one holder has. */
  count(holder: string): number {
    return this.#held.get(holder) ?? 0
  }

  take(holder: string): void {
    this.total += 1
    this.#held.set(holder, this.count(holder) + 1)
  }

  release(holder: string): void {
    this.total -= 1
    const left = this.count(holder) - 1
    if (left > 0) this.#held.set(holder, left)
    else this.#held.delete(holder)
  }
}
