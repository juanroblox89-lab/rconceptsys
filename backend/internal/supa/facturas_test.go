package supa

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestListarFacturasPerfilConservaLineasContables(t *testing.T) {
	for _, estado := range []string{"detalle disponible", "detalle inaccesible"} {
		t.Run(estado, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.URL.Path {
				case "/rest/v1/facturas":
					_, _ = w.Write([]byte(`[{"id":42,"estado":"abierta","lineas_archivadas":[{"id":7,"titulo":"Trabajo eliminado","precio_congelado":9000}]}]`))
				case "/rest/v1/tareas":
					if estado == "detalle inaccesible" {
						http.Error(w, "detalle inaccesible", http.StatusServiceUnavailable)
						return
					}
					_, _ = w.Write([]byte(`[{"id":8,"titulo":"Trabajo QA","precio_congelado":12000}]`))
				default:
					http.NotFound(w, r)
				}
			}))
			defer srv.Close()
			s := NewSupabaseStore(New(srv.URL, "qa-service-fixture", "qa-anon-fixture"))
			facturas, err := s.ListarFacturasPerfil(context.Background(), "perfil-qa")
			if estado == "detalle inaccesible" {
				if err == nil || facturas != nil {
					t.Fatal("debe devolver un error sin presentar una factura incompleta")
				}
				return
			}
			if err != nil || len(facturas) != 1 {
				t.Fatalf("lectura de facturas: %v, %v", facturas, err)
			}
			if f := facturas[0]; f.Total != 21000 || len(f.Lineas) != 2 || f.Lineas[1].ID != 7 {
				t.Fatalf("no se conservó la línea contable: %+v", f)
			}
		})
	}
}
