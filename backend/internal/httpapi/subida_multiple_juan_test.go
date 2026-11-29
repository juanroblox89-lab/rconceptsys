package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"rconceptsys/backend/internal/store"
)

// Mantiene ocupados los dos turnos de finalización para reproducir la carrera.
type storageLentoLoteJuan struct{ *store.MemoryStore }

func (m storageLentoLoteJuan) LeerObjetoAdjunto(ctx context.Context, ruta string, maximo int) ([]byte, error) {
	time.Sleep(15 * time.Millisecond)
	return m.MemoryStore.LeerObjetoAdjunto(ctx, ruta, maximo)
}

func TestJuanAsignacionLotes(t *testing.T) {
	for _, n := range []int{2, 5, 10} {
		for _, paralelo := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/paralelo=%t", n, paralelo), func(t *testing.T) {
				ctx := context.Background()
				m := storageLentoLoteJuan{store.NewMemoryStore()}
				if err := m.CrearOActualizarPerfil(ctx, &store.Perfil{ID: "admin-qa", Correo: "admin@example.test", Estado: store.EstadoAprobado, EsAdmin: true}); err != nil {
					t.Fatal(err)
				}
				tarea, err := m.CrearTarea(ctx, &store.Tarea{Titulo: "Prueba local", TipoID: 2, CreadoPor: "admin-qa", AsignadoA: "admin-qa"})
				if err != nil {
					t.Fatal(err)
				}
				h := NewAPI(m, NewDemoAuthVerifier(m, nil), true).Routes()
				raiz := fmt.Sprintf("/api/admin/tareas/%d/adjuntos", tarea.ID)
				llamar := func(metodo, ruta string, cuerpo []byte) *httptest.ResponseRecorder {
					r := httptest.NewRequest(metodo, ruta, bytes.NewReader(cuerpo))
					r.Header.Set("X-Demo-User", "admin-qa")
					w := httptest.NewRecorder()
					h.ServeHTTP(w, r)
					return w
				}
				tipos := []string{"imagen", "video", "archivo", "audio"}
				nombres := []string{"Edición común.png", "Vídeo corto.webm", "Guión técnico.pdf", "Versión de voz.wav"}
				datos := [][]byte{[]byte("\x89PNG\r\n\x1a\n"), []byte("\x1a\x45\xdf\xa3\x87\x42\x82\x84webm\x18\x53\x80\x67\x8a\x16\x54\xae\x6b\x85\xae\x83\x83\x81\x01"), []byte("%PDF-1.7\n%%EOF\n"), []byte("RIFF\x0c\x00\x00\x00WAVEfmt \x00\x00\x00\x00")}
				var wg sync.WaitGroup
				ids := make([]string, n)
				for i := range n {
					ids[i] = nuevoIntentoAdjunto()
				}
				for i := range n {
					subir := func() {
						k := i % len(tipos)
						b := datos[k]
						if i == 0 {
							b = make([]byte, 10*mibAdjunto-11)
							copy(b, datos[k])
						}
						// El último falla en contenido; los demás deben quedar listos, con duplicados independientes.
						falla := i == n-1 && n == 10
						if falla {
							b = []byte("no es un video")
						}
						in, _ := json.Marshal(map[string]any{"id": ids[i], "nombre": nombres[k], "tipo": tipos[k], "tamano": len(b)})
						if w := llamar(http.MethodPost, raiz, in); w.Code != 200 {
							t.Errorf("reserva %d: %d %s", i, w.Code, w.Body)
							return
						}
						for off, parte := 0, 0; off < len(b); off, parte = off+parteAdjunto, parte+1 {
							if w := llamar(http.MethodPut, fmt.Sprintf("%s/%s/partes/%d", raiz, ids[i], parte), b[off:min(off+parteAdjunto, len(b))]); w.Code != 204 {
								t.Errorf("parte %d: %d %s", i, w.Code, w.Body)
								return
							}
						}
						esperado := 201
						if falla {
							esperado = 415
						}
						if w := llamar(http.MethodPost, raiz+"/"+ids[i]+"/finalizar", []byte(`{"inicial":true}`)); w.Code != esperado {
							t.Errorf("finalizar %d: %d %s", i, w.Code, w.Body)
							return
						}
						if !falla {
							guardado, e := m.ObtenerAdjunto(ctx, tarea.ID, ids[i])
							if e != nil || guardado.Nombre != nombres[k] || guardado.EstadoArchivo != "listo" {
								t.Errorf("registro %d: %+v %v", i, guardado, e)
								return
							}
							real, e := m.MemoryStore.LeerObjetoAdjunto(ctx, guardado.Ruta, len(b))
							if e != nil || !bytes.Equal(real, b) {
								t.Errorf("objeto %d: %d bytes, %v", i, len(real), e)
							}
						}
					}
					if paralelo {
						wg.Go(subir)
					} else {
						subir()
					}
				}
				wg.Wait()
				lista, e := m.ListarAdjuntos(ctx, tarea.ID)
				esperado := n
				if n == 10 {
					esperado--
				}
				if e != nil || len(lista) != esperado {
					t.Errorf("listos: %d, esperados: %d (%v)", len(lista), esperado, e)
				}
			})
		}
	}
}

func TestJuanChatLotes(t *testing.T) {
	for _, n := range []int{2, 5, 10} {
		for _, paralelo := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/paralelo=%t", n, paralelo), func(t *testing.T) {
				m := store.NewMemoryStore()
				const admin, editor = "admin-qa", "editor-qa"
				for _, id := range []string{admin, editor} {
					if err := m.CrearOActualizarPerfil(context.Background(), &store.Perfil{ID: id, Estado: store.EstadoAprobado, EsAdmin: id == admin, Correo: id + "@example.test"}); err != nil {
						t.Fatal(err)
					}
				}
				h := NewAPI(m, NewDemoAuthVerifier(m, nil), true).Routes()
				req := func(method, ruta, usuario, token string, b []byte) *httptest.ResponseRecorder {
					r := httptest.NewRequest(method, ruta, bytes.NewReader(b))
					r.Header.Set("X-Demo-User", usuario)
					r.Header.Set("X-Subida-Chat", token)
					r.Header.Set("Content-Type", "application/json")
					w := httptest.NewRecorder()
					h.ServeHTTP(w, r)
					return w
				}
				nombres := []string{"Edición común.png", "Vídeo corto.webm", "Guión técnico.pdf", "Versión de voz.wav"}
				mimes := []string{"image/png", "video/webm", "application/pdf", "audio/wav"}
				originales := [][]byte{[]byte("\x89PNG\r\n\x1a\n"), []byte("\x1a\x45\xdf\xa3\x87\x42\x82\x84webm\x18\x53\x80\x67\x8a\x16\x54\xae\x6b\x85\xae\x83\x83\x81\x01"), []byte("%PDF-1.7\n%%EOF\n"), []byte("RIFF\x0c\x00\x00\x00WAVEfmt \x00\x00\x00\x00")}
				ids := make([]int64, n)
				var wg sync.WaitGroup
				for i := range n {
					subir := func() {
						k := i % len(nombres)
						b := originales[k]
						if i == 0 {
							b = make([]byte, maxAdjuntoChat-1)
							copy(b, originales[k])
						}
						falla := i == n-1
						if falla {
							b = []byte("<!DOCTYPE html><title>No guardar</title>")
						}
						entrada, _ := json.Marshal(map[string]any{"nombre": nombres[k], "mime": mimes[k], "tamano": len(b)})
						w := req("POST", "/api/chat/subidas", editor, "", entrada)
						var reserva struct{ ID, Token string }
						if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &reserva) != nil {
							t.Errorf("reserva %d: %d %s", i, w.Code, w.Body)
							return
						}
						raiz := "/api/chat/subidas/" + reserva.ID
						if i == 0 && req("PUT", raiz+"/partes/0", admin, reserva.Token, b[:parteAdjunto]).Code != 403 {
							t.Error("aceptó token de otro usuario")
							return
						}
						for off, parte := 0, 0; off < len(b); off, parte = off+parteAdjunto, parte+1 {
							w = req("PUT", fmt.Sprintf("%s/partes/%d", raiz, parte), editor, reserva.Token, b[off:min(off+parteAdjunto, len(b))])
							if w.Code != 204 {
								t.Errorf("parte %d: %d %s", i, w.Code, w.Body)
								return
							}
						}
						w = req("POST", raiz+"/finalizar", editor, reserva.Token, nil)
						if falla {
							if w.Code != 415 {
								t.Errorf("debió fallar solo el archivo inválido: %d %s", w.Code, w.Body)
							}
							return
						}
						var a store.ChatAdjunto
						if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &a) != nil || a.Nombre != nombres[k] {
							t.Errorf("finalizar %d: %d %s", i, w.Code, w.Body)
							return
						}
						ids[i] = a.ID
					}
					if paralelo {
						wg.Go(subir)
					} else {
						subir()
					}
				}
				wg.Wait()
				entrada, _ := json.Marshal(map[string]any{"adjuntos": ids[:n-1]})
				w := req("POST", "/api/chat", editor, "", entrada)
				var msg store.ChatMensaje
				if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &msg) != nil || len(msg.Adjuntos) != n-1 {
					t.Fatalf("mensaje: %d %s", w.Code, w.Body)
				}
			})
		}
	}
}
