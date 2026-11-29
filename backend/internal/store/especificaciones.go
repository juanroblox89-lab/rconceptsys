package store

import (
	"fmt"
	"strings"
)

const (
	ModoDrive        = "drive"
	ModoEnlace       = "enlace"
	ModoDriveYEnlace = "drive_y_enlace"
)

type EspecificacionesTrabajo struct {
	PermiteGuion              bool   `json:"permite_guion"`
	RequiereGuion             bool   `json:"requiere_guion"`
	RequiereEntregaDrive      bool   `json:"requiere_entrega_drive"`
	PermiteEnlacesPublicacion bool   `json:"permite_enlaces_publicacion"`
	RequiereHoraLimite        bool   `json:"requiere_hora_limite"`
	HoraLimiteDefecto         string `json:"hora_limite_defecto"`
	AdjuntosMaximos           int    `json:"adjuntos_maximos"`
	ModoEntrega               string `json:"modo_entrega"`
}

func (t *TipoTrabajo) Reglas() EspecificacionesTrabajo {
	if t != nil && t.Especificaciones != nil {
		return *t.Especificaciones
	}
	if t != nil && (strings.Contains(strings.ToLower(t.Clave), "subir_video") || strings.EqualFold(strings.TrimSpace(t.Nombre), "subir video")) {
		return EspecificacionesTrabajo{PermiteEnlacesPublicacion: true, RequiereHoraLimite: true, HoraLimiteDefecto: HoraLimitePredeterminada, AdjuntosMaximos: 10, ModoEntrega: ModoEnlace}
	}
	return EspecificacionesTrabajo{PermiteGuion: true, PermiteEnlacesPublicacion: TipoVideo(t), RequiereHoraLimite: true, HoraLimiteDefecto: HoraLimitePredeterminada, AdjuntosMaximos: 10, ModoEntrega: ModoDrive}
}

func (e EspecificacionesTrabajo) Validar() error {
	if e.RequiereGuion && !e.PermiteGuion {
		return fmt.Errorf("Activa la opción de guion antes de exigirlo.")
	}
	if e.AdjuntosMaximos < 0 || e.AdjuntosMaximos > 10 {
		return fmt.Errorf("El máximo de adjuntos debe estar entre 0 y 10.")
	}
	if h, err := NormalizarHoraLimite(e.HoraLimiteDefecto); err != nil || h != e.HoraLimiteDefecto {
		return fmt.Errorf("Selecciona una hora predeterminada válida (HH:MM).")
	}
	switch e.ModoEntrega {
	case ModoDrive:
	case ModoEnlace:
		if e.RequiereEntregaDrive || !e.PermiteEnlacesPublicacion {
			return fmt.Errorf("El modo enlace necesita publicaciones y no admite exigir Drive.")
		}
	case ModoDriveYEnlace:
		if !e.RequiereEntregaDrive || !e.PermiteEnlacesPublicacion {
			return fmt.Errorf("El modo Drive y enlace necesita ambos requisitos.")
		}
	default:
		return fmt.Errorf("Elige un modo de entrega válido.")
	}
	return nil
}
