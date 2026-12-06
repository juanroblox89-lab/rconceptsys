# Orden de migraciones · F6

No se aplicaron desde el agente. Partir de una base que ya tenga 001–011 aplicadas.

1. `migrations/012_clientes_flujo.sql` — columnas de logo y carpetas de Drive de Clientes; conserva los datos previos y el control RLS.
2. `migrations/013_notificaciones.sql` — bandeja, preferencias, deduplicación, registro de entregas y cursor de Drive; acceso exclusivo por el backend.
3. `migrations/014_ria.sql` — historial privado, cupo diario en Bogotá y autoría de las respuestas en el chat de equipo.
4. `migrations/015_apariencia.sql` — preferencias privadas por perfil y bucket privado de fondos de Glass.
5. `migrations/016_celular.sql` — número privado, normalizado al formato internacional y nullable para cuentas existentes.
6. `migrations/017_drive_oauth.sql` — estado de retorno de OAuth con caducidad y consumo atómico.
7. `migrations/018_cron_notificaciones_pg_cron.sql` — cron de notificaciones de Supabase.
8. `migrations/019_clientes_f7.sql` — referencia de Google Picker y bucket privado para fotos de clientes. Ejecutar antes del despliegue de F7; no altera `paquete`.
9. `migrations/020_clientes_varias_referencias.sql` — lista `drive_referencias` (hasta 10) y paso de la referencia única anterior. Aplicar antes del despliegue que la usa.
10. `migrations/021_drive_organizado.sql` — registra `carpeta_clientes_id` de la cuenta del equipo; no mueve archivos, ni cambia permisos. Aplicar antes de desplegar F8.
11. `migrations/022_tareas_referencias_drive.sql` — lista de hasta tres referencias por trabajo. No rellena trabajos anteriores ni toca permisos. Aplicar antes de desplegar F9.
12. `migrations/023_asignaciones_adjuntos.sql` — bucket privado, metadatos, cupos y cola de resumen F10. Reusa los secretos de Vault de la 018; no toca Drive. Aplicar antes de habilitar los adjuntos con una base real.
13. `migrations/024_chat_acciones_mensajes.sql` — columnas e índices idempotentes para `editado_en` y `borrado_en` en `chat_mensajes` y `ria_mensajes` (acciones copiar/editar/eliminar). Aplicar antes de usar edición o eliminación en /ria y el chat del equipo con base real.
14. `migrations/025_entrega_metodo_reversion_y_rechazo_adjuntos.sql` — método/selección de entrega (`drive`/`whatsapp`), tablas `tarea_entregas` y `tarea_historial`, RPCs atómicas de entrega/reversión/rechazo/aprobación y soporte de `asignacion_adjuntos` en eventos de rechazo. Aplicar después de 024.
15. [`migrations/026_ria_grupo.sql`](migrations/026_ria_grupo.sql) — autoría nativa de RIA, idempotencia persistente y RPC exclusivos de `service_role`. **Pendiente de aplicar.**

16. [`migrations/027_pedido_de_nuevo.sql`](migrations/027_pedido_de_nuevo.sql) — habilita `reabierta` y `pedido_de_nuevo`; el PATCH de reapertura y su historial son atómicos y se serializan con el pago de la factura. Aplicar antes de desplegar la ruta nueva. **Pendiente de aplicar.**

17. [`migrations/028_entrega_drive_y_asignador.sql`](migrations/028_entrega_drive_y_asignador.sql) — agrega `asignador_id` en `tareas` (contacto exacto de WhatsApp tras reasignación) y `entrega_drive` (hasta 4 elementos de Google Drive) en `tareas`, `tarea_entregas` y `tarea_historial`, más el RPC `rc_entregar_tarea_drive`. Aplicar antes de desplegar estos cambios. **Pendiente de aplicar.**

18. [`migrations/029_guion_tarea.sql`](migrations/029_guion_tarea.sql) — guion opcional de hasta 20.000 caracteres en `tareas`; conserva valores previos y no cambia permisos. Aplicar después de 028 y antes de desplegar el backend que guarda guiones. **Pendiente de validar y aplicar.**

19. [`migrations/030_chat_whatsapp_y_retencion.sql`](migrations/030_chat_whatsapp_y_retencion.sql) — citas, envío atómico y retención de binarios. El número 027 solicitado ya pertenece a Pedido de nuevo. Aplicar después de 029 en una base aislada antes de desplegar. **No aplicada contra producción.**

20. [`migrations/031_plazo_entrega.sql`](migrations/031_plazo_entrega.sql) — hora límite civil de Bogotá (18:00 para fechas existentes), instante calculado, columnas de archivo y compatibilidad con Pedir de nuevo. Aplicar después de 030.
21. [`migrations/032_clientes_publicaciones_archivo.sql`](migrations/032_clientes_publicaciones_archivo.sql) — borrado suave, ficha creativa, enlaces de publicación y RPC privados para archivo y entrega. Aplicar después de 031, antes de desplegar. No aplicada a producción.

22. [`migrations/033_ria_acciones.sql`](migrations/033_ria_acciones.sql) — confirmaciones RIA con RLS por dueño y transición exclusiva; RPC de notas fechadas y comentarios. Aplicar después de 032 y antes de desplegar el backend de herramientas. No aplicada a producción.

23. [`migrations/034_adjuntos_pdf.sql`](migrations/034_adjuntos_pdf.sql) — habilita PDF en adjuntos privados y alinea el límite de entregables Drive en diez. Aplicar después de 033, antes del despliegue. No aplicada a producción.

24. [`migrations/035_borrado_trabajos_archivados.sql`](migrations/035_borrado_trabajos_archivados.sql) — borrado exclusivo de administradores y cola de limpieza de Storage. Aplicar después de 034, antes de desplegar. No aplicada a producción.

25. [`migrations/036_especificaciones_trabajo.sql`](migrations/036_especificaciones_trabajo.sql) — reglas de guion, hora, adjuntos y modo de entrega por tipo. Aplica después de 035. No aplicada a producción.

26. [`migrations/037_recordatorios_pendientes.sql`](migrations/037_recordatorios_pendientes.sql) — ajustes globales de recordatorios push (intervalos, umbral urgente y horario de silencio) con RLS de lectura para admin y escritura solo backend, más índice parcial de tareas pendientes activas. Aplica después de 036. No aplicada a producción.

27. [`migrations/038_quitar_linea_factura.sql`](migrations/038_quitar_linea_factura.sql) — permite quitar una línea (trabajo activo o "Trabajo eliminado") de una factura abierta sin borrar el trabajo del sistema; relaja `ck_tareas_aceptada_datos` para aceptar `factura_id IS NULL` y crea el RPC atómico `rc_quitar_linea_factura` exclusivo de `service_role`. Aplica después de 037. No aplicada a producción.

## Aplicación de 026 · RIA en el grupo

1. Valida primero en una base de pruebas aislada con 001–025 aplicadas y datos sintéticos. En el SQL Editor del proyecto autorizado, ejecuta **el archivo completo** como rol de migraciones (o `psql -v ON_ERROR_STOP=1 -f supabase/migrations/026_ria_grupo.sql` desde una conexión autorizada). Es transaccional e idempotente; no lo ejecutes aquí ni sobre una base sin verificar.
2. Comprueba que `chat_mensajes` conserva RLS de lectura para aprobados/no borrados; `anon` no lee, `authenticated` no escribe ni ejecuta los nuevos RPC, y no tiene acceso a `ria_consultas_grupo`. Con perfiles sintéticos, confirma que una respuesta tiene `es_ria=true` y `autor_id IS NULL` y que dos envíos con el mismo UUID no duplican mensajes.
3. Aplica **antes de habilitar** la nueva ruta y coordina el cambio de frontend/backend en la misma ventana: la restricción nueva rechaza la escritura antigua de `@RIA` con `autor_id` humano. No revierte automáticamente. No modifica el historial privado ni borra respuestas antiguas: les quita la asociación de autoría al solicitante.

El cupo diario en Bogotá se comparte con el chat privado (`ASISTENTE_TOPE_DIA`, 20 por defecto). Un reintento que vuelve a inferir cuenta para el cupo; recuperar una respuesta ya guardada no. Si cae el proceso antes de liberar el intento, se puede reintentar con el mismo UUID una vez vencida la reserva de 90 s.
