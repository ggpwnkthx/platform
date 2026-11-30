import { Grid } from '../kit/Grid.tsx'
import { Privilege } from '../kit/marks.tsx'
import { Note } from '../kit/text.tsx'
import { type RoleReach, useRoleReach } from '../data/privileges.ts'

/**
 * What one role may do with every table: a mark for each privilege, PostgreSQL's own
 * answer, and the row policies that bind the role. A right held through a group or
 * through PUBLIC counts, and the page is not a permission evaluator of its own.
 */
export function RolePrivileges(props: { role: string }) {
  const held = useRoleReach(props.role)
  const rows = held.data ?? []
  return (
    <>
      <Note>
        What PostgreSQL says the role may do with every table of every schema: a right held through
        a group, or through PUBLIC, counts.
      </Note>
      <Grid
        columns={[
          { key: 'table', name: 'Table', cell: (row: RoleReach) => `${row.schema}.${row.table}` },
          {
            key: 'select',
            name: 'SELECT',
            cell: (row: RoleReach) => <Privilege name="SELECT" held={row.select} />,
          },
          {
            key: 'insert',
            name: 'INSERT',
            cell: (row: RoleReach) => <Privilege name="INSERT" held={row.insert} />,
          },
          {
            key: 'update',
            name: 'UPDATE',
            cell: (row: RoleReach) => <Privilege name="UPDATE" held={row.update} />,
          },
          {
            key: 'delete',
            name: 'DELETE',
            cell: (row: RoleReach) => <Privilege name="DELETE" held={row.delete} />,
          },
          {
            key: 'truncate',
            name: 'TRUNCATE',
            cell: (row: RoleReach) => <Privilege name="TRUNCATE" held={row.truncate} />,
          },
          {
            key: 'references',
            name: 'REFERENCES',
            cell: (row: RoleReach) => <Privilege name="REFERENCES" held={row.references} />,
          },
          {
            key: 'trigger',
            name: 'TRIGGER',
            cell: (row: RoleReach) => <Privilege name="TRIGGER" held={row.trigger} />,
          },
          {
            key: 'policies',
            name: 'Row policies',
            cell: (row: RoleReach) => row.policies.join(' · '),
          },
        ]}
        rows={rows}
        getKey={(row) => `${row.schema}.${row.table}`}
      />
      {held.isLoading ? <Note>Reading…</Note> : null}
    </>
  )
}
