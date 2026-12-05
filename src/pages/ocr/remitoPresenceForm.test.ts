import { describe, expect, it } from 'vitest';
import { buildInitialForm, normalizePresence, toUpdatePayload } from './remitoPresenceForm';

describe('remito presence while editing', () => {
  it('does not display a missing OCR result as an explicit negative', () => {
    expect(normalizePresence(undefined)).toBe('duda');
    expect(normalizePresence('unrecognized')).toBe('duda');
    expect(normalizePresence('no')).toBe('no');
  });

  it('does not send untouched presence fields when the operator corrects the date', () => {
    const original = buildInitialForm({ fecha: '01/12/2026', ptoVenta: '00008', nroRemito: '00061013' });
    expect(toUpdatePayload({ ...original, fecha: '02/12/2026' }, original)).toEqual({
      fecha: '02/12/2026', ptoVenta: '00008', nroRemito: '00061013',
    });
  });

  it('still sends explicit manual corrections to presence and the formatted number', () => {
    const original = buildInitialForm({ fecha: '01/12/2026', firmaEstado: 'no', aclaracionEstado: 'no', dniEstado: 'si' });
    expect(toUpdatePayload({
      ...original, firmaEstado: 'si', aclaracionEstado: 'duda', numeroRemito: '00008-00061013',
    }, original)).toEqual({
      fecha: '01/12/2026', ptoVenta: '00008', nroRemito: '00061013',
      firmaEstado: 'si', firmado: 'si', aclaracionEstado: 'duda',
    });
  });

  it('does not store an uncertain signature as not signed', () => {
    const original = buildInitialForm({ fecha: '01/12/2026', firmaEstado: 'si' });
    expect(toUpdatePayload({ ...original, firmaEstado: 'duda' }, original)).toMatchObject({
      firmaEstado: 'duda', firmado: '',
    });
    expect(toUpdatePayload({ ...original, firmaEstado: 'no' }, original)).toMatchObject({
      firmaEstado: 'no', firmado: 'no',
    });
  });
});
