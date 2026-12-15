import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('./client', () => ({
  api: { get: (...args: unknown[]) => get(...args) },
  apiFetch: (...args: unknown[]) => get(...args),
  API_BASE_URL: 'http://api.test',
  getAccessToken: () => null,
}));

const { usersApi } = await import('./users');

const page = (n: number, totalPages: number, ids: string[]) => ({
  data: ids.map((id) => ({ id })), total: 0, page: n, limit: 100, totalPages,
});

describe('usersApi.listAll', () => {
  beforeEach(() => get.mockReset());

  it('walks every page of 100 (the backend maximum) with the given profile', async () => {
    get
      .mockResolvedValueOnce(page(1, 3, ['a', 'b']))
      .mockResolvedValueOnce(page(2, 3, ['c']))
      .mockResolvedValueOnce(page(3, 3, ['d']));
    const users = await usersApi.listAll({ profile: 'STAFF' as never });
    expect(users.map((u) => u.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(get).toHaveBeenCalledTimes(3);
    for (const [i, call] of get.mock.calls.entries()) {
      expect(String(call[0])).toContain('profile=STAFF');
      expect(String(call[0])).toContain('limit=100');
      expect(String(call[0])).toContain(`page=${i + 1}`);
    }
  });

  it('stops after one request when there is a single page', async () => {
    get.mockResolvedValueOnce(page(1, 1, ['a']));
    await usersApi.listAll({ profile: 'STAFF' as never });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
