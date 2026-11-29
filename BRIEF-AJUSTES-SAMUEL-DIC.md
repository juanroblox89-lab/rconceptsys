# BRIEF: Ajustes de Samuel tras probar en vivo (28 nov) — arranque de diciembre

**Reglas duras:**
- Trabajar en la rama `desde-cero`. Sin commit ni push (Elías revisa y publica).
- No tocar `.env*`, `Sensible\`, secretos ni **datos de producción**. Nada de SQL contra Supabase real: solo archivos.
- Máximo 1 servidor local de QA. Sin force-push, reset ni stash.
- Cada cambio de flujos, endpoints, tablas o `archivo:función` → actualizar `docs/arquitectura/flujos.json` y correr `npm run mapa`.
- Verificación final obligatoria: `npm run mapa`, `npm run typecheck`, `npm run lint`, `npm test`, `cd backend && go vet ./... && go test -count=1 ./...`.
- UI: compact-ui, móvil primero (375 px) y 1280 px, claro/oscuro/Glass. Textos en español neutro con tú. Lo destructivo pide confirmación.
- Reporte en `HARNESS-REPORTE.md`: qué cambió por punto, archivos, salida de las verificaciones, capturas (`capturas-ajustes-samuel/`) y "ESTADO PARA RETOMAR".

## 1. Hora máxima de entrega en todos los trabajos
- Hoy el trabajo tiene solo fecha de entrega. Agregar **hora límite** (por defecto 6:00 p. m., hora `America/Bogota`), editable al asignar (`components/FormularioAsignacion.tsx`), al editar el trabajo (`app/(app)/trabajos/[id]`) y en «Pedir de nuevo».
- Migración nueva numerada e idempotente en `supabase/migrations/` (siguiente número libre) + anotarla en `supabase/ORDEN.md`. Preferible convertir/añadir un `timestamptz` de entrega sin romper los datos existentes (los viejos toman 18:00 Bogotá).
- Backend Go (`backend/internal/...` store memoria + supa) y tipos (`lib/types.ts`, `lib/api.ts`).
- Mostrarla en la card de tarea, en Trabajos y en la Bandeja: «Entrega hoy a las 6:00 p. m.», «Mañana 10:00 a. m.». Vencido = pasada la hora, no solo el día. Ajustar avisos y notificaciones de vencimiento.

## 2. Drive: no aparece la carpeta base (toca buscarla)
- Samuel abre el selector de carpeta (`components/PickerDriveCliente.tsx`, `components/SelectorCarpetaTrabajo.tsx`) y la carpeta base del cliente/equipo **no aparece**: tiene que buscarla a mano.
- Reproducir leyendo el código y la doc de Google Picker. Revisar: `setParent` con carpetas de unidades compartidas (`setEnableDrives(true)` en **todas** las vistas, `setIncludeFolders(true)`, `setSelectFolderEnabled(true)`), el orden de las vistas (la primera debe ser la carpeta del cliente y luego «Carpeta del equipo»), y el caso en que `carpeta_id` está vacío o es igual a `raiz_id`.
- Resultado esperado: al abrir el selector se ve de entrada la carpeta del cliente (y la del equipo como segunda pestaña) con sus subcarpetas, sin buscar. Si el cliente no tiene carpeta, abrir en la carpeta del equipo y decirlo.
- Pruebas unitarias de la construcción de vistas (mock de `google.picker`).

## 3. RIA: que sepa hacer guiones con los datos de los clientes
- Samuel le pidió un guion a RIA y no supo qué hacer. RIA debe conocer los **clientes** para escribir guiones: nombre, descripción/negocio, notas, redes, tipos de trabajo hechos y trabajos recientes de ese cliente (título, descripción, guion si lo hubo, estado).
- En `backend/internal/httpapi/ria.go` / `ria_grupo.go` / `ria_ayuda.go`: cuando la consulta menciona un cliente (por nombre, insensible a tildes/mayúsculas) o pide un guion, cargar esa ficha y su historial (acotado: máx. ~15 trabajos, recortar textos) e inyectarla como contexto. Si no dice el cliente, que RIA pregunte «¿Para qué cliente?» listando los clientes existentes.
- Instrucción clara en el prompt de RIA para guiones de video: gancho (primeros 3 s), desarrollo por escenas/tomas, texto en pantalla, cierre con llamado a la acción, duración objetivo; tono según el cliente. Respeta permisos por rol (no mostrar a un camarógrafo datos que su rol no ve).
- Pruebas Go con un store en memoria: «Hazme un guion para <cliente>» incluye datos del cliente en el contexto; sin cliente → pregunta.
- (Más adelante, no ahora: medir qué guiones funcionaron.)

## 4. Links después de subir el video
- Al entregar o después de que un trabajo de video está aceptado, permitir **agregar enlaces de publicación** (Instagram, TikTok, YouTube, Facebook, otro): lista de URLs `http/https` validadas, con etiqueta de red detectada.
- Visible en el detalle del trabajo y en la ficha del cliente («Publicaciones»). Editable por admin y por quien entregó. Migración idempotente para guardarlos.

## 5. Eliminar clientes
- En la ficha del cliente (`app/(app)/clientes/[id]`, `components/PaginaCliente.tsx`): botón **Eliminar cliente** (rojo) con confirmación escribiendo el nombre.
- Si tiene trabajos activos (no entregados/aceptados), bloquear y explicarlo. Si solo tiene historial, hacer **borrado suave** (`eliminado_en`) para no romper referencias; ocultarlo de listas y selectores. **Nunca** borrar la carpeta de Drive.
- Solo admin. Prueba Go de permisos y del bloqueo.

## 6. Ordenar el menú de los camarógrafos
- Revisar `components/Sidebar.tsx` / `Menu.tsx` y qué ve el rol camarógrafo. Dejar solo lo que usan, en este orden: **Mis tareas**, **Chat**, **RIA**, **Mi corte/Pagos** solo si sigue existiendo (ver punto 7), **Perfil**, **Configuración**. Nada de entradas de Gestión ni vacías.
- Iconos coherentes, sección activa clara, y que en móvil quepa sin scroll.

## 7. Quitar «Cortes» de Gestión
- Eliminar la sección **Cortes** del menú de Gestión y de la página de admin (`components/admin/AdminCortes.tsx`, `app/(app)/admin/page.tsx`) y los accesos relacionados en la UI (`components/CortePropio.tsx`, enlaces en notificaciones/`CampanaNotificaciones.tsx`, rutas de RIA en `lib/rutas-ria.ts`, avisos en `lib/tipos-aviso.ts`).
- **No borrar** tablas ni endpoints del backend todavía: solo dejar de exponerlos en la UI (que el backend siga compilando y los tests sigan pasando; quitar o ajustar los tests de UI que dependan de Cortes). Si la factura (`app/(app)/factura`) depende de cortes, mantenerla funcionando sin la sección de cortes y reportar cómo quedó.

## 8. Script de reinicio para diciembre (solo escribirlo, NO ejecutarlo)
- Crear `supabase/reinicio-diciembre.sql` (no es migración; no tocar `ORDEN.md`). En una transacción, vaciar **los datos de trabajo** y conservar **gente y roles**:
  - **Vaciar:** `chat_mensajes`, `chat_adjuntos`, `tareas`, `tarea_entregas`, `tarea_historial`, `asignacion_adjuntos`, `asignaciones_vistas`, `piezas`, `cortes`, `corte_lineas`, `facturas`, `notificaciones`, `notificaciones_eventos`, `notificaciones_entregas`, `notificaciones_control`, `push_enviados`, `ria_mensajes`, `ria_consultas_grupo`, `ria_uso_diario` (+ tablas nuevas de este brief: enlaces de publicación).
  - **Conservar:** `perfiles`, `roles`, `perfil_roles`, `perfil_apariencia`, `push_suscripciones`, `notificaciones_preferencias`, `configuracion`, `drive_conexion`, `drive_oauth_estados`, `tipos_trabajo`, `clientes`.
  - Usar `delete` en orden de dependencias (o `truncate ... restart identity` solo donde no haya FK hacia tablas que se conservan). Comprobar las FK reales leyendo las migraciones.
  - Al final, un `select` de conteos por tabla.
- Crear también `scripts/reinicio-storage.mjs` que liste (modo `--seco` por defecto) y, con `--borrar`, elimine los objetos de los buckets de adjuntos de chat/asignaciones en Supabase Storage usando variables de entorno (sin imprimir claves). No ejecutarlo.
- Documentar en el reporte qué borra cada uno y qué no.

## 9. Archivar tareas / trabajos
- Botón **Archivar** en trabajos/tareas terminados (aceptados, entregados o cancelados) desde Trabajos (`app/(app)/trabajos`), su detalle y la vista admin de tareas (`components/AdminTareas.tsx`). Admin archiva cualquiera; cada persona puede archivar las suyas ya entregadas/aceptadas en Mis tareas (solo se oculta para ella si no es admin, o decidir la regla más simple y reportarla).
- Archivar = ocultar de las listas activas, sin borrar (`archivado_en` vía migración idempotente). Filtro/pestaña **Archivados** para verlos y botón **Desarchivar**. Acciones en lote opcionales si es simple.
- Pruebas Go de permisos y de que lo archivado no sale en las listas normales.

## Nota sobre clientes (decisión de Juan)
- En el reinicio de diciembre los **clientes se conservan**, pero deben poder borrarse a mano (punto 5).

## Cierre
- Todas las verificaciones en verde, capturas de los puntos 1, 2 (si se puede simular), 4, 5, 6 y 7 en 375 y 1280 px.
- `HARNESS-REPORTE.md` con sección «AJUSTES SAMUEL DIC» y "ESTADO PARA RETOMAR".
