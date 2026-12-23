import { describe, expect, it } from 'vitest';
import type { RunDetail } from '@/types/conciliaciones.types';
import { closeBlockers } from '@/utils/conciliaciones';

const detail = (overrides: Partial<RunDetail>): RunDetail => ({
  systemLines: [
    { id: 'sys-overdue', description: 'DALERBA ABELARDO' },
    { id: 'sys-deferred', description: 'DELAM SA' },
  ],
  extractLines: [{ id: 'ext-1', concept: 'TRANSFERENCIA' }],
  unmatchedSystem: [],
  unmatchedExtract: [],
  pendingItems: [],
  ...overrides,
} as unknown as RunDetail);

describe('closeBlockers (Trello #125: mirrors the API close rule)', () => {
  it('lets overdue and deferred system lines without justification stay open', () => {
    const run = detail({
      unmatchedSystem: [
        { systemLineId: 'sys-overdue', status: 'OVERDUE', justification: null },
        { systemLineId: 'sys-deferred', status: 'DEFERRED', justification: '' },
      ] as RunDetail['unmatchedSystem'],
    });
    expect(closeBlockers(run)).toEqual([]);
  });

  it('lets system pending items without a note stay open', () => {
    const run = detail({
      pendingItems: [{ id: 'p1', systemLineId: 'sys-overdue', area: 'Tesorería', note: '', status: 'OPEN' }] as RunDetail['pendingItems'],
    });
    expect(closeBlockers(run)).toEqual([]);
  });

  it('blocks an unmatched extract line without justification or noted pending', () => {
    const run = detail({
      unmatchedExtract: [{ extractLineId: 'ext-1', justification: '  ' }],
    });
    expect(closeBlockers(run)).toEqual(['Extracto sin justificar: TRANSFERENCIA']);
  });

  it('accepts an extract line with a justification or an open pending with a note', () => {
    expect(closeBlockers(detail({ unmatchedExtract: [{ extractLineId: 'ext-1', justification: 'Comisión' }] }))).toEqual([]);
    expect(closeBlockers(detail({
      unmatchedExtract: [{ extractLineId: 'ext-1', justification: null }],
      pendingItems: [{ id: 'p1', extractLineId: 'ext-1', area: 'Tesorería', note: 'Ver banco', status: 'OPEN' }] as RunDetail['pendingItems'],
    }))).toEqual([]);
  });

  it('blocks an open extract pending without a note, but not a resolved one', () => {
    const run = detail({
      unmatchedExtract: [{ extractLineId: 'ext-1', justification: 'Comisión' }],
      pendingItems: [
        { id: 'p1', extractLineId: 'ext-1', area: 'Tesorería', note: ' ', status: 'OPEN' },
        { id: 'p2', extractLineId: 'ext-1', area: 'Dirección', note: '', status: 'RESOLVED' },
      ] as RunDetail['pendingItems'],
    });
    expect(closeBlockers(run)).toEqual(['Pendiente sin nota (Tesorería)']);
  });
});
