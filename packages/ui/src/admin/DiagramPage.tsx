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
  { title: string; name: string; columns: { name: string; type: string; key: boolean }[] },
  'table'
>

function TableCard({ data }: NodeProps<TableNode>) {
  return (
    <Card withBorder padding="xs" w={240} shadow="xs">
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
    const relations = catalog.relations.filter(
      (r) => r.schema === schema && r.target_schema === schema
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
          key: relations.some((r) => r.table === t.name && r.column === c.name),
        }))
      graph.setNode(t.name, { width: 240, height: 44 + columns.length * 18 })
      return {
        id: t.name,
        type: 'table',
        position: { x: 0, y: 0 },
        data: { title: nameOf(presentations, schema, t.name), name: t.name, columns },
      }
    })
    const edges: Edge[] = relations.map((r) => {
      graph.setEdge(r.table, r.target_table)
      return {
        id: `${r.table}.${r.column}`,
        source: r.table,
        target: r.target_table,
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
          Each arrow is a foreign key. Open a table to change it, or go back to{' '}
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
          onNodeDoubleClick={(_e, node) =>
            void navigate({
              to: '/admin/schemas/$schema',
              params: { schema },
              search: { table: node.id },
            })
          }
          aria-label={`Diagram of ${schema}`}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </DiagramArea>
    </Page>
  )
}
