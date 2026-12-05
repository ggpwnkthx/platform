import { Group, Stack, Switch, Text } from '@mantine/core'
import { forceRowSecurityStatement, rowSecurityStatement, tableOf } from '@platform/core'
import { nameOf } from '../app/names.ts'
import { propose } from '../change/change.ts'
import { columns } from '../kinds/columns.ts'
import { constraints } from '../kinds/constraints.ts'
import { tableGrants } from '../kinds/grants.ts'
import { indexes } from '../kinds/indexes.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { policies } from '../kinds/policies.ts'
import { triggers } from '../kinds/triggers.ts'
import { useSession } from '../session/session.ts'
import { Layered } from '../ui/Layered.tsx'
import { ButtonTo } from '../ui/links.tsx'

/** A table's model over its schema: its columns, its keys, who may reach it, and which rows. */
export function TableDrawer(props: {
  schema: string
  table: string
  part?: string
  onClose: () => void
}) {
  const { schema, table } = props
  const signed = useSession()
  const info = tableOf(signed.catalog, schema, table)
  const where = { schema, table }
  return (
    <Layered
      title={info ? nameOf(signed.presentations, schema, table) : table}
      onClose={props.onClose}
      tab={props.part}
      description={
        info
          ? `${schema}.${table}, owned by ${info.owner}.${info.comment ? ` ${info.comment}` : ''}`
          : 'There is no such table, or you may not see it.'
      }
      actions={
        info?.can_select && (
          <ButtonTo
            to="/data/$schema/$table"
            params={{ schema, table }}
            size="xs"
            variant="default"
          >
            Rows
          </ButtonTo>
        )
      }
      tabs={
        !info
          ? []
          : [
              {
                value: 'columns',
                label: 'Columns',
                content: () => <KindTable kind={columns} where={where} />,
              },
              {
                value: 'constraints',
                label: 'Constraints',
                content: () => <KindTable kind={constraints} where={where} />,
              },
              {
                value: 'indexes',
                label: 'Indexes',
                content: () => <KindTable kind={indexes} where={where} />,
              },
              {
                value: 'privileges',
                label: 'Privileges',
                content: () => <KindTable kind={tableGrants} where={where} />,
              },
              {
                value: 'policies',
                label: 'Row security',
                content: () => (
                  <Stack gap="lg">
                    <Group>
                      <Switch
                        label="Row security on"
                        checked={info.rls}
                        disabled={!info.can_alter}
                        onChange={(e) =>
                          propose({
                            title: `Row security on ${table}`,
                            statements: [
                              rowSecurityStatement(schema, table, e.currentTarget.checked),
                            ],
                            model: true,
                          })
                        }
                      />
                      <Switch
                        label="The owner is held to it too"
                        checked={info.force_rls}
                        disabled={!info.can_alter}
                        onChange={(e) =>
                          propose({
                            title: `Row security for the owner of ${table}`,
                            statements: [
                              forceRowSecurityStatement(schema, table, e.currentTarget.checked),
                            ],
                            model: true,
                          })
                        }
                      />
                    </Group>
                    {!info.rls && (
                      <Text size="sm" c="orange">
                        With row security off, a grant reaches every row.
                      </Text>
                    )}
                    <KindTable kind={policies} where={where} />
                  </Stack>
                ),
              },
              {
                value: 'triggers',
                label: 'Triggers',
                content: () => <KindTable kind={triggers} where={where} />,
              },
            ]
      }
    />
  )
}
