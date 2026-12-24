import { api, API_BASE_URL, apiFetch, getAccessToken } from './client';
import type {
  CloseRow, Conciliation, FaltanteJustification, FaltanteKind, FaltanteReason, MaserCompany, MaserImport, MonthClose,
  MonthClosedInfo, PendingReason,
} from '@/types/controlAdministrativo.types';

const BASE = '/ocr/control-administrativo';
const CIERRE = `${BASE}/cierre`;

export function getMaserImports(): Promise<MaserImport[]> {
  return api.get(`${BASE}/maser-imports`);
}

export function uploadMaserImport(company: MaserCompany, file: File): Promise<MaserImport> {
  const body = new FormData();
  body.append('file', file);
  body.append('company', company);
  return apiFetch(`${BASE}/maser-imports`, { method: 'POST', body });
}

function monthQuery(month: string, company?: MaserCompany): URLSearchParams {
  const query = new URLSearchParams({ month });
  if (company) query.set('company', company);
  return query;
}

export function getConciliation(month: string, company?: MaserCompany): Promise<Conciliation> {
  return api.get(`${BASE}/conciliacion?${monthQuery(month, company)}`);
}

export function setFaltanteJustification(
  month: string, kind: FaltanteKind, faltante: string, reason: FaltanteReason | null, comment?: string,
): Promise<FaltanteJustification | null> {
  return api.put(`${BASE}/conciliacion/justification`, { month, kind, key: faltante, reason, comment });
}

export function getMonthClose(month: string, company?: MaserCompany): Promise<MonthClose> {
  return api.get(`${CIERRE}?${monthQuery(month, company)}`);
}

export function setMonthCloseReceived(month: string, keys: string[], received: boolean): Promise<{ updated: number }> {
  return api.put(`${CIERRE}/received`, { month, keys, received });
}

export function setMonthClosePending(month: string, key: string, reason: PendingReason | null, note?: string): Promise<CloseRow> {
  return api.put(`${CIERRE}/pending`, { month, key, reason, note });
}

export function closeMonth(month: string): Promise<MonthClosedInfo> {
  return api.post(`${CIERRE}/close`, { month });
}

export function reopenMonth(month: string): Promise<void> {
  return api.post(`${CIERRE}/reopen`, { month });
}

export function exportConciliation(month: string, company?: MaserCompany): Promise<{ blob: Blob; filename: string }> {
  return exportSheet(`${BASE}/conciliacion/export?${monthQuery(month, company)}`, `conciliacion-${month}.xlsx`,
    'No se pudo exportar la conciliación.');
}

export function exportMonthClose(month: string, company?: MaserCompany): Promise<{ blob: Blob; filename: string }> {
  return exportSheet(`${CIERRE}/export?${monthQuery(month, company)}`, `cierre-${month}.xlsx`,
    'No se pudo exportar el cierre de mes.');
}

async function exportSheet(path: string, fallbackFilename: string, fallbackError: string) {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = error?.message;
    throw new Error((Array.isArray(message) ? message.join(' · ') : message) || fallbackError);
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = disposition.match(/\bfilename="([^"]+)"/i)?.[1] ?? fallbackFilename;
  return { blob: await response.blob(), filename };
}
