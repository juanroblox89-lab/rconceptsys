package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"rconceptsys/backend/internal/store"
)

const (
	tipoRecordatorioNormal  = "recordatorio-pendiente"
	tipoRecordatorioUrgente = "recordatorio-urgente"
)

func validarConfigRecordatorios(cfg *store.ConfigRecordatorios) (string, string) {
	cfg.SilencioDesde = strings.TrimSpace(cfg.SilencioDesde)
	cfg.SilencioHasta = strings.TrimSpace(cfg.SilencioHasta)

	if cfg.IntervaloNormalMin < 5 || cfg.IntervaloNormalMin > 720 {
		return "intervalo_normal_invalido", "Indica un intervalo normal entre 5 y 720 minutos."
	}
	if cfg.UmbralUrgenteMin < 15 || cfg.UmbralUrgenteMin > 1440 {
		return "umbral_urgente_invalido", "Indica un umbral urgente entre 15 minutos y 24 horas."
	}
	if cfg.IntervaloUrgenteMin < 5 || cfg.IntervaloUrgenteMin > 120 {
		return "intervalo_urgente_invalido", "Indica un intervalo urgente entre 5 y 120 minutos."
	}
	if cfg.IntervaloUrgenteMin > cfg.UmbralUrgenteMin {
		return "intervalo_urgente_invalido", "El intervalo urgente no puede ser mayor que el umbral urgente."
	}
	if cfg.SilencioDesde != "" || cfg.SilencioHasta != "" {
		_, e1 := time.Parse("15:04", cfg.SilencioDesde)
		_, e2 := time.Parse("15:04", cfg.SilencioHasta)
		if e1 != nil || e2 != nil || len(cfg.SilencioDesde) != 5 || len(cfg.SilencioHasta) != 5 || cfg.SilencioDesde == cfg.SilencioHasta {
			return "horario_invalido", "Indica dos horas distintas para el horario de silencio, o déjalo vacío."
		}
	}
	return "", ""
}

func (a *API) handleAdminRecordatorios(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		cfg, err := a.Store.ObtenerConfigRecordatorios(r.Context())
		if err != nil {
			ResponderError(w, http.StatusServiceUnavailable, "recordatorios_no_disponibles", "No pudimos cargar los ajustes de recordatorios.")
			return
		}
		ResponderJSON(w, http.StatusOK, cfg)
		return
	}

	var cfg store.ConfigRecordatorios
	if err := leerJSONCuerpo(r, 8192, &cfg); err != nil {
		ResponderError(w, http.StatusBadRequest, "datos_invalidos", "Revisa los ajustes de recordatorios.")
		return
	}
	if codigo, msg := validarConfigRecordatorios(&cfg); codigo != "" {
		ResponderError(w, http.StatusBadRequest, codigo, msg)
		return
	}
	guardada, err := a.Store.GuardarConfigRecordatorios(r.Context(), a.usuarioActual(r).ID, cfg)
	if err != nil {
		ResponderError(w, http.StatusServiceUnavailable, "recordatorios_no_guardados", "No pudimos guardar los ajustes de recordatorios.")
		return
	}
	ResponderJSON(w, http.StatusOK, guardada)
}

func enHorarioSilencio(desde, hasta string, ahora time.Time) bool {
	return finSilencio(store.PreferenciasNotificaciones{
		SilencioDesde: desde,
		SilencioHasta: hasta,
	}, ahora) != nil
}

func claveFranjaRecordatorio(perfilID string, local time.Time, intervaloMin int, urgente bool) string {
	if urgente {
		if intervaloMin <= 0 {
			intervaloMin = 15
		}
		if intervaloMin == 15 {
			return fmt.Sprintf("recordar-urgente:%s:%s:%d", perfilID, local.Format("2006-01-02T15"), local.Minute()/15)
		}
		minDia := local.Hour()*60 + local.Minute()
		return fmt.Sprintf("recordar-urgente:%s:%s:%dm:%d", perfilID, local.Format("2006-01-02"), intervaloMin, minDia/intervaloMin)
	}
	if intervaloMin <= 0 {
		intervaloMin = 60
	}
	if intervaloMin == 60 {
		return fmt.Sprintf("recordar:%s:%s", perfilID, local.Format("2006-01-02T15"))
	}
	minDia := local.Hour()*60 + local.Minute()
	return fmt.Sprintf("recordar:%s:%s:%dm:%d", perfilID, local.Format("2006-01-02"), intervaloMin, minDia/intervaloMin)
}

func formatoTiempoRestante(d time.Duration) string {
	mins := int((d + time.Minute - 1) / time.Minute)
	if mins < 1 {
		mins = 1
	}
	if mins < 60 {
		return fmt.Sprintf("%d min", mins)
	}
	h, m := mins/60, mins%60
	if m == 0 {
		return fmt.Sprintf("%d h", h)
	}
	return fmt.Sprintf("%d h %d min", h, m)
}

func ordenarTareasPorPlazo(tareas []*store.Tarea) {
	sort.Slice(tareas, func(i, j int) bool {
		pi, pj := tareas[i].PlazoEntrega(), tareas[j].PlazoEntrega()
		switch {
		case pi != nil && pj != nil && !pi.Equal(*pj):
			return pi.Before(*pj)
		case pi != nil && pj == nil:
			return true
		case pi == nil && pj != nil:
			return false
		default:
			return tareas[i].ID < tareas[j].ID
		}
	})
}

func tituloSeguroTarea(t *store.Tarea, max int) string {
	s := strings.TrimSpace(t.Titulo)
	if s == "" {
		s = "Trabajo sin título"
	}
	return recortar(s, max)
}

func armarAvisoUrgente(urgentes []*store.Tarea, ahora time.Time) AvisoPush {
	primera := urgentes[0]
	plazo := *primera.PlazoEntrega()
	tiempo := formatoTiempoRestante(plazo.Sub(ahora))
	otras := len(urgentes) - 1

	titulo := fmt.Sprintf("Vence en %s: %s", tiempo, tituloSeguroTarea(primera, 70))
	if otras > 0 {
		titulo = fmt.Sprintf("Vence en %s: %s y %d más", tiempo, tituloSeguroTarea(primera, 55), otras)
	}

	cuerpo := "Límite " + store.HoraLimiteTexto(plazo)
	if primera.Cliente != nil && strings.TrimSpace(primera.Cliente.Nombre) != "" {
		cuerpo = recortar(strings.TrimSpace(primera.Cliente.Nombre)+" · "+cuerpo, 150)
	}

	return AvisoPush{
		Titulo:   titulo,
		Cuerpo:   cuerpo,
		URL:      fmt.Sprintf("/trabajos/%d?desde=tareas", primera.ID),
		Etiqueta: tipoRecordatorioUrgente,
	}
}

func armarAvisoNormal(pendientes []*store.Tarea, ahora time.Time) AvisoPush {
	n := len(pendientes)
	titulo := fmt.Sprintf("Tienes %d trabajos pendientes", n)
	if n == 1 {
		titulo = "Tienes 1 trabajo pendiente"
	}

	proxima := pendientes[0]
	nombre := tituloSeguroTarea(proxima, 65)
	cliente := ""
	if proxima.Cliente != nil {
		cliente = strings.TrimSpace(proxima.Cliente.Nombre)
	}

	var cuerpo string
	if plazo := proxima.PlazoEntrega(); plazo != nil {
		fechaStr := plazo.In(store.LocBogota).Format("2006-01-02")
		cuando := FechaEntrega(&fechaStr, ahora) + " a las " + store.HoraLimiteTexto(*plazo)
		if cliente != "" {
			cuerpo = fmt.Sprintf("Próximo: %s (%s) · %s", nombre, cliente, cuando)
		} else {
			cuerpo = fmt.Sprintf("Próximo: %s · %s", nombre, cuando)
		}
	} else if cliente != "" {
		cuerpo = fmt.Sprintf("%s · %s", nombre, cliente)
	} else {
		cuerpo = nombre
	}

	return AvisoPush{
		Titulo:   titulo,
		Cuerpo:   recortar(cuerpo, 150),
		URL:      "/tareas",
		Etiqueta: tipoRecordatorioNormal,
	}
}

type envioRecordatorio struct {
	perfilID string
	aviso    AvisoPush
	clave    string
}

func (a *API) encolarRecordatoriosPendientes(ctx context.Context) error {
	cfg, err := a.Store.ObtenerConfigRecordatorios(ctx)
	if err != nil {
		return err
	}
	if !cfg.Activo {
		return nil
	}
	if cfg.IntervaloNormalMin <= 0 {
		cfg.IntervaloNormalMin = 60
	}
	if cfg.UmbralUrgenteMin <= 0 {
		cfg.UmbralUrgenteMin = 120
	}
	if cfg.IntervaloUrgenteMin <= 0 {
		cfg.IntervaloUrgenteMin = 15
	}

	porPerfil, err := a.Store.TareasPendientesRecordatorios(ctx)
	if err != nil {
		return err
	}
	if len(porPerfil) == 0 {
		return nil
	}

	ahora := a.ahora()
	local := ahora.In(store.LocBogota)
	umbral := time.Duration(cfg.UmbralUrgenteMin) * time.Minute
	silencioNormal := enHorarioSilencio(cfg.SilencioDesde, cfg.SilencioHasta, ahora)

	perfiles := make([]string, 0, len(porPerfil))
	for perfilID := range porPerfil {
		perfiles = append(perfiles, perfilID)
	}
	sort.Strings(perfiles)

	envios := make([]envioRecordatorio, 0, len(perfiles))
	for _, perfilID := range perfiles {
		lista := porPerfil[perfilID]
		var vigentes []*store.Tarea
		var urgentes []*store.Tarea
		for _, t := range lista {
			plazo := t.PlazoEntrega()
			if plazo != nil && !plazo.After(ahora) {
				// Ya venció: lo cubre el aviso de tareas vencidas, no entra aquí.
				continue
			}
			vigentes = append(vigentes, t)
			if plazo != nil && plazo.Sub(ahora) <= umbral {
				urgentes = append(urgentes, t)
			}
		}
		if len(vigentes) == 0 {
			continue
		}
		if len(urgentes) > 0 {
			ordenarTareasPorPlazo(urgentes)
			envios = append(envios, envioRecordatorio{
				perfilID: perfilID,
				aviso:    armarAvisoUrgente(urgentes, ahora),
				clave:    claveFranjaRecordatorio(perfilID, local, cfg.IntervaloUrgenteMin, true),
			})
		} else if !silencioNormal {
			ordenarTareasPorPlazo(vigentes)
			envios = append(envios, envioRecordatorio{
				perfilID: perfilID,
				aviso:    armarAvisoNormal(vigentes, ahora),
				clave:    claveFranjaRecordatorio(perfilID, local, cfg.IntervaloNormalMin, false),
			})
		}
	}

	if len(envios) == 0 {
		return nil
	}

	var (
		mu     sync.Mutex
		fallos error
		wg     sync.WaitGroup
		sem    = make(chan struct{}, 4)
	)
	for _, item := range envios {
		select {
		case sem <- struct{}{}:
		case <-ctx.Done():
			mu.Lock()
			fallos = errors.Join(fallos, ctx.Err())
			mu.Unlock()
			goto esperar
		}
		if ctx.Err() != nil {
			<-sem
			mu.Lock()
			fallos = errors.Join(fallos, ctx.Err())
			mu.Unlock()
			break
		}
		item := item
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-sem }()
			if err := a.encolarAviso(ctx, item.perfilID, item.aviso, item.clave, "", 0); err != nil {
				mu.Lock()
				fallos = errors.Join(fallos, err)
				mu.Unlock()
			}
		}()
	}
esperar:
	wg.Wait()
	return fallos
}
