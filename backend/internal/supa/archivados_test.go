package supa

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"rconceptsys/backend/internal/store"
)

type transporteArchivadosQA func(*http.Request) (*http.Response, error)

func (f transporteArchivadosQA) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func clienteArchivadosQA(t *testing.T, f func(*http.Request) (int, string)) *SupabaseStore {
	t.Helper()
	// Ninguna petición abre sockets; cualquier llamada inesperada, incluso Drive, falla aquí.
	return NewSupabaseStore(&Client{baseURL: "https://supabase.example.test", serviceKey: "qa-sintetico", http: &http.Client{Transport: transporteArchivadosQA(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "supabase.example.test" {
			t.Fatalf("llamada fuera de Supabase simulado: %s", r.URL)
		}
		status, cuerpo := f(r)
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(cuerpo)), Header: make(http.Header)}, nil
	})}})
}

func TestJuanArchivadosSupabaseRechazoNoTocaStorage(t *testing.T) {
	for _, tc := range []struct {
		mensaje string
		err     error
	}{
		{"no_autorizado", store.ErrForbidden},
		{"trabajo_no_archivado", store.ErrConflict},
		{"tarea_no_encontrada", store.ErrNotFound},
		{"lote_invalido", store.ErrValidation},
	} {
		t.Run(tc.mensaje, func(t *testing.T) {
			llamadas := 0
			s := clienteArchivadosQA(t, func(r *http.Request) (int, string) {
				llamadas++
				if r.Method != http.MethodPost || r.URL.Path != "/rest/v1/rpc/rc_borrar_trabajos_archivados" {
					t.Fatalf("RPC rechazada no debe tocar Storage ni cola: %s %s", r.Method, r.URL)
				}
				return 400, fmt.Sprintf(`{"message":%q}`, tc.mensaje)
			})
			pendiente, err := s.BorrarTrabajosArchivados(context.Background(), "actor-qa", []int64{1, 2})
			if pendiente || !errors.Is(err, tc.err) || llamadas != 1 {
				t.Fatalf("pendiente=%t error=%v llamadas=%d; esperado false, %v, 1", pendiente, err, llamadas, tc.err)
			}
		})
	}
}

func TestJuanArchivadosSupabaseStorageYReintento(t *testing.T) {
	const (
		asignaciones = "asignaciones-adjuntos"
		adjunto      = "1/00000000-0000-4000-8000-000000000001/"
		archivoChat  = "00000000-0000-4000-8000-000000000002/31-qa.pdf"
		ajeno        = "10/00000000-0000-4000-8000-000000000003/archivo"
	)
	ctx := context.Background()
	cola := map[string][]binarioTrabajo{
		asignaciones: {{Bucket: asignaciones, Ruta: adjunto + "archivo", TareaID: 1}, {Bucket: asignaciones, Ruta: adjunto + "parte-0", TareaID: 1}},
		"chat":       {{Bucket: "chat", Ruta: archivoChat, TareaID: 1}},
	}
	objetos := map[string]string{adjunto + "archivo": "archivo QA", adjunto + "parte-0": "parte QA", archivoChat: "chat QA", ajeno: "control QA"}
	fase := 0
	consultas := 0
	jsonCola := func() string {
		b, err := json.Marshal(append(append([]binarioTrabajo{}, cola[asignaciones]...), cola["chat"]...))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	s := clienteArchivadosQA(t, func(r *http.Request) (int, string) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/rest/v1/rpc/rc_borrar_trabajos_archivados":
			var args struct {
				Actor string  `json:"p_actor"`
				IDs   []int64 `json:"p_ids"`
			}
			if err := json.NewDecoder(r.Body).Decode(&args); fase != 0 || err != nil || args.Actor != "actor-qa" || !slices.Equal(args.IDs, []int64{1, 2}) {
				t.Fatalf("RPC fase=%d args=%+v err=%v", fase, args, err)
			}
			fase = 1
			return 200, jsonCola()
		case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/storage/v1/object/"):
			bucket := strings.TrimPrefix(r.URL.Path, "/storage/v1/object/")
			var args struct {
				Rutas []string `json:"prefixes"`
			}
			filas := cola[bucket]
			if err := json.NewDecoder(r.Body).Decode(&args); fase < 1 || len(filas) == 0 || err != nil {
				t.Fatalf("borrado Storage inesperado: fase=%d bucket=%s payload=%+v err=%v", fase, bucket, args, err)
			}
			want := make([]string, 0, len(filas))
			for _, v := range filas {
				want = append(want, v.Ruta)
			}
			slices.Sort(args.Rutas)
			slices.Sort(want)
			if !slices.Equal(args.Rutas, want) {
				t.Fatalf("rutas Storage %s = %v, esperadas %v", bucket, args.Rutas, want)
			}
			if fase == 1 && bucket == "chat" {
				return 503, `{"message":"almacenamiento simulado no disponible"}`
			}
			for _, ruta := range args.Rutas {
				delete(objetos, ruta)
			}
			return 200, `[]`
		case r.Method == http.MethodGet && r.URL.Path == "/rest/v1/trabajos_storage_pendiente":
			if fase != 2 {
				t.Fatalf("consulta de cola fuera del reintento: fase=%d", fase)
			}
			consultas++
			return 200, jsonCola()
		case r.Method == http.MethodDelete && r.URL.Path == "/rest/v1/trabajos_storage_pendiente":
			q := r.URL.Query()
			bucket := strings.TrimPrefix(q.Get("bucket"), "eq.")
			filas := cola[bucket]
			want := make([]string, 0, len(filas))
			for _, v := range filas {
				if _, sigue := objetos[v.Ruta]; sigue {
					t.Fatalf("la cola se confirmó antes de borrar el objeto %s", v.Ruta)
				}
				want = append(want, v.Ruta)
			}
			in := q.Get("ruta")
			got := strings.Split(strings.TrimSuffix(strings.TrimPrefix(in, "in.("), ")"), ",")
			slices.Sort(got)
			slices.Sort(want)
			if q.Get("bucket") != "eq."+bucket || !strings.HasPrefix(in, "in.(") || !strings.HasSuffix(in, ")") || len(filas) == 0 || !slices.Equal(got, want) {
				t.Fatalf("filtro de confirmación inesperado: %v; esperado bucket %s y %v", q, bucket, want)
			}
			delete(cola, bucket)
			return 204, ""
		default:
			t.Fatalf("llamada no permitida: %s %s", r.Method, r.URL)
			return 500, ""
		}
	})
	if pendiente, err := s.BorrarTrabajosArchivados(ctx, "actor-qa", []int64{1, 2}); !pendiente || err != nil {
		t.Fatalf("borrado SQL confirmado con Storage pendiente: esperado true, nil; obtenido %t, %v", pendiente, err)
	}
	if len(cola) != 1 || len(cola["chat"]) != 1 || !reflect.DeepEqual(objetos, map[string]string{archivoChat: "chat QA", ajeno: "control QA"}) {
		t.Fatalf("tras el fallo solo debe quedar pendiente chat: cola=%v objetos=%v", cola, objetos)
	}
	fase = 2
	for range 2 { // Un reintento exitoso más otro con la cola ya vacía.
		if err := s.LimpiarStorageArchivados(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if consultas != 2 || len(cola) != 0 || !reflect.DeepEqual(objetos, map[string]string{ajeno: "control QA"}) {
		t.Fatalf("reintento dejó huérfanos o borró el objeto ajeno: consultas=%d cola=%v objetos=%v", consultas, cola, objetos)
	}
}
