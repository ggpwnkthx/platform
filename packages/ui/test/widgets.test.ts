import { describe, expect, test } from 'bun:test'
import { optionsOf } from '../src/data/Picker.tsx'
import { builtin, registerWidgets, siteWidgets, widgetFor } from '../src/data/widgets.tsx'
import type { Row } from '../src/data/table.ts'

describe('the widgets a site gives the interface', () => {
  test('a widget is asked for by name, and the site has it', () => {
    const mine = () => null
    registerWidgets({ links: mine })
    expect(siteWidgets().links).toBe(mine)
    expect(widgetFor('links')).toBe(mine)
  })

  test('a widget the site does not have is drawn as the interface has always drawn it', () => {
    expect(widgetFor('relation')).toBe(builtin.relation)
    expect(widgetFor('json')).toBe(builtin.json)
    expect(widgetFor('nothing at all')).toBeUndefined()
  })
})

describe('the options a picker offers', () => {
  const rows: Row[] = [
    { id: '1', title: 'Northwind', role: 'tenant_northwind' },
    { id: '2', title: 'Northwind West', role: 'tenant_northwind_west' },
    { id: '3', title: 'Contoso', role: 'tenant_contoso' },
  ]
  const name = (row: Row) => String(row.title)

  test('a row is named by its name', () => {
    expect(optionsOf(rows, 'id', name, ['role'])).toEqual([
      { value: '1', label: 'Northwind' },
      { value: '2', label: 'Northwind West' },
      { value: '3', label: 'Contoso' },
    ])
  })

  test('two rows named alike are told apart by what says otherwise', () => {
    const alike: Row[] = [
      { id: '1', title: 'Northwind', role: 'tenant_northwind' },
      { id: '2', title: 'Northwind', role: 'tenant_northwind_west' },
    ]
    expect(optionsOf(alike, 'id', name, ['role'])).toEqual([
      { value: '1', label: 'Northwind (tenant_northwind)' },
      { value: '2', label: 'Northwind (tenant_northwind_west)' },
    ])
  })
})
