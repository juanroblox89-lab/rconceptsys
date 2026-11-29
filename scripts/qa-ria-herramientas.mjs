import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright';

assert.ok(process.argv[2], 'Indica una copia compilada, aislada y sin archivos de entorno.');
const carpeta = resolve(process.argv[2]);
const out = resolve('capturas-ria-herramientas');
mkdirSync(out, { recursive: true });
const puerto = 3387;
const base = `http://127.0.0.1:${puerto}`;
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const env = Object.fromEntries(['PATH','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].filter(k => process.env[k]).map(k => [k,process.env[k]]));
const server = spawn(process.execPath, [next, 'start', carpeta, '-p', String(puerto), '-H', '127.0.0.1'], { cwd: carpeta, windowsHide: true, stdio: 'inherit', env: { ...env, BACKEND_URL: 'http://127.0.0.1:1', NEXT_TELEMETRY_DISABLED: '1' } });
const salida = once(server, 'exit');
console.log(`QA Next PID ${server.pid} (oculto)`);
const medidas = [];
const admin = { id: 'admin-qa', nombre: 'Alicia QA', es_admin: true, roles: [], estado: 'aprobado' };
const persona = { id: 'andres-qa', nombre: 'Andrés QA', estado: 'aprobado', roles: [], es_admin: false };
const fecha = '2026-11-30';
const hoy = new Date().toISOString();
const cliente = { id: 7, nombre: 'Villa Grande QA', activo: true };
const tipo = { id: 1, nombre: 'Grabación de video', activo: true, unidad: 'trabajo' };
const tarea = { id: 42, creada_en: hoy, estado: 'pendiente', titulo: 'Grabar reel de Villa Grande QA', cliente_id: 7, cliente, asignado_a: persona.id, asignado: persona, creador: admin, tipo_id: 1, tipo, fecha_limite: fecha, hora_limite: '10:00', drive_referencias: [] };
const resumen = `Crear tarea: ${tarea.titulo} · Andrés QA · Grabación de video · lunes 30 nov 2026, 10:00 a. m. (Bogotá)\nDescripción: Reel vertical de 30 segundos.`;
const fondo = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#263449"/><circle cx="850" cy="150" r="120" fill="#687e9b"/><path d="M0 800V570l400-220 270 170 350-300 260 290v290Z" fill="#455e78"/></svg>';
let browser;
try {
  for (let i = 0; ; i++) {
    if (i === 70 || server.exitCode !== null) throw new Error('Next no arrancó.');
    if ((await fetch(base + '/login', { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) break;
    await esperar(250);
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-background-networking','--disable-gpu','--renderer-process-limit=2'] });
  for (const width of [375, 1280]) for (const variante of ['claro', 'oscuro', 'glass']) {
    const modo = variante === 'claro' ? 'claro' : 'oscuro';
    const tema = variante === 'glass' ? 'glass' : modo === 'claro' ? 'rconcept' : 'rconcept-dark';
    const caso = `${width}-${variante}`;
    const altura = width === 375 ? 812 : 800;
    const ctx = await browser.newContext({ viewport: { width, height: altura }, colorScheme: modo === 'claro' ? 'light' : 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' });
    let registros = 0, cancelaciones = 0, fallo = true;
    const acciones = new Map();
    const mensajes = [];
    try {
      await ctx.addCookies([{ name: 'rc_access_token', value: 'qa-sintetico', url: base }]);
      await ctx.route('**/*', async route => {
        const req = route.request(), u = new URL(req.url()), path = u.pathname;
        if (u.origin !== base) return route.abort();
        if (!path.startsWith('/api/')) return route.continue();
        const json = (dato, status = 200) => route.fulfill({ json: dato, status });
        if (path === '/api/yo') return json(admin);
        if (path === '/api/yo/celular') return json({ celular: '+573005550100' });
        if (path === '/api/yo/apariencia') return json({ tema, modo, movimiento: 'reducido', oscurecido: 25, imagen: tema === 'glass' ? '42424242424242424242424242424242.png' : undefined });
        if (path.startsWith('/api/yo/apariencia/fondo/')) return route.fulfill({ contentType: 'image/svg+xml', body: fondo });
        if (path === '/api/notificaciones') return json({ notificaciones: [], no_leidas: 0 });
        if (path === '/api/equipo/resumen') return json({ nombre: 'Equipo QA', enlaces: [], actividad: {} });
        if (path === '/api/ria') return json(mensajes);
        if (path === '/api/ria/acciones') return json([...acciones.values()].reverse());
        if (path === '/api/admin/tareas/42' || path === '/api/tareas/42/detalle') return json(registros === 1 ? tarea : {}, registros === 1 ? 200 : 404);
        const decision = /^\/api\/ria\/acciones\/([^/]+)\/(confirmar|cancelar)$/.exec(path);
        if (decision) {
          const accion = acciones.get(decision[1]);
          assert.ok(accion);
          if (accion.estado !== 'pendiente') return json(accion);
          if (decision[2] === 'cancelar') {
            cancelaciones++;
            accion.estado = 'cancelada';
          } else {
            await esperar(350);
            if (fallo) { fallo = false; return json({ error: { mensaje: 'No pudimos comprobar el cambio. Intenta de nuevo.' } }, 503); }
            registros++;
            Object.assign(accion, { estado: 'hecha', resultado: { mensaje: `Listo, creé la tarea «${tarea.titulo}».`, enlace: '/trabajos/42?desde=tareas' } });
          }
          return json(accion);
        }
        return json([]);
      });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', e => errores.push(e.message));
      page.setDefaultTimeout(10_000);
      await page.exposeBinding('guardarFixtureRIA', (_s, tipoEvento, dato) => {
        if (tipoEvento === 'accion_pendiente') acciones.set(dato.id, dato);
        if (tipoEvento === 'fin') mensajes.push(...dato);
      });
      // Simula el proveedor/API con un ReadableStream real, sin un segundo servidor.
      await page.addInitScript(({ resumen, fechaCreada }) => {
        const real = window.fetch.bind(window);
        window.fetch = async (input, opciones) => {
          if (input !== '/api/ria' || opciones?.method !== 'POST') return real(input, opciones);
          const { pregunta } = JSON.parse(opciones.body);
          const esLectura = pregunta.includes('vencen');
          const esCancelacion = pregunta.includes('Cancelar prueba');
          const id = esLectura ? 1 : esCancelacion ? 5 : 3;
          const x = { id: `00000000-0000-4000-8000-${String(id).padStart(12,'0')}`, resumen, vence_en: new Date(Date.now() + 900_000).toISOString(), estado: 'pendiente' };
          const texto = esLectura ? 'No hay tareas vencidas en esta consulta.' : 'Preparé el cambio. Revísalo antes de confirmarlo.';
          const msg = { id: id + 1, pregunta_id: id, rol: 'assistant', cuerpo: texto, creado_en: fechaCreada };
          return new Response(new ReadableStream({ async start(stream) {
            const enviar = (evento, dato) => stream.enqueue(new TextEncoder().encode(`event: ${evento}\ndata: ${JSON.stringify(dato)}\n\n`));
            enviar('inicio', { escribiendo: true });
            enviar('herramienta', { texto: esLectura ? 'Consultando tareas…' : 'Preparando la tarea…' });
            if (esLectura) await new Promise(r => { window.terminarConsultaQA = r; });
            enviar('herramienta', { texto: '' });
            if (!esLectura) {
              await window.guardarFixtureRIA('accion_pendiente', x);
              enviar('accion_pendiente', x);
            }
            enviar('delta', { texto });
            await window.guardarFixtureRIA('fin', [{ id, rol: 'user', cuerpo: pregunta, creado_en: fechaCreada }, msg]);
            enviar('fin', msg);
            stream.close();
          } }), { headers: { 'content-type': 'text/event-stream' } });
        };
      }, { resumen, fechaCreada: hoy });
      await page.goto(base + '/ria', { waitUntil: 'domcontentloaded' });
      const entrada = page.getByRole('textbox', { name: 'Mensaje para RIA' });
      async function escribir(texto) {
        await entrada.fill(texto);
        await page.getByRole('button', { name: 'Enviar a RIA' }).click();
      }
      async function capturar(nombre, el) {
        await el.waitFor();
        await el.scrollIntoViewIfNeeded();
        await page.waitForFunction(({ tema, modo }) => document.documentElement.dataset.rcTema === tema && document.documentElement.dataset.rcModo === modo && (tema !== 'glass' || Boolean(document.documentElement.style.getPropertyValue('--rc-personal-imagen'))), { tema, modo });
        const r = await el.evaluate(e => { const b = e.getBoundingClientRect(); return { ancho: document.documentElement.scrollWidth, x: b.x, derecha: b.right, alto: b.height }; });
        assert.equal(r.ancho, width);
        assert.ok(r.x >= -0.5 && r.derecha <= width + 0.5 && r.alto > 0, JSON.stringify(r));
        await page.screenshot({ path: `${out}/${caso}-${nombre}.png`, animations: 'disabled' });
        medidas.push({ caso, nombre, altura, ...r });
      }
      await page.getByRole('heading', { name: /¿En qué te ayudo/ }).waitFor();
      await escribir('¿Qué tareas vencen hoy?');
      const progreso = page.getByRole('status').filter({ hasText: 'Consultando tareas…' });
      await capturar('01-herramienta', progreso);
      await page.evaluate(() => window.terminarConsultaQA());
      await page.getByText('No hay tareas vencidas en esta consulta.').waitFor();
      await progreso.waitFor({ state: 'detached' });
      await escribir('Crea una tarea para Andrés: reel de Villa Grande el lunes a las 10');
      let tarjeta = page.getByRole('region', { name: 'Confirma el cambio' });
      await capturar('02-confirmacion', tarjeta);
      assert.equal(registros, 0);
      // La propuesta se recupera después de recargar; el teclado confirma el mismo ID.
      await page.reload({ waitUntil: 'domcontentloaded' });
      tarjeta = page.getByRole('region', { name: 'Confirma el cambio' });
      await tarjeta.getByRole('button', { name: 'Cancelar' }).focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Confirmar');
      await page.keyboard.press('Enter');
      await tarjeta.getByText('Procesando tu decisión…').waitFor();
      assert.ok(await tarjeta.getByRole('button', { name: 'Confirmar' }).isDisabled());
      await tarjeta.getByRole('alert').getByText(/No pudimos comprobar/).waitFor();
      assert.equal(registros, 0);
      await tarjeta.getByRole('button', { name: 'Confirmar' }).press('Enter');
      const hecha = page.getByRole('region', { name: 'Acción completada' });
      await capturar('03-tarea-creada', hecha);
      assert.equal(registros, 1);
      await hecha.getByRole('link', { name: 'Abrir tarea' }).click();
      await page.waitForURL('**/trabajos/42?desde=tareas');
      await page.getByRole('heading', { name: tarea.titulo }).waitFor();
      await page.goto(base + '/ria', { waitUntil: 'domcontentloaded' });
      await page.getByRole('region', { name: 'Acción completada' }).waitFor();
      await escribir('Cancelar prueba después de preparar otra tarea');
      await page.getByRole('region', { name: 'Confirma el cambio' }).getByRole('button', { name: 'Cancelar' }).press('Enter');
      await page.getByRole('region', { name: 'Acción cancelada' }).waitFor();
      assert.equal(cancelaciones, 1);
      assert.equal(registros, 1);
      assert.deepEqual(errores, []);
      console.log(`${caso}: 3 capturas, teclado, error/reintento, recarga, enlace y cancelación OK`);
    } finally { await ctx.close(); }
  }
  writeFileSync(resolve(out, 'mediciones.json'), JSON.stringify(medidas, null, 2));
} finally {
  try { await browser?.close(); } finally {
    if (server.exitCode === null) server.kill();
    await salida;
    console.log(`QA Next PID ${server.pid} cerrado; puerto ${puerto}.`);
  }
}
