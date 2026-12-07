/** @jest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { useUser } from '../../docs/examples/example-react';
import { pruneCache } from '../../src/cache-manager';
import { clearAllTimeouts } from '../../src/timeout-wheel';

describe('published React example', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    pruneCache();
    clearAllTimeouts();
    globalThis.fetch = originalFetch;
  });

  it('skips a null URL', () => {
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock;
    const { result } = renderHook(() => useUser(null));
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses initial data and refreshes it on demand', async () => {
    const initialData = { id: 1, name: 'Ada' };
    const refreshedData = { id: 1, name: 'Grace' };
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      data: refreshedData,
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const { result } = renderHook(() => useUser('/users/1', initialData));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(initialData);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.data).toEqual(refreshedData);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
