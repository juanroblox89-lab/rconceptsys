"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, FolderOpen } from "lucide-react";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { abrirSelectorGoogleDrive } from "@/components/PickerDriveCliente";
import { api } from "@/lib/api";
import type { DialogoPicker } from "@/lib/google-picker";
import type { Tarea } from "@/lib/types";
import { Boton } from "./Boton";
import { usePerfilActual } from "../AppShell";
import { useAviso } from "@/components/ui/Aviso";

export interface CarpetaDriveTareaProps {
  tarea: Tarea;
  onActualizada?: (tarea: Tarea) => void;
}

export function CarpetaDriveTarea({ tarea, onActualizada }: CarpetaDriveTareaProps) {
  const perfil = usePerfilActual();
  const { mostrarAviso } = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const [vinculada, setVinculada] = useState<{ tarea: number; url: string }>();
  const dialogoRef = useRef<DialogoPicker | null>(null);
  const vigenteRef = useRef(true);
  useEffect(() => {
    vigenteRef.current = true;
    return () => {
      vigenteRef.current = false;
      const dialogo = dialogoRef.current;
      dialogoRef.current = null;
      dialogo?.setVisible(false);
      dialogo?.dispose?.();
    };
  }, []);
  function fallo(msg: string) {
    if (!vigenteRef.current) return;
    mostrarAviso({ tipo: "error", titulo: "No se pudo elegir la carpeta", texto: msg });
    setOcupado(false);
  }
  async function elegir() {
    setOcupado(true);
    try {
      await abrirSelectorGoogleDrive({ clienteId: tarea.cliente_id ?? undefined, dialogoRef, vigenteRef,
        onCancelar: () => setOcupado(false), onError: fallo,
        onSeleccion: async ([ref]) => {
          if (ref?.tipo !== "carpeta") { fallo("Selecciona una carpeta existente, no un archivo."); return; }
          try {
            const actual = await api.adminPostTareaDriveCarpeta(tarea.id, { carpeta_id: ref.id });
            if (!vigenteRef.current) return;
            setVinculada({ tarea: tarea.id, url: actual.drive_carpeta_url ?? "" });
            onActualizada?.(actual);
            setOcupado(false);
          } catch (err) { fallo(err instanceof Error ? err.message : "Intenta de nuevo."); }
        },
      });
    } catch (err) { fallo(err instanceof Error ? err.message : "Conecta Drive en Gestión → Equipo."); }
  }
  const url = vinculada?.tarea === tarea.id ? vinculada.url : tarea.drive_carpeta_url;
  if (url && /^https:\/\/drive\.google\.com\//i.test(url)) return (
    <EnlaceExterno href={url} className="rc-btn rc-btn--secundario rc-btn--sm">
      <FolderOpen size={14} aria-hidden="true" /> Carpeta de la tarea <ExternalLink size={11} aria-hidden="true" />
    </EnlaceExterno>
  );
  return perfil?.es_admin ? <Boton variante="secundario" tamano="sm" onClick={() => void elegir()} cargando={ocupado}>
    <FolderOpen size={14} aria-hidden="true" /> Elegir carpeta existente
  </Boton> : <small>Este trabajo no tiene carpeta de Drive vinculada.</small>;
}
