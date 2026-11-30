"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { usePerfilActual } from "@/components/AppShell";
import { ProgresoHerramientaRIA, TarjetaAccionRIA } from "@/components/RIAAccion";
import { RespuestaRIA } from "@/components/RespuestaRIA";
import { ArrowRight, ArrowUp, FileText, Mic, Square, X } from "lucide-react";
import { MarcaRIA } from "@/components/MarcaRIA";
import { useAviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/Boton";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { Modal } from "@/components/ui/Modal";
import { AdjuntoVista, fmtPeso } from "@/components/chat/AdjuntoVista";
import { MenuAdjuntos, type ArchivoNuevo } from "@/components/chat/MenuAdjuntos";
import {
  AccionesMensaje,
  BarraDeshacer,
  EditorMensaje,
  MarcaEditado,
  copiarTextoSeguro,
} from "@/components/chat/AccionesMensaje";

import { api } from "@/lib/api";
import { procesarLote } from "@/lib/lotes-subida";
import {
  MAX_ADJUNTOS_RIA,
  decidirAccionRIA,
  esComposicionIME,
  esImagenRIA,
  listarAccionesRIA,
  normalizarArchivoRIA,
  preguntasAyudaRIA,
  transmitirRIA,
  validarArchivoRIA,
  type AccionRIA,
  type MensajeRIA,
} from "@/lib/ria";
import type { ChatAdjunto, Perfil } from "@/lib/types";
import { useDictadoRIA } from "@/lib/use-dictado-ria";
import adjuntosStyles from "@/components/chat/adjuntos.module.css";
import styles from "./ria.module.css";

interface PendienteRIA {
  id: string;
  nombre: string;
  tamano: number;
  esImagen: boolean;
  previewUrl?: string;
  estado: "subiendo" | "listo" | "error";
  adjunto?: ChatAdjunto;
  avance?: number;
  error?: string;
}

function sugerenciaPara(perfil: Perfil | null) {
  if (perfil?.es_admin) return "¿Qué entregas faltan por revisar esta semana?";
  const roles = (perfil?.roles ?? []).filter(r => r.activo).map(r => `${r.clave} ${r.nombre}`).join(" ")
    .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/edit/.test(roles)) return "¿Qué trabajos de edición tengo pendientes?";
  if (/camar|grab|film/.test(roles)) return "¿Qué grabaciones tengo esta semana?";
  return "¿Qué trabajos tengo pendientes?";
}

export default function RIAPage() {
  return <Suspense fallback={<Esqueleto filas={3} />}><ConversacionRIA /></Suspense>;
}

function ConversacionRIA() {
  const perfil = usePerfilActual() ?? null;
  const router = useRouter();
  const params = useSearchParams();
  const { mostrarAviso } = useAviso();
  const modoAyuda = params.get("ayuda") === "1";
  const idMensaje = params.get("mensaje");
  const [historial, setHistorial] = useState<MensajeRIA[]>([]);
  const [listo, setListo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [texto, setTexto] = useState("");
  const [envioEnCurso, setEnvioEnCurso] = useState<{ texto: string; adjuntos: ChatAdjunto[] } | null>(null);
  const [respuesta, setRespuesta] = useState("");
  const [error, setError] = useState("");
  const [herramienta, setHerramienta] = useState("");
  const [pendientes, setPendientes] = useState<PendienteRIA[]>([]);
  const [errorAdjunto, setErrorAdjunto] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const arrastreContador = useRef(0);
  const pendientesRef = useRef<PendienteRIA[]>([]);
  const [acciones, setAcciones] = useState<AccionRIA[]>([]);
  const [erroresAccion, setErroresAccion] = useState<Record<string, string>>({});
  const [ocupadas, setOcupadas] = useState<string[]>([]);
  const candados = useRef(new Set<string>());

  const mostrarAccion = useCallback((x: AccionRIA) => {
    setAcciones(prev => prev.some(a => a.id === x.id) ? prev.map(a => a.id === x.id ? x : a) : [...prev, x]);
  }, []);

  async function decidir(accion: AccionRIA, confirmar: boolean) {
    if (candados.current.has(accion.id)) return;
    candados.current.add(accion.id);
    setOcupadas(prev => [...prev, accion.id]);
    setErroresAccion(prev => ({ ...prev, [accion.id]: "" }));
    try {
      mostrarAccion(await decidirAccionRIA(accion.id, confirmar));
    } catch (e) {
      if (accion.estado === "pendiente" && Date.parse(accion.vence_en) <= Date.now()) mostrarAccion({ ...accion, estado: "vencida" });
      else setErroresAccion(prev => ({ ...prev, [accion.id]: e instanceof Error ? e.message : "No pudimos comprobar el cambio." }));
    } finally {
      candados.current.delete(accion.id);
      setOcupadas(prev => prev.filter(id => id !== accion.id));
    }
  }

  useEffect(() => {
    const pendientes = acciones.filter(a => a.estado === "pendiente");
    if (!pendientes.length) return;
    const expirar = () => setAcciones(prev => prev.map(a => a.estado === "pendiente" && Date.parse(a.vence_en) <= Date.now() && !candados.current.has(a.id) ? { ...a, estado: "vencida" } : a));
    const demora = Math.max(250, Math.min(...pendientes.map(a => Date.parse(a.vence_en) - Date.now())));
    const timer = setTimeout(expirar, demora);
    return () => clearTimeout(timer);
  }, [acciones]);

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState<{ id: number; resumen: string } | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [deshacerId, setDeshacerId] = useState<number | null>(null);
  const [restaurando, setRestaurando] = useState(false);
  const deshacerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const control = useRef<AbortController | null>(null);
  const zona = useRef<HTMLDivElement>(null);
  const seguir = useRef(true);
  const saltarA = useRef("");
  const entrada = useRef<HTMLTextAreaElement>(null);
  const dictado = useDictadoRIA(frase => setTexto(t => `${t.trimEnd()}${t.trim() ? " " : ""}${frase}`.slice(0, 2000)));
  const enviando = Boolean(envioEnCurso);
  const subiendoAdjunto = pendientes.some(p => p.estado === "subiendo");
  const hayListos = pendientes.some(p => p.estado === "listo" && Boolean(p.adjunto));
  const microActivo = dictado.estado !== "listo";
  useCambiosSinGuardar(
    editandoId !== null || pendientes.length > 0 || (texto.trim() !== "" && !texto.trim().startsWith("/")),
  );

  useEffect(() => {
    pendientesRef.current = pendientes;
  }, [pendientes]);

  useEffect(() => {
    return () => {
      if (deshacerTimerRef.current) clearTimeout(deshacerTimerRef.current);
      for (const p of pendientesRef.current) {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  const subirAdjunto = useCallback(async (clave: string, tarea: Promise<ChatAdjunto>) => {
    try {
      const adjunto = await tarea;
      setPendientes(prev =>
        prev.map(p => (p.id === clave ? { ...p, estado: "listo", adjunto, avance: 100 } : p)),
      );
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "No se pudo subir el archivo.";
      setErrorAdjunto(mensaje);
      setPendientes(prev => prev.map(p => (p.id === clave ? { ...p, estado: "error", error: mensaje } : p)));
    }
  }, []);

  const agregarArchivos = useCallback((archivos: ArchivoNuevo[]) => {
    if (!archivos.length) return;
    setErrorAdjunto(null);
    const errores: string[] = [];
    const validos: File[] = [];
    for (let i = 0; i < archivos.length; i++) {
      const normalizado = normalizarArchivoRIA(archivos[i].archivo, i + 1);
      const err = validarArchivoRIA(normalizado);
      if (err) {
        errores.push(err);
        continue;
      }
      validos.push(normalizado);
    }
    const disponibles = Math.max(0, MAX_ADJUNTOS_RIA - pendientesRef.current.length);
    if (validos.length > disponibles) {
      errores.push(`Puedes adjuntar máximo ${MAX_ADJUNTOS_RIA} archivos por mensaje.`);
    }
    const lote = validos.slice(0, disponibles).map(archivo => {
      const esImg = esImagenRIA(archivo);
      return {
        id: crypto.randomUUID(),
        archivo,
        nombre: archivo.name,
        tamano: archivo.size,
        esImagen: esImg,
        previewUrl: esImg ? URL.createObjectURL(archivo) : undefined,
      };
    });
    if (errores.length) setErrorAdjunto(errores.join(" "));
    if (!lote.length) return;

    setPendientes(prev => [
      ...prev,
      ...lote.map(({ id, nombre, tamano, esImagen, previewUrl }) => ({
        id,
        nombre,
        tamano,
        esImagen,
        previewUrl,
        estado: "subiendo" as const,
        avance: 0,
      })),
    ]);

    void procesarLote(lote, ({ id, archivo }) =>
      subirAdjunto(
        id,
        api.postRIAAdjunto(archivo, avance => {
          setPendientes(prev => prev.map(p => (p.id === id ? { ...p, avance } : p)));
        }),
      ),
    );
  }, [subirAdjunto]);

  const quitarPendiente = useCallback((id: string) => {
    setPendientes(prev => {
      const objetivo = prev.find(p => p.id === id);
      if (objetivo?.previewUrl) URL.revokeObjectURL(objetivo.previewUrl);
      return prev.filter(p => p.id !== id);
    });
  }, []);

  const enviar = useCallback(async (valor: string, pendientesEnvio: PendienteRIA[]) => {
    const q = valor.trim();
    const listos = pendientesEnvio.filter(p => p.estado === "listo" && p.adjunto).map(p => p.adjunto as ChatAdjunto);
    if ((!q && listos.length === 0) || control.current) return;
    const c = new AbortController();
    control.current = c;
    saltarA.current = "";
    seguir.current = true;
    setEnvioEnCurso({ texto: q, adjuntos: listos });
    setRespuesta(""); setError(""); setTexto(""); setHerramienta(""); setErrorAdjunto(null);
    setPendientes([]);
    try {
      const r = await transmitirRIA<MensajeRIA>(
        { pregunta: q, ...(listos.length > 0 ? { adjuntos: listos.map(a => a.id) } : {}) },
        s => setRespuesta(t => t + s),
        c.signal,
        { herramienta: setHerramienta, pendiente: mostrarAccion },
      );
      if (!c.signal.aborted) {
        for (const p of pendientesEnvio) {
          if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
        }
        const adjuntosPersistidos = r.adjuntos_pregunta?.length ? r.adjuntos_pregunta : listos;
        setHistorial(h => [
          ...h,
          {
            id: r.pregunta_id ?? -r.id,
            rol: "user",
            cuerpo: q,
            ...(adjuntosPersistidos.length > 0 ? { adjuntos: adjuntosPersistidos } : {}),
            creado_en: r.creado_en,
          },
          r,
        ]);
      }
    } catch (e) {
      if (!c.signal.aborted) {
        setTexto(t => t.trim() ? t : q);
        setPendientes(prev => prev.length > 0 ? prev : pendientesEnvio);
        setError(e instanceof Error ? e.message : "RIA no está disponible ahora.");
      }
    } finally {
      if (control.current === c) {
        control.current = null;
        if (!c.signal.aborted) { setEnvioEnCurso(null); setRespuesta(""); setHerramienta(""); }
      }
    }
  }, [mostrarAccion]);

  useEffect(() => {
    const carga = new AbortController();
    fetch("/api/ria", { cache: "no-store", signal: carga.signal }).then(async r => {
      if (!r.ok) throw new Error();
      return await r.json() as MensajeRIA[];
    }).then(h => {
      if (carga.signal.aborted) return;
      setHistorial(h); setListo(true);
    }).catch(() => { if (!carga.signal.aborted) setError("No pudimos cargar tu conversación."); });
    void listarAccionesRIA(carga.signal).then(filas => {
      if (carga.signal.aborted) return;
      setAcciones(prev => {
        const existentes = new Map(filas.toReversed().map(a => [a.id, a]));
        for (const x of prev) existentes.set(x.id, x);
        return [...existentes.values()];
      });
    }).catch(() => {
      if (!carga.signal.aborted) mostrarAviso({ tipo: "error", titulo: "No pudimos cargar las confirmaciones de RIA." });
    });
    return () => {
      carga.abort();
      control.current?.abort();
      control.current = null;
    };
  }, [intento, mostrarAviso]);

  useLayoutEffect(() => {
    const campo = entrada.current;
    if (!campo || CSS.supports("field-sizing", "content")) return;
    if (!texto) campo.style.removeProperty("height");
    else {
      campo.style.height = "auto";
      campo.style.height = `${Math.max(44, campo.scrollHeight)}px`;
    }
  }, [texto]);

  useLayoutEffect(() => {
    const scroll = zona.current;
    if (!scroll) return;
    if (idMensaje && /^\d+$/.test(idMensaje) && saltarA.current !== idMensaje) {
      const mensaje = document.getElementById(`ria-${idMensaje}`);

      if (mensaje && scroll.contains(mensaje)) {
        saltarA.current = idMensaje;
        seguir.current = false;
        scroll.scrollTop += mensaje.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 20;
        return;
      }
    }
    if (seguir.current) scroll.scrollTop = scroll.scrollHeight;
  }, [historial, envioEnCurso, respuesta, error, listo, idMensaje, modoAyuda, acciones, herramienta, pendientes.length]);

  function publicar(valor: string, conAdjuntos = false) {
    if (!listo || microActivo || control.current) return;
    if (conAdjuntos && subiendoAdjunto) {
      setErrorAdjunto("Espera a que terminen de subir los archivos.");
      return;
    }
    const limpio = valor.trim();
    const listos = conAdjuntos ? pendientes.filter(p => p.estado === "listo" && Boolean(p.adjunto)) : [];
    if (!limpio && listos.length === 0) {
      if (conAdjuntos && pendientes.some(p => p.estado === "error")) {
        setErrorAdjunto("Quita el archivo con error o vuelve a adjuntarlo antes de enviar.");
      }
      return;
    }
    dictado.limpiarErrorVoz();
    if (modoAyuda) router.replace("/ria", { scroll: false });
    void enviar(limpio, listos);
  }

  const copiarMensaje = async (cuerpoMsg: string) => {
    const ok = await copiarTextoSeguro(cuerpoMsg);
    mostrarAviso({
      tipo: ok ? "exito" : "error",
      titulo: ok ? "Mensaje copiado" : "No se pudo copiar el mensaje",
      duracionMs: 2200,
    });
  };

  const guardarEdicion = async (id: number, nuevoTexto: string) => {
    setGuardandoEdicion(true);
    setErrorEdicion(null);
    try {
      const actualizado = await api.patchRIAMensaje(id, nuevoTexto);
      setHistorial(prev => prev.map(m => (m.id === id ? { ...m, ...actualizado } : m)));
      setEditandoId(null);
    } catch (err) {
      setErrorEdicion(err instanceof Error ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const confirmarBorrado = async () => {
    if (!confirmarEliminar || eliminando) return;
    const id = confirmarEliminar.id;
    setEliminando(true);
    try {
      await api.deleteRIAMensaje(id);
      setHistorial(prev => prev.filter(m => m.id !== id));
      if (editandoId === id) setEditandoId(null);
      setConfirmarEliminar(null);
      if (deshacerTimerRef.current) clearTimeout(deshacerTimerRef.current);
      setDeshacerId(id);
      deshacerTimerRef.current = setTimeout(() => {
        setDeshacerId(null);
        deshacerTimerRef.current = null;
      }, 6000);
    } catch (err) {
      mostrarAviso({
        tipo: "error",
        titulo: err instanceof Error ? err.message : "No se pudo eliminar el mensaje.",
      });
    } finally {
      setEliminando(false);
    }
  };

  const deshacerEliminacion = async () => {
    if (!deshacerId || restaurando) return;
    setRestaurando(true);
    try {
      const restaurado = await api.restaurarRIAMensaje(deshacerId);
      setHistorial(prev =>
        prev.some(m => m.id === restaurado.id)
          ? prev
          : [...prev, restaurado].sort((a, b) => a.id - b.id),
      );
      if (deshacerTimerRef.current) {
        clearTimeout(deshacerTimerRef.current);
        deshacerTimerRef.current = null;
      }
      setDeshacerId(null);
    } catch (err) {
      setDeshacerId(null);
      mostrarAviso({
        tipo: "error",
        titulo: err instanceof Error ? err.message : "Ya no se puede deshacer la eliminación.",
      });
    } finally {
      setRestaurando(false);
    }
  };

  const manejarPegado = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!listo || enviando) return;
    const archivosPegados: File[] = [];
    for (const item of Array.from(e.clipboardData?.items ?? [])) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) archivosPegados.push(f);
      }
    }
    if (archivosPegados.length === 0 && e.clipboardData?.files?.length) {
      archivosPegados.push(...Array.from(e.clipboardData.files));
    }
    if (archivosPegados.length === 0) return;
    if (!e.clipboardData.getData("text/plain")) {
      e.preventDefault();
    }
    agregarArchivos(archivosPegados.map(archivo => ({ archivo })));
  };

  const sugerencia = sugerenciaPara(perfil);
  const primerNombre = perfil?.nombre.trim().split(/\s+/)[0];
  const vacio = listo && !historial.length && !acciones.length && !enviando;
  const mostrarAyuda = modoAyuda && !enviando;

  return <>
  <section
    className={styles.chat}
    aria-label="RIA"
    onDragEnter={e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      arrastreContador.current += 1;
      setArrastrando(true);
    }}
    onDragOver={e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }}
    onDragLeave={e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      arrastreContador.current = Math.max(0, arrastreContador.current - 1);
      if (arrastreContador.current === 0) setArrastrando(false);
    }}
    onDrop={e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      arrastreContador.current = 0;
      setArrastrando(false);
      if (!listo || enviando) return;
      const archivos = Array.from(e.dataTransfer.files ?? []);
      if (archivos.length) agregarArchivos(archivos.map(archivo => ({ archivo })));
    }}
  >
    {arrastrando && (
      <div className={styles.soltarOverlay} role="status">
        Suelta aquí imágenes (JPG, PNG, WebP), PDF o texto (TXT, MD, CSV) · máx. {MAX_ADJUNTOS_RIA} archivos de 10 MB
      </div>
    )}
    <header className={styles.cabecera}>
      <MarcaRIA size={30} /><h1>RIA</h1><span>Conversación privada</span>
    </header>
    <div className={styles.mensajes} ref={zona} aria-label="Conversación con RIA"
      onLoadCapture={() => {
        if (seguir.current && zona.current && !idMensaje) {
          zona.current.scrollTop = zona.current.scrollHeight;
        }
      }}
      onScroll={e => {
      const scroll = e.currentTarget;
      seguir.current = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 48;
    }}>
      <div className={`${styles.hilo} ${vacio || mostrarAyuda ? styles.hiloVacio : ""}`}>
        {!listo && !error && <div role="status" aria-label="Cargando conversación"><Esqueleto filas={3} /></div>}
        {mostrarAyuda && <div className={styles.saludo}>
          <h2>¿Qué quieres saber de RConcept?</h2>
          <div className={styles.fichas}>{preguntasAyudaRIA(perfil?.es_admin === true).map(ficha =>
            <button key={ficha} type="button" className={styles.sugerencia} onClick={() => publicar(ficha)} disabled={!listo || !perfil || microActivo}>
              {ficha}<ArrowRight size={15} aria-hidden="true" />
            </button>
          )}</div>
          {historial.length > 0 && <Boton variante="fantasma" tamano="sm" onClick={() => router.replace("/ria", { scroll: false })}>Volver a la conversación</Boton>}
        </div>}
        {vacio && !mostrarAyuda && <div className={styles.saludo}>
          <h2>{primerNombre ? `¿En qué te ayudo, ${primerNombre}?` : "¿En qué te ayudo?"}</h2>
          <button type="button" className={styles.sugerencia} onClick={() => publicar(sugerencia)} disabled={microActivo}>
            {sugerencia}<ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>}
        {!mostrarAyuda && historial.map(m => {
          const esUsuario = m.rol === "user";
          const esPersistido = m.id > 0;
          const estaEditando = editandoId === m.id;
          const tieneAdjuntos = (m.adjuntos?.length ?? 0) > 0;
          const resumenMsg = m.cuerpo.trim() || "Mensaje con adjunto";

          return (
            <AccionesMensaje
              key={m.id}
              propio={esUsuario}
              bloque={!esUsuario}
              resumen={resumenMsg}
              puedeCopiar={Boolean(m.cuerpo.trim())}
              puedeEditar={esUsuario && esPersistido}
              puedeEliminar={esUsuario && esPersistido}
              editando={estaEditando}
              copiarRIA={!esUsuario}
              onCopiar={esUsuario ? () => void copiarMensaje(m.cuerpo) : undefined}
              onEditar={() => {
                setErrorEdicion(null);
                setEditandoId(m.id);
              }}
              onEliminar={() => setConfirmarEliminar({ id: m.id, resumen: resumenMsg })}
            >
              <article
                id={`ria-${m.id}`}
                className={`${styles.mensaje} ${esUsuario ? styles.propia : ""} ${esUsuario && tieneAdjuntos ? styles.propiaConAdjuntos : ""}`}
                aria-label={esUsuario ? "Tu mensaje" : "Respuesta de RIA"}
              >
                {estaEditando ? (
                  <EditorMensaje
                    valorInicial={m.cuerpo}
                    permitirVacio={tieneAdjuntos}
                    guardando={guardandoEdicion}
                    error={errorEdicion}
                    onGuardar={nuevo => void guardarEdicion(m.id, nuevo)}
                    onCancelar={() => {
                      setEditandoId(null);
                      setErrorEdicion(null);
                    }}
                  />
                ) : esUsuario ? (
                  <>
                    {m.cuerpo ? <p>{m.cuerpo}</p> : null}
                    {tieneAdjuntos && (
                      <div className={styles.adjuntosLista}>
                        {m.adjuntos?.map(adj => (
                          <AdjuntoVista key={adj.id} adjunto={adj} propio urlArchivo={api.urlAdjuntoRIA(adj.id)} />
                        ))}
                      </div>
                    )}
                    <MarcaEditado fecha={m.editado_en} />
                  </>
                ) : (
                  <RespuestaRIA texto={m.cuerpo} rutas={[]} />
                )}
              </article>
            </AccionesMensaje>
          );
        })}
        {!mostrarAyuda && acciones.map(x => <TarjetaAccionRIA
          key={x.id} accion={x} ocupada={ocupadas.includes(x.id)} error={erroresAccion[x.id]} onDecidir={confirmar => void decidir(x, confirmar)}
        />)}
        {envioEnCurso && <>
          <article
            className={`${styles.mensaje} ${styles.propia} ${envioEnCurso.adjuntos.length > 0 ? styles.propiaConAdjuntos : ""}`}
            aria-label="Tu mensaje"
          >
            {envioEnCurso.texto ? <p>{envioEnCurso.texto}</p> : null}
            {envioEnCurso.adjuntos.length > 0 && (
              <div className={styles.adjuntosLista}>
                {envioEnCurso.adjuntos.map(adj => (
                  <AdjuntoVista key={adj.id} adjunto={adj} propio urlArchivo={api.urlAdjuntoRIA(adj.id)} />
                ))}
              </div>
            )}
          </article>
          {respuesta ? <article className={styles.mensaje} aria-label="Respuesta de RIA"><RespuestaRIA texto={respuesta} transmitiendo /></article> : herramienta ? <ProgresoHerramientaRIA texto={herramienta} /> : <p role="status" className={styles.pensando}>Pensando</p>}
        </>}
        {error && <div role="alert" className={styles.error}>{error} {!listo && <Boton variante="secundario" tamano="sm" onClick={() => { setError(""); setIntento(n => n + 1); }}>Reintentar</Boton>}</div>}
      </div>
    </div>
    <div className={styles.pie}>
      {deshacerId !== null && (
        <BarraDeshacer
          restaurando={restaurando}
          onDeshacer={() => void deshacerEliminacion()}
          onCerrar={() => {
            if (deshacerTimerRef.current) {
              clearTimeout(deshacerTimerRef.current);
              deshacerTimerRef.current = null;
            }
            setDeshacerId(null);
          }}
        />
      )}
      {errorAdjunto && (
        <p className={styles.errorAdjunto} role="alert">
          <span>{errorAdjunto}</span>
          <button type="button" className={styles.errorCerrar} onClick={() => setErrorAdjunto(null)} aria-label="Cerrar aviso">
            <X size={14} strokeWidth={2} />
          </button>
        </p>
      )}
      {pendientes.length > 0 && (
        <div className={adjuntosStyles.pendientes} data-rc-chips-ria>
          {pendientes.map(p => (
            <div
              key={p.id}
              className={`${adjuntosStyles.pendiente} ${p.estado === "error" ? adjuntosStyles.pendienteError : ""}`}
              title={p.nombre}
            >
              <span className={adjuntosStyles.pendienteIcono} aria-hidden="true">
                {p.esImagen && p.previewUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={p.previewUrl} alt="" className={adjuntosStyles.pendienteMiniatura} />
                ) : (
                  <FileText size={20} strokeWidth={1.75} />
                )}
              </span>
              <span className={adjuntosStyles.pendienteTexto}>
                <span className={adjuntosStyles.pendienteNombre}>{p.nombre}</span>
                {p.estado === "subiendo" && (p.avance !== undefined
                  ? <progress className={adjuntosStyles.progresoChat} aria-label={`Subida de ${p.nombre}`} max={100} value={p.avance} />
                  : <span className={adjuntosStyles.pendienteEstado}>Guardando…</span>)}
                {p.estado === "error" && <span className={adjuntosStyles.pendienteEstado} title={p.error}>{p.error || "No se subió"}</span>}
                {p.estado === "listo" && <span className={adjuntosStyles.pendienteEstado}>{fmtPeso(p.tamano)}</span>}
              </span>
              <button
                type="button"
                className={adjuntosStyles.pendienteQuitar}
                aria-label={`Quitar ${p.nombre}`}
                disabled={enviando}
                onClick={() => quitarPendiente(p.id)}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      )}
      <form className={styles.form} data-rc-compositor onSubmit={e => { e.preventDefault(); publicar(texto, true); }}>
        <MenuAdjuntos
          modo="ria"
          onArchivos={agregarArchivos}
          onError={m => setErrorAdjunto(m)}
          deshabilitado={!listo || enviando || microActivo}
        />
        <div className={styles.cajaEntrada} data-rc-placeholder="Escribe a RIA…">
          <textarea ref={entrada} aria-label="Mensaje para RIA" placeholder="Escribe a RIA…" rows={1} maxLength={2000}
            value={texto} onChange={e => setTexto(e.currentTarget.value)} onPaste={manejarPegado} onKeyDown={e => {
              if (esComposicionIME(e.nativeEvent)) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                publicar(texto, true);
              }
            }} />
        </div>
        <button type="button" className={styles.micro} data-rc-compositor-boton aria-label={dictado.estado === "grabando" ? "Detener dictado" : "Dictar mensaje"}
          aria-pressed={dictado.estado === "grabando"} disabled={!listo || enviando || dictado.estado === "iniciando" || dictado.estado === "procesando"} onClick={dictado.alternar}>
          {dictado.estado === "grabando" ? <Square size={17} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
        </button>
        <button type="submit" className={styles.enviar} data-rc-compositor-boton aria-label="Enviar a RIA" disabled={!listo || (!texto.trim() && !hayListos) || subiendoAdjunto || enviando || microActivo}><ArrowUp size={20} aria-hidden="true" /></button>
      </form>
      {dictado.errorVoz ? <p role="alert" className={styles.error}>{dictado.errorVoz}</p> : microActivo && <p role="status" className={styles.voz}>{dictado.estado === "grabando" ? "Escuchando…" : dictado.estado === "iniciando" ? "Activando micrófono…" : "Transcribiendo…"}</p>}
    </div>
  </section>

    <Modal
      abierto={confirmarEliminar !== null}
      titulo="Eliminar mensaje"
      descripcion={
        confirmarEliminar?.resumen
          ? `¿Seguro que quieres eliminar «${confirmarEliminar.resumen.slice(0, 80)}${confirmarEliminar.resumen.length > 80 ? "…" : ""}»?`
          : "¿Seguro que quieres eliminar este mensaje?"
      }
      onCerrar={() => !eliminando && setConfirmarEliminar(null)}
      accionSecundaria={
        <Boton variante="secundario" onClick={() => setConfirmarEliminar(null)} disabled={eliminando}>
          Cancelar
        </Boton>
      }
      accionPrimaria={
        <Boton variante="peligro" onClick={() => void confirmarBorrado()} disabled={eliminando}>
          {eliminando ? "Eliminando…" : "Eliminar"}
        </Boton>
      }
    />
  </>;
}
