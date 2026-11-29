// Operación manual de mantenimiento. Por defecto solo lista (no lee archivos .env).
// node scripts/reinicio-storage.mjs [--seco | --borrar]
// Para --borrar, confirma el host exacto con REINICIO_STORAGE_CONFIRMAR_HOST.
const buckets = ["chat", "asignaciones-adjuntos"];
const lote = 100;

async function principal() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !["--seco", "--borrar"].includes(args[0]))) {
    throw new Error("Uso: node scripts/reinicio-storage.mjs [--seco | --borrar]");
  }
  const borrar = args[0] === "--borrar";
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const origen = process.env.SUPABASE_URL?.trim();
  if (!origen || !clave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  let destino;
  try { destino = new URL(origen); } catch { throw new Error("SUPABASE_URL no es una URL válida."); }
  if (!(destino.protocol === "https:" || (destino.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(destino.hostname))) || destino.username || destino.password || destino.pathname !== "/" || destino.search || destino.hash) {
    throw new Error("SUPABASE_URL debe indicar solo el origen HTTPS o un servidor HTTP local.");
  }
  if (borrar && process.env.REINICIO_STORAGE_CONFIRMAR_HOST !== destino.host) {
    throw new Error("Para borrar, confirma el destino exacto con REINICIO_STORAGE_CONFIRMAR_HOST.");
  }
  console.log(`${borrar ? "Borrado" : "Modo seco"} en ${destino.host}`);
  const solicitar = async (bucket, accion, metodo, cuerpo) => {
    const etiqueta = `${bucket}: ${metodo}`;
    const res = await fetch(`${destino.origin}/storage/v1/object/${accion}${bucket}`, {
      method: metodo,
      headers: { apikey: clave, authorization: `Bearer ${clave}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo), redirect: "error", signal: AbortSignal.timeout(30_000),
    }).catch(() => { throw new Error(`${etiqueta}: no se pudo conectar con Storage.`); });
    if (!res.ok) throw new Error(`${etiqueta}: Storage devolvió HTTP ${res.status}.`);
    const filas = await res.json().catch(() => null);
    if (!Array.isArray(filas)) throw new Error(`${etiqueta}: respuesta inesperada.`);
    return filas;
  };
  async function listar(bucket) {
    const rutas = new Set();
    const carpetas = [""];
    for (let i = 0; i < carpetas.length; i++) {
      const prefix = carpetas[i];
      for (let offset = 0; ; offset += lote) {
        const filas = await solicitar(bucket, "list/", "POST", { prefix, limit: lote, offset, sortBy: { column: "name", order: "asc" } });
        for (const fila of filas) {
          if (typeof fila?.name !== "string" || !fila.name || /[\/\\]/.test(fila.name) || [".", ".."].includes(fila.name)) {
            throw new Error(`${bucket}: Storage devolvió un nombre de objeto inesperado.`);
          }
          const ruta = prefix ? `${prefix}/${fila.name}` : fila.name;
          if (fila.id == null && fila.metadata == null) carpetas.push(ruta);
          else rutas.add(ruta);
        }
        if (filas.length < lote) break;
      }
    }
    return [...rutas];
  }
  // Inventariar los dos buckets antes de eliminar; no paginar sobre una lista que va cambiando.
  const inventario = new Map();
  for (const bucket of buckets) {
    const rutas = await listar(bucket);
    inventario.set(bucket, rutas);
    console.log(`${bucket}: ${rutas.length} objeto(s)`);
    for (const ruta of rutas) console.log(`  ${JSON.stringify(ruta)}`);
  }
  if (!borrar) return;
  for (const [bucket, rutas] of inventario) {
    for (let i = 0; i < rutas.length; i += lote) {
      await solicitar(bucket, "", "DELETE", { prefixes: rutas.slice(i, i + lote) });
    }
    const pendientes = await listar(bucket);
    if (pendientes.length) throw new Error(`${bucket}: quedaron ${pendientes.length} objetos; pausa las escrituras antes de repetir.`);
    console.log(`${bucket}: verificado vacío.`);
  }
}

principal().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
