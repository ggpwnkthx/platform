/** A file the page made, handed to the browser to save. */
export function save(name: string, file: Blob) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A file of text the page made, handed to the browser to save. */
export const download = (name: string, text: string, type: string) =>
  save(name, new Blob([text], { type }))
