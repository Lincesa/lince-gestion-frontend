import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.fn();
vi.mock('./client', () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  API_BASE_URL: 'http://api.test/api',
  getAccessToken: () => 'tok',
}));

const { kpiTransporteApi } = await import('./kpiTransporte');

describe('kpiTransporteApi', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({});
  });

  it('reads the shared configuration', async () => {
    await kpiTransporteApi.config();
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/config');
  });

  it('saves over the revision that was read', async () => {
    await kpiTransporteApi.guardar({ flota: [] }, 4);
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/config', {
      method: 'PATCH', body: '{"config":{"flota":[]},"revision":4}',
    });
  });
});

describe('kpiTransporteApi month files', () => {
  beforeEach(() => apiFetch.mockReset());

  it('lists the stored files', async () => {
    apiFetch.mockResolvedValue([]);
    await kpiTransporteApi.archivos();
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/archivos');
  });

  it('downloads a stored file with the session token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([7, 8]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const bytes = await kpiTransporteApi.contenido('f-1');
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/api/kpi-transporte/archivos/f-1/contenido', { headers: { Authorization: 'Bearer tok' } });
    expect([...new Uint8Array(bytes)]).toEqual([7, 8]);
    vi.unstubAllGlobals();
  });

  it('uploads in batches of 20 with each name and date, adding up the summary', async () => {
    apiFetch.mockImplementation(async () => ({ archivos: [{ id: 'x' }], resumen: { agregados: 1, reemplazados: 1, repetidos: 1 } }));
    const files = Array.from({ length: 45 }, (_, i) => new File(['a'], `Satelital Camión ${i}.xlsx`, { lastModified: i }));
    const result = await kpiTransporteApi.subirArchivos(files);
    expect(apiFetch).toHaveBeenCalledTimes(3);
    const [path, init] = apiFetch.mock.calls[0] as [string, RequestInit];
    expect([path, init.method]).toEqual(['/kpi-transporte/archivos', 'POST']);
    const form = init.body as FormData;
    expect(form.getAll('archivos')).toHaveLength(20);
    expect(JSON.parse(String(form.get('meta')))[0]).toEqual({ nombre: 'Satelital Camión 0.xlsx', lastModified: 0 });
    expect((apiFetch.mock.calls[2][1] as RequestInit & { body: FormData }).body.getAll('archivos')).toHaveLength(5);
    expect(result).toEqual({ archivos: [{ id: 'x' }], resumen: { agregados: 3, reemplazados: 3, repetidos: 3 } });
  });

  it('removes a stored file', async () => {
    apiFetch.mockResolvedValue([]);
    await kpiTransporteApi.eliminarArchivo('f-1');
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/archivos/f-1', { method: 'DELETE' });
  });
});

describe('kpiTransporteApi receipts', () => {
  beforeEach(() => apiFetch.mockReset());

  it('reads a stored receipt', async () => {
    apiFetch.mockResolvedValue({});
    await kpiTransporteApi.adjunto('adj_1_a');
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/adjuntos/adj_1_a');
  });

  it('stores a receipt as a file with its name and type', async () => {
    apiFetch.mockResolvedValue({});
    await kpiTransporteApi.guardarAdjunto('adj_1_a', { nombre: 'ticket.jpg', tipo: 'image/jpeg', data: 'data:image/jpeg;base64,' + btoa('abc') });
    const [path, init] = apiFetch.mock.calls[0] as [string, RequestInit & { body: FormData }];
    expect([path, init.method]).toEqual(['/kpi-transporte/adjuntos/adj_1_a', 'POST']);
    expect([init.body.get('nombre'), init.body.get('tipo')]).toEqual(['ticket.jpg', 'image/jpeg']);
    expect(await (init.body.get('archivo') as Blob).text()).toBe('abc');
  });

  it('removes a receipt', async () => {
    apiFetch.mockResolvedValue(undefined);
    await kpiTransporteApi.eliminarAdjunto('adj_1_a');
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/adjuntos/adj_1_a', { method: 'DELETE' });
  });
});

describe('kpiTransporteApi app fuel loads', () => {
  beforeEach(() => apiFetch.mockReset());
  it('reads the drivers app fuel loads', async () => {
    apiFetch.mockResolvedValue([]);
    await kpiTransporteApi.cargasApp();
    expect(apiFetch).toHaveBeenLastCalledWith('/kpi-transporte/cargas-app');
  });
});
