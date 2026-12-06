# Manual de administración · RIA

En el chat privado puedes preguntar «¿Qué le falta entregar a Carlos?», «Crea una tarea para Andrés: reel de Villa Grande el lunes a las 10» o «Anota en Villa Grande que prefieren videos de 30 s». Si adjuntas imágenes (JPG, PNG, WebP) o PDFs en la conversación, también puedes pedirle que cree o actualice una tarea con esos archivos como referencia (y usar texto de TXT, MD o CSV en la descripción o el guion). Si pides eliminar o borrar una tarea que todavía no se entregó, RIA la cancela (no se borra; queda como cancelada). Usa el tipo de trabajo correcto y pregunta si falta un dato necesario. RIA no guarda nada hasta recibir una confirmación en la tarjeta.

## Trabajos y Clientes

- `/trabajos` abre `/asignaciones`; en Trabajos y `/tareas`: filtra los trabajos y pulsa **Abrir**. En `/trabajos/[id]` puedes consultar estado, actividad y entrega, editar si está pendiente o devuelto, y cancelar con confirmación. Las entregas se aprueban o devuelven en la bandeja de `/tareas`.
- `/trabajos/nuevo`: asigna desde Tareas, Trabajos o el perfil del miembro (persona preseleccionada). Elige cliente, persona, tipo, fecha y hora límite (Bogotá), hasta tres referencias de Drive y escribe las **Especificaciones**. Debajo puedes usar **Agregar guion (opcional)** para añadir escenas, locución o textos en pantalla (hasta 20.000 caracteres). El detalle conserva el guion al usar **Pedir de nuevo**. **Avisar por WhatsApp** abre un mensaje de asignación que solo indica si incluye guion; tú decides si lo envías. Si no coincide el rol, confirma explícitamente.
- `/clientes`: busca por nombre. El botón **Ver** abre `/clientes/[id]` con notas, referencias y estadísticas calculadas de sus trabajos. Usa `/clientes/nuevo` para crear la ficha y `/clientes/[id]/editar` para editarla. Puedes subir una foto JPEG, PNG o WebP hasta 1 MB. La interfaz no muestra el paquete contratado y no lo cambia al guardar.
- En la ficha del cliente, **Referencia de Drive** es independiente de **Carpeta operativa de Drive**. Google Picker usa el Drive del equipo y no vuelve a pedir permisos al seleccionar. Abre en la carpeta del cliente o en la raíz del equipo. Selecciona una carpeta existente: no se crean carpetas automáticamente.
- `/admin`: Gestión; la sección Clientes usa el mismo listado y las mismas fichas.

- En Trabajos y en la bandeja de Tareas puedes archivar una tarea terminada y volver a verla en **Archivados**. La sección Archivados de Configuración permite desarchivar y eliminar definitivamente trabajos archivados por administración, con confirmación. No toca Drive.

### API de estos flujos

- `GET /api/admin/clientes`: lista fichas; `GET /api/admin/clientes/{id}`: ficha, estadísticas y trabajos de un cliente.
- `POST /api/admin/clientes`: crea el cliente; `PATCH /api/admin/clientes/{id}`: actualiza datos de ficha y verifica referencias de Drive. `DELETE /api/admin/clientes/{id}` oculta la ficha tras confirmar el nombre, si no quedan trabajos activos. No borra Drive.
- `POST /api/admin/clientes/{id}/foto`: sube una foto; `GET /api/admin/clientes/{id}/foto/{archivo}`: sirve la foto vigente con sesión de administración.
- `POST /api/admin/clientes/{id}/drive`: vincula una carpeta operativa existente.
- `GET /api/admin/drive/archivos`: lista archivos y carpetas del Drive conectado; `GET /api/admin/drive/picker-token`: token temporal del Drive del equipo, carpeta inicial del cliente (o raíz) y `raiz_id` para navegar el árbol autorizado del equipo, solo para administradores; no se guarda ni se reutiliza fuera del selector; `GET /api/admin/drive/referencia`: resuelve el nombre real y la ruta completa de carpetas padre en Drive sin exponer tokens.
- `GET /api/admin/tareas`: lista trabajos y número por revisar; `GET /api/admin/tareas/{id}`: detalle e historial disponible.
- `POST /api/admin/tareas`: asigna un trabajo con fecha obligatoria; elige una carpeta existente si el trabajo la necesita. La lista de referencias puede incluir la carpeta del cliente, archivos y otras carpetas.
- `PATCH /api/admin/tareas/{id}`: cambia persona, tipo, fecha y hora límite (Bogotá), especificaciones, guion o referencias de Drive de un trabajo abierto. El asignado puede abrirlas, pero no editarlas.
- `GET /api/admin/asignaciones`: lista Trabajos con filtros.
- En las **Especificaciones**, **Adjuntar** permite hasta diez imágenes, videos, audios o PDF privados, sin cambiar las referencias de Drive. **Grabar audio** requiere permiso de micrófono. **Resumir con IA** funciona tanto en borrador (sin guardar el trabajo por adelantado) como en audios ya guardados; un fallo del resumen no afecta el archivo y muestra el motivo legible para reintentar.
- `POST /api/admin/adjuntos/resumen-borrador`, `PUT /api/admin/adjuntos/borrador/{borrador}/partes/{parte}` y `POST /api/admin/adjuntos/borrador/{borrador}/resumir`: resumen un audio en borrador (directo hasta 2 MiB o por fragmentos) sin crear ni guardar el trabajo.
- `POST /api/admin/tareas/{id}/adjuntos`: reserva un cupo; `PUT /api/admin/tareas/{id}/adjuntos/{adjunto}/partes/{parte}`: recibe un fragmento; `POST /api/admin/tareas/{id}/adjuntos/{adjunto}/finalizar`: valida el formato, publica el archivo y conserva el resumen verificado del borrador si existe.
- `PATCH /api/admin/tareas/{id}/adjuntos/{adjunto}` cambia la preferencia de IA; `POST /api/tareas/{id}/adjuntos/{adjunto}/procesar-resumen` procesa el resumen pendiente sin duplicados; `DELETE /api/admin/tareas/{id}/adjuntos/{adjunto}` quita un adjunto del trabajo.

## Miembros, catálogo y finanzas
- `GET /api/admin/miembros`: lista miembros y solicitudes; `POST /api/admin/miembros/{id}/aprobar`: permite acceso; `POST /api/admin/miembros/{id}/suspender` y `POST /api/admin/miembros/{id}/reactivar`: controlan acceso.
- `PUT /api/admin/miembros/{id}/roles`: asigna roles; `PUT /api/admin/miembros/{id}/admin`: cambia privilegio de administrador.
- `GET /api/admin/roles`, `POST /api/admin/roles`, `PATCH /api/admin/roles/{id}`: consulta y mantiene el catálogo de roles.
- `GET /api/admin/trabajos`, `POST /api/admin/trabajos`, `PATCH /api/admin/trabajos/{id}`: consulta y mantiene tipos, unidades y tarifas.
- `GET /api/admin/estadisticas`: resumen del equipo con filtros configurables.
- `POST /api/admin/tareas/{id}/aceptar`: aprueba la entrega y congela su precio; `POST /api/admin/tareas/{id}/rechazar`: devuelve con motivo obligatorio y elementos opcionales de Google Drive (`drive_adjuntos`), además de permitir adjuntar audio (con **Resumir con IA**), imágenes o video en el rechazo usando el pipeline de adjuntos; `POST /api/admin/tareas/{id}/cancelar`: cancela trabajo pendiente.
- `POST /api/admin/tareas/{id}/pedir-de-nuevo`: devuelve a pendiente un trabajo aprobado que aún no se pagó y avisa al asignado y a los demás admins. **Pedir de nuevo** está en Tareas, el detalle (con nuevo plazo en Bogotá), el historial de la persona y la ficha de cliente; desde Facturas abiertas se accede por el detalle.
- En la bandeja de revisión de `/tareas`, cada entrega muestra **Valor**, hasta diez entregables en **Abrir en Drive** o **Entregado por WhatsApp** (con enlace directo al WhatsApp de quien entregó si tiene número válido), y la **Carpeta de la tarea**. Si el trabajador retira una entrega ya abierta para editarla, los administradores que la vieron reciben un aviso.
- `GET /api/admin/facturas`, `GET /api/admin/facturas/{id}`, `POST /api/admin/facturas/{id}/pagar`, `DELETE /api/admin/facturas/{id}/lineas/{lineaId}`: consulta facturas, marca el pago y permite quitar un trabajo (activo o eliminado) de una factura abierta sin borrarlo del sistema.
- `GET /api/admin/cortes`, `POST /api/admin/cortes`, `GET /api/admin/cortes/{id}`: son rutas heredadas sin pantalla; no recomiendes usarlas. `POST /api/admin/cortes/{id}/lineas/{perfil}/pagar`: marca el pago individual. `GET /api/admin/cortes/{id}/csv` y `GET /api/admin/cortes/{id}/pdf`: exportan el corte.

## Equipo, Drive y piezas
- `PATCH /api/admin/equipo`: edita nombre y descripción del equipo; `POST /api/admin/equipo/enlaces`, `PATCH /api/admin/equipo/enlaces/{id}`, `DELETE /api/admin/equipo/enlaces/{id}`: mantienen los accesos rápidos.
- `GET /api/admin/asignaciones/recientes` y `POST /api/admin/asignaciones/vistas`: consultan y marcan novedades de Recientes.
- `GET /api/admin/drive`, `POST /api/admin/drive/conectar`, `POST /api/admin/drive/desconectar`: estado y conexión del Drive común. `POST /api/admin/tareas/{id}/drive-carpeta`: agrega carpeta al trabajo.
- `POST /api/admin/drive/migrar-carpetas`: con `{}` simula; con la huella de la simulación confirmada aplica solo el mismo plan. No borra ni mueve carpetas sin acreditar.
- `GET /api/admin/piezas`, `POST /api/admin/piezas`, `PATCH /api/admin/piezas/{id}`: consultan, crean o avanzan piezas.

## Retorno de Drive
- Al conectar el Drive común, Google vuelve a Gestión. Configura en Google Cloud la URL de retorno de la misma app; cuando hay una URL declarada explícitamente, esa tiene prioridad.

- `POST /api/admin/tareas/archivadas/borrar`: elimina solo trabajos archivados tras confirmación fuerte y limpia sus binarios privados.
- `GET /api/admin/recordatorios` y `PUT /api/admin/recordatorios`: consultan y guardan en Configuración los ajustes globales de recordatorios push (activar/desactivar, intervalo normal, umbral urgente, intervalo urgente y horario de silencio en Bogotá).
