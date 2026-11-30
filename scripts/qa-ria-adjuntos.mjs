import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'capturas-ria-adjuntos');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const puerto = 3391;
const base = `http://127.0.0.1:${puerto}`;
const formatos = [375, 1280].flatMap(width => ['claro', 'oscuro', 'glass'].map(variante => {
  const modo = variante === 'claro' ? 'claro' : 'oscuro';
  return {
    slug: `${width}-${variante}`,
    width,
    height: width === 375 ? 812 : 800,
    modo,
    tema: variante === 'glass' ? 'glass' : modo === 'claro' ? 'rconcept' : 'rconcept-dark',
  };
}));

function crearPNGValido(w = 180, h = 120) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = buf => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (tipo, data) => {
    const t = Buffer.from(tipo, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 3);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const p = row + 1 + x * 3;
      const banda = Math.abs(y - h / 2) < 16 || Math.abs(x - w / 2) < 16;
      raw[p] = banda ? 245 : 37;
      raw[p + 1] = banda ? 196 : 99;
      raw[p + 2] = banda ? 81 : 235;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const pngBytes = crearPNGValido(180, 120);
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 12 Tf 50 700 Td (Brief de Villa Grande) Tj ET\nendstream\nendobj\n%%EOF\n');
const fondoGlass = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#263449"/><circle cx="850" cy="150" r="120" fill="#687e9b"/><path d="M0 800V570l400-220 270 170 350-300 260 290v290Z" fill="#455e78"/></svg>';

function puertoOcupado() {
  return new Promise(r => {
    const s = connect({ host: '127.0.0.1', port: puerto });
    const fin = v => { s.destroy(); r(v); };
    s.once('connect', () => fin(true));
    s.once('error', () => fin(false));
    s.setTimeout(1000, () => fin(false));
  });
}

mkdirSync(out, { recursive: true });
assert.equal(await puertoOcupado(), false, `Puerto ${puerto} ocupado`);

const stage = mkdtempSync(join(tmpdir(), 'rconcept-qa-ria-adjuntos-'));
for (const nombre of ['app', 'components', 'lib', 'public', 'next.config.ts', 'package.json', 'tsconfig.json', 'proxy.ts']) {
  cpSync(join(root, nombre), join(stage, nombre), { recursive: true, filter: src => !/^\.env/i.test(basename(src)) });
}
symlinkSync(join(root, 'node_modules'), join(stage, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
const fuentesMock = join(stage, 'qa-fuentes.cjs');
writeFileSync(fuentesMock, `module.exports = new Proxy({}, { get: () => "@font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap; src: local('Arial'); }" });\n`);

const env = Object.fromEntries(['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'SYSTEMDRIVE', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA'].map(k => [k, process.env[k]]).filter(([, v]) => v));
const qaEnv = { ...env, BACKEND_URL: 'http://127.0.0.1:1', NEXT_TELEMETRY_DISABLED: '1', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fuentesMock, NEXT_PRIVATE_WORKER: '1', RAYON_NUM_THREADS: '2' };
console.log('Compilando copia aislada con next build --webpack...');
execFileSync(process.execPath, [next, 'build', '--webpack', stage], { cwd: stage, env: qaEnv, windowsHide: true, stdio: 'inherit' });
const server = spawn(process.execPath, [next, 'start', stage, '-p', String(puerto), '-H', '127.0.0.1'], {
  cwd: stage,
  windowsHide: true,
  stdio: 'inherit',
  env: qaEnv,
});
const salida = once(server, 'exit').then(([code, sig]) => ({ code, sig }));
console.log(`QA Next PID ${server.pid} (oculto) en puerto ${puerto}`);

let browser;
const mediciones = [];
try {
  for (let i = 0; ; i++) {
    if (i === 160 || server.exitCode !== null) throw new Error(`Next dev no arrancó a tiempo (exitCode=${server.exitCode}, i=${i}).`);
    if (await puertoOcupado()) break;
    await esperar(250);
  }

  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--disable-background-networking', '--disable-gpu', '--renderer-process-limit=2', '--no-first-run'],
  });

  const admin = { id: 'juan-qa', nombre: 'Juan QA', es_admin: true, roles: [], estado: 'aprobado' };
  const hoy = new Date().toISOString();

  for (const cfg of formatos) {
    const ctx = await browser.newContext({
      viewport: { width: cfg.width, height: cfg.height },
      hasTouch: cfg.width === 375,
      colorScheme: cfg.modo === 'oscuro' ? 'dark' : 'light',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const mensajes = [];
    const acciones = new Map();
    const adjuntosDB = new Map();
    const subidasPend = new Map();
    let seqAdj = 100;

    try {
      await ctx.addCookies([{ name: 'rc_access_token', value: 'qa-sintetico', url: base }]);
      await ctx.route('**/*', async route => {
        const req = route.request();
        const u = new URL(req.url());
        const p = u.pathname;
        if (u.origin !== base) return route.abort();
        if (!p.startsWith('/api/')) return route.continue();
        const json = (dato, status = 200) => route.fulfill({ json: dato, status });

        if (p === '/api/yo') return json(admin);
        if (p === '/api/yo/celular') return json({ celular: '+573005550100' });
        if (p === '/api/yo/apariencia') return json({ tema: cfg.tema, modo: cfg.modo, movimiento: 'reducido', oscurecido: 25, imagen: cfg.tema === 'glass' ? '42424242424242424242424242424242.png' : undefined });
        if (p.startsWith('/api/yo/apariencia/fondo/')) return route.fulfill({ contentType: 'image/svg+xml', body: fondoGlass });
        if (p === '/api/notificaciones') return json({ notificaciones: [], no_leidas: 0 });
        if (p === '/api/equipo/resumen') return json({ nombre: 'RConcept QA', enlaces: [], actividad: {} });
        if (p === '/api/ria' && req.method() === 'GET') return json(mensajes);
        if (p === '/api/ria/acciones') return json([...acciones.values()].reverse());

        if (p === '/api/ria/subidas' && req.method() === 'POST') {
          const body = JSON.parse(req.postData() || '{}');
          const id = `sub-${++seqAdj}`;
          subidasPend.set(id, { ...body, chunks: [] });
          return json({ id, token: `tok-${id}`, parte_bytes: 2 * 1024 * 1024 }, 201);
        }
        const mParte = /^\/api\/ria\/subidas\/([^/]+)\/partes\/\d+$/.exec(p);
        if (mParte && req.method() === 'PUT') {
          const sub = subidasPend.get(mParte[1]);
          if (sub) sub.chunks.push(req.postDataBuffer() || Buffer.alloc(0));
          return route.fulfill({ status: 204, body: '' });
        }
        const mFin = /^\/api\/ria\/subidas\/([^/]+)\/finalizar$/.exec(p);
        if (mFin && req.method() === 'POST') {
          const sub = subidasPend.get(mFin[1]);
          const data = Buffer.concat(sub?.chunks || []);
          const id = ++seqAdj;
          const esImg = /\.(png|jpe?g|webp)$/i.test(sub.nombre);
          const adj = {
            id,
            autor_id: admin.id,
            tipo: esImg ? 'imagen' : 'archivo',
            nombre: sub.nombre,
            mime: esImg ? 'image/png' : 'application/pdf',
            tamano: data.length || sub.tamano,
            creado_en: hoy,
          };
          adjuntosDB.set(id, { adj, data });
          return json(adj, 201);
        }
        const mFile = /^\/api\/ria\/adjuntos\/(\d+)\/archivo$/.exec(p);
        if (mFile && req.method() === 'GET') {
          const item = adjuntosDB.get(Number(mFile[1]));
          if (!item) return json({ error: { codigo: 'no_encontrado', mensaje: 'No encontrado' } }, 404);
          return route.fulfill({ status: 200, contentType: item.adj.mime, body: item.data });
        }
        const mConf = /^\/api\/ria\/acciones\/([^/]+)\/(confirmar|cancelar)$/.exec(p);
        if (mConf) {
          const acc = acciones.get(mConf[1]);
          Object.assign(acc, { estado: 'hecha', resultado: { mensaje: 'Listo, creé la tarea con 1 archivo de referencia.', enlace: '/trabajos/42?desde=tareas' } });
          return json(acc);
        }
        return json([]);
      });

      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', e => errores.push(e.message));
      page.setDefaultTimeout(15_000);
      page.setDefaultNavigationTimeout(80_000);

      await page.exposeBinding('guardarTurnoQA', (_s, tipo, dato) => {
        if (tipo === 'accion') acciones.set(dato.id, dato);
        if (tipo === 'fin') mensajes.push(...dato);
      });

      await page.addInitScript(({ fechaCreada }) => {
        const real = window.fetch.bind(window);
        let msgCounter = 1;
        window.fetch = async (input, init) => {
          if (input !== '/api/ria' || init?.method !== 'POST') return real(input, init);
          const { pregunta = '', adjuntos = [] } = JSON.parse(init.body);
          const pid = msgCounter++;
          const rid = msgCounter++;
          const adjObjs = adjuntos.map(id => window.__qaAdjuntosMeta?.[id]).filter(Boolean);
          const quiereTarea = /tarea/i.test(pregunta);
          const accion = quiereTarea ? {
            id: '00000000-0000-4000-8000-000000000042',
            resumen: `Crear tarea: Grabar reel de prueba · Juan QA · Grabación · 2026-12-02 18:00 (Bogotá)\nReferencias adjuntas: ${adjObjs.map(a => a.nombre).join(', ') || 'boceto.png'}`,
            estado: 'pendiente',
            vence_en: new Date(Date.now() + 900_000).toISOString(),
          } : null;
          const respTexto = quiereTarea
            ? 'Preparé la tarea con la imagen como referencia. Confírmala si está bien.'
            : adjObjs.some(a => a.tipo === 'imagen')
              ? 'Veo un cuadro PNG azul con franja clara.'
              : 'Resumen del documento: trata sobre el brief de Villa Grande.';
          const msg = {
            id: rid,
            pregunta_id: pid,
            rol: 'assistant',
            cuerpo: respTexto,
            adjuntos_pregunta: adjObjs,
            creado_en: fechaCreada,
          };
          return new Response(new ReadableStream({
            async start(stream) {
              const enviar = (ev, d) => stream.enqueue(new TextEncoder().encode(`event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`));
              enviar('inicio', { escribiendo: true });
              if (accion) {
                await window.guardarTurnoQA('accion', accion);
                enviar('accion_pendiente', accion);
              }
              enviar('delta', { texto: respTexto });
              await window.guardarTurnoQA('fin', [
                { id: pid, rol: 'user', cuerpo: pregunta, adjuntos: adjObjs, creado_en: fechaCreada },
                msg,
              ]);
              enviar('fin', msg);
              stream.close();
            },
          }), { headers: { 'content-type': 'text/event-stream' } });
        };
      }, { fechaCreada: hoy });

      // Interceptamos la respuesta de finalizar en la página para exponer los metadatos al stream mock.
      await page.addInitScript(() => {
        window.__qaAdjuntosMeta = {};
        const origFetch = window.fetch.bind(window);
        window.fetch = async (input, init) => {
          const r = await origFetch(input, init);
          if (typeof input === 'string' && input.endsWith('/finalizar') && r.ok) {
            const clone = r.clone();
            const meta = await clone.json().catch(() => null);
            if (meta?.id) window.__qaAdjuntosMeta[meta.id] = meta;
          }
          return r;
        };
      });

      const tomar = async (nombre) => {
        await page.waitForFunction(({ tema, modo }) =>
          document.documentElement.dataset.rcTema === tema &&
          document.documentElement.dataset.rcModo === modo &&
          (tema !== 'glass' || Boolean(document.documentElement.style.getPropertyValue('--rc-personal-imagen'))),
        cfg);
        const m = await page.evaluate(() => {
          const html = document.documentElement;
          const form = document.querySelector('[data-rc-compositor]');
          const botones = [...document.querySelectorAll('[data-rc-compositor] [data-rc-compositor-boton]')].map(b => {
            const r = b.getBoundingClientRect();
            return { label: b.getAttribute('aria-label'), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
          });
          const ta = document.querySelector('[data-rc-compositor] textarea')?.getBoundingClientRect();
          const fRect = form?.getBoundingClientRect();
          return {
            scrollWidth: html.scrollWidth,
            innerWidth: window.innerWidth,
            formTop: fRect ? Math.round(fRect.top) : 0,
            taRect: ta ? { left: Math.round(ta.left), top: Math.round(ta.top), bottom: Math.round(ta.bottom), height: Math.round(ta.height) } : null,
            botones,
          };
        });
        assert.equal(m.scrollWidth, cfg.width, `Desborde horizontal en ${cfg.slug}-${nombre}: ${m.scrollWidth} > ${cfg.width}`);
        for (const b of m.botones) {
          assert.equal(b.height, 44, `Botón ${b.label} mide ${b.height} en ${cfg.slug}`);
          assert.ok(Math.abs(b.bottom - m.taRect.bottom) <= 1, `Desalineación vertical de ${b.label} en ${cfg.slug}`);
        }
        await page.screenshot({ path: join(out, `${cfg.slug}-${nombre}.png`), animations: 'disabled' });
        mediciones.push({ caso: cfg.slug, nombre, ...m });
      };

      await page.goto(`${base}/ria`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: /¿En qué te ayudo/ }).waitFor();

      // 1. Abrir menú adjuntar (+)
      const btnAdj = page.getByRole('button', { name: 'Adjuntar' });
      await btnAdj.click();
      await page.getByRole('menu', { name: 'Adjuntar a RIA' }).waitFor();
      await tomar('01-menu-adjuntar');
      await page.keyboard.press('Escape');

      // 2. Probar error humano al soltar un archivo no permitido (.zip) y cerrarlo
      await page.locator('section[aria-label="RIA"]').evaluate(el => {
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array([80, 75, 3, 4])], 'comprimido.zip', { type: 'application/zip' }));
        el.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
        el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      });
      await page.getByRole('alert').filter({ hasText: 'no está permitido en RIA' }).waitFor();
      await page.getByRole('button', { name: 'Cerrar aviso' }).click();

      // 3. Subir imagen + PDF para ver chips de vista previa (miniatura + ficha)
      const inputImgs = page.locator('input[type="file"][accept*="image/jpeg"]');
      await inputImgs.setInputFiles({ name: 'referencia.png', mimeType: 'image/png', buffer: pngBytes });
      const inputDocs = page.locator('input[type="file"][accept*=".pdf"]');
      await inputDocs.setInputFiles({ name: 'brief-cliente.pdf', mimeType: 'application/pdf', buffer: pdfBytes });
      await page.getByText('referencia.png').waitFor();
      await page.getByText('brief-cliente.pdf').waitFor();
      await esperar(150);
      await tomar('02-chips-previa');

      // Probar quitar el PDF y luego enviar SOLO la imagen (sin texto).
      await page.getByRole('button', { name: 'Quitar brief-cliente.pdf' }).click();
      assert.equal(await page.getByText('brief-cliente.pdf').count(), 0);
      await page.getByRole('button', { name: 'Enviar a RIA' }).click();
      await page.getByText('Veo un cuadro PNG azul con franja clara.').waitFor();

      // Abrir zoom de imagen en la burbuja y cerrar con Escape.
      await page.getByRole('button', { name: 'Abrir referencia.png en grande' }).click();
      await page.getByRole('dialog', { name: 'referencia.png' }).waitFor();
      await tomar('03-zoom-imagen');
      await page.keyboard.press('Escape');

      // 4. Pegar imagen con Ctrl+V sintético y adjuntar PDF + texto + crear tarea
      await page.getByRole('textbox', { name: 'Mensaje para RIA' }).evaluate((el, bytes) => {
        const dt = new DataTransfer();
        const f = new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' });
        dt.items.add(f);
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, [...pngBytes]);
      await page.getByText('imagen-pegada-1.png').waitFor();
      await inputDocs.setInputFiles({ name: 'brief-cliente.pdf', mimeType: 'application/pdf', buffer: pdfBytes });
      await page.getByText('brief-cliente.pdf').waitFor();
      await page.getByRole('textbox', { name: 'Mensaje para RIA' }).fill('Crea una tarea con esta imagen de referencia y este PDF');
      await page.getByRole('button', { name: 'Enviar a RIA' }).click();
      await page.getByRole('region', { name: 'Confirma el cambio' }).waitFor();
      await page.getByRole('button', { name: 'Confirmar' }).click();
      await page.getByRole('region', { name: 'Acción completada' }).waitFor();

      // 4. Recargar y comprobar que todas las burbujas con adjuntos siguen visibles
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Abrir referencia.png en grande' }).waitFor();
      await page.getByText('brief-cliente.pdf').waitFor();
      await tomar('04-historial-recargado');

      assert.deepEqual(errores, []);
      console.log(`${cfg.slug}: 4 capturas OK, 0 desborde, 0 errores`);
    } finally {
      await ctx.close();
    }
  }

  writeFileSync(join(out, 'mediciones.json'), JSON.stringify(mediciones, null, 2));
  writeFileSync(join(out, 'INDICE.md'), [
    '# Capturas QA · Adjuntos en RIA',
    '',
    ...mediciones.map(m => `- \`${m.caso}-${m.nombre}.png\`: viewport=${m.innerWidth}, scrollWidth=${m.scrollWidth}, botones=${m.botones.map(b => `${b.label}(${b.height}px)`).join(', ')}`),
  ].join('\n'));
} finally {
  try { await browser?.close(); } finally {
    if (server.exitCode === null) server.kill();
    await salida;
    rmSync(stage, { recursive: true, force: true });
    console.log(`QA Next PID ${server.pid} cerrado; puerto ${puerto} liberado.`);
  }
}
