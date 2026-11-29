import type { Measured } from './tokens.ts'

/**
 * What a page draws, element by element: every rendered thing, and the style it is drawn
 * with. This runs in the page, so it stands alone: nothing of this file's scope is in it.
 */

/** The role of an element: what it is, as the design's own words for it. */
export const elements = () => {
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
  // The rendered words, not the text of the node: the census reads what a reader may see,
  // and a word that is not drawn is not drawn. textContent would count it all the same.
  const words = (el: Element) =>
    // biome-ignore lint/performance/useDomNodeTextContent: the rendered text is the one asked for
    ((el as HTMLElement).innerText ?? el.textContent ?? '').trim().replace(/\s+/g, ' ')
  const ownWords = (el: Element) =>
    [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim())
  const filled = (style: CSSStyleDeclaration) =>
    style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent'
  const pill = (el: Element, style: CSSStyleDeclaration) => {
    const box = el.getBoundingClientRect()
    const radius = style.borderTopLeftRadius
    const round = radius.endsWith('%')
      ? Number.parseFloat(radius) >= 50
      : Number.parseFloat(radius) >= box.height / 2 - 1
    return (
      box.height >= 12 &&
      box.height <= 28 &&
      round &&
      box.width > box.height * 1.1 &&
      filled(style) &&
      words(el).length > 0 &&
      words(el).length <= 60 &&
      el.children.length <= 3
    )
  }
  const role = (el: Element): string | null => {
    const tag = el.tagName
    const style = cs(el)
    const aria = el.getAttribute('role')
    if (
      tag === 'INPUT' &&
      ['checkbox', 'radio', 'hidden', 'range'].includes((el as HTMLInputElement).type)
    )
      return null
    if (tag !== 'BUTTON' && tag !== 'INPUT' && pill(el, style)) return 'badge'
    if (/^H[1-6]$/.test(tag) || aria === 'heading') return 'heading'
    if (tag === 'TH' || aria === 'columnheader') return 'th'
    if (tag === 'TD' || aria === 'cell' || aria === 'gridcell') return 'td'
    if (aria === 'tab' || (el.hasAttribute('aria-pressed') && el.closest('[role=group]')))
      return 'tab'
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || aria === 'combobox')
      return 'input'
    if (el.closest('th,[role=columnheader]')) return null
    if (tag === 'A' && el.closest('nav,[role=navigation]')) return 'navlink'
    if (tag === 'BUTTON' || aria === 'button') return 'button'
    if (tag === 'LABEL' || tag === 'LEGEND') return 'label'
    if (tag === 'A' && style.display.includes('flex') && filled(style)) return 'button'
    return 'body'
  }
  const hint = (el: Element) => {
    const classes = [...el.classList]
      .filter((one) => !/^css-|^jss|^sc-/.test(one))
      .slice(0, 3)
      .join('.')
    return `${el.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`
  }
  const owned = new Set([
    'heading',
    'th',
    'td',
    'tab',
    'input',
    'navlink',
    'button',
    'label',
    'badge',
  ])
  const inside = (el: Element) => {
    for (let up = el.parentElement; up; up = up.parentElement) {
      const held = up.getAttribute('role')
      if (owned.has(held ?? '') || up.tagName === 'BUTTON' || up.tagName === 'LABEL') return true
    }
    return false
  }
  const records: Measured[] = []
  for (const el of [...document.body.querySelectorAll('*')]) {
    if (el instanceof SVGElement || el.closest('svg')) continue
    if (!shown(el)) continue
    const said = role(el)
    if (!said) continue
    if (said === 'body' && (!ownWords(el) || inside(el))) continue
    const style = cs(el)
    const box = el.getBoundingClientRect()
    const record: Measured = {
      role: said,
      tag: el.tagName,
      hint: hint(el),
      text: words(el).slice(0, 48),
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      color: style.color,
      backgroundColor: style.backgroundColor,
      borderRadius: style.borderTopLeftRadius,
      height: `${Math.round(box.height * 10) / 10}px`,
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].join(
        ' '
      ),
    }
    if (said === 'input') {
      // The input's own element does not draw the control: its box does.
      const control = el.closest('.kit-input') ?? el
      const controlStyle = cs(control)
      const controlBox = control.getBoundingClientRect()
      record.box = {
        height: `${Math.round(controlBox.height * 10) / 10}px`,
        backgroundColor: controlStyle.backgroundColor,
        borderRadius: controlStyle.borderTopLeftRadius,
        padding: [
          controlStyle.paddingTop,
          controlStyle.paddingRight,
          controlStyle.paddingBottom,
          controlStyle.paddingLeft,
        ].join(' '),
      }
    }
    records.push(record)
  }
  return records
}
