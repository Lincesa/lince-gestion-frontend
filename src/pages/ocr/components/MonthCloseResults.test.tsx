import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '@/api/client';
import { closeMonth, exportMonthClose, getMonthClose, reopenMonth, setMonthClosePending, setMonthCloseReceived } from '@/api/controlAdministrativo';
import type { CloseRow, MonthClose } from '@/types/controlAdministrativo.types';
import { MonthCloseResults } from './MonthCloseResults';

const actor = { id: 'user-1', name: null, email: 'admin@example.test' };
const at = '2026-11-19T15:00:00';
const row: CloseRow = {
  key: 'LINCE:8-100', company: 'LINCE', date: '2026-11-17', zone: 'Sur', client: 'Cliente de prueba',
  invoice: 'FAC-10', remitoRaw: '8-100', annulled: false, documentId: 'doc-1', photo: true,
  signature: true, clarification: false, dni: true, received: { at, by: actor }, pending: null, state: 'LISTO',
};
const states = [
  ['LISTO', 'Listo', {}],
  ['PENDIENTE', 'Pendiente', { received: null, pending: { reason: 'FALTANTE', note: 'Consultar', at } }],
  ['SIN_FOTO', 'Sin foto', { documentId: null, photo: false, signature: false, received: null }],
  ['SIN_FIRMA', 'Sin firma', { signature: false, received: null }],
  ['SIN_RECIBIR', 'Sin recibir', { received: null }],
  ['ANULADO', 'Anulado', { annulled: true, documentId: null, photo: false, signature: false, received: null }],
] as const;
const response: MonthClose = {
  month: '2026-11', closed: null, blocking: 4,
  counters: { maser: 6, annulled: 1, withPhoto: 4, received: 1, pending: 1, withoutSignature: 2, withoutClarificationOrDni: 4, ready: 1, progress: 20 },
  rows: states.map(([state, , overrides], i) => ({ ...row, ...overrides, key: `LINCE:8-${100 + i}`, remitoRaw: `8-${100 + i}`, state })),
};
const actions = { onReceived: vi.fn(), onPending: vi.fn(), onClose: vi.fn(), onReopen: vi.fn() };
const render = (result = response, canManage = true) => renderToStaticMarkup(
  <MonthCloseResults result={result} writeActions={canManage ? actions : undefined} onExport={vi.fn()} />,
);

afterEach(() => vi.unstubAllGlobals());

describe('Cierre de mes', () => {
  it('renders KPIs, all server states and photo links from the response, and blocks closing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(response)));
    const html = render(await getMonthClose('2026-11'));
    for (const [label, count] of [
      ['MASER total', 6], ['Anulados', 1], ['SUBIDOS EN EL MES', 4], ['RECIBIDOS EN OFICINA', 1], ['PENDIENTES', 1],
      ['SIN FIRMA · BLOQUEA EL CIERRE', 2], ['SIN ACLARACIÓN O DNI', 4], ['Listos para cierre', 1],
    ]) {
      expect(html).toMatch(new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>${count}</dd>`));
    }
    expect(html).toContain('No bloquea el cierre');
    expect(html).toContain('Avance del cierre');
    expect(html).toMatch(/<progress[^>]*value="20"/);
    expect(html).toContain('Mes abierto');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cerrar mes \(faltan 4\)<\/button>/);
    expect(html).toContain('17/11/2026');
    expect(html).toContain('Sur');
    expect(html).toContain('Cliente de prueba');
    expect(html).toContain('MASER Lince');
    expect(html).toMatch(/<button[^>]*aria-label="Ver remito 8-100"[^>]*>8-100<\/button>/);
    expect(html).toContain('8-102');
    expect(html).not.toContain('Ver remito 8-102');
    expect(html).toContain('aria-label="Sin aclaración"');
    expect(html).toContain('aria-label="Con DNI"');
    expect(html).toMatch(/title="19\/11\/2026 15:00"/);
    for (const [, label] of states) expect(html).toMatch(new RegExp(`<span[^>]*>${label}</span>`));
    for (const label of ['Faltante', 'Foto ilegible, pedir de nuevo', 'Reclamado al chofer', 'Volvió a logística', 'Otro']) {
      expect(html).toMatch(new RegExp(`<option[^>]*>${label}</option>`));
    }
    expect(html).toMatch(/<input[^>]*aria-label="Nota de 8-101"[^>]*value="Consultar"/);
    expect(html).not.toContain('Recibido 8-105');
    expect(html).not.toContain('Pendiente 8-105');
  });

  it('renders receipt and pending details without writes for non-admins, and keeps export available', () => {
    const html = render({ ...response, blocking: 0 }, false);
    for (const label of ['Faltante', 'Consultar', '19/11/2026 15:00', 'Exportar para logística']) expect(html).toContain(label);
    for (const label of ['type="checkbox"', 'Pendiente 8-101', 'Nota de 8-101', 'Cerrar mes', 'Marcar los filtrados como recibidos']) {
      expect(html).not.toContain(label);
    }
    expect(render({ ...response, blocking: 0 })).toMatch(/<button type="button" class="[^"]*">Cerrar mes<\/button>/);
  });

  it('shows who closed the month, disables writes and only offers reopening to admins', () => {
    const closed = { ...response, closed: { closedAt: at, closedBy: actor } };
    const html = render(closed);
    expect(html).toContain('Mes cerrado por admin@example.test el 19/11/2026 15:00');
    expect(html).toMatch(/<input[^>]*aria-label="Recibido 8-100"[^>]*disabled=""/);
    expect(html).toMatch(/<select[^>]*aria-label="Pendiente 8-101"[^>]*disabled=""/);
    expect(html).toMatch(/<input[^>]*aria-label="Nota de 8-101"[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Marcar los filtrados como recibidos<\/button>/);
    expect(html).toContain('Reabrir mes');
    expect(html).not.toContain('Cerrar mes');
    expect(render(closed, false)).not.toContain('Reabrir mes');
  });

  it('uses the contract paths, methods and exact payloads, including a cleared reason and XLSX export', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json(response))
      .mockResolvedValueOnce(Response.json({ updated: 2 }))
      .mockResolvedValueOnce(Response.json(row))
      .mockResolvedValueOnce(Response.json(row))
      .mockResolvedValueOnce(Response.json({ closedAt: at, closedBy: actor }))
      .mockResolvedValueOnce(new Response())
      .mockResolvedValueOnce(new Response(new Blob(['excel']), { headers: { 'Content-Disposition': 'attachment; filename="logistica.xlsx"' } }))
      .mockResolvedValueOnce(new Response(new Blob(['excel'])));
    vi.stubGlobal('fetch', fetchMock);
    const month = '2026-11';
    const keys = ['LINCE:8-100', 'LERCARA:8-101'];
    const key = keys[0];
    await expect(getMonthClose(month, 'LINCE')).resolves.toEqual(response);
    await expect(setMonthCloseReceived(month, keys, true)).resolves.toEqual({ updated: 2 });
    await expect(setMonthClosePending(month, key, 'OTRO', 'Consultar')).resolves.toEqual(row);
    await expect(setMonthClosePending(month, key, null)).resolves.toEqual(row);
    await expect(closeMonth(month)).resolves.toEqual({ closedAt: at, closedBy: actor });
    await expect(reopenMonth(month)).resolves.toBeUndefined();
    const file = await exportMonthClose(month, 'LERCARA');
    expect(file.filename).toBe('logistica.xlsx');
    expect(await file.blob.text()).toBe('excel');
    await expect(exportMonthClose(month)).resolves.toMatchObject({ filename: 'cierre-2026-11.xlsx' });

    const path = `${API_BASE_URL}/ocr/control-administrativo/cierre`;
    expect(fetchMock.mock.calls.map(([url, options]) => [url, options.method ?? 'GET', options.body])).toEqual([
      [`${path}?month=2026-11&company=LINCE`, 'GET', undefined],
      [`${path}/received`, 'PUT', JSON.stringify({ month, keys, received: true })],
      [`${path}/pending`, 'PUT', JSON.stringify({ month, key, reason: 'OTRO', note: 'Consultar' })],
      [`${path}/pending`, 'PUT', JSON.stringify({ month, key, reason: null })],
      [`${path}/close`, 'POST', JSON.stringify({ month })],
      [`${path}/reopen`, 'POST', JSON.stringify({ month })],
      [`${path}/export?month=2026-11&company=LERCARA`, 'GET', undefined],
      [`${path}/export?month=2026-11`, 'GET', undefined],
    ]);
  });

  it('preserves the exact conflict message returned by the backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ message: 'No se puede cerrar: faltan 3 remitos.' }, { status: 409 })));
    await expect(closeMonth('2026-11')).rejects.toThrow(/^No se puede cerrar: faltan 3 remitos\.$/);
  });
});
