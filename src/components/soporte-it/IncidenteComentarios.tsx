import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { soporteItApi } from '@/api/soporte-it';
import { Button } from '@/components/ui/Button';
import type { IncidenteComentario } from '@/types/soporte-it.types';

export function IncidenteComentarios({ incidenteId }: { incidenteId: string }) {
  const [comentarios, setComentarios] = useState<IncidenteComentario[]>([]);
  const [texto, setTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    setComentarios([]);
    setTexto('');
    void soporteItApi.getComentarios(incidenteId).then(
      (data) => { if (active) setComentarios(data); },
      () => { if (active) setError(true); },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [incidenteId]);

  async function enviar() {
    if (sending || loading || error || !texto.trim()) return;
    setSending(true);
    try {
      const comentario = await soporteItApi.createComentario(incidenteId, texto);
      setComentarios((actuales) => [...actuales, comentario]);
      setTexto('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar el comentario');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-lg border border-border p-5 space-y-3">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground tracking-wide">Comentarios</h2>
      {loading ? <p className="text-sm text-muted-foreground">Cargando comentarios...</p> : error ? (
        <p className="text-sm text-destructive">No se pudieron cargar los comentarios.</p>
      ) : comentarios.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay comentarios.</p>
      ) : comentarios.map((comentario) => (
        <div key={comentario.id} className={`rounded-md p-3 space-y-1 ${comentario.deSoporte ? 'bg-primary/5' : 'bg-muted/20'}`}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {comentario.deSoporte && <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium">Soporte IT</span>}
            <span className="font-medium">{comentario.autor?.name ?? (comentario.deSoporte ? '' : 'Usuario desconocido')}</span>
            <span className="text-xs text-muted-foreground">{new Date(comentario.createdAt).toLocaleString('es-AR')}</span>
          </div>
          <p className="text-sm whitespace-pre-wrap break-words">{comentario.texto}</p>
        </div>
      ))}
      <textarea
        aria-label="Comentario"
        className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm"
        maxLength={2000}
        placeholder="Escribí un comentario…"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void enviar(); } }}
      />
      <Button onClick={() => void enviar()} disabled={sending || loading || error || !texto.trim()}>Comentar</Button>
    </div>
  );
}
