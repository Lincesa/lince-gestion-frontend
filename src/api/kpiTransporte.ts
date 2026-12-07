import { apiFetch, API_BASE_URL, getAccessToken } from './client';

export interface KpiTransporteConfig {
  /** The report's own configuration; null until someone saves it for the first time. */
  config: Record<string, unknown> | null;
  revision: number;
  updatedAt: string | null;
  updatedByName: string | null;
}

/** A month input file (YPF en Ruta, satelital, drivers' form) stored for everyone. */
export interface KpiTransporteArchivo {
  id: string;
  fileName: string;
  size: number;
  lastModified: number | null;
  uploadedByName: string | null;
  createdAt: string;
}

export interface ResumenSubida {
  agregados: number;
  reemplazados: number;
  repetidos: number;
}

const PATH = '/kpi-transporte/config';
const FILES = '/kpi-transporte/archivos';
/** Matches the API's per-request limit; a year's folder goes in several requests. */
const FILES_PER_REQUEST = 20;

export const kpiTransporteApi = {
  config: () => apiFetch<KpiTransporteConfig>(PATH),

  /** Saves over `revision`; the API answers 409 if someone saved a newer one. */
  guardar: (config: Record<string, unknown>, revision: number) =>
    apiFetch<KpiTransporteConfig>(PATH, { method: 'PATCH', body: JSON.stringify({ config, revision }) }),

  archivos: () => apiFetch<KpiTransporteArchivo[]>(FILES),

  contenido: async (id: string): Promise<ArrayBuffer> => {
    const res = await fetch(`${API_BASE_URL}${FILES}/${id}/contenido`, {
      headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
    });
    if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status}).`);
    return res.arrayBuffer();
  },

  /** Uploads in batches; names and dates travel apart because multipart loses accents. */
  subirArchivos: async (files: File[]) => {
    const resumen: ResumenSubida = { agregados: 0, reemplazados: 0, repetidos: 0 };
    let archivos: KpiTransporteArchivo[] = [];
    for (let i = 0; i < files.length; i += FILES_PER_REQUEST) {
      const batch = files.slice(i, i + FILES_PER_REQUEST);
      const form = new FormData();
      for (const f of batch) form.append('archivos', f, f.name);
      form.append('meta', JSON.stringify(batch.map((f) => ({ nombre: f.name, lastModified: f.lastModified }))));
      const result = await apiFetch<{ archivos: KpiTransporteArchivo[]; resumen: ResumenSubida }>(FILES, { method: 'POST', body: form });
      archivos = result.archivos;
      resumen.agregados += result.resumen.agregados;
      resumen.reemplazados += result.resumen.reemplazados;
      resumen.repetidos += result.resumen.repetidos;
    }
    return { archivos, resumen };
  },

  eliminarArchivo: (id: string) => apiFetch<KpiTransporteArchivo[]>(`${FILES}/${id}`, { method: 'DELETE' }),
};
