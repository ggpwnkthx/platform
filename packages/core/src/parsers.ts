const asWritten = [1082, 1083, 1114, 1184, 1266, 1700, 1115, 1182, 1185, 1231]
/** Text parsers shared by both database drivers. */
export const valueParsers: Record<number, (text: string) => unknown> = {
  ...Object.fromEntries(asWritten.map((oid) => [oid, (text: string) => text])),
  20: (text) => (Number.isSafeInteger(Number(text)) ? Number(text) : text),
}
