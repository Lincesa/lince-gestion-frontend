import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '@/store';
import { kpiTransporteApi, type KpiTransporteArchivo, type KpiTransporteConfig } from '@/api/kpiTransporte';
import reportHtml from './reporte-combustible.html?raw';
import {
  buildReportDocument, canEditKpiTransporte, loadFilesMessage, readBridgeMessage, readFilesMessage,
  readReceiptMessage, receiptDataMessage, readUiAction, uiMessage,
} from './reportBridge';
import { buildToolbarSnapshot } from './toolbarSnapshot';
import { SharedConfigSaver, type SaverEvent } from './sharedConfigSaver';
import { APP_LOADS_FILE, buildAppLoadsForm, googleFormRows, type AppLoadsForm } from './appLoadsForm';

/** Configuration edits arrive per keystroke; they are saved together after a pause. */
const SAVE_DELAY_MS = 800;

type Estado = { tipo: 'info' | 'guardando' | 'error'; texto: string; reintentable?: boolean };
type AvisoArchivos = { tipo: 'info' | 'error'; texto: string };

/** Stored files are downloaded a few at a time before feeding them to the report. */
const PARALLEL_DOWNLOADS = 4;

async function descargarTodos(archivos: KpiTransporteArchivo[]) {
  const result: { name: string; lastModified: number | null; bytes: ArrayBuffer }[] = [];
  for (let i = 0; i < archivos.length; i += PARALLEL_DOWNLOADS) {
    const lote = archivos.slice(i, i + PARALLEL_DOWNLOADS);
    const bytes = await Promise.all(lote.map((a) => kpiTransporteApi.contenido(a.id)));
    lote.forEach((a, j) => result.push({ name: a.fileName, lastModified: a.lastModified, bytes: bytes[j] }));
  }
  return result;
}


function describir(c: KpiTransporteConfig): Estado {
  if (!c.updatedAt) return { tipo: 'info', texto: 'Configuración compartida: todavía nadie guardó cambios.' };
  const cuando = new Date(c.updatedAt).toLocaleString('es-AR');
  return { tipo: 'info', texto: `Configuración compartida: guardada por ${c.updatedByName ?? 'alguien'} el ${cuando}.` };
}

function estadoDe(event: SaverEvent): Estado {
  if (event.tipo === 'guardando') return { tipo: 'guardando', texto: 'Guardando la configuración compartida…' };
  if (event.tipo === 'guardado') return describir(event.result);
  return { tipo: 'error', texto: `No se guardó: ${event.mensaje}`, reintentable: event.reintentable };
}

/**
 * Reporte de combustible, km y velocidad (Trello #104). The report runs unchanged
 * inside the page; only its configuration is shared through the API.
 */
export function KpiTransportePage() {
  const user = useAppSelector((s) => s.auth.user);
  const puedeEditar = user ? canEditKpiTransporte(user) : false;
  const [cargada, setCargada] = useState<KpiTransporteConfig | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [estado, setEstado] = useState<Estado | null>(null);
  const [archivos, setArchivos] = useState<KpiTransporteArchivo[]>([]);
  const [avisoArchivos, setAvisoArchivos] = useState<AvisoArchivos | null>(null);
  const [cargasApp, setCargasApp] = useState<AppLoadsForm | null>(null);
  const [reporteListo, setReporteListo] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const saver = useMemo(
    () => new SharedConfigSaver(kpiTransporteApi.guardar, (e) => setEstado(estadoDe(e)), SAVE_DELAY_MS),
    [],
  );

  const cargar = useCallback(() => {
    saver.reset(0); // nothing queued before the reload may be saved over the fresh copy
    setReporteListo(false);
    setCargada(null);
    setErrorCarga('');
    Promise.all([kpiTransporteApi.config(), kpiTransporteApi.archivos()])
      .then(([c, files]) => { saver.reset(c.revision); setArchivos(files); setCargada(c); setEstado(describir(c)); })
      .catch((e: Error) => setErrorCarga(e.message));
  }, [saver]);

  useEffect(cargar, [cargar]);
  useEffect(() => () => saver.dispose(), [saver]);

  useEffect(() => {
    const recibir = (event: MessageEvent) => {
      const config = readBridgeMessage(event, frame.current?.contentWindow ?? null);
      if (!config) return;
      if (!puedeEditar) {
        setEstado({ tipo: 'error', texto: 'Tenés acceso de lectura: los cambios de configuración no se guardan.' });
        return;
      }
      saver.queue(config);
    };
    const recibirArchivos = (event: MessageEvent) => {
      const files = readFilesMessage(event, frame.current?.contentWindow ?? null);
      if (!files?.length) return;
      if (!puedeEditar) {
        setAvisoArchivos({ tipo: 'info', texto: 'Tenés acceso de lectura: los archivos que cargues se ven solo en tu pantalla.' });
        return;
      }
      setAvisoArchivos({ tipo: 'info', texto: `Guardando ${files.length} archivo(s) para todos…` });
      kpiTransporteApi.subirArchivos(files)
        .then(({ archivos: lista, resumen }) => {
          setArchivos(lista);
          const partes = [
            resumen.agregados && `${resumen.agregados} nuevo(s)`,
            resumen.reemplazados && `${resumen.reemplazados} reemplazado(s)`,
            resumen.repetidos && `${resumen.repetidos} ya estaban guardados`,
          ].filter(Boolean);
          setAvisoArchivos({ tipo: 'info', texto: `Archivos guardados para todos: ${partes.join(', ')}.` });
        })
        .catch((e: Error) => setAvisoArchivos({ tipo: 'error', texto: `No se guardaron los archivos: ${e.message}` }));
    };
    window.addEventListener('message', recibirArchivos);
    const recibirComprobante = (event: MessageEvent) => {
      const target = frame.current?.contentWindow ?? null;
      const pedido = readReceiptMessage(event, target);
      if (!pedido || !target) return;
      if (pedido.accion === 'pedir') {
        kpiTransporteApi.adjunto(pedido.id)
          .then(({ nombre, tipo, data }) => target.postMessage(receiptDataMessage(pedido.id, { nombre, tipo, data }), '*'))
          .catch(() => {
            target.postMessage(receiptDataMessage(pedido.id, null), '*');
            setAvisoArchivos({ tipo: 'error', texto: 'Ese comprobante no está guardado en el sistema.' });
          });
        return;
      }
      if (pedido.accion === 'listo') {
        setAvisoArchivos({ tipo: 'info', texto: 'El comprobante ya está listo: tocá el 📎 de nuevo para abrirlo.' });
        return;
      }
      if (!puedeEditar) {
        setAvisoArchivos({ tipo: 'info', texto: 'Tenés acceso de lectura: los comprobantes que adjuntes se ven solo en esta computadora.' });
        return;
      }
      const [accion, fallo] = pedido.accion === 'guardar'
        ? [kpiTransporteApi.guardarAdjunto(pedido.id, pedido.rec).then(() => `Comprobante "${pedido.rec.nombre}" guardado para todos.`), 'No se guardó el comprobante']
        : [kpiTransporteApi.eliminarAdjunto(pedido.id).then(() => 'Comprobante quitado para todos.'), 'No se quitó el comprobante'];
      accion
        .then((texto) => setAvisoArchivos({ tipo: 'info', texto }))
        .catch((e: Error) => setAvisoArchivos({ tipo: 'error', texto: `${fallo}: ${e.message}` }));
    };
    window.addEventListener('message', recibirComprobante);
    window.addEventListener('message', recibir);
    return () => {
      window.removeEventListener('message', recibir);
      window.removeEventListener('message', recibirArchivos);
      window.removeEventListener('message', recibirComprobante);
    };
  }, [saver, puedeEditar]);

  const recargar = () => {
    if (estado?.reintentable && !window.confirm('Recargar descarta los cambios de configuración que no se guardaron. ¿Seguir?')) return;
    cargar();
  };

  /**
   * Feeds the stored month files into the report each time it (re)loads, plus the
   * drivers' app fuel loads as one more form (Trello #115), minus those already
   * answered in a stored Google Form.
   */
  const alCargarReporte = useCallback(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    if (archivos.length) setAvisoArchivos({ tipo: 'info', texto: `Cargando ${archivos.length} archivo(s) guardado(s)…` });
    Promise.all([descargarTodos(archivos), kpiTransporteApi.cargasApp().catch(() => null)])
      .then(([files, cargas]) => {
        const formRows = files.flatMap((f) => {
          try { return googleFormRows(f.bytes) ?? []; } catch { return []; }
        });
        const app = cargas ? buildAppLoadsForm(cargas, formRows) : null;
        const todos = app?.bytes ? [...files, { name: APP_LOADS_FILE, lastModified: 1, bytes: app.bytes }] : files;
        if (todos.length) target.postMessage(loadFilesMessage(todos), '*', todos.map((f) => f.bytes));
        setCargasApp(app);
        setAvisoArchivos(cargas ? null : { tipo: 'error', texto: 'No se pudieron traer las cargas de combustible de la app.' });
      })
      .catch((e: Error) => setAvisoArchivos({ tipo: 'error', texto: `No se pudieron cargar los archivos guardados: ${e.message}` }));
    // archivos is read when the report loads; later list changes do not reload it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargada]);

  const eliminar = (a: KpiTransporteArchivo) => {
    if (!window.confirm(`¿Quitar "${a.fileName}" para todos? El reporte lo deja de usar la próxima vez que se abra.`)) return;
    kpiTransporteApi.eliminarArchivo(a.id)
      .then((lista) => { setArchivos(lista); setAvisoArchivos({ tipo: 'info', texto: `Se quitó "${a.fileName}". Recargá la página para recalcular sin ese archivo.` }); })
      .catch((e: Error) => setAvisoArchivos({ tipo: 'error', texto: `No se pudo quitar: ${e.message}` }));
  };

  /** Status and stored files, drawn by the bridge inside the report's own header (Trello #117). */
  const snapshot = useMemo(
    () => buildToolbarSnapshot({ estado, puedeEditar, archivos, avisoArchivos, cargasApp }),
    [estado, puedeEditar, archivos, avisoArchivos, cargasApp],
  );

  useEffect(() => {
    if (reporteListo) frame.current?.contentWindow?.postMessage(uiMessage(snapshot), '*');
  }, [snapshot, reporteListo]);

  useEffect(() => {
    const recibirAccion = (event: MessageEvent) => {
      const pedido = readUiAction(event, frame.current?.contentWindow ?? null);
      if (!pedido) return;
      if (pedido.accion === 'reintentar') void saver.retry();
      else if (pedido.accion === 'recargar') recargar();
      else if (pedido.accion === 'quitar-archivo') {
        const { id } = pedido;
        const archivo = archivos.find((a) => a.id === id);
        if (archivo) eliminar(archivo);
      }
    };
    window.addEventListener('message', recibirAccion);
    return () => window.removeEventListener('message', recibirAccion);
  });

  const srcDoc = useMemo(() => (cargada ? buildReportDocument(reportHtml, cargada.config) : ''), [cargada]);

  // The report fills the whole content area with its own header and styles: no
  // second title, frame or border around it (Trello #117).
  return (
    <div className="flex h-full flex-col">
      {errorCarga && (
        <p className="p-4 text-sm text-red-600">No se pudo cargar el reporte: {errorCarga}</p>
      )}
      {!cargada && !errorCarga && <p className="p-4 text-sm text-gray-500">Cargando el reporte…</p>}
      {cargada && (
        <iframe
          ref={frame}
          title="Reporte de combustible, km y velocidad"
          srcDoc={srcDoc}
          onLoad={() => { setReporteListo(true); alCargarReporte(); }}
          className="block min-h-0 w-full flex-1 border-0"
        />
      )}
    </div>
  );
}
