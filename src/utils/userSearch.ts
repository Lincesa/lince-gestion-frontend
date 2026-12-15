const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function typo(a: string, b: string): boolean {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, errors = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++errors > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return errors + (a.length - i) + (b.length - j) <= 1;
}

export function searchUsers<T extends { id: string; name: string; email: string }>(users: T[], query: string, limit?: number): T[] {
  const q = normalize(query).trim();
  if (!q) return users.slice(0, limit);
  const tokens = q.split(/\s+/);
  return users.map((user, index) => {
    const name = normalize(user.name), email = normalize(user.email);
    const words = [...name.split(/\s+/), ...email.split(/[^\p{L}\p{N}]+/u)];
    let rank = Infinity;
    if (name.startsWith(q) || email.startsWith(q)) rank = 0;
    else if (tokens.every((token) => words.some((word) => word.startsWith(token)))) rank = 1;
    else if (tokens.every((token) => name.includes(token) || email.includes(token))) rank = 2;
    else if (tokens.every((token) => words.some((word) => word.includes(token) || typo(token, word)))) rank = 3;
    return { user, index, rank };
  }).filter((item) => Number.isFinite(item.rank)).sort((a, b) => a.rank - b.rank || a.index - b.index).slice(0, limit).map((item) => item.user);
}

/** Users that can be assigned an equipo: office staff only, never Logística drivers (TRANSPORTE) or gate accounts (TAG). */
export function assignableUsers<T extends { profile?: string | null }>(users: T[]): T[] {
  return users.filter((user) => !user.profile || user.profile === 'STAFF');
}
