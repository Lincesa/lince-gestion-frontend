import { api, API_BASE_URL, apiFetch, getAccessToken } from './client';
import type { Conciliation, MaserCompany, MaserImport } from '@/types/controlAdministrativo.types';

const BASE = '/ocr/control-administrativo';

export function getMaserImports(): Promise<MaserImport[]> {
  return api.get(`${BASE}/maser-imports`);
}

export function uploadMaserImport(company: MaserCompany, file: File): Promise<MaserImport> {
  const body = new FormData();
  body.append('file', file);
  body.append('company', company);
  return apiFetch(`${BASE}/maser-imports`, { method: 'POST', body });
}

function conciliationQuery(month: string, company?: MaserCompany): URLSearchParams {
  const query = new URLSearchParams({ month });
  if (company) query.set('company', company);
  return query;
}

export function getConciliation(month: string, company?: MaserCompany): Promise<Conciliation> {
  return api.get(`${BASE}/conciliacion?${conciliationQuery(month, company)}`);
}

export async function exportConciliation(month: string, company?: MaserCompany): Promise<{ blob: Blob; filename: string }> {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}${BASE}/conciliacion/export?${conciliationQuery(month, company)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = error?.message;
    throw new Error((Array.isArray(message) ? message.join(' · ') : message) || 'No se pudo exportar la conciliación.');
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = disposition.match(/\bfilename="([^"]+)"/i)?.[1] ?? `conciliacion-${month}.xlsx`;
  return { blob: await response.blob(), filename };
}
