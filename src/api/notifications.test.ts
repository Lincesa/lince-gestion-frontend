import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
vi.mock('./client', () => ({
  api: {
    get: (...args: unknown[]) => get(...args),
    post: (...args: unknown[]) => post(...args),
  },
  API_BASE_URL: 'http://api.test',
  apiFetch: vi.fn(),
  getAccessToken: () => null,
}));

const { notificationsApi } = await import('./notifications');

describe('notifications API', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('lists the current user notices and their unread count', async () => {
    await notificationsApi.list();
    await notificationsApi.unreadCount();
    expect(get).toHaveBeenNthCalledWith(1, '/notifications');
    expect(get).toHaveBeenNthCalledWith(2, '/notifications/unread-count');
  });

  it('marks one or all notices read', async () => {
    await notificationsApi.markRead('n-1');
    await notificationsApi.markAllRead();
    expect(post).toHaveBeenNthCalledWith(1, '/notifications/n-1/read', {});
    expect(post).toHaveBeenNthCalledWith(2, '/notifications/read-all', {});
  });
});
