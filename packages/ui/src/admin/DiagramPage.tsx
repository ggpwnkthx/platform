import { Loader } from '@mantine/core'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { nameOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { Diagram } from '../ui/diagram/Diagram.tsx'
import { type DiagramLayout, layoutOf } from '../ui/diagram/layout.ts'
import { diagramOf } from '../ui/diagram/model.ts'
import { DiagramArea } from '../ui/Frame.tsx'
import { Page } from '../ui/Page.tsx'

/** A schema's tables and the keys between them, laid out by ELK and drawn with React Flow. */
export function DiagramPage() {
  const { schema } = useParams({ from: '/admin/schemas/$schema/diagram' })
  const { catalog, presentations } = useSession()
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState<string[]>([])
  const model = useMemo(
    () =>
      diagramOf(catalog, schema, (other, table) => nameOf(presentations, other, table), expanded),
    [catalog, presentations, schema, expanded]
  )
  const [layout, setLayout] = useState<DiagramLayout | null>(null)
  useEffect(() => {
    let live = true
    setLayout(null)
    layoutOf(model).then((laid) => {
      if (live) setLayout(laid)
    })
    return () => {
      live = false
    }
  }, [model])
  return (
    <Page
      title={`Diagram of ${nameOf(presentations, schema)}`}
      description={
        <>
          Each arrow is a foreign key, from the column that holds it to the column it points at.
          Double-click a table to open it.
        </>
      }
    >
      <DiagramArea>
        {layout ? (
          <Diagram
            model={model}
            layout={layout}
            onOpen={(table) =>
              navigate({
                to: '/admin/schemas/$schema',
                params: { schema },
                search: { table: table.id },
              })
            }
            onFold={(table) =>
              setExpanded((list) =>
                list.includes(table.name)
                  ? list.filter((name) => name !== table.name)
                  : [...list, table.name]
              )
            }
          />
        ) : (
          <Loader size="sm" />
        )}
      </DiagramArea>
    </Page>
  )
}
