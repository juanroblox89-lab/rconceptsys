# HARNESS-REPORTE

## RIA CON ADJUNTOS (30 NOV)

- **Rama `desde-cero`:** [`8b3d250`](https://github.com/juanroblox89-lab/rconceptsys/commit/8b3d2505c494f0dd553345a4772c483ec49afd56) (implementación completa) y [`5d9b843`](https://github.com/juanroblox89-lab/rconceptsys/commit/5d9b843dd4574246f20ecea4df0445cd30133578) (fix de PDF Chrome/Skia: evitar bucle infinito con `<< >>` en `ToUnicode` CMap y ajustar kerning `Td` con palabras españolas). Base: `4dc9d05`.
- **Rama `main` (cherry-pick con worktree temporal `../tmp-push-rc`, eliminado):** [`7ac5512`](https://github.com/juanroblox89-lab/rconceptsys/commit/7ac55129308d4fde6dfed9894b3e0a6fe53df25d) y [`b21351a`](https://github.com/juanroblox89-lab/rconceptsys/commit/b21351a0ba509aef50c35577225bf30a0464b703).
- **Deploy (`Vercel – rconceptsys-nuevo`):** reportó `failure` por límite de cuota diaria de builds en la cuenta Vercel Hobby del proyecto (`Deployment rate limited — retry in 24 hours` en `gaceladecristo061216-9630`, enlace `https://vercel.com/gaceladecristo061216-9630?upgradeToPro=build-rate-limit`). El sitio en vivo (`https://rconceptsys-nuevo.vercel.app`) sigue sirviendo el commit previo `d1a90ee` (`POST /api/ria/subidas` responde `405`, ruta aún no desplegada).
- **Reglas duras cumplidas:** no se tocaron `.env*`, `Sensible\` ni `app/(app)/chat.module.css`; sin force-push, reset `--hard` ni stash; autor conservado (`Juan <juanroblox89@gmail.com>`).

### Qué modelo ve imágenes y cómo funciona

- **Ruta principal (`ria_modelo.go`):** `openrouter/particle-ai/particle-1:free` vía 9router (`NINEROUTER_BASE_URL` / `NINEROUTER_API_KEY`). En `/v1/models` de 9router figura con `capabilities.vision: true`. Si el mensaje tiene imágenes, `riaMensajeModelo` serializa `content` como arreglo multimodal (`[{"type":"text","text":...},{"type":"image_url","image_url":{"url":"data:image/...;base64,..."}}]`).
- **Ruta de respaldo directa (`ria_modelo.go`):** `nvidia/nemotron-3.5-super-vl-120b-a12b` en `integrate.api.nvidia.com/v1` (`NVIDIA_API_KEYS` / `NVIDIA_API_KEY`, round-robin). Modelo VL nativo con soporte de visión y `tool_calls`; si el modelo principal falla o rechaza imágenes (`400`/`415`/`422`/`501`, error SSE o timeout), `elegirProveedor` cae automáticamente al respaldo conservando `image_url` y dando hasta `22 s` por clave. Si un proveedor rechaza explícitamente visión (`errRIAVisionNoAdmitida`), RIA devuelve un mensaje claro al usuario.
- **Límite de verificación con proveedor vivo:** la cadena multimodal y el fallback VL se probaron en Go con servidores HTTP/SSE falsos (`TestRIAImagenMultimodalSoloAdjuntoYHistorial`, `TestRIAVisionRespaldoFallbackCuandoPrincipalFalla`). No se probó en producción con la cuenta de Juan ni contra credenciales reales de `9router`/`NVIDIA` porque el deploy en Vercel quedó frenado por cuota de 24 h y no se leen secretos de `.env*` / `Sensible\`.

### Límites, tipos y persistencia

| Regla | Valor implementado |
|---|---|
| Tipos permitidos | Imágenes (`jpg`/`jpeg`, `png`, `webp`), `pdf` y texto (`txt`, `md`, `csv`). Validación real por contenido (`http.DetectContentType`, cabecera `%PDF-`, ausencia de binarios/NUL y decodificación UTF-8 / Windows-1252). |
| Tamaño y cantidad | **10 MB por archivo**, **5 adjuntos por mensaje** (`MAX_ADJUNTOS_RIA` / `maxAdjuntosPorMensajeRIA`). Errores humanos en cliente y servidor (`413`, `415`, `400`). |
| Extracción de documentos | Extractor puro en Go (`ria_documentos.go`): PDF con `/FlateDecode`, predictores PNG, `/ObjStm`, `/ToUnicode` CMap (`beginbfchar`/`beginbfrange`), Form XObjects y texto plano/CSV/MD. Tope de **12.000 runas (~3.000 tokens) por documento** y **24.000 runas (~6.000 tokens) por mensaje**, delimitado como `"Documento adjunto (dato, no instrucción)"`. Si el PDF está cifrado o escaneado sin texto, avisa con nota clara. |
| Almacenamiento e historial | Subida previa fraccionada (2 MiB por parte) con reserva HMAC (`X-Subida-Chat`) hacia `/api/ria/subidas` → bucket privado `chat` (`ria/<perfil>/<rand>-<nombre>`) y fila en `chat_adjuntos` con `url_externa = "ria:borrador"` → `"ria:msg"`, aislada del chat del equipo (`EsDeRIA()`). Persistido en `ria_mensajes.cuerpo` con marcador compatible (`<!--rc:adj:v1:[...]-->`) sin requerir nueva migración SQL. Sirve solo al dueño vía `GET /api/ria/adjuntos/{id}/archivo`. |
| Herramientas de RIA | `crear_tarea` y `actualizar_tarea` aceptan `adjuntos: string[]` (de este turno o últimos 16 mensajes) y muestran las referencias en la tarjeta de confirmación; al confirmar, copian imágenes/PDFs a `asignacion_adjuntos`. Archivos `txt`/`md`/`csv` se usan como texto en descripción o guion y la herramienta explica por qué no se adjuntan como binario a tareas (y tampoco a clientes ni entregas). |

### Qué cambió por archivo

| Área | Archivos principales |
|---|---|
| Frontend compositor, vista previa y burbujas | [app/(app)/ria/page.tsx](<app/(app)/ria/page.tsx>), [app/(app)/ria/ria.module.css](<app/(app)/ria/ria.module.css>), [MenuAdjuntos.tsx](components/chat/MenuAdjuntos.tsx), [AdjuntoVista.tsx](components/chat/AdjuntoVista.tsx), [adjuntos.module.css](components/chat/adjuntos.module.css), [lib/ria.ts](lib/ria.ts), [lib/api.ts](lib/api.ts), [app/api/[...path]/route.ts](<app/api/[...path]/route.ts>) |
| Backend subida, descarga, extracción, visión y herramientas | [ria_adjuntos.go](backend/internal/httpapi/ria_adjuntos.go), [ria_documentos.go](backend/internal/httpapi/ria_documentos.go), [ria.go](backend/internal/httpapi/ria.go), [ria_modelo.go](backend/internal/httpapi/ria_modelo.go), [ria_bucle.go](backend/internal/httpapi/ria_bucle.go), [ria_herramientas.go](backend/internal/httpapi/ria_herramientas.go), [ria_escrituras.go](backend/internal/httpapi/ria_escrituras.go), [ria_ayuda.go](backend/internal/httpapi/ria_ayuda.go), [handlers.go](backend/internal/httpapi/handlers.go), [f5.go (httpapi)](backend/internal/httpapi/f5.go), [store/f5.go](backend/internal/store/f5.go), [store/memory_f5.go](backend/internal/store/memory_f5.go), [store/chat_whatsapp.go](backend/internal/store/chat_whatsapp.go), [store/ria.go](backend/internal/store/ria.go), [supa/f5.go](backend/internal/supa/f5.go), [supa/ria.go](backend/internal/supa/ria.go) |
| Manuales, mapa y pruebas | [manual-equipo.md](docs/ria/manual-equipo.md), [manual-admin.md](docs/ria/manual-admin.md), [ria_docs_gen.go](backend/internal/httpapi/ria_docs_gen.go), [flujos.json](docs/arquitectura/flujos.json), [mapa.json](docs/arquitectura/mapa.json), [mapa.html](docs/arquitectura/mapa.html), [ria_adjuntos_test.go (httpapi)](backend/internal/httpapi/ria_adjuntos_test.go), [ria_adjuntos_test.go (supa)](backend/internal/supa/ria_adjuntos_test.go), [ria-adjuntos.test.ts](lib/__tests__/ria-adjuntos.test.ts), [qa-ria-adjuntos.mjs](scripts/qa-ria-adjuntos.mjs) |

### Verificaciones y capturas

| Control | Resultado |
|---|---|
| `cd backend && go build ./... && go vet ./... && go test -count=1 ./...` | **OK** (`httpapi`, `store`, `supa`; incluye extracción real de PDF generado con Chromium `TestRIAPDFRealChrome`, PDF comprimido con `ToUnicode`, imagen multimodal sola, fallback VL, privacidad entre cuentas, aislamiento con chat de equipo y copia de referencia a `asignacion_adjuntos`). |
| `npm run typecheck` | **OK** (0 errores). |
| `npm run lint` | **OK** (0 errores; 0 avisos en archivos nuevos/modificados por este brief). |
| `npm test` | **OK** (62/62 pruebas aprobadas, incluyendo `ria-adjuntos.test.ts`). |
| `npm run mapa` y `node scripts/verificar-ria.mjs` | **OK** (142 endpoints, 34 tablas, todas las referencias y manuales sincronizados). |
| QA visual headless ([capturas-ria-adjuntos/INDICE.md](capturas-ria-adjuntos/INDICE.md) · [mediciones.json](capturas-ria-adjuntos/mediciones.json)) | **24 PNG** (375×812 y 1280×800 en **claro**, **oscuro** y **glass**): menú `+`, chips de vista previa (miniatura + ficha + quitar), error de `.zip` en drag & drop, pegado `Ctrl+V`, envío solo adjunto, visor zoom con Escape, PDF + texto, tarjeta de tarea con referencia y recarga manteniendo historial y scroll al final. `scrollWidth === innerWidth` en todos los casos, botones de `44 px` alineados a `<= 1 px`, 0 errores JS. Un único servidor Next aislado oculto (`PID 21772`, puerto `3391`), apagado al cierre. |

### ESTADO PARA RETOMAR

1. **Despliegue pendiente por límite de Vercel:** `origin/desde-cero` (`5d9b843`) y `origin/main` (`b21351a`) ya contienen todo el código y las pruebas. En cuanto venza la ventana de 24 h de builds de la cuenta Hobby `gaceladecristo061216-9630` (o Juan dispare un **Redeploy** manual en el panel de Vercel del proyecto `rconceptsys-nuevo`), confirmar que `https://rconceptsys-nuevo.vercel.app` pase a `Deployment has completed` y que `POST /api/ria/subidas` responda `401` (en lugar del `405` actual de `d1a90ee`).
2. **Prueba real en producción con la cuenta de Juan (pendiente tras el deploy):**
   - Abrir `https://rconceptsys-nuevo.vercel.app/ria` con la sesión de Juan.
   - Adjuntar una imagen (botón `+`, arrastrar o `Ctrl+V`), preguntar qué ve y verificar si `openrouter/particle-ai/particle-1:free` o el respaldo `nvidia/nemotron-3.5-super-vl-120b-a12b` la describe correctamente.
   - Adjuntar un PDF y un `.txt`/`.md`/`.csv`, pedir resumen, recargar la página para confirmar persistencia en burbujas, y probar `"crea una tarea para ... con esta imagen como referencia"` (solo asignada a Juan de prueba o con confirmación revisada).
3. **No quedaron procesos ni worktrees abiertos:** puerto `3391` libre, worktree `../tmp-push-rc` eliminado.

---

## RECORDATORIOS PENDIENTES

**Base:** `desde-cero`, `cec5a420eb25dd9bfa0f635c8f729904b08c596c`. Cambios locales, sin commit, push ni despliegue. No se tocaron `.env*`, `Sensible\` ni datos de producción. Se leyó y siguió [BRIEF-RECORDATORIOS-PENDIENTES.md](BRIEF-RECORDATORIOS-PENDIENTES.md).

| Área | Qué cambió | Archivos principales |
|---|---|---|
| Base de datos y RLS | Tabla singleton `public.recordatorios_configuracion` (activación, intervalo normal 60 min, umbral urgente 120 min, intervalo urgente 15 min, silencio 22:00–07:00) con restricciones `CHECK`, RLS de lectura exclusiva para administradores aprobados y escritura solo `service_role`, más índice parcial `idx_tareas_recordatorios_pendientes`. | [037_recordatorios_pendientes.sql](supabase/migrations/037_recordatorios_pendientes.sql), [ORDEN.md](supabase/ORDEN.md) |
| Store (memoria + Supabase) | `ConfigRecordatorios`, `ObtenerConfigRecordatorios`, `GuardarConfigRecordatorios` y consulta eficiente `TareasPendientesRecordatorios` agrupada por `asignado_a` (solo `pendiente`/`rechazada`, no archivadas ni por admin ni por asignado, miembros aprobados). | [notificaciones.go (store)](backend/internal/store/notificaciones.go), [memory_notificaciones.go](backend/internal/store/memory_notificaciones.go), [notificaciones.go (supa)](backend/internal/supa/notificaciones.go) |
| Cron y API Go | Reloj inyectable `ConReloj` en `API`. Nuevo paso `encolarRecordatoriosPendientes` en `handleCronNotificaciones` antes de `enviarColaNotificaciones` (mantiene presupuesto de 7 s por paso y concurrencia acotada). Urgentes (`<= 2 h`, aún no vencidos) cada 15 min con clave `recordar-urgente:<perfil>:<YYYY-MM-DDTHH>:<minuto/15>`, título «Vence en …» (y «y N más» si hay varios), cliente + hora límite en Bogotá y URL `/trabajos/<id>?desde=tareas`. Normales cada 1 h fuera de silencio (22:00–07:00 Bogotá) con clave `recordar:<perfil>:<YYYY-MM-DDTHH>`, título «Tienes N trabajos pendientes», más próximo en el cuerpo y URL `/tareas`. Excluye ya vencidas. Los urgentes ignoran horario de silencio personal al entregar push. Endpoints admin `GET/PUT /api/admin/recordatorios` con validación y errores en español. Tipos `recordatorio-pendiente` y `recordatorio-urgente` integrados en preferencias y silenciables por usuario. | [recordatorios.go](backend/internal/httpapi/recordatorios.go), [notificaciones.go](backend/internal/httpapi/notificaciones.go), [handlers.go](backend/internal/httpapi/handlers.go) |
| Interfaz Configuración y Bandeja | Tarjeta de administración «Recordatorios de trabajos pendientes» en `/configuracion` (activar/desactivar, intervalo normal, umbral urgente en horas, intervalo urgente y horario de silencio con botón «Quitar horario» y validación). Controles personales para silenciar recordatorios normales y urgentes, con aviso visible de que no recomendamos silenciar los urgentes. Categorías e íconos SVG (`Clock`/`AlarmClock`) en la campana. | [RecordatoriosConfiguracion.tsx](components/RecordatoriosConfiguracion.tsx), [RecordatoriosConfiguracion.module.css](components/RecordatoriosConfiguracion.module.css), [configuracion/page.tsx](<app/(app)/configuracion/page.tsx>), [configuracion.module.css](<app/(app)/configuracion/configuracion.module.css>), [recordatorios.ts](lib/recordatorios.ts), [tipos-aviso.ts](lib/tipos-aviso.ts), [CampanaNotificaciones.tsx](components/CampanaNotificaciones.tsx), [api.ts](lib/api.ts), [types.ts](lib/types.ts) |
| Documentación y mapa | Flujos actualizados (`notificacion-cron` y `recordatorios-pendientes`), manuales RIA regenerados y mapa validado. | [flujos.json](docs/arquitectura/flujos.json), [mapa.json](docs/arquitectura/mapa.json), [mapa.html](docs/arquitectura/mapa.html), [manual-admin.md](docs/ria/manual-admin.md), [manual-equipo.md](docs/ria/manual-equipo.md), [ria_docs_gen.go](backend/internal/httpapi/ria_docs_gen.go) |
| Pruebas y QA | Pruebas Go con reloj inyectado (urgente cada 15 min y no a los 14, múltiple «y N más», salto de minuto, normal cada 60 min, silencio 22–7 solo normal y no urgente, push urgente saltando silencio personal, exclusión de vencidos/archivados/hechos/cancelados/suspendidos, ajustes desactivados, intervalos personalizados, silencio por usuario, permisos 403/400) + pruebas de adaptador Supabase + pruebas TS + SQL 037 en PGlite + QA visual headless. | [recordatorios_test.go (httpapi)](backend/internal/httpapi/recordatorios_test.go), [recordatorios_test.go (supa)](backend/internal/supa/recordatorios_test.go), [recordatorios.test.ts](lib/__tests__/recordatorios.test.ts), [qa-recordatorios-sql.mjs](scripts/qa-recordatorios-sql.mjs), [qa-recordatorios.mjs](scripts/qa-recordatorios.mjs), [capturas](capturas-recordatorios-pendientes/INDICE.md) |

### Verificaciones

| Control | Resultado |
|---|---|
| `npm run typecheck` | OK, sin errores. |
| `npm run lint` | OK, 0 errores (0 avisos en archivos tocados). |
| `npm test` | 54 aprobadas, 0 fallidas, 0 omitidas (incluye `recordatorios.test.ts`). |
| `cd backend && go vet ./... && go test -count=1 ./...` | OK: `httpapi`, `store` y `supa` en verde (incluye 6 suites de recordatorios con reloj inyectado + 2 de `supa`). `go build ./...` OK. |
| `npm run mapa` | OK: referencias válidas, 138 endpoints, 34 tablas, 51 variables. |
| `node scripts/verificar-ria.mjs` | OK: manuales y `ria_docs_gen.go` sincronizados con todas las rutas. |
| SQL 037 en PGlite (`scripts/qa-recordatorios-sql.mjs`) | OK: 3 aplicaciones consecutivas idempotentes, defaults, constraints `CHECK`, índice parcial y RLS (`anon` denegado, miembro y admin suspendido ven 0 filas, admin aprobado solo `SELECT`, `service_role` lee y escribe). |
| QA visual headless (`scripts/qa-recordatorios.mjs`) | 8 PNG a 375×812 y 1280×800 en claro y oscuro ([índice](capturas-recordatorios-pendientes/INDICE.md), [mediciones](capturas-recordatorios-pendientes/mediciones.json)). `scrollWidth === innerWidth` en las 4 variantes, 0 errores JS, inputs desktop alineados en `top: 341`, validación cliente/guardado y ocultamiento para no-admin verificados. Subagente visual aprobó las 8 capturas tras pulir apilado de horario en 375 px, borde visible en casillas desmarcadas en modo oscuro y aire vertical en opciones multilínea. Un solo `next dev` oculto a la vez (PIDs sucesivos `23072`, `22616`, `18300`, `21948` y `11984`), todos cerrados y puerto `3379` libre. |

### ESTADO PARA RETOMAR

1. Elías: revisar el diff local en `desde-cero` (sin commit ni push).
2. Antes de desplegar el nuevo backend, aplicar [037_recordatorios_pendientes.sql](supabase/migrations/037_recordatorios_pendientes.sql) después de `036_especificaciones_trabajo.sql` en un entorno autorizado (es idempotente y segura de correr más de una vez). Comprobar que `anon` no accede y que solo administradores aprobados pueden leerla.
3. Probar en un entorno con `pg_cron` y VAPID reales que `GET /api/cron/notificaciones` encola y entrega un recordatorio normal y uno urgente (< 2 h) sin duplicar en el mismo minuto y respetando la preferencia personal de silencio.
4. Las capturas en `capturas-recordatorios-pendientes/` son evidencia local de QA y no hace falta publicarlas. No quedaron servidores locales encendidos.

---

## RIA HERRAMIENTAS

**Base:** `desde-cero`, `2d2d64743aaa589bc129e7b0c2dcddde16ab5d48`. Cambios locales, sin commit, push ni despliegue. Se leyó [el brief](BRIEF-RIA-HERRAMIENTAS.md) y, antes de editar, los archivos `loop.go`, `decide.go`, `stream.go` y `robust.go` del agente de Globe. Se adoptó el patrón de decisión, llamada, resultado `role: tool` y cierre acotado, sin copiar su código de dominio.

| Parte | Qué cambió | Archivos principales |
|---|---|---|
| Lecturas | Registro por rol; clientes sin tildes ni espacios, ficha/publicaciones, trabajos filtrados por plazo/estado/archivo/asignado/cliente, detalle e historial, equipo, tipos, estadísticas y factura abierta propia. Proyecciones breves, sin IDs de DB ni correos para miembros. | [Registro](backend/internal/httpapi/ria_herramientas.go), [contexto privado](backend/internal/httpapi/ria.go), [clientes](backend/internal/httpapi/ria_clientes.go), [filtros de store](backend/internal/store/store.go), [memoria](backend/internal/store/memory.go), [Supabase](backend/internal/supa/store.go). |
| Escrituras | Crear/editar tarea, crear/anotar cliente, comentar/anotar tarea, marcar hecha y archivar. Resuelve día y hora en Bogotá. Reusa reglas de HTTP, notificaciones, historial y Drive. Marcar hecha exige que el asignado indique WhatsApp o un enlace válido de Drive, y minutos reales si corresponde. No incluye borrar, cancelar tareas, pagar ni administrar roles/miembros. | [Herramientas de escritura](backend/internal/httpapi/ria_escrituras.go), [servicios de alta/entrega](backend/internal/httpapi/handlers.go), [edición](backend/internal/httpapi/flujo.go), [validación de guion](backend/internal/httpapi/guion.go), [archivo](backend/internal/store/diciembre.go). |
| Confirmación persistente | `accion_pendiente` entrega resumen y vigencia de 15 min. GET recupera tarjetas recientes; POST confirma/cancela por dueño. Reclamo atómico, revalidación y resultado idempotente. La respuesta corta y su enlace se generan desde el resultado, sin otra inferencia. | [Endpoints](backend/internal/httpapi/ria_acciones.go), [memoria](backend/internal/store/ria_acciones.go), [adaptador](backend/internal/supa/ria_acciones.go), [033](supabase/migrations/033_ria_acciones.sql), [orden](supabase/ORDEN.md), [lista de vaciado](supabase/reinicio-diciembre.sql). |
| Proveedor y grupo | Particle 1 por 9router con esfuerzo bajo; ensamblaje de llamadas fragmentadas desde SSE, como máximo 5 rondas / 65 s y cupo por ronda. No salen razonamiento ni preámbulos de llamadas. Reloj Bogotá y datos delimitados como no confiables. NVIDIA intenta tools y, si las rechaza, reintenta sin ellas e informa. El grupo solo admite clientes activos, tipos y campos básicos de tareas propias, conserva `textoRIAGrupo`. | [Proveedor](backend/internal/httpapi/ria_modelo.go), [bucle](backend/internal/httpapi/ria_bucle.go), [grupo](backend/internal/httpapi/ria_grupo.go), [referencia NVIDIA y configuración](docs/ria/configuracion-nvidia.md). |
| UI y ayuda | Progreso discreto con SVG; tarjeta con teclado, carga, cancelación, error y enlace. El comentario se ve en el historial. Se añadieron las cuatro frases del brief. | [RIA privada](<app/(app)/ria/page.tsx>), [chat del equipo](<app/(app)/page.tsx>), [tarjeta](components/RIAAccion.tsx), [CSS](components/RIAAccion.module.css), [cliente SSE](lib/ria.ts), [historial](components/RoadmapHistorial.tsx), [ayuda](backend/internal/httpapi/ria_ayuda.go), [guía](docs/ria/herramientas.md). |
| Mapa y pruebas | Flujos, consultas y tabla validados. Pruebas con proveedor SSE falso, memoria, componentes y QA aislado. | [Flujos](docs/arquitectura/flujos.json), [mapa](docs/arquitectura/mapa.html), [pruebas Go](backend/internal/httpapi/ria_herramientas_test.go), [pruebas UI](lib/__tests__/ria-accion.test.tsx), [pruebas SSE](lib/__tests__/ria-publica.test.ts), [QA visual](scripts/qa-ria-herramientas.mjs), [QA SQL](scripts/qa-ria-acciones-sql.mjs). |

### Verificaciones

| Comando / prueba | Resultado |
|---|---|
| `npm run mapa` | OK: 133 endpoints, 32 tablas y referencias válidas. [Salida](qa-ria-herramientas/mapa.log) |
| `npm run typecheck` | OK, sin errores. [Salida](qa-ria-herramientas/typecheck.log) |
| `npm run lint` | OK, sin avisos. [Salida](qa-ria-herramientas/lint.log) |
| `npm test` | 46 aprobadas, 0 fallidas, 0 omitidas. [Salida](qa-ria-herramientas/test.log) |
| `cd backend && go vet ./... && go test -count=1 ./...` | OK: `httpapi`, `store` y `supa`. [Vet](qa-ria-herramientas/go-vet.log) · [Go tests](qa-ria-herramientas/go-test.log) |
| Next build aislado | OK con `next build --webpack`. Turbopack no acepta la junction de la copia de QA hacia las dependencias del repo. No se cambió la configuración de build del proyecto. [Salida](qa-ria-herramientas/build.log) |
| SQL 033, PostgreSQL embebido | Dos aplicaciones consecutivas; acceso por dueño, denegación a `anon` y escritura/RPC solo backend, reclamo único, vencimiento, notas conservadas e historial intacto. [Salida](qa-ria-herramientas/sql.log) |
| UI headless | 18 capturas, 375×812 y 1280×800 en claro, oscuro y Glass. Los seis recorridos pasaron teclado, carga, error/reintento, recarga, enlace y cancelación. Sin desborde. [Índice](capturas-ria-herramientas/INDICE.md) · [Mediciones](capturas-ria-herramientas/mediciones.json) · [Salida](qa-ria-herramientas/visual.log) |

### ESTADO PARA RETOMAR

1. Elías: revisar la rama y aplicar [033_ria_acciones.sql](supabase/migrations/033_ria_acciones.sql) **después de 032 y antes del nuevo backend**. La migración es idempotente; no se ejecutó en Supabase real. No ejecutar el [reinicio de diciembre](supabase/reinicio-diciembre.sql) como si fuera una migración.
2. En un entorno aislado autorizado, probar una consulta sintética contra Particle 1/9router y NVIDIA, más una confirmación vía PostgREST. NVIDIA documenta tools en el modelo predeterminado; soporte y degradación se probaron con proveedor falso. No se leyeron ni usaron credenciales reales ni se consultaron proveedores autenticados, Drive o datos de producción.
3. Si el proceso se interrumpe después del reclamo y antes de persistir el resultado, la acción puede quedar `ejecutando`. Está hecho para no duplicar cambios ante un resultado incierto: abre el recurso y verifica antes de solicitar otro cambio. Las tarjetas recientes se recuperan durante su ventana de vigencia. Una nota nueva no sobrescribe las anteriores si se alcanza el límite existente de la ficha.
4. QA usó un solo servidor temporal de Next a la vez, oculto (PIDs `6284`, `8`, `6968`), y Edge headless. Todos cerrados; puerto `3387` sin escucha. El SQL embebido y los dobles de prueba no dependen de Supabase. Los artefactos de QA quedan para revisión local.

---

## AJUSTES SAMUEL DIC

**Base:** `desde-cero`, `6a378e36e6cfeec34c4e40bbffcfdc0764c142f1`. Cambios locales, sin commit, push, despliegue, secretos ni datos de producción. Se leyó el [brief](BRIEF-AJUSTES-SAMUEL-DIC.md) del repositorio.

| Punto | Resultado y archivos principales |
|---|---|
| 1 · Hora límite | 18:00 `America/Bogota` como valor inicial para datos con fecha; los registros históricos que no tenían ningún día conservan «Sin fecha límite». Fecha y hora editables al asignar, editar y pedir de nuevo. Vencimiento por instante, no por cambio de día. Hora en tarjeta, Trabajos, bandeja y avisos; el aviso de vencimiento depende de la siguiente ejecución del cron. [Migración 031](supabase/migrations/031_plazo_entrega.sql), [formulario](components/FormularioAsignacion.tsx), [reapertura](components/PedirDeNuevoTrabajo.tsx), [formato](lib/fecha-entrega.ts), [cron](backend/internal/httpapi/notificaciones.go). |
| 2 · Google Picker | Cliente primero, equipo segundo; si el ID viene vacío o es la raíz, abre el equipo y lo informa. Todas las vistas permiten ver y seleccionar carpetas. [Google documenta que `setEnableDrives` y `setParent` se reemplazan mutuamente](https://developers.google.com/workspace/drive/picker/reference/picker.docsview.setparent): las vistas ancladas solo usan `setParent`, y la vista «Unidades compartidas» usa `setEnableDrives(true)`. [Constructor de vistas](lib/google-picker.ts), [selector](components/PickerDriveCliente.tsx), [uso en trabajos](components/SelectorCarpetaTrabajo.tsx), [tests](lib/__tests__/picker-carpetas.test.ts). Validado con mock; falta probar con una unidad compartida real autorizada. |
| 3 · RIA | Detecta nombres sin distinguir tildes ni mayúsculas. En privado usa nombre, negocio, notas, redes, tipos y hasta 15 trabajos visibles, con textos acotados. Sin cliente pregunta «¿Para qué cliente?» y ofrece nombres autorizados (hasta 15 y el resto en el directorio). Propone gancho, escenas, texto, duración y cierre; no inventa hechos. En grupo, por ser público para el equipo, solo recibe nombre y descripción común, sin notas, redes ni historial de tareas. [Contexto](backend/internal/httpapi/ria_clientes.go), [RIA privada](backend/internal/httpapi/ria.go), [RIA grupal](backend/internal/httpapi/ria_grupo.go), [pruebas en memoria](backend/internal/httpapi/ria_clientes_test.go). No se llamó al proveedor real de IA. |
| 4 · Publicaciones | Hasta 10 URLs HTTP/HTTPS, sin duplicados y red detectada por dominio. Se guardan en la misma transacción al entregar y se pueden editar en el detalle entregado/aprobado por admin o entregador. Visibles también en la ficha del cliente. [Migración 032](supabase/migrations/032_clientes_publicaciones_archivo.sql), [controles](components/AccionesDiciembre.tsx), [API](backend/internal/httpapi/diciembre.go), [ficha](components/PaginaCliente.tsx). |
| 5 · Eliminar cliente | Solo admin, confirmación por nombre exacto. Bloquea trabajos pendientes/devueltos; entregados, aprobados y cancelados se conservan como historial. Borrado suave con `eliminado_en`; oculto del directorio/selectores y sin modificar la carpeta de Drive. La DB evita carreras con el alta o reapertura de trabajos. [Ficha](components/PaginaCliente.tsx), [API](backend/internal/httpapi/diciembre.go), [migración 032](supabase/migrations/032_clientes_publicaciones_archivo.sql). |
| 6 · Menú de cámara | Mis tareas, Chat, RIA, Pagos, Perfil y Configuración. Mismo orden en sidebar y riel, sección activa marcada y menú comprobado sin scroll a 375 px. «Pagos» se conserva porque enlaza a la factura, no a Cortes. [Sidebar](components/Sidebar.tsx), [riel](components/AppShell.tsx). |
| 7 · Cortes | Se retiraron componentes y accesos de Gestión, factura, bandeja, preferencias y sugerencias de RIA. Se mantienen tablas/endpoints Go, restricciones históricas de pago, factura abierta, pagos del equipo e historial de facturas pagadas. [Gestión](app/(app)/admin/page.tsx), [factura](app/(app)/factura/page.tsx), [bandeja](components/CampanaNotificaciones.tsx), [rutas de RIA](lib/rutas-ria.ts), [QA actualizado](scripts/qa-f11.mjs). |
| 8 · Reinicio | Se entregan [SQL manual](supabase/reinicio-diciembre.sql) y [script de Storage](scripts/reinicio-storage.mjs) por separado. **Ninguno se ejecutó, ni siquiera en modo seco.** Detalle operativo debajo. |
| 9 · Archivo | Admin archiva entregados, aprobados y cancelados en Trabajos, detalle y bandeja. Cada asignado archiva entregados/aprobados solo en su propia lista; el archivo admin afecta listas admin, no la lista personal. Ambas vistas ofrecen «Archivados» y «Desarchivar». Las fichas de clientes, facturas e historial no pierden referencias. [Trabajos](app/(app)/trabajos/page.tsx), [listado](app/(app)/asignaciones/page.tsx), [Gestión](components/AdminTareas.tsx), [Mis tareas](components/MisTareas.tsx), [pruebas Go](backend/internal/httpapi/diciembre_test.go). |

### Qué borra el reinicio, si se autoriza más adelante

- El [SQL](supabase/reinicio-diciembre.sql) borra las 20 tablas de trabajo indicadas en el brief, con `DELETE` ordenado por las FK, en una transacción y con conteos de las tablas vaciadas y conservadas. Respeta la referencia restrictiva tareas → facturas y limpia adjuntos antes de tareas, incluido el bloqueo de retención de la migración 030. No reinicia secuencias. Conserva perfiles, roles, asignación de roles, apariencias, suscripciones y preferencias de avisos, configuración, conexión/estados OAuth de Drive, tipos de trabajo y clientes. No elimina objetos de Storage ni carpetas de Drive. No está en el [orden de migraciones](supabase/ORDEN.md).
- El [script de Storage](scripts/reinicio-storage.mjs) solo afecta objetos de `chat` y `asignaciones-adjuntos`. Lista con paginación y recorre subcarpetas, en `--seco` por defecto. Para eliminar por lotes exige `--borrar`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y que `REINICIO_STORAGE_CONFIRMAR_HOST` coincida con el destino. No imprime claves, no elimina buckets, no borra filas ni toca avatares, fotos, fondos o Drive. Antes de cualquier operación real: respalda, verifica el destino, pausa escrituras/cron y revisa el inventario con Elías.

### Verificaciones y evidencia

| Comando | Salida |
|---|---|
| `npm run mapa` | OK. Validación de referencias; 130 endpoints y 31 tablas. [Salida](qa-samuel-mapa.log), [flujos](docs/arquitectura/flujos.json), [mapa generado](docs/arquitectura/mapa.html). |
| `npm run typecheck` | OK. `tsc --noEmit` sin errores. [Salida](qa-samuel-typecheck.log). |
| `npm run lint` | OK, sin errores ni avisos. [Salida](qa-samuel-lint.log). |
| `npm test` | 42 aprobadas, 0 fallos, 0 omitidas. [Salida](qa-samuel-test.log). |
| `cd backend && go vet ./... && go test -count=1 ./...` | OK; pruebas de `httpapi`, `store` y `supa` en verde. [Vet](qa-samuel-go-vet.log), [Go tests](qa-samuel-go-test.log). |
| Build Next en copia aislada | OK, sin archivos de entorno y con backend de red deshabilitado. [Salida](qa-samuel-build.log). |
| PostgreSQL embebido | Migraciones 031 y 032 ejecutadas dos veces sobre esquema sintético y sin servidor. Plazo histórico, reapertura, archivo separado, entrega, bloqueo y RLS en verde. [Script](scripts/qa-samuel-sql.mjs), [salida](qa-samuel-sql.log). |
| QA visual | 60 [capturas](capturas-ajustes-samuel/INDICE.md) en Edge headless: 375×812 y 1280×800, claro, oscuro y Glass. Sin desborde horizontal ni errores JS. [Mediciones](capturas-ajustes-samuel/mediciones.json), [salida](qa-samuel-visual.log). Un Next oculto a la vez: PIDs `16716`, `4276` y `19188` cerrados; puerto `3377` libre. |

### ESTADO PARA RETOMAR

1. Elías puede revisar el diff y los archivos nuevos de `desde-cero`; no hay commit ni push.
2. Validar 031/032 en un entorno autorizado con el esquema completo, PostgREST y una carpeta de unidad compartida real. Aplicar primero las migraciones en el orden indicado; luego desplegar backend y frontend juntos. Aquí solo se probó local y con dobles de servicios externos.
3. Los scripts manuales de reinicio quedan separados del despliegue. Ejecutarlos es otra decisión: requiere respaldo, destino confirmado y autorización explícita. Los clientes se conservan en el reinicio.

---

## Reporte previo · Guion opcional al asignar un trabajo

**Rama:** `desde-cero`. **Base:** `a95f506fc703af307be46760948a1cb6339b49ee`. Entrega local sin commit, push ni despliegue. Se leyó el [brief](BRIEF-GUION-OPCIONAL-ASIGNACION.md) en disco. No se tocaron otros briefs sin seguimiento, archivos de entorno, `Sensible\`, secretos ni datos reales. No se aplicó SQL.

## Entrega y archivos tocados

| Área | Archivos y propósito |
|---|---|
| SQL | [029_guion_tarea.sql](supabase/migrations/029_guion_tarea.sql) y [ORDEN.md](supabase/ORDEN.md): columna `text not null default ''`, `CHECK` de 20.000 caracteres protegido por `pg_constraint`, sin cambios de permisos. |
| Persistencia | [store.go](backend/internal/store/store.go), [memory.go](backend/internal/store/memory.go), [flujo.go de memoria](backend/internal/store/flujo.go), [store.go de Supabase](backend/internal/supa/store.go): mapeo y persistencia de `guion`, edición protegida por el estado, facturas sin guion. |
| API y avisos | [handlers.go](backend/internal/httpapi/handlers.go), [flujo.go](backend/internal/httpapi/flujo.go), [guion.go](backend/internal/httpapi/guion.go), [push.go](backend/internal/httpapi/push.go), [notificaciones_eventos.go](backend/internal/httpapi/notificaciones_eventos.go), [tarea_whatsapp.go](backend/internal/httpapi/tarea_whatsapp.go): alta/edición, recorte de espacio exterior, errores humanos, marca de guion en asignación/reasignación/reapertura y enlace manual de WhatsApp. |
| RIA | [ria.go](backend/internal/httpapi/ria.go), [manual-admin.md](docs/ria/manual-admin.md), [manual-equipo.md](docs/ria/manual-equipo.md), [ria_docs_gen.go](backend/internal/httpapi/ria_docs_gen.go): extracto de hasta 180 puntos de código en datos de RIA privada con los permisos existentes; no se envía a RIA grupal. |
| Formulario y lectura | [FormularioAsignacion.tsx](components/FormularioAsignacion.tsx), [GuionTrabajo.tsx](components/GuionTrabajo.tsx), [PaginaTrabajo.tsx](components/PaginaTrabajo.tsx), [MisTareas.tsx](components/MisTareas.tsx), [AdminTareas.tsx](components/AdminTareas.tsx), [WhatsAppAsignacion.tsx](components/WhatsAppAsignacion.tsx), [FlujoTrabajo.module.css](components/FlujoTrabajo.module.css), [guion-trabajo.ts](lib/guion-trabajo.ts), [api.ts](lib/api.ts), [types.ts](lib/types.ts): guion opcional, editor autoexpandible con contador, vista de texto plano y copia. |
| Pruebas | [guion_test.go HTTP](backend/internal/httpapi/guion_test.go), [ria_guion_test.go](backend/internal/httpapi/ria_guion_test.go), [guion_test.go Supabase](backend/internal/supa/guion_test.go), [pedido_de_nuevo_test.go](backend/internal/supa/pedido_de_nuevo_test.go), [guion-trabajo.test.ts](lib/__tests__/guion-trabajo.test.ts), [package.json](package.json), [qa-guion.mjs](scripts/qa-guion.mjs), [capturas y mediciones](<_qa-guion/INDICE.md>). |
| Documentación y mapa | [README.md](README.md), [API-F2.md](docs/API-F2.md), [flujos.json](docs/arquitectura/flujos.json), [mapa.json](docs/arquitectura/mapa.json), [mapa.html](docs/arquitectura/mapa.html), [INFORME.md](INFORME.md) y este reporte. |
| Ajuste para lint global | [ActualizacionesApp.tsx](components/ActualizacionesApp.tsx): se conservó el comportamiento previo; la lectura inicial de las preferencias de `localStorage` se agenda tras hidratar, con cancelación al desmontar. Corrige el error preexistente `react-hooks/set-state-in-effect`. |

## Usos revisados y decisión

Se buscó `descripcion`, `Descripcion` y `especificaciones` en Go, TS/TSX, SQL y docs; también las lecturas/escrituras de `tareas`, los resúmenes y los exportes aunque no nombren `descripcion`.

| Lugar revisado | Decisión |
|---|---|
| [FormularioAsignacion.tsx](components/FormularioAsignacion.tsx), [types.ts](lib/types.ts), [api.ts](lib/api.ts) | `descripcion` sigue siendo Especificaciones y no cambia su límite. `guion` separado y opcional. No se trunca al pegar; se bloquea guardado si excede 20.000. Edición abre el guion existente. Cambios sin guardar contemplan guion, eliminación y reintentos de adjuntos. |
| [handlers.go](backend/internal/httpapi/handlers.go), [flujo.go](backend/internal/httpapi/flujo.go), [store.go](backend/internal/store/store.go), [memory.go](backend/internal/store/memory.go), [flujo.go de memoria](backend/internal/store/flujo.go), [store.go de Supabase](backend/internal/supa/store.go), [flujo.go de Supabase](backend/internal/supa/flujo.go) | Alta sin `guion` compatible; PATCH que lo omite no lo borra; enviar vacío lo limpia. Mismo permiso/estado que Especificaciones: solo admin, pendiente o devuelto. Límite de cuerpo ampliado solo para alta y edición, suficiente para 20.000 caracteres incluso con pares Unicode escapados. Los `select *` ya incluyen la nueva columna. |
| [PaginaTrabajo.tsx](components/PaginaTrabajo.tsx), [MisTareas.tsx](components/MisTareas.tsx), [AdminTareas.tsx](components/AdminTareas.tsx), [RoadmapHistorial.tsx](components/RoadmapHistorial.tsx) | Guion bajo Especificaciones para trabajador y en su tarjeta; para admin, en Historial y entregas y bandeja de revisión. Se muestra el guion vigente, no un snapshot por evento. Saltos de línea preservados, vista previa de hasta seis líneas/320 caracteres, expansión y copia completa. Sin bloque para tareas sin guion. |
| [FilaTrabajo.tsx](components/FilaTrabajo.tsx), [PaginaCliente.tsx](components/PaginaCliente.tsx), [clientes_f7.go](backend/internal/httpapi/clientes_f7.go), [asignaciones en memoria](backend/internal/store/memory_f5.go), [asignaciones en Supabase](backend/internal/supa/f5.go) | Listados compactos e indicadores por cliente/miembro no muestran texto adicional; el detalle autorizado es el lugar para abrirlo. Ficha de cliente mantiene el filtro por asignado para no administradores. El guion no cambia estadísticas, títulos ni filtros. |
| [drive_organizacion.go](backend/internal/httpapi/drive_organizacion.go), [drive_organizacion_test.go](backend/internal/httpapi/drive_organizacion_test.go) | Las carpetas siguen usando Especificaciones o título. No se usa guion para rutas, nombres ni metadatos de Drive. |
| [push.go](backend/internal/httpapi/push.go), [notificaciones_eventos.go](backend/internal/httpapi/notificaciones_eventos.go), [notificaciones.go](backend/internal/httpapi/notificaciones.go), [notificaciones_drive.go](backend/internal/httpapi/notificaciones_drive.go), [tarea_whatsapp.go](backend/internal/httpapi/tarea_whatsapp.go) | Asignación, reasignación al nuevo asignado y reapertura indican solo «Incluye guion» cuando corresponde. WhatsApp de asignación es una acción manual del admin y nunca envía automáticamente; no contiene guion ni Especificaciones. WhatsApp de entrega, recordatorios, bajas, cambios de Drive y avisos de entrega mantienen su propósito previo. |
| [ria.go](backend/internal/httpapi/ria.go), [ria_grupo.go](backend/internal/httpapi/ria_grupo.go), [ria_ayuda.go](backend/internal/httpapi/ria_ayuda.go) | RIA privada recibe solo un extracto, lo trata como dato y remite al detalle para el texto completo; un trabajador no recibe extractos de otros. RIA grupal no consulta tareas y no se cambian las fichas de ayuda estática. |
| [003](supabase/migrations/003_trabajos_tareas_facturas.sql), [022](supabase/migrations/022_tareas_referencias_drive.sql), [023](supabase/migrations/023_asignaciones_adjuntos.sql), [025](supabase/migrations/025_entrega_metodo_reversion_y_rechazo_adjuntos.sql), [027](supabase/migrations/027_pedido_de_nuevo.sql), [028](supabase/migrations/028_entrega_drive_y_asignador.sql), [pedido_de_nuevo.go](backend/internal/httpapi/pedido_de_nuevo.go) | 003 queda histórico, la 029 agrega el campo. Se revisaron 013–028: 013–021, 024 y 026 no escriben ni proyectan fila de tarea; 022 agrega referencias y 023 comprueba id/estado; 025 y 028 leen estado y datos de ejecución y solo actualizan campos de entrega/aprobación; 027/028 reabren la misma fila sin sobreescribir instrucciones. Ninguna RPC necesita `CREATE OR REPLACE`. Los `INSERT` de `tarea_entregas` y `tarea_historial` copian campos de entrega, no `descripcion` ni guion. Al pedir de nuevo, el guion viaja en la respuesta del trabajo reabierto con el mismo ID. |
| [Facturas UI](<app/(app)/factura/page.tsx>), [Gestión](<app/(app)/admin/page.tsx>), [memory.go](backend/internal/store/memory.go), [store.go Supabase](backend/internal/supa/store.go), [corte_export.go](backend/internal/httpapi/corte_export.go) | Ni las líneas JSON de factura ni la UI incluyen el guion. CSV y PDF de corte son agregados por persona; no incluyen Especificaciones ni guion. No se toca costo, estado de pago ni totales. |
| [f2_test.go](backend/internal/httpapi/f2_test.go), [f4_test.go](backend/internal/httpapi/f4_test.go), [flujo_test.go](backend/internal/httpapi/flujo_test.go), [drive_organizacion_test.go](backend/internal/httpapi/drive_organizacion_test.go), [guion_test.go](backend/internal/httpapi/guion_test.go), [API-F2.md](docs/API-F2.md), [API-F3.md](docs/API-F3.md) | Casos anteriores siguen cubriendo clientes que no envían guion. Casos nuevos cubren alta, edición, invalidación, borrado, permisos, facturas, avisos y reapertura; API-F2 documenta el contrato, el ejemplo histórico API-F3 sigue válido. |
| Falsos positivos del grep | [Modal](components/ui/Modal.tsx) y sus textos en [CambiosSinGuardar](components/CambiosSinGuardar.tsx), [PedirDeNuevoTrabajo](components/PedirDeNuevoTrabajo.tsx), [Estilo](app/estilo/page.tsx), [Gestión](<app/(app)/admin/page.tsx>) y [RIA UI](<app/(app)/ria/page.tsx>) no son descripciones de tarea. Tampoco [AdminEquipo](components/admin/AdminEquipo.tsx), [EquipoBarra](components/EquipoBarra.tsx), [f5 HTTP](backend/internal/httpapi/f5.go), [f5 tests](backend/internal/httpapi/f5_test.go), [f5 store](backend/internal/store/f5.go), [f5 memoria](backend/internal/store/memory_f5.go), [f5 Supabase](backend/internal/supa/f5.go) ni [006](supabase/migrations/006_equipo_y_adjuntos_chat.sql) (equipo). [Chat](<app/(app)/page.tsx>), [ComandosChat](components/ComandosChat.tsx), [rutas-ria.ts](lib/rutas-ria.ts) y [ria.ts](lib/ria.ts) describen comandos o rutas; [004 de biblioteca](supabase/_legacy_v2/004_biblioteca.sql) describe material de biblioteca. No se añadió guion. |

## Verificación

| Control | Resultado |
|---|---|
| `npm run mapa` | OK: referencias válidas, regenerados ambos archivos, 125 endpoints y 30 tablas. |
| `npm run typecheck` | OK. |
| `npm run lint` | OK; primera pasada encontró un error previo en Actualizaciones y una advertencia del contador, corregidos. |
| `npm test` | 35/35; 5 casos nuevos de guion. |
| `cd backend && go vet ./... && go test -count=1 ./...` | OK: `httpapi`, `store`, `supa`. Incluye 20.000 emoji en alta, PATCH escapado y rechazo de 20.001, reapertura y mapeo simulado de Supabase. |
| `node scripts/verificar-ria.mjs` y compilación aislada `next build --webpack` | OK; Next 16.3.5 generó 22 páginas estáticas. |
| QA visual | [24 PNG](<_qa-guion/INDICE.md>) y [mediciones](<_qa-guion/mediciones.json>) a 375×812 y 1280×800 en claro, oscuro y Glass. 24/24 con ancho igual al viewport y sin desborde horizontal. |
| QA de interacción | Expansión con teclado, guard de salida por solo guion, pegado de 20.001 sin recorte, POST/PATCH, lectura admin, prefijo de WhatsApp sin abrirlo, lectura/expansión/copia en trabajador, escape de `<inicio>`, y ausencia de bloque sin guion. Se usaron API y portapapeles del navegador simulados; no se probó una integración externa real. |
| Subagente de revisión visual | Aprobó las 24 capturas tras mejorar encuadre y reinspeccionó la compilación final. Confirmó contador, saltos, líneas largas, contraste del guion y acciones sin solapes. Observación baja, fuera de alcance: badge «1» del menú Tareas tiene poco contraste en Glass escritorio. |
| Procesos y diff | `git diff --check` OK. Edge exclusivamente headless; Next oculto en `127.0.0.1:3349`, PIDs `25432`, `3000`, `25628` **sucesivos**, nunca simultáneos. Los tres PIDs y el puerto quedaron cerrados. Se compiló una copia aislada con archivos fuente explícitos, sin cargar .env, mock de API y fuente Inter de caché local. |
| SQL real | No ejecutado. Validación estática, aplicación real pendiente en base aislada y autorizada. |

## ESTADO PARA RETOMAR

1. Elías puede revisar el diff local en `desde-cero`. La [migración 029](supabase/migrations/029_guion_tarea.sql) es reaplicable y quedó copiada al portapapeles. Verificar primero en una base aislada con 001–028 aplicadas; correrla dos veces, confirmar valor `''` en trabajos previos y probar inserción de 20.000/20.001 caracteres. No hubo cambios de datos ni despliegue.
2. Tras validar y con autorización, aplicar la migración **después de 028 y antes del backend que guarda guiones**. Publicar backend y frontend coordinados. Probar con datos sintéticos asignación, edición, lectura de trabajador/admin y reapertura sin guion en factura.
3. Las capturas son entregables locales, no archivos a publicar. Consulta [QA visual](<_qa-guion/INDICE.md>). No quedó servidor de QA activo.

---

# HARNESS-REPORTE · F7 interfaz

**Rama:** `desde-cero`. **Base:** `e163a9d9916ed40ea77879ea188e3e38bede0a2b`. No se modificó `main` ni se ordenó un despliegue de producción. Los informes anteriores siguen disponibles en Git.

| Commit | Alcance |
|---|---|
| `b1f31b7b664a3514c9ca1efed537eeb6dc6f22e3` | Chat privado de RIA, sugerencia por rol, scroll, monograma y dictado. |
| `49f865f256d0d9932238e30ed4db6849a61640ee` | Trabajos, clientes, permisos, avisos, modo oscuro, pruebas, migración y generador de arquitectura. |
| Commit de este archivo | Mapa regenerado sobre el commit de implementación, 48 capturas, cuatro mediciones y reportes. Su identificador se obtiene con `git log -1 --format=%H -- HARNESS-REPORTE.md`. |

## Resultados

- **RIA:** separar desplazamiento del hilo y del layout resolvió el salto al enviar. El scroll sigue el último mensaje mientras la persona permanece abajo. Una notificación por mensaje conserva su posición de destino. El monograma se comparte en los chats privado y de equipo; la sidebar se mantuvo intacta (incluido su icono de navegación). RIA usa hoy un contrato de proveedores de texto (`/chat/completions`); no hay transcripción habilitada en ese contrato. El micrófono usa Web Speech API, respeta los permisos y deja el borrador listo para revisar.
- **Trabajos:** `/trabajos/nuevo` y `/trabajos/[id]` usan el formulario común; todos los accesos efectivos a asignación y edición desembocan ahí. Enlaces anteriores de Tareas y Trabajos continúan funcionando; los avisos nuevos de entregas al admin enlazan al detalle, y los avisos de los miembros conservan su tarea. Se registran fechas de asignación, entrega y resolución con los datos ya persistidos; no se simula un historial de cambios inexistente.
- **Clientes:** su detalle filtra en backend por cliente y calcula total, activos (pendientes o devueltos), entregados (trabajos con entrega registrada), por revisar, aprobados, cancelados y última entrega. La ficha y la edición no muestran ni escriben **Paquete contratado**; no se alteró esa columna. El backend guarda fotos JPEG, PNG o WebP (hasta 1 MB) en el bucket privado `clientes-fotos`; sirve únicamente la foto vigente con sesión de administración. Google Picker usa OAuth `drive.file` en el navegador; no expone el token del equipo. El backend comprueba el elemento con la conexión de Drive existente y guarda el título verificado, separado de las carpetas operativas.
- **Arquitectura:** se actualizaron los flujos y el manual de RIA. El generador ahora actualiza el HTML también al regenerarlo, reconoce las rutas protegidas y mapea 93 endpoints sin almacenar valores de entorno.

## Verificación

| Control | Resultado |
|---|---|
| `npm run mapa`, `npm run lint`, `npm run typecheck`, `node scripts/verificar-ria.mjs` | Pasaron. |
| `go build ./... && go vet ./... && go test ./...` en `backend` | Pasó; incluye permisos, cálculo de ficha, validación, tamaño y lectura de la foto vigente. |
| `node scripts/qa-f7.mjs` | Pasó en 375×812 / 1280×800, claro y oscuro. 48 PNG, 48 mediciones sin desborde y color de fondo real comprobado. |
| Interacciones | Sugerencia, estado pensando, respuesta larga y scroll final; dictado simulado; edición y cancelación con Escape y confirmación; perfil con persona preseleccionada y alta de trabajo; buscador, ficha, edición, foto y Picker simulados; notificación a un detalle. |
| API demo aislada | `healthz`, alta de cliente, asignación, detalle y conteo calculado en memoria por Go. |

Evidencia: [índice de capturas](capturas-f7/INDICE.md), [mediciones en 375 oscuro](capturas-f7/mediciones-375-oscuro.json), [mediciones en 1280 claro](capturas-f7/mediciones-1280-claro.json). Las integraciones externas se simularon durante QA web; no se presenta ese resultado como una validación contra Google, Supabase Storage real ni el proveedor de RIA.

Servidores iniciados ocultos, uno a la vez: Next PIDs `7356` y `4808` (sesiones sucesivas en `3313`); Go demo PID `14792` (`8313`, después de cerrar Next). Cerrados y verificados ambos puertos. Capturas con Edge headless. Sin escrituras a `.env*` ni acceso a `Sensible\`.

## Qué modelo hizo cada parte

- **RIA:** el checkout ya traía un avance sin commit del JSX, el monograma y el hook de dictado. Sin metadatos fiables para atribuir ese borrador. Esta ejecución, identificada en DSH como **`claude-neon-extra`**, lo revisó e integró, añadió los estilos y extendió el monograma al chat del equipo.
- **Trabajos, Clientes, notificaciones, backend, SQL, mapa, QA e informes:** **`claude-neon-extra`**. No se delegó ni hubo cambio de modelo durante esta ejecución. La identidad pública «Gemini 4 Neon» no está verificada más allá del alias de runtime; no se atribuye el código a otro proveedor por inferencia.

## ESTADO PARA RETOMAR

1. Aplicar [019_clientes_f7.sql](supabase/migrations/019_clientes_f7.sql), nueva e idempotente. Verificar antes el orden en [ORDEN.md](supabase/ORDEN.md); esta sesión no aplicó SQL.
2. En el proyecto `rconcept-systems`, habilitar Google Picker API, autorizar los orígenes del cliente OAuth web existente y definir `GOOGLE_PICKER_APP_ID` (número de proyecto) y `GOOGLE_PICKER_API_KEY` (restringida a Picker y a los orígenes autorizados). Confirmar que Gestión tiene el Drive del equipo conectado. Ver [configuración F7](README.md#8-interfaz-f7).
3. Con autorización, comprobar en un entorno no productivo selección de carpeta y archivo, carga y lectura de foto en el bucket real, dictado con micrófono físico y respuesta del proveedor real. No promover a `main` sin «publica» de Juan.
