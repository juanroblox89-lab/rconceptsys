-- OPERACIÓN DE MANTENIMIENTO. No es una migración. No ejecutar automáticamente.
-- Revisar respaldo y destino, aplicar primero las migraciones, pausar escrituras y cron.
-- Solo filas de trabajo. Conserva cuentas, roles, clientes (incluso archivados), Drive y Storage.
begin;

-- Adjuntos antes de historial/tareas: 023/025/030. Esto también evita el bloqueo de
-- borrado de tareas mientras existe un adjunto con un reclamo de purga.
delete from public.ria_acciones;
delete from public.tarea_publicaciones;
delete from public.asignacion_adjuntos;
delete from public.asignaciones_vistas;
delete from public.tarea_entregas;
delete from public.tarea_historial;
delete from public.tareas;
delete from public.piezas;
-- tareas.factura_id tiene ON DELETE RESTRICT (003).
delete from public.facturas;
delete from public.corte_lineas;
delete from public.cortes;

-- Referencias a chat_mensajes (006, 026); las citas entre mensajes se anulan (030).
delete from public.chat_adjuntos;
delete from public.ria_consultas_grupo;
delete from public.chat_mensajes;
delete from public.ria_mensajes;
delete from public.ria_uso_diario;

-- Se conservan suscripciones y preferencias; solo se vacía la cola y su registro (013).
delete from public.notificaciones_entregas;
delete from public.notificaciones_eventos;
delete from public.notificaciones;
delete from public.notificaciones_control;
delete from public.push_enviados;

select * from (values
  ('asignacion_adjuntos', (select count(*) from public.asignacion_adjuntos)),
  ('asignaciones_vistas', (select count(*) from public.asignaciones_vistas)),
  ('chat_adjuntos', (select count(*) from public.chat_adjuntos)),
  ('chat_mensajes', (select count(*) from public.chat_mensajes)),
  ('corte_lineas', (select count(*) from public.corte_lineas)),
  ('cortes', (select count(*) from public.cortes)),
  ('facturas', (select count(*) from public.facturas)),
  ('notificaciones', (select count(*) from public.notificaciones)),
  ('notificaciones_control', (select count(*) from public.notificaciones_control)),
  ('notificaciones_entregas', (select count(*) from public.notificaciones_entregas)),
  ('notificaciones_eventos', (select count(*) from public.notificaciones_eventos)),
  ('piezas', (select count(*) from public.piezas)),
  ('push_enviados', (select count(*) from public.push_enviados)),
  ('ria_acciones', (select count(*) from public.ria_acciones)),
  ('ria_consultas_grupo', (select count(*) from public.ria_consultas_grupo)),
  ('ria_mensajes', (select count(*) from public.ria_mensajes)),
  ('ria_uso_diario', (select count(*) from public.ria_uso_diario)),
  ('tarea_entregas', (select count(*) from public.tarea_entregas)),
  ('tarea_historial', (select count(*) from public.tarea_historial)),
  ('tarea_publicaciones', (select count(*) from public.tarea_publicaciones)),
  ('tareas', (select count(*) from public.tareas)),
  ('clientes', (select count(*) from public.clientes)),
  ('configuracion', (select count(*) from public.configuracion)),
  ('drive_conexion', (select count(*) from public.drive_conexion)),
  ('drive_oauth_estados', (select count(*) from public.drive_oauth_estados)),
  ('notificaciones_preferencias', (select count(*) from public.notificaciones_preferencias)),
  ('perfil_apariencia', (select count(*) from public.perfil_apariencia)),
  ('perfil_roles', (select count(*) from public.perfil_roles)),
  ('perfiles', (select count(*) from public.perfiles)),
  ('push_suscripciones', (select count(*) from public.push_suscripciones)),
  ('roles', (select count(*) from public.roles)),
  ('tipos_trabajo', (select count(*) from public.tipos_trabajo))
) as conteos(tabla, filas) order by tabla;

commit;
