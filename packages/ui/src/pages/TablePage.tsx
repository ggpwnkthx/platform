import { Group, Stack, Switch, Text } from '@mantine/core'
import { forceRowSecurityStatement, rowSecurityStatement, tableOf } from '@platform/core'
import { useParams } from '@tanstack/react-router'
import { nameOf } from '../app/names.ts'
import { propose } from '../change/change.ts'
import { policies, tableGrants } from '../kinds/access.ts'
import { KindTable } from '../kinds/KindTable.tsx'
import { columns, constraints, indexes, triggers } from '../kinds/model.ts'
import { useSession } from '../session/session.ts'
import { ButtonTo } from '../ui/links.tsx'
import { Empty, Page } from '../ui/Page.tsx'
import { Tabbed } from '../ui/Tabbed.tsx'

/** A table's model: its columns, its keys, who may reach it, and which of its rows. */
export function TablePage() {
  const { schema, table } = useParams({ from: '/schemas/$schema/tables/$table' })
  const signed = useSession()
  const info = tableOf(signed.catalog, schema, table)
  if (!info)
    return (
      <Page title={table}>
        <Empty>There is no such table, or you may not see it.</Empty>
      </Page>
    )
  const where = { schema, table }
  return (
    <Page
      title={nameOf(signed.presentations, schema, table)}
      description={`${schema}.${table}, owned by ${info.owner}.${info.comment ? ` ${info.comment}` : ''}`}
      actions={
        info.can_select && (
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
    >
      <Tabbed
        tabs={[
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
                        statements: [rowSecurityStatement(schema, table, e.currentTarget.checked)],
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
        ]}
      />
    </Page>
  )
}
