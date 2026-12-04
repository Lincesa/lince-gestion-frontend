import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RemitoFilterOptions, RemitosFilterValues } from '@/types/remitos-filters.types';
import { RemitosFiltersBar, filterFieldClass } from './RemitosFiltersBar';

const options: RemitoFilterOptions = { ptoVentas: ['0008'], choferes: ['Juan'], uploaders: [], transports: [] };

function render(values: Partial<RemitosFilterValues> = {}, nroRemitoInput = '') {
  return renderToStaticMarkup(
    <RemitosFiltersBar
      values={{ page: 1, limit: 20, ...values }}
      onChange={() => {}}
      filterOptions={options}
      nroRemitoInput={nroRemitoInput}
      onNroRemitoInputChange={() => {}}
    />,
  );
}

describe('RemitosFiltersBar (Trello VGiogheI)', () => {
  it('shows the remito number search without opening the filters', () => {
    const html = render();
    expect(html).toContain('aria-label="N° remito"');
    expect(html).not.toContain('id="remitos-filters-panel"');
  });

  it('highlights the remito number box while it has a value', () => {
    expect(render({}, '1234')).toContain('data-active="true"');
    expect(render()).not.toContain('data-active="true"');
  });

  it('paints a filter box only when it has a value', () => {
    expect(filterFieldClass(true)).toContain('ring-primary');
    expect(filterFieldClass(false)).not.toContain('ring-primary');
    expect(filterFieldClass(true)).not.toEqual(filterFieldClass(false));
  });
});
