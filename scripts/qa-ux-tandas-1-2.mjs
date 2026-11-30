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
const out = resolve(root, 'capturas-ux-tandas-1-2');
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const puerto = 3369;
const base = `http://127.0.0.1:${puerto}`;

const args = process.argv.slice(2);
const faseIdx = args.indexOf('--fase');
const fase = faseIdx >= 0 && args[faseIdx + 1] ? args[faseIdx + 1] : 'despues';
const soloInteraccion = args.includes('--solo-interaccion');

function puertoOcupado() {
  return new Promise((r) => {
    const s = connect({ host: '127.0.0.1', port: puerto });
    const fin = (v) => { s.destroy(); r(v); };
    s.once('connect', () => fin(true));
    s.once('error', () => fin(false));
    s.setTimeout(1000, () => fin(false));
  });
}

// Datos sintéticos de QA (sin secretos ni datos reales)
const roles = [
  { id: 1, clave: 'camarografo', nombre: 'Camarógrafo', color: '#2563EB', orden: 1, activo: true },
  { id: 2, clave: 'editor', nombre: 'Editor', color: '#7C3AED', orden: 2, activo: true },
  { id: 3, clave: 'subidor', nombre: 'Subidor', color: '#059669', orden: 3, activo: true },
];
const admin = { id: 'adm-1', nombre: 'Juan Admin', correo: 'admin@qa.test', estado: 'aprobado', es_admin: true, roles: [] };
const cam = { id: 'cam-1', nombre: 'Eva Cámara', correo: 'eva@qa.test', estado: 'aprobado', es_admin: false, roles: [roles[0]] };
const editor = { id: 'ed-1', nombre: 'Lina Editora', correo: 'lina@qa.test', estado: 'aprobado', es_admin: false, roles: [roles[1]] };
const pendienteUser = { id: 'pend-1', nombre: 'Nuevo Miembro', correo: 'nuevo@qa.test', estado: 'pendiente', es_admin: false, roles: [] };

const clientes = [
  {
    id: 11,
    nombre: 'Estudio Norte Arquitectura',
    activo: true,
    paquete: '12 reels/mes',
    descripcion: 'Estudio de diseño arquitectónico y remodelación.',
    notas: 'Priorizar luz natural y planos amplios.',
    redes: ['https://www.instagram.com/estudionortearquitecturacolombia_oficial_2026/reels/'],
    drive_carpeta_id: 'carp-cli-11',
    drive_url: 'https://drive.google.com/drive/folders/carp-cli-11',
    material_carpeta_id: 'carp-mat-11',
    producto_carpeta_id: 'carp-prod-11',
    drive_referencias: [
      { id: 'ref-cli-1', nombre: 'Carpeta General', url: 'https://drive.google.com/drive/folders/ref-cli-1', ruta: 'Mi unidad / Clientes / Estudio Norte' },
    ],
  },
  {
    id: 12,
    nombre: 'Café Álamo',
    activo: true,
    paquete: '8 reels/mes',
    notas: 'Tostión artesanal.',
    drive_carpeta_id: 'carp-cli-12',
    drive_url: 'https://drive.google.com/drive/folders/carp-cli-12',
  },
  {
    id: 13,
    nombre: 'Clínica Sol Inactiva',
    activo: false,
    paquete: '4 reels/mes',
    notas: 'Pausada temporalmente.',
  },
];

const tipos = [
  {
    id: 1, clave: 'grabacion_video', nombre: 'Grabación de video', rol_id: 1, rol: roles[0],
    precio: 1500, unidad: 'minuto', activo: true, orden: 1,
    especificaciones: { permite_guion: true, requiere_guion: false, requiere_entrega_drive: false, permite_enlaces_publicacion: true, requiere_hora_limite: true, hora_limite_defecto: '18:00', adjuntos_maximos: 10, modo_entrega: 'drive' },
  },
  {
    id: 2, clave: 'edicion_reel', nombre: 'Edición de reel', rol_id: 2, rol: roles[1],
    precio: 75000, unidad: 'trabajo', activo: true, orden: 2,
    especificaciones: { permite_guion: true, requiere_guion: false, requiere_entrega_drive: false, permite_enlaces_publicacion: true, requiere_hora_limite: true, hora_limite_defecto: '18:00', adjuntos_maximos: 10, modo_entrega: 'drive' },
  },
];

function horasDesdeAhora(deltaHoras) {
  return new Date(Date.now() + deltaHoras * 3600_000).toISOString();
}
function diaDesdeAhora(deltaDias) {
  const d = new Date(Date.now() + deltaDias * 86400_000);
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(d);
}

function crearTareasIniciales() {
  const urlLarga = 'https://www.instagram.com/reel/Cx99999999999999999999999999999999999999/?igsh=superlargoparametroparaforzardesborde375px';
  return [
    {
      id: 101,
      cliente_id: 11, cliente: clientes[0],
      asignado_a: cam.id, asignado: cam,
      creado_por: admin.id, creador: admin,
      tipo_id: 1, tipo: tipos[0],
      titulo: 'Grabación fachada y recorrido interior',
      descripcion: 'Grabar tomas estables con luz de mañana y entrevista breve.',
      estado: 'pendiente',
      fecha_limite: diaDesdeAhora(0),
      hora_limite: '23:55',
      entrega_limite_en: horasDesdeAhora(2.5),
      creada_en: '2026-11-25T14:00:00Z',
      drive_carpeta_id: 'carp-t-101',
      drive_carpeta_url: 'https://drive.google.com/drive/folders/carp-t-101',
      drive_referencias: [
        { id: 'ref-101', nombre: 'Referencias de planos', url: 'https://drive.google.com/drive/folders/ref-101', tipo: 'carpeta', ruta: 'Mi unidad / Clientes / Estudio Norte' },
      ],
      publicaciones: [{ url: urlLarga, red: 'Instagram' }],
      historial: [],
    },
    {
      id: 102,
      cliente_id: 12, cliente: clientes[1],
      asignado_a: cam.id, asignado: cam,
      creado_por: admin.id, creador: admin,
      tipo_id: 1, tipo: tipos[0],
      titulo: 'Grabación preparación espresso',
      descripcion: 'Tomas detalle de máquina de café y espuma.',
      estado: 'hecha',
      cantidad: 50,
      metodo_entrega: 'drive',
      nota_persona: 'Subí las 14 tomas ordenadas en bruto.',
      fecha_limite: diaDesdeAhora(1),
      hora_limite: '18:00',
      entrega_limite_en: horasDesdeAhora(20),
      creada_en: '2026-11-24T14:00:00Z',
      hecha_en: '2026-11-28T16:00:00Z',
      drive_carpeta_id: 'carp-t-102',
      drive_carpeta_url: 'https://drive.google.com/drive/folders/carp-t-102',
      entrega_drive: [
        { id: 'ent-102', nombre: 'Espresso_final.mp4', url: 'https://drive.google.com/file/d/ent-102/view', tipo: 'archivo' },
      ],
      publicaciones: [{ url: urlLarga, red: 'Instagram' }],
      historial: [],
    },
    {
      id: 103,
      cliente_id: 11, cliente: clientes[0],
      asignado_a: cam.id, asignado: cam,
      creado_por: admin.id, creador: admin,
      tipo_id: 1, tipo: tipos[0],
      titulo: 'Tomas aéreas terraza norte',
      descripcion: 'Grabar entrada y vista panorámica.',
      estado: 'rechazada',
      motivo_rechazo: 'El plano general quedó movido en los primeros 4 segundos, repetir con estabilizador.',
      fecha_limite: diaDesdeAhora(-2),
      hora_limite: '18:00',
      entrega_limite_en: horasDesdeAhora(-30),
      creada_en: '2026-11-20T14:00:00Z',
      drive_carpeta_id: 'carp-t-103',
      drive_carpeta_url: 'https://drive.google.com/drive/folders/carp-t-103',
      historial: [],
    },
    {
      id: 104,
      cliente_id: 12, cliente: clientes[1],
      asignado_a: editor.id, asignado: editor,
      creado_por: admin.id, creador: admin,
      tipo_id: 2, tipo: tipos[1],
      titulo: 'Reel lanzamiento menú invierno',
      descripcion: 'Edición ágil de 25 segundos con subtítulos limpios.',
      estado: 'hecha',
      metodo_entrega: 'whatsapp',
      nota_persona: 'Enviado por WhatsApp para revisión rápida.',
      fecha_limite: diaDesdeAhora(4),
      hora_limite: '18:00',
      entrega_limite_en: horasDesdeAhora(96),
      creada_en: '2026-11-23T14:00:00Z',
      hecha_en: '2026-11-28T18:00:00Z',
      drive_carpeta_id: 'carp-t-104',
      drive_carpeta_url: 'https://drive.google.com/drive/folders/carp-t-104',
      historial: [],
    },
    {
      id: 105,
      cliente_id: 11, cliente: clientes[0],
      asignado_a: editor.id, asignado: editor,
      creado_por: admin.id, creador: admin,
      tipo_id: 2, tipo: tipos[1],
      titulo: 'Reel historia de obra',
      descripcion: 'Versión vertical lista para publicar.',
      estado: 'aceptada',
      precio_congelado: 75000,
      fecha_limite: diaDesdeAhora(6),
      hora_limite: '18:00',
      entrega_limite_en: horasDesdeAhora(144),
      creada_en: '2026-11-18T14:00:00Z',
      resuelta_en: '2026-11-22T15:00:00Z',
      drive_carpeta_id: 'carp-t-105',
      drive_carpeta_url: 'https://drive.google.com/drive/folders/carp-t-105',
      publicaciones: [{ url: urlLarga, red: 'Instagram' }],
      historial: [],
    },
    {
      id: 106,
      cliente_id: 12, cliente: clientes[1],
      asignado_a: cam.id, asignado: cam,
      creado_por: admin.id, creador: admin,
      tipo_id: 1, tipo: tipos[0],
      titulo: 'Sesión cancelada por lluvia',
      descripcion: 'Se reprogramará en diciembre.',
      estado: 'cancelada',
      fecha_limite: diaDesdeAhora(5),
      hora_limite: '18:00',
      entrega_limite_en: horasDesdeAhora(120),
      creada_en: '2026-11-17T14:00:00Z',
      historial: [],
    },
  ];
}

const fondoSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#1e2b3c"/><circle cx="880" cy="180" r="180" fill="#5e87a8"/><path d="M0 800V560l320-260 320 220 320-240 320 210v310Z" fill="#2d435a"/></svg>';

async function montarMocks(ctx, cfg) {
  let perfil = admin;
  let tareas = crearTareasIniciales();
  let fallarEquipoRestantes = 0;
  let archivarLlamadas = [];
  let aceptarLlamadas = [];
  let hechaLlamadas = [];

  await ctx.addCookies([{ name: 'rc_access_token', value: 'qa-token-mock', url: base }]);

  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    const json = (d, s = 200) => route.fulfill({ json: d, status: s });

    if (url.origin !== base) return route.abort();
    if (!p.startsWith('/api/')) return route.continue();

    if (p === '/api/yo') return json(perfil);
    if (p === '/api/yo/celular') return json({ celular: '+573005550100' });
    if (p === '/api/yo/apariencia') {
      return json({
        modo: cfg.modo,
        tema: cfg.tema,
        movimiento: 'sistema',
        contraste: false,
        oscurecido: 20,
        ...(cfg.tema === 'glass' ? { imagen: `${'a'.repeat(32)}.png` } : {}),
      });
    }
    if (p.startsWith('/api/yo/apariencia/fondo/')) return route.fulfill({ body: fondoSvg, contentType: 'image/svg+xml' });
    if (p === '/api/equipo/resumen') {
      if (fallarEquipoRestantes > 0) {
        fallarEquipoRestantes -= 1;
        return json({ error: { codigo: 'err', mensaje: 'Error simulado' } }, 503);
      }
      return json({
        nombre: 'Rohlfing Concept',
        descripcion: 'Producción audiovisual para marcas locales.',
        enlaces: [{ id: 1, nombre: 'Drive del equipo', url: 'https://drive.google.com/drive/folders/root', orden: 1, creado_en: '2026-11-01T00:00:00Z' }],
        actividad: { mensajes: 1240, tareas: 88, miembros: 6, archivos: 312 },
      });
    }
    if (p === '/api/notificaciones') {
      return json({
        no_leidas: 2,
        notificaciones: [
          { id: 1, tipo: 'entrega-hecha', titulo: 'Eva Cámara entregó Grabación preparación espresso', cuerpo: 'Lista para revisión.', url: '/trabajos/102', leida: false, creado_en: horasDesdeAhora(-1) },
          { id: 2, tipo: 'ria-respuesta', titulo: 'RIA respondió tu consulta', cuerpo: 'Resumen del calendario de grabaciones.', url: '/ria', leida: false, creado_en: horasDesdeAhora(-2) },
          { id: 3, tipo: 'entrega-devuelta', titulo: 'Corrección pendiente en Tomas aéreas', cuerpo: 'Revisar estabilización.', url: '/trabajos/103', leida: true, creado_en: horasDesdeAhora(-6) },
        ],
      });
    }
    if (p === '/api/notificaciones/leidas') return json({ mensaje: 'ok' });
    if (p === '/api/notificaciones/preferencias') return json({ tipos_silenciados: [], silenciar_chat: false, silencio_desde: '', silencio_hasta: '' });
    if (p === '/api/push/clave') return json({ configurado: false, clave: '' });
    if (p === '/api/push/estado') return json({ configurado: false, suscrito: false });
    if (p === '/api/chat') {
      return json([
        {
          id: 1, autor_id: cam.id, autor: cam, cuerpo: 'Ya subí el material de Estudio Norte a Drive.',
          creado_en: '2026-11-29T14:10:00Z',
          adjuntos: [{ id: 10, tipo: 'drive', nombre: 'Brutos Estudio Norte', mime: 'application/vnd.google-apps.folder', tamano: 0, url_externa: 'https://drive.google.com/drive/folders/carp-t-101', creado_en: '2026-11-29T14:10:00Z' }],
        },
        { id: 2, autor_id: editor.id, autor: editor, cuerpo: 'Perfecto, arranco la edición del reel de Café Álamo ahora.', creado_en: '2026-11-29T14:15:00Z', adjuntos: [] },
        { id: 3, autor_id: admin.id, autor: admin, cuerpo: 'Excelente equipo, avisen cuando quede listo.', creado_en: '2026-11-29T14:18:00Z', adjuntos: [] },
      ]);
    }
    if (p === '/api/admin/miembros') return json([admin, cam, editor]);
    if (p === '/api/admin/roles') return json(roles);
    if (p === '/api/admin/trabajos') return json(tipos);
    if (p === '/api/admin/clientes' || p === '/api/clientes') return json(clientes);
    const cliMatch = p.match(/^\/api\/clientes\/(\d+)$/);
    if (cliMatch) {
      const cid = Number(cliMatch[1]);
      const cli = clientes.find((c) => c.id === cid) || clientes[0];
      const delCli = tareas.filter((t) => t.cliente_id === cli.id);
      return json({
        cliente: cli,
        estadisticas: {
          total: delCli.length,
          activos: delCli.filter((t) => t.estado === 'pendiente' || t.estado === 'rechazada').length,
          entregados: delCli.filter((t) => t.estado === 'hecha' || t.estado === 'aceptada').length,
          por_revisar: delCli.filter((t) => t.estado === 'hecha').length,
          aprobados: delCli.filter((t) => t.estado === 'aceptada').length,
          cancelados: delCli.filter((t) => t.estado === 'cancelada').length,
          ultima_entrega: '2026-11-28T16:00:00Z',
        },
        trabajos: delCli,
      });
    }
    if (p === '/api/admin/piezas') return json([]);
    if (p === '/api/admin/drive') return json({ conectado: true, configurado: true, organizado: true, correo: 'equipo@rconcept.test', carpeta_raiz_id: 'root', carpeta_raiz_nombre: 'Rohlfing concept' });
    if (p === '/api/admin/asignaciones/recientes') {
      return json({
        nuevas: 2,
        asignaciones: [
          { tarea: tareas[0], novedad: true },
          { tarea: tareas[1], novedad: true },
          { tarea: tareas[2], novedad: false },
        ],
      });
    }
    if (p === '/api/admin/asignaciones/vistas') return json({ mensaje: 'ok' });
    if (p === '/api/admin/asignaciones') {
      const arch = url.searchParams.get('archivadas') === '1';
      const lista = tareas.filter((t) => arch ? Boolean(t.archivado_en) : !t.archivado_en);
      return json({ asignaciones: lista.map((t, i) => ({ tarea: t, novedad: i === 0 })) });
    }
    if (p === '/api/admin/tareas' && m === 'GET') {
      const arch = url.searchParams.get('archivadas') === '1' || url.searchParams.get('archivadas') === 'true';
      const lista = tareas.filter((t) => arch ? Boolean(t.archivado_en) : !t.archivado_en);
      return json({ tareas: lista, por_revisar: lista.filter((t) => t.estado === 'hecha').length });
    }
    if (p === '/api/tareas' && m === 'GET') {
      const estadoQ = url.searchParams.get('estado');
      const arch = url.searchParams.get('archivadas') === '1' || url.searchParams.get('archivadas') === 'true';
      let lista = tareas.filter((t) => t.asignado_a === perfil.id && (arch ? Boolean(t.archivado_asignado_en) : !t.archivado_asignado_en));
      if (estadoQ) lista = lista.filter((t) => t.estado === estadoQ);
      return json(lista);
    }
    const archMatch = p.match(/^\/api\/tareas\/(\d+)\/archivo$/);
    if (archMatch && m === 'PATCH') {
      const id = Number(archMatch[1]);
      const body = req.postDataJSON();
      const flag = Boolean(body.archivar ?? body.archivado);
      archivarLlamadas.push({ id, archivar: flag });
      tareas = tareas.map((t) => t.id === id ? { ...t, [perfil.es_admin ? 'archivado_en' : 'archivado_asignado_en']: flag ? new Date().toISOString() : undefined } : t);
      return json({ archivado: flag });
    }
    const tareaMatch = p.match(/^\/api\/(admin\/)?tareas\/(\d+)(?:\/(detalle|hecha|aceptar|rechazar|whatsapp|adjuntos|publicaciones|pedir-de-nuevo))?$/);
    if (tareaMatch) {
      const id = Number(tareaMatch[2]);
      const acc = tareaMatch[3];
      const found = tareas.find((t) => t.id === id);
      if (acc === 'adjuntos') return json([]);
      if (acc === 'whatsapp') return json({ disponible: true, url: 'https://wa.me/573005550100', nombre: found?.asignado?.nombre || 'Eva Cámara' });
      if (acc === 'hecha' && m === 'POST') {
        const body = req.postDataJSON();
        hechaLlamadas.push({ id, ...body });
        const upd = { ...found, estado: 'hecha', nota_persona: body.nota ?? '', metodo_entrega: body.metodo_entrega ?? 'whatsapp' };
        tareas = tareas.map((t) => t.id === id ? upd : t);
        return json(upd);
      }
      if (acc === 'aceptar' && m === 'POST') {
        const body = req.postDataJSON();
        aceptarLlamadas.push({ id, ...body });
        const upd = { ...found, estado: 'aceptada', precio_congelado: found?.tipo?.precio ?? 75000 };
        tareas = tareas.map((t) => t.id === id ? upd : t);
        return json(upd);
      }
      if (acc === 'rechazar' && m === 'POST') {
        const body = req.postDataJSON();
        const upd = { ...found, estado: 'rechazada', motivo_rechazo: body.motivo };
        tareas = tareas.map((t) => t.id === id ? upd : t);
        return json(upd);
      }
      if (found) return json(found);
      return json({ error: { codigo: 'not_found', mensaje: 'No existe' } }, 404);
    }
    if (p === '/api/admin/estadisticas') return json({ desde: '2026-11-01', hasta: '2026-11-29', totales: {}, por_persona: [], por_cliente: [], por_tipo: [] });
    if (p === '/api/admin/facturas') return json([]);
    if (p === '/api/admin/recordatorios') return json({ activo: true, intervalo_normal_min: 60, umbral_urgente_min: 120, intervalo_urgente_min: 15, silencio_desde: '22:00', silencio_hasta: '07:00' });
    if (p === '/api/login' && m === 'POST') return json({ error: { codigo: 'auth', mensaje: 'Correo o contraseña incorrectos.' } }, 401);
    return json({});
  });

  return {
    setPerfil: (p) => { perfil = p; },
    setFallarEquipo: (n = 2) => { fallarEquipoRestantes = n; },
    resetTareas: () => { tareas = crearTareasIniciales(); },
    stats: () => ({ archivarLlamadas, aceptarLlamadas, hechaLlamadas }),
  };
}

// Auditoría DOM + WCAG contraste real en la página
async function auditarDOM(page, slug) {
  return page.evaluate((nombreSlug) => {
    function parseRGBA(str) {
      if (!str || str === 'transparent') return [0, 0, 0, 0];
      const m = str.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length >= 4 ? parts[3] : 1];
    }
    function blend(fg, bg) {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
        1,
      ];
    }
    function lum([r, g, b]) {
      const f = (c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    function ratio(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
    }
    function effectiveBg(el) {
      const stack = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const c = parseRGBA(getComputedStyle(cur).backgroundColor);
        if (c && c[3] > 0) stack.push(c);
        cur = cur.parentElement;
      }
      const isDark = document.documentElement.dataset.rcModo === 'oscuro';
      let baseBg = isDark ? [21, 26, 35, 1] : [236, 238, 243, 1];
      for (let i = stack.length - 1; i >= 0; i--) {
        baseBg = blend(stack[i], baseBg);
      }
      return baseBg;
    }

    const html = document.documentElement;
    const vw = window.innerWidth;
    const sw = html.scrollWidth;
    const sh = html.scrollHeight;

    // Touch targets < 40px on mobile (visible interactive elements)
    const touchSmall = [];
    const smallFonts = [];
    if (vw <= 420) {
      for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right < 0 || r.left > vw) continue;
        // Skip hidden offscreen drawer elements
        if (el.closest('[aria-hidden="true"]')) continue;
        const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 40);
        if (r.height < 39.5 || (r.width < 39.5 && el.tagName !== 'A')) {
          touchSmall.push({ tag: el.tagName.toLowerCase(), label, w: Math.round(r.width), h: Math.round(r.height) });
        }
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
          const fs = parseFloat(cs.fontSize);
          if (fs < 15.5) smallFonts.push({ tag: el.tagName.toLowerCase(), label, fontSize: fs, h: Math.round(r.height) });
        }
      }
    }

    // Overflowing elements past viewport right
    const overflowEls = [];
    for (const el of document.querySelectorAll('a, li, button, p, span, div')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.left >= 0 && r.right > vw + 2 && !el.closest('[style*="overflow"]')) {
        if (el.className && typeof el.className === 'string' && /publicacion/i.test(el.className)) {
          overflowEls.push({ cls: el.className.slice(0, 60), left: Math.round(r.left), right: Math.round(r.right), vw });
        }
      }
    }

    // Key contrast probes
    const contrasts = {};
    const probe = (key, selector) => {
      const el = document.querySelector(selector);
      if (!el) return;
      const cs = getComputedStyle(el);
      const fg = parseRGBA(cs.color);
      const bg = effectiveBg(el);
      if (fg && bg) contrasts[key] = { ratio: ratio(blend(fg, bg), bg), color: cs.color, bg: `rgb(${bg[0]},${bg[1]},${bg[2]})` };
    };
    probe('navBadge', '[class*="navBadge"]');
    probe('roleChip', '[class*="roleChip"]');
    probe('btnPrimario', '.rc-btn--primario');
    probe('valorMonto', '[class*="reviewValorMonto"]');
    probe('whatsappChip', '[class*="entregaWhatsappChip"]');
    probe('pendienteDesc', '[class*="description"]');
    probe('textoSecundario', '[class*="subtitle"], [class*="ayuda"], [class*="cabecera"] p');

    // Check button transition-property (0.6)
    const firstBtn = document.querySelector('.rc-btn');
    const btnTransition = firstBtn ? getComputedStyle(firstBtn).transitionProperty : null;

    // Check FilaTrabajo column alignment at desktop (6.1)
    const filas = [...document.querySelectorAll('[class*="filaTrabajo"]')];
    let filaAlineacion = null;
    if (filas.length >= 2 && vw >= 1000) {
      const lefts = (sel) => filas.map((f) => {
        const el = f.querySelector(sel);
        return el ? Math.round(el.getBoundingClientRect().left) : null;
      });
      filaAlineacion = {
        persona: lefts('[class*="trabajoPersona"]:not([class*="trabajoTitulo"] *)'),
        meta: lefts('[class*="trabajoMeta"]'),
        estado: lefts('[class*="estadoTrabajo"]'),
        acciones: lefts('[class*="filaAcciones"]'),
      };
    }

    // Check MisTareas client name height (4.1)
    const identidadEl = document.querySelector('[class*="tareaIdentidad"] span');
    const identidadRect = identidadEl ? { text: identidadEl.textContent?.trim(), w: Math.round(identidadEl.getBoundingClientRect().width), h: Math.round(identidadEl.getBoundingClientRect().height) } : null;

    // Check AdminEquipo campo height (11.1)
    const adminCampo = document.querySelector('[class*="admin-paneles"] [class*="campo"], [class*="bloque"] label[class*="campo"]');
    const adminCampoH = adminCampo ? Math.round(adminCampo.getBoundingClientRect().height) : null;

    return {
      slug: nombreSlug,
      tema: html.dataset.rcTema,
      modo: html.dataset.rcModo,
      vw, sw, sh,
      overflowX: sw > vw,
      touchSmallCount: touchSmall.length,
      touchSmall: touchSmall.slice(0, 12),
      smallFontsCount: smallFonts.length,
      smallFonts: smallFonts.slice(0, 8),
      overflowEls: overflowEls.slice(0, 6),
      contrasts,
      btnTransition,
      filaAlineacion,
      identidadRect,
      adminCampoH,
    };
  }, slug);
}

const mediciones = [];
const interacciones = [];
let pid, exitInfo, browser, server, stage, fatal, terminado;

mkdirSync(out, { recursive: true });

try {
  assert.equal(await puertoOcupado(), false, `El puerto ${puerto} ya está ocupado.`);
  stage = mkdtempSync(join(tmpdir(), 'rconcept-ux-t12-'));
  for (const nombre of ['app', 'components', 'lib', 'public', 'next.config.ts', 'package.json', 'tsconfig.json', 'proxy.ts']) {
    cpSync(join(root, nombre), join(stage, nombre), { recursive: true, filter: (src) => !/^\.env/i.test(basename(src)) });
  }
  symlinkSync(join(root, 'node_modules'), join(stage, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const fuentesMock = join(stage, 'qa-fuentes.cjs');
  writeFileSync(fuentesMock, `module.exports = new Proxy({}, { get: () => "@font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap; src: local('Arial'); }" });\n`);

  const env = Object.fromEntries(['PATH','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].map((k) => [k, process.env[k]]).filter(([, v]) => v));
  server = spawn(process.execPath, [next, 'dev', stage, '--webpack', '-p', String(puerto), '-H', '127.0.0.1'], {
    cwd: stage, windowsHide: true, stdio: 'ignore',
    env: { ...env, BACKEND_URL: 'http://127.0.0.1:1', NEXT_TELEMETRY_DISABLED: '1', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fuentesMock, NEXT_PRIVATE_WORKER: '1', RAYON_NUM_THREADS: '2' },
  });
  pid = server.pid;
  terminado = new Promise((r) => {
    server.once('exit', (code, signal) => { exitInfo = { code, signal }; r(); });
    server.once('error', (e) => { exitInfo = { error: e.message }; r(); });
  });
  console.log(`QA Next PID ${pid}, puerto ${puerto}, fase=${fase}, staging=${stage}`);

  for (let i = 0; ; i++) {
    if (exitInfo || i >= 180) throw new Error(`Next no arrancó: ${JSON.stringify(exitInfo)}`);
    if (await puertoOcupado()) break;
    await esperar(250);
  }

  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--disable-background-networking', '--disable-gpu', '--renderer-process-limit=2', '--no-first-run'],
  });

  const variantes = [
    { slug: '375-claro', width: 375, height: 812, modo: 'claro', tema: 'rconcept' },
    { slug: '1280-claro', width: 1280, height: 800, modo: 'claro', tema: 'rconcept' },
    { slug: '375-oscuro', width: 375, height: 812, modo: 'oscuro', tema: 'rconcept-dark' },
    { slug: '1280-oscuro', width: 1280, height: 800, modo: 'oscuro', tema: 'rconcept-dark' },
    { slug: '375-glass-claro', width: 375, height: 812, modo: 'claro', tema: 'glass' },
    { slug: '375-glass-oscuro', width: 375, height: 812, modo: 'oscuro', tema: 'glass' },
    { slug: '1280-glass-oscuro', width: 1280, height: 800, modo: 'oscuro', tema: 'glass' },
  ];

  async function irYCapturar(page, cfg, nombre, ruta, setupFn, opts = {}) {
    await page.goto(`${base}${ruta}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(450);
    await page.evaluate(({ modo, tema }) => {
      document.documentElement.dataset.rcModo = modo;
      document.documentElement.dataset.rcTema = tema;
      if (tema === 'glass') {
        document.documentElement.style.setProperty('--rc-personal-imagen', `url('/api/yo/apariencia/fondo/${'a'.repeat(32)}.png')`);
      }
    }, cfg);
    await page.waitForTimeout(250);
    if (setupFn) {
      await setupFn();
      await page.waitForTimeout(300);
    }
    const slug = `${fase}-${nombre}-${cfg.slug}`;
    const m = await auditarDOM(page, slug);
    mediciones.push(m);
    await page.screenshot({ path: join(out, `${slug}.png`), animations: 'disabled', fullPage: Boolean(opts.fullPage), timeout: 15_000 });
    console.log(`  [${slug}] sw=${m.sw}/${m.vw} touch<40=${m.touchSmallCount} font<16=${m.smallFontsCount}`);
  }

  if (!soloInteraccion) {
    for (const cfg of variantes) {
      console.log(`\nVariante ${cfg.slug}`);
      const ctx = await browser.newContext({
        viewport: { width: cfg.width, height: cfg.height },
        hasTouch: cfg.width === 375,
        colorScheme: cfg.modo === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
        timezoneId: 'America/Bogota',
        locale: 'es-CO',
        serviceWorkers: 'block',
      });
      await ctx.addInitScript(({ modo, tema }) => {
        try {
          localStorage.setItem('rc-apariencia', JSON.stringify({
            modo, tema, movimiento: 'sistema', contraste: false, oscurecido: 20,
            ...(tema === 'glass' ? { imagen: `${'a'.repeat(32)}.png` } : {}),
          }));
        } catch {}
      }, cfg);

      const page = await ctx.newPage();
      page.setDefaultTimeout(12_000);
      page.setDefaultNavigationTimeout(80_000);
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      const mock = await montarMocks(ctx, cfg);

      // 1. Auth (claro, oscuro, glass-oscuro)
      await irYCapturar(page, cfg, 'login', '/login');
      if (cfg.tema === 'rconcept' && cfg.modo === 'claro') {
        await irYCapturar(page, cfg, 'registro', '/registro');
        mock.setPerfil(pendienteUser);
        await irYCapturar(page, cfg, 'pendiente', '/pendiente');
      }

      // 2. Chat + Sidebar + EquipoBarra (Admin)
      mock.setPerfil(admin);
      await irYCapturar(page, cfg, 'chat', '/', async () => {
        await page.waitForSelector('h1', { timeout: 15000 });
      });

      // 3. Tareas Admin
      await irYCapturar(page, cfg, 'tareas-admin', '/tareas', async () => {
        await page.waitForSelector('article', { timeout: 15000 });
      });

      // 4. Trabajos (/asignaciones)
      await irYCapturar(page, cfg, 'trabajos', '/asignaciones', async () => {
        await page.waitForSelector('li', { timeout: 15000 });
      });

      // 5. Clientes y Ficha de cliente (en claro y oscuro)
      if (cfg.tema !== 'glass') {
        await irYCapturar(page, cfg, 'clientes', '/clientes', async () => {
          await page.waitForSelector('h1', { timeout: 15000 });
        });
        await irYCapturar(page, cfg, 'cliente-ficha', '/clientes/11', async () => {
          await page.waitForSelector('h2', { timeout: 15000 });
          if (cfg.width === 375) {
            await page.locator('section[aria-label="Publicaciones"]').scrollIntoViewIfNeeded();
          }
        });
      }

      // 6. Detalle de trabajo Admin (estado hecha -> aceptar/rechazar) y Nuevo trabajo con ?cliente=11 (en claro)
      if (cfg.tema === 'rconcept' && cfg.modo === 'claro') {
        await irYCapturar(page, cfg, 'trabajo-detalle-admin', '/trabajos/102?desde=asignaciones', async () => {
          await page.waitForSelector('h1', { timeout: 15000 });
        });
        await irYCapturar(page, cfg, 'asignar-trabajo', '/trabajos/nuevo?cliente=11&desde=cliente-11', async () => {
          await page.waitForSelector('form', { timeout: 15000 });
        });
        await irYCapturar(page, cfg, 'admin-equipo', '/admin?pestana=equipo', async () => {
          await page.waitForSelector('h1', { timeout: 15000 });
        });
      }

      // 7. Notificaciones (claro y glass-oscuro en 375 y 1280)
      if (cfg.modo === 'claro' || cfg.tema === 'glass') {
        await irYCapturar(page, cfg, 'notificaciones', '/', async () => {
          const btnCampana = page.locator('button[aria-label*="Notificaciones"]:visible, button[aria-label*="notificaciones"]:visible, button[aria-label*="Avisos"]:visible').first();
          await btnCampana.waitFor({ state: 'visible', timeout: 15000 });
          await btnCampana.click();
          await page.locator('[role="tablist"]').first().waitFor({ state: 'visible', timeout: 10000 });
        });
      }

      // 8. Camarógrafo: menú (375), Mis tareas, Modal entregar, Detalle trabajo
      mock.setPerfil(cam);
      await irYCapturar(page, cfg, 'tareas-camarografo', '/tareas', async () => {
        await page.waitForSelector('article', { timeout: 15000 });
      });

      if (cfg.width === 375 && (cfg.modo === 'claro' || cfg.tema === 'glass')) {
        await irYCapturar(page, cfg, 'menu-camarografo', '/tareas', async () => {
          const btnMenu = page.locator('button[aria-label="Abrir menú"]:visible').first();
          await btnMenu.waitFor({ state: 'visible', timeout: 15000 });
          await btnMenu.click();
        });
      }

      if (cfg.modo === 'oscuro' && cfg.tema === 'rconcept-dark') {
        await irYCapturar(page, cfg, 'entregar-modal', '/tareas', async () => {
          const btnEntregar = page.getByRole('button', { name: /^Entregar$/ }).first();
          await btnEntregar.waitFor({ state: 'visible', timeout: 15000 });
          await btnEntregar.scrollIntoViewIfNeeded();
          await btnEntregar.click();
          await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 15000 });
        });
      }

      if (cfg.tema !== 'glass') {
        await irYCapturar(page, cfg, 'trabajo-detalle-cam', '/trabajos/101?desde=tareas', async () => {
          await page.waitForSelector('h1', { timeout: 15000 });
        });
      }

      if (pageErrors.length) {
        interacciones.push({ tipo: 'pageerror', variante: cfg.slug, errores: pageErrors });
      }
      await ctx.close();
    }
  }

  // Pruebas interactivas (solo en fase despues)
  if (fase === 'despues') {
    console.log('\nPruebas interactivas Tandas 1-2...');
    const cfg = { slug: '1280-claro', width: 1280, height: 800, modo: 'claro', tema: 'rconcept' };
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      colorScheme: 'light', reducedMotion: 'reduce', timezoneId: 'America/Bogota', locale: 'es-CO', serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12_000);
    page.setDefaultNavigationTimeout(80_000);
    const mock = await montarMocks(ctx, cfg);

    // I1: EquipoBarra Reintentar funciona tras error 503 (React StrictMode dispara 2 cargas al montar)
    mock.setPerfil(admin);
    mock.setFallarEquipo(2);
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
    const btnReintentar = page.locator('#barra-equipo').getByRole('button', { name: 'Reintentar' });
    await btnReintentar.waitFor({ timeout: 15000 });
    mock.setFallarEquipo(0);
    await btnReintentar.click();
    await page.locator('#barra-equipo').getByText('Rohlfing Concept').waitFor({ timeout: 15000 });
    const cerrarDesktopVisible = await page.locator('#barra-equipo button[aria-label="Cerrar"]').isVisible();
    interacciones.push({ prueba: 'EquipoBarra Reintentar + X oculta en desktop', ok: !cerrarDesktopVisible });

    // I2: Recientes enlaza directo a /trabajos/:id
    const hrefReciente = await page.locator('section[aria-label="Recientes"] a[href^="/trabajos/"]').first().getAttribute('href');
    interacciones.push({ prueba: 'Recientes enlaza a /trabajos/:id', ok: Boolean(hrefReciente && /^\/trabajos\/\d+/.test(hrefReciente)), href: hrefReciente });

    // I3: Ficha cliente -> + Asignar trabajo -> preselecciona cliente 11 y carpeta Drive
    await page.goto(`${base}/clientes/11`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: /Asignar trabajo/i }).click();
    await page.waitForURL(/\/trabajos\/nuevo\?.*cliente=11/);
    const clienteSeleccionado = await page.locator('button[role="combobox"][aria-label="Cliente"]').getAttribute('data-valor');
    interacciones.push({ prueba: 'Asignar desde ficha cliente preselecciona cliente', ok: clienteSeleccionado === '11', valor: clienteSeleccionado });

    // I4: Archivar en /asignaciones muestra toast con Deshacer y funciona
    await page.goto(`${base}/asignaciones`, { waitUntil: 'domcontentloaded' });
    const btnArchivar = page.getByRole('button', { name: /^Archivar$/ }).first();
    await btnArchivar.click();
    const btnDeshacer = page.getByRole('button', { name: /Deshacer/i }).first();
    await btnDeshacer.waitFor({ timeout: 4000 });
    await btnDeshacer.click();
    await page.waitForTimeout(300);
    const llamadasArch = mock.stats().archivarLlamadas;
    interacciones.push({ prueba: 'Archivar + Deshacer toast', ok: llamadasArch.length >= 2 && llamadasArch[0].archivar === true && llamadasArch[1].archivar === false, llamadas: llamadasArch });

    // I5: Admin acepta entrega directamente desde /trabajos/102
    mock.resetTareas();
    await page.goto(`${base}/trabajos/102?desde=asignaciones`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Aceptar/i }).first().click();
    await page.getByRole('dialog').waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: /Aceptar entrega/i }).click();
    await page.waitForTimeout(300);
    interacciones.push({ prueba: 'Admin aceptar desde /trabajos/[id]', ok: mock.stats().aceptarLlamadas.length >= 1 });

    // I6: Trabajador entrega directamente desde /trabajos/101 + Escape cierra modal
    mock.resetTareas();
    mock.setPerfil(cam);
    await page.goto(`${base}/trabajos/101?desde=tareas`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^Entregar$/i }).first().click();
    await page.getByRole('dialog').waitFor({ timeout: 4000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const modalCerrado = (await page.locator('[role="dialog"]').count()) === 0;
    interacciones.push({ prueba: 'Trabajador abrir modal entregar en /trabajos/[id] + Escape', ok: modalCerrado });

    await ctx.close();
  }
} catch (err) {
  fatal = err.stack ?? String(err);
  console.error(fatal);
} finally {
  try { await browser?.close(); } finally {
    if (pid && !exitInfo) {
      if (process.platform === 'win32') {
        try { execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); }
        catch { if (!exitInfo) server?.kill(); }
      } else {
        server?.kill('SIGTERM');
      }
    }
    await Promise.race([terminado ?? Promise.resolve(), esperar(4000)]);
    if (stage) {
      try { rmSync(stage, { recursive: true, force: true }); } catch {}
    }
    const libre = !(await puertoOcupado());
    console.log(`QA Next PID ${pid}: ${libre ? 'cerrado; puerto libre' : 'PUERTO SIGUE OCUPADO'}.`);
    writeFileSync(
      join(out, `${fase}-mediciones.json`),
      JSON.stringify({ fecha: new Date().toISOString(), fase, pid, puerto, puertoLiberado: libre, fatal, mediciones, interacciones }, null, 2) + '\n',
    );
    if (fatal || !libre) process.exitCode = 1;
  }
}
