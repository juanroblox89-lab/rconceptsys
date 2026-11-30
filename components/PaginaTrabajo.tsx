"use client";

import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import type { Tarea } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { Modal } from "@/components/ui/Modal";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { useAviso } from "@/components/ui/Aviso";
import { CarpetaDriveTarea } from "@/components/ui/CarpetaDriveTarea";
import { ReferenciasDriveTrabajo } from "@/components/ui/ReferenciasDriveTrabajo";
import { EstadoTrabajo } from "./FilaTrabajo";
import { fechaEntrega } from "@/lib/fecha-entrega";
import { BotonArchivoTrabajo, PublicacionesTrabajo } from "./AccionesDiciembre";
import { FormularioAsignacion } from "./FormularioAsignacion";
import { AdjuntosGuardados } from "./AdjuntosAsignacion";
import { GuionTrabajo } from "./GuionTrabajo";
import { WhatsAppAsignacion } from "./WhatsAppAsignacion";
import { RoadmapHistorial } from "./RoadmapHistorial";
import { BotonPedirDeNuevo, ModalPedirDeNuevo } from "./PedirDeNuevoTrabajo";
import { ModalEntregarTrabajo } from "./ModalEntregarTrabajo";
import { ModalAceptarTrabajo, ModalRechazarTrabajo } from "./ModalesRevisionTrabajo";
import { usePerfilActual } from "./AppShell";
import styles from "./FlujoTrabajo.module.css";

function focoEnCampo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

export function PaginaTrabajo({
  id,
  origen = "asignaciones",
  persona = "",
  cliente = "",
  pedir = false,
}: {
  id?: number;
  origen?: string;
  persona?: string;
  cliente?: string;
  pedir?: boolean;
}) {
  const router = useRouter();
  const perfil = usePerfilActual();
  const { mostrarAviso } = useAviso();
  const admin = perfil?.es_admin === true && perfil.estado === "aprobado";
  const [reabrir, setReabrir] = useState(pedir);
  const [entregarAbierto, setEntregarAbierto] = useState(false);
  const [aceptarAbierto, setAceptarAbierto] = useState(false);
  const [rechazarAbierto, setRechazarAbierto] = useState(false);
  const [respuesta, setRespuesta] = useState<Tarea | string | null>(null);
  const [cambio, setCambio] = useState(0);
  const [confirmar, setConfirmar] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [error, setError] = useState("");
  const tarea = typeof respuesta === "object" ? respuesta : null;
  const clienteOrigen = /^cliente-(\d+)$/.exec(origen)?.[1];
  const volver =
    origen === "factura"
      ? admin
        ? `/admin?pestana=facturas${persona ? `&persona=${encodeURIComponent(persona)}` : ""}`
        : "/factura"
      : !admin || origen === "tareas"
        ? "/tareas"
        : origen === "admin"
          ? "/admin?pestana=tareas"
          : origen === "equipo" && persona
            ? `/equipo/${encodeURIComponent(persona)}`
            : clienteOrigen
              ? `/clientes/${clienteOrigen}`
              : "/asignaciones";
  const textoVolver =
    origen === "factura"
      ? "Volver a facturas"
      : !admin
        ? "Volver a tareas"
        : origen === "equipo"
          ? "Volver al perfil"
          : clienteOrigen
            ? "Volver al cliente"
            : origen === "tareas" || origen === "admin"
              ? "Volver a tareas"
              : "Volver a trabajos";
  const editable = admin && (tarea?.estado === "pendiente" || tarea?.estado === "rechazada");
  const puedeEntregar =
    !admin &&
    Boolean(perfil && tarea && perfil.id === tarea.asignado_a) &&
    (tarea?.estado === "pendiente" || tarea?.estado === "rechazada");
  const puedeRevisar = admin && tarea?.estado === "hecha";

  useEffect(() => {
    if (id === undefined) return;
    let activo = true;
    if (!perfil) return;
    const cargar = admin ? api.adminGetTarea(id) : api.getDetalleTarea(id);
    cargar
      .then((t) => {
        if (activo) setRespuesta(t);
      })
      .catch((e) => {
        if (activo) setRespuesta(e instanceof Error ? e.message : "No pudimos cargar el trabajo.");
      });
    return () => {
      activo = false;
    };
  }, [id, cambio, perfil, admin]);

  // Atajos de teclado contextuales en /trabajos/[id]: E (entregar), A (aceptar), R (rechazar)
  useEffect(() => {
    if (!tarea) return;
    const hayModal = entregarAbierto || aceptarAbierto || rechazarAbierto || reabrir || confirmar;
    if (hayModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || focoEnCampo(e.target)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === "e" && puedeEntregar) {
        e.preventDefault();
        setEntregarAbierto(true);
      } else if (k === "a" && puedeRevisar) {
        e.preventDefault();
        setAceptarAbierto(true);
      } else if (k === "r" && puedeRevisar) {
        e.preventDefault();
        setRechazarAbierto(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tarea, puedeEntregar, puedeRevisar, entregarAbierto, aceptarAbierto, rechazarAbierto, reabrir, confirmar]);

  async function cancelar() {
    if (!tarea || cancelando) return;
    setCancelando(true);
    setError("");
    try {
      setRespuesta(await api.adminCancelarTarea(tarea.id));
      setConfirmar(false);
      mostrarAviso({ tipo: "info", titulo: "El trabajo quedó cancelado" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cancelar el trabajo.");
    } finally {
      setCancelando(false);
    }
  }

  const fecha = tarea ? fechaEntrega(tarea) : null;
  const activa = tarea?.estado === "pendiente" || tarea?.estado === "rechazada";

  return (
    <section className={`${styles.pagina} ${styles.paginaDetalle}`}>
      <Link className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.enlace}`} href={volver}>
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
        {textoVolver}
      </Link>
      <header className={styles.cabecera}>
        <div>
          <h1>{id === undefined ? "Asignar trabajo" : tarea?.titulo ?? "Trabajo"}</h1>
          {tarea?.cliente && <p>{tarea.cliente.nombre}</p>}
        </div>
        {tarea && (
          <div className={styles.acciones}>
            <EstadoTrabajo tarea={tarea} />
            {puedeEntregar && (
              <Boton variante="primario" tamano="sm" onClick={() => setEntregarAbierto(true)}>
                <Check size={15} strokeWidth={1.75} aria-hidden="true" />
                {tarea.estado === "rechazada" ? "Volver a entregar" : "Entregar"}
              </Boton>
            )}
            {puedeRevisar && (
              <>
                <Boton variante="peligro" tamano="sm" onClick={() => setRechazarAbierto(true)}>
                  <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                  Rechazar
                </Boton>
                <Boton variante="primario" tamano="sm" onClick={() => setAceptarAbierto(true)}>
                  <Check size={15} strokeWidth={1.75} aria-hidden="true" />
                  {tarea.tipo?.unidad === "minuto" ? "Revisar y aceptar" : "Aceptar"}
                </Boton>
              </>
            )}
            <BotonArchivoTrabajo
              tarea={tarea}
              admin={admin}
              onCambio={(archivado) =>
                setRespuesta({
                  ...tarea,
                  [admin ? "archivado_en" : "archivado_asignado_en"]: archivado ? new Date().toISOString() : undefined,
                })
              }
              onDeshacer={() => setCambio((n) => n + 1)}
            />
            {admin && tarea.estado === "aceptada" && <BotonPedirDeNuevo id={tarea.id} onClick={() => setReabrir(true)} />}
          </div>
        )}
      </header>
      {typeof respuesta === "string" ? (
        <div className={styles.panel}>
          <p role="alert" className={styles.error}>
            {respuesta}
          </p>
          <Boton
            variante="secundario"
            onClick={() => {
              setRespuesta(null);
              setCambio((n) => n + 1);
            }}
          >
            Reintentar
          </Boton>
        </div>
      ) : id !== undefined && !tarea ? (
        perfil === null ? (
          <p role="alert">No pudimos comprobar tu sesión.</p>
        ) : (
          <Esqueleto filas={5} />
        )
      ) : (
        <>
          {id === undefined && perfil === null && <p role="alert">No pudimos comprobar tu sesión.</p>}
          {id === undefined && perfil && !admin && <p role="alert">Solo un administrador puede asignar trabajos.</p>}
          {editable && tarea && (
            <WhatsAppAsignacion
              id={tarea.id}
              key={`${tarea.id}:${tarea.estado}:${tarea.asignado_a}:${Boolean(tarea.guion)}`}
            />
          )}
          {((id === undefined && admin) || editable) && (
            <section className={styles.panel} aria-label={tarea ? "Editar trabajo" : "Datos de asignación"}>
              {tarea && <h2>Editar trabajo</h2>}
              <FormularioAsignacion
                key={tarea ? `${tarea.id}-${cambio}` : `${persona}:${cliente}`}
                tarea={tarea ?? undefined}
                personaInicial={persona}
                clienteInicial={cliente}
                onCerrar={() => router.push(volver)}
                onGuardar={(actual) => {
                  if (id === undefined) {
                    mostrarAviso({ tipo: "exito", titulo: "Trabajo asignado" });
                    router.push(
                      `/trabajos/${actual.id}?desde=${encodeURIComponent(origen)}&persona=${encodeURIComponent(persona)}`,
                    );
                    return;
                  }
                  setRespuesta(actual);
                  mostrarAviso({ tipo: "exito", titulo: "Cambios guardados" });
                }}
              />
            </section>
          )}
          {tarea && !editable && <ReferenciasDriveTrabajo tarea={tarea} panel />}
          {tarea && !editable && (
            <section className={styles.panel}>
              <h2>Datos del trabajo</h2>
              <dl className={styles.datosTrabajo}>
                <div>
                  <dt>Persona</dt>
                  <dd>{tarea.asignado?.nombre ?? "Sin asignar"}</dd>
                </div>
                <div>
                  <dt>Tipo de trabajo</dt>
                  <dd>{tarea.tipo?.nombre ?? "Trabajo"}</dd>
                </div>
                <div>
                  <dt>Fecha de entrega</dt>
                  <dd>
                    {fecha ? (
                      <span className={styles.plazoPill} data-nivel={activa ? fecha.nivel : "normal"}>
                        {activa && fecha.nivel === "vencida" ? fecha.etiquetaVencida : fecha.relativa}
                      </span>
                    ) : (
                      "Sin fecha límite"
                    )}
                  </dd>
                </div>
                {tarea.pieza && (
                  <div>
                    <dt>Pieza</dt>
                    <dd>{tarea.pieza.nombre}</dd>
                  </div>
                )}
                <div>
                  <dt>Especificaciones</dt>
                  <dd className={styles.textoLargo}>{tarea.descripcion || tarea.titulo}</dd>
                </div>
              </dl>
              {!admin && (reglasTrabajo(tarea.tipo).permite_guion ? <GuionTrabajo guion={tarea.guion} /> : null)}
              <AdjuntosGuardados key={tarea.id} tarea={tarea.id} esAdmin={admin} />
            </section>
          )}
          {tarea && (
            <section className={styles.panel} aria-label="Historial y entregas">
              <h2>Historial y entregas</h2>
              {admin && (reglasTrabajo(tarea.tipo).permite_guion ? <GuionTrabajo guion={tarea.guion} /> : null)}
              {!tarea.archivado_en && (
                <Link href={`/?trabajo=${tarea.id}`} className="rc-btn rc-btn--secundario rc-btn--sm">
                  Comentar en el chat del equipo
                </Link>
              )}
              <RoadmapHistorial tarea={tarea} />
              {(tarea.drive_referencias != null || !(tarea.drive_carpeta_id || tarea.drive_carpeta_url)) && (
                <CarpetaDriveTarea tarea={tarea} onActualizada={setRespuesta} />
              )}
            </section>
          )}
          {tarea && (
            <PublicacionesTrabajo
              tarea={tarea}
              editable={admin || perfil?.id === tarea.asignado_a}
              onGuardado={(publicaciones) => {
                setRespuesta({ ...tarea, publicaciones });
                mostrarAviso({ tipo: "exito", titulo: "Enlaces guardados" });
              }}
            />
          )}
          {editable && (
            <Boton
              variante="peligro"
              onClick={() => {
                setError("");
                setConfirmar(true);
              }}
            >
              Cancelar trabajo
            </Boton>
          )}
        </>
      )}
      {entregarAbierto && tarea && puedeEntregar && (
        <ModalEntregarTrabajo
          tarea={tarea}
          onCerrar={() => setEntregarAbierto(false)}
          onEntregada={(actual) => {
            setEntregarAbierto(false);
            setRespuesta(actual);
            setCambio((n) => n + 1);
          }}
        />
      )}
      {aceptarAbierto && tarea && puedeRevisar && (
        <ModalAceptarTrabajo
          tarea={tarea}
          onCerrar={() => setAceptarAbierto(false)}
          onAceptada={(actual) => {
            setAceptarAbierto(false);
            setRespuesta(actual);
            setCambio((n) => n + 1);
          }}
        />
      )}
      {rechazarAbierto && tarea && puedeRevisar && (
        <ModalRechazarTrabajo
          tarea={tarea}
          onCerrar={(recargar) => {
            setRechazarAbierto(false);
            if (recargar) setCambio((n) => n + 1);
          }}
          onRechazada={(actual) => {
            setRechazarAbierto(false);
            setRespuesta(actual);
            setCambio((n) => n + 1);
          }}
        />
      )}
      {reabrir && admin && tarea?.estado === "aceptada" && (
        <ModalPedirDeNuevo
          tarea={tarea}
          onCerrar={() => setReabrir(false)}
          onGuardado={(actual) => {
            setRespuesta(actual);
            setReabrir(false);
            mostrarAviso({ tipo: "exito", titulo: "El trabajo volvió a pendiente" });
          }}
        />
      )}
      {confirmar && (
        <Modal
          className={styles.dialogo}
          titulo="¿Cancelar este trabajo?"
          descripcion="Esta acción no se puede deshacer."
          onCerrar={() => {
            if (!cancelando) setConfirmar(false);
          }}
          accionSecundaria={
            <Boton variante="secundario" disabled={cancelando} onClick={() => setConfirmar(false)}>
              Conservar trabajo
            </Boton>
          }
          accionPrimaria={
            <Boton variante="peligro" cargando={cancelando} onClick={() => void cancelar()}>
              Sí, cancelar trabajo
            </Boton>
          }
        >
          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}
        </Modal>
      )}
    </section>
  );
}
