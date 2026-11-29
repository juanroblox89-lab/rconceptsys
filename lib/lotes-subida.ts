// Limita el número de archivos en tránsito sin cancelar el resto del lote.
export async function procesarLote<T, R>(archivos: readonly T[], subir: (archivo: T) => Promise<R>, concurrencia = 2): Promise<PromiseSettledResult<R>[]> {
  const resultados = new Array<PromiseSettledResult<R>>(archivos.length);
  let siguiente = 0;
  async function turno() {
    while (siguiente < archivos.length) {
      const i = siguiente++;
      try { resultados[i] = { status: "fulfilled", value: await subir(archivos[i]) }; }
      catch (reason) { resultados[i] = { status: "rejected", reason }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(archivos.length, Math.max(1, concurrencia)) }, turno));
  return resultados;
}
