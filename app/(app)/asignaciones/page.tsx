"use client";

import { opcionCliente, opcionPersona } from "@/lib/avatar-identidad";
import { CampoFecha } from "@/components/ui/CamposEspeciales";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { Selector, opcionesSelector } from "@/components/ui/Selector";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CircleAlert, Filter, Plus, Search } from "lucide-react";
import { usePerfilActual } from "@/components/AppShell";
import { Boton } from "@/components/ui/Boton";
import { useAviso } from "@/components/ui/Aviso";
import { BotonArchivoTrabajo } from "@/components/AccionesDiciembre";
import { FilaTrabajo, trabajoVencido } from "@/components/FilaTrabajo";
import { BotonPedirDeNuevo, ModalPedirDeNuevo } from "@/components/PedirDeNuevoTrabajo";
import flujo from "@/components/FlujoTrabajo.module.css";
import { api } from "@/lib/api";
import { AsignacionResumen, Cliente, Perfil, Tarea } from "@/lib/types";
import { Esqueleto } from "@/components/ui/Esqueleto";
import styles from "./asignaciones.module.css";

function normalizarBusqueda(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim();
}

export default function AsignacionesPage() {
  const router = useRouter();
  const perfilActual = usePerfilActual();
  const { mostrarAviso } = useAviso();
  const [archivadas, setArchivadas] = useState(false);
  const [asignaciones, setAsignaciones] = useState<AsignacionResumen[]>([]);
  const [miembros, setMiembros] = useState<Perfil[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [destino, setDestino] = useState("");
  const [tareaAReabrir, setTareaAReabrir] = useState<Tarea | null>(null);

  useEffect(() => {
    const sincronizar = () => setDestino(new URLSearchParams(window.location.search).get("trabajo") ?? "");
    sincronizar();
    window.addEventListener("hashchange", sincronizar);
    return () => window.removeEventListener("hashchange", sincronizar);
  }, []);
  useEffect(() => {
    if (!cargando && destino) document.getElementById(`trabajo-${destino}`)?.scrollIntoView({ block: "nearest" });
  }, [cargando, destino]);

  const [busqueda, setBusqueda] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [persona, setPersona] = useState("");
  const [estado, setEstado] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const yo = perfilActual?.es_admin ? perfilActual : null;

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const consulta: { persona?: string; estado?: string; desde?: string; hasta?: string; archivadas?: boolean } = { archivadas };
      if (persona) consulta.persona = persona;
      if (estado && estado !== "vencida") consulta.estado = estado;
      if (desde) consulta.desde = desde;
      if (hasta) consulta.hasta = hasta;
      const res = await api.adminGetAsignaciones(consulta);
      setAsignaciones(Array.isArray(res?.asignaciones) ? res.asignaciones : []);
      setError(false);
    } catch {
      setError(true);
      setAsignaciones([]);
    } finally {
      setCargando(false);
    }
  }, [persona, estado, desde, hasta, archivadas]);

  useEffect(() => {
    if (perfilActual === undefined) return;
    if (perfilActual === null) {
      router.replace("/login");
      return;
    }
    if (!perfilActual.es_admin) {
      router.replace("/");
      return;
    }
    let activo = true;
    Promise.all([
      api.adminGetMiembros("aprobado").catch(() => []),
      api.adminGetClientes().catch(() => []),
    ]).then(([listaMiembros, listaClientes]) => {
      if (!activo) return;
      setMiembros(Array.isArray(listaMiembros) ? listaMiembros : []);
      setClientes(Array.isArray(listaClientes) ? listaClientes : []);
    });
    // Abrir la página apaga las novedades de Recientes.
    api.adminPostAsignacionesVistas([]).catch(() => {});
    return () => {
      activo = false;
    };
  }, [perfilActual, router]);

  useEffect(() => {
    if (!yo) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [yo, cargar]);

  const visibles = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    return asignaciones.filter((a) => {
      if (estado === "vencida" && !trabajoVencido(a.tarea)) return false;
      if (clienteId && String(a.tarea.cliente_id ?? "") !== clienteId) return false;
      if (q) {
        const hay = normalizarBusqueda(
          `${a.tarea.titulo} ${a.tarea.cliente?.nombre ?? ""} ${a.tarea.asignado?.nombre ?? ""} ${a.tarea.tipo?.nombre ?? ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [asignaciones, estado, clienteId, busqueda]);

  const conteo = useMemo(() => {
    const base: Record<string, number> = { pendiente: 0, hecha: 0, aceptada: 0, rechazada: 0, vencida: 0 };
    for (const a of asignaciones) {
      base[a.tarea.estado] = (base[a.tarea.estado] ?? 0) + 1;
      if (trabajoVencido(a.tarea)) base.vencida += 1;
    }
    return base;
  }, [asignaciones]);

  const hayFiltros = Boolean(busqueda.trim() || clienteId || persona || estado || desde || hasta);

  return (
    <div className={styles.pagina}>
      <CabeceraPagina
        titulo="Trabajos"
        detalle={
          <>
            {cargando ? "Cargando…" : `${visibles.length} ${visibles.length === 1 ? "trabajo" : "trabajos"}`}
            {conteo.vencida > 0 ? ` · ${conteo.vencida} vencida${conteo.vencida === 1 ? "" : "s"}` : ""}
          </>
        }
        acciones={
          <>
            <Boton onClick={() => router.push("/trabajos/nuevo?desde=asignaciones")} disabled={!yo}>
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Asignar trabajo
            </Boton>
            <Boton
              variante="secundario"
              className={styles.botonFiltros}
              onClick={() => setFiltrosAbiertos((v) => !v)}
              aria-expanded={filtrosAbiertos}
            >
              <Filter size={15} strokeWidth={1.75} aria-hidden="true" /> Filtros
            </Boton>
            <Boton
              variante="secundario"
              aria-pressed={archivadas}
              onClick={() => {
                setEstado("");
                setArchivadas((v) => !v);
              }}
            >
              {archivadas ? "Ver trabajos activos" : "Archivados"}
            </Boton>
          </>
        }
      />

      <div className={flujo.buscarCliente}>
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <input
          type="search"
          aria-label="Buscar trabajos por título o cliente"
          placeholder="Buscar por título, cliente o persona…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      <div className={`${styles.filtrosAcordeon} ${filtrosAbiertos ? styles.filtrosAcordeonAbierto : ""}`}>
        <div className={styles.filtros}>
          <div className={styles.campo}>
            <span className="rc-campo-etiqueta">Persona</span>
            <Selector
              etiqueta="Persona"
              valor={persona}
              onCambio={(seleccion) => setPersona(seleccion)}
              opciones={[{ valor: "", etiqueta: "Todas las personas" }, ...miembros.map(opcionPersona)]}
            />
          </div>
          <div className={styles.campo}>
            <span className="rc-campo-etiqueta">Cliente</span>
            <Selector
              etiqueta="Cliente"
              valor={clienteId}
              onCambio={(seleccion) => setClienteId(seleccion)}
              opciones={[{ valor: "", etiqueta: "Todos los clientes" }, ...clientes.map(opcionCliente)]}
            />
          </div>
          <div className={styles.campo}>
            <span className="rc-campo-etiqueta">Estado</span>
            <Selector
              etiqueta="Estado"
              valor={estado}
              onCambio={(seleccion) => setEstado(seleccion)}
              opciones={opcionesSelector(
                <>
                  <option value="">Todos</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="hecha">Por revisar</option>
                  <option value="rechazada">Por corregir</option>
                  <option value="aceptada">Aceptada</option>
                  <option value="vencida">Vencida</option>
                  <option value="cancelada">Cancelada</option>
                </>,
              )}
            />
          </div>
          <div className={styles.campo}>
            <CampoFecha etiqueta="Desde" valor={desde} onCambio={setDesde} />
          </div>
          <div className={styles.campo}>
            <CampoFecha etiqueta="Hasta" valor={hasta} onCambio={setHasta} />
          </div>
          {hayFiltros && (
            <button
              type="button"
              className={styles.limpiar}
              onClick={() => {
                setBusqueda("");
                setClienteId("");
                setPersona("");
                setEstado("");
                setDesde("");
                setHasta("");
              }}
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {cargando ? (
        <div className={styles.esqueletoCaja}>
          <Esqueleto filas={5} />
        </div>
      ) : error ? (
        <div className={styles.vacio}>
          <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
          <p>No se pudieron cargar los trabajos.</p>
          <button type="button" className={styles.reintentar} onClick={() => void cargar()}>
            Reintentar
          </button>
        </div>
      ) : visibles.length === 0 ? (
        <div className={styles.vacio}>
          <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
          <p>
            {hayFiltros
              ? "Ningún trabajo coincide con esos filtros."
              : archivadas
                ? "Sin trabajos archivados."
                : "Sin trabajos asignados."}
          </p>
        </div>
      ) : (
        <ul className={flujo.listaTrabajos}>
          {visibles.map(({ tarea, novedad }) => (
            <FilaTrabajo
              key={tarea.id}
              tarea={tarea}
              novedad={novedad}
              origen="asignaciones"
              id={`trabajo-${tarea.id}`}
              resaltado={destino === String(tarea.id)}
              accion={
                <>
                  {tarea.estado === "aceptada" && !archivadas && (
                    <BotonPedirDeNuevo id={tarea.id} origen="asignaciones" onClick={() => setTareaAReabrir(tarea)} />
                  )}
                  <BotonArchivoTrabajo
                    tarea={tarea}
                    admin
                    onCambio={() => setAsignaciones((prev) => prev.filter((a) => a.tarea.id !== tarea.id))}
                    onDeshacer={() => void cargar()}
                  />
                </>
              }
            />
          ))}
        </ul>
      )}

      {tareaAReabrir && (
        <ModalPedirDeNuevo
          tarea={tareaAReabrir}
          onCerrar={() => setTareaAReabrir(null)}
          onGuardado={(actual) => {
            setAsignaciones((prev) =>
              archivadas
                ? prev.filter((a) => a.tarea.id !== actual.id)
                : prev.map((a) => (a.tarea.id === actual.id ? { ...a, tarea: actual } : a)),
            );
            setTareaAReabrir(null);
            mostrarAviso({ tipo: "exito", titulo: "El trabajo volvió a pendiente" });
          }}
        />
      )}
    </div>
  );
}
