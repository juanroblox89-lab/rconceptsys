import { AppShell } from "@/components/AppShell";
import { BarreraCelular } from "@/components/BarreraCelular";

// Layout persistente: el AppShell se monta una sola vez para todas las rutas
// privadas. ProveedorAvisos ya vive en app/layout.tsx para evitar duplicación.
export default function AppGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <BarreraCelular>
      <AppShell>{children}</AppShell>
    </BarreraCelular>
  );
}
