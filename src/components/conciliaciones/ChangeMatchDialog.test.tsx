import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { conciliacionesApi } from '@/api/conciliaciones';
import { apiFetch } from '@/api/client';
import { ChangeMatchDialog } from './ChangeMatchDialog';

vi.mock('@/api/client', () => ({ apiFetch: vi.fn(), API_BASE_URL: '', getAccessToken: vi.fn() }));

const originalMatch = { kind: 'group', id: 'group-1' } as const;
const props = {
  open: true,
  onClose: () => {},
  onSuccess: () => {},
  runId: 'run-1',
  systemLines: [{ id: 'sys-1', amount: 0, issueDate: null, dueDate: null }],
  currentSystemIds: ['sys-1'],
  currentExtractIds: ['ext-1'],
};

const renderMatch = (amount: number, initialJustification?: string) =>
  renderToStaticMarkup(
    <ChangeMatchDialog
      {...props}
      extractLines={[{ id: 'ext-1', amount, date: null, concept: null }]}
      originalMatch={originalMatch}
      initialJustification={initialJustification}
    />,
  );

const saveButton = (html: string) => html.match(/<button[^>]*>Guardar match<\/button>/)?.[0];

describe('ChangeMatchDialog difference justification', () => {
  it.each([0, 0.01])('preserves the matching flow for a difference of %s', (amount) => {
    const html = renderMatch(amount, 'Justificación anterior');
    expect(html).toContain('✓ Coincide');
    expect(html).not.toContain('Justificación de la diferencia');
    expect(saveButton(html)).toMatch(/^<button(?![^>]*disabled="")/);
  });

  it.each(['', ' \t\n '])('requires a non-blank justification (input: %j)', (justification) => {
    const html = renderMatch(1, justification);
    expect(html).toContain('Los montos difieren en $1,00. Para matchear igual, explicá la diferencia.');
    expect(html).toContain('Justificación de la diferencia');
    expect(html).toMatch(/<textarea[^>]*required=""[^>]*maxLength="1000"/);
    expect(html).not.toContain('✓ Coincide');
    expect(saveButton(html)).toContain('disabled=""');
  });

  it('prefills the existing justification and enables saving for unequal amounts', () => {
    const html = renderMatch(-1, 'Comisión bancaria');
    expect(html).toContain('Los montos difieren en $1,00.');
    expect(html).toContain('>Comisión bancaria</textarea>');
    expect(html).not.toContain('✓ Coincide');
    expect(saveButton(html)).toMatch(/^<button(?![^>]*disabled="")/);
  });
});

describe('setMatch request body', () => {
  it.each([undefined, 'Comisión bancaria'])('includes justification only when provided (%s)', async (justification) => {
    vi.mocked(apiFetch).mockClear();
    await conciliacionesApi.setMatch('run-1', ['sys-1'], ['ext-1'], originalMatch, justification);
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('/conciliaciones/reconciliations/run-1/match', {
      method: 'POST',
      body: JSON.stringify({ systemLineIds: ['sys-1'], extractLineIds: ['ext-1'], originalMatch, justification }),
    });
  });
});
