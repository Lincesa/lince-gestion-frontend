import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './client';

function respond(status: number, body: string | null) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
}

describe('apiFetch response body', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('resolves undefined on a 200 with an empty body (e.g. DELETE returning void)', async () => {
    respond(200, '');
    await expect(apiFetch('/soporte-it/equipos/eq-1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('still parses a JSON body', async () => {
    respond(200, JSON.stringify({ id: 'eq-1' }));
    await expect(apiFetch('/soporte-it/equipos/eq-1')).resolves.toEqual({ id: 'eq-1' });
  });

  it('still resolves undefined on 204', async () => {
    respond(204, null);
    await expect(apiFetch('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('still throws the backend message on an error, joined when it is a list', async () => {
    respond(404, JSON.stringify({ message: 'Equipo eq-1 no encontrado' }));
    await expect(apiFetch('/x', { method: 'DELETE' })).rejects.toThrow('Equipo eq-1 no encontrado');
    respond(400, JSON.stringify({ message: ['a', 'b'] }));
    await expect(apiFetch('/x', { method: 'POST' })).rejects.toThrow('a · b');
  });

  it('still throws "Error desconocido" on an error with an empty body', async () => {
    respond(500, '');
    await expect(apiFetch('/x')).rejects.toThrow('Error desconocido');
  });
});
