import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { searchUsers } from '@/utils/userSearch';

interface User { id: string; name: string; email: string }
interface Props { users: User[]; value: string; onChange: (id: string) => void }

export function UserPicker({ users, value, onChange }: Props) {
  const selected = users.find((user) => user.id === value);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const listId = useId();
  const results = searchUsers(users, query);

  useEffect(() => {
    function outside(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, []);

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery('');
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setOpen(false); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setQuery(''); setActive(0); setOpen(true); }
      else setActive((current) => Math.max(0, Math.min(results.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (results[active]) pick(results[active].id);
    }
  }

  return (
    <div ref={container} className="relative min-w-0">
      <input
        type="text" role="combobox" aria-label="Usuario plataforma"
        aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        value={open ? query : selected?.name ?? ''} placeholder="Seleccionar..."
        className="w-full rounded-md border border-border bg-background pl-3 pr-8 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
        onFocus={() => { setQuery(''); setActive(0); setOpen(true); }}
        onChange={(event) => { setQuery(event.target.value); setActive(0); setOpen(true); }}
        onKeyDown={keyDown}
        onBlur={() => setOpen(false)}
      />
      {value && <button type="button" aria-label="Limpiar usuario" className="absolute right-2 top-1.5 text-muted-foreground" onClick={() => pick('')}>×</button>}
      {open && <ul id={listId} role="listbox" className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-card shadow-lg">
        {results.map((user, index) => <li key={user.id} id={`${listId}-${index}`} role="option" aria-selected={user.id === value}
          className={`cursor-pointer px-3 py-2 text-sm ${index === active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-accent/70'}`}
          onMouseEnter={() => setActive(index)} onMouseDown={(event) => { event.preventDefault(); pick(user.id); }}>
          <div>{user.name}</div><div className="text-xs text-muted-foreground">{user.email}</div>
        </li>)}
        {results.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</li>}
      </ul>}
    </div>
  );
}
