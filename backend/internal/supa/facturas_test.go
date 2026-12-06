package supa

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"rconceptsys/backend/internal/store"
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

func TestQuitarLineaFacturaRPC(t *testing.T) {
	t.Run("exito y recalculo", func(t *testing.T) {
		var rpcBody map[string]any
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			switch r.URL.Path {
			case "/rest/v1/rpc/rc_quitar_linea_factura":
				if err := json.NewDecoder(r.Body).Decode(&rpcBody); err != nil {
					t.Errorf("decode rpc: %v", err)
				}
				_, _ = w.Write([]byte(`true`))
			case "/rest/v1/facturas":
				_, _ = w.Write([]byte(`[{"id":42,"estado":"abierta","lineas_archivadas":[]}]`))
			case "/rest/v1/tareas":
				_, _ = w.Write([]byte(`[{"id":8,"titulo":"Trabajo restante","precio_congelado":10000}]`))
			default:
				http.NotFound(w, r)
			}
		}))
		defer srv.Close()

		s := NewSupabaseStore(New(srv.URL, "qa-service-fixture", "qa-anon-fixture"))
		f, err := s.QuitarLineaFactura(context.Background(), 42, 7, "admin-uuid")
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if rpcBody["p_factura"] != float64(42) || rpcBody["p_linea"] != float64(7) || rpcBody["p_admin"] != "admin-uuid" {
			t.Fatalf("parámetros RPC inesperados: %+v", rpcBody)
		}
		if f.Total != 10000 || len(f.Lineas) != 1 || f.Lineas[0].ID != 8 {
			t.Fatalf("factura recalculada inesperada: %+v", f)
		}
	})

	for _, caso := range []struct {
		nombre string
		body   string
		espera error
	}{
		{"no autorizado", `{"message":"no_autorizado"}`, store.ErrForbidden},
		{"factura no abierta", `{"message":"factura_no_abierta"}`, store.ErrValidation},
		{"linea no encontrada", `{"message":"linea_no_encontrada"}`, store.ErrNotFound},
	} {
		t.Run(caso.nombre, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, caso.body, http.StatusBadRequest)
			}))
			defer srv.Close()
			s := NewSupabaseStore(New(srv.URL, "qa-service-fixture", "qa-anon-fixture"))
			_, err := s.QuitarLineaFactura(context.Background(), 42, 7, "admin-uuid")
			if !errors.Is(err, caso.espera) {
				t.Fatalf("esperaba %v, obtuvo %v", caso.espera, err)
			}
		})
	}
}
