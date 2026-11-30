package httpapi

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"rconceptsys/backend/internal/store"
)

const (
	maxAdjuntoRIA            = 10 * 1024 * 1024 // 10 MB por archivo en RIA
	maxAdjuntosPorMensajeRIA = 5
)

type formatoRIA struct {
	tipo        string
	mime        string
	storageMime string
	etiqueta    string
}

func formatoAdjuntoRIA(nombre, mimeDeclarado string) (formatoRIA, bool) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(nombre)))
	decl, _, _ := mime.ParseMediaType(strings.TrimSpace(mimeDeclarado))
	decl = strings.ToLower(decl)
	switch ext {
	case ".jpg", ".jpeg":
		return formatoRIA{store.AdjuntoImagen, "image/jpeg", "image/jpeg", "Imagen JPEG"}, true
	case ".png":
		return formatoRIA{store.AdjuntoImagen, "image/png", "image/png", "Imagen PNG"}, true
	case ".webp":
		return formatoRIA{store.AdjuntoImagen, "image/webp", "image/webp", "Imagen WebP"}, true
	case ".pdf":
		return formatoRIA{store.AdjuntoArchivo, "application/pdf", "application/pdf", "PDF"}, true
	case ".txt":
		return formatoRIA{store.AdjuntoArchivo, "text/plain", "text/plain", "Texto TXT"}, true
	case ".md":
		return formatoRIA{store.AdjuntoArchivo, "text/markdown", "text/plain", "Markdown"}, true
	case ".csv":
		return formatoRIA{store.AdjuntoArchivo, "text/csv", "text/csv", "CSV"}, true
	case "":
		switch decl {
		case "image/jpeg":
			return formatoRIA{store.AdjuntoImagen, "image/jpeg", "image/jpeg", "Imagen JPEG"}, true
		case "image/png":
			return formatoRIA{store.AdjuntoImagen, "image/png", "image/png", "Imagen PNG"}, true
		case "image/webp":
			return formatoRIA{store.AdjuntoImagen, "image/webp", "image/webp", "Imagen WebP"}, true
		}
	}
	return formatoRIA{}, false
}

func validarContenidoRIA(datos []byte, f formatoRIA) bool {
	if len(datos) == 0 || len(datos) > maxAdjuntoRIA {
		return false
	}
	switch f.mime {
	case "image/jpeg", "image/png", "image/webp":
		return http.DetectContentType(datos) == f.mime
	case "application/pdf":
		return bytes.HasPrefix(datos, []byte("%PDF-"))
	case "text/plain", "text/markdown", "text/csv":
		if !esTextoPlanoValido(datos) {
			return false
		}
		det, _, _ := mime.ParseMediaType(http.DetectContentType(datos))
		// Evita HTML/XML o binarios disfrazados de texto; permite texto UTF-8 o Latin-1.
		if det == "text/plain" {
			return true
		}
		return det == "application/octet-stream" && !utf8.Valid(datos)
	}
	return false
}

func (a *API) firmaSubidaRIA(payload string) []byte {
	h := hmac.New(sha256.New, a.claveBorrador)
	h.Write([]byte("rc-ria-subida-v1:" + payload))
	return h.Sum(nil)
}

func (a *API) handleReservarSubidaRIA(w http.ResponseWriter, r *http.Request) {
	p := UsuarioDesdeContexto(r.Context())
	if !a.ChatLimiter.Permitir("ria-adjunto:" + p.ID) {
		ResponderError(w, 429, "limite_archivos", "Has subido muchos archivos seguidos. Espera un momento.")
		return
	}
	var v reservaChat
	if leerJSONCuerpo(r, 4096, &v) != nil {
		ResponderError(w, 400, "adjunto_invalido", "Revisa los datos del archivo.")
		return
	}
	nombre, err := nombreSeguroAdjunto(v.Nombre)
	if err != nil || len(v.MIME) > 150 {
		ResponderError(w, 400, "adjunto_invalido", "Revisa el nombre y el formato del archivo.")
		return
	}
	if _, ok := formatoAdjuntoRIA(nombre, v.MIME); !ok {
		ResponderError(w, http.StatusUnsupportedMediaType, "tipo_no_permitido", "En RIA puedes adjuntar imágenes (JPG, PNG, WebP), PDF o archivos de texto (TXT, MD, CSV).")
		return
	}
	if v.Tamano <= 0 {
		ResponderError(w, 400, "archivo_vacio", "El archivo está vacío.")
		return
	}
	if v.Tamano > maxAdjuntoRIA {
		ResponderError(w, 413, "tamano_adjunto", "El archivo supera el límite de 10 MB por archivo en RIA.")
		return
	}
	v.ID, v.Autor, v.Nombre, v.Duracion, v.Expira = nuevoIntentoAdjunto(), p.ID, nombre, nil, time.Now().Add(45*time.Minute).Unix()
	b, _ := json.Marshal(v)
	payload := base64.RawURLEncoding.EncodeToString(b)
	token := payload + "." + base64.RawURLEncoding.EncodeToString(a.firmaSubidaRIA(payload))
	ResponderJSON(w, 201, map[string]any{"id": v.ID, "token": token, "parte_bytes": parteAdjunto})
}

func (a *API) validarSubidaRIA(w http.ResponseWriter, r *http.Request) *reservaChat {
	w.Header().Set("Cache-Control", "private, no-store")
	token := r.Header.Get("X-Subida-Chat")
	var v reservaChat
	if len(token) <= 3000 && len(token) > 0 {
		for i := len(token) - 1; i >= 0; i-- {
			if token[i] != '.' {
				continue
			}
			payload := token[:i]
			f, err := base64.RawURLEncoding.DecodeString(token[i+1:])
			if err == nil && hmac.Equal(f, a.firmaSubidaRIA(payload)) {
				b, err := base64.RawURLEncoding.DecodeString(payload)
				if err == nil && json.Unmarshal(b, &v) == nil && v.ID == r.PathValue("subida") && v.Autor == UsuarioDesdeContexto(r.Context()).ID && v.Expira > time.Now().Unix() {
					return &v
				}
			}
			break
		}
	}
	ResponderError(w, 403, "subida_ria_invalida", "Esta subida no está disponible. Intenta adjuntar el archivo de nuevo.")
	return nil
}

func rutaParteSubidaRIA(v *reservaChat, n int) string {
	return fmt.Sprintf("ria-borradores/%s/%s/parte-%d", v.Autor, v.ID, n)
}

func (a *API) handleParteSubidaRIA(w http.ResponseWriter, r *http.Request) {
	v := a.validarSubidaRIA(w, r)
	if v == nil {
		return
	}
	n, err := strconv.Atoi(r.PathValue("parte"))
	if err != nil || n < 0 || n >= partesSubidaChat(v) {
		ResponderError(w, 400, "parte_invalida", "El fragmento no es válido.")
		return
	}
	tam := min(parteAdjunto, v.Tamano-n*parteAdjunto)
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, int64(tam)))
	if err != nil || len(b) != tam {
		ResponderError(w, 400, "parte_invalida", "El fragmento no tiene el tamaño esperado.")
		return
	}
	if err = a.Store.GuardarObjetoAdjunto(r.Context(), rutaParteSubidaRIA(v, n), "application/octet-stream", b, true); err != nil {
		errorAdjunto(w)
		return
	}
	w.WriteHeader(204)
}

func (a *API) handleFinalizarSubidaRIA(w http.ResponseWriter, r *http.Request) {
	v := a.validarSubidaRIA(w, r)
	if v == nil {
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(90 * time.Second))
	ctx, cancel := context.WithTimeout(r.Context(), 85*time.Second)
	defer cancel()
	select {
	case turnoFinalizarAdjunto <- struct{}{}:
		defer func() { <-turnoFinalizarAdjunto }()
	case <-ctx.Done():
		errorAdjunto(w)
		return
	}
	datos := make([]byte, 0, v.Tamano)
	rutas := make([]string, 0, partesSubidaChat(v))
	for n := range partesSubidaChat(v) {
		ruta := rutaParteSubidaRIA(v, n)
		rutas = append(rutas, ruta)
		tam := min(parteAdjunto, v.Tamano-n*parteAdjunto)
		b, err := a.Store.LeerObjetoAdjunto(ctx, ruta, tam)
		if err != nil || len(b) != tam {
			ResponderError(w, 409, "subida_incompleta", "Faltan fragmentos del archivo. Vuelve a adjuntarlo.")
			return
		}
		datos = append(datos, b...)
	}
	defer func() {
		limpiar, fin := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer fin()
		_ = a.Store.BorrarObjetosAdjunto(limpiar, rutas)
	}()

	if len(datos) == 0 || len(datos) > maxAdjuntoRIA {
		ResponderError(w, 413, "tamano_adjunto", "El archivo supera el límite de 10 MB por archivo en RIA.")
		return
	}
	f, ok := formatoAdjuntoRIA(v.Nombre, v.MIME)
	if !ok || !validarContenidoRIA(datos, f) {
		ResponderError(w, http.StatusUnsupportedMediaType, "tipo_no_permitido", "El contenido del archivo no coincide con un formato permitido en RIA (JPG, PNG, WebP, PDF, TXT, MD o CSV).")
		return
	}
	adjunto, err := a.Store.GuardarAdjuntoRIA(ctx, v.Autor, f.tipo, v.Nombre, f.mime, f.storageMime, int64(len(datos)), datos)
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_guardar", "No se pudo guardar el archivo.")
		return
	}
	ResponderJSON(w, http.StatusCreated, adjunto)
}

func (a *API) handleGetRIAAdjuntoArchivo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		ResponderError(w, http.StatusBadRequest, "id_invalido", "ID de adjunto inválido.")
		return
	}
	adjunto, err := a.Store.ObtenerAdjuntoChat(r.Context(), id)
	if err == store.ErrNotFound {
		faltaAdjunto(w)
		return
	}
	if err != nil {
		ResponderError(w, http.StatusInternalServerError, "error_adjunto", "No se pudo consultar el archivo.")
		return
	}
	yo := UsuarioDesdeContexto(r.Context())
	if !adjunto.EsDeRIA() || adjunto.MensajeID != nil || adjunto.AutorID != yo.ID {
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
	tipoContenido := adjunto.Mime
	if tipoContenido == "" {
		tipoContenido = http.DetectContentType(datos)
	}
	if strings.HasPrefix(tipoContenido, "text/") && !strings.Contains(tipoContenido, "charset") && utf8.Valid(datos) {
		tipoContenido += "; charset=utf-8"
	}
	disposicion := "attachment"
	if adjunto.Tipo == store.AdjuntoImagen {
		disposicion = "inline"
	}
	w.Header().Set("Content-Type", tipoContenido)
	w.Header().Set("Content-Disposition", fmt.Sprintf("%s; filename=%q", disposicion, adjunto.Nombre))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, adjunto.Nombre, time.Time{}, bytes.NewReader(datos))
}

type adjuntoRIACargado struct {
	meta    *store.ChatAdjunto
	formato formatoRIA
	datos   []byte
	dataURL string
	docText string
}

type entradaAdjuntosRIA struct {
	adjuntos   []adjuntoRIACargado
	metas      []*store.ChatAdjunto
	documentos []string
	imagenes   []riaParteContenido
}

func (a *API) cargarAdjuntosRIA(ctx context.Context, perfilID string, ids []int64) (*entradaAdjuntosRIA, *falloFlujo) {
	if len(ids) == 0 {
		return &entradaAdjuntosRIA{}, nil
	}
	if len(ids) > maxAdjuntosPorMensajeRIA {
		return nil, problemaFlujo(400, "ria_adjuntos_limite", "Puedes adjuntar máximo 5 archivos por mensaje.")
	}
	vistos := make(map[int64]bool, len(ids))
	res := &entradaAdjuntosRIA{
		adjuntos: make([]adjuntoRIACargado, 0, len(ids)),
		metas:    make([]*store.ChatAdjunto, 0, len(ids)),
	}
	presupuesto := MaxRunasTotalDocsRIA

	for _, id := range ids {
		if id <= 0 || vistos[id] {
			return nil, problemaFlujo(400, "ria_adjunto_invalido", "Uno de los archivos adjuntos está repetido o no es válido.")
		}
		vistos[id] = true
		adj, err := a.Store.ObtenerAdjuntoChat(ctx, id)
		if err != nil || adj == nil || adj.AutorID != perfilID || adj.MensajeID != nil || adj.PurgadoEn != nil || adj.URLExterna == nil || *adj.URLExterna != store.MarcaRIABorrador {
			return nil, problemaFlujo(400, "ria_adjunto_invalido", "Uno de los adjuntos no pertenece a tu conversación o ya no está disponible.")
		}
		if adj.Tamano <= 0 || adj.Tamano > maxAdjuntoRIA {
			return nil, problemaFlujo(413, "tamano_adjunto", "Uno de los adjuntos supera el límite de 10 MB.")
		}
		f, ok := formatoAdjuntoRIA(adj.Nombre, adj.Mime)
		if !ok {
			return nil, problemaFlujo(415, "tipo_no_permitido", "En RIA solo se admiten imágenes (JPG, PNG, WebP), PDF o archivos de texto (TXT, MD, CSV).")
		}
		datos, err := a.Store.LeerArchivoAdjunto(ctx, id)
		if err != nil || len(datos) == 0 || len(datos) > maxAdjuntoRIA {
			return nil, problemaFlujo(400, "ria_adjunto_invalido", "No pudimos leer uno de los archivos adjuntos.")
		}
		if !validarContenidoRIA(datos, f) {
			return nil, problemaFlujo(415, "tipo_no_permitido", "El contenido de uno de los archivos adjuntos no es válido.")
		}

		item := adjuntoRIACargado{meta: adj, formato: f, datos: datos}
		if f.tipo == store.AdjuntoImagen {
			item.dataURL = "data:" + f.mime + ";base64," + base64.StdEncoding.EncodeToString(datos)
			res.imagenes = append(res.imagenes, riaParteContenido{
				Tipo: "image_url",
				ImagenURL: &riaImagenURL{
					URL: item.dataURL,
				},
			})
		} else {
			txt, nota, errDoc := extraerTextoDocumentoRIA(adj.Nombre, f.mime, datos)
			if errDoc != nil {
				return nil, problemaFlujo(415, "tipo_no_permitido", "No pudimos leer el archivo de texto «"+limpioRIA(adj.Nombre, 60)+"».")
			}
			bloque, usadas := formatearDocumentoRIA(adj.Nombre, f.etiqueta, int64(len(datos)), txt, nota, presupuesto)
			presupuesto -= usadas
			item.docText = bloque
			res.documentos = append(res.documentos, bloque)
		}
		res.adjuntos = append(res.adjuntos, item)
		res.metas = append(res.metas, adj)
	}
	return res, nil
}

type ctxAdjuntosRIAKey struct{}

func conAdjuntosRIA(ctx context.Context, lista []*store.ChatAdjunto) context.Context {
	if len(lista) == 0 {
		return ctx
	}
	return context.WithValue(ctx, ctxAdjuntosRIAKey{}, lista)
}

func adjuntosRIADesdeContexto(ctx context.Context) []*store.ChatAdjunto {
	if v, ok := ctx.Value(ctxAdjuntosRIAKey{}).([]*store.ChatAdjunto); ok {
		return v
	}
	return nil
}

func (a *API) copiarAdjuntoRIAAAsignacion(ctx context.Context, p *store.Perfil, tarea *store.Tarea, adjuntoID int64) (string, error) {
	if p == nil || tarea == nil || !p.EsAdmin {
		return "", store.ErrForbidden
	}
	adj, err := a.Store.ObtenerAdjuntoChat(ctx, adjuntoID)
	if err != nil || adj == nil || adj.AutorID != p.ID || !adj.EsDeRIA() || adj.MensajeID != nil || adj.PurgadoEn != nil {
		return "", problemaFlujo(404, "adjunto_no_encontrado", "No encontré el archivo adjunto en tu conversación con RIA.")
	}
	f, ok := formatoAsignacion(adj.Nombre, adj.Tipo)
	if !ok {
		return "", problemaFlujo(400, "tipo_no_adjuntable_tarea", "Los trabajos solo permiten adjuntar imágenes (JPG, PNG, WebP) o PDF como archivo; si es TXT, MD o CSV puedo copiar su texto en la descripción o el guion.")
	}
	datos, err := a.Store.LeerArchivoAdjunto(ctx, adjuntoID)
	if err != nil || len(datos) == 0 || !validarMedioAdjunto(datos, f) {
		return "", problemaFlujo(400, "contenido_adjunto", "No pudimos leer o validar el archivo adjunto para copiarlo a la tarea.")
	}
	nuevoID := nuevoIntentoAdjunto()
	nombreLimpio, err := nombreSeguroAdjunto(adj.Nombre)
	if err != nil {
		return "", store.ErrValidation
	}
	v, err := a.Store.ReservarAdjunto(ctx, &store.AdjuntoAsignacion{
		ID:        nuevoID,
		TareaID:   tarea.ID,
		Origen:    "asignacion",
		Tipo:      f.tipo,
		Ruta:      fmt.Sprintf("%d/%s/archivo", tarea.ID, nuevoID),
		Nombre:    nombreLimpio,
		Tamano:    len(datos),
		Mime:      f.mime,
		CreadoPor: &p.ID,
	})
	if errors.Is(err, store.ErrCupoAdjuntos) {
		return "", problemaFlujo(409, "cupo_adjuntos", "Este trabajo ya alcanzó el máximo de adjuntos permitidos.")
	}
	if err != nil {
		return "", err
	}
	if err = a.Store.GuardarObjetoAdjunto(ctx, v.Ruta, v.Mime, datos, true); err != nil {
		_ = a.Store.BorrarRegistroAdjunto(ctx, tarea.ID, v.ID)
		return "", err
	}
	v.EstadoArchivo = "listo"
	if _, err = a.Store.CambiarAdjunto(ctx, v, store.FiltroAdjunto{Archivo: "subiendo"}); err != nil {
		return "", err
	}
	return nombreLimpio, nil
}
