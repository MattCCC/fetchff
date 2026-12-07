import { createApiFetcher, fetchf } from 'fetchff';
import type { Endpoint } from 'fetchff';

export interface User {
  id: number;
  name: string;
}

export function getUser(baseURL: string, id: number, token: string) {
  return fetchf<User>(`${baseURL}/users/:id`, {
    urlPathParams: { id },
    params: { details: true },
    onRequest(config) {
      const headers = new Headers(config.headers);
      headers.set('Authorization', `Bearer ${token}`);
      config.headers = headers;
    },
  });
}

export function createUsersApi(baseURL: string) {
  return createApiFetcher<{
    getUser: Endpoint<{ response: User; urlPathParams: { id: number } }>;
    createUser: Endpoint<{ response: User; body: { name: string } }>;
  }>({
    baseURL,
    endpoints: {
      getUser: { url: '/users/:id' },
      createUser: { url: '/users', method: 'POST' },
    },
  });
}

export function getCachedUsers(url: string) {
  return fetchf<User[]>(url, {
    cacheTime: 60, // Seconds: retain cached data for one minute.
    staleTime: 30, // Seconds: serve fresh data for thirty seconds.
    dedupeTime: 1000, // Milliseconds: share identical requests for one second.
  });
}

export function getUsersWithRetry(url: string) {
  return fetchf<User[]>(url, {
    retry: { retries: 2, delay: 100, backoff: 2, maxDelay: 1000 },
  });
}

export function getOptionalUser(url: string) {
  return fetchf<User>(url, { strategy: 'softFail' });
}

export function getUsersOrEmpty(url: string) {
  return fetchf<User[]>(url, {
    strategy: 'defaultResponse',
    defaultResponse: [],
  });
}

export function getCancellableUser(url: string, signal: AbortSignal) {
  return fetchf<User>(url, { signal, rejectCancelled: true });
}

export function getText(url: string) {
  return fetchf<string>(url, { responseType: 'text' });
}

export function pollJob(url: string) {
  return fetchf<{ done: boolean }>(url, {
    pollingInterval: 100,
    maxPollingAttempts: 3,
    shouldStopPolling: (response) => response.data.done,
  });
}
