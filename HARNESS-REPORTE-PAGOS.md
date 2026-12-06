# Pagos de trabajadores

**Rama** `sol/pagos-trabajadores-04dic` · **Base** `b5db78a` · **Entrega** commits locales para revisión de Elías.

## Estado inicial

1. La página personal mostraba la factura abierta, las facturas pagadas y el cobro acumulado.
2. Gestión ya desplegaba trabajos pendientes con clic y tenía una confirmación básica de pago.
3. Los cortes tenían consulta por persona y exportación CSV/PDF. `AdminEquipo` administraba la configuración y el Drive del equipo.
4. El panel de facturas usaba precios congelados calculados por el servidor. La API de factura no asociaba adelantos ni fechas de corte.
5. Los reportes y scripts previos documentaban QA con fixtures aislados. Las capturas históricas del 29 de noviembre estaban fuera de este worktree.

## Implementación

- **Pagos** muestra «Por cobrar», «Cobrado este mes» y la factura abierta con enlaces a las fichas disponibles. El historial agrupa facturas según la fecha de pago en Bogotá, con su importe y detalle. Las líneas contables de trabajos eliminados siguen visibles sin enlace.
- **Gestión → Facturas** carga su propio resumen. Cada persona tiene una tarjeta que responde al clic y al teclado y muestra los trabajos por pagar y los pagos registrados con fecha, importe y detalle.
- **Registro de pago** confirma persona, monto y periodo. El periodo abarca desde la creación de la factura hasta el día en que se abre la confirmación, en Bogotá. El diálogo avisa que el registro es irreversible. La interfaz vuelve a consultar el detalle antes del POST y se detiene si cambió la factura. El POST recibe el ID y el servidor decide el importe con su mecanismo vigente.
- **Datos históricos**. La consulta de Supabase incorpora las líneas contables conservadas por la migración existente al eliminar un trabajo. Si falla la consulta de líneas, la API devuelve un error en vez de presentar un saldo parcial. `GET /api/facturas/mia` añade `total_pagado_mes` y conserva el acumulado histórico. En un despliegue donde aún falte ese campo, la vista indica «Sin datos» para el mes.
- **Navegación**. «Revisar entregas», «Todos los trabajos» y «Tipos y tarifas» son etiquetas sobre las rutas y pestañas vigentes. La barra inferior del editor aprobado muestra Tareas, Chat, RIA y Pagos.
- **Datos opcionales**. Adelantos y fecha de corte quedan fuera de la vista porque la factura no contiene esos registros. El periodo de confirmación representa la vigencia de la factura abierta.

## Archivos y commits

| Commit | Archivos |
| --- | --- |
| `203fa7add4a40a34ee6ad9708b6fd5de0a291526` | `backend/internal/httpapi/handlers.go`, `backend/internal/httpapi/facturas_test.go`, `backend/internal/supa/store.go`, `backend/internal/supa/facturas_test.go` |
| `5454bd187c3932d930a5ccff8d7e172624e7868b` | `app/(app)/factura/page.tsx`, `app/(app)/factura/factura.module.css`, `app/(app)/admin/page.tsx`, `app/(app)/admin/admin.module.css`, `app/(app)/asignaciones/page.tsx`, `components/admin/AdminFacturas.tsx`, `components/pagos/DetalleFactura.tsx`, `components/pagos/pagos.module.css`, `components/AdminTareas.tsx`, `components/Sidebar.tsx`, `components/AppShell.tsx`, `components/AppShell.module.css`, `lib/api.ts`, `lib/types.ts` |
| `d32b35c6d112a8bf5a5c2cc36f49d04494cf170e` | `components/ArchivadosConfiguracion.tsx` y `components/ui/CarpetaDriveTarea.tsx`. Se corrigieron tres avisos de lint previos para cumplir la verificación del proyecto. |
| `39255e51149c091ab452de96ada1ac2f04682c29` | `docs/arquitectura/flujos.json`, `docs/arquitectura/mapa.json`, `docs/arquitectura/mapa.html`, `scripts/qa-pagos.mjs` |
| Commit de este reporte | `HARNESS-REPORTE-PAGOS.md`. Consulta su hash con `git log -1 --format=%H -- HARNESS-REPORTE-PAGOS.md`. |

## Verificación

| Comando | Resultado |
| --- | --- |
| `npx tsc --noEmit` | Salida 0, sin diagnósticos. [Salida](_qa-pagos/tsc.log) |
| `npm run typecheck` | Salida 0, sin diagnósticos. [Salida](_qa-pagos/typecheck.log) |
| `npm run lint` | Salida 0, sin errores ni avisos. [Salida](_qa-pagos/lint.log) |
| `npm test` | Salida 0. 62 aprobadas, 0 fallidas, 0 omitidas. [Salida](_qa-pagos/npm-test.log) |
| `go build ./...` desde `backend` | Salida 0. [Salida](_qa-pagos/go-build.log) |
| `go vet ./...` desde `backend` | Salida 0. [Salida](_qa-pagos/go-vet.log) |
| `go test ./...` desde `backend` | Salida 0. `httpapi`, `store` y `supa` en verde. [Salida](_qa-pagos/go-test.log) |
| `go test -count=1 -v ./internal/httpapi ./internal/supa -run 'TestTotalFacturasPagadasEnMesBogota\|TestListarFacturasPerfilConservaLineasContables\|TestF2.*Factura'` desde `backend` | Salida 0. Pasaron los límites de mes en Bogotá, las líneas históricas, el error de lectura y los recorridos de facturación del backend en memoria. [Salida](_qa-pagos/go-pagos.log) |
| `npm run mapa` | Salida 0. Referencias válidas, 142 endpoints y 34 tablas. [Salida](_qa-pagos/mapa.log) |
| `node scripts/qa-pagos.mjs` | Salida 0. Cuatro variantes aprobadas y 14 PNG. [Salida](_qa-pagos/visual.log) · [Mediciones](_qa-pagos/resultados.json) |
| `git diff --check` | Salida 0. |

## Capturas e interacción

| Vista | 375 × 812 claro | 375 × 812 oscuro | 1280 × 800 claro | 1280 × 800 oscuro |
| --- | --- | --- | --- | --- |
| Trabajador | [PNG](_qa-pagos/trabajador-375-claro.png) | [PNG](_qa-pagos/trabajador-375-oscuro.png) | [PNG](_qa-pagos/trabajador-1280-claro.png) | [PNG](_qa-pagos/trabajador-1280-oscuro.png) |
| Gestión → Facturas | [PNG](_qa-pagos/admin-375-claro.png) | [PNG](_qa-pagos/admin-375-oscuro.png) | [PNG](_qa-pagos/admin-1280-claro.png) | [PNG](_qa-pagos/admin-1280-oscuro.png) |

- Capturas adicionales a 375 px de [confirmación clara](_qa-pagos/admin-confirmacion-375-claro.png), [confirmación oscura](_qa-pagos/admin-confirmacion-375-oscuro.png), [trabajador vacío claro](_qa-pagos/trabajador-vacio-375-claro.png), [trabajador vacío oscuro](_qa-pagos/trabajador-vacio-375-oscuro.png), [admin vacío claro](_qa-pagos/admin-vacio-375-claro.png) y [admin vacío oscuro](_qa-pagos/admin-vacio-375-oscuro.png).
- En las cuatro variantes se comprobó el enlace real a la ficha del trabajo, el mes según Bogotá, el despliegue por clic y Tab/Enter, el diálogo con importe, persona y periodo, Escape sin emitir el POST, el bloqueo de una factura modificada y un solo POST sin importe al confirmar. También se verificaron la fecha del pago, el historial tras recargar, el enlace directo por persona y los estados vacíos y de error con reintento.
- Las 14 mediciones son iguales al ancho de su viewport y el panel principal no tiene desborde horizontal. Se ejecutó en Edge headless con fixtures de API y tipografía local de respaldo. La prueba usó un Next oculto por vez y cerró cada árbol por PID. La ejecución final terminó con PID `29104` cerrado y puerto `3387` libre.

## ESTADO PARA RETOMAR

1. Elías puede revisar los commits locales y las capturas en `_qa-pagos/`. El brief original sigue como archivo local. Publicación pendiente de la revisión de Elías.
2. Queda pendiente validar en una base Supabase aislada autorizada. El recorrido de interfaz se probó con fixtures y el registro del backend en memoria. La relectura antes de registrar y el POST son solicitudes separadas, por lo que la concurrencia entre ambas sigue a cargo del mecanismo de pago vigente.
3. Para repetir la interfaz, ejecutar `node scripts/qa-pagos.mjs` desde este worktree con Edge instalado. Los PNG y logs se guardan en `_qa-pagos/`.
