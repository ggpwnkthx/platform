import { describe } from '@platform/core'
import { notifications } from '@mantine/notifications'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { refused, session, type Signed, useSession } from '../session/session.ts'
import { settings } from '../session/settings.ts'

/**
 * Everything the pages read, through TanStack Query. Every key carries the age of the
 * sign-in: after a change, or when another person signs in, everything is read again.
 */
export const queries = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
})

export const useAge = () => useSyncExternalStore(session.subscribe, session.age)

export function useRead<T>(key: readonly unknown[], read: (signed: Signed) => Promise<T>) {
  const signed = useSession()
  const age = useAge()
  return useQuery({
    queryKey: [age, ...key],
    queryFn: async () => {
      try {
        return await read(signed)
      } catch (error) {
        refused(error)
        throw error
      }
    },
  })
}

/** After a change: the catalog when the model changed, and every read in any case. */
export async function changed(model: boolean) {
  if (model) await session.refresh()
  await queries.invalidateQueries()
}

export const tell = (message: string) => notifications.show({ message, color: 'teal' })
export const told = (error: unknown) =>
  notifications.show({ title: 'PostgreSQL refused', message: describe(error).title, color: 'red' })

// A setting PostgreSQL would not keep is told as any refusal is: the choice stays for the visit.
settings.onRefused(told)
