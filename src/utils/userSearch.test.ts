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

describe('assignableUsers', () => {
  it('keeps only office staff: drops drivers (TRANSPORTE) and gate accounts (TAG), in order', async () => {
    const { assignableUsers } = await import('./userSearch');
    const users = [
      { id: '1', name: 'Ana', email: 'ana@lincesa.com.ar', profile: 'STAFF' },
      { id: '2', name: 'Chofer Uno', email: 'c1@x.com', profile: 'TRANSPORTE' },
      { id: '3', name: 'Garita', email: 'tag@x.com', profile: 'TAG' },
      { id: '4', name: 'Sin perfil', email: 'old@x.com' },
    ];
    expect(assignableUsers(users).map((u) => u.id)).toEqual(['1', '4']);
  });
});
