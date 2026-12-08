import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '@/store';
import { kpiTransporteApi, type KpiTransporteArchivo, type KpiTransporteConfig } from '@/api/kpiTransporte';
import reportHtml from './reporte-combustible.html?raw';
import {
  buildReportDocument, canEditKpiTransporte, loadFilesMessage, readBridgeMessage, readFilesMessage,
  readReceiptMessage, receiptDataMessage,
} from './reportBridge';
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

const kb = (size: number) => (size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`);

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
  const [verArchivos, setVerArchivos] = useState(false);
  const [cargasApp, setCargasApp] = useState<AppLoadsForm | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const saver = useMemo(
    () => new SharedConfigSaver(kpiTransporteApi.guardar, (e) => setEstado(estadoDe(e)), SAVE_DELAY_MS),
    [],
  );

  const cargar = useCallback(() => {
    saver.reset(0); // nothing queued before the reload may be saved over the fresh copy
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

  const srcDoc = useMemo(() => (cargada ? buildReportDocument(reportHtml, cargada.config) : ''), [cargada]);

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">KPI Transporte</h1>
        {estado && (
          <div className={`flex items-center gap-2 text-sm ${estado.tipo === 'error' ? 'text-red-600' : 'text-gray-500'}`}>
            <span>{estado.texto}</span>
            {estado.tipo === 'error' && puedeEditar && (
              <>
                {estado.reintentable && (
                  <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={() => void saver.retry()}>
                    Reintentar
                  </button>
                )}
                <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={recargar}>
                  Recargar
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {errorCarga && <p className="text-sm text-red-600">No se pudo cargar la configuración: {errorCarga}</p>}
      {cargada && (
        <div className="rounded border bg-white px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className="font-medium text-gray-700 hover:underline" onClick={() => setVerArchivos((v) => !v)}>
              {verArchivos ? '▾' : '▸'} Archivos del mes guardados ({archivos.length})
            </button>
            {avisoArchivos && (
              <span className={avisoArchivos.tipo === 'error' ? 'text-red-600' : 'text-gray-500'}>{avisoArchivos.texto}</span>
            )}
          </div>
          {cargasApp && (
            <p className="mt-1 text-gray-500">
              Cargas de combustible de la app: {cargasApp.incluidas} sumada(s) al reporte
              {cargasApp.repetidas ? `, ${cargasApp.repetidas} ya estaban en el Google Form` : ''}.
            </p>
          )}
          {cargasApp && cargasApp.sinCamion.length > 0 && (
            <div className="mt-1 text-amber-700">
              {cargasApp.sinCamion.length} carga(s) de la app sin camión elegido (entran al reporte sin dominio; corregilas en Logística):
              <ul className="ml-4 list-disc">
                {cargasApp.sinCamion.map((c) => (
                  <li key={c.id}>
                    {new Date(c.loadedAt).toLocaleString('es-AR')} · {c.driverName ?? 'chofer sin nombre'} · {c.liters} L
                  </li>
                ))}
              </ul>
            </div>
          )}
          {verArchivos && (
            archivos.length === 0 ? (
              <p className="mt-2 text-gray-500">
                Todavía no hay archivos guardados. {puedeEditar ? 'Cargalos en el reporte (carpeta Inputs o arrastrándolos) y quedan guardados para todos.' : ''}
              </p>
            ) : (
              <ul className="mt-2 max-h-40 divide-y overflow-auto">
                {archivos.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-1">
                    <span className="truncate">{a.fileName}</span>
                    <span className="flex shrink-0 items-center gap-3 text-gray-500">
                      <span>{kb(a.size)} · {a.uploadedByName ?? '—'} · {new Date(a.createdAt).toLocaleDateString('es-AR')}</span>
                      {puedeEditar && (
                        <button type="button" className="rounded border px-2 py-0.5 text-gray-700 hover:bg-gray-50" onClick={() => eliminar(a)}>
                          Quitar
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      )}
      {cargada && (
        <iframe
          ref={frame}
          title="Reporte de combustible, km y velocidad"
          srcDoc={srcDoc}
          onLoad={alCargarReporte}
          className="min-h-0 flex-1 rounded border bg-white"
        />
      )}
    </div>
  );
}
