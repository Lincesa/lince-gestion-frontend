export type SortDirection = 'asc' | 'desc';
export interface SortState { column: string; direction: SortDirection }
export type SortValue = string | number | null | undefined;

/** Same heading toggles the direction; a new heading starts ascending. */
export function nextSort(current: SortState | null, column: string): SortState {
  return current?.column === column && current.direction === 'asc' ? { column, direction: 'desc' } : { column, direction: 'asc' };
}

const collator = new Intl.Collator('es-AR', { numeric: true, sensitivity: 'base' });

function compare(left: SortValue, right: SortValue): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  // Numbers (readable remitos) go before text.
  if (typeof left !== typeof right) return typeof left === 'number' ? -1 : 1;
  return collator.compare(String(left), String(right));
}

const isEmpty = (value: SortValue) => value === null || value === undefined || value === '';

/** Stable sort; empty values always go last. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, direction: SortDirection): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return rows.map((row, index) => ({ row, index, sortValue: value(row) })).sort((left, right) => {
    const leftEmpty = isEmpty(left.sortValue);
    const rightEmpty = isEmpty(right.sortValue);
    if (leftEmpty || rightEmpty) return Number(leftEmpty) - Number(rightEmpty) || left.index - right.index;
    return sign * compare(left.sortValue, right.sortValue) || left.index - right.index;
  }).map(({ row }) => row);
}

/** A remito orders by point of sale and then number; unreadable ones by their raw text, after numbered ones. */
export function remitoSortValue(row: { remitoRaw: string; prefix: number | null; number: number | null } | undefined): SortValue {
  if (!row) return null;
  return row.prefix !== null && row.number !== null ? row.prefix * 1e10 + row.number : row.remitoRaw;
}

export function normalizeText(value: string) {
  return value.toLocaleLowerCase('es-AR').normalize('NFD').replace(/\p{M}/gu, '').trim();
}

/** Keeps the rows whose column text contains every non-blank column filter. */
export function filterByColumns<T>(rows: readonly T[], filters: Record<string, string>, text: (row: T, column: string) => string): T[] {
  const active = Object.entries(filters).map(([column, query]) => [column, normalizeText(query)] as const).filter(([, query]) => query);
  if (active.length === 0) return [...rows];
  return rows.filter((row) => active.every(([column, query]) => normalizeText(text(row, column)).includes(query)));
}
