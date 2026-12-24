import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '@/api/client';
import { setFaltanteJustification } from '@/api/controlAdministrativo';
import type { Conciliation, FaltanteJustification, MaserRow, WebRow } from '@/types/controlAdministrativo.types';
import { ConciliationResults, type ConciliationCategory } from './ConciliationResults';

const actor = { id: 'user-1', name: 'Flor', email: 'flor@example.test' };
const justification: FaltanteJustification = { reason: 'OTRO', comment: 'Va por otro circuito', at: '2026-12-22T15:00:00Z', by: actor };
const maser = (id: string, zone: string, remitoRaw: string): MaserRow => ({
  id, zone, remitoRaw, client: `Cliente ${id}`, company: 'LINCE', date: '2026-11-17', invoice: 'FAC-1', prefix: 8, number: 100,
});
const web = (documentId: string, remitoRaw: string, extra: Partial<WebRow> = {}): WebRow => ({
  documentId, remitoRaw, prefix: 8, number: 300, remitoDate: '2026-11-17', uploadedAt: '2026-11-19T15:00:00Z',
  transport: 'Transporte Sur', uploadedBy: 'Ana', dateMismatch: false, ...extra,
});
const empty = { justification: null, reappeared: false };
const conciliation: Conciliation = {
  month: '2026-11', companies: ['LINCE'],
  counters: {
    maser: 3, annulled: 0, web: 3, matched: 1, missingInWeb: 2, missingInMaser: 2, possibleTypos: 0, duplicates: 0,
    invalidNumbers: 0, webInvalidNumbers: 0, webMatchesAnnulled: 0, justifiedMissingInWeb: 1, justifiedMissingInMaser: 0,
  },
  matched: [{ maser: maser('1', 'Sur', '8-100'), web: web('1', '8-100', { remitoDate: '2028-11-10', dateMismatch: true }) }],
  missingInWeb: [{ ...maser('2', 'Norte', '8-200'), key: 'LINCE:8-200', ...empty }, { ...maser('3', 'Centro', '8-201'), key: 'LINCE:8-201', ...empty }],
  missingInMaser: [
    { ...web('2', '8-300', { remitoDate: null, dateMismatch: true }), key: 'LINCE:8-300', ...empty },
    { ...web('3', '8-301'), key: 'LINCE:8-301', justification: { ...justification, reason: 'CORREGIDO_EN_MASER', comment: 'Corregido' }, reappeared: true },
  ],
  justifiedMissingInWeb: [{ ...maser('4', 'Oeste', '8-202'), key: 'LINCE:8-202', justification, reappeared: false }],
  justifiedMissingInMaser: [],
  possibleTypos: [], duplicates: [], annulled: [], invalidNumbers: [], webInvalidNumbers: [], webMatchesAnnulled: [],
};
const render = (category: ConciliationCategory, onJustify?: () => Promise<void>, showJustified = false) => renderToStaticMarkup(
  <ConciliationResults result={conciliation} category={category} search="" onCategoryChange={vi.fn()} onSearchChange={vi.fn()}
    onJustify={onJustify} initialShowJustified={showJustified} />,
);

afterEach(() => vi.unstubAllGlobals());

describe('Conciliation faltantes (Trello #105)', () => {
  it('sends the justification and its clearing to the API', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ...justification }));
    vi.stubGlobal('fetch', fetch);
    await setFaltanteJustification('2026-11', 'MISSING_IN_MASER', 'LINCE:8-300', 'CORREGIDO_EN_MASER', 'Corregido');
    fetch.mockResolvedValue(Response.json(null));
    await setFaltanteJustification('2026-11', 'MISSING_IN_WEB', 'LINCE:8-202', null);
    expect(fetch.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)])).toEqual([
      [`${API_BASE_URL}/ocr/control-administrativo/conciliacion/justification`, 'PUT',
        { month: '2026-11', kind: 'MISSING_IN_MASER', key: 'LINCE:8-300', reason: 'CORREGIDO_EN_MASER', comment: 'Corregido' }],
      [`${API_BASE_URL}/ocr/control-administrativo/conciliacion/justification`, 'PUT',
        { month: '2026-11', kind: 'MISSING_IN_WEB', key: 'LINCE:8-202', reason: null }],
    ]);
  });

  it('offers a justify tick per pending faltante, a reappeared warning and the corrected-in-MASER reason (S2, S4)', () => {
    const html = render('missingInMaser', vi.fn());
    expect(html).toContain('Justificación');
    expect(html.match(/aria-label="Justificar remito [^"]+"/g)).toEqual([
      'aria-label="Justificar remito 8-300"', 'aria-label="Justificar remito 8-301"',
    ]);
    expect(html).toContain('Volvió a faltar en el último Excel de MASER');
    expect(html).toContain('Corregido');
    expect(html).toContain('Ver justificados (0)');
  });

  it('lists only pending faltantes, and the justified ones with who justified them behind the filter (S5)', () => {
    const pending = render('missingInWeb', vi.fn());
    expect(pending).toContain('8-200');
    expect(pending).not.toContain('8-202');
    expect(pending).toContain('Ver justificados (1)');
    const justified = render('missingInWeb', vi.fn(), true);
    expect(justified).toContain('8-202');
    expect(justified).not.toContain('8-200');
    expect(justified).toContain('Va por otro circuito');
    expect(justified).toContain('Flor');
    expect(justified).toMatch(/aria-label="Justificar remito 8-202"[^>]*checked/);
  });

  it('keeps justified missing-in-web rows in the Remitos MASER overview', () => {
    const html = render('maser');
    expect(html).toContain('8-202');
    expect(html).toContain('Falta en la web (justificado)');
  });

  it('renders no justify controls without write access in either tab', () => {
    for (const category of ['missingInWeb', 'missingInMaser'] as const) {
      const html = render(category, undefined);
      expect(html).not.toMatch(/aria-label="Justificar remito/);
      expect(html).not.toMatch(/aria-label="Comentario del remito/);
    }
  });

  it('shows justifications read-only without write access', () => {
    const html = render('missingInWeb', undefined, true);
    expect(html).toContain('Va por otro circuito');
    expect(html).not.toContain('aria-label="Justificar remito');
  });

  it('flags a misread OCR date for review (S7)', () => {
    expect(render('matched')).toContain('Fecha a revisar');
    expect(render('missingInMaser')).toContain('Fecha a revisar');
  });

  it('filters Faltan en WEB by zone and makes every column sortable and filterable (S1, S3)', () => {
    const html = render('missingInWeb');
    expect(html).toContain('aria-label="Filtrar por zona"');
    expect(html.match(/<option value="[^"]*"[^>]*>[^<]*<\/option>/g)?.map((option) => option.replace(/ selected=""/, ''))).toEqual([
      '<option value="">Todas las zonas</option>', '<option value="Centro">Centro</option>', '<option value="Norte">Norte</option>',
    ]);
    expect(render('missingInMaser')).not.toContain('aria-label="Filtrar por zona"');
    const maserHtml = render('missingInMaser');
    for (const heading of ['N° remito', 'Fecha remito', 'Subido', 'Transporte', 'Subido por']) {
      expect(maserHtml).toContain(`aria-label="Ordenar por ${heading}"`);
      expect(maserHtml).toContain(`aria-label="Filtrar ${heading}"`);
    }
  });
});
