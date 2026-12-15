import { describe, expect, it } from 'vitest';
import { searchUsers } from './userSearch';

const users = [
  { id: '1', name: 'Juan Pérez', email: 'jperez@lincesa.com' },
  { id: '2', name: 'Ana Juarez', email: 'ana@example.com' },
  { id: '3', name: 'Juana López', email: 'lopez@example.com' },
];

describe('searchUsers', () => {
  it.each(['perez', 'PÉREZ', 'jperez@', 'lincesa', 'jua', 'perez juan', 'peres'])(
    'finds name and email similarity for %s', (query) => {
      expect(searchUsers(users, query).map((user) => user.id)).toContain('1');
    },
  );
  it.each(['peres', 'perez juan', 'lincesa'])('excludes unrelated users for %s', (query) => {
    expect(searchUsers(users, query).map((user) => user.id)).toEqual(['1']);
  });
  it('ranks prefixes before substrings', () => {
    expect(searchUsers(users, 'jua').map((user) => user.id)).toEqual(['1', '3', '2']);
  });
  it('preserves the list order for an empty query', () => {
    expect(searchUsers(users, '')).toEqual(users);
  });
  it('returns no results for unrelated input', () => {
    expect(searchUsers(users, 'xyzxyz')).toEqual([]);
  });
});
