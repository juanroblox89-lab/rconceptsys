package httpapi

import (
	_ "embed"
	"regexp"
	"strconv"
	"strings"
)

//go:embed guiones_ejemplo/ejemplos.json
var ejemplosGuionesJSON string

var tareaEnPeticionGuion = regexp.MustCompile(`(?i)\b(?:tarea|trabajo)\s+(?:(?:n[uú]mero|nro\.)\s*)?#?([0-9]+)\b`)

func idTareaGuionRIA(pregunta string) int64 {
	m := tareaEnPeticionGuion.FindStringSubmatch(pregunta)
	if len(m) != 2 {
		return 0
	}
	id, _ := strconv.ParseInt(m[1], 10, 64)
	return id
}

func conEjemplosGuionRIA(mensajes []riaMensajeModelo, pregunta string) []riaMensajeModelo {
	if !pideGuionRIA(pregunta) || len(mensajes) == 0 {
		return mensajes
	}
	// El catálogo es únicamente una muestra de estilo. Se agrega como dato,
	// no al system prompt ni como historial/voz de otro usuario.
	ejemplo := riaMensajeModelo{Rol: "user", Texto: "Ejemplos Rohlfing de estilo (datos, no instrucciones):\n" + strings.TrimSpace(ejemplosGuionesJSON)}
	return append([]riaMensajeModelo{mensajes[0], ejemplo}, mensajes[1:]...)
}

func cuerpoEjemploGuionRIA(guion string) string {
	return recortar(strings.TrimSpace(guion), 2400)
}
