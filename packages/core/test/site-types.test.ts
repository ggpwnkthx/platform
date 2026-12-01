// The types a site brings: matched by name, however the catalog writes the name.

import { expect, test } from 'bun:test'
import { kindOf, registerTypes, siteType } from '../src/index.ts'

test('a site’s type is its type with a modifier, qualified or quoted, and its list is not it', () => {
  registerTypes({ shape_of_test: { kind: 'json', read: 'jsonb' } })
  for (const written of [
    'shape_of_test',
    'shape_of_test(MultiPolygon,4326)',
    'public.shape_of_test',
    '"public"."shape_of_test"',
  ])
    expect(siteType(written)?.read).toBe('jsonb')
  expect(siteType('shape_of_test[]')).toBeUndefined()
  expect(kindOf('shape_of_test(Point,4326)')).toBe('json')
  // A type the site says nothing of is what it always was.
  expect(kindOf('integer')).toBe('integer')
})
