import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { notificationsApi } from '@/api/notifications';
import type { AppNotification } from '@/types/notification.types';
import { badgeLabel, timeAgo } from '@/utils/notifications';

/** How often the unread badge refreshes while the tab is visible. */
const POLL_MS = 30_000;

/** Bell in the top bar: unread badge, dropdown with the latest notices. */
export function NotificationBell() {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const { count } = await notificationsApi.unreadCount();
      setUnread(count);
    } catch {
      // Keep the last known count; the next poll retries.
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshCount();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshCount();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setError(false);
    try {
      setItems(await notificationsApi.list());
      void refreshCount();
    } catch {
      setError(true);
    }
  }

  async function openNotice(n: AppNotification) {
    setOpen(false);
    if (!n.readAt) {
      setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? null);
      setUnread((c) => Math.max(0, c - 1));
      notificationsApi.markRead(n.id).catch(() => void refreshCount());
    }
    navigate(n.link);
  }

  async function markAll() {
    try {
      await notificationsApi.markAllRead();
      const now = new Date().toISOString();
      setItems((prev) => prev?.map((x) => (x.readAt ? x : { ...x, readAt: now })) ?? null);
      setUnread(0);
    } catch {
      setError(true);
    }
  }

  const badge = badgeLabel(unread);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={badge ? `Notificaciones (${unread} sin leer)` : 'Notificaciones'}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
      >
        <Bell className="h-4 w-4" />
        {badge && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold leading-[1.1rem] text-center">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg z-50">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <span className="text-sm font-semibold">Notificaciones</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAll()}
                className="text-xs text-primary hover:underline"
              >
                Marcar todo como leído
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-auto">
            {error && <p className="px-3 py-4 text-sm text-destructive">No se pudieron cargar las notificaciones.</p>}
            {!error && items === null && <p className="px-3 py-4 text-sm text-muted-foreground">Cargando…</p>}
            {!error && items?.length === 0 && (
              <p className="px-3 py-4 text-sm text-muted-foreground">No tenés notificaciones.</p>
            )}
            {!error &&
              items?.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void openNotice(n)}
                  className={`w-full text-left px-3 py-2 border-b border-border last:border-b-0 hover:bg-accent transition-colors ${n.readAt ? '' : 'bg-primary/5'}`}
                >
                  <div className="flex items-start gap-2">
                    {!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Sin leer" />}
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm truncate ${n.readAt ? '' : 'font-semibold'}`}>{n.title}</p>
                      {n.body && <p className="text-xs text-muted-foreground line-clamp-2">{n.body}</p>}
                      <p className="text-[11px] text-muted-foreground mt-0.5">{timeAgo(n.createdAt)}</p>
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
