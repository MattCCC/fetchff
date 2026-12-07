import { main as basic } from '../../docs/examples/example-basic';
import { main as headers } from '../../docs/examples/example-custom-headers';
import { main as typed } from '../../docs/examples/example-typescript';
import { fetchUserAndCreatePost } from '../../docs/examples/example-request-chaining';
import { sendMessage as reject } from '../../docs/examples/example-error-strategy-reject';
import { sendMessage as softFail } from '../../docs/examples/example-error-strategy-softFail';
import { sendMessage as fallback } from '../../docs/examples/example-error-strategy-defaultResponse';
import { sendMessage as silent } from '../../docs/examples/example-error-strategy-silent';
import {
  createUsersApi,
  getCachedUsers,
  getCancellableUser,
  getOptionalUser,
  getText,
  getUser,
  getUsersOrEmpty,
  getUsersWithRetry,
  pollJob,
} from '../../docs/examples/example-agent-recipes';
import { pruneCache } from '../../src/cache-manager';
import { clearAllTimeouts } from '../../src/timeout-wheel';

const user = { id: 1, name: 'Ada' };
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('published documentation examples', () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => json(user));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    pruneCache();
    clearAllTimeouts();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('runs the basic repository example', async () => {
    await basic();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://example.com/api/user-details/2',
      'https://example.com/api/books/all',
    ]);
    expect(console.log).toHaveBeenCalledWith('User:', user);
  });

  it('sends the custom header example', async () => {
    await headers();
    expect(
      new Headers(fetchMock.mock.calls[0][1].headers).get('authorization'),
    ).toBe('Bearer YOUR_TOKEN');
  });

  it('runs typed endpoint calls with path and query parameters', async () => {
    await typed();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://example.com/api/books/1?newBook=true',
      'https://example.com/api/books?category=fiction',
    ]);
  });

  it('chains a query and a JSON mutation', async () => {
    await fetchUserAndCreatePost(1, { title: 'Post', content: 'Hello' });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://example.com/api/user?userId=1',
    );
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      title: 'Post',
      content: 'Hello',
      userId: 1,
    });
  });

  it.each([reject, softFail, fallback])(
    'handles errors in %p',
    async (example) => {
      fetchMock.mockImplementation(async () =>
        json({ message: 'Unavailable' }, 503),
      );
      await expect(example()).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(console.error).toHaveBeenCalled();
      if (example === fallback) {
        expect(console.warn).toHaveBeenCalledWith(
          'Message failed to send, using default response:',
          { status: 'failed', message: 'Default response' },
        );
      }
    },
  );

  it('keeps the silent example pending after reporting an error', async () => {
    fetchMock.mockImplementation(async () => json({}, 503));
    let settled = false;
    void silent().finally(() => {
      settled = true;
    });
    await jest.advanceTimersByTimeAsync(100);
    expect(console.error).toHaveBeenCalled();
    expect(console.log).not.toHaveBeenCalled();
    expect(settled).toBe(false);
  });

  it('reads parsed data and applies an authentication interceptor', async () => {
    const response = await getUser('https://example.com', 1, 'test-token');
    expect(response.data).toEqual(user);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://example.com/users/1?details=true',
    );
    expect(
      new Headers(fetchMock.mock.calls[0][1].headers).get('authorization'),
    ).toBe('Bearer test-token');
  });

  it('uses the typed repository for reads and JSON writes', async () => {
    const api = createUsersApi('https://example.com');
    expect((await api.getUser({ urlPathParams: { id: 1 } })).data).toEqual(
      user,
    );
    expect((await api.createUser({ body: { name: 'Ada' } })).data).toEqual(
      user,
    );
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ name: 'Ada' }),
    });
  });

  it('reuses cached data, then mutates it and refetches', async () => {
    fetchMock.mockImplementation(async () => json([user]));
    const response = await getCachedUsers('https://example.com/users');
    await getCachedUsers('https://example.com/users');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await response.mutate([], { refetch: false });
    expect((await getCachedUsers('https://example.com/users')).data).toEqual(
      [],
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await response.mutate([], { refetch: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a transient HTTP error', async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json([user]));
    const pending = getUsersWithRetry('https://example.com/users');
    await jest.advanceTimersByTimeAsync(1000);
    expect((await pending).data).toEqual([user]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('exposes soft errors and fallback data', async () => {
    fetchMock.mockImplementation(async () => json({ message: 'Missing' }, 404));
    expect(
      (await getOptionalUser('https://example.com/missing')).error?.status,
    ).toBe(404);
    const response = await getUsersOrEmpty('https://example.com/missing');
    expect(response.data).toEqual([]);
    expect(response.error?.status).toBe(404);
  });

  it('rejects explicit cancellation', async () => {
    fetchMock.mockImplementation(async (_url, config) => {
      config.signal.throwIfAborted();
      return json(user);
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      getCancellableUser('https://example.com/user', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reads a text response', async () => {
    fetchMock.mockResolvedValueOnce(new Response('hello'));
    expect((await getText('https://example.com/text')).data).toBe('hello');
  });

  it('stops polling when the job completes', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ done: false }))
      .mockResolvedValueOnce(json({ done: true }));
    const pending = pollJob('https://example.com/job');
    await jest.advanceTimersByTimeAsync(1000);
    expect((await pending).data).toEqual({ done: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
