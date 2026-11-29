import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'capturas-recordatorios-pendientes');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const puerto = 3379;
const base = `http://127.0.0.1:${puerto}`;

const formatos = [
  { slug: '375-claro', width: 375, height: 812, modo: 'claro', tema: 'rconcept' },
  { slug: '375-oscuro', width: 375, height: 812, modo: 'oscuro', tema: 'rconcept-dark' },
  { slug: '1280-claro', width: 1280, height: 800, modo: 'claro', tema: 'rconcept' },
  { slug: '1280-oscuro', width: 1280, height: 800, modo: 'oscuro', tema: 'rconcept-dark' },
];

const admin = { id: 'adm-qa', nombre: 'Juan Admin QA', correo: 'admin@example.test', estado: 'aprobado', es_admin: true, roles: [] };
const miembro = { id: 'ed-qa', nombre: 'Lina Editora QA', correo: 'editor@example.test', estado: 'aprobado', es_admin: false, roles: [] };

function puertoOcupado() {
  return new Promise(r => {
    const s = connect({ host: '127.0.0.1', port: puerto });
    const fin = valor => { s.destroy(); r(valor); };
    s.once('connect', () => fin(true));
    s.once('error', () => fin(false));
    s.setTimeout(1000, () => fin(false));
  });
}

let pid, exitInfo, browser, server, stage;
const capturas = [];
const mediciones = [];

mkdirSync(out, { recursive: true });
try {
  assert.equal(await puertoOcupado(), false, `El puerto ${puerto} ya está en uso.`);
  stage = mkdtempSync(join(tmpdir(), 'rconcept-recordatorios-qa-'));
  for (const nombre of ['app', 'components', 'lib', 'public', 'next.config.ts', 'package.json', 'tsconfig.json', 'proxy.ts']) {
    cpSync(join(root, nombre), join(stage, nombre), { recursive: true, filter: src => !/^\.env/i.test(basename(src)) });
  }
  symlinkSync(join(root, 'node_modules'), join(stage, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const fuentesMock = join(stage, 'qa-fuentes.cjs');
  writeFileSync(fuentesMock, `module.exports = new Proxy({}, { get: () => "@font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap; src: local('Arial'); }" });\n`);
  const env = Object.fromEntries(['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'SYSTEMDRIVE', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA'].map(k => [k, process.env[k]]).filter(([, v]) => v));

  server = spawn(process.execPath, [next, 'dev', stage, '--webpack', '-p', String(puerto), '-H', '127.0.0.1'], {
    cwd: stage,
    windowsHide: true,
    stdio: 'inherit',
    env: { ...env, BACKEND_URL: 'http://127.0.0.1:1', NEXT_TELEMETRY_DISABLED: '1', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fuentesMock, NEXT_PRIVATE_WORKER: '1', RAYON_NUM_THREADS: '2' },
  });
  pid = server.pid;
  const terminado = new Promise(r => {
    server.once('exit', (code, signal) => { exitInfo = { code, signal }; r(); });
    server.once('error', e => { exitInfo = { error: e.message }; r(); });
  });
  console.log(`QA Next PID ${pid}, puerto ${puerto}, oculto`);

  try {
    for (let i = 0; ; i++) {
      if (exitInfo || i >= 160) throw new Error(`Next no arrancó: ${JSON.stringify(exitInfo)}`);
      if (await puertoOcupado()) break;
      await esperar(250);
    }

    browser = await chromium.launch({
      channel: 'msedge',
      headless: true,
      args: ['--disable-background-networking', '--disable-gpu', '--renderer-process-limit=2', '--no-first-run'],
    });

    for (const cfg of formatos) {
      let perfilActual = admin;
      let prefs = { tipos_silenciados: [], silenciar_chat: false, silencio_desde: '', silencio_hasta: '' };
      let recCfg = { activo: true, intervalo_normal_min: 60, umbral_urgente_min: 120, intervalo_urgente_min: 15, silencio_desde: '22:00', silencio_hasta: '07:00' };
      const peticiones = { prefsPut: [], recPut: [] };
      const errores = [];

      const ctx = await browser.newContext({
        viewport: { width: cfg.width, height: cfg.height },
        hasTouch: cfg.width === 375,
        colorScheme: cfg.modo === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
        timezoneId: 'America/Bogota',
        locale: 'es-CO',
        serviceWorkers: 'block',
      });
      await ctx.addCookies([{ name: 'rc_access_token', value: 'solo-qa-no-valido', url: base }]);
      await ctx.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        const p = url.pathname;
        const m = req.method();
        const json = (dato, status = 200) => route.fulfill({ json: dato, status });
        if (url.origin !== base) return route.abort();
        if (!p.startsWith('/api/')) return route.continue();
        if (p === '/api/yo') return json(perfilActual);
        if (p === '/api/yo/celular') return json({ celular: '+573005550100' });
        if (p === '/api/yo/apariencia') return json({ modo: cfg.modo, tema: cfg.tema, movimiento: 'reducido', oscurecido: 20 });
        if (p === '/api/equipo/resumen') return json({ nombre: 'Equipo QA', descripcion: 'Fixture', enlaces: [], actividad: {} });
        if (p === '/api/notificaciones') return json({ notificaciones: [], no_leidas: 0 });
        if (p === '/api/notificaciones/preferencias' && m === 'GET') return json(prefs);
        if (p === '/api/notificaciones/preferencias' && m === 'PUT') {
          prefs = req.postDataJSON();
          peticiones.prefsPut.push(prefs);
          return json(prefs);
        }
        if (p === '/api/admin/recordatorios' && m === 'GET') return json(recCfg);
        if (p === '/api/admin/recordatorios' && m === 'PUT') {
          recCfg = req.postDataJSON();
          peticiones.recPut.push(recCfg);
          return json(recCfg);
        }
        if (p === '/api/admin/tareas') return json({ tareas: [], por_revisar: 0 });
        if (p === '/api/admin/asignaciones/recientes') return json({ asignaciones: [], nuevas: 0 });
        if (p === '/api/push/clave') return json({ configurado: false, clave: '' });
        return json([]);
      });

      const page = await ctx.newPage();
      page.setDefaultTimeout(12_000);
      page.setDefaultNavigationTimeout(80_000);
      page.on('pageerror', err => errores.push(err.message));

      await page.goto(`${base}/configuracion`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Configuración', level: 1 }).waitFor();
      await page.getByRole('heading', { name: 'Recordatorios de trabajos pendientes' }).waitFor();
      await page.waitForFunction(({ tema, modo }) => {
        const html = document.documentElement;
        return html.dataset.rcTema === tema && html.dataset.rcModo === modo;
      }, cfg);

      // 1. Marcar "Silenciar recordatorios urgentes" para comprobar aviso y guardar preferencias.
      await page.locator('label', { hasText: 'Silenciar recordatorios urgentes de trabajos próximos a vencer' }).click();
      await page.getByText('No recomendamos silenciar los recordatorios urgentes').waitFor();
      await page.getByRole('button', { name: 'Guardar preferencias' }).click();
      await page.getByText('Preferencias guardadas.').waitFor();
      assert.ok(peticiones.prefsPut.at(-1)?.tipos_silenciados.includes('recordatorio-urgente'), 'No guardó recordatorio-urgente silenciado');

      const tarjetaNotif = page.locator('#preferencias-avisos fieldset').first();
      await tarjetaNotif.scrollIntoViewIfNeeded();
      const medPref = await page.evaluate(() => ({
        vw: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      }));
      assert.equal(medPref.scrollWidth, cfg.width, `Desborde horizontal en ${cfg.slug} preferencias: ${medPref.scrollWidth}`);
      const archPref = `${cfg.slug}-preferencias.png`;
      await page.screenshot({ path: join(out, archPref), animations: 'disabled' });
      capturas.push({ archivo: archPref, ...medPref });

      // 2. Sección de administración: comprobar alineación, validación local y guardado.
      const seccionRec = page.getByRole('region', { name: 'Recordatorios de trabajos pendientes' });
      await seccionRec.scrollIntoViewIfNeeded();

      const alineacion = await seccionRec.evaluate(sec => {
        const inputs = [...sec.querySelectorAll('input[type="number"]')];
        const tops = inputs.map(i => Math.round(i.getBoundingClientRect().top));
        const b = sec.getBoundingClientRect();
        return {
          tops,
          scrollWidth: document.documentElement.scrollWidth,
          vw: innerWidth,
          x: Math.round(b.left),
          right: Math.round(b.right),
        };
      });
      assert.equal(alineacion.scrollWidth, cfg.width, `Desborde horizontal en ${cfg.slug} admin: ${alineacion.scrollWidth}`);
      if (cfg.width === 1280) {
        assert.equal(new Set(alineacion.tops).size, 1, `Campos numéricos desalineados en desktop (${cfg.slug}): ${alineacion.tops}`);
      }
      const archAdmin = `${cfg.slug}-admin-recordatorios.png`;
      await page.screenshot({ path: join(out, archAdmin), animations: 'disabled' });
      capturas.push({ archivo: archAdmin, ...alineacion });

      // Validación en el cliente: intervalo urgente > umbral
      await seccionRec.getByLabel('Intervalo normal (min)').fill('45');
      await seccionRec.getByLabel('Umbral urgente (horas)').fill('0.5');
      await seccionRec.getByLabel('Intervalo urgente (min)').fill('45');
      await seccionRec.getByRole('button', { name: 'Guardar recordatorios' }).click();
      await seccionRec.getByText('El intervalo urgente no puede ser mayor que el umbral urgente.').waitFor();
      assert.equal(peticiones.recPut.length, 0, 'No debía enviar PUT con datos inválidos');

      // Guardar válido
      await seccionRec.getByLabel('Umbral urgente (horas)').fill('1.5');
      await seccionRec.getByLabel('Intervalo urgente (min)').fill('10');
      await seccionRec.getByRole('button', { name: 'Guardar recordatorios' }).click();
      await seccionRec.getByText('Ajustes de recordatorios guardados.').waitFor();
      assert.deepEqual(peticiones.recPut.at(-1), {
        activo: true,
        intervalo_normal_min: 45,
        umbral_urgente_min: 90,
        intervalo_urgente_min: 10,
        silencio_desde: '22:00',
        silencio_hasta: '07:00',
      });

      // Comprobar que un miembro no-admin NO ve la sección de admin
      if (cfg.slug === '1280-claro') {
        perfilActual = miembro;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'Configuración', level: 1 }).waitFor();
        await page.getByText('Silenciar recordatorios normales de trabajos pendientes').waitFor();
        assert.equal(await page.getByRole('region', { name: 'Recordatorios de trabajos pendientes' }).count(), 0, 'Miembro no-admin no debe ver ajustes admin de recordatorios');
      }

      assert.equal(errores.length, 0, `Errores JS en ${cfg.slug}: ${errores.join('; ')}`);
      mediciones.push({ variante: cfg.slug, pref: medPref, admin: alineacion, errores });
      console.log(`OK ${cfg.slug} (alineación inputs: ${JSON.stringify(alineacion.tops)})`);
      await ctx.close();
    }

    writeFileSync(join(out, 'mediciones.json'), JSON.stringify({ pid, puerto, capturas, mediciones }, null, 2));
    writeFileSync(
      join(out, 'INDICE.md'),
      '# Capturas QA · Recordatorios pendientes\n\n' +
        capturas.map(c => `- \`${c.archivo}\` (vw=${c.vw}, scrollWidth=${c.scrollWidth})`).join('\n') +
        '\n',
    );
  } finally {
    try { await browser?.close(); } finally {
      if (pid && !exitInfo) {
        if (process.platform === 'win32') {
          try { execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'inherit' }); }
          catch { if (!exitInfo) server.kill(); }
        } else server.kill('SIGTERM');
      }
      await Promise.race([terminado, esperar(8000, null, { ref: false })]);
      if (stage) rmSync(stage, { recursive: true, force: true });
    }
  }
  console.log(`QA completado. PID ${pid} cerrado; puerto ${puerto} ocupado=${await puertoOcupado()}`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
