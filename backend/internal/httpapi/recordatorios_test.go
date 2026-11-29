package httpapi_test

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"rconceptsys/backend/internal/httpapi"
	"rconceptsys/backend/internal/store"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func bogotaTime(year int, month time.Month, day, hour, min, sec int) time.Time {
	return time.Date(year, month, day, hour, min, sec, 0, store.LocBogota)
}

func setupRecordatoriosEnv(t *testing.T, inicio time.Time) (*httpapi.API, http.Handler, *store.MemoryStore, *time.Time, string, string, string, string) {
	t.Helper()
	api, s := configurarTestAPI()
	ahora := inicio
	api.ConReloj(func() time.Time { return ahora })
	rutas := api.Routes()
	ctx := context.Background()

	adminID := "admin-rec"
	_ = s.CrearOActualizarPerfil(ctx, &store.Perfil{
		ID: adminID, Correo: "juan@rconcept.com", Nombre: "Juan Admin", Estado: store.EstadoAprobado, EsAdmin: true,
	})
	editorID := "editor-rec"
	_ = s.CrearOActualizarPerfil(ctx, &store.Perfil{
		ID: editorID, Correo: "editor@rconcept.com", Nombre: "Lina Editora", Estado: store.EstadoAprobado,
	})
	_, _ = s.AsignarRolesMiembro(ctx, editorID, []int{2})

	camID := "cam-rec"
	_ = s.CrearOActualizarPerfil(ctx, &store.Perfil{
		ID: camID, Correo: "cam@rconcept.com", Nombre: "Carlos Cámara", Estado: store.EstadoAprobado,
	})
	_, _ = s.AsignarRolesMiembro(ctx, camID, []int{1})

	suspID := "susp-rec"
	_ = s.CrearOActualizarPerfil(ctx, &store.Perfil{
		ID: suspID, Correo: "susp@rconcept.com", Nombre: "Simón Suspendido", Estado: store.EstadoSuspendido,
	})

	if _, err := s.CrearCliente(ctx, "Café Andino"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("CRON_SECRET", "secreto-recordatorios-test")
	return api, rutas, s, &ahora, adminID, editorID, camID, suspID
}

func ejecutarCronRecordatorios(t *testing.T, rutas http.Handler) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/cron/notificaciones", nil)
	req.Header.Set("Authorization", "Bearer secreto-recordatorios-test")
	rr := httptest.NewRecorder()
	rutas.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("cron devolvió %d: %s", rr.Code, rr.Body.String())
	}
}

func avisosDeTipo(t *testing.T, s *store.MemoryStore, perfilID string, tipos ...string) []store.Notificacion {
	t.Helper()
	ns, _, err := s.BandejaNotificaciones(context.Background(), perfilID)
	if err != nil {
		t.Fatalf("bandeja: %v", err)
	}
	if len(tipos) == 0 {
		return ns
	}
	filtro := map[string]bool{}
	for _, tp := range tipos {
		filtro[tp] = true
	}
	var res []store.Notificacion
	for _, n := range ns {
		if filtro[n.Tipo] {
			res = append(res, n)
		}
	}
	return res
}

func crearTareaPrueba(t *testing.T, s *store.MemoryStore, adminID, asignadoID, titulo string, plazo *time.Time, clienteID *int) *store.Tarea {
	t.Helper()
	tarea := &store.Tarea{
		TipoID:    2,
		ClienteID: clienteID,
		Titulo:    titulo,
		AsignadoA: asignadoID,
		CreadoPor: adminID,
		Estado:    store.EstadoTareaPendiente,
	}
	if plazo != nil {
		local := plazo.In(store.LocBogota)
		f := local.Format("2006-01-02")
		tarea.FechaLimite = &f
		tarea.HoraLimite = local.Format("15:04")
		p := local
		tarea.EntregaLimiteEn = &p
	}
	creada, err := s.CrearTarea(context.Background(), tarea)
	if err != nil {
		t.Fatalf("CrearTarea: %v", err)
	}
	return creada
}

func TestRecordatoriosUrgenteCada15MinNoALos14YMultiple(t *testing.T) {
	_, rutas, s, ahora, adminID, editorID, _, _ := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 16, 0, 0))
	clienteID := 1
	plazo1 := bogotaTime(2026, 11, 29, 17, 20, 0) // en 1 h 20 min
	t1 := crearTareaPrueba(t, s, adminID, editorID, "Reel lanzamiento", &plazo1, &clienteID)

	// 16:00 -> primer aviso urgente (1 h 20 min)
	ejecutarCronRecordatorios(t, rutas)
	urgentes := avisosDeTipo(t, s, editorID, "recordatorio-urgente")
	if len(urgentes) != 1 {
		t.Fatalf("esperaba 1 urgente a las 16:00, obtuve %d: %+v", len(urgentes), urgentes)
	}
	if urgentes[0].Titulo != "Vence en 1 h 20 min: Reel lanzamiento" {
		t.Fatalf("título inesperado: %q", urgentes[0].Titulo)
	}
	if !strings.Contains(urgentes[0].Cuerpo, "Café Andino") || !strings.Contains(urgentes[0].Cuerpo, "5:20 p. m.") {
		t.Fatalf("cuerpo inesperado: %q", urgentes[0].Cuerpo)
	}
	if urgentes[0].URL != fmt.Sprintf("/trabajos/%d?desde=tareas", t1.ID) {
		t.Fatalf("URL inesperada: %q", urgentes[0].URL)
	}
	if len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente")) != 0 {
		t.Fatal("no debía encolar recordatorio normal cuando hay uno urgente")
	}

	// Mismo minuto (duplicado) -> no duplica
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")); got != 1 {
		t.Fatalf("se duplicó en el mismo minuto: %d", got)
	}

	// 16:14 (14 min después, misma franja) -> NO envía
	*ahora = bogotaTime(2026, 11, 29, 16, 14, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")); got != 1 {
		t.Fatalf("no debía enviar a los 14 min, obtuve %d", got)
	}

	// Agregamos un segundo trabajo urgente que vence un poco después
	plazo2 := bogotaTime(2026, 11, 29, 17, 50, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Portada YouTube", &plazo2, &clienteID)

	// 16:15 (nueva franja) -> envía un solo aviso nombrando el más próximo y "y 1 más"
	*ahora = bogotaTime(2026, 11, 29, 16, 15, 0)
	ejecutarCronRecordatorios(t, rutas)
	urgentes = avisosDeTipo(t, s, editorID, "recordatorio-urgente")
	if len(urgentes) != 2 {
		t.Fatalf("esperaba 2 urgentes a las 16:15, obtuve %d", len(urgentes))
	}
	if urgentes[0].Titulo != "Vence en 1 h 5 min: Reel lanzamiento y 1 más" {
		t.Fatalf("título múltiple inesperado: %q", urgentes[0].Titulo)
	}

	// Cron salta 16:30 y corre a las 16:31 -> no pierde la franja y no duplica a las 16:40
	*ahora = bogotaTime(2026, 11, 29, 16, 31, 0)
	ejecutarCronRecordatorios(t, rutas)
	urgentes = avisosDeTipo(t, s, editorID, "recordatorio-urgente")
	if len(urgentes) != 3 {
		t.Fatalf("esperaba 3 urgentes a las 16:31, obtuve %d", len(urgentes))
	}
	if urgentes[0].Titulo != "Vence en 49 min: Reel lanzamiento y 1 más" {
		t.Fatalf("título en minutos inesperado: %q", urgentes[0].Titulo)
	}
	*ahora = bogotaTime(2026, 11, 29, 16, 40, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")); got != 3 {
		t.Fatalf("se duplicó dentro de la franja 16:30-16:44: %d", got)
	}
}

func TestRecordatoriosNormalCada60MinYPlurales(t *testing.T) {
	_, rutas, s, ahora, adminID, editorID, _, _ := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 10, 0, 0))
	clienteID := 1
	plazoManana := bogotaTime(2026, 11, 30, 15, 0, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Guion episodio 4", &plazoManana, &clienteID)

	// 10:00 -> 1 pendiente
	ejecutarCronRecordatorios(t, rutas)
	normales := avisosDeTipo(t, s, editorID, "recordatorio-pendiente")
	if len(normales) != 1 {
		t.Fatalf("esperaba 1 recordatorio normal, obtuve %d", len(normales))
	}
	if normales[0].Titulo != "Tienes 1 trabajo pendiente" {
		t.Fatalf("título singular inesperado: %q", normales[0].Titulo)
	}
	if !strings.Contains(normales[0].Cuerpo, "Guion episodio 4") || !strings.Contains(normales[0].Cuerpo, "Café Andino") {
		t.Fatalf("cuerpo inesperado: %q", normales[0].Cuerpo)
	}
	if normales[0].URL != "/tareas" {
		t.Fatalf("URL esperada /tareas, obtuve %q", normales[0].URL)
	}

	// 10:59 -> misma hora, NO envía
	*ahora = bogotaTime(2026, 11, 29, 10, 59, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente")); got != 1 {
		t.Fatalf("no debía enviar a las 10:59, obtuve %d", got)
	}

	// Agregamos una tarea más próxima (hoy 18:00, aún >2h desde las 11:00)
	plazoHoy := bogotaTime(2026, 11, 29, 18, 0, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Clip resumen", &plazoHoy, &clienteID)

	// 11:00 -> nueva hora, 2 pendientes nombrando "Clip resumen" como más próximo
	*ahora = bogotaTime(2026, 11, 29, 11, 0, 0)
	ejecutarCronRecordatorios(t, rutas)
	normales = avisosDeTipo(t, s, editorID, "recordatorio-pendiente")
	if len(normales) != 2 {
		t.Fatalf("esperaba 2 normales a las 11:00, obtuve %d", len(normales))
	}
	if normales[0].Titulo != "Tienes 2 trabajos pendientes" {
		t.Fatalf("título plural inesperado: %q", normales[0].Titulo)
	}
	if !strings.Contains(normales[0].Cuerpo, "Clip resumen") || !strings.Contains(normales[0].Cuerpo, "para hoy a las 6:00 p. m.") {
		t.Fatalf("cuerpo más próximo inesperado: %q", normales[0].Cuerpo)
	}
}

func TestRecordatoriosSilencio22a7ParaNormalPeroNoUrgente(t *testing.T) {
	api, rutas, s, ahora, adminID, editorID, camID, _ := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 22, 0, 0))
	clienteID := 1

	// Editor: trabajo normal (vence pasado mañana)
	plazoLejano := bogotaTime(2026, 12, 1, 18, 0, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Video institucional", &plazoLejano, &clienteID)

	// Camarógrafo: trabajo urgente (vence a las 23:30, en 1 h 30 min) + silencio personal activo
	plazoUrgente := bogotaTime(2026, 11, 29, 23, 30, 0)
	crearTareaPrueba(t, s, adminID, camID, "Entrega nocturna", &plazoUrgente, &clienteID)
	if err := s.GuardarPreferenciasNotificaciones(context.Background(), camID, store.PreferenciasNotificaciones{
		SilencioDesde: "22:00",
		SilencioHasta: "07:00",
	}); err != nil {
		t.Fatal(err)
	}

	// Configura push simulado para comprobar entrega real del urgente durante horario de silencio
	vapidKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	privBytes := make([]byte, 32)
	vapidKey.D.FillBytes(privBytes)
	pubBytes := append([]byte{0x04}, append(vapidKey.X.Bytes(), vapidKey.Y.Bytes()...)...)
	api.F5.Push = httpapi.ConfPush{
		Publica: base64.RawURLEncoding.EncodeToString(pubBytes),
		Privada: base64.RawURLEncoding.EncodeToString(privBytes),
		Asunto:  "mailto:qa@rconcept.test",
	}
	uaPriv, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	authSecret := make([]byte, 16)
	_, _ = rand.Read(authSecret)
	if _, err := s.GuardarSuscripcionPush(context.Background(), &store.SuscripcionPush{
		PerfilID: camID,
		Endpoint: "https://fcm.googleapis.com/fcm/send/prueba-silencio",
		P256DH:   base64.RawURLEncoding.EncodeToString(uaPriv.PublicKey().Bytes()),
		Auth:     base64.RawURLEncoding.EncodeToString(authSecret),
	}); err != nil {
		t.Fatal(err)
	}
	var pushEnviados atomic.Int32
	api.F5.HTTP = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			pushEnviados.Add(1)
			return &http.Response{StatusCode: http.StatusCreated, Body: io.NopCloser(strings.NewReader("")), Header: make(http.Header)}, nil
		}),
	}

	// 22:00 Bogotá -> normal NO se envía, urgente SÍ se envía (e incluso entrega push saltando silencio personal)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente")); got != 0 {
		t.Fatalf("normal no debía enviarse a las 22:00, obtuve %d", got)
	}
	if got := len(avisosDeTipo(t, s, camID, "recordatorio-urgente")); got != 1 {
		t.Fatalf("urgente debía enviarse a las 22:00, obtuve %d", got)
	}
	if pushEnviados.Load() != 1 {
		t.Fatalf("esperaba 1 push urgente enviado pese al silencio personal, obtuve %d", pushEnviados.Load())
	}

	// 02:30 y 06:59 Bogotá -> normal sigue silenciado
	*ahora = bogotaTime(2026, 11, 30, 2, 30, 0)
	ejecutarCronRecordatorios(t, rutas)
	*ahora = bogotaTime(2026, 11, 30, 6, 59, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente")); got != 0 {
		t.Fatalf("normal no debía enviarse entre 22:00 y 06:59, obtuve %d", got)
	}

	// 07:00 Bogotá -> fin del silencio, normal SÍ se envía
	*ahora = bogotaTime(2026, 11, 30, 7, 0, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente")); got != 1 {
		t.Fatalf("normal debía enviarse a las 07:00, obtuve %d", got)
	}
}

func TestRecordatoriosExcluyeVencidosArchivadosHechosCanceladosYSuspendidos(t *testing.T) {
	_, rutas, s, ahora, adminID, editorID, camID, suspID := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 14, 0, 0))
	ctx := context.Background()
	clienteID := 1

	// 1. Vencida (plazo pasado) -> NO entra
	plazoPasado := bogotaTime(2026, 11, 29, 13, 0, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Ya vencida", &plazoPasado, &clienteID)

	// 2. Exactamente vencida (plazo == ahora) -> NO entra
	plazoAhora := *ahora
	crearTareaPrueba(t, s, adminID, editorID, "Vencida exacta", &plazoAhora, &clienteID)

	// 3. Hecha (entregada en revisión) -> NO entra
	plazoFuturo := bogotaTime(2026, 11, 29, 15, 0, 0)
	tHecha := crearTareaPrueba(t, s, adminID, editorID, "Entregada en revisión", &plazoFuturo, &clienteID)
	metodo := "whatsapp"
	if _, err := s.EntregarTarea(ctx, tHecha.ID, editorID, store.EntregaInput{Metodo: metodo}); err != nil {
		t.Fatal(err)
	}

	// 4. Aceptada y archivada por admin -> NO entra
	tAceptada := crearTareaPrueba(t, s, adminID, editorID, "Aprobada y archivada", &plazoFuturo, &clienteID)
	if _, err := s.EntregarTarea(ctx, tAceptada.ID, editorID, store.EntregaInput{Metodo: metodo}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AceptarTarea(ctx, tAceptada.ID, adminID, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchivarTarea(ctx, tAceptada.ID, adminID, true); err != nil {
		t.Fatal(err)
	}

	// 5. Cancelada -> NO entra
	tCancelada := crearTareaPrueba(t, s, adminID, editorID, "Cancelada", &plazoFuturo, &clienteID)
	if _, err := s.CancelarTarea(ctx, tCancelada.ID, adminID); err != nil {
		t.Fatal(err)
	}

	// 5b. Aceptada y archivada solo por asignado -> NO entra
	tArchAsignado := crearTareaPrueba(t, s, adminID, editorID, "Archivada por asignado", &plazoFuturo, &clienteID)
	if _, err := s.EntregarTarea(ctx, tArchAsignado.ID, editorID, store.EntregaInput{Metodo: metodo}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AceptarTarea(ctx, tArchAsignado.ID, adminID, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchivarTarea(ctx, tArchAsignado.ID, editorID, true); err != nil {
		t.Fatal(err)
	}

	// 6. Miembro suspendido con tarea pendiente -> NO entra
	crearTareaPrueba(t, s, adminID, suspID, "De usuario suspendido", &plazoFuturo, &clienteID)

	// 7. Rechazada (por corregir) del camarógrafo -> SÍ cuenta como pendiente urgente
	tRechazada := crearTareaPrueba(t, s, adminID, camID, "Corregir audio", &plazoFuturo, &clienteID)
	if _, err := s.EntregarTarea(ctx, tRechazada.ID, camID, store.EntregaInput{Metodo: metodo}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RechazarTarea(ctx, tRechazada.ID, adminID, "Subir volumen"); err != nil {
		t.Fatal(err)
	}

	ejecutarCronRecordatorios(t, rutas)

	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-pendiente", "recordatorio-urgente")); got != 0 {
		t.Fatalf("editor no debía recibir recordatorios (solo tiene vencidas/hechas/archivadas/canceladas), obtuve %d", got)
	}
	if got := len(avisosDeTipo(t, s, suspID, "recordatorio-pendiente", "recordatorio-urgente")); got != 0 {
		t.Fatalf("suspendido no debía recibir recordatorios, obtuve %d", got)
	}
	urgCam := avisosDeTipo(t, s, camID, "recordatorio-urgente")
	if len(urgCam) != 1 || !strings.Contains(urgCam[0].Titulo, "Corregir audio") {
		t.Fatalf("esperaba recordatorio urgente para tarea devuelta/por corregir, obtuve %+v", urgCam)
	}
}

func TestRecordatoriosConfigAdminDesactivadosPersonalizadosYSilencioUsuario(t *testing.T) {
	_, rutas, s, ahora, adminID, editorID, camID, _ := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 10, 0, 0))
	clienteID := 1

	// Permisos: no admin recibe 403 en GET y PUT /api/admin/recordatorios
	if r := doRequest(rutas, http.MethodGet, "/api/admin/recordatorios", editorID, nil); r.Code != http.StatusForbidden {
		t.Fatalf("no admin GET: esperaba 403, obtuve %d", r.Code)
	}
	if r := doRequest(rutas, http.MethodPut, "/api/admin/recordatorios", editorID, map[string]any{"activo": false}); r.Code != http.StatusForbidden {
		t.Fatalf("no admin PUT: esperaba 403, obtuve %d", r.Code)
	}

	// Admin lee defaults
	getRes := doRequest(rutas, http.MethodGet, "/api/admin/recordatorios", adminID, nil)
	var cfg store.ConfigRecordatorios
	if getRes.Code != http.StatusOK || json.Unmarshal(getRes.Body.Bytes(), &cfg) != nil {
		t.Fatalf("GET defaults: %d %s", getRes.Code, getRes.Body.String())
	}
	if !cfg.Activo || cfg.IntervaloNormalMin != 60 || cfg.UmbralUrgenteMin != 120 || cfg.IntervaloUrgenteMin != 15 || cfg.SilencioDesde != "22:00" || cfg.SilencioHasta != "07:00" {
		t.Fatalf("defaults inesperados: %+v", cfg)
	}

	// Validaciones 400
	casosInvalidos := []map[string]any{
		{"activo": true, "intervalo_normal_min": 2, "umbral_urgente_min": 120, "intervalo_urgente_min": 15, "silencio_desde": "", "silencio_hasta": ""},
		{"activo": true, "intervalo_normal_min": 60, "umbral_urgente_min": 10, "intervalo_urgente_min": 15, "silencio_desde": "", "silencio_hasta": ""},
		{"activo": true, "intervalo_normal_min": 60, "umbral_urgente_min": 30, "intervalo_urgente_min": 45, "silencio_desde": "", "silencio_hasta": ""},
		{"activo": true, "intervalo_normal_min": 60, "umbral_urgente_min": 120, "intervalo_urgente_min": 15, "silencio_desde": "22:00", "silencio_hasta": "22:00"},
	}
	for i, caso := range casosInvalidos {
		if r := doRequest(rutas, http.MethodPut, "/api/admin/recordatorios", adminID, caso); r.Code != http.StatusBadRequest {
			t.Fatalf("caso inválido %d: esperaba 400, obtuve %d (%s)", i, r.Code, r.Body.String())
		}
	}

	// Creamos tareas: urgente para editor (en 1h) y normal para camarógrafo (en 5h)
	plazoUrg := bogotaTime(2026, 11, 29, 11, 0, 0)
	plazoNorm := bogotaTime(2026, 11, 29, 15, 0, 0)
	crearTareaPrueba(t, s, adminID, editorID, "Video urgente", &plazoUrg, &clienteID)
	crearTareaPrueba(t, s, adminID, camID, "Grabación tarde", &plazoNorm, &clienteID)

	// Desactivar recordatorios -> cero avisos
	putOff := doRequest(rutas, http.MethodPut, "/api/admin/recordatorios", adminID, map[string]any{
		"activo":                false,
		"intervalo_normal_min":  60,
		"umbral_urgente_min":    120,
		"intervalo_urgente_min": 15,
		"silencio_desde":        "22:00",
		"silencio_hasta":        "07:00",
	})
	if putOff.Code != http.StatusOK {
		t.Fatalf("PUT desactivar: %d %s", putOff.Code, putOff.Body.String())
	}
	ejecutarCronRecordatorios(t, rutas)
	if len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")) != 0 || len(avisosDeTipo(t, s, camID, "recordatorio-pendiente")) != 0 {
		t.Fatal("con recordatorios desactivados no debía generarse ningún aviso")
	}

	// Reactivar con intervalos personalizados: normal cada 30 min, urgente cada 10 min, umbral 180 min
	putCustom := doRequest(rutas, http.MethodPut, "/api/admin/recordatorios", adminID, map[string]any{
		"activo":                true,
		"intervalo_normal_min":  30,
		"umbral_urgente_min":    180,
		"intervalo_urgente_min": 10,
		"silencio_desde":        "",
		"silencio_hasta":        "",
	})
	if putCustom.Code != http.StatusOK {
		t.Fatalf("PUT custom: %d %s", putCustom.Code, putCustom.Body.String())
	}

	// Editor silencia recordatorio-urgente y camarógrafo silencia recordatorio-pendiente
	if r := doRequest(rutas, http.MethodPut, "/api/notificaciones/preferencias", editorID, map[string]any{
		"tipos_silenciados": []string{"recordatorio-urgente"},
	}); r.Code != http.StatusOK {
		t.Fatalf("silenciar urgente: %d %s", r.Code, r.Body.String())
	}
	if r := doRequest(rutas, http.MethodPut, "/api/notificaciones/preferencias", camID, map[string]any{
		"tipos_silenciados": []string{"recordatorio-pendiente"},
	}); r.Code != http.StatusOK {
		t.Fatalf("silenciar normal: %d %s", r.Code, r.Body.String())
	}

	// A las 10:00 ambos tienen silenciado su tipo -> 0 avisos
	ejecutarCronRecordatorios(t, rutas)
	if len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")) != 0 || len(avisosDeTipo(t, s, camID, "recordatorio-pendiente")) != 0 {
		t.Fatal("los usuarios silenciaron sus recordatorios y no debían recibir avisos")
	}

	// Quitan el silencio y avanzamos a la siguiente franja (10:30: nueva franja tanto de 10 min como de 30 min)
	_ = doRequest(rutas, http.MethodPut, "/api/notificaciones/preferencias", editorID, map[string]any{"tipos_silenciados": []string{}})
	_ = doRequest(rutas, http.MethodPut, "/api/notificaciones/preferencias", camID, map[string]any{"tipos_silenciados": []string{}})

	*ahora = bogotaTime(2026, 11, 29, 10, 30, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")); got != 1 {
		t.Fatalf("esperaba 1 urgente a las 10:30, obtuve %d", got)
	}
	if got := len(avisosDeTipo(t, s, camID, "recordatorio-pendiente")); got != 1 {
		t.Fatalf("esperaba 1 normal a las 10:30, obtuve %d", got)
	}

	// 10:39 -> ni 10 min ni 30 min han cambiado de franja
	*ahora = bogotaTime(2026, 11, 29, 10, 39, 0)
	ejecutarCronRecordatorios(t, rutas)
	if len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")) != 1 || len(avisosDeTipo(t, s, camID, "recordatorio-pendiente")) != 1 {
		t.Fatal("no debía repetir antes del siguiente intervalo personalizado")
	}

	// 10:40 -> nuevo bloque de 10 min para urgente, mismo bloque de 30 min para normal
	*ahora = bogotaTime(2026, 11, 29, 10, 40, 0)
	ejecutarCronRecordatorios(t, rutas)
	if got := len(avisosDeTipo(t, s, editorID, "recordatorio-urgente")); got != 2 {
		t.Fatalf("esperaba 2 urgentes a las 10:40 con intervalo de 10 min, obtuve %d", got)
	}
	if got := len(avisosDeTipo(t, s, camID, "recordatorio-pendiente")); got != 1 {
		t.Fatalf("normal cada 30 min no debía repetir a las 10:40, obtuve %d", got)
	}
}

func TestRecordatoriosSinPlazoYMenosDeUnMinuto(t *testing.T) {
	_, rutas, s, _, adminID, editorID, camID, _ := setupRecordatoriosEnv(t, bogotaTime(2026, 11, 29, 15, 59, 30))
	clienteID := 1

	// Editor: tarea sin fecha límite -> recordatorio normal sin error
	crearTareaPrueba(t, s, adminID, editorID, "Guion libre", nil, &clienteID)

	// Camarógrafo: tarea que vence en 30 s -> urgente mostrando "1 min" (nunca "0 min")
	plazo30s := bogotaTime(2026, 11, 29, 16, 0, 0)
	crearTareaPrueba(t, s, adminID, camID, "Subir corto", &plazo30s, nil)

	ejecutarCronRecordatorios(t, rutas)

	norm := avisosDeTipo(t, s, editorID, "recordatorio-pendiente")
	if len(norm) != 1 || norm[0].Titulo != "Tienes 1 trabajo pendiente" || !strings.Contains(norm[0].Cuerpo, "Guion libre") {
		t.Fatalf("normal sin plazo inesperado: %+v", norm)
	}
	urg := avisosDeTipo(t, s, camID, "recordatorio-urgente")
	if len(urg) != 1 || urg[0].Titulo != "Vence en 1 min: Subir corto" || urg[0].Cuerpo != "Límite 4:00 p. m." {
		t.Fatalf("urgente 30s inesperado: %+v", urg)
	}
}
