import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright';
import { fixturesQA, flujosQA } from './qa-ajustes-juan-29nov-flujos.mjs';

// Adaptación de qa-ria-herramientas.mjs: staging sin archivos de entorno,
// un único servidor propio, Edge headless y todos los endpoints API simulados.
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'capturas-ajustes-juan-29nov');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const puerto = 3367;
const base = `http://127.0.0.1:${puerto}`;
const formatos = [375, 1280].flatMap(width => ['claro', 'oscuro', 'glass'].map(variante => {
  const modo = variante === 'claro' || (variante === 'glass' && width === 375) ? 'claro' : 'oscuro';
  return { slug: `${width}-${variante}`, width, height: width === 375 ? 812 : 800, modo, tema: variante === 'glass' ? 'glass' : modo === 'claro' ? 'rconcept' : 'rconcept-dark' };
}));
const filtro = process.argv[2] ? new RegExp(process.argv[2]) : /./;
const flujosFiltro = process.argv[3] ? new RegExp(process.argv[3]) : /./;
const pruebas = [];
const capturas = [];
let pid, exitInfo, browser, server, stage, fatal, interrumpido;
const flujoResultados = [];

function puertoOcupado() {
  return new Promise(r => {
    const s = connect({ host: '127.0.0.1', port: puerto });
    const fin = valor => { s.destroy(); r(valor); };
    s.once('connect', () => fin(true)); s.once('error', () => fin(false));
    s.setTimeout(1000, () => fin(false));
  });
}

function capturador(page, cfg) {
  return async (nombre, elemento, { bounds = true } = {}) => {
    await elemento.waitFor();
    await elemento.scrollIntoViewIfNeeded();
    await page.waitForFunction(({ tema, modo }) => {
      const html = document.documentElement;
      return html.dataset.rcTema === tema && html.dataset.rcModo === modo && (tema !== 'glass' || Boolean(html.style.getPropertyValue('--rc-personal-imagen')));
    }, cfg);
    const medida = await elemento.evaluate(el => {
      const b = el.getBoundingClientRect(), html = document.documentElement;
      return { vw: innerWidth, vh: innerHeight, scrollWidth: html.scrollWidth, y: b.top, bottom: b.bottom, x: b.left, right: b.right, width: b.width, height: b.height, tema: html.dataset.rcTema, modo: html.dataset.rcModo, fondoGlass: Boolean(html.style.getPropertyValue('--rc-personal-imagen')) };
    });
    const archivo = `${cfg.slug}-${nombre}.png`;
    await page.screenshot({ path: join(out, archivo), animations: 'disabled', timeout: 15_000 });
    const sinDesborde = medida.scrollWidth === cfg.width && medida.x >= -0.5 && medida.right <= cfg.width + 0.5;
    capturas.push({ archivo, ...medida, sinDesborde });
    if (bounds && !sinDesborde) flujoResultados.push({ hallazgo: `Desborde horizontal: ${archivo}`, medida });
    if (/^0[12]-reloj-/.test(nombre) && (Math.abs(medida.x - (medida.vw - medida.right)) > 3 || Math.abs(medida.y - (medida.vh - medida.bottom)) > 3)) {
      flujoResultados.push({ hallazgo: `El diálogo del reloj no está centrado: ${archivo}`, medida });
    }
  };
}

const signal = s => { interrumpido = s; };
const sigint = () => signal('SIGINT');
const sigterm = () => signal('SIGTERM');
process.once('SIGINT', sigint);
process.once('SIGTERM', sigterm);
mkdirSync(out, { recursive: true });
try {
  assert.ok(formatos.some(c => filtro.test(c.slug)), 'El filtro no seleccionó ningún formato.');
  assert.equal(await puertoOcupado(), false, `El puerto ${puerto} ya está en uso; no se tocará ese proceso.`);
  stage = mkdtempSync(join(tmpdir(), 'rconcept-ajustes-juan-29nov-'));
  // Allowlist: no tocar ni copiar .env*, base de datos, backend ni datos sensibles.
  for (const nombre of ['app', 'components', 'lib', 'public', 'next.config.ts', 'package.json', 'tsconfig.json', 'proxy.ts']) {
    cpSync(join(root, nombre), join(stage, nombre), { recursive: true, filter: src => !/^\.env/i.test(basename(src)) });
  }
  symlinkSync(join(root, 'node_modules'), join(stage, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const fuentesMock = join(stage, 'qa-fuentes.cjs');
  // Next consume este fixture desde Node/Turbopack: no consulta Google Fonts.
  writeFileSync(fuentesMock, `module.exports = new Proxy({}, { get: () => "@font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap; src: local('Arial'); }" });\n`);
  const env = Object.fromEntries(['PATH','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].map(k => [k, process.env[k]]).filter(([, v]) => v));
  server = spawn(process.execPath, [next, 'dev', stage, '--webpack', '-p', String(puerto), '-H', '127.0.0.1'], {
    cwd: stage, windowsHide: true, stdio: 'inherit',
    env: { ...env, BACKEND_URL: 'http://127.0.0.1:1', NEXT_TELEMETRY_DISABLED: '1', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fuentesMock, NEXT_PRIVATE_WORKER: '1', RAYON_NUM_THREADS: '2' },
  });
  pid = server.pid;
  const terminado = new Promise(r => {
    server.once('exit', (code, signal) => { exitInfo = { code, signal }; r(); });
    server.once('error', e => { exitInfo = { error: e.message }; r(); });
  });
  console.log(`QA Next PID ${pid}, puerto ${puerto}, oculto; staging ${stage}`);
  try {
    for (let i = 0; ; i++) {
      if (interrumpido || exitInfo || i >= 160) throw new Error(`Next no arrancó: ${JSON.stringify(exitInfo)} ${interrumpido ?? ''}`);
      if (await puertoOcupado()) break;
      await esperar(250);
    }
    browser = await chromium.launch({ channel: 'msedge', headless: true,
      args: ['--disable-background-networking', '--disable-gpu', '--renderer-process-limit=2', '--no-first-run'] });
    for (const cfg of formatos.filter(c => filtro.test(c.slug))) {
      if (interrumpido) throw new Error(`Interrumpido por ${interrumpido}`);
      console.log(`\nQA ${cfg.slug}`);
      const ctx = await browser.newContext({ viewport: { width: cfg.width, height: cfg.height }, hasTouch: cfg.width === 375,
        colorScheme: cfg.modo === 'oscuro' ? 'dark' : 'light', reducedMotion: 'reduce', timezoneId: 'America/Bogota', locale: 'es-CO', serviceWorkers: 'block' });
      const page = await ctx.newPage();
      page.setDefaultTimeout(6500);
      page.setDefaultNavigationTimeout(80_000);
      const errores = [];
      page.on('pageerror', error => errores.push(error.message));
      // Entre pruebas navegamos deliberadamente fuera de formularios con cambios sin guardar.
      page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
      const datos = await fixturesQA(ctx, base, cfg);
      const capturar = capturador(page, cfg);
      const correr = async (nombre, fn) => {
        if (!flujosFiltro.test(nombre) || interrumpido) return;
        const ini = Date.now();
        try {
          await fn();
          pruebas.push({ variante: cfg.slug, nombre, estado: 'OK', ms: Date.now() - ini });
          console.log('  OK', nombre);
        } catch (e) {
          const archivo = `${cfg.slug}-fallo-${nombre}.png`;
          const mensaje = String(e.message);
          await page.screenshot({ path: join(out, archivo), timeout: 6_000 }).catch(() => {});
          pruebas.push({ variante: cfg.slug, nombre, estado: 'FALLO', mensaje, archivo, url: page.url(), ms: Date.now() - ini });
          console.error(`  FALLO ${nombre}: ${mensaje.split('\n').slice(0, 4).join('\n')}`);
        }
      };
      try { await flujosQA({ page, ctx, cfg, base, datos, capturar, correr }); }
      finally { flujoResultados.push({ variante: cfg.slug, ...datos.reporte(), errores }); await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally {
      if (pid && !exitInfo) {
        if (process.platform === 'win32') {
          try { execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'inherit' }); }
          catch { if (!exitInfo) server.kill(); }
        } else server.kill('SIGTERM');
      }
      await Promise.race([terminado, esperar(8000, null, { ref: false })]);
      console.log(`QA Next PID ${pid}: ${await puertoOcupado() ? 'PUERTO SIGUE OCUPADO' : 'cerrado; puerto libre'}.`);
    }
  }
} catch (error) { fatal = error.stack ?? String(error); console.error(fatal); }
finally {
  process.off('SIGINT', sigint);
  process.off('SIGTERM', sigterm);
  const resumen = { fecha: new Date().toISOString(), pid, puerto, puertoLiberado: pid ? !(await puertoOcupado()) : undefined, stage, fatal, pruebas, capturas, resultados: flujoResultados };
  writeFileSync(join(out, 'resultados.json'), JSON.stringify(resumen, null, 2) + '\n');
  const e = flujoResultados.some(r => r.hallazgo || r.errores?.length || r.noSimuladas?.length);
  console.log(`QA: ${pruebas.filter(p => p.estado === 'OK').length}/${pruebas.length} correctas; ${capturas.length} capturas; ${e ? 'hay observaciones de navegador/log' : 'sin observaciones de navegador/log'}.`);
  process.exitCode = fatal || e || !pruebas.length || pruebas.some(p => p.estado === 'FALLO') || !resumen.puertoLiberado ? 1 : 0;
}
