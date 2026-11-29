"use client";

import { EditarEspecificaciones } from "@/components/EditarEspecificaciones";
import { CabeceraPagina } from "@/components/ui/CabeceraPagina";
import { CampoFecha, CampoCOP } from "@/components/ui/CamposEspeciales";
import { Selector, opcionesSelector } from "@/components/ui/Selector";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  Check,
  Shield,
  Plus,
  Briefcase,
  Receipt,
  Users,
  ChevronDown,
  ChevronUp,
  BarChart2,
  Users2,
  Calendar,
  Building2,
} from "lucide-react";
import { api } from "@/lib/api";
import Link from "next/link";
import {
  Perfil,
  Rol,
  TipoTrabajo,
  Cliente,
  ResumenFacturasPersona,
  EstadisticasAdminResponse,
  UnidadTrabajo,
} from "@/lib/types";
import { Tabla, TablaFila } from "@/components/ui/Tabla";
import { Boton } from "@/components/ui/Boton";
import { Estado } from "@/components/ui/Estado";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { Pestanas } from "@/components/ui/Pestanas";
import { Interruptor } from "@/components/ui/Interruptor";
import { Modal } from "@/components/ui/Modal";
import { Campo } from "@/components/ui/Campo";
import { ClientesPanel } from "@/components/ClientesPanel";
import { AdminTareas } from "@/components/AdminTareas";
import { useAviso } from "@/components/ui/Aviso";
import { GraficaLinea, GraficaBarras } from "@/components/ui/graficos";
import { usePerfilActual } from "@/components/AppShell";
import { useCambiosSinGuardar } from "@/components/CambiosSinGuardar";
import { AdminEquipo } from "@/components/admin/AdminEquipo";
import styles from "./admin.module.css";

type PresetFechaAdmin = "hoy" | "7dias" | "este_mes" | "mes_pasado" | "este_ano" | "todo" | "personalizado";

function obtenerFechasPresetAdmin(preset: PresetFechaAdmin): { desde?: string; hasta?: string } {
  const ahora = new Date();
  const formatYMD = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dia = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dia}`;
  };

  const hoyStr = formatYMD(ahora);

  switch (preset) {
    case "hoy":
      return { desde: hoyStr, hasta: hoyStr };
    case "7dias": {
      const d = new Date(ahora);
      d.setDate(d.getDate() - 6);
      return { desde: formatYMD(d), hasta: hoyStr };
    }
    case "este_mes": {
      const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
      return { desde: formatYMD(inicio), hasta: hoyStr };
    }
    case "mes_pasado": {
      const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
      const fin = new Date(ahora.getFullYear(), ahora.getMonth(), 0);
      return { desde: formatYMD(inicio), hasta: formatYMD(fin) };
    }
    case "este_ano": {
      const inicio = new Date(ahora.getFullYear(), 0, 1);
      return { desde: formatYMD(inicio), hasta: hoyStr };
    }
    case "todo":
    default:
      return {};
  }
}

export default function AdminPage() {
  const perfil = usePerfilActual();
  if (perfil === undefined) return <p role="status">Comprobando acceso…</p>;
  if (!perfil?.es_admin || perfil.estado !== "aprobado") return <section className={styles.container}><h1>Gestión</h1><p>Solo los administradores pueden editar el equipo y el Drive.</p></section>;
  return <GestionAdmin />;
}

function GestionAdmin() {
  const [pestanaActiva, setPestanaActiva] = useState("trabajos");
  const [cargando, setCargando] = useState(true);
  const { mostrarAviso } = useAviso();

  // Datos globales
  const [miembros, setMiembros] = useState<Perfil[]>([]);
  const [roles, setRoles] = useState<Rol[]>([]);
  const [trabajos, setTrabajos] = useState<TipoTrabajo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [facturas, setFacturas] = useState<ResumenFacturasPersona[]>([]);

  // Estados locales - Trabajos
  const [preciosEditados, setPreciosEditados] = useState<Record<number, number>>({});
  const guardandoPrecio = useRef(new Set<number>());
  const [tipoEspecificaciones, setTipoEspecificaciones] = useState<TipoTrabajo | null>(null);
  const [modalNuevoTrabajo, setModalNuevoTrabajo] = useState(false);
  const [nuevoTrabClave, setNuevoTrabClave] = useState("");
  const [nuevoTrabNombre, setNuevoTrabNombre] = useState("");
  const [nuevoTrabRolId, setNuevoTrabRolId] = useState<number | "">("");
  const [nuevoTrabPrecio, setNuevoTrabPrecio] = useState<number>(0);
  const [nuevoTrabUnidad, setNuevoTrabUnidad] = useState<UnidadTrabajo>("trabajo");
  const [guardandoTrabajo, setGuardandoTrabajo] = useState(false);

  // Estados locales - Estadísticas
  const [statsAdmin, setStatsAdmin] = useState<EstadisticasAdminResponse | null>(null);
  const [cargandoStatsAdmin, setCargandoStatsAdmin] = useState(false);
  const [presetStats, setPresetStats] = useState<PresetFechaAdmin>("este_mes");
  const [fechaDesdeStats, setFechaDesdeStats] = useState("");
  const [fechaHastaStats, setFechaHastaStats] = useState("");
  const [agruparStats, setAgruparStats] = useState("");
  const [filtroPersonaStats, setFiltroPersonaStats] = useState("");
  const [filtroClienteStats, setFiltroClienteStats] = useState("");
  const [filtroTipoStats, setFiltroTipoStats] = useState<number | "">("");

  // Modal Pagar Factura
  const [facturaAPagar, setFacturaAPagar] = useState<{ id: number; total: number; persona: string } | null>(null);
  const [pagandoFactura, setPagandoFactura] = useState(false);
  const [personaExpandida, setPersonaExpandida] = useState<string | null>(null);

  // Formulario nuevo rol (Pestaña Miembros)
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoColor, setNuevoColor] = useState("#2F7FE0");
  const [rolesPendientes, setRolesPendientes] = useState<Record<string, number[]>>({});

  const hayPreciosSinGuardar = trabajos.some((t) => (preciosEditados[t.id] ?? t.precio) !== t.precio);
  const hayNuevoTrabajoSinGuardar =
    modalNuevoTrabajo &&
    (nuevoTrabNombre.trim() !== "" ||
      nuevoTrabClave.trim() !== "" ||
      nuevoTrabRolId !== "" ||
      nuevoTrabPrecio > 0 ||
      nuevoTrabUnidad !== "trabajo");
  const hayRolesPendientes = Object.values(rolesPendientes).some((lista) => lista.length > 0);
  const sucioAdmin =
    hayPreciosSinGuardar || hayNuevoTrabajoSinGuardar || nuevoNombre.trim() !== "" || hayRolesPendientes;
  const { confirmarSalida } = useCambiosSinGuardar(sucioAdmin);

  const cargarDatos = useCallback(async () => {
    try {
      const [mList, rList, tList, fList, cList] = await Promise.all([
        api.adminGetMiembros(),
        api.adminGetRoles(),
        api.adminGetTrabajos(),
        api.adminGetFacturas(),
        api.adminGetClientes(),
      ]);
      setMiembros(mList);
      setRoles(rList);
      setTrabajos(tList);
      setFacturas(fList);
      setClientes(cList);

      const preciosMap: Record<number, number> = {};
      tList.forEach((t) => {
        preciosMap[t.id] = t.precio;
      });
      setPreciosEditados(preciosMap);
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: "Error al cargar datos",
        texto: "No se pudieron sincronizar los datos de administración.",
      });
    } finally {
      setCargando(false);
    }
  }, [mostrarAviso]);

  const cargarEstadisticasAdmin = useCallback(async (
    p: PresetFechaAdmin,
    d?: string,
    h?: string,
    agr?: string,
    pers?: string,
    cli?: string,
    tip?: number | ""
  ) => {
    setCargandoStatsAdmin(true);
    try {
      let desdeParam = d;
      let hastaParam = h;
      if (p !== "personalizado") {
        const fechas = obtenerFechasPresetAdmin(p);
        desdeParam = fechas.desde;
        hastaParam = fechas.hasta;
      }
      const data = await api.adminGetEstadisticas({
        desde: desdeParam,
        hasta: hastaParam,
        agrupar: agr || undefined,
        persona_id: pers || undefined,
        cliente_id: cli || undefined,
        tipo_id: tip ? Number(tip) : undefined,
      });
      setStatsAdmin(data);
    } catch {
      mostrarAviso({
        tipo: "error",
        titulo: "Error al cargar estadísticas",
        texto: "No se pudieron calcular las estadísticas de administración.",
      });
    } finally {
      setCargandoStatsAdmin(false);
    }
  }, [mostrarAviso]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarDatos();
  }, [cargarDatos]);

  // F3C: Leer parámetros de URL al montar (?pestana=estadisticas&persona=<id>)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const p = sp.has("drive") ? "equipo" : sp.get("pestana");
      const pers = sp.get("persona");
      // Si viene a ?pestana=tareas, redirige a la sección propia de /tareas
      if (p === "tareas") {
        const params = new URLSearchParams();
        if (sp.get("nueva")) params.set("nueva", sp.get("nueva")!);
        if (pers) params.set("persona", pers);
        const q = params.toString() ? `?${params.toString()}` : "";
        window.location.replace(`/tareas${q}`);
        return;
      }

      if (p) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPestanaActiva(p);
        if (p === "facturas" && pers) setPersonaExpandida(pers);
        if (p === "estadisticas") {
          if (pers) {
            setFiltroPersonaStats(pers);
            cargarEstadisticasAdmin("este_mes", undefined, undefined, undefined, pers);
          } else {
            cargarEstadisticasAdmin("este_mes");
          }
        }
      }
    }
  }, [cargarEstadisticasAdmin]);

  useEffect(() => {
    if (pestanaActiva === "estadisticas" && !statsAdmin && !cargandoStatsAdmin) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      cargarEstadisticasAdmin("este_mes", undefined, undefined, undefined, filtroPersonaStats || undefined);
    }
  }, [pestanaActiva, statsAdmin, cargandoStatsAdmin, cargarEstadisticasAdmin, filtroPersonaStats]);

  // ==========================================
  // Acciones: Pestaña Miembros
  // ==========================================
  const handleToggleRolPendiente = (miembroId: string, rolId: number) => {
    setRolesPendientes((prev) => {
      const actuales = prev[miembroId] || [];
      if (actuales.includes(rolId)) {
        return { ...prev, [miembroId]: actuales.filter((id) => id !== rolId) };
      }
      return { ...prev, [miembroId]: [...actuales, rolId] };
    });
  };

  const handleAprobar = async (id: string) => {
    const rolesElegidos = rolesPendientes[id] || [];
    if (rolesElegidos.length > 0) {
      await api.adminSetRoles(id, rolesElegidos);
    }
    await api.adminAprobar(id);
    setRolesPendientes((prev) => {
      if (!(id in prev)) return prev;
      const copia = { ...prev };
      delete copia[id];
      return copia;
    });
    mostrarAviso({ tipo: "exito", titulo: "Miembro aprobado" });
    await cargarDatos();
  };

  // Suspender quita el acceso de inmediato: primero se confirma en un modal.
  const [miembroASuspender, setMiembroASuspender] = useState<Perfil | null>(null);
  const [suspendiendo, setSuspendiendo] = useState(false);
  const handleSuspender = (id: string) => setMiembroASuspender(miembros.find((m) => m.id === id) ?? null);
  const confirmarSuspender = async () => {
    if (!miembroASuspender) return;
    setSuspendiendo(true);
    try {
      await api.adminSuspender(miembroASuspender.id);
      mostrarAviso({ tipo: "info", titulo: "Miembro suspendido" });
      setMiembroASuspender(null);
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "No se pudo suspender", texto: e.message || "Inténtalo de nuevo." });
    } finally {
      setSuspendiendo(false);
    }
  };

  const handleReactivar = async (id: string) => {
    await api.adminReactivar(id);
    mostrarAviso({ tipo: "exito", titulo: "Miembro reactivado" });
    await cargarDatos();
  };

  const handleToggleAdmin = async (id: string, esAdminActual: boolean) => {
    try {
      await api.adminSetAdmin(id, !esAdminActual);
      mostrarAviso({
        tipo: "exito",
        titulo: "Permisos actualizados",
        texto: `Se ${esAdminActual ? "removió" : "concedió"} el rol de administrador.`,
      });
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "No se pudo actualizar", texto: e.message || "Error al cambiar admin." });
    }
  };

  const handleToggleRol = async (miembro: Perfil, rolId: number) => {
    const rolesActuales = miembro.roles?.map((r) => r.id) || [];
    let nuevos: number[];
    if (rolesActuales.includes(rolId)) {
      nuevos = rolesActuales.filter((id) => id !== rolId);
    } else {
      nuevos = [...rolesActuales, rolId];
    }
    await api.adminSetRoles(miembro.id, nuevos);
    await cargarDatos();
  };

  const handleCrearRol = async (e: React.FormEvent) => {
    e.preventDefault();
    const clave = nuevoNombre.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!clave) {
      mostrarAviso({ tipo: "error", titulo: "Nombre no válido", texto: "Escribe un nombre con letras o números." });
      return;
    }
    try {
      await api.adminPostRol({
        nombre: nuevoNombre.trim(),
        clave,
        color: nuevoColor,
        orden: roles.length + 1,
        activo: true,
      });
      mostrarAviso({ tipo: "exito", titulo: "Rol creado", texto: `El rol "${nuevoNombre}" fue creado.` });
      setNuevoNombre("");
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "Error al crear rol", texto: e.message || "No se pudo crear el rol." });
    }
  };

  // ==========================================
  // Acciones: Pestaña Trabajos
  // ==========================================
  const handleGuardarPrecio = async (trabajo: TipoTrabajo) => {
    const nuevoPrecio = preciosEditados[trabajo.id];
    // Se guarda al salir del campo y al pulsar Guardar: sin cambios o con un guardado en curso no se repite.
    if (nuevoPrecio === trabajo.precio || guardandoPrecio.current.has(trabajo.id)) return;
    if (nuevoPrecio === undefined || nuevoPrecio < 0 || nuevoPrecio > 100000000) {
      mostrarAviso({ tipo: "error", titulo: "Precio inválido", texto: "Ingresa un valor entre 0 y 100.000.000 COP." });
      return;
    }
    guardandoPrecio.current.add(trabajo.id);
    try {
      await api.adminPatchTrabajo(trabajo.id, { precio: nuevoPrecio });
      mostrarAviso({
        tipo: "exito",
        titulo: "Precio actualizado",
        texto: `El precio de "${trabajo.nombre}" ahora es $ ${nuevoPrecio.toLocaleString("es-CO")}.`,
      });
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "No se pudo guardar", texto: e.message || "Error al actualizar precio." });
    } finally {
      guardandoPrecio.current.delete(trabajo.id);
    }
  };

  const handleToggleTrabajoActivo = async (trabajo: TipoTrabajo) => {
    try {
      await api.adminPatchTrabajo(trabajo.id, { activo: !trabajo.activo });
      mostrarAviso({
        tipo: "info",
        titulo: "Estado actualizado",
        texto: `El trabajo "${trabajo.nombre}" ahora está ${!trabajo.activo ? "activo" : "inactivo"}.`,
      });
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "Error", texto: e.message || "No se pudo cambiar estado." });
    }
  };

  const handleCambiarRolTrabajo = async (trabajoId: number, nuevoRolId: number | null) => {
    try {
      await api.adminPatchTrabajo(trabajoId, { rol_id: nuevoRolId });
      mostrarAviso({ tipo: "exito", titulo: "Rol asociado actualizado" });
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "Error", texto: e.message || "No se pudo asociar el rol." });
    }
  };

  const handleCambiarUnidadTrabajo = async (trabajoId: number, nuevaUnidad: UnidadTrabajo) => {
    try {
      await api.adminPatchTrabajo(trabajoId, { unidad: nuevaUnidad });
      mostrarAviso({
        tipo: "exito",
        titulo: "Unidad actualizada",
        texto: `El trabajo ahora se cobra por ${nuevaUnidad === "minuto" ? "minuto" : "trabajo"}.`,
      });
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "Error", texto: e.message || "No se pudo actualizar la unidad." });
    }
  };

  const handleCrearTrabajo = async () => {
    if (!nuevoTrabNombre.trim() || !nuevoTrabClave.trim()) {
      mostrarAviso({ tipo: "error", titulo: "Campos requeridos", texto: "El nombre y la clave son obligatorios." });
      return;
    }
    setGuardandoTrabajo(true);
    try {
      await api.adminPostTrabajo({
        clave: nuevoTrabClave.trim().toLowerCase().replace(/\s+/g, "_"),
        nombre: nuevoTrabNombre.trim(),
        rol_id: nuevoTrabRolId === "" ? null : Number(nuevoTrabRolId),
        precio: nuevoTrabPrecio || 0,
        unidad: nuevoTrabUnidad,
        activo: true,
        orden: trabajos.length + 1,
      });
      mostrarAviso({ tipo: "exito", titulo: "Trabajo creado" });
      setModalNuevoTrabajo(false);
      setNuevoTrabClave("");
      setNuevoTrabNombre("");
      setNuevoTrabRolId("");
      setNuevoTrabPrecio(0);
      setNuevoTrabUnidad("trabajo");
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "Error al crear trabajo", texto: e.message || "Verifica los datos." });
    } finally {
      setGuardandoTrabajo(false);
    }
  };

  // ==========================================
  // Acciones: Pestaña Facturas
  // ==========================================
  const handlePagarFacturaConfirm = async () => {
    if (!facturaAPagar) return;
    setPagandoFactura(true);
    try {
      await api.adminPagarFactura(facturaAPagar.id);
      mostrarAviso({
        tipo: "exito",
        titulo: "Factura marcada como pagada",
        texto: `${facturaAPagar.persona}`,
      });
      setFacturaAPagar(null);
      await cargarDatos();
    } catch (err: unknown) {
      const e = err as { message?: string };
      mostrarAviso({ tipo: "error", titulo: "No se pudo pagar", texto: e.message || "Error al procesar pago." });
    } finally {
      setPagandoFactura(false);
    }
  };

  useEffect(() => {
    if (cargando || pestanaActiva !== "miembros") return;
    const id = new URLSearchParams(location.search).get("solicitud");
    if (!id) return;
    for (const el of [document.getElementById(`solicitud-${id}`), document.getElementById(`solicitud-movil-${id}`)]) {
      if (el && el.getClientRects().length) { el.scrollIntoView({ block: "center" }); el.style.outline = "2px solid var(--rc-azul-texto)"; }
    }
  }, [cargando, pestanaActiva]);
  const pendientesMiembros = miembros.filter((m) => m.estado === "pendiente");
  const aprobadosYSuspendidos = miembros.filter((m) => m.estado !== "pendiente");
  const miembrosAprobados = miembros.filter((m) => m.estado === "aprobado" && !m.es_admin);

  const tabsItems = [
    { id: "trabajos", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Briefcase size={14} /> Trabajos</span> },
    { id: "clientes", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Users2 size={14} /> Clientes</span> },
    { id: "estadisticas", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><BarChart2 size={14} /> Estadísticas</span> },
    { id: "facturas", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Receipt size={14} /> Facturas</span> },
    { id: "equipo", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Building2 size={14} /> Equipo</span> },
    { id: "miembros", etiqueta: <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Users size={14} /> Miembros</span> },
  ];

  return (
    <div className={styles.container}>
      <CabeceraPagina titulo="Panel de administración" />

      <Pestanas
        pestanas={tabsItems}
        activaId={pestanaActiva}
        onCambio={(id) => {
          if (id === pestanaActiva) return;
          confirmarSalida(() => setPestanaActiva(id));
        }}
      />

      {cargando ? (
        <div style={{ maxWidth: 640, margin: "2rem auto", width: "100%" }}>
          <Esqueleto filas={5} />
        </div>
      ) : (
        <>
          {/* ========================================================= */}
          {/* PESTAÑA 1: TRABAJOS                                       */}
          {/* ========================================================= */}
          {pestanaActiva === "trabajos" && (
            <section className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <div>
                  <h2 className={styles.sectionTitle}>Tipos de trabajo</h2>
                  <p className={styles.avisoInfo}>
                    El nuevo precio no cambia las tareas ya aceptadas.
                  </p>
                </div>
                <Boton
                  variante="primario"
                  onClick={() => setModalNuevoTrabajo(true)}
                >
                  <Plus size={14} style={{ marginRight: 6 }} />
                  Nuevo trabajo
                </Boton>
              </div>

              {/* Escritorio: Tabla */}
              <div className={styles.desktopTable}>
                <Tabla>
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Rol que lo realiza</th>
                      <th>Se cobra por</th>
                      <th>Precio (COP)</th>
                      <th>Estado</th>
                      <th style={{ textAlign: "right" }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trabajos.map((t) => (
                      <TablaFila key={t.id}>
                        <td>
                          <strong>{t.nombre}</strong>
                          <div style={{ fontSize: 11, color: "var(--rc-texto-secundario)" }}>
                            clave: {t.clave}
                          </div>
                        </td>
                        <td>
                          <Selector etiqueta="Rol asignado" valor={t.rol_id ?? ""} onCambio={seleccion => handleCambiarRolTrabajo(t.id, seleccion === "" ? null : Number(seleccion))} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="">Sin rol específico</option>
                            {roles.filter((r) => r.activo).map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.nombre}
                              </option>
                            ))}</>)} />
                        </td>
                        <td>
                          <Selector etiqueta="Se cobra por" valor={t.unidad || "trabajo"} onCambio={seleccion => handleCambiarUnidadTrabajo(t.id, seleccion as UnidadTrabajo)} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="trabajo">Por trabajo</option>
                            <option value="minuto">Por minuto</option></>)} />
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <CampoCOP etiqueta={`Precio de ${t.nombre}`} valor={preciosEditados[t.id] ?? t.precio} onCambio={precio => setPreciosEditados(prev => ({ ...prev, [t.id]: precio }))} onBlur={() => handleGuardarPrecio(t)} />
                            </div>
                            <span style={{ fontSize: 10, color: "var(--rc-texto-secundario)", textAlign: "right" }}>
                              {t.unidad === "minuto" ? "COP por minuto" : "COP por trabajo"}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Interruptor
                              checked={t.activo}
                              onCheckedChange={() => handleToggleTrabajoActivo(t)}
                            />
                            <span style={{ fontSize: 12, color: t.activo ? "var(--rc-verde-texto)" : "var(--rc-texto-secundario)" }}>
                              {t.activo ? "Activo" : "Inactivo"}
                            </span>
                          </div>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Boton
                            variante="guardar"
                            disabled={preciosEditados[t.id] === t.precio}
                            onClick={() => handleGuardarPrecio(t)}
                          >
                            Guardar
                          </Boton>
                          <Boton variante="secundario" tamano="sm" onClick={() => setTipoEspecificaciones(t)}>Especificaciones</Boton>
                        </td>
                      </TablaFila>
                    ))}
                  </tbody>
                </Tabla>
              </div>

              {/* Móvil: Tarjetas apiladas */}
              <div className={styles.mobileCards}>
                {trabajos.map((t) => (
                  <article key={t.id} className={styles.mobileCard}>
                    <div className={styles.mobileCardHeader}>
                      <div>
                        <div className={styles.mobileCardName}>{t.nombre}</div>
                        <div className={styles.mobileCardEmail}>clave: {t.clave}</div>
                      </div>
                      <Interruptor
                        checked={t.activo}
                        onCheckedChange={() => handleToggleTrabajoActivo(t)}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: 11, color: "var(--rc-texto-secundario)", display: "block", marginBottom: 4 }}>
                        Rol asignado
                      </label>
                      <Selector etiqueta="Rol asignado" valor={t.rol_id ?? ""} onCambio={seleccion => handleCambiarRolTrabajo(t.id, seleccion === "" ? null : Number(seleccion))} className={styles.selectCompacto} estilo={{ width: "100%" }} opciones={opcionesSelector(<><option value="">Sin rol específico</option>
                        {roles.filter((r) => r.activo).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nombre}
                          </option>
                        ))}</>)} />
                    </div>

                    <div>
                      <label style={{ fontSize: 11, color: "var(--rc-texto-secundario)", display: "block", marginBottom: 4 }}>
                        Se cobra por
                      </label>
                      <Selector etiqueta="Se cobra por" valor={t.unidad || "trabajo"} onCambio={seleccion => handleCambiarUnidadTrabajo(t.id, seleccion as UnidadTrabajo)} className={styles.selectCompacto} estilo={{ width: "100%" }} opciones={opcionesSelector(<><option value="trabajo">Por trabajo</option>
                        <option value="minuto">Por minuto</option></>)} />
                    </div>

                    <div>
                      <label style={{ fontSize: 11, color: "var(--rc-texto-secundario)", display: "block", marginBottom: 4 }}>
                        Precio ({t.unidad === "minuto" ? "COP por minuto" : "COP por trabajo"})
                      </label>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1 }}>
                          <CampoCOP etiqueta={`Precio de ${t.nombre}`} valor={preciosEditados[t.id] ?? t.precio} onCambio={precio => setPreciosEditados(prev => ({ ...prev, [t.id]: precio }))} onBlur={() => handleGuardarPrecio(t)} />
                        </div>
                        <Boton
                          variante="guardar"
                          disabled={preciosEditados[t.id] === t.precio}
                          onClick={() => handleGuardarPrecio(t)}
                        >
                          Guardar
                        </Boton>
                          <Boton variante="secundario" tamano="sm" onClick={() => setTipoEspecificaciones(t)}>Especificaciones</Boton>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* ========================================================= */}
          {/* PESTAÑA: CLIENTES                                         */}
          {/* ========================================================= */}
          {pestanaActiva === "clientes" && <ClientesPanel integrado />}

          {/* PESTAÑA 2: TAREAS                                         */}
          {/* ========================================================= */}
          {pestanaActiva === "tareas" && <AdminTareas embedded />}

          {pestanaActiva === "estadisticas" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--rc-esp-20)" }}>
              {/* Controles de Filtros y Presets */}
              <div className={styles.statsFiltrosContenedor}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <span style={{ fontSize: "var(--rc-fs-titulo-seccion)", fontWeight: 600, color: "var(--rc-texto)" }}>
                    Período de análisis
                  </span>
                  <div className="rc-segmentos" role="tablist" aria-label="Período de análisis">
                    {(
                      [
                        { id: "hoy", label: "Hoy" },
                        { id: "7dias", label: "7 días" },
                        { id: "este_mes", label: "Este mes" },
                        { id: "mes_pasado", label: "Mes pasado" },
                        { id: "este_ano", label: "Este año" },
                        { id: "todo", label: "Todo" },
                        { id: "personalizado", label: "Personalizado" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="tab"
                        aria-selected={presetStats === p.id}
                        className="rc-segmento"
                        onClick={() => {
                          setPresetStats(p.id);
                          if (p.id !== "personalizado") {
                            cargarEstadisticasAdmin(p.id, undefined, undefined, agruparStats, filtroPersonaStats, filtroClienteStats, filtroTipoStats);
                          }
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {presetStats === "personalizado" && (
                  <div style={{ display: "flex", gap: "8px", alignItems: "flex-end", flexWrap: "wrap", marginTop: "4px" }}>
                    <div style={{ flex: 1, minWidth: "130px" }}>
                      <CampoFecha etiqueta="Desde" valor={fechaDesdeStats} onCambio={setFechaDesdeStats} />
                    </div>
                    <div style={{ flex: 1, minWidth: "130px" }}>
                      <CampoFecha etiqueta="Hasta" valor={fechaHastaStats} onCambio={setFechaHastaStats} />
                    </div>
                    <Boton
                      variante="primario"
                      tamano="sm"
                      style={{ height: "36px" }}
                      onClick={() => {
                        if (!fechaDesdeStats || !fechaHastaStats) {
                          mostrarAviso({ tipo: "error", titulo: "Rango incompleto", texto: "Ingresa ambas fechas." });
                          return;
                        }
                        if (fechaDesdeStats > fechaHastaStats) {
                          mostrarAviso({ tipo: "error", titulo: "Rango inválido", texto: "La fecha 'Desde' no puede ser posterior a 'Hasta'." });
                          return;
                        }
                        cargarEstadisticasAdmin("personalizado", fechaDesdeStats, fechaHastaStats, agruparStats, filtroPersonaStats, filtroClienteStats, filtroTipoStats);
                      }}
                    >
                      <Calendar size={13} style={{ marginRight: 4 }} />
                      Aplicar
                    </Boton>
                  </div>
                )}

                {/* Filtros combinables y agrupación */}
                <div className={styles.statsFiltrosComb}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--rc-texto-secundario)" }}>
                      Agrupar por
                    </label>
                    <Selector etiqueta="Agrupar por" valor={agruparStats} onCambio={seleccion => {
                        setAgruparStats(seleccion);
                        cargarEstadisticasAdmin(presetStats, fechaDesdeStats, fechaHastaStats, seleccion, filtroPersonaStats, filtroClienteStats, filtroTipoStats);
                      }} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="">Automático</option>
                      <option value="dia">Por día</option>
                      <option value="semana">Por semana</option>
                      <option value="mes">Por mes</option></>)} />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--rc-texto-secundario)" }}>
                      Persona
                    </label>
                    <Selector etiqueta="Persona" valor={filtroPersonaStats} onCambio={seleccion => {
                        setFiltroPersonaStats(seleccion);
                        cargarEstadisticasAdmin(presetStats, fechaDesdeStats, fechaHastaStats, agruparStats, seleccion, filtroClienteStats, filtroTipoStats);
                      }} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="">Todas las personas</option>
                      {miembrosAprobados.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}</>)} />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--rc-texto-secundario)" }}>
                      Cliente
                    </label>
                    <Selector etiqueta="Cliente" valor={filtroClienteStats} onCambio={seleccion => {
                        setFiltroClienteStats(seleccion);
                        cargarEstadisticasAdmin(presetStats, fechaDesdeStats, fechaHastaStats, agruparStats, filtroPersonaStats, seleccion, filtroTipoStats);
                      }} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="">Todos los clientes</option>
                      <option value="sin_cliente">Sin cliente asignado</option>
                      {clientes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}</>)} />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--rc-texto-secundario)" }}>
                      Tipo de trabajo
                    </label>
                    <Selector etiqueta="Tipo de trabajo" valor={filtroTipoStats} onCambio={seleccion => {
                        const val = seleccion === "" ? "" : Number(seleccion);
                        setFiltroTipoStats(val);
                        cargarEstadisticasAdmin(presetStats, fechaDesdeStats, fechaHastaStats, agruparStats, filtroPersonaStats, filtroClienteStats, val);
                      }} className={styles.selectCompacto} opciones={opcionesSelector(<><option value="">Todos los tipos</option>
                      {trabajos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nombre}
                        </option>
                      ))}</>)} />
                  </div>
                </div>
              </div>

              {cargandoStatsAdmin ? (
                <Esqueleto filas={6} />
              ) : statsAdmin ? (
                <>
                  {/* Tarjetas de Totales */}
                  <div className={styles.statsTotalesGrid}>
                    <div className={styles.statsTotalCard}>
                      <span className={styles.statsTotalLabel}>Trabajos</span>
                      <span className={styles.statsTotalValor}>{statsAdmin.totales.trabajos}</span>
                    </div>
                    <div className={styles.statsTotalCard}>
                      <span className={styles.statsTotalLabel}>Minutos grabados</span>
                      <span className={styles.statsTotalValor}>{statsAdmin.totales.minutos} min</span>
                    </div>
                    <div className={styles.statsTotalCard}>
                      <span className={styles.statsTotalLabel}>Valor total</span>
                      <span className={styles.statsTotalValor} style={{ color: "var(--rc-verde-texto)" }}>
                        $ {statsAdmin.totales.valor.toLocaleString("es-CO")}
                      </span>
                    </div>
                    <div className={styles.statsTotalCard}>
                      <span className={styles.statsTotalLabel}>Personas activas</span>
                      <span className={styles.statsTotalValor}>{statsAdmin.totales.personas}</span>
                    </div>
                    <div className={styles.statsTotalCard}>
                      <span className={styles.statsTotalLabel}>Clientes</span>
                      <span className={styles.statsTotalValor}>{statsAdmin.totales.clientes}</span>
                    </div>
                  </div>

                  {/* Gráfica de Línea de Serie Temporal */}
                  <section className={styles.section}>
                    <GraficaLinea
                      serie={statsAdmin.serie || []}
                      titulo="Evolución de trabajos"
                      subtitulo={`Serie continua por ${statsAdmin.rango.agrupar === "semana" ? "semana" : statsAdmin.rango.agrupar === "mes" ? "mes" : "día"} (${statsAdmin.rango.desde} a ${statsAdmin.rango.hasta})`}
                    />
                  </section>

                  {/* Tres Paneles de Barras Horizontales */}
                  <div className={styles.statsPanelesGrid}>
                    <section className={styles.section}>
                      <GraficaBarras
                        items={(statsAdmin.por_persona || []).map((p) => ({
                          id: p.perfil_id,
                          nombre: p.nombre,
                          avatar: p.foto,
                          href: `/equipo/${p.perfil_id}`,
                          valorPrincipal: p.trabajos,
                          etiquetaPrincipal: `${p.trabajos} trab.`,
                          valorSecundario: `${p.minutos > 0 ? `${p.minutos} min • ` : ""}$ ${p.valor.toLocaleString("es-CO")}`,
                        }))}
                        titulo="Más trabajos por persona"
                        subtitulo="Miembros con mayor volumen aceptado"
                        color="azul"
                        vacioTexto="No hay trabajos por persona en este período."
                      />
                    </section>

                    <section className={styles.section}>
                      <GraficaBarras
                        items={(statsAdmin.por_cliente || []).map((c) => ({
                          id: c.cliente_id ?? "sin_cliente",
                          nombre: c.nombre,
                          valorPrincipal: c.trabajos,
                          etiquetaPrincipal: `${c.trabajos} trab.`,
                          valorSecundario: `${c.minutos > 0 ? `${c.minutos} min • ` : ""}$ ${c.valor.toLocaleString("es-CO")}`,
                        }))}
                        titulo="Más trabajos por cliente"
                        subtitulo="Clientes con mayor actividad"
                        color="verde"
                        vacioTexto="No hay trabajos por cliente en este período."
                      />
                    </section>

                    <section className={styles.section}>
                      <GraficaBarras
                        items={(statsAdmin.por_tipo || []).map((tp) => ({
                          id: tp.tipo_id,
                          nombre: `${tp.nombre} (${tp.unidad === "minuto" ? "Minuto" : "Trabajo"})`,
                          valorPrincipal: tp.trabajos,
                          etiquetaPrincipal: `${tp.trabajos} trab.`,
                          valorSecundario: `${tp.minutos > 0 ? `${tp.minutos} min • ` : ""}$ ${tp.valor.toLocaleString("es-CO")}`,
                        }))}
                        titulo="Por tipo de trabajo"
                        subtitulo="Distribución por servicio liquidado"
                        color="morado"
                        vacioTexto="No hay tipos de trabajo en este período."
                      />
                    </section>
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* ========================================================= */}
          {/* PESTAÑA 3: FACTURAS                                       */}
          {/* ========================================================= */}
          {pestanaActiva === "facturas" && (
            <section className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <h2 className={styles.sectionTitle}>Facturación por persona</h2>
              </div>

              {facturas.length === 0 ? (
                <Tarjeta
                  variante="vacia"
                  tituloVacio="Sin facturas activas"
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "var(--rc-esp-12)" }}>
                  {facturas.map((rf) => {
                    const expandida = personaExpandida === rf.perfil_id;
                    const lineas = rf.factura_abierta?.lineas || [];

                    return (
                      <article key={rf.perfil_id} className={styles.facturaPersonaCard}>
                        <div
                          className={styles.facturaPersonaHeader}
                          onClick={() => setPersonaExpandida(expandida ? null : rf.perfil_id)}
                        >
                          <div>
                            <div style={{ fontWeight: "var(--rc-fw-bold)", fontSize: "var(--rc-fs-cuerpo)" }}>
                              {rf.perfil?.nombre}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--rc-texto-secundario)" }}>
                              {rf.perfil?.correo}
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                            <div style={{ textAlign: "right" }}>
                              <div className={styles.montoVerde} style={{ fontSize: 16 }}>
                                $ {rf.total_pendiente.toLocaleString("es-CO")}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--rc-texto-secundario)" }}>
                                {lineas.length} trabajos por pagar
                              </div>
                            </div>
                            {expandida ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </div>
                        </div>

                        {expandida && (
                          <div className={styles.lineasDesplegadas}>
                            {lineas.length === 0 ? (
                              <div style={{ fontSize: 12, color: "var(--rc-texto-secundario)" }}>
                                No hay trabajos pendientes de pago en la factura abierta.
                              </div>
                            ) : (
                              <>
                                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                  {lineas.map((linea) => (
                                    <div
                                      key={linea.id}
                                      style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        fontSize: 12,
                                        padding: "4px 0",
                                      }}
                                    >
                                      <span>
                                        <Link href={`/trabajos/${linea.id}?origen=factura&persona=${encodeURIComponent(rf.perfil_id)}`}>{linea.titulo}</Link> ({linea.tipo?.nombre})
                                      </span>
                                      <span style={{ fontWeight: "var(--rc-fw-medio)" }}>
                                        $ {(linea.precio_congelado || 0).toLocaleString("es-CO")}
                                      </span>
                                    </div>
                                  ))}
                                </div>

                                {rf.factura_abierta && (
                                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                                    <Boton
                                      variante="primario"
                                      onClick={() =>
                                        setFacturaAPagar({
                                          id: rf.factura_abierta!.id,
                                          total: rf.total_pendiente,
                                          persona: rf.perfil.nombre,
                                        })
                                      }
                                    >
                                      Marcar factura pagada ($ {rf.total_pendiente.toLocaleString("es-CO")})
                                    </Boton>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ========================================================= */}
          {/* PESTAÑA F5: PIEZAS                                        */}
          {/* ========================================================= */}

          {/* ========================================================= */}
          {/* PESTAÑA F5: CORTES DE PAGO                                */}
          {/* ========================================================= */}

          {/* ========================================================= */}
          {/* PESTAÑA F5: EQUIPO (barra derecha)                        */}
          {/* ========================================================= */}
          {pestanaActiva === "equipo" && <AdminEquipo />}

          {/* ========================================================= */}
          {/* PESTAÑA 4: MIEMBROS                                       */}
          {/* ========================================================= */}
          {pestanaActiva === "miembros" && (
            <>
              {/* Cuentas por aprobar */}
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                  Cuentas por aprobar ({pendientesMiembros.length})
                </h2>

                {pendientesMiembros.length === 0 ? (
                  <Tarjeta
                    variante="vacia"
                    tituloVacio="Sin pendientes"
                  />
                ) : (
                  <>
                    <div className={styles.desktopTable}>
                      <Tabla>
                        <thead>
                          <tr>
                            <th>Nombre y correo</th>
                            <th>Roles iniciales</th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pendientesMiembros.map((m) => (
                            <TablaFila key={m.id}>
                              <td>
                                <div>
                                  <strong>{m.nombre}</strong>
                                </div>
                                <div style={{ fontSize: "11.5px", color: "var(--rc-texto-secundario)" }}>
                                  {m.correo}
                                </div>
                              </td>
                              <td>
                                <div className={styles.roleSelectContainer}>
                                  {roles
                                    .filter((r) => r.activo)
                                    .map((rol) => {
                                      const seleccionado = (rolesPendientes[m.id] || []).includes(rol.id);
                                      return (
                                        <button
                                          key={rol.id}
                                          type="button"
                                          className={`${styles.roleToggle} ${seleccionado ? styles.roleToggleActive : ""}`}
                                          aria-pressed={seleccionado}
                                          onClick={() => handleToggleRolPendiente(m.id, rol.id)}
                                        >
                                          <span className="rc-punto" style={{ background: seleccionado ? rol.color : "var(--rc-gris-300)" }} aria-hidden="true" />
                                          {rol.nombre}
                                        </button>
                                      );
                                    })}
                                </div>
                              </td>
                              <td>
                                <Boton variante="primario" onClick={() => handleAprobar(m.id)}>
                                  <Check size={14} style={{ marginRight: "4px" }} />
                                  Aprobar acceso
                                </Boton>
                              </td>
                            </TablaFila>
                          ))}
                        </tbody>
                      </Tabla>
                    </div>

                    <div className={styles.mobileCards}>
                      {pendientesMiembros.map((m) => (
                        <div key={m.id} className={styles.mobileCard}>
                          <div className={styles.mobileCardHeader}>
                            <div>
                              <div className={styles.mobileCardName}>{m.nombre}</div>
                              <div className={styles.mobileCardEmail}>{m.correo}</div>
                            </div>
                            <Estado variante="pendiente">Pendiente</Estado>
                          </div>
                          <div>
                            <div style={{ fontSize: "12px", color: "var(--rc-texto-secundario)", marginBottom: "6px" }}>
                              Roles iniciales:
                            </div>
                            <div className={styles.roleSelectContainer}>
                              {roles
                                .filter((r) => r.activo)
                                .map((rol) => {
                                  const seleccionado = (rolesPendientes[m.id] || []).includes(rol.id);
                                  return (
                                    <button
                                      key={rol.id}
                                      type="button"
                                      className={`${styles.roleToggle} ${seleccionado ? styles.roleToggleActive : ""}`}
                                      aria-pressed={seleccionado}
                                      onClick={() => handleToggleRolPendiente(m.id, rol.id)}
                                    >
                                      <span className="rc-punto" style={{ background: seleccionado ? rol.color : "var(--rc-gris-300)" }} aria-hidden="true" />
                                      {rol.nombre}
                                    </button>
                                  );
                                })}
                            </div>
                          </div>
                          <Boton variante="primario" onClick={() => handleAprobar(m.id)}>
                            <Check size={14} style={{ marginRight: "4px" }} />
                            Aprobar acceso
                          </Boton>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>

              {/* Miembros del equipo */}
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                  Miembros activos y suspendidos ({aprobadosYSuspendidos.length})
                </h2>

                <div className={styles.desktopTable}>
                  <Tabla>
                    <thead>
                      <tr>
                        <th>Nombre y correo</th>
                        <th>Estado</th>
                        <th>Roles de trabajo</th>
                        <th>Administrador</th>
                        <th style={{ textAlign: "right" }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aprobadosYSuspendidos.map((m) => {
                        const rolesActualesIds = m.roles?.map((r) => r.id) || [];
                        return (
                          <TablaFila key={m.id}>
                            <td>
                              <div>
                                <strong>{m.nombre}</strong>
                              </div>
                              <div style={{ fontSize: "11.5px", color: "var(--rc-texto-secundario)" }}>
                                {m.correo}
                              </div>
                            </td>
                            <td>
                              <Estado variante={m.estado === "aprobado" ? "aprobado" : "suspendido"}>
                                {m.estado}
                              </Estado>
                            </td>
                            <td>
                              <div className={styles.roleSelectContainer}>
                                {roles
                                  .filter((r) => r.activo)
                                  .map((rol) => {
                                    const activo = rolesActualesIds.includes(rol.id);
                                    return (
                                      <button
                                        key={rol.id}
                                        type="button"
                                        className={`${styles.roleToggle} ${activo ? styles.roleToggleActive : ""}`}
                                        aria-pressed={activo}
                                        onClick={() => handleToggleRol(m, rol.id)}
                                      >
                                        <span className="rc-punto" style={{ background: activo ? rol.color : "var(--rc-gris-300)" }} aria-hidden="true" />
                                        {rol.nombre}
                                      </button>
                                    );
                                  })}
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                className={`${styles.roleToggle} ${m.es_admin ? styles.roleToggleActive : ""}`}
                                aria-pressed={m.es_admin}
                                style={{
                                  color: m.es_admin ? "var(--rc-morado)" : undefined,
                                }}
                                onClick={() => handleToggleAdmin(m.id, m.es_admin)}
                              >
                                <Shield size={11} />
                                {m.es_admin ? "Admin" : "Hacer admin"}
                              </button>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div className={styles.actionsCell} style={{ justifyContent: "flex-end" }}>
                                {m.estado === "aprobado" ? (
                                  <Boton variante="peligro" onClick={() => handleSuspender(m.id)}>
                                    Suspender
                                  </Boton>
                                ) : (
                                  <Boton variante="secundario" onClick={() => handleReactivar(m.id)}>
                                    Reactivar
                                  </Boton>
                                )}
                              </div>
                            </td>
                          </TablaFila>
                        );
                      })}
                    </tbody>
                  </Tabla>
                </div>

                {/* Móvil */}
                <div className={styles.mobileCards}>
                  {aprobadosYSuspendidos.map((m) => {
                    const rolesActualesIds = m.roles?.map((r) => r.id) || [];
                    return (
                      <div key={m.id} className={styles.mobileCard}>
                        <div className={styles.mobileCardHeader}>
                          <div>
                            <div className={styles.mobileCardName}>{m.nombre}</div>
                            <div className={styles.mobileCardEmail}>{m.correo}</div>
                          </div>
                          <Estado variante={m.estado === "aprobado" ? "aprobado" : "suspendido"}>
                            {m.estado}
                          </Estado>
                        </div>
                        <div>
                          <div style={{ fontSize: "12px", color: "var(--rc-texto-secundario)", marginBottom: "6px" }}>
                            Roles asignados:
                          </div>
                          <div className={styles.roleSelectContainer}>
                            {roles
                              .filter((r) => r.activo)
                              .map((rol) => {
                                const activo = rolesActualesIds.includes(rol.id);
                                return (
                                  <button
                                    key={rol.id}
                                    type="button"
                                    className={`${styles.roleToggle} ${activo ? styles.roleToggleActive : ""}`}
                                    aria-pressed={activo}
                                    onClick={() => handleToggleRol(m, rol.id)}
                                  >
                                    <span className="rc-punto" style={{ background: activo ? rol.color : "var(--rc-gris-300)" }} aria-hidden="true" />
                                    {rol.nombre}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <button
                            type="button"
                            className={`${styles.roleToggle} ${m.es_admin ? styles.roleToggleActive : ""}`}
                            aria-pressed={m.es_admin}
                            style={{
                              color: m.es_admin ? "var(--rc-morado)" : undefined,
                            }}
                            onClick={() => handleToggleAdmin(m.id, m.es_admin)}
                          >
                            <Shield size={11} />
                            {m.es_admin ? "Admin" : "Hacer admin"}
                          </button>
                          {m.estado === "aprobado" ? (
                            <Boton variante="peligro" onClick={() => handleSuspender(m.id)}>
                              Suspender
                            </Boton>
                          ) : (
                            <Boton variante="secundario" onClick={() => handleReactivar(m.id)}>
                              Reactivar
                            </Boton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Crear nuevo rol */}
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>Crear nuevo rol de equipo</h2>
                <form onSubmit={handleCrearRol} className={styles.newRoleForm}>
                  <input
                    type="text"
                    placeholder="Nombre del rol (ej. Productor)"
                    aria-label="Nombre del rol"
                    className={styles.roleInput}
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    maxLength={40}
                    required
                  />
                  <div className={styles.paletaRol} role="radiogroup" aria-label="Color del rol">
                    {["#2F7FE0", "#7C5CE0", "#D9558F", "#E0603A", "#E0A21F", "#3AA76D", "#2BA3A3", "#6B7280"].map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={nuevoColor === c}
                        aria-label={`Color ${c}`}
                        className={`${styles.muestraRol} ${nuevoColor === c ? styles.muestraRolActiva : ""}`}
                        style={{ background: c }}
                        onClick={() => setNuevoColor(c)}
                      />
                    ))}
                  </div>
                  <Boton variante="primario" type="submit" disabled={!nuevoNombre.trim()}>
                    <Plus size={14} style={{ marginRight: "4px" }} />
                    Crear rol
                  </Boton>
                </form>
              </section>
            </>
          )}
        </>
      )}

      {/* Modal Nuevo Trabajo */}
      {miembroASuspender && (
        <Modal
          abierto={true}
          titulo="Suspender miembro"
          descripcion={`${miembroASuspender.nombre || "Esta persona"} perderá el acceso hasta que le reactives la cuenta.`}
          onCerrar={() => setMiembroASuspender(null)}
          accionPrimaria={<Boton variante="peligro" cargando={suspendiendo} onClick={confirmarSuspender}>Sí, suspender</Boton>}
          accionSecundaria={<Boton variante="secundario" onClick={() => setMiembroASuspender(null)} disabled={suspendiendo}>Volver</Boton>}
        >
          {null}
        </Modal>
      )}

      {tipoEspecificaciones && <EditarEspecificaciones key={tipoEspecificaciones.id} tipo={tipoEspecificaciones} cerrar={() => setTipoEspecificaciones(null)} onGuardado={t => setTrabajos(lista => lista.map(x => x.id === t.id ? t : x))} />}
      {modalNuevoTrabajo && (
        <Modal
          abierto={true}
          titulo="Nuevo tipo de trabajo"
          onCerrar={() => {
            if (!guardandoTrabajo) {
              confirmarSalida(() => {
                setModalNuevoTrabajo(false);
                setNuevoTrabClave("");
                setNuevoTrabNombre("");
                setNuevoTrabRolId("");
                setNuevoTrabPrecio(0);
                setNuevoTrabUnidad("trabajo");
              });
            }
          }}
          accionPrimaria={
            <Boton
              variante="guardar"
              cargando={guardandoTrabajo}
              onClick={handleCrearTrabajo}
            >
              Guardar trabajo
            </Boton>
          }
          accionSecundaria={
            <Boton
              variante="secundario"
              onClick={() => {
                confirmarSalida(() => {
                  setModalNuevoTrabajo(false);
                  setNuevoTrabClave("");
                  setNuevoTrabNombre("");
                  setNuevoTrabRolId("");
                  setNuevoTrabPrecio(0);
                  setNuevoTrabUnidad("trabajo");
                });
              }}
              disabled={guardandoTrabajo}
            >
              Cancelar
            </Boton>
          }
        >
          <div className={styles.modalForm}>
            <Campo
              etiqueta="Nombre del trabajo"
              placeholder="Ej. Animación Motion Graphics"
              value={nuevoTrabNombre}
              onChange={(e) => setNuevoTrabNombre(e.target.value)}
              disabled={guardandoTrabajo}
            />
            <Campo
              etiqueta="Clave única (minúsculas y guiones bajos)"
              placeholder="ej. animacion_motion"
              value={nuevoTrabClave}
              onChange={(e) => setNuevoTrabClave(e.target.value)}
              disabled={guardandoTrabajo}
            />
            <div>
              <label style={{ fontSize: 13, fontWeight: "var(--rc-fw-medio)", display: "block", marginBottom: 4 }}>
                Rol que lo realiza (opcional)
              </label>
              <Selector etiqueta="Rol que lo realiza" valor={nuevoTrabRolId} onCambio={seleccion => setNuevoTrabRolId(seleccion === "" ? "" : Number(seleccion))} className={styles.selectCompacto} estilo={{ width: "100%", height: 36 }} disabled={guardandoTrabajo} opciones={opcionesSelector(<><option value="">Cualquier rol</option>
                {roles.filter((r) => r.activo).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}</>)} />
            </div>
            <div>
              <label style={{ fontSize: 13, fontWeight: "var(--rc-fw-medio)", display: "block", marginBottom: 4 }}>
                Se cobra por
              </label>
              <Selector etiqueta="Se cobra por" valor={nuevoTrabUnidad} onCambio={seleccion => setNuevoTrabUnidad(seleccion as UnidadTrabajo)} className={styles.selectCompacto} estilo={{ width: "100%", height: 36 }} disabled={guardandoTrabajo} opciones={opcionesSelector(<><option value="trabajo">Por trabajo (precio fijo por entrega)</option>
                <option value="minuto">Por minuto (precio × minutos grabados)</option></>)} />
            </div>
            <label>Precio {nuevoTrabUnidad === "minuto" ? "por minuto" : "por trabajo"}<CampoCOP etiqueta="Precio en pesos colombianos" valor={nuevoTrabPrecio} onCambio={setNuevoTrabPrecio} disabled={guardandoTrabajo} /></label>
          </div>
        </Modal>
      )}

      {/* Modal Pagar Factura */}
      {facturaAPagar && (
        <Modal
          abierto={true}
          titulo="Confirmar pago de factura"
          descripcion={`¿Marcar como pagada la factura de ${facturaAPagar.persona} por $ ${facturaAPagar.total.toLocaleString("es-CO")}?`}
          onCerrar={() => setFacturaAPagar(null)}
          accionPrimaria={
            <Boton
              variante="primario"
              cargando={pagandoFactura}
              onClick={handlePagarFacturaConfirm}
            >
              Confirmar pago
            </Boton>
          }
          accionSecundaria={
            <Boton
              variante="secundario"
              onClick={() => setFacturaAPagar(null)}
              disabled={pagandoFactura}
            >
              Cancelar
            </Boton>
          }
        >
          <p style={{ fontSize: 13, color: "var(--rc-texto-secundario)", marginTop: 8 }}>
            La próxima tarea aceptada abrirá otra factura.
          </p>
        </Modal>
      )}
    </div>
  );
}
