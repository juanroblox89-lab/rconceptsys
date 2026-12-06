"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/api";
import type { Factura, ResumenFacturasPersona, Tarea } from "@/lib/types";
import { LineasFactura, montoFactura, ordenarPagos, PagoRegistrado, periodoFactura } from "@/components/pagos/DetalleFactura";
import { useAviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/Boton";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { Modal } from "@/components/ui/Modal";
import styles from "@/components/pagos/pagos.module.css";

interface ConfirmacionPago {
  factura: Factura;
  persona: string;
  periodo: string;
}

interface ConfirmacionQuitarLinea {
  factura: Factura;
  linea: Tarea;
  persona: string;
}

function mismaFactura(confirmada: Factura, actual: Factura) {
  if (actual.estado !== "abierta" || actual.total !== confirmada.total) return false;
  const lineas = new Map(confirmada.lineas?.map((linea) => [linea.id, linea.precio_congelado]));
  const actuales = actual.lineas ?? [];
  return lineas.size === actuales.length &&
    actuales.every((linea) => lineas.has(linea.id) && lineas.get(linea.id) === linea.precio_congelado);
}

export function AdminFacturas({ personaInicial }: { personaInicial: string | null }) {
  const [facturas, setFacturas] = useState<ResumenFacturasPersona[]>([]);
  const [estado, setEstado] = useState<"cargando" | "error" | "lista">("cargando");
  const [intento, setIntento] = useState(0);
  const [personaExpandida, setPersonaExpandida] = useState(personaInicial);
  const [confirmacion, setConfirmacion] = useState<ConfirmacionPago | null>(null);
  const [pagando, setPagando] = useState(false);
  const [lineaPorQuitar, setLineaPorQuitar] = useState<ConfirmacionQuitarLinea | null>(null);
  const [quitando, setQuitando] = useState(false);
  const enCurso = useRef(false);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const { mostrarAviso } = useAviso();

  useEffect(() => {
    let vigente = true;
    api.adminGetFacturas().then(
      (lista) => {
        if (!vigente) return;
        setFacturas(lista);
        setEstado("lista");
      },
      () => { if (vigente) setEstado("error"); },
    );
    return () => { vigente = false; };
  }, [intento]);

  function recargar() {
    setEstado("cargando");
    setIntento((n) => n + 1);
  }

  function cerrarConfirmacion() {
    if (!enCurso.current) setConfirmacion(null);
  }

  function cerrarQuitarLinea() {
    if (!enCurso.current) setLineaPorQuitar(null);
  }

  async function confirmarQuitarLinea() {
    if (!lineaPorQuitar || enCurso.current) return;
    const { factura, linea, persona } = lineaPorQuitar;
    enCurso.current = true;
    setQuitando(true);
    try {
      const actualizada = await api.adminQuitarLineaFactura(factura.id, linea.id);
      setFacturas((lista) => lista.map((resumen) => resumen.factura_abierta?.id === actualizada.id
        ? {
            ...resumen,
            factura_abierta: actualizada,
            total_pendiente: actualizada.total,
          }
        : resumen));
      mostrarAviso({
        tipo: "exito",
        titulo: "Trabajo quitado de la factura",
        texto: `${persona} · ${montoFactura(actualizada.total)} por pagar`,
      });
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: "No pudimos quitar el trabajo de la factura",
        texto: "Revisa el estado actualizado de la factura e inténtalo de nuevo.",
      });
      recargar();
    } finally {
      enCurso.current = false;
      setQuitando(false);
      setLineaPorQuitar(null);
      requestAnimationFrame(() => encabezado.current?.focus({ preventScroll: true }));
    }
  }

  async function confirmarPago() {
    if (!confirmacion || enCurso.current) return;
    const { factura } = confirmacion;
    enCurso.current = true;
    setPagando(true);
    let seEnvioPago = false;
    try {
      const actual = await api.adminGetFactura(factura.id);
      if (!mismaFactura(factura, actual)) {
        mostrarAviso({
          tipo: "info",
          titulo: "La factura cambió",
          texto: "Revisa los datos actualizados antes de registrar el pago.",
        });
        recargar();
        return;
      }
      seEnvioPago = true;
      const pagada = await api.adminPagarFactura(factura.id);
      setFacturas((lista) => lista.map((resumen) => resumen.factura_abierta?.id === pagada.id
        ? {
            ...resumen,
            factura_abierta: null,
            total_pendiente: 0,
            pagadas: [pagada, ...(resumen.pagadas ?? []).filter((pago) => pago.id !== pagada.id)],
          }
        : resumen));
      mostrarAviso({ tipo: "exito", titulo: "Factura marcada como pagada", texto: confirmacion.persona });
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: seEnvioPago ? "No pudimos confirmar el registro" : "No pudimos comprobar la factura",
        texto: "Revisa el estado actualizado de la factura antes de volver a intentarlo.",
      });
      recargar();
    } finally {
      enCurso.current = false;
      setPagando(false);
      setConfirmacion(null);
      requestAnimationFrame(() => encabezado.current?.focus({ preventScroll: true }));
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="facturas-equipo">
      <h2 id="facturas-equipo" className={styles.titulo} tabIndex={-1} ref={encabezado}>Facturación por persona</h2>
      {estado === "cargando" && <div role="status" aria-label="Cargando las facturas"><Esqueleto filas={4} /></div>}
      {estado === "error" && (
        <div className={styles.grupo}>
          <p role="alert">No pudimos cargar las facturas. Revisa la conexión e inténtalo de nuevo.</p>
          <div className={styles.acciones}><Boton variante="secundario" onClick={recargar}>Volver a cargar</Boton></div>
        </div>
      )}
      {estado === "lista" && (facturas.length ? (
        <div className={styles.grupo}>
          {facturas.map((resumen) => {
            const expandida = resumen.perfil_id === personaExpandida;
            const id = `facturas-${resumen.perfil_id}`;
            const nombre = resumen.perfil.nombre;
            const abierta = resumen.factura_abierta;
            const lineas = abierta?.lineas ?? [];
            const pagadas = ordenarPagos(resumen.pagadas ?? []);

            return (
              <article key={resumen.perfil_id} className={styles.persona}>
                <button
                  type="button"
                  className={styles.resumen}
                  aria-expanded={expandida}
                  aria-controls={id}
                  onClick={() => setPersonaExpandida(expandida ? null : resumen.perfil_id)}
                >
                  <span className={styles.datos}>
                    <strong>{nombre}</strong>
                    <span className={styles.secundario}>{resumen.perfil.correo}</span>
                  </span>
                  <span className={styles.importe}>
                    <strong>{montoFactura(resumen.total_pendiente)}</strong>
                    <span className={styles.secundario}>Por pagar</span>
                  </span>
                  <ChevronDown className={styles.flecha} size={16} aria-hidden="true" />
                </button>
                <div id={id} hidden={!expandida}>
                  {expandida && (
                    <div className={styles.detallePersona}>
                      <div className={styles.grupo}>
                        <h3 className={styles.subtitulo}>Trabajos por pagar</h3>
                        {abierta && lineas.length ? (
                          <>
                            <LineasFactura
                              lineas={lineas}
                              persona={resumen.perfil_id}
                              onQuitarLinea={(linea) => setLineaPorQuitar({ factura: abierta, linea, persona: nombre })}
                              quitandoLineaId={quitando ? lineaPorQuitar?.linea.id ?? null : null}
                            />
                            <div className={styles.acciones}>
                              <Boton onClick={() => setConfirmacion({ factura: abierta, persona: nombre, periodo: periodoFactura(abierta) })}>
                                Marcar como pagada
                              </Boton>
                            </div>
                          </>
                        ) : <p className={styles.secundario}>No hay trabajos pendientes de pago.</p>}
                      </div>
                      <div className={styles.grupo}>
                        <h3 className={styles.subtitulo}>Pagos registrados</h3>
                        {pagadas.length ? pagadas.map((factura) => <PagoRegistrado key={factura.id} factura={factura} persona={resumen.perfil_id} />) : (
                          <p className={styles.secundario}>Todavía no hay pagos registrados para esta persona.</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : <p className={styles.secundario}>No hay facturas del equipo para mostrar.</p>)}

      {confirmacion && (
        <Modal
          titulo="Confirmar pago de factura"
          descripcion="Confirma cuando hayas realizado el pago. Este registro no se puede deshacer."
          onCerrar={pagando ? undefined : cerrarConfirmacion}
          accionPrimaria={<Boton onClick={confirmarPago} cargando={pagando} textoCargando="Registrando…">Confirmar pago</Boton>}
          accionSecundaria={<Boton variante="secundario" onClick={cerrarConfirmacion} disabled={pagando}>Cancelar</Boton>}
        >
          <dl className={styles.confirmacion}>
            <div><dt>Persona</dt><dd>{confirmacion.persona}</dd></div>
            <div><dt>Monto</dt><dd>{montoFactura(confirmacion.factura.total)} COP</dd></div>
            <div><dt>Periodo</dt><dd>{confirmacion.periodo}</dd></div>
          </dl>
          {pagando && <p role="status" className={styles.secundario}>Guardando el registro de pago…</p>}
        </Modal>
      )}
      {lineaPorQuitar && (
        <Modal
          titulo="Quitar trabajo de la factura"
          descripcion={
            lineaPorQuitar.linea.asignado_a
              ? "Este trabajo dejará de sumarse al total por pagar de esta persona. El trabajo no se borrará del sistema."
              : "Esta línea dejará de sumarse al total por pagar de esta persona."
          }
          onCerrar={quitando ? undefined : cerrarQuitarLinea}
          accionPrimaria={
            <Boton variante="peligro" onClick={confirmarQuitarLinea} cargando={quitando} textoCargando="Quitando…">
              Quitar de la factura
            </Boton>
          }
          accionSecundaria={<Boton variante="secundario" onClick={cerrarQuitarLinea} disabled={quitando}>Cancelar</Boton>}
        >
          <dl className={styles.confirmacion}>
            <div><dt>Persona</dt><dd>{lineaPorQuitar.persona}</dd></div>
            <div><dt>Trabajo</dt><dd>{lineaPorQuitar.linea.titulo}</dd></div>
            <div>
              <dt>Monto</dt>
              <dd>
                {lineaPorQuitar.linea.precio_congelado == null
                  ? "Sin monto"
                  : `${montoFactura(lineaPorQuitar.linea.precio_congelado)} COP`}
              </dd>
            </div>
          </dl>
          {quitando && <p role="status" className={styles.secundario}>Actualizando la factura…</p>}
        </Modal>
      )}
    </section>
  );
}
