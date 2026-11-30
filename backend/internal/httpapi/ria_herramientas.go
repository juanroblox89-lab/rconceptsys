package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"

	"rconceptsys/backend/internal/store"
)

const limiteFilasRIA = 20

type riaHerramienta struct {
	Nombre, Descripcion string
	Esquema             map[string]any
	Escribe             bool
	Permiso             func(*store.Perfil) bool
	Ejecutar            func(context.Context, *store.Perfil, json.RawMessage) (any, error)
	Preparar            func(context.Context, *store.Perfil, json.RawMessage) (riaPropuesta, error)
	Progreso            string
}

type riaPropuesta struct {
	Args    json.RawMessage
	Resumen string
}

func esquemaRIA(obligatorios string, campos ...string) map[string]any {
	propiedades := map[string]any{}
	for i := 0; i < len(campos); i += 2 {
		nombre, descripcion := campos[i], campos[i+1]
		if nombre == "adjuntos" {
			propiedades[nombre] = map[string]any{
				"type":        "array",
				"items":       map[string]string{"type": "string"},
				"description": descripcion,
			}
			continue
		}
		tipo := "string"
		switch nombre {
		case "vencidas", "archivadas":
			tipo = "boolean"
		case "minutos":
			tipo = "integer"
		}
		propiedades[nombre] = map[string]string{"type": tipo, "description": descripcion}
	}
	s := map[string]any{"type": "object", "properties": propiedades, "additionalProperties": false}
	if obligatorios != "" {
		s["required"] = strings.Fields(obligatorios)
	}
	return s
}

func aprobadoRIA(p *store.Perfil) bool { return p != nil && p.Estado == store.EstadoAprobado }
func adminRIA(p *store.Perfil) bool    { return aprobadoRIA(p) && p.EsAdmin }
func camaraRIA(p *store.Perfil) bool {
	return aprobadoRIA(p) && slices.ContainsFunc(p.Roles, func(r store.Rol) bool { return r.Clave == "camarografo" && r.Activo })
}

func (a *API) herramientasRIA(grupo bool, ahora time.Time) []riaHerramienta {
	leer := func(n, d, progreso string, s map[string]any, permiso func(*store.Perfil) bool, f func(context.Context, *store.Perfil, json.RawMessage) (any, error)) riaHerramienta {
		return riaHerramienta{Nombre: n, Descripcion: d, Esquema: s, Permiso: permiso, Ejecutar: f, Progreso: progreso}
	}
	listado := []riaHerramienta{
		leer("listar_clientes", "Lista clientes del directorio; filtra por nombre.", "Buscando clientes…", esquemaRIA("", "texto", "Nombre completo o parcial"), aprobadoRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
			return a.listarClientesHerramienta(ctx, p, raw, grupo)
		}),
		leer("tipos_trabajo", "Lista los tipos de trabajo activos, su rol y unidad; úsalo para identificar el tipo antes de crear una tarea.", "Consultando tipos de trabajo…", esquemaRIA(""), aprobadoRIA, a.tiposTrabajoRIA),
		leer("listar_tareas", "Lista trabajos visibles. Filtra por fecha límite en Bogotá. Sin filtros de archivo, omite archivados; para trabajos que faltan por entregar usa pendiente o rechazada. Para hoy pasa la misma fecha en desde y hasta.", "Consultando tareas…", esquemaRIA("", "cliente", "Nombre de un cliente", "asignado", "Nombre de la persona (o yo)", "estado", "pendiente, rechazada, hecha, aceptada o cancelada", "desde", "Fecha inicial de entrega (YYYY-MM-DD o relativa)", "hasta", "Fecha final de entrega (YYYY-MM-DD o relativa)", "vencidas", "Solo trabajos abiertos cuyo plazo pasó", "archivadas", "true: solo archivadas; false u omitido: solo activas en la lista"), aprobadoRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
			return a.listarTareasRIA(ctx, p, raw, grupo, ahora)
		}),
	}
	if grupo {
		return listado
	}
	listado = append(listado,
		leer("ver_cliente", "Consulta la ficha y publicaciones de trabajos visibles de un cliente.", "Buscando cliente…", esquemaRIA("cliente", "cliente", "Nombre del cliente"), aprobadoRIA, a.verClienteRIA),
		leer("ver_tarea", "Consulta detalle, fecha, hora e historial de una tarea visible. Usa el título exacto devuelto por listar_tareas.", "Abriendo la tarea…", esquemaRIA("tarea", "tarea", "Título exacto de la tarea", "asignado", "Nombre para distinguir trabajos con el mismo título", "cliente", "Nombre para distinguir trabajos con el mismo título"), aprobadoRIA, a.verTareaRIA),
		leer("listar_equipo", "Lista personas aprobadas con su nombre y roles.", "Consultando el equipo…", esquemaRIA(""), aprobadoRIA, a.listarEquipoRIA),
		leer("mis_estadisticas", "Consulta tus estadísticas de grabación. Sin fechas devuelve los acumulados.", "Consultando tus estadísticas…", esquemaRIA("", "desde", "YYYY-MM-DD; requiere hasta", "hasta", "YYYY-MM-DD; requiere desde"), camaraRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
			return a.estadisticasHerramientaRIA(ctx, p, raw, false, ahora)
		}),
		leer("estadisticas_admin", "Consulta estadísticas del equipo. Rango por defecto: últimos 30 días.", "Consultando estadísticas del equipo…", esquemaRIA("", "desde", "YYYY-MM-DD", "hasta", "YYYY-MM-DD"), adminRIA, func(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
			return a.estadisticasHerramientaRIA(ctx, p, raw, true, ahora)
		}),
		leer("mis_pagos", "Consulta el valor pendiente de tu factura abierta, si existe. No hace pagos.", "Consultando tu factura…", esquemaRIA(""), aprobadoRIA, a.misPagosRIA),
	)
	return append(listado, a.escriturasRIA(ahora)...)
}

func argsRIA(raw json.RawMessage, destino any) error {
	texto := bytes.TrimSpace(raw)
	if len(texto) == 0 || len(texto) > maxBytesDatosTarea || texto[0] != '{' {
		return store.ErrValidation
	}
	d := json.NewDecoder(bytes.NewReader(texto))
	d.DisallowUnknownFields()
	if d.Decode(destino) != nil || d.Decode(new(any)) != io.EOF {
		return store.ErrValidation
	}
	return nil
}

func claveBusquedaRIA(s string) string { return strings.ReplaceAll(normalizarClienteRIA(s), " ", "") }

func buscarNombreRIA[T any](filas []T, consulta string, nombre func(T) string) (T, error) {
	var cero T
	clave := claveBusquedaRIA(consulta)
	if clave == "" {
		return cero, store.ErrValidation
	}
	exactos, parciales := []T{}, []T{}
	for _, f := range filas {
		n := claveBusquedaRIA(nombre(f))
		if n == clave {
			exactos = append(exactos, f)
		} else if strings.Contains(n, clave) {
			parciales = append(parciales, f)
		}
	}
	if len(exactos) > 0 {
		parciales = exactos
	}
	switch len(parciales) {
	case 0:
		return cero, store.ErrNotFound
	case 1:
		return parciales[0], nil
	default:
		ns := []string{}
		for _, f := range parciales[:min(len(parciales), 5)] {
			ns = append(ns, recortar(nombre(f), 100))
		}
		return cero, problemaFlujo(409, "coincidencias", "Hay varias coincidencias. Indica cuál: "+strings.Join(ns, ", ")+".")
	}
}

func (a *API) buscarClienteRIA(ctx context.Context, nombre string, activos bool) (*store.Cliente, error) {
	c, e := a.Store.ListarClientes(ctx, activos)
	if e != nil {
		return nil, e
	}
	cliente, err := buscarNombreRIA(c, nombre, func(c *store.Cliente) string { return c.Nombre })
	if err == store.ErrNotFound {
		if m := clientesMencionadosRIA(nombre, c); len(m) == 1 {
			return m[0], nil
		}
	}
	return cliente, err
}

func (a *API) buscarAsignadoRIA(ctx context.Context, p *store.Perfil, nombre string, soloPropia bool) (*store.Perfil, error) {
	clave := claveBusquedaRIA(nombre)
	propia := map[string]bool{"yo": true, "mi": true, "me": true, "parami": true, "ami": true, "conmigo": true}
	if propia[clave] || clave == claveBusquedaRIA(p.Nombre) {
		return p, nil
	}
	if soloPropia {
		return nil, store.ErrForbidden
	}
	personas, e := a.Store.ListarEquipo(ctx)
	if e != nil {
		return nil, e
	}
	return buscarNombreRIA(personas, nombre, func(p *store.Perfil) string { return p.Nombre })
}

func limpioRIA(s string, maximo int) string { return textoRIAGrupo(s, maximo) }

func (a *API) listarClientesHerramienta(ctx context.Context, p *store.Perfil, raw json.RawMessage, grupo bool) (any, error) {
	var f struct {
		Texto string `json:"texto"`
	}
	if e := argsRIA(raw, &f); e != nil {
		return nil, e
	}
	clientes, e := a.Store.ListarClientes(ctx, grupo || !p.EsAdmin)
	if e != nil {
		return nil, e
	}
	filas := []map[string]any{}
	q := claveBusquedaRIA(f.Texto)
	for _, c := range clientes {
		if !strings.Contains(claveBusquedaRIA(c.Nombre), q) {
			continue
		}
		filas = append(filas, map[string]any{"nombre": limpioRIA(c.Nombre, 80), "activo": c.Activo})
		if len(filas) > limiteFilasRIA {
			break
		}
	}
	if len(filas) == 0 && q != "" {
		// "los del tizón", "la villa": se busca por palabra distintiva del nombre.
		for _, c := range clientesMencionadosRIA(f.Texto, clientes) {
			filas = append(filas, map[string]any{"nombre": limpioRIA(c.Nombre, 80), "activo": c.Activo})
		}
	}
	return filasRIA(filas), nil
}

func (a *API) tiposTrabajoRIA(ctx context.Context, _ *store.Perfil, raw json.RawMessage) (any, error) {
	if err := argsRIA(raw, &struct{}{}); err != nil {
		return nil, err
	}
	tipos, e := a.Store.ListarTiposTrabajo(ctx, true)
	if e != nil {
		return nil, e
	}
	filas := []map[string]any{}
	for _, t := range tipos[:min(len(tipos), limiteFilasRIA+1)] {
		f := map[string]any{"nombre": limpioRIA(t.Nombre, 80), "unidad": t.Unidad}
		if t.Rol != nil {
			f["rol"] = limpioRIA(t.Rol.Nombre, 80)
		}
		filas = append(filas, f)
	}
	return filasRIA(filas), nil
}

func filasRIA[T any](filas []T) map[string]any {
	return map[string]any{"filas": filas[:min(len(filas), limiteFilasRIA)], "hay_mas": len(filas) > limiteFilasRIA}
}

type filtroTrabajoRIA struct {
	Cliente    string            `json:"cliente"`
	Asignado   string            `json:"asignado"`
	Estado     store.EstadoTarea `json:"estado"`
	Desde      string            `json:"desde"`
	Hasta      string            `json:"hasta"`
	Vencidas   bool              `json:"vencidas"`
	Archivadas bool              `json:"archivadas"`
}

func (a *API) alcanceTareasRIA(ctx context.Context, p *store.Perfil, cliente, asignado string, grupo bool) (store.FiltroTareas, error) {
	propia := grupo || !p.EsAdmin
	f := store.FiltroTareas{Limite: limiteFilasRIA + 1, ArchivoPersonal: !p.EsAdmin}
	if propia {
		f.AsignadoA = &p.ID
		if grupo {
			f.ArchivoPersonal = true
		}
	}
	if cliente != "" {
		c, e := a.buscarClienteRIA(ctx, cliente, propia)
		if e != nil {
			return f, e
		}
		f.ClienteID = &c.ID
	}
	if asignado != "" {
		persona, e := a.buscarAsignadoRIA(ctx, p, asignado, propia)
		if e != nil {
			return f, e
		}
		f.AsignadoA = &persona.ID
	}
	return f, nil
}

func (a *API) listarTareasRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage, grupo bool, ahora time.Time) (any, error) {
	var q filtroTrabajoRIA
	if e := argsRIA(raw, &q); e != nil {
		return nil, e
	}
	f, e := a.alcanceTareasRIA(ctx, p, q.Cliente, q.Asignado, grupo)
	if e != nil {
		return nil, e
	}
	switch q.Estado {
	case "":
	case store.EstadoTareaPendiente, store.EstadoTareaHecha, store.EstadoTareaAceptada, store.EstadoTareaRechazada, store.EstadoTareaCancelada:
		f.Estado = &q.Estado
	default:
		return nil, store.ErrValidation
	}
	if q.Desde != "" {
		f.DesdeLimite, e = resolverFechaRIA(q.Desde, ahora)
		if e != nil {
			return nil, e
		}
	}
	if q.Hasta != "" {
		f.HastaLimite, e = resolverFechaRIA(q.Hasta, ahora)
		if e != nil {
			return nil, e
		}
	}
	if f.DesdeLimite != "" && f.HastaLimite != "" && f.DesdeLimite > f.HastaLimite {
		return nil, store.ErrValidation
	}
	f.SoloArchivadas = q.Archivadas
	if q.Vencidas {
		f.VencidaAntesDe = &ahora
	}
	tareas, e := a.Store.ListarTareas(ctx, f)
	if e != nil {
		return nil, e
	}
	filas := []map[string]any{}
	for _, t := range tareas {
		if (grupo || !p.EsAdmin) && t.AsignadoA != p.ID {
			continue
		}
		filas = append(filas, filaTareaRIA(t, false, grupo))
	}
	return filasRIA(filas), nil
}

func filaTareaRIA(t *store.Tarea, detalle, grupo bool) map[string]any {
	f := map[string]any{"titulo": limpioRIA(t.Titulo, 120), "estado": t.Estado}
	if plazo := t.PlazoEntrega(); plazo != nil {
		f["fecha_limite"] = plazo.In(store.LocBogota).Format("2006-01-02")
		f["hora_limite"] = plazo.In(store.LocBogota).Format("15:04")
	}
	if t.Cliente != nil && (!grupo || t.Cliente.Activo) {
		f["cliente"] = limpioRIA(t.Cliente.Nombre, 80)
	}
	if t.Tipo != nil {
		f["tipo"] = limpioRIA(t.Tipo.Nombre, 80)
	}
	if grupo {
		return f
	}
	if t.Asignado != nil {
		f["asignado"] = limpioRIA(t.Asignado.Nombre, 80)
	}
	if detalle {
		if t.Descripcion != nil {
			f["descripcion"] = limpioRIA(*t.Descripcion, 350)
		}
		if t.Guion != "" {
			f["guion_extracto"] = limpioRIA(extractoGuionRIA(t.Guion), 180)
		}
		if t.NotaPersona != nil {
			f["nota_entrega"] = limpioRIA(*t.NotaPersona, 200)
		}
		if t.MotivoRechazo != nil {
			f["motivo_devolucion"] = limpioRIA(*t.MotivoRechazo, 200)
		}
	}
	return f
}

type refTareaRIA struct {
	Tarea    string `json:"tarea"`
	Asignado string `json:"asignado,omitempty"`
	Cliente  string `json:"cliente,omitempty"`
}

func (a *API) resolverTareaRIA(ctx context.Context, p *store.Perfil, q refTareaRIA) (*store.Tarea, error) {
	f, e := a.alcanceTareasRIA(ctx, p, q.Cliente, q.Asignado, false)
	if e != nil {
		return nil, e
	}
	f.TituloExacto = strings.TrimSpace(q.Tarea)
	if f.TituloExacto == "" {
		return nil, store.ErrValidation
	}
	f.IncluirArchivadas = true
	f.Limite = 2
	ts, e := a.Store.ListarTareas(ctx, f)
	if e != nil {
		return nil, e
	}
	if len(ts) == 0 {
		return nil, store.ErrNotFound
	}
	if len(ts) != 1 {
		return nil, problemaFlujo(409, "coincidencias", "Hay varias tareas con ese título. Indica también el cliente o la persona. Si aún coinciden, haz el cambio en Trabajos.")
	}
	if !p.EsAdmin && ts[0].AsignadoA != p.ID {
		return nil, store.ErrNotFound
	}
	return ts[0], nil
}

func (a *API) verTareaRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
	var q refTareaRIA
	if e := argsRIA(raw, &q); e != nil {
		return nil, e
	}
	t, e := a.resolverTareaRIA(ctx, p, q)
	if e != nil {
		return nil, e
	}
	f := filaTareaRIA(t, true, false)
	h, e := a.Store.ObtenerHistorialTarea(ctx, t.ID)
	if e != nil {
		return nil, e
	}
	filas := []map[string]any{}
	for _, v := range h[max(0, len(h)-limiteFilasRIA):] {
		fila := map[string]any{"evento": v.Evento, "detalle": limpioRIA(v.Detalle, 200), "autor": limpioRIA(v.ActorNombre, 80), "fecha": v.CreadoEn.In(store.LocBogota).Format("2006-01-02 15:04")}
		if v.Nota != nil {
			fila["nota"] = limpioRIA(*v.Nota, 200)
		}
		if v.Motivo != nil {
			fila["motivo"] = limpioRIA(*v.Motivo, 200)
		}
		filas = append(filas, fila)
	}
	f["historial"], f["hay_mas_historial"] = filas, len(h) > limiteFilasRIA
	return f, nil
}

func (a *API) verClienteRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
	var q struct {
		Cliente string `json:"cliente"`
	}
	if e := argsRIA(raw, &q); e != nil {
		return nil, e
	}
	c, e := a.buscarClienteRIA(ctx, q.Cliente, !p.EsAdmin)
	if e != nil {
		return nil, e
	}
	f := map[string]any{"nombre": limpioRIA(c.Nombre, 80), "activo": c.Activo, "redes": c.Redes[:min(len(c.Redes), 8)]}
	if c.Descripcion != nil {
		f["negocio"] = limpioRIA(*c.Descripcion, 500)
	}
	if p.EsAdmin {
		if c.Notas != nil {
			f["notas"] = limpioRIA(*c.Notas, 700)
		}
		if c.Paquete != nil {
			f["paquete"] = limpioRIA(*c.Paquete, 80)
		}
	}
	filtro := store.FiltroTareas{ClienteID: &c.ID, IncluirArchivadas: true, Limite: limiteFilasRIA + 1}
	if !p.EsAdmin {
		filtro.AsignadoA = &p.ID
	}
	ts, e := a.Store.ListarTareas(ctx, filtro)
	if e != nil {
		return nil, e
	}
	trabajos := []map[string]any{}
	publicaciones := []map[string]string{}
	for _, t := range ts {
		if !p.EsAdmin && t.AsignadoA != p.ID {
			continue
		}
		trabajos = append(trabajos, filaTareaRIA(t, true, false))
		for _, pub := range t.Publicaciones {
			if len(publicaciones) == limiteFilasRIA {
				break
			}
			if len(pub.URL) <= 400 {
				publicaciones = append(publicaciones, map[string]string{"trabajo": limpioRIA(t.Titulo, 120), "red": limpioRIA(pub.Red, 35), "url": pub.URL})
			}
		}
	}
	f["trabajos_recientes"], f["publicaciones"] = filasRIA(trabajos), publicaciones
	return f, nil
}

func (a *API) listarEquipoRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
	if e := argsRIA(raw, &struct{}{}); e != nil {
		return nil, e
	}
	eq, e := a.Store.ListarEquipo(ctx)
	if e != nil {
		return nil, e
	}
	filas := []map[string]any{}
	for _, m := range eq[:min(len(eq), limiteFilasRIA+1)] {
		roles := []string{}
		for _, r := range m.Roles {
			if r.Activo {
				roles = append(roles, limpioRIA(r.Nombre, 80))
			}
		}
		if m.EsAdmin {
			roles = append(roles, "Administrador")
		}
		f := map[string]any{"nombre": limpioRIA(m.Nombre, 80), "roles": roles}
		if p.EsAdmin {
			f["correo"] = m.Correo
		}
		filas = append(filas, f)
	}
	return filasRIA(filas), nil
}

func (a *API) misPagosRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage) (any, error) {
	if e := argsRIA(raw, &struct{}{}); e != nil {
		return nil, e
	}
	f, e := a.Store.ObtenerFacturaAbierta(ctx, p.ID)
	if errors.Is(e, store.ErrNotFound) || (e == nil && f == nil) {
		return map[string]bool{"factura_abierta": false}, nil
	}
	if e != nil {
		return nil, e
	}
	return map[string]any{"factura_abierta": true, "pendiente_cop": f.Total, "desde": f.CreadaEn.In(store.LocBogota).Format("2006-01-02")}, nil
}

func (a *API) estadisticasHerramientaRIA(ctx context.Context, p *store.Perfil, raw json.RawMessage, admin bool, ahora time.Time) (any, error) {
	var q struct {
		Desde string `json:"desde"`
		Hasta string `json:"hasta"`
	}
	if e := argsRIA(raw, &q); e != nil {
		return nil, e
	}
	if !admin {
		f, e := filtroEstadisticasYo(q.Desde, q.Hasta)
		if e != nil {
			return nil, e
		}
		s, err := a.Store.ObtenerEstadisticasYo(ctx, p.ID, f)
		if err != nil {
			return nil, err
		}
		filas := []map[string]any{}
		for _, v := range s.PorTipo[:min(len(s.PorTipo), limiteFilasRIA+1)] {
			filas = append(filas, map[string]any{"tipo": limpioRIA(v.Nombre, 80), "trabajos": v.Trabajos, "minutos": v.Minutos, "valor_cop": v.Valor})
		}
		return map[string]any{"rango": s.Rango, "trabajos": s.Trabajos, "minutos": s.Minutos, "valor_cop": s.Valor, "este_mes": s.EsteMes, "total": s.Total, "por_tipo": filasRIA(filas)}, nil
	}
	f, e := filtroEstadisticasAdmin(q.Desde, q.Hasta, "", ahora)
	if e != nil {
		return nil, e
	}
	s, err := a.Store.ObtenerEstadisticasAdmin(ctx, f)
	if err != nil {
		return nil, err
	}
	personas, clientes, tipos := []map[string]any{}, []map[string]any{}, []map[string]any{}
	fila := func(nombre string, trabajos, minutos int, valor int64) map[string]any {
		return map[string]any{"nombre": limpioRIA(nombre, 80), "trabajos": trabajos, "minutos": minutos, "valor_cop": valor}
	}
	for _, v := range s.PorPersona[:min(len(s.PorPersona), limiteFilasRIA)] {
		personas = append(personas, fila(v.Nombre, v.Trabajos, v.Minutos, v.Valor))
	}
	for _, v := range s.PorCliente[:min(len(s.PorCliente), limiteFilasRIA)] {
		clientes = append(clientes, fila(v.Nombre, v.Trabajos, v.Minutos, v.Valor))
	}
	for _, v := range s.PorTipo[:min(len(s.PorTipo), limiteFilasRIA)] {
		tipos = append(tipos, fila(v.Nombre, v.Trabajos, v.Minutos, v.Valor))
	}
	return map[string]any{"rango": s.Rango, "totales": s.Totales, "por_persona": personas, "por_cliente": clientes, "por_tipo": tipos, "hay_mas": s.HayMas}, nil
}

func errorHerramientaRIA(err error) string {
	var f *falloFlujo
	switch {
	case errors.As(err, &f):
		return f.mensaje
	case errors.Is(err, store.ErrNotFound):
		return "No encontré ese dato entre los que puedes consultar. Revisa el nombre o el título."
	case errors.Is(err, store.ErrForbidden):
		return "No tienes permiso para esa acción."
	case errors.Is(err, store.ErrNotasClienteLlenas):
		return "No hay espacio para otra nota sin borrar las anteriores. Revisa la ficha del cliente."
	case errors.Is(err, store.ErrValidation):
		return "Revisa los datos solicitados, el formato de las fechas y los campos obligatorios."
	default:
		return "No se pudo completar la consulta. Inténtalo de nuevo."
	}
}

func datosJSONRIA(v any) string {
	b, e := json.Marshal(v)
	if e != nil || len(b) > 48*1024 {
		return `{"error":"El resultado excedió el tamaño de una consulta. Usa filtros más específicos."}`
	}
	return string(b)
}

func propuestaRIA(args any, resumen string) (riaPropuesta, error) {
	b, e := json.Marshal(args)
	return riaPropuesta{Args: b, Resumen: resumen}, e
}

func referenciaRutaRIA(t *store.Tarea) string { return fmt.Sprintf("/trabajos/%d?desde=tareas", t.ID) }
