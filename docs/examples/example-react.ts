import { useFetcher } from 'fetchff/react';
import type { User } from './example-agent-recipes';

// Call this hook from a component. A null URL skips the request.
export function useUser(url: string | null, initialData?: User) {
  return useFetcher<User>(url, {
    initialData,
    staleTime: 60, // Seconds. React enables caching by default.
    refetchOnFocus: true,
  });
}
