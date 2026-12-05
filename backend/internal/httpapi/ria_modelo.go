package httpapi

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync/atomic"
	"time"
)

const modeloRIAPrincipal = "openrouter/particle-ai/particle-1:free"
const modeloRIARespaldo = "nvidia/nemotron-3.5-super-vl-120b-a12b"
const baseNVIDIA = "https://integrate.api.nvidia.com/v1"

type riaImagenURL struct {
	URL string `json:"url"`
}
type riaParteContenido struct {
	Tipo      string        `json:"type"`
	Texto     string        `json:"text,omitempty"`
	ImagenURL *riaImagenURL `json:"image_url,omitempty"`
}
type riaMensajeModelo struct {
	Rol    string              `json:"role"`
	Texto  string              `json:"content"`
	Partes []riaParteContenido `json:"-"`
	Tools  []riaLlamada        `json:"tool_calls,omitempty"`
	ToolID string              `json:"tool_call_id,omitempty"`
}

func (m riaMensajeModelo) MarshalJSON() ([]byte, error) {
	if len(m.Partes) > 0 {
		return json.Marshal(struct {
			Rol    string              `json:"role"`
			Partes []riaParteContenido `json:"content"`
			Tools  []riaLlamada        `json:"tool_calls,omitempty"`
			ToolID string              `json:"tool_call_id,omitempty"`
		}{
			Rol:    m.Rol,
			Partes: m.Partes,
			Tools:  m.Tools,
			ToolID: m.ToolID,
		})
	}
	return json.Marshal(struct {
		Rol    string       `json:"role"`
		Texto  string       `json:"content"`
		Tools  []riaLlamada `json:"tool_calls,omitempty"`
		ToolID string       `json:"tool_call_id,omitempty"`
	}{
		Rol:    m.Rol,
		Texto:  m.Texto,
		Tools:  m.Tools,
		ToolID: m.ToolID,
	})
}

func (m *riaMensajeModelo) UnmarshalJSON(data []byte) error {
	var raw struct {
		Rol     string          `json:"role"`
		Content json.RawMessage `json:"content"`
		Tools   []riaLlamada    `json:"tool_calls,omitempty"`
		ToolID  string          `json:"tool_call_id,omitempty"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	m.Rol = raw.Rol
	m.Tools = raw.Tools
	m.ToolID = raw.ToolID
	m.Texto = ""
	m.Partes = nil
	trimmed := bytes.TrimSpace(raw.Content)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return nil
	}
	if trimmed[0] == '[' {
		if err := json.Unmarshal(trimmed, &m.Partes); err != nil {
			return err
		}
		var textos []string
		for _, p := range m.Partes {
			if p.Tipo == "text" && p.Texto != "" {
				textos = append(textos, p.Texto)
			}
		}
		m.Texto = strings.Join(textos, "\n")
		return nil
	}
	return json.Unmarshal(trimmed, &m.Texto)
}

func mensajesTienenImagenesRIA(mensajes []riaMensajeModelo) bool {
	for _, msg := range mensajes {
		for _, p := range msg.Partes {
			if p.Tipo == "image_url" && p.ImagenURL != nil && p.ImagenURL.URL != "" {
				return true
			}
		}
	}
	return false
}
type riaFuncion struct {
	Nombre string `json:"name"`
	Args   string `json:"arguments"`
}
type riaLlamada struct {
	ID      string     `json:"id"`
	Tipo    string     `json:"type"`
	Funcion riaFuncion `json:"function"`
}
type riaDefFuncion struct {
	Nombre      string         `json:"name"`
	Descripcion string         `json:"description"`
	Esquema     map[string]any `json:"parameters"`
}
type riaDefHerramienta struct {
	Tipo    string        `json:"type"`
	Funcion riaDefFuncion `json:"function"`
}
type riaDecision struct {
	Texto           string
	Llamadas        []riaLlamada
	SinHerramientas bool
}

var errRIAToolsNoAdmitidas = errors.New("el proveedor rechazó las herramientas")
var errRIAVisionNoAdmitida = errors.New("el proveedor rechazó imágenes")

type riaProveedor struct {
	base, clave, modelo string
	nvidia              bool
	espera              time.Duration
}
type riaModelo struct {
	principal, respaldo riaProveedor
	cliente             *http.Client
	clavesNVIDIA        []string
}

var turnoNVIDIA atomic.Uint64

func unirClavesNVIDIA(lista, singular string) []string {
	var claves []string
	vistas := map[string]bool{}
	for _, raw := range append(strings.Split(lista, ","), singular) {
		k := strings.TrimSpace(raw)
		if k != "" && !vistas[k] {
			claves = append(claves, k)
			vistas[k] = true
		}
	}
	return claves
}

func modeloRIADesdeEntorno() riaModelo {
	principal := strings.TrimSpace(os.Getenv("RIA_MODELO_PRINCIPAL"))
	if principal == "" {
		principal = modeloRIAPrincipal
	}
	respaldo := strings.TrimSpace(os.Getenv("RIA_MODELO_RESPALDO"))
	if respaldo == "" {
		respaldo = modeloRIARespaldo
	}
	return riaModelo{
		principal:    riaProveedor{base: strings.TrimSpace(os.Getenv("NINEROUTER_BASE_URL")), clave: strings.TrimSpace(os.Getenv("NINEROUTER_API_KEY")), modelo: principal, espera: 25 * time.Second},
		respaldo:     riaProveedor{base: baseNVIDIA, modelo: respaldo, nvidia: true, espera: 12 * time.Second},
		clavesNVIDIA: unirClavesNVIDIA(os.Getenv("NVIDIA_API_KEYS"), os.Getenv("NVIDIA_API_KEY")),
		cliente:      &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
}

// inferir consume SSE y entrega una decisión completa: nunca se publica el
// preámbulo de una ronda que termina solicitando herramientas.
func (m riaModelo) inferir(ctx context.Context, mensajes []riaMensajeModelo, tools []riaDefHerramienta) (riaDecision, error) {
	d, _, err := m.elegirProveedor(ctx, mensajes, tools)
	return d, err
}

// responder preserva el contrato de texto de los consumidores sin tools.
func (m riaModelo) responder(ctx context.Context, mensajes []riaMensajeModelo, emitir func(string) error) error {
	d, fragmentos, err := m.elegirProveedor(ctx, mensajes, nil)
	if err != nil {
		return err
	}
	if d.Texto == strings.Join(fragmentos, "") {
		for _, frag := range fragmentos {
			if e := emitir(frag); e != nil {
				return e
			}
		}
		return nil
	}
	return emitir(d.Texto)
}

func (m riaModelo) elegirProveedor(ctx context.Context, mensajes []riaMensajeModelo, tools []riaDefHerramienta) (riaDecision, []string, error) {
	d, f, err := m.leer(ctx, m.principal, mensajes, tools)
	if err == nil || ctx.Err() != nil {
		return d, f, err
	}
	claves := m.clavesNVIDIA
	if len(claves) == 0 {
		return d, nil, err
	}
	conImagen := mensajesTienenImagenesRIA(mensajes)
	inicio := int((turnoNVIDIA.Add(1) - 1) % uint64(len(claves)))
	sinTools := false
	for i := range claves {
		p := m.respaldo
		p.clave = claves[(inicio+i)%len(claves)]
		if conImagen && p.espera < 22*time.Second {
			p.espera = 22 * time.Second
		}
		if limite, ok := ctx.Deadline(); ok {
			cuota := time.Until(limite) / time.Duration(len(claves)-i)
			if cuota > 0 && cuota < p.espera {
				p.espera = cuota
			}
		}
		if !sinTools {
			d, f, err = m.leer(ctx, p, mensajes, tools)
			sinTools = len(tools) > 0 && errors.Is(err, errRIAToolsNoAdmitidas)
		}
		if sinTools && ctx.Err() == nil {
			limpio := make([]riaMensajeModelo, 0, len(mensajes))
			for _, msg := range mensajes {
				if len(msg.Tools) == 0 && msg.Rol != "tool" {
					limpio = append(limpio, msg)
				}
			}
			if len(limpio) > 0 && limpio[0].Rol == "system" {
				limpio[0].Texto += " En este respaldo no tienes herramientas. No afirmes haber consultado ni guardado datos."
			}
			d, f, err = m.leer(ctx, p, limpio, nil)
			d.SinHerramientas = true
		}
		if err == nil || ctx.Err() != nil {
			return d, f, err
		}
	}
	return d, nil, err
}

func (m riaModelo) leer(ctx context.Context, p riaProveedor, mensajes []riaMensajeModelo, tools []riaDefHerramienta) (riaDecision, []string, error) {
	fail := func(e error) (riaDecision, []string, error) { return riaDecision{}, nil, e }
	if p.base == "" || p.clave == "" {
		return fail(errors.New("proveedor no configurado"))
	}
	parametros := map[string]any{"model": p.modelo, "messages": mensajes, "stream": true, "max_tokens": 4096}
	if len(tools) > 0 {
		parametros["tools"], parametros["tool_choice"] = tools, "auto"
	}
	if p.nvidia {
		parametros["chat_template_kwargs"] = map[string]bool{"enable_thinking": false}
	} else {
		parametros["reasoning_effort"] = "low"
	}
	raw, err := json.Marshal(parametros)
	if err != nil {
		return fail(err)
	}
	vida, cancel := context.WithCancel(ctx)
	defer cancel()
	espera := p.espera
	if espera <= 0 {
		espera = 6 * time.Second
	}
	reloj := time.AfterFunc(espera, cancel)
	defer reloj.Stop()
	base := strings.TrimRight(p.base, "/")
	if !strings.HasSuffix(base, "/v1") {
		base += "/v1"
	}
	req, err := http.NewRequestWithContext(vida, http.MethodPost, base+"/chat/completions", bytes.NewReader(raw))
	if err != nil {
		return fail(errors.New("URL del proveedor inválida"))
	}
	req.Header.Set("Authorization", "Bearer "+p.clave)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	res, err := m.cliente.Do(req)
	if err != nil {
		return fail(errors.New("no se pudo completar la conexión con el proveedor"))
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		if res.StatusCode == 400 || res.StatusCode == 415 || res.StatusCode == 422 || res.StatusCode == 501 {
			if len(tools) > 0 && res.StatusCode != 415 {
				return fail(errRIAToolsNoAdmitidas)
			}
			if mensajesTienenImagenesRIA(mensajes) {
				return fail(errRIAVisionNoAdmitida)
			}
		}
		return fail(fmt.Errorf("estado del proveedor: %d", res.StatusCode))
	}
	if !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		return fail(errors.New("el proveedor no inició SSE"))
	}
	s := bufio.NewScanner(res.Body)
	s.Buffer(make([]byte, 4096), 256*1024)
	llamadas := map[int]riaLlamada{}
	var trozos []string
	var texto strings.Builder
	var completa, util bool
	for s.Scan() {
		linea := s.Text()
		if !strings.HasPrefix(linea, "data:") {
			continue
		}
		dato := strings.TrimSpace(strings.TrimPrefix(linea, "data:"))
		if dato == "[DONE]" {
			completa = true
			break
		}
		var d struct {
			Choices []struct {
				Delta struct {
					Texto string `json:"content"`
					Tools []struct {
						Indice int `json:"index"`
						riaLlamada
					} `json:"tool_calls"`
				} `json:"delta"`
				Fin *string `json:"finish_reason"`
			} `json:"choices"`
			Error json.RawMessage `json:"error"`
		}
		if json.Unmarshal([]byte(dato), &d) != nil {
			continue
		}
		if len(d.Error) > 0 && string(d.Error) != "null" {
			info := strings.ToLower(string(d.Error))
			if len(tools) > 0 && (strings.Contains(info, "tool") || strings.Contains(info, "function calling")) {
				return fail(errRIAToolsNoAdmitidas)
			}
			if mensajesTienenImagenesRIA(mensajes) && (strings.Contains(info, "image") || strings.Contains(info, "vision") || strings.Contains(info, "multimodal")) {
				return fail(errRIAVisionNoAdmitida)
			}
			return fail(errors.New("error del proveedor durante SSE"))
		}
		if len(d.Choices) == 0 {
			continue
		}
		c := d.Choices[0]
		if !util && (strings.TrimSpace(c.Delta.Texto) != "" || len(c.Delta.Tools) > 0) {
			util = true
			reloj.Stop()
		}
		if c.Delta.Texto != "" {
			texto.WriteString(c.Delta.Texto)
			trozos = append(trozos, c.Delta.Texto)
			if texto.Len() > 80*1024 {
				return fail(errors.New("respuesta demasiado larga"))
			}
		}
		for _, t := range c.Delta.Tools {
			if t.Indice < 0 || t.Indice >= 12 || len(tools) == 0 {
				return fail(errors.New("llamada inesperada"))
			}
			l := llamadas[t.Indice]
			if t.ID != "" {
				l.ID = t.ID
			}
			l.Tipo = "function"
			l.Funcion.Nombre += t.Funcion.Nombre
			l.Funcion.Args += t.Funcion.Args
			if len(l.ID) > 256 || len(l.Funcion.Nombre) > 128 || len(l.Funcion.Args) > maxBytesDatosTarea {
				return fail(errors.New("llamada demasiado larga"))
			}
			llamadas[t.Indice] = l
		}
		if c.Fin != nil && *c.Fin != "" {
			if len(llamadas) > 0 && *c.Fin != "tool_calls" && *c.Fin != "stop" {
				return fail(errors.New("llamada incompleta"))
			}
			completa = true
			break
		}
	}
	if !completa {
		return fail(errors.New("la respuesta se interrumpió"))
	}
	d := riaDecision{Texto: quitarRazonamientoRIA(texto.String())}
	indices := make([]int, 0, len(llamadas))
	for i := range llamadas {
		indices = append(indices, i)
	}
	sort.Ints(indices)
	ids := map[string]bool{}
	for _, i := range indices {
		l := llamadas[i]
		if l.ID == "" {
			l.ID = fmt.Sprintf("ria_%d_%d", time.Now().UnixNano(), i)
		}
		if ids[l.ID] || l.Funcion.Nombre == "" {
			return fail(errors.New("llamada inválida"))
		}
		ids[l.ID] = true
		d.Llamadas = append(d.Llamadas, l)
	}
	if strings.TrimSpace(d.Texto) == "" && len(d.Llamadas) == 0 {
		return fail(errors.New("respuesta vacía"))
	}
	return d, trozos, nil
}

func quitarRazonamientoRIA(texto string) string {
	// El proveedor puede poner pensamiento en content en vez de reasoning_content.
	for {
		bajo := strings.ToLower(texto)
		i := strings.Index(bajo, "<think>")
		if i < 0 {
			return texto
		}
		j := strings.Index(bajo[i:], "</think>")
		if j < 0 {
			return texto[:i]
		}
		texto = texto[:i] + texto[i+j+len("</think>"):]
	}
}
