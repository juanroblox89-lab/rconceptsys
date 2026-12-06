import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as esperar } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Fixtures de QA. Las peticiones API se resuelven en Playwright y nunca llegan al backend.
const root = fileURLToPath(new URL("../", import.meta.url));
const out = resolve(root, "_qa-pagos");
const puerto = 3387;
const base = `http://127.0.0.1:${puerto}`;
const ahora = new Date("2026-12-04T17:00:00Z");
const rol = { id: 2, clave: "editor", nombre: "Editor", activo: true, orden: 1 };
const editor = { id: "editor-qa", nombre: "Lina Editora QA", correo: "editora@example.test", estado: "aprobado", es_admin: false, roles: [rol] };
const admin = { ...editor, id: "admin-qa", nombre: "Marta Admin QA", correo: "admin@example.test", es_admin: true };
const otro = { ...editor, id: "otro-qa", nombre: "Óscar Editor QA", correo: "editor@example.test" };
const tipo = { id: 7, clave: "edicion_video", nombre: "Edición de video", unidad: "minuto", precio: 18000, activo: true, rol_id: rol.id, rol };
const cliente = { id: 11, nombre: "Luz de Río QA", activo: true };
const trabajo = {
  id: 81, titulo: "Edición final de campaña QA", creada_en: "2026-12-01T14:00:00Z",
  resuelta_en: "2026-12-02T19:00:00Z", asignado_a: editor.id, creado_por: admin.id,
  estado: "aceptada", asignado: editor, tipo, tipo_id: tipo.id, cliente, cliente_id: cliente.id, historial: [],
  cantidad_aceptada: 3, precio_unitario_congelado: 18000, precio_congelado: 54000,
};
const factura = { id: 43, perfil_id: editor.id, creada_en: "2026-12-02T19:00:00Z", estado: "abierta", total: 72000, lineas: [
  trabajo,
  { ...trabajo, id: 82, titulo: "Subtítulos y revisión de continuidad para la versión vertical QA", cantidad_aceptada: 1, precio_congelado: 18000 },
] };
const pago = { ...factura, id: 42, creada_en: "2026-11-30T12:00:00Z", pagada_en: "2026-12-03T15:00:00Z", estado: "pagada", total: 36000,
  lineas: [{ ...trabajo, id: 84, titulo: "Montaje de apertura QA", cantidad_aceptada: 2, precio_congelado: 36000, resuelta_en: "2026-11-30T12:00:00Z" }],
};
const historica = { ...pago, id: 41, pagada_en: "2026-12-01T04:30:00Z", total: 18000,
  lineas: [{ id: 85, titulo: "Trabajo eliminado", precio_congelado: 18000, resuelta_en: "2026-11-30T12:00:00Z" }],
};
const dinero = (valor) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor);
const capturas = [];

function puertoOcupado() {
  return new Promise((resultado) => {
    const socket = connect({ host: "127.0.0.1", port: puerto });
    const salir = (valor) => { socket.destroy(); resultado(valor); };
    socket.once("connect", () => salir(true));
    socket.once("error", () => salir(false));
    socket.setTimeout(1000, () => salir(false));
  });
}

async function escenario(browser, ancho, modo) {
  const alto = ancho === 375 ? 812 : 800;
  const tema = modo === "oscuro" ? "rconcept-dark" : "rconcept";
  const sufijo = `${ancho}-${modo}`;
  const ctx = await browser.newContext({ viewport: { width: ancho, height: alto }, colorScheme: modo === "oscuro" ? "dark" : "light",
    hasTouch: ancho === 375, reducedMotion: "reduce", timezoneId: "America/Bogota", locale: "es-CO", serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(90000);
  const errores = [];
  const noSimuladas = [];
  page.on("pageerror", (error) => errores.push(error.message));
  let modoTrabajador = "normal";
  let modoAdmin = "normal";
  let perfil = editor;
  let abierta = factura;
  let pagadas = [pago, historica];
  let detalleCambiado = false;
  let envios = 0;
  await page.clock.setFixedTime(ahora);
  await ctx.addCookies([{ name: "rc_access_token", value: "solo-fixture-qa", url: base }]);
  await ctx.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const ruta = url.pathname;
    const responder = (json, status = 200) => route.fulfill({ json, status });
    if (url.origin !== base) return route.abort();
    if (!ruta.startsWith("/api/")) return route.continue();
    if (ruta === "/api/yo") return responder(perfil);
    if (ruta === "/api/yo/celular") return responder({ celular: "+573005550100" });
    if (ruta === "/api/yo/apariencia") return responder({ modo, tema, movimiento: "reducido" });
    if (ruta === "/api/notificaciones") return responder({ notificaciones: [], no_leidas: 0 });
    if (ruta === "/api/notificaciones/preferencias") return responder({ tipos_silenciados: [] });
    if (ruta === "/api/push/clave") return responder({ configurado: false, clave: "" });
    if (ruta === "/api/equipo/resumen") return responder({ nombre: "Equipo QA", descripcion: "Fixture", enlaces: [], actividad: {} });
    if (ruta === "/api/admin/asignaciones/recientes") return responder({ asignaciones: [], nuevas: 0 });
    if (ruta === "/api/admin/tareas") return responder({ tareas: [], por_revisar: 0 });
    if (["/api/admin/miembros", "/api/admin/roles", "/api/admin/trabajos", "/api/admin/clientes", "/api/tareas"].includes(ruta)) return responder([]);
    if (ruta === "/api/tareas/81/detalle") return responder(trabajo);
    if (/^\/api\/(admin\/)?tareas\/\d+\/(adjuntos|entregas|publicaciones)$/.test(ruta)) return responder([]);
    if (ruta === "/api/facturas/mia") {
      if (modoTrabajador === "error") return responder({}, 503);
      if (modoTrabajador === "vacio") return responder({ abierta: null, pagadas: [], total_pendiente: 0, total_pagado: 0, total_pagado_mes: 0 });
      return responder({ abierta, pagadas, total_pendiente: abierta?.total ?? 0, total_pagado: 54000, total_pagado_mes: 36000 });
    }
    if (ruta === "/api/admin/facturas") {
      if (modoAdmin === "error") return responder({}, 503);
      if (modoAdmin === "vacio") return responder([]);
      return responder([
        { perfil_id: editor.id, perfil: editor, factura_abierta: abierta, total_pendiente: abierta?.total ?? 0, pagadas, total_pagado: 54000 },
        { perfil_id: otro.id, perfil: otro, total_pendiente: 0, pagadas: [], total_pagado: 0 },
      ]);
    }
    if (ruta === "/api/admin/facturas/43") return responder(detalleCambiado ? { ...abierta, total: 90000 } : abierta);
    if (ruta === "/api/admin/facturas/43/pagar" && req.method() === "POST") {
      assert.equal(req.postData(), null, "El cliente no envía montos ni fechas");
      envios += 1;
      const pagada = { ...abierta, estado: "pagada", pagada_en: ahora.toISOString() };
      abierta = null;
      pagadas = [pagada, ...pagadas];
      return responder(pagada);
    }
    noSimuladas.push(`${req.method()} ${ruta}`);
    return responder({}, 404);
  });

  async function captura(nombre, elemento) {
    await elemento.waitFor();
    await page.waitForFunction(([tema, modo]) => {
      const html = document.documentElement;
      return html.dataset.rcTema === tema && html.dataset.rcModo === modo;
    }, [tema, modo]);
    const medida = await elemento.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const main = document.querySelector("main");
      return { left, right, top, bottom, anchoDocumento: document.documentElement.scrollWidth,
        anchoMain: main.clientWidth, anchoContenido: main.scrollWidth };
    });
    assert.equal(medida.anchoDocumento, ancho);
    assert.equal(medida.anchoContenido, medida.anchoMain);
    assert.ok(medida.left >= 0 && medida.right <= ancho + 0.5, JSON.stringify(medida));
    const archivo = `${nombre}-${sufijo}.png`;
    await page.screenshot({ path: join(out, archivo), animations: "disabled" });
    capturas.push({ archivo, ancho, alto, modo, ...medida });
  }

  try {
    await page.goto(`${base}/factura`);
    const titulo = page.getByRole("heading", { name: "Pagos", exact: true });
    await page.getByText(dinero(72000), { exact: true }).waitFor();
    assert.equal(await page.locator("dt").allTextContents().then((textos) => textos.join("|")), "Por cobrar|Cobrado este mes");
    assert.equal(await page.locator("dd").nth(1).innerText(), dinero(36000));
    await page.getByRole("heading", { name: /^diciembre de 2026$/i }).waitFor();
    await page.getByRole("heading", { name: /^noviembre de 2026$/i }).waitFor();
    const nav = page.getByRole("navigation", { name: "Accesos rápidos" });
    assert.equal(await nav.isVisible(), ancho === 375);
    if (ancho === 375) {
      assert.deepEqual(await nav.getByRole("link").allTextContents(), ["Tareas", "Chat", "RIA", "Pagos"]);
      assert.equal(await nav.getByRole("link", { name: "Pagos" }).getAttribute("aria-current"), "page");
    }
    await captura("trabajador", titulo);
    const trabajoEnlace = page.getByRole("link", { name: trabajo.titulo });
    await trabajoEnlace.click();
    await page.waitForURL("**/trabajos/81?origen=factura");
    await page.getByRole("heading", { name: trabajo.titulo }).waitFor();
    if (ancho === 375) await nav.getByRole("link", { name: "Pagos" }).click();
    else await page.getByRole("link", { name: "Volver a facturas" }).click();
    await titulo.waitFor();
    await page.locator("summary").filter({ hasText: "Factura #41" }).press("Enter");
    await page.getByText("Trabajo eliminado", { exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Trabajo eliminado" }).count(), 0);
    modoTrabajador = "error";
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "No pudimos cargar tus pagos" }).waitFor();
    assert.equal(await page.locator("dt").count(), 0);
    modoTrabajador = "vacio";
    await page.getByRole("button", { name: "Volver a cargar" }).click();
    await page.getByText("Todavía no tienes trabajos pendientes de pago.").waitFor();
    await page.getByText("Todavía no hay pagos registrados.", { exact: true }).waitFor();
    if (ancho === 375) await captura("trabajador-vacio", titulo);

    perfil = admin;
    await page.goto(`${base}/admin?pestana=facturas`);
    const tituloAdmin = page.getByRole("heading", { name: "Facturación por persona" });
    const tarjeta = page.getByRole("button", { name: /Lina Editora QA/ });
    await tarjeta.waitFor();
    await tarjeta.click();
    await page.getByRole("heading", { name: "Trabajos por pagar" }).waitFor();
    await page.locator("summary").filter({ hasText: "Factura #42" }).click();
    await page.getByRole("link", { name: "Montaje de apertura QA" }).waitFor();
    await captura("admin", tituloAdmin);
    await tarjeta.click();
    assert.equal(await tarjeta.getAttribute("aria-expanded"), "false");
    await page.getByRole("tab", { name: "Facturas" }).focus();
    for (let i = 0; i < 8 && !(await tarjeta.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    assert.ok(await tarjeta.evaluate((el) => el === document.activeElement), "Tab alcanza la tarjeta");
    await page.keyboard.press("Enter");
    assert.equal(await tarjeta.getAttribute("aria-expanded"), "true");
    const marcar = page.getByRole("button", { name: "Marcar como pagada" });
    const modal = page.getByRole("dialog", { name: "Confirmar pago de factura" });
    await marcar.click();
    await modal.getByText("Lina Editora QA", { exact: true }).waitFor();
    await modal.getByText(`${dinero(72000)} COP`, { exact: true }).waitFor();
    await modal.getByText("Del 2/12/2026 al 4/12/2026", { exact: true }).waitFor();
    await modal.getByText(/no se puede deshacer/).waitFor();
    if (ancho === 375) await captura("admin-confirmacion", modal);
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.textContent === "Marcar como pagada");
    assert.equal(envios, 0);
    detalleCambiado = true;
    await marcar.click();
    await modal.getByRole("button", { name: "Confirmar pago", exact: true }).click();
    await page.getByText("La factura cambió", { exact: true }).waitFor();
    assert.equal(envios, 0);
    detalleCambiado = false;
    await marcar.click();
    await modal.waitFor();
    await modal.getByRole("button", { name: "Confirmar pago", exact: true }).press("Enter");
    await page.getByText("Factura marcada como pagada", { exact: true }).waitFor();
    await page.locator("summary").filter({ hasText: "Factura #43" }).getByText(/Pagada el/).waitFor();
    await page.getByText("No hay trabajos pendientes de pago.").waitFor();
    assert.equal(envios, 1);
    await page.goto(`${base}/admin?pestana=facturas&persona=${editor.id}`);
    await page.locator("summary").filter({ hasText: "Factura #43" }).waitFor();
    assert.equal(await tarjeta.getAttribute("aria-expanded"), "true");
    modoAdmin = "error";
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "No pudimos cargar las facturas" }).waitFor();
    modoAdmin = "vacio";
    await page.getByRole("button", { name: "Volver a cargar" }).click();
    await page.getByText("No hay facturas del equipo para mostrar.").waitFor();
    if (ancho === 375) await captura("admin-vacio", tituloAdmin);
    assert.deepEqual(errores, []);
    assert.deepEqual(noSimuladas, []);
    console.log(`OK ${sufijo}: pagos, meses, enlace, teclado, confirmación, datos desactualizados, pago, persistencia simulada, carga y vacíos.`);
  } catch (err) {
    if (errores.length || noSimuladas.length) console.error({ errores, noSimuladas });
    await page.screenshot({ path: join(out, `fallo-${sufijo}.png`) }).catch(() => {});
    throw err;
  } finally {
    await ctx.close();
  }
}

mkdirSync(out, { recursive: true });
assert.equal(await puertoOcupado(), false, `El puerto ${puerto} está ocupado.`);
const stage = mkdtempSync(join(out, "next-"));
const depStage = join(stage, "node_modules");
let server, browser, error, salida, junction = false;
try {
  for (const nombre of ["app", "components", "lib", "public", "next.config.ts", "package.json", "tsconfig.json", "proxy.ts"]) {
    cpSync(join(root, nombre), join(stage, nombre), {
      recursive: true, filter: (ruta) => !/^\.env/i.test(basename(ruta)),
    });
  }
  symlinkSync(join(root, "node_modules"), depStage, process.platform === "win32" ? "junction" : "dir");
  junction = true;
  const fuente = join(stage, "qa-fuentes.cjs");
  writeFileSync(fuente, `module.exports = new Proxy({}, { get: () => "@font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap; src: local('Arial'); }" });\n`);
  const env = Object.fromEntries(["PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "SYSTEMDRIVE", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA"]
    .filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  server = spawn(process.execPath, [next, "dev", stage, "--webpack", "-p", String(puerto), "-H", "127.0.0.1"], {
    cwd: stage, windowsHide: true, stdio: "inherit",
    env: { ...env, BACKEND_URL: "http://127.0.0.1:1", NEXT_TELEMETRY_DISABLED: "1", NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fuente },
  });
  const cerrado = new Promise((resultado) => {
    server.once("exit", (codigo, senal) => { salida = { codigo, senal }; resultado(); });
    server.once("error", (err) => { salida = err.message; resultado(); });
  });
  console.log(`Next oculto PID ${server.pid}, puerto ${puerto}.`);
  try {
    for (let intento = 0; !(await puertoOcupado()); intento++) {
      assert.ok(!salida && intento < 120, `Next no arrancó: ${JSON.stringify(salida)}`);
      await esperar(250);
    }
    browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--disable-background-networking", "--no-first-run"] });
    for (const ancho of [375, 1280]) {
      for (const modo of ["claro", "oscuro"]) await escenario(browser, ancho, modo);
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      if (server.pid && !salida) {
        if (process.platform === "win32") {
          execFileSync("taskkill.exe", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true, stdio: "inherit" });
        } else server.kill("SIGTERM");
      }
      await Promise.race([cerrado, esperar(8000, null, { ref: false })]);
      assert.equal(await puertoOcupado(), false, `El puerto ${puerto} sigue ocupado.`);
    }
  }
} catch (err) {
  error = err.stack ?? String(err);
  console.error(error);
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, "resultados.json"), JSON.stringify({ capturas, pid: server?.pid, puerto, puertoLibre: !(await puertoOcupado()), error }, null, 2) + "\n");
  if (junction) (process.platform === "win32" ? rmdirSync : unlinkSync)(depStage);
  assert.equal(dirname(realpathSync(stage)), realpathSync(out));
  rmSync(stage, { recursive: true, force: true });
}
