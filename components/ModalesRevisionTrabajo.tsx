"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, FolderOpen, Trash2 } from "lucide-react";
import { api, type ApiError } from "@/lib/api";
import type { ReferenciaDriveTrabajo, Tarea } from "@/lib/types";
import { type DialogoPicker, traducirErrorGooglePicker } from "@/lib/google-picker";
import { abrirSelectorGoogleDrive, resolverReferenciaDriveSeleccionada } from "@/components/PickerDriveCliente";
import { EditorAdjuntos } from "@/components/AdjuntosAsignacion";
import { subirAdjunto, type AdjuntoLocal } from "@/lib/adjuntos-asignacion";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import { AvisoCuentaDrive } from "@/components/ui/AvisoCuentaDrive";
import { Boton } from "@/components/ui/Boton";
import { Campo } from "@/components/ui/Campo";
import { EnlaceDrive } from "@/components/ui/EnlaceDrive";
import { Modal } from "@/components/ui/Modal";
import { useAviso } from "@/components/ui/Aviso";
import styles from "@/app/(app)/admin/admin.module.css";

const MAX_DRIVE_RECHAZO = 5;

export function ModalAceptarTrabajo({
  tarea,
  onCerrar,
  onAceptada,
}: {
  tarea: Tarea;
  onCerrar: () => void;
  onAceptada: (actualizada: Tarea) => void;
}) {
  const { mostrarAviso } = useAviso();
  const [minutosInput, setMinutosInput] = useState(tarea.cantidad ? String(tarea.cantidad) : "");
  const [aceptando, setAceptando] = useState(false);

  const confirmar = async () => {
    if (aceptando) return;
    const esMinuto = tarea.tipo?.unidad === "minuto";
    let cantAceptada: number | undefined = undefined;

    if (esMinuto) {
      const num = parseInt(minutosInput, 10);
      if (isNaN(num) || num < 1 || num > 1440) {
        mostrarAviso({
          tipo: "error",
          titulo: "Minutos requeridos",
          texto: "Ingresa entre 1 y 1440 minutos.",
        });
        return;
      }
      cantAceptada = num;
    }

    setAceptando(true);
    try {
      const actualizada = await api.adminAceptarTarea(tarea.id, cantAceptada);
      mostrarAviso({ tipo: "exito", titulo: "Entrega aceptada", texto: "Se anotó en la factura abierta." });
      onAceptada(actualizada);
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudo aceptar la entrega",
        texto: e.message || "Intenta de nuevo.",
      });
    } finally {
      setAceptando(false);
    }
  };

  return (
    <Modal
      abierto={true}
      titulo="Aceptar y anotar en factura"
      descripcion={`El valor de este trabajo se anotará en la factura abierta de ${tarea.asignado?.nombre || "la persona"}.`}
      onCerrar={() => {
        if (!aceptando) onCerrar();
      }}
      accionPrimaria={
        <Boton variante="primario" cargando={aceptando} onClick={() => void confirmar()}>
          Aceptar entrega
        </Boton>
      }
      accionSecundaria={
        <Boton variante="secundario" onClick={onCerrar} disabled={aceptando}>
          Cancelar
        </Boton>
      }
    >
      <div
        className={styles.modalForm}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !aceptando) {
            e.preventDefault();
            void confirmar();
          }
        }}
      >
        <div style={{ fontSize: 13, color: "var(--rc-texto)" }}>
          <strong>Trabajo:</strong> {tarea.titulo}
        </div>
        <div style={{ fontSize: 13, color: "var(--rc-texto)" }}>
          <strong>Persona:</strong> {tarea.asignado?.nombre || "—"}
        </div>
        {tarea.nota_persona && (
          <div className={styles.reviewNota}>
            <strong>Nota de la persona:</strong> {tarea.nota_persona}
          </div>
        )}

        {tarea.tipo?.unidad === "minuto" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--rc-esp-8)" }}>
            <Campo
              etiqueta="Minutos grabados aceptados *"
              type="number"
              min={1}
              max={1440}
              value={minutosInput}
              onChange={(e) => setMinutosInput(e.target.value)}
            />
            <div style={{ fontSize: 12, color: "var(--rc-texto-secundario)" }}>
              Reportó {tarea.cantidad || 0} min. Puedes ajustarlos antes de aceptar.
            </div>
            {Boolean(parseInt(minutosInput, 10)) && (
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--rc-exito-texto)" }}>
                Total a anotar:{" "}
                <span style={{ whiteSpace: "nowrap" }}>
                  ${"\u00A0"}
                  {((parseInt(minutosInput, 10) || 0) * (tarea.tipo?.precio || 0)).toLocaleString("es-CO")}
                </span>
                <span style={{ fontSize: 12, fontWeight: "normal", color: "var(--rc-texto-secundario)", marginLeft: 6 }}>
                  ({parseInt(minutosInput, 10)} min × ${"\u00A0"}
                  {(tarea.tipo?.precio || 0).toLocaleString("es-CO")})
                </span>
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--rc-exito-texto)" }}>
            Total a anotar:{" "}
            <span style={{ whiteSpace: "nowrap" }}>
              ${"\u00A0"}
              {(tarea.tipo?.precio || 0).toLocaleString("es-CO")}
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function ModalRechazarTrabajo({
  tarea,
  onCerrar,
  onRechazada,
}: {
  tarea: Tarea;
  onCerrar: (recargar?: boolean) => void;
  onRechazada: (actualizada: Tarea) => void;
}) {
  const { mostrarAviso } = useAviso();
  const [motivo, setMotivo] = useState("");
  const [locales, setLocales] = useState<AdjuntoLocal[]>([]);
  const [driveItems, setDriveItems] = useState<ReferenciaDriveTrabajo[]>([]);
  const [grabando, setGrabando] = useState(false);
  const [avisoCuentaDrive, setAvisoCuentaDrive] = useState(false);
  const [abriendoPicker, setAbriendoPicker] = useState(false);
  const [errorPicker, setErrorPicker] = useState("");
  const [error, setError] = useState("");
  const [guardadoId, setGuardadoId] = useState<number | null>(null);
  const [rechazando, setRechazando] = useState(false);

  const sucio = Boolean(
    !guardadoId && (motivo.trim() !== "" || locales.length > 0 || driveItems.length > 0 || grabando),
  );
  const { confirmarSalida, limpiarRegistro } = useCambiosSinGuardar(sucio);

  const pickerDialogo = useRef<DialogoPicker | null>(null);
  const pickerVigente = useRef(true);

  useEffect(() => {
    pickerVigente.current = true;
    return () => {
      pickerVigente.current = false;
      try {
        pickerDialogo.current?.setVisible(false);
        pickerDialogo.current?.dispose?.();
      } catch {
        // Ignorar limpieza
      }
      pickerDialogo.current = null;
    };
  }, []);

  const cerrar = () => {
    if (rechazando || grabando || abriendoPicker) return;
    confirmarSalida(() => {
      onCerrar(guardadoId !== null);
    });
  };

  const elegirDrive = async () => {
    if (abriendoPicker || rechazando || driveItems.length >= MAX_DRIVE_RECHAZO) return;
    setErrorPicker("");
    setAbriendoPicker(true);
    try {
      await abrirSelectorGoogleDrive({
        clienteId: tarea.cliente_id ?? undefined,
        multiselect: true,
        maxItems: Math.max(1, MAX_DRIVE_RECHAZO - driveItems.length),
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
        onSeleccion: async (elementos) => {
          const resueltos = await Promise.all(elementos.map((el) => resolverReferenciaDriveSeleccionada(el)));
          if (!pickerVigente.current) return;
          setAbriendoPicker(false);
          setDriveItems((prev) => {
            const ids = new Set(prev.map((x) => x.id));
            const nuevos: ReferenciaDriveTrabajo[] = [];
            for (const el of resueltos) {
              if (ids.has(el.id)) continue;
              ids.add(el.id);
              nuevos.push({
                id: el.id,
                nombre: el.nombre,
                url: el.url,
                tipo: el.tipo,
                ...(el.ruta ? { ruta: el.ruta } : {}),
              });
            }
            return [...prev, ...nuevos].slice(0, MAX_DRIVE_RECHAZO);
          });
        },
      });
    } catch (err) {
      if (!pickerVigente.current) return;
      setAbriendoPicker(false);
      const apiErr = err as ApiError;
      if (apiErr.codigo === "drive_no_conectado") {
        setErrorPicker("Conecta el Drive del equipo en Gestión → Equipo.");
      } else if (apiErr.codigo === "drive_sin_organizar") {
        setErrorPicker("Organiza el Drive del equipo en Gestión → Equipo.");
      } else {
        setErrorPicker(traducirErrorGooglePicker(err));
      }
    }
  };

  const confirmar = async () => {
    if (rechazando || grabando || abriendoPicker) return;
    if (!guardadoId && !motivo.trim()) {
      mostrarAviso({ tipo: "error", titulo: "Motivo obligatorio" });
      return;
    }

    setRechazando(true);
    setError("");
    try {
      let historialId = guardadoId;
      let rechazada: Tarea | null = null;
      if (!historialId) {
        rechazada = await api.adminRechazarTarea(tarea.id, motivo.trim(), driveItems);
        historialId = rechazada.rechazo_actual?.historial_id ?? null;
      }

      if (locales.length > 0 && historialId) {
        let fallos = 0;
        for (const archivo of locales) {
          const ajustar = (campos: Partial<AdjuntoLocal>) =>
            setLocales((prev) => prev.map((x) => (x.id === archivo.id ? { ...x, ...campos } : x)));
          ajustar({ avance: 0, error: undefined });
          try {
            await subirAdjunto(tarea.id, archivo, (avance) => ajustar({ avance }), {
              origen: "rechazo",
              historialId,
            });
            setLocales((prev) => prev.filter((x) => x.id !== archivo.id));
          } catch (e) {
            fallos++;
            ajustar({ error: e instanceof Error ? e.message : "No se pudo subir este archivo." });
          }
        }
        if (fallos > 0) {
          setGuardadoId(historialId);
          setError("El rechazo quedó guardado. Reintenta subir los archivos pendientes o quítalos.");
          return;
        }
      }

      mostrarAviso({ tipo: "info", titulo: "Entrega devuelta por corregir" });
      limpiarRegistro();
      onRechazada(rechazada ?? { ...tarea, estado: "rechazada", motivo_rechazo: motivo.trim() });
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e.message || "No se pudo devolver la entrega.");
      mostrarAviso({
        tipo: "error",
        titulo: "No se pudo devolver la entrega",
        texto: e.message || "Intenta de nuevo.",
      });
    } finally {
      setRechazando(false);
    }
  };

  return (
    <Modal
      abierto={true}
      titulo="Devolver para corregir"
      descripcion={`La persona verá el motivo y podrá corregir «${tarea.titulo}».`}
      onCerrar={cerrar}
      accionPrimaria={
        <Boton
          variante="peligro"
          cargando={rechazando}
          disabled={grabando || abriendoPicker}
          onClick={() => void confirmar()}
        >
          {guardadoId ? "Reintentar subida" : "Devolver entrega"}
        </Boton>
      }
      accionSecundaria={
        <Boton variante="secundario" onClick={cerrar} disabled={rechazando || grabando || abriendoPicker}>
          {guardadoId ? "Cerrar" : "Cancelar"}
        </Boton>
      }
    >
      <div
        className={styles.modalForm}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !rechazando && !grabando && !abriendoPicker) {
            e.preventDefault();
            void confirmar();
          }
        }}
      >
        <div>
          <Campo
            etiqueta="Motivo de corrección *"
            como="textarea"
            filas={3}
            placeholder="Ej. El audio tiene ruido de viento o falta el corte final…"
            value={motivo}
            disabled={rechazando || guardadoId !== null}
            onChange={(e) => setMotivo(e.target.value.slice(0, 500))}
          />
          <div style={{ fontSize: 12, color: "var(--rc-texto-secundario)", textAlign: "right", marginTop: 4 }}>
            {motivo.length} / 500
          </div>
        </div>

        <div className={styles.rechazoAdjuntosBloque}>
          <EditorAdjuntos
            locales={locales}
            cambiar={setLocales}
            quitar={(a) => setLocales((prev) => prev.filter((x) => x.id !== a.id))}
            cantidad={locales.length}
            bloqueado={rechazando}
            onGrabando={setGrabando}
            tituloSeccion="Audio, imágenes o video (opcional)"
            compacto={true}
          />
        </div>

        {guardadoId === null && (
          <div className={styles.rechazoAdjuntosBloque}>
            <div className={styles.rechazoDriveCabecera}>
              <h3>Elemento de Drive (opcional)</h3>
              {!avisoCuentaDrive && (
                <Boton
                  variante="secundario"
                  tamano="sm"
                  cargando={abriendoPicker}
                  disabled={rechazando || grabando || driveItems.length >= MAX_DRIVE_RECHAZO}
                  onClick={() => {
                    setErrorPicker("");
                    setAvisoCuentaDrive(true);
                  }}
                >
                  <FolderOpen size={15} strokeWidth={1.75} aria-hidden="true" />
                  Elegir de Drive
                </Boton>
              )}
            </div>
            {avisoCuentaDrive && (
              <AvisoCuentaDrive
                abriendo={abriendoPicker}
                onCancelar={() => setAvisoCuentaDrive(false)}
                onContinuar={() => {
                  setAvisoCuentaDrive(false);
                  void elegirDrive();
                }}
              />
            )}
            {errorPicker && (
              <p className={styles.errorTexto} role="alert">
                {errorPicker}
              </p>
            )}
            {driveItems.length > 0 && (
              <ul className={styles.rechazoDriveLista} aria-label="Elementos de Drive adjuntos al rechazo">
                {driveItems.map((d) => (
                  <li key={d.id} className={styles.rechazoDriveItem}>
                    <div className={styles.rechazoDriveInfo}>
                      {d.tipo === "carpeta" ? (
                        <FolderOpen size={15} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <FileText size={15} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span title={d.nombre}>{d.nombre}</span>
                    </div>
                    <div className={styles.rechazoDriveAcciones}>
                      <EnlaceDrive enlace={d.url} etiqueta="Abrir" />
                      <Boton
                        variante="peligro"
                        tamano="sm"
                        disabled={rechazando}
                        aria-label={`Quitar ${d.nombre}`}
                        onClick={() => setDriveItems((prev) => prev.filter((x) => x.id !== d.id))}
                      >
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" /> Quitar
                      </Boton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && (
          <p className={styles.errorTexto} role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
