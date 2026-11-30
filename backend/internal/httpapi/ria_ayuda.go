package httpapi

import "strings"

const riaInstruccionPrivada = "Ya estás conversando en privado con la persona. Si pide ayuda, responde directamente con los pasos concretos de la sección pertinente; si no concreta una duda, pregunta qué quiere hacer y ofrece ejemplos. No le recomiendes el botón Ayuda ni le digas que abra o escriba en /ria. Usa Markdown sencillo y las rutas de las secciones que puede ver según su rol."

// Las fichas tienen respuestas estables: no dependen del proveedor ni de que el
// modelo interprete instrucciones de ayuda que pueden aparecer en el historial.
func respuestaAyudaRIA(pregunta string, admin bool) string {
	pregunta = strings.Trim(strings.ToLower(strings.TrimSpace(pregunta)), "¿?¡!.")
	switch pregunta {
	case "tengo una duda sobre cómo usar rconceptsys", "cómo uso rconceptsys", "ayuda", "cómo funciona la app":
		texto := "**¿Qué quieres saber de RConcept?** Puedo explicarte cómo entregar un trabajo o consultar los que tienes asignados. Prueba: «¿Qué tareas vencen hoy?». Para cambiar algo, revisa y confirma la tarjeta que te muestre."
		if admin {
			texto += "\n\nTambién puedes pedir: «Crea una tarea para Andrés: reel de Villa Grande el lunes a las 10», «Anota en Villa Grande que prefieren videos de 30 s» o «¿Qué le falta entregar a Carlos?»."
		}
		return texto
	case "cómo entrego un trabajo":
		if admin {
			return "En /tareas puedes **revisar entregas** pendientes y aprobarlas o devolverlas. Para entregar un trabajo que tienes asignado, abre la vista de tus tareas y pulsa **Entregar** en su tarjeta."
		}
		return "1. En /tareas, abre el trabajo asignado.\n2. Pulsa **Entregar** y añade la nota o el enlace correspondiente.\n3. Si el trabajo se cobra por minuto, indica los minutos reales antes de enviarlo a revisión."
	case "dónde veo mi corte", "cómo veo los cortes del equipo", "dónde veo mi factura", "dónde veo mis pagos":
		if admin {
			return "Abre /admin y selecciona **Facturas** para consultar los pagos del equipo."
		}
		return "Abre /factura para ver tu factura abierta y el historial de facturas pagadas."
	case "cómo cambio el tema":
		return "1. Abre /personalizacion y elige **Claro**, **Oscuro** o **Sistema**.\n2. En **Tema**, elige RConcept o Glass y revisa la vista previa.\n3. Pulsa **Guardar apariencia** para conservar tus cambios."
	case "cómo adjunto archivos":
		if admin {
			return "En esta conversación puedes adjuntar imágenes (JPG, PNG, WebP), PDF y archivos de texto (TXT, MD, CSV) usando el botón **+**, arrastrando o pegando una imagen (hasta 5 archivos de 10 MB cada uno). Para trabajos, abre /trabajos/nuevo o edita uno pendiente desde /asignaciones y usa **Adjuntos**."
		}
		return "En esta conversación puedes adjuntar imágenes (JPG, PNG, WebP), PDF y archivos de texto (TXT, MD, CSV) con el botón **+**, arrastrando o pegando una imagen (hasta 5 archivos de 10 MB cada uno). En el chat del equipo usa el botón **+** junto al campo de texto, y para archivos de un trabajo abre **Ver trabajo → Adjuntos** en /tareas."
	case "cómo configuro mis avisos":
		return "En /configuracion puedes elegir los tipos de avisos, silenciar el chat y configurar un horario de silencio. Las menciones siempre aparecen en tu bandeja."
	}
	return ""
}
