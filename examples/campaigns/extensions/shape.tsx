import { JsonInput, Stack, Text } from '@mantine/core'
import type { Drawing } from '@platform/ui/site'
import { useState } from 'react'

/**
 * A boundary as PostGIS gives it, read as GeoJSON: a polygon, or several. It is drawn as it
 * lies, with no map beneath it, so the page loads nothing from anywhere else.
 */
type Ring = [number, number][]
interface Geometry {
  type: string
  coordinates?: unknown
}

/** The rings of a geometry: a polygon's outline and its holes, every polygon's. */
function ringsOf(geometry: Geometry): Ring[] {
  if (geometry.type === 'Polygon') return geometry.coordinates as Ring[]
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as Ring[][]).flat()
  return []
}

const isGeometry = (value: unknown): value is Geometry =>
  !!value && typeof value === 'object' && typeof (value as Geometry).type === 'string'

/**
 * The rings as one SVG path, fitted to the box. Longitude is narrowed by the latitude, as a
 * map is near the ground, so a square lot is drawn square.
 */
function pathOf(rings: Ring[], width: number, height: number) {
  const points = rings.flat()
  const lats = points.map(([, lat]) => lat)
  const middle = ((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180)
  const projected = rings.map((ring) => ring.map(([lon, lat]) => [lon * Math.cos(middle), -lat]))
  const xs = projected.flat().map(([x]) => x!)
  const ys = projected.flat().map(([, y]) => y!)
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const span = Math.max(Math.max(...xs) - left, Math.max(...ys) - top) || 1
  const scale = (Math.min(width, height) - 4) / span
  const [dx, dy] = [
    (width - (Math.max(...xs) - left) * scale) / 2,
    (height - (Math.max(...ys) - top) * scale) / 2,
  ]
  return projected
    .map(
      (ring) =>
        ring
          .map(([x, y], at) => {
            const px = ((x! - left) * scale + dx).toFixed(1)
            const py = ((y! - top) * scale + dy).toFixed(1)
            return `${at ? 'L' : 'M'}${px} ${py}`
          })
          .join('') + 'Z'
    )
    .join('')
}

function Shape(props: { geometry: Geometry; width: number; height: number }) {
  const rings = ringsOf(props.geometry)
  if (!rings.length) return null
  const polygons =
    props.geometry.type === 'MultiPolygon' ? (props.geometry.coordinates as unknown[]).length : 1
  return (
    <svg
      width={props.width}
      height={props.height}
      viewBox={`0 0 ${props.width} ${props.height}`}
      role="img"
      aria-label={
        polygons === 1 ? 'A boundary of one polygon' : `A boundary of ${polygons} polygons`
      }
    >
      <path
        d={pathOf(rings, props.width, props.height)}
        fill="var(--mantine-color-blue-filled)"
        fillOpacity={0.2}
        fillRule="evenodd"
        stroke="var(--mantine-color-blue-filled)"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** The GeoJSON of a boundary, written: PostGIS reads it as it is, and refuses what is not one. */
function Written(props: { value: unknown; write: (value: unknown) => void; label: string }) {
  const [text, setText] = useState(() => JSON.stringify(props.value ?? null, null, 2))
  return (
    <JsonInput
      label={`${props.label} as GeoJSON`}
      value={text}
      autosize
      minRows={4}
      maxRows={16}
      validationError="Not JSON"
      onChange={(next) => {
        setText(next)
        try {
          props.write(next.trim() ? JSON.parse(next) : null)
        } catch {
          // Not JSON yet: the reader is still writing it.
        }
      }}
    />
  )
}

/**
 * A boundary, drawn: a thumbnail in a list, and in a row a drawing with its GeoJSON beneath,
 * which is written when the reader may write it. Anything else is not drawn here, and the
 * interface draws it as it always does.
 */
export function shape({ value, column, options, write }: Drawing) {
  if (!isGeometry(value)) return null
  if (options.size !== 'large') return <Shape geometry={value} width={64} height={32} />
  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        {column.label}
      </Text>
      <Shape geometry={value} width={320} height={200} />
      {write && <Written value={value} write={write} label={column.label} />}
    </Stack>
  )
}
