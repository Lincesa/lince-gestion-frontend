import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.fn();
vi.mock('./client', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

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
