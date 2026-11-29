import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as esperar } from 'node:timers/promises';

const rol = { id: 1, clave: 'editor', nombre: 'Editor', color: '#2F7FE0', orden: 1, activo: true };
const admin = { id: 'adm-qa', nombre: 'Marta Admin QA', correo: 'admin@example.test', estado: 'aprobado', es_admin: true, roles: [rol] };
const editor = { id: 'ed-qa', nombre: 'Lina Editora QA', correo: 'editor@example.test', estado: 'aprobado', es_admin: false, roles: [rol], foto_path: '/api/qa/avatar-persona.svg' };
const personaSinFoto = { ...editor, id: 'ed-qa-2', nombre: 'Óscar Pérez', foto_path: undefined };
const cliente = { id: 11, nombre: 'Luz de Río QA', activo: true, foto_url: `/api/clientes/11/foto/${'a'.repeat(32)}.png` };
const clienteSinFoto = { id: 12, nombre: 'Cielo Norte QA', activo: true };
const specs = { permite_guion: false, requiere_guion: false, requiere_entrega_drive: false, permite_enlaces_publicacion: true, requiere_hora_limite: true, hora_limite_defecto: '18:00', adjuntos_maximos: 10, modo_entrega: 'enlace' };
const tipo = { id: 7, clave: 'subir_video', nombre: 'Subir video', rol_id: rol.id, precio: 60000, unidad: 'trabajo', activo: true, orden: 1, especificaciones: specs };
const otroTipo = { ...tipo, id: 8, clave: 'edicion_reel', nombre: 'Edición de reel', especificaciones: { ...specs, permite_guion: true, modo_entrega: 'drive' } };
const fecha = '2026-12-07';
const publicacion = 'https://www.youtube.com/watch?v=ejemploQA11';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXY0AAAAASUVORK5CYII=', 'base64');
const svg = (color, texto) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="9" fill="${color}"/><text x="24" y="32" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#fff">${texto}</text></svg>`;
const fondo = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#354c63"/><circle cx="870" cy="180" r="140" fill="#adc1ca"/><path d="M0 800V600l320-280 310 240 310-260 340 220v280Z" fill="#526b7d"/></svg>';
const tareaBase = { id: 81, cliente, cliente_id: cliente.id, asignado: editor, asignado_a: editor.id, creado_por: admin.id, creador: admin, titulo: 'Subir reel de Luz de Río QA', descripcion: 'Publicar video aprobado a formato vertical.', creada_en: '2026-11-20T16:00:00Z', estado: 'pendiente', fecha_limite: fecha, hora_limite: '18:00', tipo, tipo_id: tipo.id, drive_referencias: [], historial: [], precio_congelado: tipo.precio };
const archivadosIniciales = [
  { ...tareaBase, id: 51, titulo: 'Campaña archivada QA', archivado_en: '2026-11-26T16:00:00Z' },
  { ...tareaBase, id: 52, titulo: 'Corrección archivada QA', archivado_en: '2026-11-27T17:00:00Z' },
  { ...tareaBase, id: 53, titulo: 'Recuperar portada QA', cliente: clienteSinFoto, cliente_id: clienteSinFoto.id, archivado_en: '2026-11-28T17:00:00Z' },
];

function gate() { let abrir; const espera = new Promise(r => { abrir = r; }); return { abrir, espera }; }

export async function fixturesQA(ctx, base, cfg) {
  let tipos = [tipo, otroTipo], archivados = [...archivadosIniciales], perfil = admin, carga;
  const tareas = new Map([[81, tareaBase], [82, { ...tareaBase, id: 82, titulo: 'Video anterior aprobado QA', estado: 'aceptada' }]]);
  const bot = { altas: [], borrados: [], recuperados: [], entrega: [], cambiosTipo: [], cambiosTarea: [], pedidos: [], noSimuladas: [], redExternaBloqueada: [], subidas: [] };
  await ctx.addCookies([{ name: 'rc_access_token', value: 'solo-qa-no-valido', url: base }]);
  await ctx.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, metodo = req.method();
    const json = (dato, status = 200) => route.fulfill({ json: dato, status });
    const resError = (mensaje, status = 503) => json({ error: { codigo: 'qa_simulado', mensaje } }, status);
    if (url.origin !== base) { bot.redExternaBloqueada.push(`${metodo} ${url.origin}`); return route.abort(); }
    if (p === '/qa/archivo.png') return route.fulfill({ body: png, contentType: 'image/png' });
    if (!p.startsWith('/api/')) return route.continue();
    if (p === '/api/yo') return json(perfil);
    if (p === '/api/yo/celular') return json({ celular: '+573005550100' });
    if (p === '/api/yo/apariencia') return json({ modo: cfg.modo, tema: cfg.tema, movimiento: 'reducido', oscurecido: 20, ...(cfg.tema === 'glass' ? { imagen: `${'f'.repeat(32)}.png` } : {}) });
    if (p.startsWith('/api/yo/apariencia/fondo/')) return route.fulfill({ body: fondo, contentType: 'image/svg+xml' });
    if (p === '/api/qa/avatar-persona.svg') return route.fulfill({ body: svg('#375d87', 'L'), contentType: 'image/svg+xml' });
    if (/^\/api\/clientes\/11\/foto\//.test(p)) return route.fulfill({ body: svg('#416a62', 'R'), contentType: 'image/svg+xml' });
    if (p === '/api/equipo/resumen') return json({ nombre: 'Equipo QA', descripcion: 'Fixture sin datos reales', enlaces: [], actividad: {} });
    if (p === '/api/notificaciones') return json({ notificaciones: [], no_leidas: 0 });
    if (p === '/api/notificaciones/preferencias') return json({ tipos_silenciados: [], silenciar_chat: false, silencio_desde: '', silencio_hasta: '' });
    if (p === '/api/push/clave') return json({ configurado: false, clave: '' });
    if (p === '/api/admin/miembros') return json([admin, editor, personaSinFoto]);
    if (p === '/api/admin/roles') return json([rol]);
    if (p === '/api/admin/trabajos') return json(tipos);
    if (p === `/api/admin/trabajos/${tipo.id}` && metodo === 'PATCH') {
      const body = req.postDataJSON(); bot.cambiosTipo.push(body); tipos = tipos.map(t => t.id === tipo.id ? { ...t, ...body } : t); return json(tipos[0]);
    }
    if (p === '/api/admin/clientes') return json([cliente, clienteSinFoto]);
    if (['/api/admin/piezas', '/api/admin/facturas', '/api/admin/cortes', '/api/ria', '/api/chat'].includes(p)) return json([]);
    if (p === '/api/admin/drive') return json({ conectado: false, configurado: false });
    if (p === '/api/admin/asignaciones/recientes') return json({ asignaciones: [], nuevas: 0 });
    if (p === '/api/admin/tareas' && metodo === 'GET') return json({ tareas: url.searchParams.get('archivadas') ? archivados : [...tareas.values()], por_revisar: 0 });
    if (p === '/api/admin/tareas' && metodo === 'POST') {
      const body = req.postDataJSON(), id = 90 + bot.altas.length;
      bot.altas.push(body);
      const creada = { ...tareaBase, ...body, id, tipo: tipos.find(x => x.id === body.tipo_id), cliente: body.cliente_id === cliente.id ? cliente : undefined };
      tareas.set(id, creada); if (carga) carga.tarea = id;
      return json(creada, 201);
    }
    if (p === '/api/admin/tareas/archivadas/borrar' && metodo === 'POST') {
      const body = req.postDataJSON(); bot.borrados.push(body);
      if (body.confirmacion !== 'ELIMINAR' && body.confirmacion !== String(body.ids.length)) return resError('Confirmación inválida', 400);
      archivados = archivados.filter(t => !body.ids.includes(t.id)); return json({ eliminados: body.ids.length, storage_pendiente: false });
    }
    const arch = p.match(/^\/api\/tareas\/(\d+)\/archivo$/);
    if (arch && metodo === 'PATCH') { const body = req.postDataJSON(); bot.recuperados.push({ id: +arch[1], ...body }); archivados = archivados.filter(t => t.id !== +arch[1]); return json({ archivado: false }); }
    const tarea = p.match(/^\/api\/(admin\/)?tareas\/(\d+)(?:\/(detalle|hecha|whatsapp|pedir-de-nuevo|adjuntos|publicaciones|entregas))?$/);
    if (tarea) {
      const id = +tarea[2], accion = tarea[3], t = tareas.get(id);
      if (accion === 'adjuntos' && metodo === 'GET') return json(carga?.tarea === id ? [...carga.guardados.values()] : []);
      if (accion === 'adjuntos' && metodo === 'POST' && carga?.tarea === id) {
        const body = req.postDataJSON(); carga.registros.push(body); carga.metadatos.set(body.id, body);
        carga.vuelo.add(body.id); carga.maxVuelo = Math.max(carga.maxVuelo, carga.vuelo.size);
        return json({ id: body.id, parte_bytes: 2 * 1024 * 1024, listo: carga.partes.get(body.id)?.bytes === body.tamano });
      }
      if (accion === 'whatsapp') return json({ disponible: false, url: '' });
      if (accion === 'publicaciones' || accion === 'entregas') return json([]);
      if (accion === 'hecha' && metodo === 'POST') {
        const body = req.postDataJSON(); bot.entrega.push(body);
        const hecha = { ...t, estado: 'hecha', publicaciones: body.publicaciones.map(url => ({ url, red: 'youtube' })) };
        tareas.set(id, hecha); return json(hecha);
      }
      if (accion === 'pedir-de-nuevo' && metodo === 'POST') {
        const body = req.postDataJSON(); bot.pedidos.push(body); const pedida = { ...t, ...body, estado: 'pendiente' }; tareas.set(id, pedida); return json(pedida);
      }
      if (metodo === 'PATCH') { const body = req.postDataJSON(); bot.cambiosTarea.push(body); const mod = { ...t, ...body }; tareas.set(id, mod); return json(mod); }
      if (t) return json(t);
      return resError('No existe fixture de trabajo', 404);
    }
    const a = p.match(/^\/api\/(?:admin\/)?tareas\/(\d+)\/adjuntos\/([\w-]+)\/(partes\/\d+|finalizar|firma)$/);
    if (a && carga?.tarea === +a[1]) {
      const c = carga, id = a[2], accion = a[3], meta = c.metadatos.get(id);
      if (accion === 'firma') return json({ url: `${base}/qa/archivo.png`, expira_en: 300 });
      if (accion.startsWith('partes/')) {
        const n = +accion.split('/')[1], bytes = req.postDataBuffer()?.length ?? 0;
        let partes = c.partes.get(id);
        if (!partes) { partes = { indices: new Map(), bytes: 0 }; c.partes.set(id, partes); }
        if (meta.nombre.startsWith('Memoria') && n === 1) await Promise.race([c.progreso.espera, esperar(9000)]);
        partes.indices.set(n, bytes); partes.bytes = [...partes.indices.values()].reduce((x, y) => x + y, 0);
        c.maxParte = Math.max(c.maxParte, bytes);
        return json({ recibido: true });
      }
      // Se corta una sola finalización. Las demás no esperan el reintento.
      if (meta.nombre === 'Foto cálida.png' && !c.idFallido) {
        await esperar(180); c.idFallido = id; c.vuelo.delete(id); return resError('Fallo temporal de QA: prueba reintentar.');
      }
      c.vuelo.delete(id);
      if (c.partes.get(id)?.bytes !== meta.tamano) return resError('El mock detectó pérdida de bytes.', 422);
      const adjunto = { ...meta, mime: { imagen: 'image/png', archivo: 'application/pdf', audio: 'audio/wav', video: 'video/mp4' }[meta.tipo], estado_resumen: 'sin_resumen' };
      c.guardados.set(id, adjunto); return json(adjunto);
    }
    if (p === '/api/tareas') return json([...tareas.values()].filter(t => t.id === 81));
    if (p === '/api/asignaciones' || p === '/api/admin/asignaciones') return json({ asignaciones: [] });
    bot.noSimuladas.push(`${metodo} ${p}`);
    return resError(`Ruta sin fixture: ${p}`, 404);
  });
  return {
    bot, admin: v => { perfil = v ? admin : editor; },
    empezarCarga(nombre) { carga = { nombre, registros: [], metadatos: new Map(), partes: new Map(), guardados: new Map(), maxVuelo: 0, maxParte: 0, vuelo: new Set(), progreso: gate() }; return carga; },
    cerrarCarga() {
      if (!carga) return;
      carga.progreso.abrir();
      const { nombre, registros, guardados, maxVuelo, maxParte, partes } = carga;
      bot.subidas.push({ nombre, registrados: registros.map(f => ({ id: f.id, nombre: f.nombre, tamano: f.tamano, tipo: f.tipo })), guardados: [...guardados.values()].map(f => f.nombre), maxVuelo, maxParte, partes: [...partes.values()].map(p => p.indices.size) });
      carga = undefined;
    },
    reporte: () => bot,
  };
}

function wavFixture() {
  const hz = 8000, bytes = 1600;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + bytes, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(hz, 24); buf.writeUInt32LE(hz * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(bytes, 40);
  return buf;
}

function pdfFixture(peso) {
  const z = Buffer.alloc(peso, 32);
  z.write('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n');
  z.write('\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', peso - 35);
  return z;
}

let archivos;
function lote(n) {
  if (!archivos) {
    const video = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x426078:s=48x48:d=0.25', '-c:v', 'libx264', '-threads', '1', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'], { windowsHide: true });
    const f = (name, mimeType, buffer) => ({ name, mimeType, buffer });
    archivos = [f('Foto cálida.png', 'image/png', png), f('Memoria última edición.pdf', 'application/pdf', pdfFixture(20 * 1024 * 1024 - 101)), f('Toma número 3.mp4', 'video/mp4', video), f('Voz útil.wav', 'audio/wav', wavFixture()), f('Foto cálida.png', 'image/png', png), f('Pauta canción.pdf', 'application/pdf', pdfFixture(768)), f('Toma final.mp4', 'video/mp4', video), f('Voz de apoyo.wav', 'audio/wav', wavFixture()), f('Foto adicional.png', 'image/png', png), f('Guía final.pdf', 'application/pdf', pdfFixture(1024))];
  }
  return archivos.slice(0, n);
}

const boton = (obj, name) => obj.getByRole('button', { name, exact: typeof name === 'string' });
const combo = (obj, name) => obj.getByRole('combobox', { name, exact: true });
const opcion = (page, selector, name) => page.getByRole('listbox', { name: selector, exact: true }).getByRole('option', { name, exact: true });
const elegir = async (page, selector, name, contenedor = page) => { await combo(contenedor, selector).click(); await opcion(page, selector, name).click(); };
const presente = el => el.waitFor({ state: 'visible' });
const ausente = el => el.waitFor({ state: 'hidden' });
const dial = (page, name) => page.getByRole('dialog', { name, exact: true });
const relojNombre = 'Hora límite (Bogotá)';

export async function flujosQA({ page, cfg, base, datos, capturar, correr }) {
  const ir = path => page.goto(base + path, { waitUntil: 'domcontentloaded' });
  async function asignarBase(seleccionarCliente = false) {
    await ir('/trabajos/nuevo?desde=asignaciones');
    if (seleccionarCliente) await elegir(page, 'Cliente', cliente.nombre);
    await elegir(page, 'Persona', editor.nombre);
    await elegir(page, 'Tipo de trabajo', tipo.nombre);
  }
  const rellenar = texto => page.getByRole('region', { name: 'Datos de asignación' }).getByRole('textbox', { name: 'Especificaciones' }).fill(texto);

  await correr('01-reloj-asignar', async () => {
    await asignarBase();
    const abrir = boton(page, /^Hora límite \(Bogotá\)/);
    assert.match(await abrir.textContent(), /6:00 p\. m\./);
    const d = dial(page, relojNombre), hora = d.getByRole('slider', { name: 'Horas del reloj' }), min = d.getByRole('slider', { name: 'Minutos del reloj' });
    await abrir.click(); await capturar('01-reloj-horas', d);
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Horas del reloj');
    await hora.press('ArrowRight'); assert.equal(await hora.getAttribute('aria-valuenow'), '7');
    await hora.press('Enter'); await presente(min);
    await min.press('Shift+ArrowRight'); assert.equal(await min.getAttribute('aria-valuenow'), '5');
    await page.keyboard.press('Escape'); await ausente(d); assert.match(await abrir.textContent(), /6:00 p\. m\./);
    await abrir.click();
    const b = await hora.boundingBox(); assert.ok(b);
    const mx = b.x + b.width / 2, my = b.y + b.height / 2, r = b.width * .38;
    if (cfg.width === 375) await page.touchscreen.tap(mx + r, my); else await page.mouse.click(mx + r, my);
    await presente(min); assert.equal(await boton(d, 'Elegir horas: 3').count(), 1);
    const xy = minuto => [mx + Math.sin(minuto * Math.PI / 30) * r, my - Math.cos(minuto * Math.PI / 30) * r];
    if (cfg.width === 375) await page.touchscreen.tap(...xy(20)); else await page.mouse.click(...xy(20));
    assert.equal(await min.getAttribute('aria-valuenow'), '20');
    const [x0, y0] = xy(20), [x1, y1] = xy(23);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up();
    assert.equal(await min.getAttribute('aria-valuenow'), '23');
    await boton(d, 'a. m.').click(); await capturar('02-reloj-minutos', d);
    await boton(d, 'Aceptar').click(); await ausente(d); assert.match(await abrir.textContent(), /3:23 a\. m\./);
    await abrir.click(); await boton(d, 'Escribir hora a mano').click();
    const manual = d.getByLabel('Hora manual'); await manual.fill('21:37');
    await boton(d, 'Aceptar').click(); assert.match(await abrir.textContent(), /9:37 p\. m\./);
  });

  await correr('02-archivados', async () => {
    await ir('/configuracion');
    const panel = page.getByRole('region', { name: 'Archivados' });
    const eliminar = boton(panel, 'Eliminar definitivamente');
    const busca = panel.getByRole('searchbox', { name: 'Buscar trabajos' });
    await presente(panel.getByRole('link', { name: archivadosIniciales[0].titulo, exact: true }));
    await busca.fill('campana'); await presente(panel.getByRole('link', { name: archivadosIniciales[0].titulo, exact: true })); await ausente(panel.getByRole('link', { name: archivadosIniciales[1].titulo, exact: true }));
    await busca.fill(''); await elegir(page, 'Cliente', clienteSinFoto.nombre, panel); await ausente(panel.getByRole('link', { name: archivadosIniciales[0].titulo, exact: true }));
    await elegir(page, 'Cliente', 'Todos', panel);
    const desde = panel.getByLabel('Archivado desde'); await desde.fill('2026-11-27');
    await ausente(panel.getByRole('link', { name: archivadosIniciales[0].titulo, exact: true })); await presente(panel.getByRole('link', { name: archivadosIniciales[1].titulo, exact: true })); await desde.fill('');
    for (const item of archivadosIniciales.slice(0, 2)) await panel.getByRole('checkbox', { name: `Seleccionar ${item.titulo}` }).check();
    await presente(panel.getByText('2 seleccionados')); await capturar('03-archivados-lista', eliminar);
    await eliminar.click(); const d = dial(page, 'Eliminar definitivamente'); const ok = boton(d, 'Eliminar definitivamente');
    await presente(d.getByText(/No se puede deshacer.*Drive no se tocarán/));
    assert.ok(await ok.isDisabled()); assert.equal(datos.bot.borrados.length, 0);
    await d.getByLabel('Escribe ELIMINAR o 2').fill('1'); assert.ok(await ok.isDisabled());
    await capturar('04-archivados-confirmacion', d);
    await page.keyboard.press('Escape'); await ausente(d); assert.equal(datos.bot.borrados.length, 0);
    await eliminar.click(); await d.getByLabel('Escribe ELIMINAR o 2').fill(cfg.width === 375 ? 'ELIMINAR' : '2'); await ok.click();
    await presente(panel.getByRole('status').filter({ hasText: 'Trabajos eliminados: 2' }));
    assert.deepEqual([...datos.bot.borrados.at(-1).ids].sort(), [51, 52]);
    await panel.getByRole('checkbox', { name: `Seleccionar ${archivadosIniciales[2].titulo}` }).check(); await boton(panel, 'Desarchivar').click();
    await presente(panel.getByText('Aún no hay trabajos archivados.')); assert.deepEqual(datos.bot.recuperados.at(-1), { id: 53, archivar: false });
  });

  await correr('03-especificaciones', async () => {
    await ir('/admin'); await page.getByRole('tab', { name: 'Trabajos', exact: true }).click();
    const tarjeta = cfg.width === 375 ? page.getByRole('article').filter({ hasText: 'Subir video' }) : page.getByRole('row').filter({ hasText: 'Subir video' });
    await boton(tarjeta, 'Especificaciones').click();
    const d = dial(page, 'Especificaciones · Subir video');
    const permite = d.getByRole('switch', { name: /^Permite guion/ });
    const requiere = d.getByRole('switch', { name: /^Requiere guion/ });
    assert.equal(await permite.isChecked(), false); assert.ok(await requiere.isDisabled());
    assert.match(await combo(d, 'Modo de entrega').textContent(), /Enlace de publicación/);
    await capturar('05-especificaciones-sin-guion', d);
    await permite.check(); await requiere.check(); await permite.uncheck();
    assert.equal(await requiere.isChecked(), false); assert.ok(await requiere.isDisabled());
    await d.getByRole('spinbutton', { name: 'Máximo de adjuntos' }).fill('9'); await boton(d, 'Guardar').click(); await ausente(d);
    assert.deepEqual(datos.bot.cambiosTipo.at(-1)?.especificaciones, { ...specs, adjuntos_maximos: 9 });
    await boton(tarjeta, 'Especificaciones').click();
    assert.equal(await d.getByRole('spinbutton', { name: 'Máximo de adjuntos' }).inputValue(), '9');
    await d.getByRole('spinbutton', { name: 'Máximo de adjuntos' }).fill('10'); await boton(d, 'Guardar').click(); await ausente(d);
  });

  await correr('04-selectores-y-asignacion-sin-guion', async () => {
    await ir('/trabajos/nuevo?desde=asignaciones');
    const panel = page.getByRole('region', { name: 'Datos de asignación' });
    for (const [campo, conFoto, sinFoto, iniciales, prefijo] of [['Cliente', cliente.nombre, clienteSinFoto.nombre, 'CN', '06-selector-cliente'], ['Persona', editor.nombre, personaSinFoto.nombre, 'ÓP', '07-selector-persona']]) {
      const c = combo(panel, campo);
      await c.press('Enter'); const lista = page.getByRole('listbox', { name: campo });
      const foto = opcion(page, campo, conFoto).locator('img'); await presente(foto);
      await page.waitForFunction(name => [...document.querySelectorAll('[role=listbox] [role=option]')].find(e => e.textContent?.includes(name))?.querySelector('img')?.naturalWidth > 0, conFoto);
      const fallback = opcion(page, campo, sinFoto).locator('.rc-avatar__interior'); assert.equal((await fallback.textContent()).trim(), iniciales);
      const colorBase = await fallback.evaluate(e => getComputedStyle(e).backgroundColor);
      await capturar(prefijo, lista); await page.keyboard.press('Escape'); await ausente(lista);
      await c.press('Enter'); assert.equal(await fallback.evaluate(e => getComputedStyle(e).backgroundColor), colorBase);
      if (campo === 'Persona') assert.equal(await lista.getByRole('option', { name: admin.nombre }).count(), 0);
      await c.press('ArrowDown'); await c.press('Enter'); assert.match(await c.textContent(), new RegExp(conFoto));
      await presente(c.locator('img'));
    }
    await elegir(page, 'Tipo de trabajo', otroTipo.nombre, panel); await presente(boton(panel, /Agregar guion/));
    await elegir(page, 'Tipo de trabajo', tipo.nombre, panel); await ausente(boton(panel, /guion/i));
    await page.getByLabel('Fecha de entrega').fill(fecha); await rellenar('Publicar pieza audiovisual QA sin guion');
    await capturar('08-asignacion-sin-guion', boton(panel, /^Hora límite/));
    await boton(panel, 'Asignar trabajo').click(); await page.waitForURL(/\/trabajos\/\d+\?/);
    assert.equal(datos.bot.altas.at(-1).guion, undefined); assert.equal(datos.bot.altas.at(-1).hora_limite, '18:00');
    assert.equal(datos.bot.altas.at(-1).tipo_id, tipo.id); assert.equal(datos.bot.altas.at(-1).cliente_id, cliente.id);
  });

  await correr('05-reloj-editar-y-pedir-de-nuevo', async () => {
    await ir('/trabajos/81');
    const abrir = boton(page, /^Hora límite \(Bogotá\)/), d = dial(page, relojNombre);
    await abrir.click(); await boton(d, 'Escribir hora a mano').click(); await d.getByLabel('Hora manual').fill('20:41'); await boton(d, 'Aceptar').click();
    await boton(page.getByRole('region', { name: 'Editar trabajo' }), 'Guardar cambios').click();
    await presente(page.getByText('Cambios guardados.')); assert.equal(datos.bot.cambiosTarea.at(-1)?.hora_limite, '20:41');
    await ir('/trabajos/82'); await boton(page, 'Pedir de nuevo').click();
    const modal = page.getByRole('dialog', { name: /Pedir de nuevo este trabajo/ });
    await boton(modal, /^Hora límite/).click(); await presente(d.getByRole('slider', { name: 'Horas del reloj' }));
    await boton(d, 'Escribir hora a mano').click(); await d.getByLabel('Hora manual').fill('08:15'); await boton(d, 'Aceptar').click();
    assert.match(await boton(modal, /^Hora límite/).textContent(), /8:15 a\. m\./);
    await capturar('09-pedir-de-nuevo', modal);
    await boton(modal, 'Confirmar pedido').click();
    await presente(page.getByText('El trabajo volvió a pendiente.'));
    assert.equal(datos.bot.pedidos.at(-1)?.hora_limite, '08:15');
  });

  await correr('06-entrega-solo-enlace-no-admin', async () => {
    datos.admin(false);
    try {
      await ir('/configuracion'); await presente(page.getByText('Tipos de aviso')); assert.equal(await page.getByRole('region', { name: 'Archivados' }).count(), 0);
      await ir('/tareas'); await boton(page, 'Entregar').first().click();
      const d = dial(page, 'Marcar tarea como hecha');
      await presente(d.getByLabel('Enlace del video publicado'));
      assert.equal(await d.getByText(/Drive|WhatsApp|Guion|Notas?/i).count(), 0);
      await boton(d, 'Enviar a revisión').click(); await presente(d.getByRole('alert').filter({ hasText: 'Pega el enlace del video publicado' }));
      assert.equal(datos.bot.entrega.length, 0);
      await d.getByLabel('Enlace del video publicado').fill(publicacion);
      await capturar('10-entrega-solo-enlace', d); await boton(d, 'Enviar a revisión').click(); await ausente(d);
      assert.deepEqual(datos.bot.entrega.at(-1), { publicaciones: [publicacion] });
    } finally { datos.admin(true); }
  });

  // Matriz 2/5/10 × selección conjunta/individual: tres tamaños en los dos anchos,
  // distribuidos entre los tres temas. Cada lote prueba transporte concurrente o
  // serialización según el máximo en vuelo medido, no por el modo de selección.
  const n = { claro: 2, oscuro: 5, glass: 10 }[cfg.slug.split('-')[1]];
  const conjunta = cfg.width === 375;
  await correr(`07-subida-${n}-${conjunta ? 'conjunta' : 'individual'}`, async () => {
    const escenario = datos.empezarCarga(cfg.slug), altasAntes = datos.bot.altas.length;
    try {
      await asignarBase(true);
      const panel = page.getByRole('region', { name: 'Datos de asignación' });
      await page.getByLabel('Fecha de entrega').fill(fecha); await rellenar(`Subida QA de ${n} archivos`);
      const region = page.getByRole('region', { name: 'Adjuntos', exact: true });
      const input = region.locator('input[type=file]'); assert.notEqual(await input.getAttribute('multiple'), null);
      const files = lote(n);
      if (conjunta) await input.setInputFiles(files); else for (const [i, f] of files.entries()) {
        await input.setInputFiles(f); await presente(region.getByText(new RegExp(`^${i + 1}/10`)));
      }
      await presente(region.getByText(new RegExp(`^${n}/10`)));
      assert.equal(await region.getByRole('listitem').count(), n);
      await boton(panel, 'Asignar trabajo').click();
      const barra = region.getByRole('progressbar', { name: 'Subida de Memoria última edición.pdf' });
      await presente(barra);
      await page.waitForFunction(() => [...document.querySelectorAll('progress')].some(e => e.getAttribute('aria-label')?.includes('Memoria') && e.value > 0 && e.value < 95));
      const valor = Number(await barra.getAttribute('value')); assert.ok(valor > 0 && valor < 95);
      await capturar(`11-subida-${n}-progreso`, barra); escenario.progreso.abrir();
      const error = region.getByRole('alert').filter({ hasText: 'Fallo temporal de QA' });
      await presente(error);
      const guardados = page.getByRole('region', { name: 'Adjuntos guardados', exact: true });
      await page.getByRole('alert').filter({ hasText: 'El trabajo quedó guardado' }).waitFor({ timeout: 30_000 });
      assert.equal(escenario.guardados.size, n - 1); assert.equal(await region.getByRole('listitem').count(), 1);
      await capturar(`12-subida-${n}-fallo-parcial`, error);
      await boton(panel, 'Guardar cambios').click(); await page.waitForURL(/\/trabajos\/\d+\?/);
      assert.equal(datos.bot.altas.length, altasAntes + 1, 'Reintentar no debe recrear la tarea');
      assert.equal(escenario.guardados.size, n); assert.equal(escenario.registros.length, n + 1);
      assert.equal(escenario.registros.filter(r => r.id === escenario.idFallido).length, 2, 'Reintento idempotente con mismo ID');
      assert.equal(escenario.maxParte, 2 * 1024 * 1024); assert.ok(escenario.maxVuelo === 2, `Concurrencia de archivo esperada: 2; observada: ${escenario.maxVuelo}`);
      assert.deepEqual([...escenario.guardados.values()].map(x => x.nombre).sort(), files.map(f => f.name).sort());
      await presente(guardados.first().getByText('Memoria última edición.pdf', { exact: true }));
      await capturar(`13-subida-${n}-guardados`, guardados.first().getByText('Memoria última edición.pdf', { exact: true }));
    } finally { datos.cerrarCarga(); }
  });
}
