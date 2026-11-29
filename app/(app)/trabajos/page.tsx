import { redirect } from "next/navigation";

// La lista utiliza la ruta histórica de Asignaciones; los detalles quedan en /trabajos/[id].
export default function TrabajosPage() {
  redirect("/asignaciones");
}
