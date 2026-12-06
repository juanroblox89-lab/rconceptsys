"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftOpen } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { Sidebar, esCamarografo, itemsNavegacion } from "@/components/Sidebar";
import { CampanaNotificaciones } from "@/components/CampanaNotificaciones";
import { FondoApariencia } from "@/components/FondoApariencia";
import { CambiosSinGuardarProvider } from "@/components/CambiosSinGuardar";
import { api } from "@/lib/api";
import { Perfil } from "@/lib/types";
import styles from "./AppShell.module.css";

const PerfilActual = createContext<Perfil | null | undefined>(undefined);
// undefined mientras se verifica; null si no se pudo verificar.
export const usePerfilActual = () => useContext(PerfilActual);

const STORAGE_KEY = "rc-sidebar";
const ACCESOS_EDITOR = [
  { href: "/tareas", titulo: "Tareas" },
  { href: "/", titulo: "Chat" },
  { href: "/ria", titulo: "RIA" },
  { href: "/factura", titulo: "Pagos" },
];

// Layout copiado de Globe: sidebar fija en desktop (se puede ocultar y queda un
// riel), drawer en móvil con pastilla flotante. El primer render es idéntico al
// del server (sidebar abierta); localStorage se lee tras montar y el script
// anti-flash del layout raíz ya aplicó data-sidebar="closed" si hacía falta.
export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [yo, setYo] = useState<Perfil | null>();
  const [badgeTareas, setBadgeTareas] = useState(0);
  const pathname = usePathname();
  const accesos = itemsNavegacion(yo);
  const accesosEditor = yo?.estado === "aprobado" && !yo.es_admin && yo.roles?.some((rol) => rol.clave === "editor")
    ? ACCESOS_EDITOR.flatMap(({ href, titulo }) =>
      accesos.filter((item) => item.href === href).map((item) => ({ ...item, titulo }))
    )
    : [];

  useEffect(() => {
    let montado = true;
    api.getYo()
      .then((p) => {
        if (montado) setYo(p);
      })
      .catch(() => { if (montado) setYo(null); });
    return () => {
      montado = false;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      try {
        setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "hidden");
      } catch {
        // Sin almacenamiento: sidebar abierta.
      }
    };
    window.addEventListener("rc-sidebar-sync", sync);
    sync();
    return () => window.removeEventListener("rc-sidebar-sync", sync);
  }, []);

  // Teclado virtual (móvil): altura visible como variable para que el layout lo siga.
  useEffect(() => {
    const vv = window.visualViewport;
    if (vv === null) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty("--rc-visual-viewport", `${Math.round(vv.height)}px`);
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      root.style.removeProperty("--rc-visual-viewport");
    };
  }, []);

  // Deslizar desde el borde izquierdo abre la sidebar; hacia la izquierda la cierra.
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let mode: "open" | "close" | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || window.innerWidth >= 1024) return;
      const t = e.touches[0];
      if (!t) return;
      startX = t.clientX;
      startY = t.clientY;
      if (!mobileOpen && startX <= 56) {
        tracking = true;
        mode = "open";
      } else if (mobileOpen) {
        tracking = true;
        mode = "close";
      } else {
        tracking = false;
        mode = null;
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || !mode || e.changedTouches.length === 0) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      tracking = false;
      if (mode === "open" && dx > 48 && dx > dy * 1.4) setMobileOpen(true);
      else if (mode === "close" && dx < -48 && Math.abs(dx) > dy * 1.4) setMobileOpen(false);
      mode = null;
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [mobileOpen]);

  // Con el drawer abierto el body no scrollea detrás; Escape lo cierra.
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  const setHidden = (hidden: boolean) => {
    setCollapsed(hidden);
    try {
      window.localStorage.setItem(STORAGE_KEY, hidden ? "hidden" : "shown");
      if (hidden) document.documentElement.dataset.sidebar = "closed";
      else delete document.documentElement.dataset.sidebar;
    } catch {
      // Sin almacenamiento: solo estado en memoria.
    }
  };

  return (
    <PerfilActual.Provider value={yo}>
      <CambiosSinGuardarProvider onSalirConfirmado={() => setMobileOpen(false)}>
        <FondoApariencia /><div className={styles.root} data-rc-shell>
      {/* Riel flotante (solo desktop con la sidebar colapsada). */}
      <nav className={`${styles.rail} ${collapsed ? styles.railVisible : ""}`} data-rc-chrome="rail" aria-label="Accesos">
        <div className={styles.railGroup}>
          {accesos
            .map(({ id, title, href, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/"
                  : href === "/asignaciones"
                    ? pathname.startsWith("/asignaciones") || pathname.startsWith("/trabajos")
                    : pathname.startsWith(href);
              const mostrarBadge = id === "tareas" && badgeTareas > 0;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`${styles.railButton} ${active ? styles.railActive : ""}`}
                  aria-label={mostrarBadge ? `${title} (${badgeTareas} pendientes)` : title}
                  title={title}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={18} strokeWidth={1.75} />
                  {mostrarBadge && <span className={styles.railBadge} aria-hidden="true">{badgeTareas}</span>}
                </Link>
              );
            })}
        </div>
        {/* Mi perfil al pie también en el riel (F5). */}
        {!esCamarografo(yo) && <div className={`${styles.railGroup} ${styles.railPerfil}`}>
          <Link
            href="/perfil"
            className={`${styles.railButton} ${pathname.startsWith("/perfil") ? styles.railActive : ""}`}
            aria-label="Mi perfil"
            title="Mi perfil"
          >
            <Avatar
              tamano={24}
              src={yo?.foto_path || undefined}
              iniciales={(yo?.nombre || "?").charAt(0).toUpperCase()}
              alt={yo?.nombre || "Mi perfil"}
            />
          </Link>
        </div>}
      </nav>

      {mobileOpen && <div className={styles.overlay} onClick={() => setMobileOpen(false)} />}

      <div className={`${styles.sidebarWrap} ${collapsed ? styles.sidebarHidden : ""}`}>
        <div className={styles.sidebarPanel} aria-hidden={collapsed || undefined}>
          <div className={styles.sidebarInner}>
            <Sidebar
              yo={yo}
              perfilControlado
              open={mobileOpen}
              onBadgeTareas={setBadgeTareas}
              onNavigate={() => {
                // Desktop: la barra queda como está. Móvil: el drawer se cierra al elegir.
                if (window.innerWidth < 768) setMobileOpen(false);
              }}
              onCollapse={() => {
                if (window.innerWidth < 768) setMobileOpen(false);
                else setHidden(true);
              }}
            />
          </div>
        </div>
      </div>

      <div className={styles.mainArea}>
        {/* Cabecera en flujo (móvil o desktop con la barra colapsada): reserva espacio real y nunca tapa el contenido. */}
        <header className={`${styles.topChrome} ${collapsed ? styles.topChromeDesktop : ""}`}>
          <div className={styles.pill} data-rc-chrome="pill">
            <button
              type="button"
              className={styles.menuButton}
              aria-label={collapsed ? "Abrir barra" : "Abrir menú"}
              title={collapsed ? "Abrir barra" : undefined}
              onClick={() => (collapsed && window.innerWidth >= 768 ? setHidden(false) : setMobileOpen(true))}
            >
              <PanelLeftOpen size={18} strokeWidth={1.75} />
            </button>
            <Link href="/" className={styles.brandLink} aria-label="Ir al inicio">
              <Logo size={16} className={styles.mobileTitle} />
            </Link>
          </div>
          {yo?.estado === "aprobado" && <CampanaNotificaciones />}
        </header>

        <main className={`${styles.main} ${collapsed ? styles.mainWithRail : ""}`}>
          <div key={pathname} data-rc-entrada className={styles.pantalla}>{children}</div>
        </main>
        {accesosEditor.length > 0 && (
          <nav className={styles.accesosMoviles} aria-label="Accesos rápidos" inert={mobileOpen}>
            {accesosEditor.map(({ href, titulo, icon: Icon }) => {
              const activo = pathname === href;
              return (
                <Link key={href} href={href} aria-current={activo ? "page" : undefined}>
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  {titulo}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </div>
      </CambiosSinGuardarProvider>
    </PerfilActual.Provider>
  );
}
