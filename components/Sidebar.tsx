"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  MessagesSquare,
  Users,
  Shield,
  CheckSquare,
  Receipt,
  PanelLeftClose,
  ChevronDown,
  ChevronUp,
  Briefcase, Contact,
  Settings, Sparkles, CircleHelp, SlidersHorizontal,
  LogOut,
  User,
  ChevronsUpDown,
  Video,
  Layers,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { CampanaNotificaciones } from "@/components/CampanaNotificaciones";
import { useConfirmarSalida } from "@/components/CambiosSinGuardar";
import { Avatar } from "@/components/ui/Avatar";
import { api } from "@/lib/api";
import { rutaVisible } from "@/lib/rutas-ria";
import { AsignacionResumen, Perfil } from "@/lib/types";
import styles from "./Sidebar.module.css";

interface NavItemDef {
  id: string;
  title: string;
  href: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  workerOnly?: boolean;
  soloRiel?: boolean;
}

const navItems: NavItemDef[] = [
  { id: "chat", title: "Chat del equipo", href: "/", icon: MessagesSquare },
  { id: "ria", title: "RIA", href: "/ria", icon: Sparkles },
  { id: "tareas", title: "Tareas", href: "/tareas", icon: CheckSquare },
  { id: "factura", title: "Pagos", href: "/factura", icon: Receipt, workerOnly: true },
  { id: "equipo", title: "Equipo", href: "/equipo", icon: Users },
  { id: "asignaciones", title: "Todos los trabajos", href: "/asignaciones", icon: Briefcase, adminOnly: true },
  { id: "clientes", title: "Clientes", href: "/clientes", icon: Contact },
  { id: "admin", title: "Gestión", href: "/admin", icon: Shield, adminOnly: true },
];

export function esCamarografo(perfil: Perfil | null | undefined) {
  return perfil?.es_admin === false && perfil.roles?.some(rol => rol.clave === "camarografo") === true;
}

export function itemsNavegacion(perfil: Perfil | null | undefined) {
  if (!esCamarografo(perfil)) {
    return navItems.filter(item => rutaVisible(item, perfil)).map(item =>
      perfil?.es_admin && item.id === "tareas" ? { ...item, title: "Revisar entregas" } : item
    );
  }
  return [
    { ...navItems[2], title: "Mis tareas" },
    { ...navItems[0], title: "Chat" },
    navItems[1],
    navItems[3],
    { id: "perfil", title: "Perfil", href: "/perfil", icon: User },
    { id: "configuracion", title: "Configuración", href: "/configuracion", icon: Settings },
  ];
}

export interface SidebarProps {
  yo?: Perfil | null;
  perfilControlado?: boolean;
  open?: boolean;
  onNavigate?: () => void;
  onCollapse?: () => void;
  onBadgeTareas?: (n: number) => void;
}

// Etiqueta clara y sin duplicados: "Cliente · Persona" o título corto del trabajo.
function etiquetaReciente(asignacion: AsignacionResumen): string {
  const tarea = asignacion.tarea;
  const persona = (tarea.asignado?.nombre ?? "").trim().split(" ")[0];
  const cliente = (tarea.cliente?.nombre ?? "").trim();
  if (cliente) return persona ? `${cliente} · ${persona}` : cliente;
  return persona ? `${tarea.titulo} · ${persona}` : tarea.titulo;
}

function iconoReciente(clave: string): LucideIcon {
  if (clave.includes("grabacion")) return Video;
  if (clave.includes("edicion")) return Layers;
  return Upload;
}

export function Sidebar({ yo: yoProp, perfilControlado = false, open = false, onNavigate, onCollapse, onBadgeTareas }: SidebarProps) {
  const pathname = usePathname();
  const [yoFallback, setYoFallback] = useState<Perfil | null>(null);
  const yo = perfilControlado ? (yoProp ?? null) : (yoProp ?? yoFallback);
  const [pendientesCount, setPendientesCount] = useState<number>(0);
  const [porRevisarCount, setPorRevisarCount] = useState<number>(0);
  const [recientes, setRecientes] = useState<AsignacionResumen[]>([]);
  const [recientesAbierto, setRecientesAbierto] = useState(true);
  const [menuPerfil, setMenuPerfil] = useState(false);
  const perfilRef = useRef<HTMLDivElement | null>(null);
  const confirmarSalida = useConfirmarSalida();

  const actualizarContadores = useCallback((esAdmin: boolean) => {
    if (!esAdmin) {
      api.getTareas("pendiente")
        .then((tareas) => {
          const total = Array.isArray(tareas) ? tareas.length : 0;
          setPendientesCount(total);
          onBadgeTareas?.(total);
        })
        .catch(() => {});
      return;
    }

    // Para admin: contador de tareas esperando revisión y recientes
    api.adminGetTareas({ estado: "hecha" })
      .then((res) => {
        const total = res?.por_revisar ?? 0;
        setPorRevisarCount(total);
        onBadgeTareas?.(total);
      })
      .catch(() => {});
    api.adminGetRecientes()
      .then((res) => {
        setRecientes(Array.isArray(res?.asignaciones) ? res.asignaciones : []);
      })
      .catch(() => {});
  }, [onBadgeTareas]);

  useEffect(() => {
    if (perfilControlado && !yoProp) return;
    let montado = true;
    let ultima = 0;

    const refrescar = () => {
      if (document.visibilityState !== "visible") return;
      const ahora = Date.now();
      if (ahora - ultima < 30000) return;
      ultima = ahora;
      if (perfilControlado) {
        if (yoProp) actualizarContadores(yoProp.es_admin);
        return;
      }
      api.getYo()
        .then((p) => {
          if (!montado) return;
          setYoFallback(p);
          actualizarContadores(p.es_admin);
        })
        .catch(() => {});
    };

    refrescar();

    // Intervalo de actualización cada 3 min si el documento está visible
    const intervalo = setInterval(refrescar, 180000);
    document.addEventListener("visibilitychange", refrescar);

    return () => {
      montado = false;
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [actualizarContadores, perfilControlado, yoProp]);

  // El menú del perfil se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuPerfil) return;
    const fuera = (e: MouseEvent) => {
      if (perfilRef.current && !perfilRef.current.contains(e.target as Node)) setMenuPerfil(false);
    };
    const escapar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuPerfil(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escapar);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escapar);
    };
  }, [menuPerfil]);

  const cerrarSesion = async () => {
    try {
      await api.salir();
    } catch {
      // Aunque falle, se va al login.
    }
    window.location.replace("/login");
  };

  const camarografo = esCamarografo(yo);
  const itemsVisibles = itemsNavegacion(yo).filter(item => !("soloRiel" in item && item.soloRiel));

  const novedades = recientes.filter((r) => r.novedad).length;
  const rolEtiqueta = yo?.es_admin
    ? "Admin"
    : yo?.roles && yo.roles.length > 0
      ? yo.roles.map((r) => r.nombre).join(" · ")
      : null;

  return (
    <div className={`${styles.root} ${open ? styles.rootOpen : ""}`}>
      <div className={styles.topRow}>
        <Link href="/" className={styles.brand} aria-label="Ir al inicio" onClick={() => onNavigate?.()}>
          <Logo size={16} />
        </Link>
        {yo?.estado === "aprobado" && <CampanaNotificaciones barra />}
        <button
          type="button"
          className={styles.collapseButton}
          aria-label="Cerrar barra"
          title="Cerrar barra"
          onClick={onCollapse ?? onNavigate}
        >
          <PanelLeftClose size={18} strokeWidth={1.75} />
        </button>
      </div>

      <nav className={styles.nav} aria-label="Secciones">
        {itemsVisibles.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : item.href === "/asignaciones"
                ? pathname.startsWith("/asignaciones") || pathname.startsWith("/trabajos")
                : pathname.startsWith(item.href);
          const Icon = item.icon;

          let badgeCount = 0;
          if (item.id === "tareas") {
            badgeCount = yo?.es_admin ? porRevisarCount : pendientesCount;
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onNavigate?.()}
              className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className={styles.navIcon}>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <span className={styles.navLabel}>{item.title}</span>
              {badgeCount > 0 && (
                <span className={styles.navBadge} aria-label={`${badgeCount} pendientes`}>
                  {badgeCount}
                </span>
              )}
            </Link>
          );
        })}

        {yo?.es_admin && (
          <section className={styles.recientes} aria-label="Recientes">
            <button
              type="button"
              className={styles.recientesCabecera}
              onClick={() => setRecientesAbierto((v) => !v)}
              aria-expanded={recientesAbierto}
            >
              <span className={styles.recientesTitulo}>Recientes</span>
              {novedades > 0 && <span className={styles.recientesPunto} aria-label={`${novedades} sin ver`} />}
              {recientesAbierto ? (
                <ChevronUp size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            {recientesAbierto && (
              <div className={styles.recientesLista}>
                {recientes.length === 0 ? (
                  <p className={styles.recientesVacio}>Sin trabajos recientes.</p>
                ) : (
                  recientes.map((asignacion) => {
                    const Icono = iconoReciente(asignacion.tarea.tipo?.clave ?? "");
                    return (
                      <Link
                        key={asignacion.tarea.id}
                        href={`/trabajos/${asignacion.tarea.id}?desde=recientes`}
                        className={styles.recienteItem}
                        onClick={() => onNavigate?.()}
                        title={`${asignacion.tarea.titulo}${asignacion.tarea.cliente ? ` · ${asignacion.tarea.cliente.nombre}` : ""}`}
                      >
                        <span className={styles.recienteIcono}>
                          <Icono size={14} strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className={styles.recienteTexto}>{etiquetaReciente(asignacion)}</span>
                        <span
                          className={styles.recienteEstadoPunto}
                          data-estado={asignacion.tarea.estado}
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  })
                )}
                <Link href="/asignaciones" className={styles.recienteVerTodas} onClick={() => onNavigate?.()}>
                  Ver todas
                </Link>
              </div>
            )}
          </section>
        )}
      </nav>

      <div className={styles.perfil} ref={perfilRef}>
        <button
          type="button"
          className={styles.perfilBoton}
          onClick={() => setMenuPerfil((v) => !v)}
          aria-expanded={menuPerfil}
          aria-haspopup="menu"
          aria-label="Mi perfil"
        >
          <Avatar
            tamano={32}
            src={yo?.foto_path || undefined}
            iniciales={(yo?.nombre || "?").charAt(0).toUpperCase()}
            alt={yo?.nombre || "Mi perfil"}
          />
          <span className={styles.perfilTexto}>
            <span className={styles.perfilNombre}>{yo?.nombre || "Mi perfil"}</span>
            {rolEtiqueta ? <span className={styles.perfilRol}>· {rolEtiqueta}</span> : null}
          </span>
          <ChevronsUpDown size={14} strokeWidth={1.75} className={styles.perfilFlecha} aria-hidden="true" />
        </button>

        {menuPerfil && (
          <div className={styles.perfilMenu} role="menu" aria-label="Opciones de mi perfil">
            {[
              { href: "/personalizacion", nombre: "Personalización", Icon: SlidersHorizontal },
              ...(!camarografo
                ? [
                    { href: "/perfil", nombre: "Perfil", Icon: User },
                    { href: "/configuracion", nombre: "Configuración", Icon: Settings },
                  ]
                : []),
              { href: "/ria?ayuda=1", nombre: "Ayuda", Icon: CircleHelp },
            ].map(({ href, nombre, Icon }, i, lista) => (
              <div key={href} role="none">
                {i === lista.length - 1 && <hr role="separator" className={styles.perfilSeparador} />}
                <Link
                  href={href}
                  role="menuitem"
                  className={styles.perfilMenuItem}
                  onClick={() => {
                    setMenuPerfil(false);
                    onNavigate?.();
                  }}
                >
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  {nombre}
                </Link>
              </div>
            ))}
            <button
              type="button"
              role="menuitem"
              className={styles.perfilMenuItem}
              onClick={() => {
                setMenuPerfil(false);
                confirmarSalida(() => void cerrarSesion());
              }}
            >
              <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
