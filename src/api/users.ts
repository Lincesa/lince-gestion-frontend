import { api } from './client';
import type { UserDto, CreateUserPayload, UpdateUserPayload, UsersListParams } from '@/types/user.types';
import type { PaginatedResponse } from '@/types/common.types';
import type { UserModules } from '@/types';

export const usersApi = {
  list(params: UsersListParams = {}): Promise<PaginatedResponse<UserDto>> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.profile) query.set('profile', params.profile);

    const qs = query.toString();
    return api.get<PaginatedResponse<UserDto>>(`/users${qs ? `?${qs}` : ''}`);
  },

  /** Every user matching the filters: walks all pages of 100, the backend's maximum page size. */
  async listAll(params: Omit<UsersListParams, 'page' | 'limit'> = {}): Promise<UserDto[]> {
    const users: UserDto[] = [];
    for (let page = 1; ; page++) {
      const res = await usersApi.list({ ...params, page, limit: 100 });
      users.push(...res.data);
      if (page >= res.totalPages || res.data.length === 0) return users;
    }
  },

  get(id: string): Promise<UserDto> {
    return api.get<UserDto>(`/users/${id}`);
  },

  create(payload: CreateUserPayload): Promise<UserDto> {
    return api.post<UserDto>('/users', payload);
  },

  update(id: string, payload: UpdateUserPayload): Promise<UserDto> {
    return api.patch<UserDto>(`/users/${id}`, payload);
  },

  updateModules(id: string, modules: UserModules): Promise<UserDto> {
    return api.patch<UserDto>(`/users/${id}/modules`, { modules });
  },

  resetPassword(id: string, newPassword: string): Promise<void> {
    return api.patch<void>(`/users/${id}/reset-password`, { newPassword });
  },

  delete(id: string): Promise<void> {
    return api.delete<void>(`/users/${id}`);
  },
};
