import { apiFetch } from './client';

export interface KpiTransporteConfig {
  /** The report's own configuration; null until someone saves it for the first time. */
  config: Record<string, unknown> | null;
  revision: number;
  updatedAt: string | null;
  updatedByName: string | null;
}

const PATH = '/kpi-transporte/config';

export const kpiTransporteApi = {
  config: () => apiFetch<KpiTransporteConfig>(PATH),

  /** Saves over `revision`; the API answers 409 if someone saved a newer one. */
  guardar: (config: Record<string, unknown>, revision: number) =>
    apiFetch<KpiTransporteConfig>(PATH, { method: 'PATCH', body: JSON.stringify({ config, revision }) }),
};
