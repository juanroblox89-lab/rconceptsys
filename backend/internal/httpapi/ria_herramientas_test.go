package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"rconceptsys/backend/internal/store"
)

// Proveedor falso sin puerto: prueba el mismo request y parser SSE que en producción.
type transporteRIAFunc func(*http.Request) (*http.Response, error)

func (f transporteRIAFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func modeloFalsoRIA(t *testing.T, f func(int, *http.Request, map[string]json.RawMessage) (int, string)) riaModelo {
	t.Helper()
	n := 0
	cliente := &http.Client{Transport: transporteRIAFunc(func(r *http.Request) (*http.Response, error) {
		var datos map[string]json.RawMessage
		if err := json.NewDecoder(r.Body).Decode(&datos); err != nil {
			t.Fatal(err)
		}
		n++
		status, sse := f(n, r, datos)
		return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"text/event-stream"}}, Body: io.NopCloser(strings.NewReader(sse))}, nil
	})}
	return riaModelo{cliente: cliente, principal: riaProveedor{base: "http://proveedor.invalid", clave: "sintetica", modelo: modeloRIAPrincipal}, respaldo: riaProveedor{base: "http://respaldo.invalid", nvidia: true, modelo: modeloRIARespaldo}}
}

func respuestaFalsaRIA(s string) string {
	return fmt.Sprintf("data: {\"choices\":[{\"delta\":{\"content\":%q}}]}\n\ndata: [DONE]\n\n", s)
}
func herramientasFalsasRIA(nombre, args string) string {
	// Fragmenta nombre y argumentos; reasoning_content no debe salir al chat.
	n, m := len(nombre)/2, len(args)/2
	return fmt.Sprintf("data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"razonamiento secreto\",\"content\":\"No publicar este preámbulo\",\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"function\":{\"name\":%q,\"arguments\":%q}}]}}]}\n\ndata: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"name\":%q,\"arguments\":%q}}]},\"finish_reason\":\"tool_calls\"}]}\n\ndata: [DONE]\n\n", nombre[:n], args[:m], nombre[n:], args[m:])
}
func textoSSEPrivado(t *testing.T, cuerpo string) string {
	t.Helper()
	for _, bloque := range strings.Split(cuerpo, "\n\n") {
		if strings.HasPrefix(bloque, "event: fin\ndata: ") {
			var msg store.MensajeRIA
			if e := json.Unmarshal([]byte(strings.TrimPrefix(bloque, "event: fin\ndata: ")), &msg); e != nil {
				t.Fatal(e)
			}
			return msg.Cuerpo
		}
	}
	t.Fatalf("Falta fin: %s", cuerpo)
	return ""
}

func TestRIAHerramientaLecturaUsaResultado(t *testing.T) {
	s := store.NewMemoryStore()
	a := setupRIAGrupo(t, s)
	fecha := "2026-11-30"
	ctx := context.Background()
	for _, tarea := range []*store.Tarea{
		{Titulo: "Trabajo visible", TipoID: 1, AsignadoA: "dos", CreadoPor: "uno", FechaLimite: &fecha, HoraLimite: "10:00"},
		{Titulo: "No debes verlo", TipoID: 1, AsignadoA: "uno", CreadoPor: "uno", FechaLimite: &fecha},
	} {
		if _, err := s.CrearTarea(ctx, tarea); err != nil {
			t.Fatal(err)
		}
	}
	a.inferirRIA = modeloFalsoRIA(t, func(n int, _ *http.Request, d map[string]json.RawMessage) (int, string) {
		if string(d["model"]) != fmt.Sprintf("%q", modeloRIAPrincipal) || string(d["reasoning_effort"]) != `"low"` || string(d["tool_choice"]) != `"auto"` {
			t.Fatal("Modelo, esfuerzo o tools incorrectos")
		}
		if strings.Contains(string(d["tools"]), `"name":"crear_tarea"`) || !strings.Contains(string(d["messages"]), "America/Bogota") {
			t.Fatal("Debe filtrar tools por rol y mostrar reloj")
		}
		if n == 1 {
			return 200, herramientasFalsasRIA("listar_tareas", `{"desde":"2026-11-30","hasta":"2026-11-30"}`)
		}
		var msgs []riaMensajeModelo
		_ = json.Unmarshal(d["messages"], &msgs)
		ult := msgs[len(msgs)-1]
		if n != 2 || ult.Rol != "tool" || ult.ToolID != "call_1" || !strings.Contains(ult.Texto, "Trabajo visible") || !strings.Contains(ult.Texto, "10:00") || strings.Contains(ult.Texto, "No debes verlo") {
			t.Fatalf("Resultado incorrecto: %+v", ult)
		}
		return 200, respuestaFalsaRIA("<think>razonamiento oculto</think>Tu trabajo visible vence a las 10:00.")
	}).inferir
	rr := pedirRIA(a.Routes(), "POST", "/api/ria", "dos", `{"pregunta":"Lista mis plazos"}`)
	salida := rr.Body.String()
	if !strings.Contains(salida, "Consultando tareas") || strings.Contains(salida, "razonamiento") || strings.Contains(salida, "preámbulo") || textoSSEPrivado(t, salida) != "Tu trabajo visible vence a las 10:00." {
		t.Fatal(salida)
	}
}

func TestRIACrearTareaConfirmarUnaVez(t *testing.T) {
	s := store.NewMemoryStore()
	a := setupRIAGrupo(t, s)
	ctx := context.Background()
	if _, e := s.CrearCliente(ctx, "Villa Grande"); e != nil {
		t.Fatal(e)
	}
	if _, e := s.AsignarRolesMiembro(ctx, "dos", []int{1}); e != nil {
		t.Fatal(e)
	}
	args := `{"cliente":"víllagrande","asignado":"dos","tipo":"Grabación","titulo":"Grabar reel","descripcion":"Video corto","guion":"Inicio QA","fecha_limite":"el lunes","hora_limite":"a las 10"}`
	a.inferirRIA = modeloFalsoRIA(t, func(n int, _ *http.Request, _ map[string]json.RawMessage) (int, string) {
		if n != 1 {
			t.Fatal("La propuesta debe pausar el turno")
		}
		return 200, herramientasFalsasRIA("crear_tarea", args)
	}).inferir
	r := a.Routes()
	rr := pedirRIA(r, "POST", "/api/ria", "uno", `{"pregunta":"Crea la asignación del reel"}`)
	var x vistaAccionRIA
	for _, b := range strings.Split(rr.Body.String(), "\n\n") {
		if x0, ok := strings.CutPrefix(b, "event: accion_pendiente\ndata: "); ok {
			if e := json.Unmarshal([]byte(x0), &x); e != nil {
				t.Fatal(e)
			}
		}
	}
	if x.ID == "" || !strings.Contains(x.Resumen, "lunes") || !strings.Contains(x.Resumen, "10:00 a. m. (Bogotá)") || !strings.Contains(x.Resumen, "Inicio QA") {
		t.Fatal(rr.Body.String())
	}
	contar := func() int {
		v, e := s.ListarTareas(ctx, store.FiltroTareas{})
		if e != nil {
			t.Fatal(e)
		}
		return len(v)
	}
	if contar() != 0 {
		t.Fatal("Se escribió sin confirmar")
	}
	base := "/api/ria/acciones/" + x.ID
	if r2 := pedirRIA(r, "POST", base+"/confirmar", "dos", ""); r2.Code != 404 {
		t.Fatal(r2.Code, r2.Body.String())
	}
	if r2 := pedirRIA(r, "GET", "/api/ria/acciones", "dos", ""); strings.Contains(r2.Body.String(), x.ID) {
		t.Fatal("La acción es privada")
	}
	// Dos clics concurrentes y un tercero en una nueva instancia API (mismo store).
	var g sync.WaitGroup
	for range 2 {
		g.Add(1)
		go func() {
			defer g.Done()
			w := pedirRIA(r, "POST", base+"/confirmar", "uno", "")
			if w.Code != 200 && w.Code != 202 {
				t.Error(w.Code, w.Body.String())
			}
		}()
	}
	g.Wait()
	otra := NewAPI(s, NewDemoAuthVerifier(s, nil), false).Routes()
	w := pedirRIA(otra, "POST", base+"/confirmar", "uno", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Listo, creé") || !strings.Contains(w.Body.String(), "/trabajos/1?") || contar() != 1 {
		t.Fatal(w.Code, w.Body.String(), contar())
	}
	for _, tc := range []struct {
		estado string
		vence  time.Time
		status int
		texto  string
	}{
		{store.RIAVencida, time.Now().Add(-time.Minute), 410, "venció"},
		{store.RIACancelada, time.Now().Add(time.Minute), 200, "cancelada"},
	} {
		id := nuevoTurnoRIAGrupo()
		if err := s.CrearAccionRIA(ctx, store.AccionRIA{ID: id, PerfilID: "uno", Herramienta: "crear_tarea", Args: json.RawMessage(`{}`), VenceEn: tc.vence}); err != nil {
			t.Fatal(err)
		}
		b := "/api/ria/acciones/" + id
		if tc.estado == store.RIACancelada {
			w = pedirRIA(r, "POST", b+"/cancelar", "uno", "")
			if w.Code != 200 {
				t.Fatal(w.Code, w.Body.String())
			}
		}
		w = pedirRIA(r, "POST", b+"/confirmar", "uno", "")
		if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.texto) || contar() != 1 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
}

func TestRIAToolsPermisosYGastoPorRonda(t *testing.T) {
	cases := []struct {
		nombre, user string
		grupo        bool
		tope, rondas int
		vacio        bool
		espera       string
	}{
		{"privado", "dos", false, 20, 2, false, "No tienes permiso"},
		{"grupo", "uno", true, 20, 2, false, "No tienes permiso"},
		{"máximo", "uno", false, 20, 5, false, cierreRIA},
		{"sin texto", "uno", false, 20, 1, true, cierreRIA},
		{"cupo", "uno", false, 3, 3, false, "límite de consultas"},
	}
	for _, tc := range cases {
		t.Run(tc.nombre, func(t *testing.T) {
			t.Setenv("ASISTENTE_TOPE_DIA", fmt.Sprint(tc.tope))
			s := store.NewMemoryStore()
			a := setupRIAGrupo(t, s)
			n := 0
			a.inferirRIA = modeloFalsoRIA(t, func(i int, _ *http.Request, datos map[string]json.RawMessage) (int, string) {
				n = i
				if i == 2 && (tc.grupo || tc.user == "dos") {
					if !strings.Contains(string(datos["messages"]), "No tienes permiso") {
						t.Fatalf("No se denegó: %s", datos["messages"])
					}
					return 200, respuestaFalsaRIA("No tienes permiso para crear tareas aquí.")
				}
				if tc.vacio {
					return 200, "data: [DONE]\n\n"
				}
				if tc.grupo || tc.user == "dos" {
					if strings.Contains(string(datos["tools"]), `"name":"crear_tarea"`) {
						t.Fatal("Se expuso escritura no autorizada")
					}
					return 200, herramientasFalsasRIA("crear_tarea", `{}`)
				}
				return 200, herramientasFalsasRIA("listar_tareas", `{}`)
			}).inferir
			r := a.Routes()
			var body string
			if tc.grupo {
				body = pedirRIA(r, "POST", "/api/chat/ria", tc.user, comandoPrueba(23, "/ria crea una tarea")).Body.String()
			} else {
				body = pedirRIA(r, "POST", "/api/ria", tc.user, `{"pregunta":"Tareas de prueba"}`).Body.String()
			}
			if n != tc.rondas || !strings.Contains(body, tc.espera) || strings.Contains(body, "accion_pendiente") {
				t.Fatal(n, body)
			}
			// El contador total se comparte con el mismo store, no con el proveedor.
			dia := store.InicioDiaBogota(time.Now()).Format("2006-01-02")
			for i := n; i < tc.tope; i++ {
				if ok, _ := s.UsarCupoRIA(context.Background(), tc.user, dia, tc.tope); !ok {
					t.Fatal("Cobró más rondas")
				}
			}
			if ok, _ := s.UsarCupoRIA(context.Background(), tc.user, dia, tc.tope); ok {
				t.Fatal("No cobró cada ronda")
			}
		})
	}
}

func TestRIARelojBogotaYRespaldoSinHerramientas(t *testing.T) {
	ahora := time.Date(2026, 11, 30, 2, 5, 0, 0, time.UTC) // domingo 29, 21:05 en Bogotá
	for q, esperada := range map[string]string{"hoy": "2026-11-29", "el lunes": "2026-11-30", "mañana": "2026-11-30"} {
		v, e := resolverFechaRIA(q, ahora)
		if e != nil || v != esperada {
			t.Fatal(q, v, e)
		}
	}
	if s := relojSistemaRIA(ahora); !strings.Contains(s, "domingo 2026-11-29 21:05") {
		t.Fatal(s)
	}
	s := store.NewMemoryStore()
	a := setupRIAGrupo(t, s)
	for _, soporta := range []bool{true, false} {
		m := modeloFalsoRIA(t, func(n int, r *http.Request, datos map[string]json.RawMessage) (int, string) {
			switch n {
			case 1:
				return 503, ""
			case 2:
				if r.URL.Host != "respaldo.invalid" || len(datos["tools"]) == 0 {
					t.Fatal("El respaldo debe intentar tools primero")
				}
				if soporta {
					return 200, respuestaFalsaRIA("Respuesta con herramientas disponibles.")
				}
				return 422, ""
			case 3:
				if len(datos["tools"]) != 0 || strings.Contains(string(datos["messages"]), `"role":"tool"`) {
					t.Fatal("Respaldo sin tools recibió mensajes tool")
				}
				return 200, respuestaFalsaRIA("Puedes ver el directorio en Clientes.")
			}
			t.Fatal(n)
			return 500, ""
		})
		m.clavesNVIDIA = []string{"sintetica"}
		a.inferirRIA = m.inferir
		body := pedirRIA(a.Routes(), "POST", "/api/ria", "uno", `{"pregunta":"Ayúdame con el directorio"}`).Body.String()
		if texto := textoSSEPrivado(t, body); strings.Contains(texto, avisoRespaldoRIA) == soporta {
			t.Fatal(texto)
		}
	}
}

func TestRIAEscriturasUsanReglasDelTrabajo(t *testing.T) {
	ctx := context.Background()
	s := store.NewMemoryStore()
	a := setupRIAGrupo(t, s)
	const titulo = "Grabar entrega QA"
	c, e := s.CrearCliente(ctx, "Café Álamo")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.ActualizarCliente(ctx, c.ID, map[string]any{"notas": "Nota anterior"}); e != nil {
		t.Fatal(e)
	}
	if _, e = s.AsignarRolesMiembro(ctx, "dos", []int{1}); e != nil {
		t.Fatal(e)
	}
	tarea, e := s.CrearTarea(ctx, &store.Tarea{TipoID: 1, ClienteID: &c.ID, Titulo: titulo, AsignadoA: "dos", CreadoPor: "uno"})
	if e != nil {
		t.Fatal(e)
	}
	admin, _ := s.ObtenerPerfilPorID(ctx, "uno")
	persona, _ := s.ObtenerPerfilPorID(ctx, "dos")
	tools := map[string]riaHerramienta{}
	for _, h := range a.escriturasRIA(time.Date(2026, 11, 29, 13, 0, 0, 0, time.UTC)) {
		tools[h.Nombre] = h
	}
	ejecutar := func(nombre string, p *store.Perfil, args string) {
		t.Helper()
		h := tools[nombre]
		q, e := h.Preparar(ctx, p, json.RawMessage(args))
		if e != nil {
			t.Fatal(nombre, e)
		}
		if _, e = h.Ejecutar(ctx, p, q.Args); e != nil {
			t.Fatal(nombre, e)
		}
	}
	ejecutar("actualizar_tarea", admin, `{"tarea":"Grabar entrega QA","fecha_limite":"el lunes","hora_limite":"6 p. m.","descripcion":"Descripción de prueba","guion":"Guion editado"}`)
	actual, _ := s.ObtenerTareaPorID(ctx, tarea.ID)
	if actual.FechaLimite == nil || *actual.FechaLimite != "2026-11-30" || actual.HoraLimite != "18:00" || actual.Guion != "Guion editado" {
		t.Fatal(actual)
	}
	for _, nota := range []string{"Preferencia 1", "Preferencia 2"} {
		ejecutar("anotar_cliente", admin, fmt.Sprintf(`{"cliente":"cafealamo","nota":%q}`, nota))
	}
	c, _ = s.ObtenerClientePorID(ctx, c.ID)
	if c.Notas == nil || !strings.HasPrefix(*c.Notas, "Nota anterior\n") || !strings.Contains(*c.Notas, " · Preferencia 1\n") || !strings.HasSuffix(*c.Notas, " · Preferencia 2") {
		t.Fatal(c.Notas)
	}
	ejecutar("crear_cliente", admin, `{"nombre":"Cliente nuevo QA"}`)
	ejecutar("anotar_tarea", persona, `{"tarea":"Grabar entrega QA","nota":"Comentario de cámara"}`)
	h, e := s.ObtenerHistorialTarea(ctx, tarea.ID)
	if e != nil || len(h) != 1 || h[0].Evento != "comentario" || h[0].Detalle != "Comentario de cámara" {
		t.Fatal(h, e)
	}
	for _, tc := range []struct {
		p    *store.Perfil
		args string
	}{
		{admin, `{"tarea":"Grabar entrega QA","metodo_entrega":"whatsapp","minutos":12}`},
		{persona, `{"tarea":"Grabar entrega QA","minutos":12}`},
		{persona, `{"tarea":"Grabar entrega QA","metodo_entrega":"drive","minutos":12}`},
		{persona, `{"tarea":"Grabar entrega QA","metodo_entrega":"whatsapp"}`},
	} {
		if _, e := tools["marcar_hecha"].Preparar(ctx, tc.p, json.RawMessage(tc.args)); e == nil {
			t.Fatal("Entrega indebida", tc.p.ID, tc.args)
		}
	}
	ejecutar("marcar_hecha", persona, `{"tarea":"Grabar entrega QA","metodo_entrega":"whatsapp","minutos":12}`)
	ejecutar("archivar_tarea", persona, `{"tarea":"Grabar entrega QA"}`)
	actual, _ = s.ObtenerTareaPorID(ctx, tarea.ID)
	if actual.Estado != store.EstadoTareaHecha || actual.ArchivadoAsignadoEn == nil || actual.ArchivadoEn != nil {
		t.Fatal(actual)
	}
	ejecutar("archivar_tarea", admin, `{"tarea":"Grabar entrega QA"}`)
	actual, _ = s.ObtenerTareaPorID(ctx, tarea.ID)
	if actual.ArchivadoEn == nil {
		t.Fatal("Admin no archivó el trabajo")
	}
}

func TestRIARevalidaPermisosAlConfirmar(t *testing.T) {
	ctx := context.Background()
	s := store.NewMemoryStore()
	a := setupRIAGrupo(t, s)
	// Se requiere otro admin para que el store permita la degradación.
	if e := s.CrearOActualizarPerfil(ctx, &store.Perfil{ID: "nuevo-admin", Nombre: "Segundo admin", Correo: "qa@synthetic.invalid", EsAdmin: true, Estado: store.EstadoAprobado}); e != nil {
		t.Fatal(e)
	}
	accion := store.AccionRIA{ID: nuevoTurnoRIAGrupo(), PerfilID: "uno", Herramienta: "crear_cliente", Args: json.RawMessage(`{"nombre":"No crear"}`), VenceEn: time.Now().Add(time.Minute)}
	if e := s.CrearAccionRIA(ctx, accion); e != nil {
		t.Fatal(e)
	}
	if _, e := s.CambiarEsAdmin(ctx, "uno", false); e != nil {
		t.Fatal(e)
	}
	w := pedirRIA(a.Routes(), "POST", "/api/ria/acciones/"+accion.ID+"/confirmar", "uno", "")
	if w.Code != 403 || !strings.Contains(w.Body.String(), "Ya no tienes permiso") {
		t.Fatal(w.Code, w.Body.String())
	}
	c, e := s.ListarClientes(ctx, false)
	if e != nil || len(c) != 0 {
		t.Fatal(c, e)
	}
}
