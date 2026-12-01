import dagre from '@dagrejs/dagre'
import { Card, Stack, Text } from '@mantine/core'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import {
  Background,
  Controls,
  type Edge,
  Handle,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react'
import { useMemo } from 'react'
import { nameOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { DiagramArea } from '../ui/Frame.tsx'
import { Page } from '../ui/Page.tsx'

type TableNode = Node<
  {
    title: string
    name: string
    columns: { name: string; type: string; key: boolean }[]
    /** The table is in another schema: the key that reaches it goes there. */
    elsewhere?: boolean
  },
  'table'
>

function TableCard({ data }: NodeProps<TableNode>) {
  return (
    <Card
      withBorder
      padding="xs"
      w={240}
      shadow="xs"
      variant={data.elsewhere ? 'outline' : 'filled'}
    >
      <Handle type="target" position={Position.Left} />
      <Text fw={600} size="sm">
        {data.title}
      </Text>
      <Text size="xs" c="dimmed" mb={4}>
        {data.name}
      </Text>
      <Stack gap={0}>
        {data.columns.map((c) => (
          <Text key={c.name} size="xs" ff="monospace" c={c.key ? 'indigo' : undefined}>
            {c.name}{' '}
            <Text span c="dimmed" size="xs">
              {c.type}
            </Text>
          </Text>
        ))}
      </Stack>
      <Handle type="source" position={Position.Right} />
    </Card>
  )
}
const nodeTypes = { table: TableCard }
const system = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'version'])

/** A schema's tables and the keys between them, laid out by dagre. */
export function DiagramPage() {
  const { schema } = useParams({ from: '/admin/schemas/$schema/diagram' })
  const { catalog, presentations } = useSession()
  const navigate = useNavigate()
  const { nodes, edges } = useMemo(() => {
    const tables = catalog.tables.filter((t) => t.schema === schema && t.kind === 'r')
    // Every key this schema holds, and every key that reaches it from elsewhere. A schema
    // that points at another schema's table is drawn with that table beside it, so the
    // boundary is visible rather than missing.
    const relations = catalog.relations.filter(
      (r) => r.schema === schema || r.target_schema === schema
    )
    const elsewhere = new Set(
      relations
        .filter((r) => r.schema !== schema || r.target_schema !== schema)
        .flatMap((r) =>
          r.schema === schema
            ? [`${r.target_schema}.${r.target_table}`]
            : [`${r.schema}.${r.table}`]
        )
    )
    const graph = new dagre.graphlib.Graph()
      .setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 })
      .setDefaultEdgeLabel(() => ({}))
    const nodes: TableNode[] = tables.map((t) => {
      const columns = catalog.columns
        .filter((c) => c.schema === schema && c.table === t.name && !system.has(c.name))
        .map((c) => ({
          name: c.name,
          type: c.type,
          key: relations.some(
            (r) => r.schema === schema && r.table === t.name && r.column === c.name
          ),
        }))
      graph.setNode(t.name, { width: 240, height: 44 + columns.length * 18 })
      return {
        id: t.name,
        type: 'table',
        position: { x: 0, y: 0 },
        data: { title: nameOf(presentations, schema, t.name), name: t.name, columns },
      }
    })
    const idOf = (r: {
      schema: string
      table: string
      target_schema: string
      target_table: string
    }) => (r.schema === schema ? r.table : `${r.schema}.${r.table}`)
    const targetOf = (r: {
      schema: string
      table: string
      target_schema: string
      target_table: string
    }) => (r.target_schema === schema ? r.target_table : `${r.target_schema}.${r.target_table}`)
    for (const id of elsewhere) {
      const [other, table] = id.split('.')
      graph.setNode(id, { width: 240, height: 44 })
      nodes.push({
        id,
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          title: nameOf(presentations, other ?? '', table ?? ''),
          name: id,
          columns: [],
          elsewhere: true,
        },
      })
    }
    const edges: Edge[] = relations.map((r) => {
      const source = idOf(r)
      const target = targetOf(r)
      graph.setEdge(source, target)
      return {
        id: `${source}.${r.column}`,
        source,
        target,
        label: r.column,
        animated: false,
      }
    })
    dagre.layout(graph)
    for (const node of nodes) {
      const at = graph.node(node.id)
      node.position = { x: at.x - at.width / 2, y: at.y - at.height / 2 }
    }
    return { nodes, edges }
  }, [catalog, presentations, schema])
  return (
    <Page
      title={`Diagram of ${nameOf(presentations, schema)}`}
      description={
        <>
          Each arrow is a foreign key. A table with no columns is in another schema: the key reaches
          across the boundary to it. Open a table to change it, or go back to{' '}
          <Link to="/admin/schemas/$schema" params={{ schema }}>
            the schema
          </Link>
          .
        </>
      }
    >
      <DiagramArea>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          minZoom={0.1}
          nodesConnectable={false}
          onNodeDoubleClick={(_e, node) => {
            // A table in another schema is shown here, but it is administered there.
            if (node.data.elsewhere) return
            void navigate({
              to: '/admin/schemas/$schema',
              params: { schema },
              search: { table: node.id },
            })
          }}
          aria-label={`Diagram of ${schema}`}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </DiagramArea>
    </Page>
  )
}
