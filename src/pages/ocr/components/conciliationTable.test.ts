import { describe, expect, it } from 'vitest';
import { filterByColumns, nextSort, remitoSortValue, sortRows } from './conciliationTable';

describe('conciliation table sorting and filtering (Trello #105, S1)', () => {
  const rows = [
    { id: 'a', date: '2026-11-20', zone: 'Sur', amount: 10 },
    { id: 'b', date: '2026-11-03', zone: 'Norte', amount: 2 },
    { id: 'c', date: null, zone: 'Centro', amount: 30 },
  ];

  it('sorts ascending then descending, numbers numerically, and keeps empty values last', () => {
    expect(sortRows(rows, (row) => row.date, 'asc').map(({ id }) => id)).toEqual(['b', 'a', 'c']);
    expect(sortRows(rows, (row) => row.date, 'desc').map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(sortRows(rows, (row) => row.amount, 'asc').map(({ id }) => id)).toEqual(['b', 'a', 'c']);
    expect(sortRows(rows, (row) => row.zone, 'asc').map(({ id }) => id)).toEqual(['c', 'b', 'a']);
  });

  it('toggles the sort on the same heading and starts ascending on a new one', () => {
    expect(nextSort(null, 'Fecha')).toEqual({ column: 'Fecha', direction: 'asc' });
    expect(nextSort({ column: 'Fecha', direction: 'asc' }, 'Fecha')).toEqual({ column: 'Fecha', direction: 'desc' });
    expect(nextSort({ column: 'Fecha', direction: 'desc' }, 'Fecha')).toEqual({ column: 'Fecha', direction: 'asc' });
    expect(nextSort({ column: 'Fecha', direction: 'desc' }, 'Zona')).toEqual({ column: 'Zona', direction: 'asc' });
  });

  it('orders remito numbers by point of sale and then number', () => {
    const remitos = [
      { remitoRaw: '10-24235', prefix: 10, number: 24235 },
      { remitoRaw: '8-60461', prefix: 8, number: 60461 },
      { remitoRaw: '8-9999', prefix: 8, number: 9999 },
      { remitoRaw: 'texto', prefix: null, number: null },
    ];
    expect(sortRows(remitos, remitoSortValue, 'asc').map(({ remitoRaw }) => remitoRaw)).toEqual(['8-9999', '8-60461', '10-24235', 'texto']);
  });

  it('keeps empty values last when sorting descending', () => {
    const values = [{ v: '2026-11-03' }, { v: null }, { v: '2026-11-01' }, { v: '' }];
    expect(sortRows(values, (row) => row.v, 'desc').map((row) => row.v)).toEqual(['2026-11-03', '2026-11-01', null, '']);
  });

  it('keeps rows matching every column filter, ignoring case and accents', () => {
    const text = (row: (typeof rows)[number], column: string) => (column === 'Zona' ? row.zone : row.date ?? '');
    expect(filterByColumns(rows, { Zona: 'nór' }, text).map(({ id }) => id)).toEqual(['b']);
    expect(filterByColumns(rows, { Zona: 'r', Fecha: '11-20' }, text).map(({ id }) => id)).toEqual(['a']);
    expect(filterByColumns(rows, { Zona: '  ' }, text)).toEqual(rows);
  });
});
