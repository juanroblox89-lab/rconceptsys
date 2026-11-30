"use client";

import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  FileText,
  FolderOpen,
  MessageCircle,
  Pencil,
} from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";
import { BotonArchivoTrabajo } from "./AccionesDiciembre";
import { fechaEntrega } from "@/lib/fecha-entrega";
import { api } from "@/lib/api";
import { Tarea } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { Chip } from "@/components/ui/Chip";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { Modal } from "@/components/ui/Modal";
import { EnlaceDrive } from "@/components/ui/EnlaceDrive";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { useAviso } from "@/components/ui/Aviso";
import { ReferenciasDriveTrabajo } from "@/components/ui/ReferenciasDriveTrabajo";
import { AdjuntosRechazoVista } from "@/components/AdjuntosAsignacion";
import { GuionTrabajo } from "@/components/GuionTrabajo";
import { ModalEntregarTrabajo } from "@/components/ModalEntregarTrabajo";
import { elementosEntregaDrive, enlaceReferenciaDrive } from "@/lib/referencias-trabajo";
import { claseChipRol } from "@/lib/roles-estilo";
import styles from "@/app/(app)/tareas/tareas.module.css";

type FiltroSeccion = "todas" | "activas" | "por_revisar" | "aceptadas";

export function MisTareas() {
  const router = useRouter();
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [archivadas, setArchivadas] = useState(false);
  const [filtroSeccion, setFiltroSeccion] = useState<FiltroSeccion>("todas");
  const [cargando, setCargando] = useState(true);
  const [confirmarReentrega, setConfirmarReentrega] = useState<Tarea | null>(null);
  const [modalTarea, setModalTarea] = useState<Tarea | null>(null);
  const [revirtiendoId, setRevirtiendoId] = useState<number | null>(null);
  const entregarProcesadoRef = useRef<string>("");
  const { mostrarAviso } = useAviso();

  const cargarTareas = useCallback(async () => {
    try {
      const data = await api.getTareas(undefined, archivadas);
      setTareas(Array.isArray(data) ? data : []);
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudieron cargar tus tareas",
      });
    } finally {
      setCargando(false);
    }
  }, [mostrarAviso, archivadas]);

  useEffect(() => {
    let montado = true;
    (async () => {
      try {
        const data = await api.getTareas(undefined, archivadas);
        if (!montado) return;
        const lista = Array.isArray(data) ? data : [];
        setTareas(lista);
        // Atajo desde notificaciones: /tareas?entregar=<id> abre directamente el modal de entrega
        if (!archivadas) {
          const entregarId = new URLSearchParams(window.location.search).get("entregar") ?? "";
          if (entregarId && entregarProcesadoRef.current !== entregarId) {
            const objetivo = lista.find(
              (t) => String(t.id) === entregarId && (t.estado === "pendiente" || t.estado === "rechazada"),
            );
            if (objetivo) {
              entregarProcesadoRef.current = entregarId;
              if (objetivo.estado === "rechazada") setConfirmarReentrega(objetivo);
              else setModalTarea(objetivo);
            }
          }
        }
      } catch {
        if (montado) {
          mostrarAviso({
            tipo: "error",
            titulo: "No se pudieron cargar tus tareas",
          });
        }
      } finally {
        if (montado) setCargando(false);
      }
    })();

    return () => {
      montado = false;
    };
  }, [mostrarAviso, archivadas]);

  const handleRevertirEntrega = async (t: Tarea) => {
    if (revirtiendoId !== null) return;
    setRevirtiendoId(t.id);
    try {
      const actualizada = await api.revertirEntregaTarea(t.id);
      setTareas((prev) => prev.map((x) => (x.id === actualizada.id ? actualizada : x)));
      setModalTarea(actualizada);
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudo cambiar la entrega",
        texto: e.message || "La tarea cambió de estado y ya no se puede retirar.",
      });
      await cargarTareas();
    } finally {
      setRevirtiendoId(null);
    }
  };

  const [destino, setDestino] = useState("");
  useEffect(() => {
    const sincronizar = () => setDestino(new URLSearchParams(window.location.search).get("tarea") ?? "");
    sincronizar();
    window.addEventListener("hashchange", sincronizar);
    return () => window.removeEventListener("hashchange", sincronizar);
  }, []);
  useEffect(() => {
    if (!cargando && destino) document.getElementById(`tarea-${destino}`)?.scrollIntoView({ block: "nearest" });
  }, [destino, cargando]);

  const pendientes = tareas.filter((t) => t.estado === "pendiente");
  const porRevisar = tareas.filter((t) => t.estado === "hecha");
  const porCorregir = tareas.filter((t) => t.estado === "rechazada");
  const aceptadas = tareas.filter((t) => t.estado === "aceptada");
  const activasCount = pendientes.length + porCorregir.length;

  const mostrarActivas = filtroSeccion === "todas" || filtroSeccion === "activas";
  const mostrarPorRevisar = filtroSeccion === "todas" || filtroSeccion === "por_revisar";
  const mostrarAceptadas = filtroSeccion === "todas" || filtroSeccion === "aceptadas";

  return (
    <div className={styles.container}>
      <CabeceraPagina
        titulo="Mis tareas"
        acciones={
          <Boton
            variante="secundario"
            aria-pressed={archivadas}
            onClick={() => {
              setCargando(true);
              setFiltroSeccion("todas");
              setArchivadas((v) => !v);
            }}
          >
            {archivadas ? "Ver tareas activas" : "Archivados"}
          </Boton>
        }
      />

      {!cargando && !archivadas && tareas.length > 0 && (
        <div className={styles.filtrosBarra}>
          <div className="rc-segmentos" role="tablist" aria-label="Filtrar mis tareas">
            {(
              [
                { id: "todas", etiqueta: `Todas (${tareas.length})` },
                { id: "activas", etiqueta: `Activas (${activasCount})` },
                { id: "por_revisar", etiqueta: `Por revisar (${porRevisar.length})` },
                { id: "aceptadas", etiqueta: `Aceptadas (${aceptadas.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filtroSeccion === tab.id}
                className="rc-segmento"
                onClick={() => setFiltroSeccion(tab.id)}
              >
                {tab.etiqueta}
              </button>
            ))}
          </div>
        </div>
      )}

      {cargando ? (
        <div style={{ maxWidth: 640, margin: "2rem auto", width: "100%" }}>
          <Esqueleto filas={5} />
        </div>
      ) : tareas.length === 0 ? (
        <Tarjeta variante="vacia" tituloVacio={archivadas ? "Sin tareas archivadas" : "Sin tareas asignadas"} />
      ) : (
        <>
          {/* 1. Por corregir (prioridad alta) */}
          {!archivadas && mostrarActivas && porCorregir.length > 0 && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle} style={{ color: "var(--rc-peligro-texto)" }}>
                  Por corregir ({porCorregir.length})
                </h2>
              </div>
              <div className={styles.gridPorCorregir}>
                {porCorregir.map((t) => (
                  <TarjetaTarea
                    key={t.id}
                    t={t}
                    onAbrirModal={setModalTarea}
                    onConfirmarReentrega={setConfirmarReentrega}
                    onRevertir={handleRevertirEntrega}
                    revirtiendoId={revirtiendoId}
                    onArchivo={() => setTareas((lista) => lista.filter((item) => item.id !== t.id))}
                    onDeshacerArchivo={() => void cargarTareas()}
                    destino={destino}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 2. Pendientes */}
          {!archivadas && mostrarActivas && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Pendientes ({pendientes.length})</h2>
              </div>
              {pendientes.length === 0 ? (
                <p className={styles.seccionVaciaCompacta}>Todo al día: no tienes tareas pendientes.</p>
              ) : (
                <div className={styles.grid}>
                  {pendientes.map((t) => (
                    <TarjetaTarea
                      key={t.id}
                      t={t}
                      onAbrirModal={setModalTarea}
                      onConfirmarReentrega={setConfirmarReentrega}
                      onRevertir={handleRevertirEntrega}
                      revirtiendoId={revirtiendoId}
                      onArchivo={() => setTareas((lista) => lista.filter((item) => item.id !== t.id))}
                      onDeshacerArchivo={() => void cargarTareas()}
                      destino={destino}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3. Por revisar */}
          {mostrarPorRevisar && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Por revisar ({porRevisar.length})</h2>
              </div>
              {porRevisar.length === 0 ? (
                <p className={styles.seccionVaciaCompacta}>Sin entregas por revisar.</p>
              ) : (
                <div className={styles.grid}>
                  {porRevisar.map((t) => (
                    <TarjetaTarea
                      key={t.id}
                      t={t}
                      onAbrirModal={setModalTarea}
                      onConfirmarReentrega={setConfirmarReentrega}
                      onRevertir={handleRevertirEntrega}
                      revirtiendoId={revirtiendoId}
                      onArchivo={() => setTareas((lista) => lista.filter((item) => item.id !== t.id))}
                      onDeshacerArchivo={() => void cargarTareas()}
                      destino={destino}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 4. Aceptadas */}
          {mostrarAceptadas && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Aceptadas ({aceptadas.length})</h2>
              </div>
              {aceptadas.length === 0 ? (
                <p className={styles.seccionVaciaCompacta}>Sin tareas aceptadas todavía.</p>
              ) : (
                <div className={styles.grid}>
                  {aceptadas.map((t) => (
                    <TarjetaTarea
                      key={t.id}
                      t={t}
                      onAbrirModal={setModalTarea}
                      onConfirmarReentrega={setConfirmarReentrega}
                      onRevertir={handleRevertirEntrega}
                      revirtiendoId={revirtiendoId}
                      onArchivo={() => setTareas((lista) => lista.filter((item) => item.id !== t.id))}
                      onDeshacerArchivo={() => void cargarTareas()}
                      destino={destino}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Confirmación antes de volver a entregar una tarea por corregir */}
      {confirmarReentrega && (
        <Modal
          abierto={true}
          titulo="¿Confirmas que aplicaste las correcciones?"
          descripcion={`Revisa las correcciones de «${confirmarReentrega.titulo}» antes de volver a entregarla.`}
          onCerrar={() => setConfirmarReentrega(null)}
          accionSecundaria={
            <Boton
              variante="secundario"
              onClick={() => {
                const id = confirmarReentrega.id;
                setConfirmarReentrega(null);
                router.push(`/trabajos/${id}?desde=tareas`);
              }}
            >
              Ver trabajo y correcciones
            </Boton>
          }
          accionPrimaria={
            <Boton
              variante="primario"
              onClick={() => {
                const t = confirmarReentrega;
                setConfirmarReentrega(null);
                setModalTarea(t);
              }}
            >
              Sí, continuar
            </Boton>
          }
        >
          {confirmarReentrega.motivo_rechazo && (
            <div className={styles.motivoRechazoBox} style={{ marginTop: "var(--rc-esp-8)" }}>
              <div className={styles.motivoRechazoTitulo}>Correcciones solicitadas:</div>
              <div>{confirmarReentrega.motivo_rechazo}</div>
            </div>
          )}
        </Modal>
      )}

      {/* Modal compartido para entregar tarea */}
      {modalTarea && (
        <ModalEntregarTrabajo
          tarea={modalTarea}
          onCerrar={() => setModalTarea(null)}
          onEntregada={() => {
            setModalTarea(null);
            void cargarTareas();
          }}
        />
      )}
    </div>
  );
}

function TarjetaTarea({
  t,
  onAbrirModal,
  onConfirmarReentrega,
  onRevertir,
  revirtiendoId,
  onArchivo,
  onDeshacerArchivo,
  destino,
}: {
  t: Tarea;
  onAbrirModal: (t: Tarea) => void;
  onConfirmarReentrega: (t: Tarea) => void;
  onRevertir: (t: Tarea) => void;
  revirtiendoId: number | null;
  onArchivo(): void;
  onDeshacerArchivo(): void;
  destino: string;
}) {
  const fecha = fechaEntrega(t);
  const cliente = t.cliente?.nombre ?? "Sin cliente";
  const activa = t.estado === "pendiente" || t.estado === "rechazada";
  const esPorCorregir = t.estado === "rechazada";
  const esEntregada = t.estado === "hecha" || t.estado === "aceptada";
  const rechazoDrive = t.rechazo_actual?.drive_adjuntos ?? [];
  const rechazoMedios = t.rechazo_actual?.adjuntos ?? [];
  const tieneAdjuntosRechazo = rechazoDrive.length > 0 || rechazoMedios.length > 0;
  const elementosEntregados = elementosEntregaDrive(t);
  const nivelPlazo = fecha ? (activa ? fecha.nivel : "normal") : "normal";
  const textoPlazo = !fecha
    ? null
    : activa && fecha.nivel === "vencida"
      ? fecha.etiquetaVencida
      : fecha.relativa;

  return (
    <article
      id={`tarea-${t.id}`}
      className={`${styles.tareaCard} ${esPorCorregir ? styles.tareaCardPorCorregir : ""} ${destino === String(t.id) ? styles.tareaResaltada : ""}`}
    >
      <div className={styles.tareaCabecera}>
        <div className={styles.tareaCardTop}>
          <h3 className={styles.tareaIdentidad}>
            <Avatar
              src={t.cliente?.foto_url ?? undefined}
              identidad={t.cliente?.id ?? cliente}
              nombre={cliente}
              alt=""
              tamano={40}
            />
            <span title={cliente}>{cliente}</span>
          </h3>
          <Chip punto={false} className={`${styles.tareaTipoChip} ${claseChipRol(t.tipo?.rol ?? t.tipo?.clave)}`}>
            {t.tipo?.nombre ?? "Trabajo"}
          </Chip>
        </div>

        {fecha && textoPlazo && (
          <div className={styles.tareaPlazoFila}>
            <time dateTime={fecha.iso} className={styles.entregaFecha} data-nivel={nivelPlazo}>
              {nivelPlazo === "vencida" ? (
                <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : nivelPlazo === "hoy" ? (
                <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{textoPlazo}</span>
            </time>
            {!fecha.incluyeAbsoluta && (
              <span className={styles.entregaFechaAbsoluta}>{fecha.absoluta}</span>
            )}
          </div>
        )}
      </div>

      <div className={`${styles.porCorregirCuerpo} ${esPorCorregir && tieneAdjuntosRechazo ? styles.porCorregirCuerpoConAdjuntos : ""}`}>
        <div className={styles.porCorregirPrincipal}>
          <p className={styles.tareaDescripcion}>{t.descripcion || t.titulo}</p>
          {reglasTrabajo(t.tipo).permite_guion && <GuionTrabajo guion={t.guion} />}
          {t.estado === "aceptada" && t.precio_congelado != null && (
            <div className={styles.tareaMeta}>
              <span className={styles.precioCongelado}>
                {t.tipo?.unidad === "minuto" && t.cantidad_aceptada
                  ? `${t.cantidad_aceptada} min × $${"\u00A0"}${(t.precio_unitario_congelado || 0).toLocaleString("es-CO")} = $${"\u00A0"}${t.precio_congelado.toLocaleString("es-CO")}`
                  : `$${"\u00A0"}${t.precio_congelado.toLocaleString("es-CO")}`}
              </span>
            </div>
          )}

          {esPorCorregir && t.motivo_rechazo && (
            <div className={styles.motivoRechazoBox}>
              <div>
                <div className={styles.motivoRechazoTitulo}>Motivo de corrección:</div>
                <div>{t.motivo_rechazo}</div>
              </div>
            </div>
          )}
        </div>

        {esPorCorregir && tieneAdjuntosRechazo && (
          <div className={styles.porCorregirAdjuntos}>
            {rechazoDrive.length > 0 && (
              <ul className={styles.rechazoDriveLista} aria-label="Elementos de Drive del rechazo">
                {rechazoDrive.map((d) => (
                  <li key={d.id || d.url} className={styles.rechazoDriveItem}>
                    <span className={styles.rechazoDriveItemInfo}>
                      {d.tipo === "carpeta" ? (
                        <FolderOpen size={15} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <FileText size={15} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{d.nombre}</span>
                    </span>
                    <EnlaceDrive enlace={d.url} />
                  </li>
                ))}
              </ul>
            )}
            {rechazoMedios.length > 0 && <AdjuntosRechazoVista tarea={t.id} items={rechazoMedios} compacto={false} />}
          </div>
        )}
      </div>

      {t.nota_persona && t.estado !== "pendiente" && (
        <div className={styles.notaPersonaBox}>
          <strong>Tu nota:</strong> {t.nota_persona}
        </div>
      )}

      {esEntregada && (t.metodo_entrega === "whatsapp" || elementosEntregados.length > 0) && (
        <div className={styles.entregaResumenBox}>
          {t.metodo_entrega === "whatsapp" ? (
            <span className={styles.entregaWhatsappChip}>
              <IconoWhatsApp size={14} />
              Entregado por WhatsApp
            </span>
          ) : (
            <ul className={styles.entregaDriveLista} aria-label="Elementos entregados en Drive">
              {elementosEntregados.map((el) => (
                <li key={el.id || el.url} className={styles.entregaDriveItem}>
                  <span className={styles.entregaDriveNombre}>
                    {el.tipo === "carpeta" ? (
                      <FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{el.nombre}</span>
                  </span>
                  <EnlaceDrive enlace={el.url} etiqueta={etiquetaEntrega(el)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!esEntregada && elementosEntregados.length > 0 && (
        <div className={styles.entregaResumenBox}>
          <ul className={styles.entregaDriveLista} aria-label="Elementos seleccionados en Drive">
            {elementosEntregados.map((el) => (
              <li key={el.id || el.url} className={styles.entregaDriveItem}>
                <span className={styles.entregaDriveNombre}>
                  {el.tipo === "carpeta" ? (
                    <FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{el.nombre}</span>
                </span>
                <EnlaceDrive enlace={el.url} etiqueta={etiquetaEntrega(el)} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ReferenciasDriveTrabajo tarea={t} />
      <div className={styles.tareaFooter}>
        <BotonArchivoTrabajo tarea={t} admin={false} onCambio={onArchivo} onDeshacer={onDeshacerArchivo} />
        <Link className="rc-btn rc-btn--secundario rc-btn--sm" href={`/trabajos/${t.id}?desde=tareas`}>
          {esPorCorregir ? "Corregir" : "Ver trabajo"}
        </Link>
        {t.drive_referencias != null && enlaceReferenciaDrive(t.drive_carpeta_url) && (
          <EnlaceExterno className={styles.carpetaTrabajo} href={t.drive_carpeta_url}>
            <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" /> Carpeta de entrega
          </EnlaceExterno>
        )}
        {t.estado === "hecha" && <AvisarListoRevision tareaId={t.id} />}
        {t.estado === "hecha" && (
          <Boton
            variante="secundario"
            tamano="sm"
            cargando={revirtiendoId === t.id}
            disabled={revirtiendoId !== null}
            onClick={() => onRevertir(t)}
          >
            <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            Cambiar
          </Boton>
        )}
        {activa && (
          <Boton
            variante="primario"
            tamano="sm"
            onClick={() => (esPorCorregir ? onConfirmarReentrega(t) : onAbrirModal(t))}
          >
            <Check size={14} strokeWidth={1.75} aria-hidden="true" />
            {esPorCorregir ? "Volver a entregar" : "Entregar"}
          </Boton>
        )}
      </div>
    </article>
  );
}

/** "Ver video" si lo entregado es un archivo de video; si no, "Abrir en Drive". */
function etiquetaEntrega(el: { tipo?: string | null; nombre?: string | null }): string {
  return el.tipo !== "carpeta" && /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(el.nombre ?? "") ? "Ver video" : "Abrir en Drive";
}

/** Abre WhatsApp con quien asignó el trabajo y el aviso "Ya entregué … está listo para revisión". */
function AvisarListoRevision({ tareaId }: { tareaId: number }) {
  const [estado, setEstado] = useState<"listo" | "cargando" | "sin_contacto">("listo");
  const avisar = async () => {
    // Se abre la pestaña dentro del clic para que el navegador no la bloquee.
    const ventana = window.open("", "_blank");
    setEstado("cargando");
    try {
      const res = await api.getTareaWhatsApp(tareaId, "revision");
      if (res?.url) {
        if (ventana) {
          ventana.opener = null;
          ventana.location.href = res.url;
        } else {
          window.location.href = res.url;
        }
        setEstado("listo");
        return;
      }
      ventana?.close();
      setEstado("sin_contacto");
    } catch {
      ventana?.close();
      setEstado("sin_contacto");
    }
  };
  return (
    <Boton
      variante="secundario"
      tamano="sm"
      cargando={estado === "cargando"}
      onClick={avisar}
      title={estado === "sin_contacto" ? "No encontramos el WhatsApp de quien te asignó este trabajo." : undefined}
    >
      <MessageCircle size={14} strokeWidth={1.75} aria-hidden="true" />
      {estado === "sin_contacto" ? "Sin WhatsApp" : "Avisar que está listo"}
    </Boton>
  );
}
