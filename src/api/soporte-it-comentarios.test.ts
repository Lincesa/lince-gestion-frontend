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

const { soporteItApi } = await import('./soporte-it');

describe('incident comments API', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('lists the comments of an incident', async () => {
    await soporteItApi.getComentarios('inc-1');
    expect(get).toHaveBeenCalledWith('/soporte-it/incidentes/inc-1/comentarios');
  });

  it('posts a comment with only its text', async () => {
    await soporteItApi.createComentario('inc-1', 'No enciende');
    expect(post).toHaveBeenCalledWith('/soporte-it/incidentes/inc-1/comentarios', { texto: 'No enciende' });
  });
});
