import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RemitoCommentedBadge } from './RemitoCommentedBadge';

describe('RemitoCommentedBadge', () => {
  it('shows "Comentado" with the comment count in the tooltip', () => {
    const html = renderToStaticMarkup(<RemitoCommentedBadge count={2} />);

    expect(html).toContain('Comentado');
    expect(html).toContain('title="2 comentarios"');
  });

  it('uses the singular for one comment', () => {
    expect(renderToStaticMarkup(<RemitoCommentedBadge count={1} />)).toContain('title="1 comentario"');
  });

  it('renders nothing when the remito has no comments or the list did not send the count', () => {
    expect(renderToStaticMarkup(<RemitoCommentedBadge count={0} />)).toBe('');
    expect(renderToStaticMarkup(<RemitoCommentedBadge count={undefined} />)).toBe('');
  });
});
