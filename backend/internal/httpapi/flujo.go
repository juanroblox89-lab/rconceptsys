package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"rconceptsys/backend/internal/store"
	"slices"
	"strconv"
	"strings"
	"time"
)

// FechaEntrega usa días civiles de Bogotá, no intervalos de 24 h desde la hora actual.
func FechaEntrega(fecha *string, ahora time.Time) string {
	if fecha == nil || *fecha == "" {
		return "sin fecha"
	}
	d, err := time.ParseInLocation("2006-01-02", *fecha, store.LocBogota)
	if err != nil {
		return "sin fecha"
	}
	dias := int(d.Sub(store.InicioDiaBogota(ahora)).Hours() / 24)
	switch dias {
	case 0:
		return "para hoy"
	case 1:
		return "para mañana"
	case 2:
		return "para pasado mañana"
	}
	diasSemana := []string{"domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"}
	if dias < 0 {
		return "venció el " + diasSemana[d.Weekday()] + fmt.Sprintf(" %d", d.Day())
	}
	return "para el " + diasSemana[d.Weekday()] + fmt.Sprintf(" %d", d.Day())
}

func (a *API) handleAdminGetTarea(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, 400, "id_invalido", "No encontramos ese trabajo.")
		return
	}
	t, err := a.Store.ObtenerTareaPorID(r.Context(), id)
	if err == store.ErrNotFound {
		ResponderError(w, 404, "tarea_no_encontrada", "No encontramos ese trabajo.")
		return
	}
	if err != nil {
		ResponderError(w, 500, "error_trabajo", "No pudimos cargar ese trabajo.")
		return
	}
	if hist, e := a.Store.ObtenerHistorialTarea(r.Context(), id); e == nil {
		t.Historial = hist
	}
	if t.Estado == store.EstadoTareaHecha {
		if yo := a.usuarioActual(r); yo != nil {
			_ = a.Store.MarcarAsignacionesVistas(r.Context(), yo.ID, []int64{id})
		}
	}
	a.enriquecerTareasReferencias(r.Context(), []*store.Tarea{t})
	ResponderJSON(w, 200, t)
}

func (a *API) handleAdminPatchTarea(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, 400, "id_invalido", "No encontramos ese trabajo.")
		return
	}
	var datos map[string]json.RawMessage
	if leerJSONCuerpo(r, maxBytesDatosTarea, &datos) != nil {
		ResponderError(w, 400, "datos_invalidos", "Revisa los datos del trabajo.")
		return
	}
	actualizado, fallo := a.editarTareaCompartida(r.Context(), a.usuarioActual(r), id, datos, false)
	if fallo != nil {
		fallo.responder(w)
		return
	}
	ResponderJSON(w, 200, actualizado)
}

func (a *API) editarTareaCompartida(ctx context.Context, yo *store.Perfil, id int64, datos map[string]json.RawMessage, validar bool) (*store.Tarea, *falloFlujo) {
	if yo == nil || !yo.EsAdmin || yo.Estado != store.EstadoAprobado {
		return nil, problemaFlujo(403, "no_autorizado", "Solo un administrador puede editar trabajos.")
	}
	t, err := a.Store.ObtenerTareaPorID(ctx, id)
	if err != nil {
		return nil, problemaFlujo(404, "tarea_no_encontrada", "No encontramos ese trabajo.")
	}
	campos := map[string]any{}
	var forzar bool
	for k, raw := range datos {
		if k == "drive_referencias" {
			refs, err := validarReferenciasTrabajo(raw)
			if err != nil {
				return nil, problemaFlujo(400, "referencias_invalidas", err.Error())
			}
			if !validar {
				refs = a.enriquecerReferenciasTrabajo(ctx, refs)
			}
			if t.DriveReferencias == nil || !slices.Equal(refs, t.DriveReferencias) {
				campos[k] = refs
			}
			continue
		}
		var v any
		if json.Unmarshal(raw, &v) != nil {
			return nil, problemaFlujo(400, "datos_invalidos", "Revisa los datos del trabajo.")
		}
		switch k {
		case "forzar":
			var ok bool
			if forzar, ok = v.(bool); !ok {
				return nil, problemaFlujo(400, "datos_invalidos", "Revisa la confirmación de rol.")
			}
		case "tipo_id":
			n, ok := v.(float64)
			if !ok || n != float64(int(n)) {
				return nil, problemaFlujo(400, "tipo_invalido", "Selecciona un tipo de trabajo.")
			}
			tipo, e := a.Store.ObtenerTipoTrabajoPorID(ctx, int(n))
			if e != nil || !tipo.Activo {
				return nil, problemaFlujo(400, "tipo_invalido", "Selecciona un tipo de trabajo activo.")
			}
			campos[k] = int(n)
		case "asignado_a":
			s, ok := v.(string)
			if !ok {
				return nil, problemaFlujo(400, "persona_invalida", "Selecciona una persona.")
			}
			p, e := a.Store.ObtenerPerfilPorID(ctx, s)
			if e != nil || p.Estado != store.EstadoAprobado || p.EsAdmin {
				return nil, problemaFlujo(400, "persona_invalida", "Selecciona una persona aprobada del equipo.")
			}
			campos[k] = s
		case "guion":
			s, ok := v.(string)
			if !ok {
				return nil, problemaFlujo(400, "guion_invalido", "Escribe el guion como texto.")
			}
			guion, problemaGuion := normalizarGuion(s)
			if problemaGuion != nil {
				return nil, problemaGuion
			}
			campos[k] = guion
		case "hora_limite":
			h, ok := v.(string)
			hora, err := store.NormalizarHoraLimite(h)
			if h == "" {
				hora = ""
			}
			if !ok || err != nil {
				return nil, problemaFlujo(400, "hora_invalida", "Selecciona una hora de entrega válida.")
			}
			campos[k] = hora
		case "descripcion", "fecha_limite":
			s, ok := v.(string)
			if !ok || len([]rune(s)) > 1000 {
				return nil, problemaFlujo(400, "texto_invalido", "Revisa la descripción y la fecha.")
			}
			if k == "fecha_limite" {
				if _, e := time.Parse("2006-01-02", s); e != nil {
					return nil, problemaFlujo(400, "fecha_invalida", "Selecciona una fecha de entrega válida.")
				}
			}
			campos[k] = strings.TrimSpace(s)
		case "drive_carpeta_id":
			s, ok := v.(string)
			if !ok || !driveIDValido(s) {
				return nil, problemaFlujo(400, "carpeta_invalida", "Selecciona una carpeta válida de Drive.")
			}
			if e := a.verificarCarpetaCliente(ctx, t.ClienteID, s); e != nil {
				return nil, problemaFlujo(400, "carpeta_invalida", e.Error())
			}
			campos[k] = s
			campos["drive_carpeta_url"] = "https://drive.google.com/drive/folders/" + s
		default:
			return nil, problemaFlujo(400, "campo_no_permitido", "Ese dato no se puede cambiar desde aquí.")
		}
	}
	if t.Estado != store.EstadoTareaPendiente && t.Estado != store.EstadoTareaRechazada {
		return nil, problemaFlujo(409, "trabajo_cerrado", "Solo puedes editar trabajos pendientes o devueltos.")
	}
	if campos["tipo_id"] != nil || campos["asignado_a"] != nil {
		tipoID, personaID := t.TipoID, t.AsignadoA
		if v, ok := campos["tipo_id"].(int); ok {
			tipoID = v
		}
		if v, ok := campos["asignado_a"].(string); ok {
			personaID = v
		}
		if !forzar && (tipoID != t.TipoID || personaID != t.AsignadoA) {
			tipo, e1 := a.Store.ObtenerTipoTrabajoPorID(ctx, tipoID)
			persona, e2 := a.Store.ObtenerPerfilPorID(ctx, personaID)
			if e1 != nil || e2 != nil {
				return nil, problemaFlujo(400, "datos_invalidos", "Revisa el tipo de trabajo y la persona.")
			}
			if tipo.RolID != nil {
				coincide := false
				for _, rol := range persona.Roles {
					if rol.ID == *tipo.RolID {
						coincide = true
						break
					}
				}
				if !coincide {
					return nil, problemaFlujo(422, "rol_no_coincide", "La persona no tiene el rol de este trabajo.")
				}
			}
		}
	}
	tipoNuevo := t.Tipo
	if n, ok := campos["tipo_id"].(int); ok && n != t.TipoID {
		tipoNuevo, err = a.Store.ObtenerTipoTrabajoPorID(ctx, n)
		if err != nil {
			return nil, problemaFlujo(400, "tipo_invalido", "Elige un tipo de trabajo activo.")
		}
	}
	reglas := tipoNuevo.Reglas()
	if campos["tipo_id"] != nil || campos["guion"] != nil {
		guion := t.Guion
		if v, ok := campos["guion"].(string); ok {
			guion = v
		}
		if fallo := validarGuionTipo(reglas, guion); fallo != nil {
			return nil, fallo
		}
	}
	if h, ok := campos["hora_limite"].(string); ok && h == "" {
		if reglas.RequiereHoraLimite {
			return nil, problemaFlujo(400, "hora_requerida", "Elige una hora límite.")
		}
		campos["hora_limite"] = nil
	}
	if validar {
		return t, nil
	}
	for k, v := range campos {
		switch k {
		case "tipo_id":
			if v == t.TipoID {
				delete(campos, k)
			}
		case "asignado_a":
			if v == t.AsignadoA {
				delete(campos, k)
			}
		case "guion":
			if v == t.Guion {
				delete(campos, k)
			}
		case "descripcion":
			if t.Descripcion != nil && v == *t.Descripcion {
				delete(campos, k)
			}
		case "hora_limite":
			if v == t.HoraLimite {
				delete(campos, k)
			}
		case "fecha_limite":
			if t.FechaLimite != nil && v == *t.FechaLimite {
				delete(campos, k)
			}
		case "drive_carpeta_id":
			if t.DriveCarpetaID != nil && v == *t.DriveCarpetaID {
				delete(campos, k)
			}
		case "drive_carpeta_url":
			if t.DriveCarpetaURL != nil && v == *t.DriveCarpetaURL {
				delete(campos, k)
			}
		}
	}
	if len(campos) == 0 {
		return t, nil
	}
	actorID := ""
	if yo != nil {
		actorID = yo.ID
	}
	if _, cambiando := campos["asignado_a"]; cambiando {
		if actorID != "" {
			campos["asignador_id"] = actorID
		} else {
			campos["asignador_id"] = nil
		}
	}
	actualizado, err := a.Store.ActualizarTarea(ctx, id, campos)
	if err == store.ErrConflict {
		return nil, problemaFlujo(409, "trabajo_cerrado", "Solo puedes editar trabajos pendientes o devueltos.")
	}
	if err != nil {
		return nil, problemaFlujo(500, "error_guardar", "No pudimos guardar los cambios.")
	}
	if nuevo, ok := campos["asignado_a"].(string); ok && nuevo != t.AsignadoA {
		a.avisarCambioAsignacion(ctx, actualizado, t.AsignadoA, actorID)
	} else {
		a.avisarPedidoActualizado(ctx, actualizado, actorID, "Cambios en el pedido")
	}
	a.enriquecerTareasReferencias(ctx, []*store.Tarea{actualizado})
	return actualizado, nil
}

func tituloConHoraLimite(titulo string, t *store.Tarea) string {
	if plazo := t.PlazoEntrega(); plazo != nil {
		return titulo + " a las " + store.HoraLimiteTexto(*plazo)
	}
	return titulo
}

func datosAvisoTarea(t *store.Tarea) string {
	var partes []string
	if t.Cliente != nil {
		partes = append(partes, t.Cliente.Nombre)
	}
	if t.Tipo != nil {
		partes = append(partes, t.Tipo.Nombre)
	}
	if len(partes) == 0 {
		return recortar(t.Titulo, 90)
	}
	return recortar(strings.Join(partes, " · "), 150)
}

func driveIDValido(s string) bool {
	if len(s) < 3 || len(s) > 160 {
		return false
	}
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

func (a *API) verificarCarpetaCliente(ctx context.Context, _ *int, carpetaID string) error {
	token, err := a.tokenDrive(ctx)
	if err != nil {
		return fmt.Errorf("Conecta el Drive del equipo para comprobar la carpeta.")
	}
	f, err := a.metadatosCarpeta(ctx, token, carpetaID)
	if err != nil || !f.carpetaActiva() {
		return fmt.Errorf("Elige una carpeta existente a la que tenga acceso el Drive del equipo.")
	}
	return nil
}

func (a *API) handleAdminClienteDrive(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		ResponderError(w, 400, "id_invalido", "Elige un cliente.")
		return
	}
	c, err := a.Store.ObtenerClientePorID(r.Context(), id)
	if err != nil {
		ResponderError(w, 404, "cliente_no_encontrado", "No encontramos ese cliente.")
		return
	}
	var req struct {
		Crear     bool   `json:"crear"`
		CarpetaID string `json:"carpeta_id"`
	}
	if leerJSONCuerpo(r, 8192, &req) != nil || req.Crear || !driveIDValido(req.CarpetaID) {
		ResponderError(w, 400, "carpeta_invalida", "Elige una carpeta existente de Drive.")
		return
	}
	if err := a.verificarCarpetaCliente(r.Context(), &id, req.CarpetaID); err != nil {
		ResponderError(w, 400, "carpeta_invalida", err.Error())
		return
	}
	actual, err := a.guardarCarpetaCliente(r.Context(), c, req.CarpetaID)
	if err != nil {
		responderFalloDrive(w, err)
		return
	}
	ResponderJSON(w, 200, actual)
}
