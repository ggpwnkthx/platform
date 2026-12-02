import { NavLink } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'

export interface Person {
  role: string
  note: string
}

/** The dev mode's sign-in: a button for each person PostgreSQL would let sign in. */
export const choose =
  (people: () => Promise<Person[]>) =>
  ({ onChoose }: { onChoose: (role: string) => void }) => {
    const listed = useQuery({ queryKey: ['people'], queryFn: people })
    // The groups a person is in can be a long list: it wraps under the address.
    return (listed.data ?? []).map((person) => (
      <NavLink
        key={person.role}
        component="button"
        label={person.role}
        description={person.note}
        onClick={() => onChoose(person.role)}
      />
    ))
  }
