"use client";

import { usePerfilActual } from "@/components/AppShell";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { AdminTareas } from "@/components/AdminTareas";
import { MisTareas } from "@/components/MisTareas";

export default function TareasPage() {
  const yo = usePerfilActual();

  if (yo === undefined) {
    return (
      <div style={{ maxWidth: 840, margin: "2rem auto", padding: "0 1rem" }}>
        <Esqueleto filas={6} />
      </div>
    );
  }

  if (yo?.es_admin) {
    return <AdminTareas />;
  }

  return <MisTareas />;
}
