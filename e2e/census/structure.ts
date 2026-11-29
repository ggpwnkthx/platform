/**
 * The structure of a page: its tables and their rows, its header, and its forms. This runs
 * in the page, so it stands alone: nothing of this file's scope is in it.
 */

/** What the pages of one surface must agree about: their own measurements. */
export const structure = () => {
  const styles = new Map<Element, CSSStyleDeclaration>()
  const cs = (el: Element) => {
    const known = styles.get(el)
    if (known) return known
    const style = getComputedStyle(el)
    styles.set(el, style)
    return style
  }
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect()
    if (box.width < 1 || box.height < 1) return false
    for (let up: Element | null = el; up && up !== document.body; up = up.parentElement) {
      const style = cs(up)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
        return false
    }
    return true
  }
  const distinct = (list: string[]) => [...new Set(list)]
  const tables = [...document.querySelectorAll('table, [role=grid], [role=table]')]
    .filter(shown)
    .map((table) => {
      const rows = [
        ...table.querySelectorAll('tbody tr, [role=row]:not(:has([role=columnheader]))'),
      ].filter(shown)
      const head = table.querySelector('thead tr, [role=row]:has([role=columnheader])')
      const cells = [...table.querySelectorAll('td, [role=cell], [role=gridcell]')].filter(shown)
      return {
        rows: rows.length,
        rowHeights: distinct(
          rows.map((row) => `${Math.round(row.getBoundingClientRect().height * 10) / 10}px`)
        ),
        headerRowHeight: head
          ? `${Math.round(head.getBoundingClientRect().height * 10) / 10}px`
          : null,
        cellPadding: distinct(
          cells.map((cell) => {
            const style = cs(cell)
            return [
              style.paddingTop,
              style.paddingRight,
              style.paddingBottom,
              style.paddingLeft,
            ].join(' ')
          })
        ),
      }
    })
  const heading = document.querySelector('.kit-heading')
  const header = heading
    ? {
        height: `${Math.round(heading.getBoundingClientRect().height * 10) / 10}px`,
        padding: [
          cs(heading).paddingTop,
          cs(heading).paddingRight,
          cs(heading).paddingBottom,
          cs(heading).paddingLeft,
        ].join(' '),
      }
    : null
  const forms = [...document.querySelectorAll('form, [data-change], .kit-form')]
    .filter(shown)
    .filter((form, _, list) => !list.some((other) => other !== form && other.contains(form)))
    .map((form) => {
      const labels = [...form.querySelectorAll('label')].filter(shown)
      // The fields of a form are what it holds: the rows of the form, and not only the
      // ones that carry a label (a chooser has a button of its own).
      const rows = form.querySelector('.kit-inputs')
      const fields = rows
        ? [...rows.children].filter(shown)
        : [...new Set(labels.map((label) => label.closest('[data-field]') ?? label.parentElement))]
      const gaps: number[] = []
      for (let at = 1; at < fields.length; at++) {
        const before = fields[at - 1]!.getBoundingClientRect()
        const after = fields[at]!.getBoundingClientRect()
        if (after.top >= before.bottom - 1)
          gaps.push(Math.round((after.top - before.bottom) * 10) / 10)
      }
      const labelToControl = labels
        .map((label) => {
          const field = label.closest('[data-field]') ?? label.parentElement
          const control = [...field!.querySelectorAll('input, textarea, select, [role=combobox]')]
            .filter(shown)
            .find(
              (one) => one.getBoundingClientRect().top >= label.getBoundingClientRect().bottom - 1
            )
          return control
            ? Math.round(
                (control.getBoundingClientRect().top - label.getBoundingClientRect().bottom) * 10
              ) / 10
            : null
        })
        .filter((value) => value !== null)
      return {
        fields: fields.length,
        gaps: distinct(gaps.map(String)),
        labelToControl: distinct(labelToControl.map(String)),
      }
    })
  return {
    tables,
    header,
    forms,
    scrollsSideways:
      document.documentElement.scrollWidth > window.innerWidth
        ? `${document.documentElement.scrollWidth} in ${window.innerWidth}`
        : false,
    // What sticks out of the page, when something does.
    sticksOut: [...document.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 6)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} to ${Math.round(el.getBoundingClientRect().right)}`
      ),
  }
}
