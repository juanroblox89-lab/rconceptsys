package httpapi

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
)

type reservaChat struct {
	ID       string `json:"id"`
	Autor    string `json:"autor"`
	Nombre   string `json:"nombre"`
	MIME     string `json:"mime"`
	Tamano   int    `json:"tamano"`
	Duracion *int   `json:"duracion_seg,omitempty"`
	Expira   int64  `json:"expira"`
}

func (a *API) firmaSubidaChat(payload string) []byte {
	h := hmac.New(sha256.New, a.claveBorrador)
	h.Write([]byte("rc-chat-subida-v1:" + payload))
	return h.Sum(nil)
}

func (a *API) handleReservarSubidaChat(w http.ResponseWriter, r *http.Request) {
	p := UsuarioDesdeContexto(r.Context())
	if !a.ChatLimiter.Permitir("adjunto:" + p.ID) {
		ResponderError(w, 429, "limite_archivos", "Has subido muchos archivos seguidos. Espera un momento.")
		return
	}
	var v reservaChat
	if leerJSONCuerpo(r, 4096, &v) != nil {
		ResponderError(w, 400, "adjunto_invalido", "Revisa los datos del archivo.")
		return
	}
	nombre, err := nombreSeguroAdjunto(v.Nombre)
	if err != nil || len(v.MIME) > 150 || (v.Duracion != nil && (*v.Duracion < 0 || *v.Duracion > 3600)) {
		ResponderError(w, 400, "adjunto_invalido", "Revisa el nombre y el formato del archivo.")
		return
	}
	if v.Tamano <= 0 || v.Tamano > maxAdjuntoChat {
		ResponderError(w, 413, "tamano_adjunto", "El archivo está vacío o supera el límite de 20 MB.")
		return
	}
	v.ID, v.Autor, v.Nombre, v.Expira = nuevoIntentoAdjunto(), p.ID, nombre, time.Now().Add(45*time.Minute).Unix()
	b, _ := json.Marshal(v)
	payload := base64.RawURLEncoding.EncodeToString(b)
	token := payload + "." + base64.RawURLEncoding.EncodeToString(a.firmaSubidaChat(payload))
	ResponderJSON(w, 201, map[string]any{"id": v.ID, "token": token, "parte_bytes": parteAdjunto})
}

func (a *API) validarSubidaChat(w http.ResponseWriter, r *http.Request) *reservaChat {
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
			if err == nil && hmac.Equal(f, a.firmaSubidaChat(payload)) {
				b, err := base64.RawURLEncoding.DecodeString(payload)
				if err == nil && json.Unmarshal(b, &v) == nil && v.ID == r.PathValue("subida") && v.Autor == UsuarioDesdeContexto(r.Context()).ID && v.Expira > time.Now().Unix() {
					return &v
				}
			}
			break
		}
	}
	ResponderError(w, 403, "subida_chat_invalida", "Esta subida no está disponible. Intenta adjuntar el archivo de nuevo.")
	return nil
}

func partesSubidaChat(v *reservaChat) int { return (v.Tamano + parteAdjunto - 1) / parteAdjunto }
func rutaParteSubidaChat(v *reservaChat, n int) string {
	return fmt.Sprintf("chat-borradores/%s/%s/parte-%d", v.Autor, v.ID, n)
}

func (a *API) handleParteSubidaChat(w http.ResponseWriter, r *http.Request) {
	v := a.validarSubidaChat(w, r)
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
	if err = a.Store.GuardarObjetoAdjunto(r.Context(), rutaParteSubidaChat(v, n), "application/octet-stream", b, true); err != nil {
		errorAdjunto(w)
		return
	}
	w.WriteHeader(204)
}

func (a *API) handleFinalizarSubidaChat(w http.ResponseWriter, r *http.Request) {
	v := a.validarSubidaChat(w, r)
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
		ruta := rutaParteSubidaChat(v, n)
		rutas = append(rutas, ruta)
		tam := min(parteAdjunto, v.Tamano-n*parteAdjunto)
		b, err := a.Store.LeerObjetoAdjunto(ctx, ruta, tam)
		if err != nil || len(b) != tam {
			ResponderError(w, 409, "subida_incompleta", "Faltan fragmentos del archivo. Vuelve a adjuntarlo.")
			return
		}
		datos = append(datos, b...)
	}
	// Se limpian al completar, incluso si el contenido no es admisible.
	defer func() {
		limpiar, fin := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer fin()
		_ = a.Store.BorrarObjetosAdjunto(limpiar, rutas)
	}()
	a.guardarBinarioChat(ctx, w, v.Autor, v.Nombre, v.MIME, v.Duracion, datos)
}
