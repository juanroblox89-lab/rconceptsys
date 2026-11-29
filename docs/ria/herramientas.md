# Herramientas de RIA

## Conversación privada

- **«¿Qué tareas vencen hoy?»** RIA consulta por fecha límite de Bogotá. «Vencidas» significa que el plazo ya pasó y la tarea sigue pendiente o devuelta.
- **«Crea una tarea para Andrés: reel de Villa Grande el lunes a las 10».** Si eres admin, RIA busca al cliente, la persona y el tipo de trabajo. Si alguno no está claro, pide el dato. Revisa el día, la hora y el resto de la asignación en la tarjeta antes de confirmar.
- **«Anota en Villa Grande que prefieren videos de 30 s».** Si eres admin, agrega una nota fechada a la ficha, sin reemplazar las anteriores. Si la ficha llegó a su límite, la acción no borra ni recorta notas.
- **«¿Qué le falta entregar a Carlos?»** Si eres admin, puedes consultar las tareas pendientes y devueltas de Carlos. Los demás miembros solo pueden consultar las suyas.

RIA también puede buscar clientes, abrir la ficha de un cliente con trabajos recientes y publicaciones visibles, revisar el historial de una tarea, listar tipos y roles del equipo, consultar la factura abierta propia y consultar estadísticas según el rol. Puede anotar en el historial (admin o asignado), preparar la entrega (solo el asignado), y archivar sin borrar (archivo personal para el asignado y global para admin). Para entregar grabaciones por minutos debes indicar la cantidad real; elegir archivos o publicaciones sigue disponible en la pantalla del trabajo.

Todas las escrituras muestran **Confirmar** y **Cancelar**. La propuesta vence a los 15 minutos y solo tú la puedes resolver. Confirmar dos veces no repite la acción. Después de confirmar, abre el enlace para verificar el cambio. Para borrar clientes, cancelar tareas, pagar o administrar roles y miembros, usa las pantallas correspondientes.

## Chat del equipo

`/ria` o `/ría` seguido de una pregunta publica tanto la consulta como la respuesta. Solo consulta clientes activos, tipos de trabajo y datos básicos de tus propias tareas. No incluye notas de clientes, archivos, enlaces privados ni el historial de tareas. No hay acciones de escritura en el grupo, incluso para admin.

## Operación

- Aplica `033_ria_acciones.sql` después de `032` y antes del backend. La tabla guarda un reclamo único por acción; la misma confirmación completada devuelve el resultado guardado. En caso de interrupción entre el reclamo y el registro del resultado, no se repite automáticamente una mutación: verifica en la pantalla del recurso antes de solicitar otra.
- Cada ronda del modelo consume un uso del cupo compartido (`ASISTENTE_TOPE_DIA`), hasta cinco rondas por turno. Las confirmaciones no usan el modelo ni el cupo. RIA recibe la fecha y hora de Bogotá en el prompt y cierra con un mensaje visible cuando se acaba el tiempo, el cupo o las rondas.
- El respaldo [NVIDIA](configuracion-nvidia.md) intenta usar herramientas según el contrato del modelo. Si el proveedor las rechaza, RIA informa que el respaldo no puede operar el sistema en ese turno. No se envía razonamiento al navegador.
