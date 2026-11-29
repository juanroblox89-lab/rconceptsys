"use client";

import { useId, useState } from "react";
import { FolderOpen } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/Boton";
import { cuentaEquipoEsperada } from "@/lib/drive-equipo";

const CLAVE_OCULTO = "rc:aviso-cuenta-drive:oculto";

function leerOculto(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CLAVE_OCULTO) === "1";
  } catch {
    return false;
  }
}

function guardarOculto(): void {
  try {
    window.localStorage.setItem(CLAVE_OCULTO, "1");
  } catch {
    // Sin almacenamiento (modo privado): el aviso vuelve a salir la próxima vez.
  }
}

export function AvisoCuentaDrive({
  cuenta,
  abriendo = false,
  onCancelar,
  onContinuar,
  textoBoton = "Abrir Google Drive",
}: {
  cuenta?: string | null;
  abriendo?: boolean;
  onCancelar: () => void;
  onContinuar: () => void;
  textoBoton?: string;
}) {
  const correo = cuentaEquipoEsperada(cuenta);
  const idCasilla = useId();
  // El aviso solo aparece tras un clic del usuario (nunca en el HTML del servidor), así que se puede leer al montar.
  const [oculto] = useState(leerOculto);
  const [noMostrar, setNoMostrar] = useState(false);

  const continuar = () => {
    if (noMostrar) guardarOculto();
    onContinuar();
  };

  return (
    <div
      role="region"
      aria-label="Aviso de cuenta de Google Drive"
      style={{ display: "flex", flexDirection: "column", gap: "var(--rc-esp-8)" }}
    >
      {!oculto && (
        <>
          <Aviso
            tipo="advertencia"
            titulo={<>Usa la cuenta {correo}</>}
            texto={
              <>
                Antes de continuar, asegúrate de iniciar sesión con <strong>{correo}</strong> en Google Drive para ver y seleccionar las carpetas del equipo.
              </>
            }
          />
          <label
            htmlFor={idCasilla}
            style={{ display: "inline-flex", alignItems: "center", gap: "var(--rc-esp-8)", fontSize: 13, cursor: "pointer", alignSelf: "flex-start", minHeight: 32 }}
          >
            <input id={idCasilla} type="checkbox" checked={noMostrar} onChange={(e) => setNoMostrar(e.target.checked)} />
            No volver a mostrar este aviso
          </label>
        </>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--rc-esp-8)", justifyContent: "flex-end" }}>
        <Boton variante="secundario" tamano="sm" onClick={onCancelar} disabled={abriendo}>
          Cancelar
        </Boton>
        <Boton variante="primario" tamano="sm" cargando={abriendo} onClick={continuar}>
          <FolderOpen size={14} aria-hidden="true" />
          {textoBoton}
        </Boton>
      </div>
    </div>
  );
}
