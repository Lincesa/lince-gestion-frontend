import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Match } from '@/types/conciliaciones.types';
import { WorkspacePanel } from './WorkspacePanel';

const system = { id: 'sys-1', amount: 100, issueDate: null, dueDate: null };
const extract = { id: 'ext-1', amount: 101, date: null, concept: null };
const baseMatch = { systemLineId: system.id, extractLineId: extract.id, deltaDays: 0 };

const renderWorkspace = (match: Match) => renderToStaticMarkup(
  <WorkspacePanel
    matches={[match]}
    unmatchedSystem={[]}
    unmatchedExtract={[]}
    systemLines={[system]}
    extractLines={[extract]}
    systemById={new Map([[system.id, system]])}
    extractById={new Map([[extract.id, extract]])}
    runId="run-1"
  />,
);

describe('WorkspacePanel match difference badge', () => {
  it.each(['Operadora', null])('shows the amount and audit details (name: %s)', (name) => {
    const html = renderWorkspace({
      ...baseMatch,
      amountDifference: 1,
      differenceJustification: 'Comisión bancaria',
      differenceJustifiedBy: { id: 'user-1', name, email: 'operadora@example.test' },
      differenceJustifiedAt: '2026-09-23T12:00:00.000Z',
    });
    expect(html).toContain('>Dif. $1,00 justificada</span>');
    expect(html).toContain(`title="Justificación: Comisión bancaria · Por: ${name ?? 'operadora@example.test'} · Fecha: 23/9/2026"`);
    expect(html).toContain('Cambiar match');
  });

  it.each([baseMatch, { ...baseMatch, amountDifference: null, differenceJustification: null }])(
    'keeps ordinary matches unchanged (%j)',
    (match) => {
      const html = renderWorkspace(match);
      expect(html).toContain('>Correcto</td>');
      expect(html).toContain('Cambiar match');
      expect(html).not.toContain('Dif. $');
    },
  );
});
