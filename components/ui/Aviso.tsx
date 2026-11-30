"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, Check, Info, X } from "lucide-react";

export type TipoAviso = "exito" | "info" | "advertencia" | "error";

export interface AccionAviso {
  etiqueta: string;
  onClick: () => void | Promise<void>;
}

export interface AvisoProps {
  tipo?: TipoAviso;
  titulo: React.ReactNode;
  texto?: React.ReactNode;
  accion?: AccionAviso;
  saliendo?: boolean;
  onCerrar?: () => void;
  className?: string;
  envoltorioClassName?: string;
}

const CONFIG_AVISOS: Record<
  TipoAviso,
  { claseToast: string; Icono: React.ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>; role: "status" | "alert" }
> = {
  exito: {
    claseToast: "rc-toast--exito",
    Icono: Check,
    role: "status",
  },
  info: {
    claseToast: "rc-toast--info",
    Icono: Info,
    role: "status",
  },
  advertencia: {
    claseToast: "rc-toast--advertencia",
    Icono: AlertTriangle,
    role: "alert",
  },
  error: {
    claseToast: "rc-toast--error",
    Icono: AlertCircle,
    role: "alert",
  },
};

export function Aviso({
  tipo = "info",
  titulo,
  texto,
  accion,
  saliendo = false,
  onCerrar,
  className = "",
  envoltorioClassName = "",
}: AvisoProps) {
  const cfg = CONFIG_AVISOS[tipo];
  const Icono = cfg.Icono;

  return (
    <div
      className={`rc-toast ${cfg.claseToast} ${saliendo ? "rc-toast--saliendo" : ""} ${envoltorioClassName} ${className}`.trim()}
      role={cfg.role}
    >
      <span className="rc-toast__icono" aria-hidden="true">
        <Icono size={13} strokeWidth={1.75} aria-hidden={true} />
      </span>
      <div className="rc-toast__contenido">
        <span className="rc-toast__titulo">{titulo}</span>
        {texto && <span className="rc-toast__texto">{texto}</span>}
      </div>
      {accion && (
        <button
          type="button"
          className="rc-toast__accion"
          onClick={() => {
            void accion.onClick();
            onCerrar?.();
          }}
        >
          {accion.etiqueta}
        </button>
      )}
      {onCerrar && (
        <button
          type="button"
          className="rc-toast__cerrar"
          aria-label="Cerrar aviso"
          onClick={onCerrar}
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// Contexto, Proveedor y Hook para Avisos flotantes
// -------------------------------------------------------------
export interface AvisoItem {
  id: string;
  tipo: TipoAviso;
  titulo: React.ReactNode;
  texto?: React.ReactNode;
  accion?: AccionAviso;
  duracionMs?: number;
  saliendo?: boolean;
}

interface ContextoAvisosType {
  mostrarAviso: (aviso: Omit<AvisoItem, "id" | "saliendo">) => string;
  cerrarAviso: (id: string) => void;
}

const ContextoAvisos = createContext<ContextoAvisosType | null>(null);

export function ProveedorAvisos({ children }: { children: React.ReactNode }) {
  const [avisos, setAvisos] = useState<AvisoItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const limpiarTimer = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
  }, []);

  const cerrarAviso = useCallback(
    (id: string) => {
      limpiarTimer(id);
      const reducido =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reducido) {
        setAvisos((prev) => prev.filter((a) => a.id !== id));
        return;
      }
      setAvisos((prev) => prev.map((a) => (a.id === id ? { ...a, saliendo: true } : a)));
      const salidaTimer = setTimeout(() => {
        timersRef.current.delete(`${id}:out`);
        setAvisos((prev) => prev.filter((a) => a.id !== id));
      }, 160);
      timersRef.current.set(`${id}:out`, salidaTimer);
    },
    [limpiarTimer],
  );

  useEffect(() => {
    const mapa = timersRef.current;
    return () => {
      for (const t of mapa.values()) clearTimeout(t);
      mapa.clear();
    };
  }, []);

  const mostrarAviso = useCallback(
    ({ tipo, titulo, texto, accion, duracionMs = accion ? 6000 : 4000 }: Omit<AvisoItem, "id" | "saliendo">) => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const nuevo: AvisoItem = { id, tipo, titulo, texto, accion, duracionMs };

      setAvisos((prev) => [...prev, nuevo]);

      if (duracionMs > 0) {
        const timer = setTimeout(() => {
          cerrarAviso(id);
        }, duracionMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [cerrarAviso],
  );

  return (
    <ContextoAvisos.Provider value={{ mostrarAviso, cerrarAviso }}>
      {children}
      {avisos.length > 0 && (
        <aside
          aria-live="polite"
          data-rc-avisos-flotantes
          className="rc-avisos-flotantes"
        >
          {avisos.map((item) => (
            <div key={item.id} style={{ pointerEvents: "auto" }}>
              <Aviso
                tipo={item.tipo}
                titulo={item.titulo}
                texto={item.texto}
                accion={item.accion}
                saliendo={item.saliendo}
                onCerrar={() => cerrarAviso(item.id)}
              />
            </div>
          ))}
        </aside>
      )}
    </ContextoAvisos.Provider>
  );
}

export function useAviso() {
  const ctx = useContext(ContextoAvisos);
  if (!ctx) {
    // Si se usa fuera del proveedor, fallback seguro en consola
    return {
      mostrarAviso: (aviso: Omit<AvisoItem, "id" | "saliendo">) => {
        console.warn("useAviso usado fuera de ProveedorAvisos:", aviso);
        return "";
      },
      cerrarAviso: () => {},
    };
  }
  return ctx;
}
