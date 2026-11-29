import { test } from 'node:test';
import assert from 'node:assert/strict';
import { procesarLote } from '../lotes-subida';
import { api } from '../api';

for (const cantidad of [2, 5, 10]) for (const concurrencia of [1, 2]) {
  test(`Chat: ${cantidad} archivos, ${concurrencia} en tránsito, avance y fallo independientes`, async () => {
    const original = globalThis.fetch;
    const avance = new Map<number, number[]>();
    const partes = new Map<string, number>();
    const metadatos: { nombre: string; mime: string; tamano: number }[] = [];
    let simultaneos = 0;
    let pico = 0;
    globalThis.fetch = async (entrada, opciones) => {
      const ruta = String(entrada);
      if (ruta.endsWith('/subidas')) {
        metadatos.push(JSON.parse(String(opciones?.body)));
        const id = String(metadatos.length);
        simultaneos++;
        pico = Math.max(pico, simultaneos);
        return Response.json({ id, token: 'qa', parte_bytes: 2 * 1024 ** 2 }, { status: 201 });
      }
      const id = ruta.split('/')[4];
      if (opciones?.method === 'PUT') {
        const parte = opciones.body as Blob;
        assert.ok(parte.size <= 2 * 1024 ** 2);
        partes.set(id, (partes.get(id) ?? 0) + parte.size);
        await new Promise(res => setImmediate(res));
        return new Response(null, { status: 204 });
      }
      simultaneos--;
      assert.equal(partes.get(id), metadatos[Number(id) - 1].tamano);
      if (id === '2') return Response.json({ error: { mensaje: 'Fallo simulado' } }, { status: 503 });
      return Response.json({ id: Number(id), nombre: metadatos[Number(id) - 1].nombre }, { status: 201 });
    };
    try {
      const nombres = ['Edición uno.png', 'Vídeo corto.webm', 'Ficha técnica.pdf', 'Audio guía.wav'];
      const tipos = ['image/png', 'video/webm', 'application/pdf', 'audio/wav'];
      const archivos = Array.from({ length: cantidad }, (_, i) => new File([new Uint8Array(i ? 20 : 20 * 1024 ** 2 - 1)], nombres[i % 4], { type: tipos[i % 4] }));
      const resultado = await procesarLote(archivos.map((f, i) => ({ f, i })), ({ f, i }) => {
        avance.set(i, []);
        return api.postChatAdjunto(f, undefined, p => avance.get(i)?.push(p));
      }, concurrencia);
      assert.equal(pico, concurrencia);
      assert.equal(resultado.filter(r => r.status === 'fulfilled').length, cantidad - 1);
      assert.equal(resultado[1].status, 'rejected');
      assert.ok(avance.get(0)!.length > 2);
      assert.equal(avance.get(1)?.at(-1), 95);
      for (const [i, pasos] of avance) if (i !== 1) assert.equal(pasos.at(-1), 100);
      assert.deepEqual(metadatos.map(v => v.nombre), archivos.map(f => f.name));
    } finally { globalThis.fetch = original; }
  });
}
