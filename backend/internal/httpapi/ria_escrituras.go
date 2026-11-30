package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"rconceptsys/backend/internal/store"
)

var diasRIA = [...]string{"domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"}
var mesesRIA = [...]string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}

func resolverFechaRIA(texto string, ahora time.Time) (string, error) {
	texto = strings.TrimSpace(texto)
	if t, e := time.ParseInLocation("2006-01-02", texto, store.LocBogota); e == nil {
		return t.Format("2006-01-02"), nil
	}
	hoy := store.InicioDiaBogota(ahora)
	q := normalizarClienteRIA(texto)
	delta := 0
	switch q {
	case "hoy":
	case "manana":
		delta = 1
	case "pasado manana":
		delta = 2
	case "ayer":
		delta = -1
	default:
		clave := strings.TrimPrefix(strings.TrimPrefix(q, "el "), "proximo ")
		for i, dia := range diasRIA {
			if normalizarClienteRIA(dia) == clave {
				delta = (i - int(hoy.Weekday()) + 7) % 7
				if delta == 0 {
					delta = 7
				}
				return hoy.AddDate(0, 0, delta).Format("2006-01-02"), nil
			}
		}
		return "", problemaFlujo(400, "fecha_invalida", "Indica una fecha válida, por ejemplo mañana, el lunes o YYYY-MM-DD.")
	}
	return hoy.AddDate(0, 0, delta).Format("2006-01-02"), nil
}

var horaRelativaRIA = regexp.MustCompile(`^([0-9]{1,2})(?::([0-9]{2}))?(?:\s*([ap])\.?\s*m\.?)?$`)

func resolverHoraRIA(texto string) (string, error) {
	h := strings.ToLower(strings.TrimSpace(texto))
	h = strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(h, "a las "), "a la "))
	if h == "" {
		return store.HoraLimitePredeterminada, nil
	}
	if m := horaRelativaRIA.FindStringSubmatch(h); m != nil {
		hora, _ := strconv.Atoi(m[1])
		min, _ := strconv.Atoi(m[2])
		if m[3] != "" {
			if hora < 1 || hora > 12 {
				return "", store.ErrValidation
			}
			hora %= 12
			if m[3] == "p" {
				hora += 12
			}
		}
		if hora < 24 && min < 60 {
			return fmt.Sprintf("%02d:%02d", hora, min), nil
		}
	}
	return "", problemaFlujo(400, "hora_invalida", "Indica una hora válida en Bogotá, por ejemplo 10:00 o 6:00 p. m.")
}

func fechaVisibleRIA(t *store.Tarea) string {
	if p := t.PlazoEntrega(); p != nil {
		d := p.In(store.LocBogota)
		return fmt.Sprintf("%s %d %s %d, %s (Bogotá)", diasRIA[d.Weekday()], d.Day(), mesesRIA[int(d.Month())-1], d.Year(), store.HoraLimiteTexto(d))
	}
	return "Sin fecha límite"
}

// Construye una frontera tipada: el modelo propone nombres, el backend guarda
// IDs resueltos y datos normalizados. El endpoint nunca acepta args del cliente.
func escrituraRIA[T any](nombre, descripcion, progreso string, s map[string]any, permiso func(*store.Perfil) bool,
	preparar func(context.Context, *store.Perfil, json.RawMessage) (riaPropuesta, error),
	ejecutar func(context.Context, *store.Perfil, T) (store.ResultadoAccionRIA, error)) riaHerramienta {
	return riaHerramienta{Nombre: nombre, Descripcion: descripcion, Esquema: s, Escribe: true, Permiso: permiso, Progreso: progreso, Preparar: preparar,
		Ejecutar: func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
			if !permiso(p) {
				return nil, store.ErrForbidden
			}
			var q T
			if e := argsRIA(raw, &q); e != nil {
				return nil, e
			}
			return ejecutar(ctx, p, q)
		},
	}
}

type crearTareaRIAArgs struct {
	Cliente     string   `json:"cliente"`
	Asignado    string   `json:"asignado"`
	Tipo        string   `json:"tipo"`
	Titulo      string   `json:"titulo"`
	Descripcion *string  `json:"descripcion"`
	Guion       string   `json:"guion"`
	Fecha       string   `json:"fecha_limite"`
	Hora        string   `json:"hora_limite"`
	Adjuntos    []string `json:"adjuntos"`
}

type crearTareaAccionRIA struct {
	entradaCrearTarea
	RIAAdjuntos []int64 `json:"ria_adjuntos,omitempty"`
}

type editarTareaRIAArgs struct {
	refTareaRIA
	Fecha         *string  `json:"fecha_limite"`
	Hora          *string  `json:"hora_limite"`
	Descripcion   *string  `json:"descripcion"`
	Guion         *string  `json:"guion"`
	NuevoAsignado *string  `json:"nuevo_asignado"`
	Adjuntos      []string `json:"adjuntos"`
}

type camposTareaRIA struct {
	ID          int64                      `json:"id"`
	Campos      map[string]json.RawMessage `json:"campos"`
	RIAAdjuntos []int64                    `json:"ria_adjuntos,omitempty"`
}

type notaClienteRIA struct {
	ID   int    `json:"id"`
	Nota string `json:"nota"`
}
type notaTareaRIA struct {
	ID   int64  `json:"id"`
	Nota string `json:"nota"`
}
type entregaTareaRIA struct {
	ID    int64              `json:"id"`
	Datos entradaMarcarHecha `json:"datos"`
}
type archivarTareaRIA struct {
	ID int64 `json:"id"`
}
type cancelarTareaRIA struct {
	ID int64 `json:"id"`
}

func (a *API) escriturasRIA(ahora time.Time) []riaHerramienta {
	ref := []string{"tarea", "Título exacto devuelto por listar_tareas", "asignado", "Nombre de la persona, para distinguir títulos iguales", "cliente", "Nombre del cliente, para distinguir títulos iguales"}
	tareaSchema := func(required string, campos ...string) map[string]any {
		return esquemaRIA(required, append(append([]string{}, ref...), campos...)...)
	}
	comentario := escrituraRIA("comentar_tarea", "Añade una nota al historial de un trabajo visible. No cambia su estado.", "Preparando el comentario…", tareaSchema("tarea nota", "nota", "Texto de la nota (máx. 500 caracteres)"), aprobadoRIA, a.prepararComentarioRIA, a.ejecutarComentarioRIA)
	alias := comentario
	alias.Nombre = "anotar_tarea"
	alias.Descripcion = "Alias de comentar_tarea. Añade una nota al historial, sin cambiar el estado."
	return []riaHerramienta{
		escrituraRIA("crear_tarea", "Prepara una asignación nueva. Requiere una persona, tipo, título y fecha. Solo una acción a la vez; no se creará hasta que el usuario confirme. Puede incluir imágenes o PDFs adjuntos en esta conversación como referencia.", "Preparando la tarea…", esquemaRIA("asignado tipo titulo fecha_limite", "cliente", "Nombre del cliente si corresponde", "asignado", "Nombre de la persona asignada", "tipo", "Nombre exacto de un tipo activo de tipos_trabajo", "titulo", "Título de la tarea", "descripcion", "Descripción del trabajo", "guion", "Guion solo si la persona lo dio o pidió que lo escribieras; si no, omítelo", "fecha_limite", "Fecha YYYY-MM-DD o relativa (ejemplo: el lunes)", "hora_limite", "HH:MM en Bogotá si la persona indica hora; si no, omite para usar el valor del tipo", "adjuntos", "Nombres exactos de imágenes (JPG, PNG, WebP) o PDFs adjuntos en la conversación para guardarlos como referencia de la tarea"), adminRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
			return a.prepararCrearTareaRIA(ctx, p, raw, ahora)
		}, a.ejecutarCrearTareaRIA),
		escrituraRIA("actualizar_tarea", "Prepara un cambio de fecha, hora, descripción, guion, persona o adjuntos de referencia (imágenes o PDFs de esta conversación) en una tarea pendiente o devuelta.", "Preparando el cambio…", tareaSchema("tarea", "fecha_limite", "Fecha YYYY-MM-DD o relativa (ejemplo: mañana)", "hora_limite", "HH:MM en Bogotá", "descripcion", "Nueva descripción; vacío para quitarla", "guion", "Nuevo guion; vacío para quitarlo", "nuevo_asignado", "Nombre de la nueva persona asignada", "adjuntos", "Nombres exactos de imágenes (JPG, PNG, WebP) o PDFs adjuntos en la conversación para añadirlos como referencia de la tarea"), adminRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
			return a.prepararEditarTareaRIA(ctx, p, raw, ahora)
		}, a.ejecutarEditarTareaRIA),
		escrituraRIA("anotar_cliente", "Añade una nota fechada a la ficha sin borrar las anteriores.", "Preparando la nota…", esquemaRIA("cliente nota", "cliente", "Nombre del cliente", "nota", "Texto de la nota (máx. 500 caracteres)"), adminRIA, a.prepararNotaClienteRIA, a.ejecutarNotaClienteRIA),
		escrituraRIA("crear_cliente", "Prepara el alta de un cliente por nombre.", "Preparando el cliente…", esquemaRIA("nombre", "nombre", "Nombre del cliente"), adminRIA, a.prepararCrearClienteRIA, a.ejecutarCrearClienteRIA),
		comentario, alias,
		escrituraRIA("marcar_hecha", "Prepara la entrega de una tarea propia. Si se cobra por minuto, los minutos reales son obligatorios: no los inventes. Para elegir archivos o añadir publicaciones, usa la pantalla del trabajo.", "Preparando la entrega…", tareaSchema("tarea", "nota", "Nota opcional", "minutos", "Minutos reales si la unidad del tipo es minuto", "metodo_entrega", "drive o whatsapp, solo si el usuario indicó el método", "enlace_medios", "URL https de Google Drive, si el usuario la dio"), aprobadoRIA, a.prepararMarcarHechaRIA, a.ejecutarMarcarHechaRIA),
		escrituraRIA("cancelar_tarea", "Cancela un trabajo pendiente o devuelto (es lo que la persona llama eliminar o borrar una tarea que aún no se entregó). No borra datos ni Drive; queda como cancelada.", "Preparando la cancelación…", tareaSchema("tarea"), adminRIA, a.prepararCancelarRIA, a.ejecutarCancelarRIA),
		escrituraRIA("archivar_tarea", "Oculta una tarea ya terminada sin borrarla. Para un miembro el archivo es personal.", "Preparando el archivo…", tareaSchema("tarea"), aprobadoRIA, a.prepararArchivarRIA, a.ejecutarArchivarRIA),
	}
}

func (a *API) resolverAdjuntosParaTareaRIA(ctx context.Context, p *store.Perfil, nombres []string, disponiblesMax int) ([]*store.ChatAdjunto, error) {
	if len(nombres) == 0 {
		return nil, nil
	}
	if disponiblesMax <= 0 {
		return nil, problemaFlujo(400, "cupo_adjuntos", "Este tipo de trabajo no admite adjuntos.")
	}
	disponibles := adjuntosRIADesdeContexto(ctx)
	if len(disponibles) == 0 {
		return nil, problemaFlujo(404, "adjunto_no_encontrado", "No hay archivos adjuntos en esta conversación para agregar a la tarea.")
	}
	vistos := map[int64]bool{}
	resueltos := make([]*store.ChatAdjunto, 0, len(nombres))
	for _, rawNombre := range nombres {
		clave := strings.ToLower(strings.TrimSpace(rawNombre))
		if clave == "" {
			continue
		}
		var elegido *store.ChatAdjunto
		for idx, item := range disponibles {
			if item == nil {
				continue
			}
			nombreItem := strings.ToLower(strings.TrimSpace(item.Nombre))
			if nombreItem == clave || clave == fmt.Sprintf("adjunto_%d", idx+1) || clave == fmt.Sprintf("#%d", idx+1) {
				elegido = item
				break
			}
		}
		if elegido == nil {
			for _, item := range disponibles {
				if item != nil && strings.Contains(strings.ToLower(item.Nombre), clave) {
					elegido = item
					break
				}
			}
		}
		if elegido == nil {
			return nil, problemaFlujo(404, "adjunto_no_encontrado", "No encontré el archivo adjunto «"+recortar(rawNombre, 80)+"» en tu conversación con RIA.")
		}
		if vistos[elegido.ID] {
			continue
		}
		vistos[elegido.ID] = true
		f, ok := formatoAsignacion(elegido.Nombre, elegido.Tipo)
		if !ok {
			return nil, problemaFlujo(400, "tipo_no_adjuntable_tarea", "Los trabajos solo permiten adjuntar imágenes (JPG, PNG, WebP) o PDF como archivo; para archivos TXT, MD o CSV puedo copiar su texto en la descripción o el guion.")
		}
		datos, err := a.Store.LeerArchivoAdjunto(ctx, elegido.ID)
		if err != nil || len(datos) == 0 || !validarMedioAdjunto(datos, f) || elegido.AutorID != p.ID {
			return nil, problemaFlujo(400, "contenido_adjunto", "No pudimos validar el archivo «"+recortar(elegido.Nombre, 80)+"» para adjuntarlo a la tarea.")
		}
		resueltos = append(resueltos, elegido)
	}
	if len(resueltos) > disponiblesMax {
		return nil, problemaFlujo(400, "cupo_adjuntos", fmt.Sprintf("Solo caben %d archivo(s) más en esta tarea.", disponiblesMax))
	}
	return resueltos, nil
}

func (a *API) prepararCrearTareaRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage, ahora time.Time) (riaPropuesta, error) {
	var q crearTareaRIAArgs
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	fecha, e := resolverFechaRIA(q.Fecha, ahora)
	if e != nil {
		return riaPropuesta{}, e
	}
	hora, e := resolverHoraRIA(q.Hora)
	if e != nil {
		return riaPropuesta{}, e
	}
	tipos, e := a.Store.ListarTiposTrabajo(ctx, true)
	if e != nil {
		return riaPropuesta{}, e
	}
	tipo, e := buscarNombreRIA(tipos, q.Tipo, func(x *store.TipoTrabajo) string { return x.Nombre })
	if e != nil {
		return riaPropuesta{}, e
	}
	persona, e := a.buscarAsignadoRIA(ctx, p, q.Asignado, false)
	if e != nil {
		return riaPropuesta{}, e
	}
	if strings.TrimSpace(q.Hora) == "" {
		hora = tipo.Reglas().HoraLimiteDefecto
	}
	datos := entradaCrearTarea{TipoID: tipo.ID, AsignadoA: persona.ID, Titulo: q.Titulo, Descripcion: q.Descripcion, Guion: q.Guion, FechaLimite: &fecha, HoraLimite: &hora}
	if q.Cliente != "" {
		cliente, e := a.buscarClienteRIA(ctx, q.Cliente, true)
		if e != nil {
			return riaPropuesta{}, e
		}
		datos.ClienteID = &cliente.ID
	}
	t, f := a.crearTareaCompartida(ctx, p, datos, true)
	if f != nil {
		return riaPropuesta{}, f
	}
	var adjuntosResueltos []*store.ChatAdjunto
	if len(q.Adjuntos) > 0 {
		adjuntosResueltos, e = a.resolverAdjuntosParaTareaRIA(ctx, p, q.Adjuntos, tipo.Reglas().AdjuntosMaximos)
		if e != nil {
			return riaPropuesta{}, e
		}
	}
	datos.Titulo, datos.Guion = t.Titulo, t.Guion
	partes := []string{"Crear tarea: " + t.Titulo, persona.Nombre, tipo.Nombre}
	if t.Cliente != nil {
		partes = append(partes, t.Cliente.Nombre)
	}
	partes = append(partes, fechaVisibleRIA(t))
	texto := strings.Join(partes, " · ")
	if datos.Descripcion != nil && *datos.Descripcion != "" {
		texto += "\nDescripción: " + *datos.Descripcion
	}
	if datos.Guion != "" {
		texto += "\nGuion: " + datos.Guion
	}
	var adjIDs []int64
	if len(adjuntosResueltos) > 0 {
		nombresAdj := make([]string, 0, len(adjuntosResueltos))
		for _, adj := range adjuntosResueltos {
			adjIDs = append(adjIDs, adj.ID)
			nombresAdj = append(nombresAdj, adj.Nombre)
		}
		texto += "\nReferencias adjuntas: " + strings.Join(nombresAdj, ", ")
	}
	return propuestaRIA(crearTareaAccionRIA{entradaCrearTarea: datos, RIAAdjuntos: adjIDs}, texto)
}

func (a *API) ejecutarCrearTareaRIA(ctx context.Context, p *store.Perfil, datos crearTareaAccionRIA) (store.ResultadoAccionRIA, error) {
	t, f := a.crearTareaCompartida(ctx, p, datos.entradaCrearTarea, false)
	if f != nil {
		return store.ResultadoAccionRIA{}, f
	}
	adjuntados := 0
	var avisoAdjunto string
	for _, adjID := range datos.RIAAdjuntos {
		if _, err := a.copiarAdjuntoRIAAAsignacion(ctx, p, t, adjID); err != nil {
			avisoAdjunto = " (no pude adjuntar uno de los archivos de referencia: " + errorHerramientaRIA(err) + ")"
			break
		}
		adjuntados++
	}
	msg := "Listo, creé la tarea «" + recortar(t.Titulo, 120) + "»"
	if adjuntados == 1 {
		msg += " con 1 archivo de referencia"
	} else if adjuntados > 1 {
		msg += fmt.Sprintf(" con %d archivos de referencia", adjuntados)
	}
	msg += "." + avisoAdjunto
	return store.ResultadoAccionRIA{Mensaje: msg, Enlace: referenciaRutaRIA(t)}, nil
}

func (a *API) prepararEditarTareaRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage, ahora time.Time) (riaPropuesta, error) {
	var q editarTareaRIAArgs
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q.refTareaRIA)
	if e != nil {
		return riaPropuesta{}, e
	}
	cp := *t
	cp.EntregaLimiteEn = nil
	campos := map[string]json.RawMessage{}
	set := func(c, v string) { campos[c], _ = json.Marshal(v) }
	lineas := []string{"Actualizar tarea: " + t.Titulo}
	if q.Fecha != nil {
		f, e := resolverFechaRIA(*q.Fecha, ahora)
		if e != nil {
			return riaPropuesta{}, e
		}
		set("fecha_limite", f)
		cp.FechaLimite = &f
	}
	if q.Hora != nil {
		h, e := resolverHoraRIA(*q.Hora)
		if e != nil {
			return riaPropuesta{}, e
		}
		set("hora_limite", h)
		cp.HoraLimite = h
	}
	if q.Fecha != nil || q.Hora != nil {
		if cp.FechaLimite == nil {
			return riaPropuesta{}, problemaFlujo(400, "fecha_requerida", "Indica también la fecha límite del trabajo.")
		}
		lineas = append(lineas, "Nuevo plazo: "+fechaVisibleRIA(&cp))
	}
	if q.NuevoAsignado != nil {
		persona, e := a.buscarAsignadoRIA(ctx, p, *q.NuevoAsignado, false)
		if e != nil {
			return riaPropuesta{}, e
		}
		set("asignado_a", persona.ID)
		lineas = append(lineas, "Asignar a: "+persona.Nombre)
	}
	if q.Descripcion != nil {
		v := strings.TrimSpace(*q.Descripcion)
		set("descripcion", v)
		if v == "" {
			v = "(quitar)"
		}
		lineas = append(lineas, "Descripción: "+v)
	}
	if q.Guion != nil {
		v, f := normalizarGuion(*q.Guion)
		if f != nil {
			return riaPropuesta{}, f
		}
		set("guion", v)
		if v == "" {
			v = "(quitar)"
		}
		lineas = append(lineas, "Guion: "+v)
	}
	var adjIDs []int64
	if len(q.Adjuntos) > 0 {
		if t.Estado != store.EstadoTareaPendiente && t.Estado != store.EstadoTareaRechazada {
			return riaPropuesta{}, problemaFlujo(409, "tarea_cerrada", "Solo puedes adjuntar referencias a tareas pendientes o devueltas.")
		}
		existentes, errList := a.Store.ListarAdjuntos(ctx, t.ID)
		if errList != nil {
			return riaPropuesta{}, errList
		}
		disponiblesMax := t.Tipo.Reglas().AdjuntosMaximos - len(existentes)
		resueltos, errAdj := a.resolverAdjuntosParaTareaRIA(ctx, p, q.Adjuntos, disponiblesMax)
		if errAdj != nil {
			return riaPropuesta{}, errAdj
		}
		nombresAdj := make([]string, 0, len(resueltos))
		for _, adj := range resueltos {
			adjIDs = append(adjIDs, adj.ID)
			nombresAdj = append(nombresAdj, adj.Nombre)
		}
		if len(nombresAdj) > 0 {
			lineas = append(lineas, "Adjuntar referencias: "+strings.Join(nombresAdj, ", "))
		}
	}
	if len(campos) == 0 && len(adjIDs) == 0 {
		return riaPropuesta{}, store.ErrValidation
	}
	if len(campos) > 0 {
		if _, f := a.editarTareaCompartida(ctx, p, t.ID, campos, true); f != nil {
			return riaPropuesta{}, f
		}
	}
	return propuestaRIA(camposTareaRIA{ID: t.ID, Campos: campos, RIAAdjuntos: adjIDs}, strings.Join(lineas, "\n"))
}

func (a *API) ejecutarEditarTareaRIA(ctx context.Context, p *store.Perfil, q camposTareaRIA) (store.ResultadoAccionRIA, error) {
	var t *store.Tarea
	if len(q.Campos) > 0 {
		var f *falloFlujo
		t, f = a.editarTareaCompartida(ctx, p, q.ID, q.Campos, false)
		if f != nil {
			return store.ResultadoAccionRIA{}, f
		}
	} else {
		var err error
		t, err = a.Store.ObtenerTareaPorID(ctx, q.ID)
		if err != nil {
			return store.ResultadoAccionRIA{}, err
		}
	}
	adjuntados := 0
	var avisoAdjunto string
	for _, adjID := range q.RIAAdjuntos {
		if _, err := a.copiarAdjuntoRIAAAsignacion(ctx, p, t, adjID); err != nil {
			avisoAdjunto = " (no pude adjuntar uno de los archivos: " + errorHerramientaRIA(err) + ")"
			break
		}
		adjuntados++
	}
	msg := "Listo, actualicé la tarea «" + recortar(t.Titulo, 120) + "»"
	if adjuntados == 1 {
		msg += " y agregué 1 archivo de referencia"
	} else if adjuntados > 1 {
		msg += fmt.Sprintf(" y agregué %d archivos de referencia", adjuntados)
	}
	msg += "." + avisoAdjunto
	return store.ResultadoAccionRIA{Mensaje: msg, Enlace: referenciaRutaRIA(t)}, nil
}

func notaRIA(txt string) (string, error) {
	nota := strings.TrimSpace(txt)
	if nota == "" || strings.ContainsRune(nota, 0) || utf8.RuneCountInString(nota) > 500 {
		return "", problemaFlujo(400, "nota_invalida", "Escribe una nota de entre 1 y 500 caracteres.")
	}
	return nota, nil
}

func (a *API) prepararNotaClienteRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q struct {
		Cliente string `json:"cliente"`
		Nota    string `json:"nota"`
	}
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	nota, e := notaRIA(q.Nota)
	if e != nil {
		return riaPropuesta{}, e
	}
	c, e := a.buscarClienteRIA(ctx, q.Cliente, false)
	if e != nil {
		return riaPropuesta{}, e
	}
	// Fecha HH:MM, separador y salto de línea; el store vuelve a comprobarlo de forma atómica.
	anterior := 0
	if c.Notas != nil && *c.Notas != "" {
		anterior = utf8.RuneCountInString(*c.Notas) + 1
	}
	if anterior+19+utf8.RuneCountInString(nota) > store.MaxNotasCliente {
		return riaPropuesta{}, store.ErrNotasClienteLlenas
	}
	return propuestaRIA(notaClienteRIA{c.ID, nota}, "Anotar en «"+c.Nombre+"»:\n"+nota)
}

func (a *API) ejecutarNotaClienteRIA(ctx context.Context, p *store.Perfil, q notaClienteRIA) (store.ResultadoAccionRIA, error) {
	e := a.Store.AnotarClienteRIA(ctx, p.ID, q.ID, q.Nota)
	return store.ResultadoAccionRIA{Mensaje: "Listo, agregué la nota a la ficha del cliente.", Enlace: fmt.Sprintf("/clientes/%d", q.ID)}, e
}

type altaClienteRIA struct {
	Nombre string `json:"nombre"`
}

func (a *API) prepararCrearClienteRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q altaClienteRIA
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	c, f := a.crearClienteCompartido(ctx, p, q.Nombre, true)
	if f != nil {
		return riaPropuesta{}, f
	}
	return propuestaRIA(altaClienteRIA{c.Nombre}, "Crear cliente: "+c.Nombre)
}

func (a *API) ejecutarCrearClienteRIA(ctx context.Context, p *store.Perfil, q altaClienteRIA) (store.ResultadoAccionRIA, error) {
	c, f := a.crearClienteCompartido(ctx, p, q.Nombre, false)
	if f != nil {
		return store.ResultadoAccionRIA{}, f
	}
	return store.ResultadoAccionRIA{Mensaje: "Listo, creé el cliente «" + c.Nombre + "».", Enlace: fmt.Sprintf("/clientes/%d", c.ID)}, nil
}

func (a *API) prepararComentarioRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q struct {
		refTareaRIA
		Nota string `json:"nota"`
	}
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	nota, e := notaRIA(q.Nota)
	if e != nil {
		return riaPropuesta{}, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q.refTareaRIA)
	if e != nil {
		return riaPropuesta{}, e
	}
	return propuestaRIA(notaTareaRIA{t.ID, nota}, "Comentar en «"+t.Titulo+"»:\n"+nota)
}

func (a *API) ejecutarComentarioRIA(ctx context.Context, p *store.Perfil, q notaTareaRIA) (store.ResultadoAccionRIA, error) {
	e := a.Store.ComentarTarea(ctx, p.ID, q.ID, q.Nota)
	return store.ResultadoAccionRIA{Mensaje: "Listo, dejé el comentario en el historial.", Enlace: referenciaRutaRIA(&store.Tarea{ID: q.ID})}, e
}

func (a *API) prepararMarcarHechaRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q struct {
		refTareaRIA
		Nota    *string `json:"nota"`
		Minutos *int    `json:"minutos"`
		Metodo  *string `json:"metodo_entrega"`
		Enlace  *string `json:"enlace_medios"`
	}
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q.refTareaRIA)
	if e != nil {
		return riaPropuesta{}, e
	}
	// La pantalla obliga a elegir un método o un enlace. RIA no puede
	// inventar cómo se entregó el trabajo ni hacer el envío por WhatsApp.
	metodo := strings.ToLower(strings.TrimSpace(textoDrive(q.Metodo)))
	if metodo == "" && strings.TrimSpace(textoDrive(q.Enlace)) != "" {
		metodo = "drive"
	}
	if metodo == "" {
		return riaPropuesta{}, problemaFlujo(400, "metodo_requerido", "Indica si ya lo entregaste por WhatsApp o proporciona el enlace de Google Drive.")
	}
	q.Metodo = &metodo
	datos := entradaMarcarHecha{Nota: q.Nota, Cantidad: q.Minutos, MetodoEntrega: q.Metodo, EnlaceMedios: q.Enlace}
	if _, f := a.marcarHechaCompartida(ctx, p, t.ID, datos, true); f != nil {
		return riaPropuesta{}, f
	}
	texto := "Marcar como hecha: " + t.Titulo
	if q.Minutos != nil && t.Tipo != nil && t.Tipo.Unidad == "minuto" {
		texto += fmt.Sprintf(" · %d minutos", *q.Minutos)
	}
	if q.Metodo != nil && strings.TrimSpace(*q.Metodo) != "" {
		texto += "\nEntrega: " + *q.Metodo
	}
	if q.Enlace != nil && (q.Metodo == nil || !strings.EqualFold(strings.TrimSpace(*q.Metodo), "whatsapp")) {
		texto += "\nEnlace: " + *q.Enlace
	}
	if q.Nota != nil && strings.TrimSpace(*q.Nota) != "" {
		texto += "\nNota: " + strings.TrimSpace(*q.Nota)
	}
	return propuestaRIA(entregaTareaRIA{t.ID, datos}, texto)
}

func (a *API) ejecutarMarcarHechaRIA(ctx context.Context, p *store.Perfil, q entregaTareaRIA) (store.ResultadoAccionRIA, error) {
	t, f := a.marcarHechaCompartida(ctx, p, q.ID, q.Datos, false)
	if f != nil {
		return store.ResultadoAccionRIA{}, f
	}
	return store.ResultadoAccionRIA{Mensaje: "Listo, marqué la tarea como hecha y quedó en revisión.", Enlace: referenciaRutaRIA(t)}, nil
}

func (a *API) prepararArchivarRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q refTareaRIA
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q)
	if e != nil {
		return riaPropuesta{}, e
	}
	if !store.PuedeArchivarTarea(t.Estado, p.EsAdmin) {
		return riaPropuesta{}, problemaFlujo(409, "estado_invalido", "Solo puedes archivar trabajos terminados.")
	}
	texto := "Archivar tarea: " + t.Titulo
	if !p.EsAdmin {
		texto += " · Solo se ocultará en tu lista"
	}
	return propuestaRIA(archivarTareaRIA{t.ID}, texto)
}

func (a *API) ejecutarArchivarRIA(ctx context.Context, p *store.Perfil, q archivarTareaRIA) (store.ResultadoAccionRIA, error) {
	e := a.Store.ArchivarTarea(ctx, q.ID, p.ID, true)
	if e == store.ErrConflict {
		e = problemaFlujo(409, "estado_invalido", "Solo puedes archivar trabajos terminados.")
	}
	return store.ResultadoAccionRIA{Mensaje: "Listo, archivé la tarea. No la borré.", Enlace: referenciaRutaRIA(&store.Tarea{ID: q.ID})}, e
}

func (a *API) prepararCancelarRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (riaPropuesta, error) {
	var q refTareaRIA
	if e := argsRIA(raw, &q); e != nil {
		return riaPropuesta{}, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q)
	if e != nil {
		return riaPropuesta{}, e
	}
	if t.Estado != store.EstadoTareaPendiente && t.Estado != store.EstadoTareaRechazada {
		return riaPropuesta{}, problemaFlujo(409, "estado_invalido", "Solo se cancelan trabajos pendientes o devueltos. Si ya terminó, puedes archivarlo.")
	}
	return propuestaRIA(cancelarTareaRIA{t.ID}, "Cancelar tarea: "+t.Titulo+" · No se borra; queda como cancelada")
}

func (a *API) ejecutarCancelarRIA(ctx context.Context, p *store.Perfil, q cancelarTareaRIA) (store.ResultadoAccionRIA, error) {
	t, e := a.Store.ObtenerTareaPorID(ctx, q.ID)
	if e != nil {
		return store.ResultadoAccionRIA{}, e
	}
	if t.Estado != store.EstadoTareaPendiente && t.Estado != store.EstadoTareaRechazada {
		return store.ResultadoAccionRIA{}, problemaFlujo(409, "estado_invalido", "Solo se cancelan trabajos pendientes o devueltos.")
	}
	cancelada, e := a.Store.CancelarTarea(ctx, q.ID, p.ID)
	if e != nil {
		return store.ResultadoAccionRIA{}, e
	}
	if cancelada.AsignadoA != p.ID {
		a.avisar(ctx, cancelada.AsignadoA, AvisoPush{Titulo: "Se canceló un trabajo", Cuerpo: datosAvisoTarea(cancelada), URL: urlTarea(q.ID), Etiqueta: "tarea-cancelada"}, fmt.Sprintf("tarea-cancelada:%d", q.ID))
	}
	return store.ResultadoAccionRIA{Mensaje: "Listo, cancelé la tarea.", Enlace: referenciaRutaRIA(&store.Tarea{ID: q.ID})}, nil
}
