package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"rconceptsys/backend/internal/store"
)

// ==========================================================
// F5: handlers de equipo, adjuntos del chat, asignaciones,
// Drive, piezas, cortes de pago y avisos push.
// ==========================================================

func leerJSONCuerpo(r *http.Request, maxBytes int64, destino any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, maxBytes)
	return json.NewDecoder(r.Body).Decode(destino)
}

func (a *API) usuarioActual(r *http.Request) *store.Perfil {
	return UsuarioDesdeContexto(r.Context())
}

// ---------- Equipo (barra derecha) ----------

// GET /api/equipo/resumen
func (a *API) handleGetEquipoResumen(w http.ResponseWriter, r *http.Request) {
	cfg, err := a.Store.ObtenerConfigEquipo(r.Context())
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_equipo", "No se pudo cargar la información del equipo.")
		return
	}
	ResponderJSON(w, http.StatusOK, cfg)
}

// PATCH /api/admin/equipo
func (a *API) handleAdminPatchEquipo(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Nombre      *string `json:"nombre"`
		Descripcion *string `json:"descripcion"`
	}
	if err := leerJSONCuerpo(r, 1024*8, &req); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	if req.Nombre == nil && req.Descripcion == nil {
		ResponderError(w, http.StatusBadRequest, "sin_cambios", "No enviaste ningún cambio para guardar.")
		return
	}
	cfg, err := a.Store.ActualizarConfigEquipo(r.Context(), req.Nombre, req.Descripcion)
	if err != nil {
		if err == store.ErrValidation || strings.Contains(err.Error(), "caracteres") {
			ResponderError(w, http.StatusBadRequest, "datos_invalidos", err.Error())
			return
		}
		ResponderError(w, http.StatusInternalServerError, "error_equipo", "No se pudo guardar la información del equipo.")
		return
	}
	ResponderJSON(w, http.StatusOK, cfg)
}

// POST /api/admin/equipo/enlaces
func (a *API) handleAdminPostEnlaceEquipo(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Nombre string `json:"nombre"`
		URL    string `json:"url"`
	}
	if err := leerJSONCuerpo(r, 1024*8, &req); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	enlace, err := a.Store.CrearEnlaceEquipo(r.Context(), req.Nombre, req.URL)
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "enlace_invalido", err.Error())
		return
	}
	ResponderJSON(w, http.StatusCreated, enlace)
}

// PATCH /api/admin/equipo/enlaces/{id}
func (a *API) handleAdminPatchEnlaceEquipo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de enlace inválido.")
		return
	}
	var campos map[string]any
	if err := leerJSONCuerpo(r, 1024*8, &campos); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	enlace, err := a.Store.ActualizarEnlaceEquipo(r.Context(), id, campos)
	if err == store.ErrNotFound {
		ResponderError(w, http.StatusNotFound, "enlace_no_encontrado", "El enlace no existe.")
		return
	}
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "enlace_invalido", err.Error())
		return
	}
	ResponderJSON(w, http.StatusOK, enlace)
}

// DELETE /api/admin/equipo/enlaces/{id}
func (a *API) handleAdminDeleteEnlaceEquipo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de enlace inválido.")
		return
	}
	if err := a.Store.EliminarEnlaceEquipo(r.Context(), id); err != nil {
		ResponderError(w, http.StatusNotFound, "enlace_no_encontrado", "El enlace no existe.")
		return
	}
	ResponderJSON(w, http.StatusOK, map[string]string{"mensaje": "Enlace eliminado."})
}

// ---------- Chat con adjuntos ----------

// enlaceDriveValido normaliza un enlace de Drive con las mismas reglas de F4.
func enlaceDriveValido(enlace string) (string, bool) {
	limpio, ok := validarEnlaceDrive(&enlace)
	if !ok || limpio == nil {
		return "", false
	}
	return *limpio, true
}

const maxAdjuntoChat = 20 * 1024 * 1024 // 20 MB por archivo

// tipoDeMime decide el tipo de adjunto a partir del MIME real del archivo.
func tipoDeMime(mime string) (string, bool) {
	switch {
	case strings.HasPrefix(mime, "image/"):
		return store.AdjuntoImagen, true
	case strings.HasPrefix(mime, "audio/"):
		return store.AdjuntoAudio, true
	case strings.HasPrefix(mime, "video/"):
		return store.AdjuntoVideo, true
	case mime == "application/pdf",
		mime == "application/zip",
		mime == "text/plain",
		mime == "text/csv",
		mime == "application/msword",
		mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		mime == "application/vnd.ms-excel",
		mime == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		mime == "application/vnd.oasis.opendocument.text",
		mime == "application/octet-stream":
		return store.AdjuntoArchivo, true
	}
	return "", false
}

// POST /api/chat/adjuntos (multipart: archivo, duracion_seg)
// o JSON {nombre, url} para compartir una carpeta de Drive.
func (a *API) handlePostChatAdjunto(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	if yo == nil {
		ResponderError(w, http.StatusUnauthorized, "no_autenticado", "No se encontró el perfil autenticado.")
		return
	}
	if !a.ChatLimiter.Permitir("adjunto:" + yo.ID) {
		ResponderError(w, http.StatusTooManyRequests, "limite_archivos", "Has subido muchos archivos seguidos. Espera un momento.")
		return
	}

	// Carpeta de Drive: no se sube nada, solo se guarda el enlace.
	if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		var req struct {
			Nombre string `json:"nombre"`
			URL    string `json:"url"`
		}
		if err := leerJSONCuerpo(r, 1024*8, &req); err != nil {
			ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
			return
		}
		enlace, ok := enlaceDriveValido(req.URL)
		if !ok {
			ResponderError(w, http.StatusBadRequest, "enlace_invalido", "El enlace debe ser https de Google Drive (drive.google.com o docs.google.com).")
			return
		}
		adjunto, err := a.Store.GuardarAdjuntoDrive(r.Context(), yo.ID, req.Nombre, enlace)
		if err != nil {
			ResponderError(w, http.StatusBadRequest, "adjunto_invalido", err.Error())
			return
		}
		ResponderJSON(w, http.StatusCreated, adjunto)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxAdjuntoChat+64*1024)
	if err := r.ParseMultipartForm(maxAdjuntoChat + 64*1024); err != nil {
		ResponderError(w, http.StatusBadRequest, "archivo_grande", "El archivo supera el límite de 20 MB. Para videos pesados usa una carpeta de Drive.")
		return
	}
	defer r.MultipartForm.RemoveAll()
	archivo, cabecera, err := r.FormFile("archivo")
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "archivo_faltante", "Adjunta un archivo en el campo 'archivo'.")
		return
	}
	defer archivo.Close()

	if cabecera.Size == 0 {
		ResponderError(w, http.StatusBadRequest, "archivo_vacio", "El archivo está vacío.")
		return
	}
	if cabecera.Size > maxAdjuntoChat {
		ResponderError(w, http.StatusBadRequest, "archivo_grande", "El archivo supera el límite de 20 MB. Para videos pesados usa una carpeta de Drive.")
		return
	}

	datos, err := io.ReadAll(io.LimitReader(archivo, maxAdjuntoChat+1))
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "error_lectura", "No se pudo leer el archivo completo.")
		return
	}
	var duracion *int
	if v, err := strconv.Atoi(strings.TrimSpace(r.FormValue("duracion_seg"))); err == nil && v >= 0 && v <= 3600 {
		duracion = &v
	}
	a.guardarBinarioChat(r.Context(), w, yo.ID, cabecera.Filename, cabecera.Header.Get("Content-Type"), duracion, datos)
}

func (a *API) guardarBinarioChat(ctx context.Context, w http.ResponseWriter, autor, nombre, declarado string, duracion *int, datos []byte) {
	if len(datos) == 0 || len(datos) > maxAdjuntoChat {
		ResponderError(w, 413, "tamano_adjunto", "El archivo está vacío o supera el límite de 20 MB.")
		return
	}
	tipoMIME := http.DetectContentType(datos)
	declarado, _, _ = mime.ParseMediaType(declarado)
	// Solo usar la declaración cuando el detector no distingue el contenedor.
	if tipoMIME == "application/octet-stream" || tipoMIME == "application/ogg" || tipoMIME == "video/webm" || tipoMIME == "video/mp4" {
		if tipoMIME == "video/webm" && (declarado == "audio/webm" || (declarado == "video/webm" && duracion != nil)) {
			tipoMIME = "audio/webm"
		} else if f, ok := formatoAsignacion(nombre, "audio"); ok && f.mime == declarado && validarMedioAdjunto(datos, f) {
			tipoMIME = declarado
		} else if f, ok := formatoAsignacion(nombre, "video"); ok && f.mime == declarado && validarMedioAdjunto(datos, f) {
			tipoMIME = declarado
		}
	}
	tipo, ok := tipoDeMime(tipoMIME)
	if !ok {
		ResponderError(w, http.StatusUnsupportedMediaType, "tipo_no_permitido", "Ese tipo de archivo no se puede adjuntar.")
		return
	}
	adjunto, err := a.Store.GuardarAdjuntoChat(ctx, autor, tipo, nombre, tipoMIME, int64(len(datos)), duracion, datos)
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_guardar", "No se pudo guardar el archivo.")
		return
	}
	ResponderJSON(w, http.StatusCreated, adjunto)
}

// GET /api/chat/adjuntos/{id}/archivo
func (a *API) handleGetChatAdjuntoArchivo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de adjunto inválido.")
		return
	}
	adjunto, err := a.Store.ObtenerAdjuntoChat(r.Context(), id)
	if err == store.ErrNotFound {
		ResponderError(w, http.StatusNotFound, "adjunto_no_encontrado", "El archivo no existe.")
		return
	}
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_adjunto", "No se pudo consultar el archivo.")
		return
	}
	if adjunto.EsDeRIA() {
		faltaAdjunto(w)
		return
	}
	yo := UsuarioDesdeContexto(r.Context())
	if adjunto.MensajeID == nil {
		if adjunto.AutorID != yo.ID {
			faltaAdjunto(w)
			return
		}
	} else if _, err := a.Store.ObtenerMensajeChatPorID(r.Context(), *adjunto.MensajeID, false); err != nil {
		faltaAdjunto(w)
		return
	}
	if adjunto.PurgadoEn != nil {
		responderArchivoPurgado(w)
		return
	}
	datos, err := a.Store.LeerArchivoAdjunto(r.Context(), id)
	if err != nil {
		ResponderError(w, http.StatusNotFound, "archivo_no_encontrado", "El archivo no está disponible.")
		return
	}

	mime := adjunto.Mime
	if mime == "" {
		mime = http.DetectContentType(datos)
	}
	disposicion := "attachment"
	if adjunto.Tipo == store.AdjuntoImagen || adjunto.Tipo == store.AdjuntoAudio || adjunto.Tipo == store.AdjuntoVideo {
		disposicion = "inline"
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", fmt.Sprintf("%s; filename=%q", disposicion, adjunto.Nombre))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, adjunto.Nombre, time.Time{}, bytes.NewReader(datos))
}

// ---------- Asignaciones (admin) ----------

// GET /api/admin/asignaciones?persona=&estado=&desde=&hasta=&limite=
func (a *API) handleAdminGetAsignaciones(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	filtro := store.FiltroAsignaciones{VistasDe: yo.ID, SoloArchivadas: r.URL.Query().Get("archivadas") == "1"}
	if p := strings.TrimSpace(r.URL.Query().Get("persona")); p != "" {
		filtro.PersonaID = &p
	}
	if e := strings.TrimSpace(r.URL.Query().Get("estado")); e != "" && e != "todas" {
		if e == "vencida" {
			// Las vencidas se calculan en el cliente: se listan pendientes y rechazadas.
			pend := store.EstadoTareaPendiente
			filtro.Estado = &pend
		} else {
			st := store.EstadoTarea(normalizarEstadoTarea(e))
			filtro.Estado = &st
		}
	}
	if d := strings.TrimSpace(r.URL.Query().Get("desde")); d != "" {
		if t, err := time.ParseInLocation("2006-01-02", d, time.Local); err == nil {
			filtro.Desde = &t
		}
	}
	if h := strings.TrimSpace(r.URL.Query().Get("hasta")); h != "" {
		if t, err := time.ParseInLocation("2006-01-02", h, time.Local); err == nil {
			fin := t.Add(24*time.Hour - time.Second)
			filtro.Hasta = &fin
		}
	}
	if lim := strings.TrimSpace(r.URL.Query().Get("limite")); lim != "" {
		if v, err := strconv.Atoi(lim); err == nil && v > 0 && v <= 200 {
			filtro.Limite = v
		}
	}

	lista, err := a.Store.ListarAsignaciones(r.Context(), filtro)
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_asignaciones", "No se pudieron cargar las asignaciones.")
		return
	}
	tareas := make([]*store.Tarea, 0, len(lista))
	for _, item := range lista {
		if item != nil && item.Tarea != nil {
			tareas = append(tareas, item.Tarea)
		}
	}
	a.enriquecerTareasReferencias(r.Context(), tareas)
	ResponderJSON(w, http.StatusOK, map[string]any{"asignaciones": lista})
}

// GET /api/admin/asignaciones/recientes
func (a *API) handleAdminGetAsignacionesRecientes(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	lista, err := a.Store.ListarAsignaciones(r.Context(), store.FiltroAsignaciones{VistasDe: yo.ID, Limite: 6})
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_asignaciones", "No se pudieron cargar las asignaciones recientes.")
		return
	}
	tareas := make([]*store.Tarea, 0, len(lista))
	nuevas := 0
	for _, item := range lista {
		if item != nil && item.Tarea != nil {
			tareas = append(tareas, item.Tarea)
		}
		if item != nil && item.Novedad {
			nuevas++
		}
	}
	a.enriquecerTareasReferencias(r.Context(), tareas)
	ResponderJSON(w, http.StatusOK, map[string]any{"asignaciones": lista, "nuevas": nuevas})
}

// POST /api/admin/asignaciones/vistas
func (a *API) handleAdminPostAsignacionesVistas(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if err := leerJSONCuerpo(r, 1024*16, &req); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	if err := a.Store.MarcarAsignacionesVistas(r.Context(), yo.ID, req.IDs); err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_vistas", "No se pudo marcar la novedad como vista.")
		return
	}
	ResponderJSON(w, http.StatusOK, map[string]string{"mensaje": "Novedad al día."})
}

// ---------- Piezas ----------

// GET /api/admin/piezas?cliente=&etapa=
func (a *API) handleAdminGetPiezas(w http.ResponseWriter, r *http.Request) {
	filtro := store.FiltroPiezas{}
	if c := strings.TrimSpace(r.URL.Query().Get("cliente")); c != "" {
		if v, err := strconv.Atoi(c); err == nil && v > 0 {
			filtro.ClienteID = &v
		}
	}
	if e := strings.TrimSpace(r.URL.Query().Get("etapa")); e != "" {
		if etapa, ok := store.EtapaPiezaValida(e); ok {
			filtro.Etapa = &etapa
		}
	}
	lista, err := a.Store.ListarPiezas(r.Context(), filtro)
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_piezas", "No se pudieron cargar las piezas.")
		return
	}
	ResponderJSON(w, http.StatusOK, lista)
}

// POST /api/admin/piezas
func (a *API) handleAdminPostPieza(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	var req struct {
		ClienteID *int   `json:"cliente_id"`
		Nombre    string `json:"nombre"`
		Formato   string `json:"formato"`
		Etapa     string `json:"etapa"`
	}
	if err := leerJSONCuerpo(r, 1024*16, &req); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	pieza, err := a.Store.CrearPieza(r.Context(), &store.Pieza{
		ClienteID: req.ClienteID,
		Nombre:    req.Nombre,
		Formato:   req.Formato,
		Etapa:     req.Etapa,
		CreadoPor: yo.ID,
	})
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "pieza_invalida", err.Error())
		return
	}
	ResponderJSON(w, http.StatusCreated, pieza)
}

// PATCH /api/admin/piezas/{id}
func (a *API) handleAdminPatchPieza(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de pieza inválido.")
		return
	}
	var campos map[string]any
	if err := leerJSONCuerpo(r, 1024*16, &campos); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}
	pieza, err := a.Store.ActualizarPieza(r.Context(), id, campos)
	if err == store.ErrNotFound {
		ResponderError(w, http.StatusNotFound, "pieza_no_encontrada", "La pieza no existe.")
		return
	}
	if err != nil {
		ResponderError(w, http.StatusBadRequest, "pieza_invalida", err.Error())
		return
	}
	ResponderJSON(w, http.StatusOK, pieza)
}

// ---------- Cortes de pago ----------

// GET /api/admin/cortes
func (a *API) handleAdminGetCortes(w http.ResponseWriter, r *http.Request) {
	lista, err := a.Store.ListarCortes(r.Context())
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_cortes", "No se pudieron cargar los cortes.")
		return
	}
	ResponderJSON(w, http.StatusOK, lista)
}

// POST /api/admin/cortes {periodo}
func (a *API) handleAdminPostCorte(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	var req struct {
		Periodo string `json:"periodo"`
		Desde   string `json:"desde"`
		Hasta   string `json:"hasta"`
	}
	if err := leerJSONCuerpo(r, 1024*8, &req); err != nil {
		ResponderError(w, http.StatusBadRequest, "cuerpo_invalido", "Formato de datos inválido.")
		return
	}

	periodo := strings.ToLower(strings.TrimSpace(req.Periodo))
	desde, hasta := req.Desde, req.Hasta
	if periodo != "" {
		d, h, ok := store.PeriodoCorte(periodo, time.Now())
		if !ok {
			ResponderError(w, http.StatusBadRequest, "periodo_invalido", "El periodo debe ser 'quincena' o 'mes'.")
			return
		}
		desde, hasta = d, h
	}
	if desde == "" || hasta == "" {
		ResponderError(w, http.StatusBadRequest, "fechas_requeridas", "Indica el periodo o las fechas del corte.")
		return
	}

	corte, err := a.Store.CrearCorte(r.Context(), periodo, desde, hasta, yo.ID)
	if err != nil {
		if err == store.ErrConflict || strings.Contains(err.Error(), "ya existe") {
			ResponderError(w, http.StatusConflict, "corte_duplicado", "Ya existe un corte con ese mismo periodo.")
			return
		}
		ResponderError(w, http.StatusBadRequest, "corte_invalido", err.Error())
		return
	}
	for _, linea := range corte.Lineas {
		a.avisarCorte(r.Context(), corte.ID, linea.PerfilID, false, corte.Desde+" a "+corte.Hasta)
	}
	ResponderJSON(w, http.StatusCreated, corte)
}

// GET /api/admin/cortes/{id}
func (a *API) handleAdminGetCorte(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de corte inválido.")
		return
	}
	corte, err := a.Store.ObtenerCorte(r.Context(), id)
	if err == store.ErrNotFound {
		ResponderError(w, http.StatusNotFound, "corte_no_encontrado", "El corte no existe.")
		return
	}
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_corte", "No se pudo cargar el corte.")
		return
	}
	ResponderJSON(w, http.StatusOK, corte)
}

// POST /api/admin/cortes/{id}/lineas/{perfil}/pagar
func (a *API) handleAdminPostCortePagar(w http.ResponseWriter, r *http.Request) {
	yo := a.usuarioActual(r)
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de corte inválido.")
		return
	}
	perfilID := strings.TrimSpace(r.PathValue("perfil"))
	if perfilID == "" {
		ResponderError(w, http.StatusBadRequest, "perfil_requerido", "Falta la persona del corte.")
		return
	}
	corte, err := a.Store.MarcarLineaCortePagada(r.Context(), id, perfilID, yo.ID)
	if err == store.ErrNotFound {
		ResponderError(w, http.StatusNotFound, "linea_no_encontrada", "No hay una línea de esa persona en el corte.")
		return
	}
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_pagar", "No se pudo marcar como pagado.")
		return
	}
	a.avisarCorte(r.Context(), corte.ID, perfilID, true, corte.Desde+" a "+corte.Hasta)
	ResponderJSON(w, http.StatusOK, corte)
}

// GET /api/admin/cortes/{id}/csv
func (a *API) handleAdminGetCorteCSV(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de corte inválido.")
		return
	}
	corte, err := a.Store.ObtenerCorte(r.Context(), id)
	if err != nil {
		ResponderError(w, http.StatusNotFound, "corte_no_encontrado", "El corte no existe.")
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", nombreArchivoCorte(corte, "csv")))
	w.Header().Set("Cache-Control", "private, no-store")
	_, _ = w.Write([]byte(CSVCorte(corte)))
}

// GET /api/admin/cortes/{id}/pdf
func (a *API) handleAdminGetCortePDF(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de corte inválido.")
		return
	}
	corte, err := a.Store.ObtenerCorte(r.Context(), id)
	if err != nil {
		ResponderError(w, http.StatusNotFound, "corte_no_encontrado", "El corte no existe.")
		return
	}
	pdf := PDFCorte(corte)
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", nombreArchivoCorte(corte, "pdf")))
	w.Header().Set("Cache-Control", "private, no-store")
	_, _ = w.Write(pdf)
}
