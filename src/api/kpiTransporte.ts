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

/** A receipt as the report keeps it: the data is a data: URL. */
export interface KpiTransporteAdjunto {
  nombre: string;
  tipo: string;
  data: string;
}

/** A driver's fuel load recorded in the app (Trello #115). */
export interface CargaApp {
  id: string;
  loadedAt: string;
  liters: number;
  /** Null when the driver did not choose the truck. */
  plate: string | null;
  driverName: string | null;
  odometerKm: number | null;
  tankFilled: boolean | null;
  fuelBrand: string | null;
  notFilledReason: string | null;
  placeNote: string | null;
}

const PATH = '/kpi-transporte/config';
const RECEIPTS = '/kpi-transporte/adjuntos';

function dataUrlToBlob(dataUrl: string, tipo: string): Blob {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}
const FILES = '/kpi-transporte/archivos';
/** Matches the API's per-request limit; a year's folder goes in several requests. */
const FILES_PER_REQUEST = 20;

export const kpiTransporteApi = {
  config: () => apiFetch<KpiTransporteConfig>(PATH),

  /** Saves over `revision`; the API answers 409 if someone saved a newer one. */
  guardar: (config: Record<string, unknown>, revision: number) =>
    apiFetch<KpiTransporteConfig>(PATH, { method: 'PATCH', body: JSON.stringify({ config, revision }) }),

  archivos: () => apiFetch<KpiTransporteArchivo[]>(FILES),

  cargasApp: () => apiFetch<CargaApp[]>('/kpi-transporte/cargas-app'),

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

  adjunto: (id: string) => apiFetch<KpiTransporteAdjunto & { id: string }>(`${RECEIPTS}/${encodeURIComponent(id)}`),

  /** Sent as a file: a data URL as JSON would be a third larger and hit the body limit. */
  guardarAdjunto: (id: string, rec: KpiTransporteAdjunto) => {
    const form = new FormData();
    form.append('archivo', dataUrlToBlob(rec.data, rec.tipo), rec.nombre);
    form.append('nombre', rec.nombre);
    form.append('tipo', rec.tipo);
    return apiFetch<{ id: string; nombre: string; tipo: string; size: number }>(`${RECEIPTS}/${encodeURIComponent(id)}`, { method: 'POST', body: form });
  },

  eliminarAdjunto: (id: string) => apiFetch<void>(`${RECEIPTS}/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  eliminarArchivo: (id: string) => apiFetch<KpiTransporteArchivo[]>(`${FILES}/${id}`, { method: 'DELETE' }),
};
