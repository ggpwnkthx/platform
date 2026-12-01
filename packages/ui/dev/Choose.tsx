import { Button, Text } from '@mantine/core'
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
    return (listed.data ?? []).map((person) => (
      <Button
        key={person.role}
        variant="default"
        justify="space-between"
        onClick={() => onChoose(person.role)}
        rightSection={
          <Text size="xs" c="dimmed">
            {person.note}
          </Text>
        }
      >
        {person.role}
      </Button>
    ))
  }
