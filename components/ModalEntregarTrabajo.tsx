"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText, FolderOpen, Link2, Trash2 } from "lucide-react";
import { reglasTrabajo } from "@/lib/especificaciones-trabajo";
import { api } from "@/lib/api";
import { DriveArchivo, MetodoEntrega, ReferenciaDriveTrabajo, Tarea } from "@/lib/types";
import { type DialogoPicker, traducirErrorGooglePicker } from "@/lib/google-picker";
import { abrirPickerTrabajador } from "@/lib/picker-trabajador";
import { normalizarUrlEnlace } from "@/lib/drive-equipo";
import {
  MAX_ELEMENTOS_ENTREGA_DRIVE,
  elementosEntregaDrive,
  idElementoDrive,
  inferirTipoDrive,
} from "@/lib/referencias-trabajo";
import { AvisoCuentaDrive } from "@/components/ui/AvisoCuentaDrive";
import { Boton } from "@/components/ui/Boton";
import { Campo } from "@/components/ui/Campo";
import { EnlaceDrive, errorEnlaceDrive } from "@/components/ui/EnlaceDrive";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";
import { Modal } from "@/components/ui/Modal";
import { useAviso } from "@/components/ui/Aviso";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import { CampoPublicaciones, enlacesDeTexto } from "./AccionesDiciembre";
import styles from "@/app/(app)/tareas/tareas.module.css";

function seleccionInicialDeTarea(t: Tarea): ReferenciaDriveTrabajo[] {
  const fuente = t.estado === "pendiente" ? t.borrador_entrega : t.borrador_entrega ?? t;
  return elementosEntregaDrive(fuente);
}

function firmaElementosDrive(lista: ReferenciaDriveTrabajo[]): string {
  return lista.map((x) => `${x.id}:${normalizarUrlEnlace(x.url)}`).join("|");
}

export function ModalEntregarTrabajo({
  tarea,
  onCerrar,
  onEntregada,
}: {
  tarea: Tarea;
  onCerrar: () => void;
  onEntregada: (actualizada: Tarea) => void;
}) {
  const borrador = tarea.estado === "pendiente" ? tarea.borrador_entrega : (tarea.borrador_entrega ?? null);
  const metodoInicial: MetodoEntrega =
    borrador?.metodo_entrega === "whatsapp" || (!borrador && tarea.metodo_entrega === "whatsapp")
      ? "whatsapp"
      : "drive";
  const selInicial = seleccionInicialDeTarea(tarea);
  const notaInicial = borrador?.nota ?? tarea.nota_persona ?? "";
  const cantInicial = borrador?.cantidad ?? tarea.cantidad;
  const minInicial = cantInicial ? String(cantInicial) : "";
  const pubInicial = (tarea.publicaciones ?? []).map((p) => p.url).join("\n");

  const [metodoEntrega, setMetodoEntrega] = useState<MetodoEntrega>(metodoInicial);
  const [nota, setNota] = useState(notaInicial);
  const [minutos, setMinutos] = useState(minInicial);
  const [publicaciones, setPublicaciones] = useState(pubInicial);
  const [seleccionDrive, setSeleccionDrive] = useState<ReferenciaDriveTrabajo[]>(selInicial);
  const [avisoCuentaDrive, setAvisoCuentaDrive] = useState(false);
  const [mostrarPegar, setMostrarPegar] = useState(false);
  const [enlaceManual, setEnlaceManual] = useState("");
  const [nombreManual, setNombreManual] = useState("");
  const [abriendoPicker, setAbriendoPicker] = useState(false);
  const [errorPicker, setErrorPicker] = useState("");
  const [mostrarCarpetaEquipo, setMostrarCarpetaEquipo] = useState(false);
  const [archivosEquipo, setArchivosEquipo] = useState<DriveArchivo[]>([]);
  const [cargandoEquipo, setCargandoEquipo] = useState(false);
  const [errorEquipo, setErrorEquipo] = useState("");
  const [pilaCarpetas, setPilaCarpetas] = useState<Array<{ id?: string; nombre: string }>>([]);
  const [whatsappInfo, setWhatsappInfo] = useState<{
    estado: "cargando" | "listo" | "error";
    url: string;
    nombre: string;
  }>({ estado: "cargando", url: "", nombre: "" });
  const [enviando, setEnviando] = useState(false);

  const [inicial] = useState(() => ({
    metodo: metodoInicial,
    nota: notaInicial,
    minutos: minInicial,
    driveFirma: firmaElementosDrive(selInicial),
    pub: pubInicial,
  }));

  const sucio =
    metodoEntrega !== inicial.metodo ||
    nota !== inicial.nota ||
    minutos !== inicial.minutos ||
    firmaElementosDrive(seleccionDrive) !== inicial.driveFirma ||
    publicaciones !== inicial.pub ||
    enlaceManual.trim() !== "" ||
    nombreManual.trim() !== "";

  const { confirmarSalida, limpiarRegistro } = useCambiosSinGuardar(sucio);
  const { mostrarAviso } = useAviso();

  const pickerDialogo = useRef<DialogoPicker | null>(null);
  const pickerVigente = useRef(true);
  const tokenSelectorRef = useRef<string>("");
  const whatsappSolicitudRef = useRef(0);

  useEffect(() => {
    pickerVigente.current = true;
    return () => {
      pickerVigente.current = false;
      try {
        pickerDialogo.current?.setVisible(false);
        pickerDialogo.current?.dispose?.();
      } catch {
        // Ignorar limpieza previa
      }
      pickerDialogo.current = null;
    };
  }, []);

  const cargarContactoWhatsApp = useCallback(async (tareaId: number) => {
    const ticket = ++whatsappSolicitudRef.current;
    setWhatsappInfo({ estado: "cargando", url: "", nombre: "" });
    try {
      const res = await api.getTareaWhatsApp(tareaId);
      if (whatsappSolicitudRef.current !== ticket) return;
      setWhatsappInfo({
        estado: "listo",
        url: typeof res?.url === "string" ? res.url : "",
        nombre: typeof res?.nombre === "string" ? res.nombre : "",
      });
    } catch {
      if (whatsappSolicitudRef.current !== ticket) return;
      setWhatsappInfo({ estado: "error", url: "", nombre: "" });
    }
  }, []);

  useEffect(() => {
    const ticket = ++whatsappSolicitudRef.current;
    api
      .getTareaWhatsApp(tarea.id)
      .then((res) => {
        if (whatsappSolicitudRef.current !== ticket) return;
        setWhatsappInfo({
          estado: "listo",
          url: typeof res?.url === "string" ? res.url : "",
          nombre: typeof res?.nombre === "string" ? res.nombre : "",
        });
      })
      .catch(() => {
        if (whatsappSolicitudRef.current !== ticket) return;
        setWhatsappInfo({ estado: "error", url: "", nombre: "" });
      });
  }, [tarea.id]);

  const cerrar = () => {
    if (enviando || abriendoPicker) return;
    confirmarSalida(() => {
      whatsappSolicitudRef.current++;
      tokenSelectorRef.current = "";
      onCerrar();
    });
  };

  const agregarElementosDrive = (nuevos: ReferenciaDriveTrabajo[]): boolean => {
    let aviso = "";
    let agregados = 0;
    setSeleccionDrive((prev) => {
      const ids = new Set(prev.map((x) => x.id));
      const urls = new Set(prev.map((x) => normalizarUrlEnlace(x.url)));
      const salida = [...prev];
      let duplicado = false;
      let excedido = false;
      for (const el of nuevos) {
        const claveUrl = normalizarUrlEnlace(el.url);
        if (ids.has(el.id) || urls.has(claveUrl)) {
          duplicado = true;
          continue;
        }
        if (salida.length >= MAX_ELEMENTOS_ENTREGA_DRIVE) {
          excedido = true;
          break;
        }
        ids.add(el.id);
        urls.add(claveUrl);
        salida.push(el);
        agregados++;
      }
      if (excedido) {
        aviso = `Puedes entregar hasta ${MAX_ELEMENTOS_ENTREGA_DRIVE} elementos de Drive.`;
      } else if (duplicado && agregados === 0) {
        aviso = "Ese elemento ya está en tu entrega.";
      }
      return salida;
    });
    if (aviso) {
      setErrorPicker(aviso);
      return false;
    }
    setErrorPicker("");
    return agregados > 0;
  };

  const handleElegirDeDrive = async () => {
    if (abriendoPicker || enviando || seleccionDrive.length >= MAX_ELEMENTOS_ENTREGA_DRIVE) return;
    setErrorPicker("");
    setAbriendoPicker(true);
    try {
      await abrirPickerTrabajador({
        tareaId: tarea.id,
        multiselect: true,
        maxItems: Math.max(1, MAX_ELEMENTOS_ENTREGA_DRIVE - seleccionDrive.length),
        dialogoRef: pickerDialogo,
        vigenteRef: pickerVigente,
        onAbrir: () => {
          if (pickerVigente.current) setAbriendoPicker(false);
        },
        onCancelar: () => {
          if (pickerVigente.current) setAbriendoPicker(false);
        },
        onError: (msg) => {
          if (!pickerVigente.current) return;
          setAbriendoPicker(false);
          setErrorPicker(msg);
        },
        onSeleccion: (elementos, accessToken) => {
          if (!pickerVigente.current) return;
          setAbriendoPicker(false);
          if (accessToken) tokenSelectorRef.current = accessToken;
          const nuevos: ReferenciaDriveTrabajo[] = elementos.map((el) => ({
            id: el.id,
            nombre: el.nombre,
            url: el.url,
            tipo: el.tipo,
          }));
          agregarElementosDrive(nuevos);
          setMostrarPegar(false);
          setEnlaceManual("");
          setMostrarCarpetaEquipo(false);
        },
      });
    } catch (err) {
      if (!pickerVigente.current) return;
      setAbriendoPicker(false);
      setErrorPicker(traducirErrorGooglePicker(err));
    }
  };

  const cargarCarpetaEquipo = async (carpetaId?: string, nombre?: string, retroceder = false) => {
    setCargandoEquipo(true);
    setErrorEquipo("");
    try {
      const lista = await api.getTareaDriveArchivos(tarea.id, carpetaId);
      setArchivosEquipo(Array.isArray(lista) ? lista : []);
      if (!retroceder) {
        if (!carpetaId) {
          setPilaCarpetas([{ id: undefined, nombre: "Carpeta del trabajo" }]);
        } else {
          setPilaCarpetas((prev) => [...prev, { id: carpetaId, nombre: nombre || "Carpeta" }]);
        }
      }
    } catch (err) {
      setErrorEquipo(err instanceof Error ? err.message : "No se pudo abrir la carpeta del trabajo.");
    } finally {
      setCargandoEquipo(false);
    }
  };

  const handleAbrirCarpetaEquipo = () => {
    if (mostrarCarpetaEquipo) {
      setMostrarCarpetaEquipo(false);
      return;
    }
    setMostrarCarpetaEquipo(true);
    void cargarCarpetaEquipo();
  };

  const handleRetrocederCarpeta = () => {
    if (pilaCarpetas.length <= 1) return;
    const nuevaPila = pilaCarpetas.slice(0, -1);
    const destino = nuevaPila[nuevaPila.length - 1];
    setPilaCarpetas(nuevaPila);
    void cargarCarpetaEquipo(destino?.id, destino?.nombre, true);
  };

  const construirElementoManual = (urlRaw: string, nombreRaw: string): ReferenciaDriveTrabajo | null => {
    const limpio = urlRaw.trim();
    const err = errorEnlaceDrive(limpio);
    if (!limpio || err) {
      setErrorPicker(err || "Pega un enlace válido de Google Drive.");
      return null;
    }
    const id = idElementoDrive(limpio);
    if (!id) {
      setErrorPicker("El enlace de Drive debe incluir el identificador del archivo o carpeta.");
      return null;
    }
    const tipo = inferirTipoDrive(limpio);
    const nombre = nombreRaw.trim() || (tipo === "carpeta" ? "Carpeta de Drive" : "Archivo de Drive");
    return { id, nombre, url: limpio, tipo };
  };

  const aplicarEnlaceManual = () => {
    if (seleccionDrive.length >= MAX_ELEMENTOS_ENTREGA_DRIVE) {
      setErrorPicker(`Puedes entregar hasta ${MAX_ELEMENTOS_ENTREGA_DRIVE} elementos de Drive.`);
      return;
    }
    const el = construirElementoManual(enlaceManual, nombreManual);
    if (!el) return;
    if (agregarElementosDrive([el])) {
      setMostrarPegar(false);
      setEnlaceManual("");
      setNombreManual("");
    }
  };

  const reglasEntrega = reglasTrabajo(tarea.tipo);
  const soloEnlace = reglasEntrega.modo_entrega === "enlace";
  const soloDrive = reglasEntrega.requiere_entrega_drive || reglasEntrega.modo_entrega === "drive_y_enlace";
  const metodoEfectivo = soloDrive ? "drive" : metodoEntrega;
  const exigeEnlace = soloEnlace || reglasEntrega.modo_entrega === "drive_y_enlace";
  const errorEnlace = enlaceManual.trim() ? errorEnlaceDrive(enlaceManual) : null;
  const tieneCarpetaTrabajo = Boolean(
    tarea.drive_carpeta_id || tarea.drive_referencias?.some((r) => r.tipo === "carpeta" && r.id),
  );
  const puedeAgregarMasDrive = seleccionDrive.length < MAX_ELEMENTOS_ENTREGA_DRIVE;

  const handleMarcarHecha = async () => {
    if (enviando || abriendoPicker) return;

    let elementosFinales: ReferenciaDriveTrabajo[] | undefined;
    const enlaces = enlacesDeTexto(publicaciones);
    if (exigeEnlace && (!enlaces.length || (soloEnlace && enlaces.length !== 1))) {
      setErrorPicker("Pega el enlace del video publicado para entregar.");
      return;
    }
    if (!soloEnlace && metodoEfectivo === "drive") {
      const lista = [...seleccionDrive];
      if (mostrarPegar && enlaceManual.trim()) {
        if (lista.length >= MAX_ELEMENTOS_ENTREGA_DRIVE) {
          setErrorPicker(`Puedes entregar hasta ${MAX_ELEMENTOS_ENTREGA_DRIVE} elementos de Drive.`);
          return;
        }
        const manual = construirElementoManual(enlaceManual, nombreManual);
        if (!manual) return;
        const yaExiste = lista.some(
          (x) => x.id === manual.id || normalizarUrlEnlace(x.url) === normalizarUrlEnlace(manual.url),
        );
        if (yaExiste) {
          setErrorPicker("Ese elemento ya está en tu entrega.");
          return;
        }
        lista.push(manual);
      }

      if (lista.length === 0) {
        setErrorPicker("Elige al menos una carpeta o archivo de Drive, o cambia a Por WhatsApp.");
        return;
      }
      if (lista.length > MAX_ELEMENTOS_ENTREGA_DRIVE) {
        setErrorPicker(`Puedes entregar hasta ${MAX_ELEMENTOS_ENTREGA_DRIVE} elementos de Drive.`);
        return;
      }
      for (const item of lista) {
        const errSel = errorEnlaceDrive(item.url);
        if (errSel) {
          setErrorPicker(errSel);
          return;
        }
      }
      elementosFinales = lista;
    }

    const esMinuto = tarea.tipo?.unidad === "minuto";
    let cantNum: number | undefined = undefined;
    if (esMinuto) {
      const num = parseInt(minutos, 10);
      if (isNaN(num) || num < 1 || num > 1440) {
        mostrarAviso({
          tipo: "error",
          titulo: "Minutos requeridos",
          texto: "Ingresa entre 1 y 1440 minutos.",
        });
        return;
      }
      cantNum = num;
    }

    setEnviando(true);
    setErrorPicker("");
    try {
      const primero = elementosFinales?.[0];
      const actualizada = await api.postTareaHecha(tarea.id, nota.trim() || undefined, cantNum, primero?.url, {
        metodo_entrega: soloEnlace ? undefined : metodoEfectivo,
        ...(reglasEntrega.permite_enlaces_publicacion && (enlaces.length || tarea.publicaciones?.length)
          ? { publicaciones: enlaces }
          : {}),
        entrega_nombre: primero?.nombre,
        entrega_tipo: primero?.tipo,
        ...(elementosFinales ? { entrega_drive: elementosFinales } : {}),
        ...(elementosFinales && tokenSelectorRef.current ? { token_selector: tokenSelectorRef.current } : {}),
      });
      mostrarAviso({ tipo: "exito", titulo: "Entrega enviada a revisión" });
      limpiarRegistro();
      tokenSelectorRef.current = "";
      whatsappSolicitudRef.current++;
      onEntregada(actualizada);
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudo actualizar",
        texto: e.message || "Ocurrió un error al entregar la tarea.",
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto={true}
      titulo="Entregar tarea"
      descripcion={`Confirma la entrega de «${tarea.titulo}».`}
      onCerrar={cerrar}
      accionPrimaria={
        <Boton variante="primario" cargando={enviando} disabled={abriendoPicker} onClick={() => void handleMarcarHecha()}>
          Enviar a revisión
        </Boton>
      }
      accionSecundaria={
        <Boton variante="secundario" onClick={cerrar} disabled={enviando || abriendoPicker}>
          Cancelar
        </Boton>
      }
    >
      <div
        className={styles.modalContent}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !enviando && !abriendoPicker) {
            e.preventDefault();
            void handleMarcarHecha();
          }
        }}
      >
        {tarea.tipo?.unidad === "minuto" && (
          <div>
            <Campo
              etiqueta="Minutos grabados *"
              type="number"
              min={1}
              max={1440}
              placeholder="Ej. 120 (entre 1 y 1440)"
              value={minutos}
              onChange={(e) => setMinutos(e.target.value)}
              disabled={enviando}
            />
            <div style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)", marginTop: "4px" }}>
              Se cobra por minuto grabado.
            </div>
          </div>
        )}

        {!soloEnlace && !soloDrive && (
          <div
            className={styles.entregaMetodoGrupo}
            role="radiogroup"
            aria-label="Método de entrega"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const siguiente: MetodoEntrega = metodoEntrega === "drive" ? "whatsapp" : "drive";
                setMetodoEntrega(siguiente);
                setErrorPicker("");
                setAvisoCuentaDrive(false);
              }
            }}
          >
            <button
              type="button"
              role="radio"
              aria-checked={metodoEntrega === "drive"}
              className={`${styles.entregaMetodoBtn} ${metodoEntrega === "drive" ? styles.entregaMetodoActivo : ""}`}
              onClick={() => {
                setMetodoEntrega("drive");
                setErrorPicker("");
              }}
              disabled={enviando}
            >
              <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" />
              Por Drive
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={metodoEntrega === "whatsapp"}
              className={`${styles.entregaMetodoBtn} ${metodoEntrega === "whatsapp" ? styles.entregaMetodoActivo : ""}`}
              onClick={() => {
                setMetodoEntrega("whatsapp");
                setErrorPicker("");
                setAvisoCuentaDrive(false);
              }}
              disabled={enviando}
            >
              <IconoWhatsApp size={16} />
              Por WhatsApp
            </button>
          </div>
        )}

        {!soloEnlace &&
          (metodoEfectivo === "drive" ? (
            <div className={styles.driveBloque}>
              {seleccionDrive.length > 0 && (
                <>
                  <div className={styles.driveSeleccionCabecera}>
                    <span>Elementos de la entrega</span>
                    <span>
                      {seleccionDrive.length} / {MAX_ELEMENTOS_ENTREGA_DRIVE}
                    </span>
                  </div>
                  <ul className={styles.driveSeleccionLista} aria-label="Elementos de Drive para entregar">
                    {seleccionDrive.map((el) => (
                      <li key={el.id} className={styles.driveSeleccionCard}>
                        <div className={styles.driveSeleccionInfo}>
                          {el.tipo === "carpeta" ? (
                            <FolderOpen size={18} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
                          )}
                          <div className={styles.driveSeleccionTexto}>
                            <strong title={el.nombre}>{el.nombre}</strong>
                            <span>{el.tipo === "carpeta" ? "Carpeta de Drive" : "Archivo de Drive"}</span>
                          </div>
                        </div>
                        <div className={styles.driveSeleccionBotones}>
                          <EnlaceDrive enlace={el.url} etiqueta="Abrir" />
                          <Boton
                            variante="peligro"
                            tamano="sm"
                            onClick={() => {
                              setSeleccionDrive((prev) => prev.filter((x) => x.id !== el.id));
                              setErrorPicker("");
                            }}
                            disabled={enviando}
                            aria-label={`Quitar ${el.nombre}`}
                          >
                            <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" /> Quitar
                          </Boton>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {puedeAgregarMasDrive ? (
                <>
                  {avisoCuentaDrive ? (
                    <AvisoCuentaDrive
                      abriendo={abriendoPicker}
                      onCancelar={() => setAvisoCuentaDrive(false)}
                      onContinuar={() => {
                        setAvisoCuentaDrive(false);
                        void handleElegirDeDrive();
                      }}
                    />
                  ) : (
                    <div className={styles.driveAcciones}>
                      <Boton
                        variante="secundario"
                        cargando={abriendoPicker}
                        disabled={enviando}
                        onClick={() => {
                          setErrorPicker("");
                          setAvisoCuentaDrive(true);
                        }}
                      >
                        <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" />
                        {seleccionDrive.length > 0 ? "Agregar de Drive" : "Elegir de Drive"}
                      </Boton>
                      {tieneCarpetaTrabajo && (
                        <Boton
                          variante="fantasma"
                          tamano="sm"
                          disabled={enviando || abriendoPicker}
                          onClick={handleAbrirCarpetaEquipo}
                        >
                          {mostrarCarpetaEquipo ? "Ocultar carpeta del trabajo" : "Carpeta del trabajo"}
                        </Boton>
                      )}
                    </div>
                  )}

                  {mostrarCarpetaEquipo && (
                    <div className={styles.carpetaEquipoCaja} aria-label="Carpeta del trabajo en Drive">
                      <div className={styles.carpetaEquipoCabecera}>
                        <span>{pilaCarpetas[pilaCarpetas.length - 1]?.nombre || "Carpeta del trabajo"}</span>
                        {pilaCarpetas.length > 1 && (
                          <Boton variante="fantasma" tamano="sm" onClick={handleRetrocederCarpeta} disabled={cargandoEquipo}>
                            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" /> Subir
                          </Boton>
                        )}
                      </div>
                      {cargandoEquipo ? (
                        <span style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)" }} role="status">
                          Cargando elementos…
                        </span>
                      ) : errorEquipo ? (
                        <span className={styles.errorInline} role="alert">
                          {errorEquipo}
                        </span>
                      ) : archivosEquipo.length === 0 ? (
                        <span style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)" }}>
                          Esta carpeta está vacía.
                        </span>
                      ) : (
                        <ul className={styles.carpetaEquipoLista}>
                          {archivosEquipo.map((item) => (
                            <li key={item.id} className={styles.carpetaEquipoItem}>
                              <button
                                type="button"
                                className={styles.carpetaEquipoNombre}
                                onClick={() => {
                                  if (item.es_carpeta) {
                                    void cargarCarpetaEquipo(item.id, item.nombre);
                                  } else if (item.enlace) {
                                    const agregado = agregarElementosDrive([
                                      { id: item.id, url: item.enlace, nombre: item.nombre, tipo: "archivo" },
                                    ]);
                                    if (agregado) setMostrarCarpetaEquipo(false);
                                  }
                                }}
                              >
                                {item.es_carpeta ? (
                                  <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                  <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
                                )}
                                <span title={item.nombre}>{item.nombre}</span>
                              </button>
                              <Boton
                                variante="secundario"
                                tamano="sm"
                                onClick={() => {
                                  const url =
                                    item.enlace ||
                                    (item.es_carpeta
                                      ? `https://drive.google.com/drive/folders/${item.id}`
                                      : `https://drive.google.com/open?id=${item.id}`);
                                  const agregado = agregarElementosDrive([
                                    {
                                      id: item.id,
                                      url,
                                      nombre: item.nombre,
                                      tipo: item.es_carpeta ? "carpeta" : "archivo",
                                    },
                                  ]);
                                  if (agregado) setMostrarCarpetaEquipo(false);
                                }}
                              >
                                Elegir
                              </Boton>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className={styles.togglePegar}
                    aria-expanded={mostrarPegar}
                    onClick={() => {
                      setMostrarPegar((v) => !v);
                      setErrorPicker("");
                    }}
                  >
                    <Link2 size={14} strokeWidth={1.75} aria-hidden="true" />
                    {mostrarPegar ? "Ocultar enlace manual" : "Pegar enlace manualmente"}
                  </button>

                  {mostrarPegar && (
                    <div className={styles.pegarCaja}>
                      <Campo
                        etiqueta="Nombre (opcional)"
                        placeholder="Ej. Carpeta final del reel"
                        value={nombreManual}
                        onChange={(e) => setNombreManual(e.target.value.slice(0, 200))}
                        disabled={enviando}
                      />
                      <Campo
                        etiqueta="Enlace de Drive"
                        type="url"
                        inputMode="url"
                        placeholder="https://drive.google.com/..."
                        value={enlaceManual}
                        onChange={(e) => {
                          setEnlaceManual(e.target.value.slice(0, 500));
                          if (errorPicker) setErrorPicker("");
                        }}
                        error={errorEnlace ?? undefined}
                        disabled={enviando}
                      />
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <Boton variante="secundario" tamano="sm" onClick={aplicarEnlaceManual} disabled={enviando}>
                          Agregar enlace
                        </Boton>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <span style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)" }}>
                  Máximo {MAX_ELEMENTOS_ENTREGA_DRIVE} elementos por entrega. Quita uno para elegir otro.
                </span>
              )}

              {errorPicker && (
                <p className={styles.errorInline} role="alert">
                  {errorPicker}
                </p>
              )}
            </div>
          ) : (
            <div className={styles.whatsappAvisoBloque}>
              <div className={styles.whatsappAvisoBox} role="status">
                <IconoWhatsApp size={17} />
                <span>Se registrará que entregaste este trabajo por WhatsApp.</span>
              </div>
              {whatsappInfo?.estado === "cargando" ? (
                <span style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)" }} role="status">
                  Consultando contacto de WhatsApp…
                </span>
              ) : whatsappInfo?.estado === "error" ? (
                <div className={styles.whatsappContactoFila}>
                  <span className={styles.errorInline} role="alert">
                    No pudimos consultar el contacto de WhatsApp.
                  </span>
                  <Boton variante="secundario" tamano="sm" onClick={() => void cargarContactoWhatsApp(tarea.id)}>
                    Reintentar
                  </Boton>
                </div>
              ) : whatsappInfo?.url ? (
                <div className={styles.whatsappContactoFila}>
                  <EnlaceExterno href={whatsappInfo.url} className="rc-btn rc-btn--secundario rc-btn--sm">
                    <IconoWhatsApp size={15} />
                    {whatsappInfo.nombre ? `Abrir WhatsApp de ${whatsappInfo.nombre}` : "Abrir WhatsApp de quien asignó"}
                  </EnlaceExterno>
                  <span style={{ fontSize: "var(--rc-fs-etiqueta)", color: "var(--rc-texto-secundario)" }}>
                    Abrir el chat no envía nada ni marca la entrega.
                  </span>
                </div>
              ) : (
                <p className={styles.whatsappNoDisponible} role="status">
                  {whatsappInfo?.nombre
                    ? `El WhatsApp de ${whatsappInfo.nombre} no está disponible porque aún no tiene un número válido configurado.`
                    : "El contacto de WhatsApp de quien asignó este trabajo no está disponible."}
                </p>
              )}
            </div>
          ))}

        {soloEnlace ? (
          <Campo
            etiqueta="Enlace del video publicado"
            type="url"
            placeholder="https://…"
            value={publicaciones}
            onChange={(e) => setPublicaciones(e.target.value)}
            disabled={enviando}
          />
        ) : (
          reglasEntrega.permite_enlaces_publicacion && (
            <CampoPublicaciones
              valor={publicaciones}
              onCambio={setPublicaciones}
              disabled={enviando}
              requerido={exigeEnlace}
            />
          )
        )}
        {soloEnlace && errorPicker && (
          <p className={styles.errorInline} role="alert">
            {errorPicker}
          </p>
        )}
        <div>
          <Campo
            etiqueta="Nota (opcional)"
            como="textarea"
            filas={3}
            value={nota}
            onChange={(e) => setNota(e.target.value.slice(0, 500))}
            disabled={enviando}
          />
          <div className={styles.charCounter}>{nota.length} / 500</div>
        </div>
      </div>
    </Modal>
  );
}
