"use client";

import { opcionPersona } from "@/lib/avatar-identidad";
import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import { Selector, opcionesSelector } from "@/components/ui/Selector";
import { useEffect, useState, useCallback } from "react";
import { Check, FileText, FolderOpen, Plus } from "lucide-react";
import { api } from "@/lib/api";
import estilosTarea from "@/app/(app)/tareas/tareas.module.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BotonArchivoTrabajo } from "./AccionesDiciembre";
import { fechaEntrega } from "@/lib/fecha-entrega";
import { FilaTrabajo } from "@/components/FilaTrabajo";
import { BotonPedirDeNuevo, ModalPedirDeNuevo } from "@/components/PedirDeNuevoTrabajo";
import { ModalAceptarTrabajo, ModalRechazarTrabajo } from "@/components/ModalesRevisionTrabajo";
import flujo from "@/components/FlujoTrabajo.module.css";
import { Perfil, Tarea } from "@/lib/types";
import { GuionTrabajo } from "@/components/GuionTrabajo";
import { elementosEntregaDrive } from "@/lib/referencias-trabajo";
import { claseChipRol } from "@/lib/roles-estilo";
import { Boton } from "@/components/ui/Boton";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { Chip } from "@/components/ui/Chip";
import { EnlaceDrive } from "@/components/ui/EnlaceDrive";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { CarpetaDriveTarea } from "@/components/ui/CarpetaDriveTarea";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";
import { useAviso } from "@/components/ui/Aviso";
import styles from "@/app/(app)/admin/admin.module.css";

export interface AdminTareasProps {
  embedded?: boolean;
}

export function AdminTareas({ embedded = false }: AdminTareasProps) {
  const router = useRouter();
  const [cargando, setCargando] = useState(true);
  const { mostrarAviso } = useAviso();

  const [miembros, setMiembros] = useState<Perfil[]>([]);
  const [archivadas, setArchivadas] = useState(false);
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [tareaAReabrir, setTareaAReabrir] = useState<Tarea | null>(null);
  const [whatsappPorTarea, setWhatsappPorTarea] = useState<
    Record<number, { estado: "cargando" | "listo" | "error"; url: string; nombre: string }>
  >({});

  // Filtros
  const [filtroPersona, setFiltroPersona] = useState<string>("");
  const [filtroEstado, setFiltroEstado] = useState<string>("");

  // Modales compartidos Aceptar y Rechazar
  const [modalAceptarTarea, setModalAceptarTarea] = useState<Tarea | null>(null);
  const [tareaARechazar, setTareaARechazar] = useState<Tarea | null>(null);

  const cargarDatos = useCallback(async () => {
    try {
      const [m, tRes] = await Promise.all([api.adminGetMiembros(), api.adminGetTareas({ archivadas })]);
      setMiembros(Array.isArray(m) ? m : []);
      setTareas(tRes?.tareas || []);
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudieron cargar las tareas",
      });
    } finally {
      setCargando(false);
    }
  }, [mostrarAviso, archivadas]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("nueva") === "1") {
      router.replace(`/trabajos/nuevo?desde=tareas&persona=${encodeURIComponent(sp.get("persona") ?? "")}`);
    }
  }, [router]);

  const [destino, setDestino] = useState("");
  useEffect(() => {
    const sincronizar = () => setDestino(new URLSearchParams(window.location.search).get("tarea") ?? "");
    sincronizar();
    window.addEventListener("hashchange", sincronizar);
    return () => window.removeEventListener("hashchange", sincronizar);
  }, []);
  useEffect(() => {
    if (!cargando && destino) document.getElementById(`tarea-${destino}`)?.scrollIntoView({ block: "nearest" });
  }, [cargando, destino]);

  useEffect(() => {
    const idsWa = tareas.filter((t) => t.estado === "hecha" && t.metodo_entrega === "whatsapp").map((t) => t.id);
    if (idsWa.length === 0) return;
    let activo = true;
    for (const id of idsWa) {
      void api
        .getTareaWhatsApp(id)
        .then((res) => {
          if (!activo) return;
          setWhatsappPorTarea((prev) => ({
            ...prev,
            [id]: {
              estado: "listo",
              url: typeof res?.url === "string" ? res.url : "",
              nombre: typeof res?.nombre === "string" ? res.nombre : "",
            },
          }));
        })
        .catch(() => {
          if (!activo) return;
          setWhatsappPorTarea((prev) => ({
            ...prev,
            [id]: { estado: "error", url: "", nombre: "" },
          }));
        });
    }
    return () => {
      activo = false;
    };
  }, [tareas]);

  const tareasPorRevisar = archivadas ? [] : tareas.filter((t) => t.estado === "hecha");
  const tareasFiltradas = tareas.filter((t) => {
    if (filtroPersona && t.asignado_a !== filtroPersona) return false;
    if (filtroEstado && t.estado !== filtroEstado) return false;
    return true;
  });

  const miembrosAprobados = miembros.filter((m) => m.estado === "aprobado" && !m.es_admin);
  const botonArchivados = (
    <Boton
      variante="secundario"
      aria-pressed={archivadas}
      onClick={() => {
        setFiltroEstado("");
        setCargando(true);
        setArchivadas((v) => !v);
      }}
    >
      {archivadas ? "Ver tareas activas" : "Archivados"}
    </Boton>
  );
  const botonAsignar = (
    <Boton variante="primario" onClick={() => router.push(`/trabajos/nuevo?desde=${embedded ? "admin" : "tareas"}`)}>
      <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
      Asignar trabajo
    </Boton>
  );

  return (
    <div className={embedded ? "" : styles.container}>
      {!embedded ? (
        <CabeceraPagina
          titulo="Gestión de tareas"
          acciones={
            <>
              {botonAsignar}
              {botonArchivados}
            </>
          }
        />
      ) : (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--rc-esp-8)", flexWrap: "wrap", marginBottom: "var(--rc-esp-16)" }}>
          {botonAsignar}
          {botonArchivados}
        </div>
      )}

      {cargando ? (
        <div style={{ maxWidth: 840, margin: "2rem auto", width: "100%" }}>
          <Esqueleto filas={5} />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--rc-esp-20)" }}>
          {/* 1. Bandeja Por Revisar */}
          {!archivadas && (
            <section className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <h2 className={styles.sectionTitle} style={{ color: "var(--rc-acento-texto)" }}>
                  Bandeja por revisar ({tareasPorRevisar.length})
                </h2>
              </div>

              {tareasPorRevisar.length === 0 ? (
                <Tarjeta variante="vacia" tituloVacio="Todo revisado" />
              ) : (
                <div className={styles.bandejaReviewGrid}>
                  {tareasPorRevisar.map((t) => {
                    const elementosEntregados = elementosEntregaDrive(t);
                    const waInfo = whatsappPorTarea[t.id];
                    const nombreEntrega = waInfo?.nombre || t.asignado?.nombre || "quien entregó";
                    return (
                      <article
                        key={t.id}
                        id={`tarea-${t.id}`}
                        className={`${styles.reviewCard} ${destino === String(t.id) ? estilosTarea.tareaResaltada : ""}`}
                      >
                        <div className={styles.reviewHeader}>
                          <span className={styles.reviewPersona}>{t.asignado?.nombre || "Miembro"}</span>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <Chip punto={false} className={claseChipRol(t.tipo?.rol ?? t.tipo?.clave)}>
                              {t.tipo?.rol?.nombre || t.tipo?.nombre || "Trabajo"}
                            </Chip>
                            {t.cliente && (
                              <Chip punto={false} className="rc-chip--neutro">
                                {t.cliente.nombre}
                              </Chip>
                            )}
                          </div>
                        </div>

                        <div className={styles.reviewTitulo}>{t.titulo}</div>
                        {t.descripcion && t.descripcion !== t.titulo && (
                          <div className={styles.reviewDescripcion}>{t.descripcion}</div>
                        )}
                        {fechaEntrega(t) && <p className={flujo.ayuda}>{fechaEntrega(t)?.relativa}</p>}
                        {reglasTrabajo(t.tipo).permite_guion && <GuionTrabajo guion={t.guion} />}

                        {t.tipo?.unidad === "minuto" && (
                          <div style={{ fontSize: 12, color: "var(--rc-acento-texto)", fontWeight: 600 }}>
                            Minutos grabados reportados: {t.cantidad || 0} min
                          </div>
                        )}

                        {t.nota_persona && (
                          <div className={styles.reviewNota}>
                            <strong>Nota de la persona:</strong> {t.nota_persona}
                          </div>
                        )}

                        <div className={styles.reviewEntregaCaja}>
                          {t.metodo_entrega === "whatsapp" ? (
                            <>
                              <div className={styles.entregaDriveBloque}>
                                <span className={styles.entregaWhatsappChip}>
                                  <IconoWhatsApp size={14} />
                                  Entregado por WhatsApp
                                </span>
                              </div>
                              {waInfo?.estado === "listo" && waInfo.url ? (
                                <div className={styles.reviewCarpetaFila}>
                                  <EnlaceExterno href={waInfo.url} className="rc-btn rc-btn--secundario rc-btn--sm">
                                    <IconoWhatsApp size={14} />
                                    Abrir WhatsApp de {nombreEntrega}
                                  </EnlaceExterno>
                                </div>
                              ) : waInfo?.estado === "listo" ? (
                                <p className={styles.whatsappNoDisponible}>
                                  WhatsApp de {nombreEntrega} no disponible (sin número válido configurado).
                                </p>
                              ) : waInfo?.estado === "error" ? (
                                <p className={styles.whatsappNoDisponible}>
                                  No pudimos consultar el WhatsApp de {nombreEntrega}.
                                </p>
                              ) : null}
                            </>
                          ) : elementosEntregados.length > 0 ? (
                            <ul className={styles.reviewEntregaLista} aria-label="Elementos entregados en Drive">
                              {elementosEntregados.map((el) => (
                                <li key={el.id || el.url} className={styles.reviewEntregaItem}>
                                  <span className={styles.entregaDriveNombre}>
                                    {el.tipo === "carpeta" ? (
                                      <FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" />
                                    ) : (
                                      <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                                    )}
                                    <span>{el.nombre}</span>
                                  </span>
                                  <EnlaceDrive
                                    enlace={el.url}
                                    etiqueta={
                                      el.tipo !== "carpeta" && /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(el.nombre ?? "")
                                        ? "Ver video"
                                        : "Abrir en Drive"
                                    }
                                  />
                                </li>
                              ))}
                            </ul>
                          ) : null}

                          <div className={styles.reviewCarpetaFila}>
                            <CarpetaDriveTarea tarea={t} />
                          </div>
                        </div>

                        <div className={styles.reviewValor}>
                          <span>Valor:</span>
                          <span className={styles.reviewValorMonto}>
                            {t.tipo?.unidad === "minuto" && t.cantidad && t.tipo?.precio
                              ? `$${"\u00A0"}${(t.cantidad * t.tipo.precio).toLocaleString("es-CO")} (${t.cantidad} min × $${"\u00A0"}${t.tipo.precio.toLocaleString("es-CO")})`
                              : `$${"\u00A0"}${(t.tipo?.precio || 0).toLocaleString("es-CO")}`}
                          </span>
                        </div>

                        <div className={styles.reviewAcciones}>
                          <Link className="rc-btn rc-btn--secundario rc-btn--sm" href={`/trabajos/${t.id}?desde=tareas`}>
                            Abrir
                          </Link>
                          <Boton variante="peligro" tamano="sm" onClick={() => setTareaARechazar(t)}>
                            Rechazar
                          </Boton>
                          <Boton variante="primario" tamano="sm" onClick={() => setModalAceptarTarea(t)}>
                            <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                            {t.tipo?.unidad === "minuto" ? "Revisar y aceptar" : "Aceptar"}
                          </Boton>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2. Listado general de tareas con filtros */}
          <section className={styles.section}>
            <div className={styles.sectionHeaderRow}>
              <h2 className={styles.sectionTitle}>
                {archivadas ? "Tareas archivadas" : "Todas las tareas"} ({tareasFiltradas.length})
              </h2>

              <div className={flujo.filtrosTrabajo}>
                <Selector
                  etiqueta="Filtrar por persona"
                  valor={filtroPersona}
                  onCambio={(seleccion) => setFiltroPersona(seleccion)}
                  opciones={[{ valor: "", etiqueta: "Todas las personas" }, ...miembrosAprobados.map(opcionPersona)]}
                />

                <Selector
                  etiqueta="Filtrar por estado"
                  valor={filtroEstado}
                  onCambio={(seleccion) => setFiltroEstado(seleccion)}
                  opciones={opcionesSelector(
                    <>
                      <option value="">Todo estado</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="hecha">Por revisar</option>
                      <option value="rechazada">Por corregir</option>
                      <option value="aceptada">Aceptada</option>
                      <option value="cancelada">Cancelada</option>
                    </>,
                  )}
                />
              </div>
            </div>

            {tareasFiltradas.length === 0 ? (
              <Tarjeta
                variante="vacia"
                tituloVacio="Sin tareas con estos filtros"
                textoVacio="Intenta ajustando los filtros de persona o estado."
              />
            ) : (
              <ul className={flujo.listaTrabajos}>
                {tareasFiltradas.map((t) => (
                  <FilaTrabajo
                    key={t.id}
                    tarea={t}
                    origen={embedded ? "admin" : "tareas"}
                    id={t.estado === "hecha" && !archivadas ? undefined : `tarea-${t.id}`}
                    resaltado={destino === String(t.id)}
                    accion={
                      <>
                        {t.estado === "aceptada" && !archivadas && (
                          <BotonPedirDeNuevo id={t.id} onClick={() => setTareaAReabrir(t)} />
                        )}
                        <BotonArchivoTrabajo
                          tarea={t}
                          admin
                          onCambio={() => setTareas((prev) => prev.filter((item) => item.id !== t.id))}
                          onDeshacer={() => void cargarDatos()}
                        />
                      </>
                    }
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tareaAReabrir && (
        <ModalPedirDeNuevo
          tarea={tareaAReabrir}
          onCerrar={() => setTareaAReabrir(null)}
          onGuardado={(actual) => {
            setTareas((prev) =>
              archivadas ? prev.filter((t) => t.id !== actual.id) : prev.map((t) => (t.id === actual.id ? actual : t)),
            );
            setTareaAReabrir(null);
            mostrarAviso({ tipo: "exito", titulo: "El trabajo volvió a pendiente" });
          }}
        />
      )}

      {modalAceptarTarea && (
        <ModalAceptarTrabajo
          tarea={modalAceptarTarea}
          onCerrar={() => setModalAceptarTarea(null)}
          onAceptada={() => {
            setModalAceptarTarea(null);
            void cargarDatos();
          }}
        />
      )}

      {tareaARechazar && (
        <ModalRechazarTrabajo
          tarea={tareaARechazar}
          onCerrar={(recargar) => {
            setTareaARechazar(null);
            if (recargar) void cargarDatos();
          }}
          onRechazada={() => {
            setTareaARechazar(null);
            void cargarDatos();
          }}
        />
      )}
    </div>
  );
}
