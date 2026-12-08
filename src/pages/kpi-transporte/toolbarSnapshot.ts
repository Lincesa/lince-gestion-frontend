import type { KpiTransporteArchivo } from '@/api/kpiTransporte';
import type { AppLoadsForm } from './appLoadsForm';

/**
 * Trello #117: what the page shows inside the report's own header (status and
 * stored files), decided here and drawn by the bridge with the report's styles so
 * the section does not look like an app inside the app.
 */
export interface ToolbarInput {
  estado: { tipo: 'info' | 'guardando' | 'error'; texto: string; reintentable?: boolean } | null;
  puedeEditar: boolean;
  archivos: KpiTransporteArchivo[];
  avisoArchivos: { tipo: 'info' | 'error'; texto: string } | null;
  cargasApp: AppLoadsForm | null;
}

export type ToolbarAction = 'reintentar' | 'recargar';

export interface ToolbarSnapshot {
  estado: { texto: string; tipo: 'info' | 'guardando' | 'error'; acciones: ToolbarAction[] } | null;
  archivosTitulo: string;
  /** Marks the button when something needs attention. */
  alerta: boolean;
  avisos: { tipo: 'info' | 'error'; texto: string }[];
  sinCamion: string[];
  archivos: { id: string; nombre: string; detalle: string; quitable: boolean }[];
  /** Text shown when there are no stored files. */
  vacio: string | null;
}

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function buildToolbarSnapshot(input: ToolbarInput): ToolbarSnapshot {
  const { estado, puedeEditar, archivos, avisoArchivos, cargasApp } = input;
  const acciones: ToolbarAction[] = estado?.tipo === 'error' && puedeEditar
    ? (estado.reintentable ? ['reintentar', 'recargar'] : ['recargar'])
    : [];
  const avisos: ToolbarSnapshot['avisos'] = [];
  if (avisoArchivos) avisos.push(avisoArchivos);
  if (cargasApp) {
    avisos.push({
      tipo: 'info',
      texto: `Cargas de combustible de la app: ${cargasApp.incluidas} sumadas al reporte`
        + (cargasApp.repetidas ? `, ${cargasApp.repetidas} ya estaban en el Google Form` : '') + '.',
    });
  }
  const sinCamion = (cargasApp?.sinCamion ?? []).map((c) =>
    `${new Date(c.loadedAt).toLocaleString('es-AR')} · ${c.driverName ?? 'chofer sin nombre'} · ${c.liters} L`);
  return {
    estado: estado ? { texto: estado.texto, tipo: estado.tipo, acciones } : null,
    archivosTitulo: `Archivos guardados (${archivos.length})`,
    alerta: estado?.tipo === 'error' || avisoArchivos?.tipo === 'error' || sinCamion.length > 0,
    avisos,
    sinCamion,
    archivos: archivos.map((a) => ({
      id: a.id,
      nombre: a.fileName,
      detalle: `${size(a.size)} · ${a.uploadedByName ?? '—'} · ${new Date(a.createdAt).toLocaleDateString('es-AR')}`,
      quitable: puedeEditar,
    })),
    vacio: archivos.length ? null : 'Todavía no hay archivos guardados.'
      + (puedeEditar ? ' Cargalos en el reporte (carpeta Inputs o arrastrándolos) y quedan guardados para todos.' : ''),
  };
}
