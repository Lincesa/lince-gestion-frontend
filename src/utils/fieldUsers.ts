import type { FieldUserView } from '@/types/logistica.types';

export interface FieldUserFilters {
  /** Free text matched against name and email. */
  search: string;
  /** Empty string means every transport. */
  transportId: string;
}

export interface FieldUserCounts {
  choferes: number;
  duenos: number;
  total: number;
}

/** Lowercase, no accents, words separated by single spaces. */
function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9@.]+/g, ' ')
    .trim();
}

function words(value: string): string[] {
  return normalize(value).split(' ').filter(Boolean);
}

export function filterFieldUsers(users: FieldUserView[], { search, transportId }: FieldUserFilters): FieldUserView[] {
  const query = normalize(search);
  return users.filter((u) => {
    if (transportId && u.transportId !== transportId) return false;
    if (!query) return true;
    return normalize(u.name).includes(query) || normalize(u.email).includes(query);
  });
}

export function countFieldUsers(users: FieldUserView[]): FieldUserCounts {
  return {
    choferes: users.filter((u) => u.memberRole === 'CHOFER').length,
    duenos:   users.filter((u) => u.memberRole === 'DUENO').length,
    total:    users.length,
  };
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = curr;
  }
  return prev[b.length];
}

/** Typos tolerated: none for very short names, one for medium, two for full names. */
function maxTypos(length: number): number {
  if (length >= 10) return 2;
  if (length >= 5) return 1;
  return 0;
}

function isSimilarName(input: string[], existing: string[]): boolean {
  if (!existing.length) return false;
  const a = [...input].sort().join(' ');
  const b = [...existing].sort().join(' ');
  if (a === b) return true;

  // One name holds every word of the other: "Pedro" vs "Pedro Ruiz", "Juan Pérez" vs "Juan Carlos Pérez".
  const [shorter, longer] = input.length <= existing.length ? [input, existing] : [existing, input];
  if (shorter.every((w) => longer.includes(w))) return true;

  return editDistance(a, b) <= maxTypos(Math.min(a.length, b.length));
}

/**
 * Existing users whose name looks like `name` (same words in any order, one name
 * contained in the other, or a small typo). Only a warning to avoid duplicates:
 * two different people may share a name.
 */
export function findSimilarFieldUsers(name: string, users: FieldUserView[]): FieldUserView[] {
  const input = words(name);
  if (input.join('').length < 3) return [];
  return users.filter((u) => isSimilarName(input, words(u.name)));
}

/**
 * A similar name is how duplicates got created: someone could not find the
 * existing account and made a new one. Creating then needs an explicit
 * "this is another person" confirmation.
 */
export function createBlockedBySimilar(similarCount: number, confirmedDistinct: boolean): string | null {
  return similarCount > 0 && !confirmedDistinct
    ? 'Confirmá que no es la misma persona que el usuario parecido'
    : null;
}

/** Asks before a permanent delete; the backend still refuses users with history. */
export async function deleteFieldUser(
  user: FieldUserView,
  confirm: (message: string) => boolean,
  remove: (userId: string) => Promise<unknown>,
): Promise<boolean> {
  if (!confirm(`¿Eliminar definitivamente a ${user.name} (${user.email})? Solo se puede si no tiene historial.`)) {
    return false;
  }
  await remove(user.id);
  return true;
}
