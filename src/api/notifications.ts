import { api } from './client';
import type { AppNotification } from '@/types/notification.types';

const BASE = '/notifications';

/** The bell: always the logged-in user's own notices. */
export const notificationsApi = {
  list: () => api.get<AppNotification[]>(BASE),
  unreadCount: () => api.get<{ count: number }>(`${BASE}/unread-count`),
  markRead: (id: string) => api.post<AppNotification>(`${BASE}/${id}/read`, {}),
  markAllRead: () => api.post<{ updated: number }>(`${BASE}/read-all`, {}),
};
