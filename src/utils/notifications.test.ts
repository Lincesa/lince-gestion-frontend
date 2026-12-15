import { describe, expect, it } from 'vitest';
import { badgeLabel, timeAgo } from './notifications';

describe('badgeLabel', () => {
  it('hides the badge with no unread notices', () => {
    expect(badgeLabel(0)).toBeNull();
  });

  it('shows the count up to 9 and 9+ above', () => {
    expect(badgeLabel(1)).toBe('1');
    expect(badgeLabel(9)).toBe('9');
    expect(badgeLabel(10)).toBe('9+');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-15T12:00:00Z');

  it('says "recién" under a minute, then minutes, hours and days', () => {
    expect(timeAgo('2026-12-15T11:59:30Z', now)).toBe('recién');
    expect(timeAgo('2026-12-15T11:55:00Z', now)).toBe('hace 5 min');
    expect(timeAgo('2026-12-15T09:00:00Z', now)).toBe('hace 3 h');
    expect(timeAgo('2026-12-13T12:00:00Z', now)).toBe('hace 2 d');
  });

  it('falls back to the date after a week', () => {
    expect(timeAgo('2026-12-01T12:00:00Z', now)).toBe(new Date('2026-12-01T12:00:00Z').toLocaleDateString('es-AR'));
  });
});
