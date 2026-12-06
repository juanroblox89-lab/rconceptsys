package store

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound         = errors.New("recurso no encontrado")
	ErrConflict         = errors.New("conflicto con registro existente")
	ErrUnauthorized     = errors.New("no autorizado")
	ErrForbidden        = errors.New("acceso denegado")
	ErrLastAdmin        = errors.New("no se puede degradar o remover al último administrador")
	ErrValidation       = errors.New("error de validación")
	ErrRateLimited      = errors.New("límite de velocidad excedido")
	ErrClienteEliminado = errors.New("cliente eliminado")
	ErrCortePagado      = errors.New("trabajo incluido en un corte pagado")
)

type EstadoPerfil string

const (
	EstadoPendiente  EstadoPerfil = "pendiente"
	EstadoAprobado   EstadoPerfil = "aprobado"
	EstadoSuspendido EstadoPerfil = "suspendido"
)

type Rol struct {
	ID     int    `json:"id"`
	Clave  string `json:"clave"`
	Nombre string `json:"nombre"`
	Color  string `json:"color"`
	Orden  int    `json:"orden"`
	Activo bool   `json:"activo"`
}

type Perfil struct {
	Celular  string       `json:"-"`
	ID       string       `json:"id"`
	Correo   string       `json:"correo"`
	Nombre   string       `json:"nombre"`
	FotoPath *string      `json:"foto_path"`
	Estado   EstadoPerfil `json:"estado"`
	EsAdmin  bool         `json:"es_admin"`
	CreadoEn time.Time    `json:"creado_en"`
	Roles    []Rol        `json:"roles,omitempty"`
}

type ChatMensaje struct {
	TareaID      *int64         `json:"tarea_id,omitempty"`
	EsRIA        bool           `json:"es_ria,omitempty"`
	ID           int64          `json:"id"`
	AutorID      string         `json:"autor_id"`
	Autor        *Perfil        `json:"autor,omitempty"`
	Cuerpo       string         `json:"cuerpo"`
	CreadoEn     time.Time      `json:"creado_en"`
	EditadoEn    *time.Time     `json:"editado_en,omitempty"`
	BorradoEn    *time.Time     `json:"borrado_en,omitempty"`
	Adjuntos     []*ChatAdjunto `json:"adjuntos,omitempty"`
	RespuestaAID *int64         `json:"respuesta_a_id,omitempty"`
	Cita         *CitaChat      `json:"cita,omitempty"`
}

type CitaChat struct {
	Autor    string `json:"autor"`
	Extracto string `json:"extracto"`
}

type FiltroMiembros struct {
	Estado *EstadoPerfil
}

// Modelos F2 y F3: Tipos de trabajo, Clientes, Tareas, Facturas y Estadísticas

type TipoTrabajo struct {
	Especificaciones *EspecificacionesTrabajo `json:"especificaciones,omitempty"`
	ID               int                      `json:"id"`
	Clave            string                   `json:"clave"`
	Nombre           string                   `json:"nombre"`
	RolID            *int                     `json:"rol_id"`
	Rol              *Rol                     `json:"rol,omitempty"`
	Precio           int                      `json:"precio"` // Pesos colombianos enteros
	Unidad           string                   `json:"unidad"` // "trabajo" o "minuto"
	Activo           bool                     `json:"activo"`
	Orden            int                      `json:"orden"`
	CreadoEn         time.Time                `json:"creado_en"`
}

// ReferenciaDrive es un archivo o carpeta de Drive elegido con Google Picker como material de referencia.
type ReferenciaDrive struct {
	ID     string `json:"id"`
	Nombre string `json:"nombre"`
	URL    string `json:"url"`
	Ruta   string `json:"ruta,omitempty"`
}

// ReferenciasDeCliente devuelve la lista de referencias; si solo existe la referencia única anterior, la incluye.
func ReferenciasDeCliente(lista []ReferenciaDrive, id, nombre, enlace *string) []ReferenciaDrive {
	if len(lista) > 0 {
		return lista
	}
	if id == nil || *id == "" {
		return []ReferenciaDrive{}
	}
	ref := ReferenciaDrive{ID: *id, Nombre: "Referencia de Drive"}
	if nombre != nil && *nombre != "" {
		ref.Nombre = *nombre
	}
	if enlace != nil {
		ref.URL = *enlace
	}
	return []ReferenciaDrive{ref}
}

type Cliente struct {
	EliminadoEn           *time.Time        `json:"-"`
	Descripcion           *string           `json:"descripcion,omitempty"`
	Redes                 []string          `json:"redes,omitempty"`
	DriveReferencias      []ReferenciaDrive `json:"drive_referencias"`
	DriveReferenciaID     *string           `json:"drive_referencia_id,omitempty"`
	DriveReferenciaNombre *string           `json:"drive_referencia_nombre,omitempty"`
	DriveReferenciaURL    *string           `json:"drive_referencia_url,omitempty"`
	FotoURL               *string           `json:"foto_url,omitempty"`
	DriveCarpetaID        *string           `json:"drive_carpeta_id,omitempty"`
	MaterialCarpetaID     *string           `json:"material_carpeta_id,omitempty"`
	ProductoCarpetaID     *string           `json:"producto_carpeta_id,omitempty"`
	ID                    int               `json:"id"`
	Nombre                string            `json:"nombre"`
	Activo                bool              `json:"activo"`
	Paquete               *string           `json:"paquete,omitempty"`
	DriveURL              *string           `json:"drive_url,omitempty"`
	Notas                 *string           `json:"notas,omitempty"`
	CreadoEn              time.Time         `json:"creado_en"`
}

type EstadoTarea string

const (
	EstadoTareaPendiente EstadoTarea = "pendiente"
	EstadoTareaHecha     EstadoTarea = "hecha"
	EstadoTareaAceptada  EstadoTarea = "aceptada"
	EstadoTareaRechazada EstadoTarea = "rechazada"
	EstadoTareaCancelada EstadoTarea = "cancelada"
)

// ReferenciaDriveTrabajo es una referencia de solo lectura para el asignado.
type ReferenciaDriveTrabajo struct {
	ID     string `json:"id"`
	Nombre string `json:"nombre"`
	URL    string `json:"url"`
	Tipo   string `json:"tipo"`
	Ruta   string `json:"ruta,omitempty"`
}

type EntregaInput struct {
	Publicaciones []Publicacion            `json:"publicaciones,omitempty"`
	Metodo        string                   `json:"metodo_entrega"`
	Nota          *string                  `json:"nota"`
	Cantidad      *int                     `json:"cantidad"`
	EnlaceMedios  *string                  `json:"enlace_medios"`
	EntregaNombre *string                  `json:"entrega_nombre"`
	EntregaTipo   *string                  `json:"entrega_tipo"`
	EntregaDrive  []ReferenciaDriveTrabajo `json:"entrega_drive,omitempty"`
}

type EntregaTarea struct {
	ID            int64                    `json:"id"`
	TareaID       int64                    `json:"tarea_id"`
	PerfilID      string                   `json:"perfil_id"`
	Metodo        string                   `json:"metodo_entrega,omitempty"`
	EnlaceMedios  *string                  `json:"enlace_medios,omitempty"`
	EntregaNombre *string                  `json:"entrega_nombre,omitempty"`
	EntregaTipo   *string                  `json:"entrega_tipo,omitempty"`
	EntregaDrive  []ReferenciaDriveTrabajo `json:"entrega_drive,omitempty"`
	Nota          *string                  `json:"nota,omitempty"`
	Cantidad      *int                     `json:"cantidad,omitempty"`
	Estado        string                   `json:"estado"`
	CreadaEn      time.Time                `json:"creada_en"`
	RetiradaEn    *time.Time               `json:"retirada_en,omitempty"`
}

type VistaAdjuntoTarea struct {
	Conservar     bool       `json:"conservar"`
	PurgadoEn     *time.Time `json:"purgado_en,omitempty"`
	ID            string     `json:"id"`
	Tipo          string     `json:"tipo"`
	Nombre        string     `json:"nombre"`
	Tamano        int        `json:"tamano"`
	Mime          string     `json:"mime"`
	DuracionMS    *int       `json:"duracion_ms,omitempty"`
	Resumir       bool       `json:"resumir"`
	EstadoResumen string     `json:"estado_resumen"`
	Resumen       []string   `json:"resumen,omitempty"`
	Transcripcion *string    `json:"transcripcion,omitempty"`
	ErrorResumen  *string    `json:"error_resumen,omitempty"`
}

type RechazoEvento struct {
	HistorialID   int64                    `json:"historial_id"`
	Motivo        string                   `json:"motivo"`
	DriveAdjuntos []ReferenciaDriveTrabajo `json:"drive_adjuntos,omitempty"`
	Adjuntos      []*VistaAdjuntoTarea     `json:"adjuntos,omitempty"`
	CreadoEn      time.Time                `json:"creado_en"`
}

type TareaHistorialItem struct {
	ID            int64                    `json:"id"`
	TareaID       int64                    `json:"tarea_id"`
	ActorID       *string                  `json:"actor_id,omitempty"`
	ActorNombre   string                   `json:"actor_nombre,omitempty"`
	Evento        string                   `json:"evento"`
	Detalle       string                   `json:"detalle"`
	MetodoEntrega *string                  `json:"metodo_entrega,omitempty"`
	EnlaceMedios  *string                  `json:"enlace_medios,omitempty"`
	EntregaNombre *string                  `json:"entrega_nombre,omitempty"`
	EntregaTipo   *string                  `json:"entrega_tipo,omitempty"`
	EntregaDrive  []ReferenciaDriveTrabajo `json:"entrega_drive,omitempty"`
	Nota          *string                  `json:"nota,omitempty"`
	Motivo        *string                  `json:"motivo,omitempty"`
	Cantidad      *int                     `json:"cantidad,omitempty"`
	DriveAdjuntos []ReferenciaDriveTrabajo `json:"drive_adjuntos,omitempty"`
	Adjuntos      []*VistaAdjuntoTarea     `json:"adjuntos,omitempty"`
	CreadoEn      time.Time                `json:"creado_en"`
}

type ResultadoReversionEntrega struct {
	Tarea           *Tarea
	HechaEnAnterior *time.Time
}

const MaxCaracteresGuion = 20_000

type Tarea struct {
	Publicaciones           []Publicacion            `json:"publicaciones,omitempty"`
	HoraLimite              string                   `json:"hora_limite,omitempty"`
	EntregaLimiteEn         *time.Time               `json:"entrega_limite_en,omitempty"`
	ArchivadoEn             *time.Time               `json:"archivado_en,omitempty"`
	ArchivadoAsignadoEn     *time.Time               `json:"archivado_asignado_en,omitempty"`
	DriveReferencias        []ReferenciaDriveTrabajo `json:"drive_referencias"`
	ID                      int64                    `json:"id"`
	TipoID                  int                      `json:"tipo_id"`
	Tipo                    *TipoTrabajo             `json:"tipo,omitempty"`
	ClienteID               *int                     `json:"cliente_id,omitempty"`
	Cliente                 *Cliente                 `json:"cliente,omitempty"`
	PiezaID                 *int                     `json:"pieza_id,omitempty"`
	Pieza                   *PiezaCorta              `json:"pieza,omitempty"`
	Titulo                  string                   `json:"titulo"`
	Descripcion             *string                  `json:"descripcion,omitempty"`
	Guion                   string                   `json:"guion,omitempty"`
	AsignadoA               string                   `json:"asignado_a"`
	Asignado                *Perfil                  `json:"asignado,omitempty"`
	CreadoPor               string                   `json:"creado_por"`
	AsignadorID             *string                  `json:"-"`
	Creador                 *Perfil                  `json:"creador,omitempty"`
	Estado                  EstadoTarea              `json:"estado"`
	FechaLimite             *string                  `json:"fecha_limite,omitempty"` // YYYY-MM-DD
	NotaPersona             *string                  `json:"nota_persona,omitempty"`
	MetodoEntrega           *string                  `json:"metodo_entrega,omitempty"`
	EnlaceMedios            *string                  `json:"enlace_medios,omitempty"`
	EntregaNombre           *string                  `json:"entrega_nombre,omitempty"`
	EntregaTipo             *string                  `json:"entrega_tipo,omitempty"`
	EntregaDrive            []ReferenciaDriveTrabajo `json:"entrega_drive,omitempty"`
	DriveCarpetaID          *string                  `json:"drive_carpeta_id,omitempty"`
	DriveCarpetaURL         *string                  `json:"drive_carpeta_url,omitempty"`
	DriveCarpetaNombre      *string                  `json:"drive_carpeta_nombre,omitempty"`
	DriveCarpetaRuta        *string                  `json:"drive_carpeta_ruta,omitempty"`
	MotivoRechazo           *string                  `json:"motivo_rechazo,omitempty"`
	BorradorEntrega         *EntregaTarea            `json:"borrador_entrega,omitempty"`
	RechazoActual           *RechazoEvento           `json:"rechazo_actual,omitempty"`
	Historial               []*TareaHistorialItem    `json:"historial,omitempty"`
	Cantidad                *int                     `json:"cantidad,omitempty"`
	CantidadAceptada        *int                     `json:"cantidad_aceptada,omitempty"`
	PrecioUnitarioCongelado *int64                   `json:"precio_unitario_congelado,omitempty"`
	PrecioCongelado         *int64                   `json:"precio_congelado,omitempty"`
	FacturaID               *int64                   `json:"factura_id,omitempty"`
	CreadaEn                time.Time                `json:"creada_en"`
	HechaEn                 *time.Time               `json:"hecha_en,omitempty"`
	ResueltaEn              *time.Time               `json:"resuelta_en,omitempty"`
	ResueltaPor             *string                  `json:"resuelta_por,omitempty"`
}

// PiezaCorta acompaña a la tarea para mostrar a qué pieza pertenece.
type PiezaCorta struct {
	ID     int    `json:"id"`
	Nombre string `json:"nombre"`
	Etapa  string `json:"etapa"`
}

type EstadoFactura string

const (
	EstadoFacturaAbierta EstadoFactura = "abierta"
	EstadoFacturaPagada  EstadoFactura = "pagada"
)

type Factura struct {
	ID        int64         `json:"id"`
	PerfilID  string        `json:"perfil_id"`
	Perfil    *Perfil       `json:"perfil,omitempty"`
	Estado    EstadoFactura `json:"estado"`
	CreadaEn  time.Time     `json:"creada_en"`
	PagadaEn  *time.Time    `json:"pagada_en,omitempty"`
	PagadaPor *string       `json:"pagada_por,omitempty"`
	Lineas    []*Tarea      `json:"lineas,omitempty"`
	Total     int64         `json:"total"`
}

type ResumenFacturasPersona struct {
	PerfilID       string     `json:"perfil_id"`
	Perfil         *Perfil    `json:"perfil"`
	FacturaAbierta *Factura   `json:"factura_abierta,omitempty"`
	TotalPendiente int64      `json:"total_pendiente"`
	Pagadas        []*Factura `json:"pagadas,omitempty"`
	TotalPagado    int64      `json:"total_pagado"`
}

type FiltroTareas struct {
	DesdeLimite       string
	HastaLimite       string
	VencidaAntesDe    *time.Time
	TituloExacto      string
	SoloArchivadas    bool
	ArchivoPersonal   bool
	IncluirArchivadas bool
	Limite            int
	ConCarpetaDrive   bool
	Estado            *EstadoTarea
	AsignadoA         *string
	ClienteID         *int
}

// Modelos F3: Estadísticas

type TotalesYo struct {
	Trabajos int   `json:"trabajos"`
	Minutos  int   `json:"minutos"`
	Valor    int64 `json:"valor"`
}

type EstadisticaTipoYo struct {
	TipoID   int    `json:"tipo_id"`
	Nombre   string `json:"nombre"`
	Unidad   string `json:"unidad"`
	Trabajos int    `json:"trabajos"`
	Minutos  int    `json:"minutos"`
	Valor    int64  `json:"valor"`
}

type RangoEstadisticaYo struct {
	Desde *string `json:"desde"`
	Hasta *string `json:"hasta"`
}

type EstadisticasYoResponse struct {
	Trabajos int                  `json:"trabajos"`
	Minutos  int                  `json:"minutos"`
	Valor    int64                `json:"valor"`
	PorTipo  []*EstadisticaTipoYo `json:"por_tipo"`
	Rango    *RangoEstadisticaYo  `json:"rango"`
	EsteMes  TotalesYo            `json:"este_mes"`
	Total    TotalesYo            `json:"total"`
}

type FiltroEstadisticasYo struct {
	Desde *time.Time
	Hasta *time.Time
}

type FiltroEstadisticasAdmin struct {
	Desde      time.Time
	Hasta      time.Time
	Agrupar    string // "dia", "semana", "mes"
	PersonaID  *string
	ClienteID  *int
	SinCliente bool
	TipoID     *int
}

type TotalesAdmin struct {
	Trabajos int   `json:"trabajos"`
	Minutos  int   `json:"minutos"`
	Valor    int64 `json:"valor"`
	Personas int   `json:"personas"`
	Clientes int   `json:"clientes"`
}

type PuntoSerieAdmin struct {
	Fecha    string `json:"fecha"`
	Trabajos int    `json:"trabajos"`
	Minutos  int    `json:"minutos"`
	Valor    int64  `json:"valor"`
}

type ItemPersonaEstadistica struct {
	PerfilID string  `json:"perfil_id"`
	Nombre   string  `json:"nombre"`
	Foto     *string `json:"foto"`
	Trabajos int     `json:"trabajos"`
	Minutos  int     `json:"minutos"`
	Valor    int64   `json:"valor"`
}

type ItemClienteEstadistica struct {
	ClienteID *int   `json:"cliente_id"`
	Nombre    string `json:"nombre"`
	Trabajos  int    `json:"trabajos"`
	Minutos   int    `json:"minutos"`
	Valor     int64  `json:"valor"`
}

type ItemTipoEstadistica struct {
	TipoID   int    `json:"tipo_id"`
	Nombre   string `json:"nombre"`
	Unidad   string `json:"unidad"`
	Trabajos int    `json:"trabajos"`
	Minutos  int    `json:"minutos"`
	Valor    int64  `json:"valor"`
}

type HayMasEstadisticas struct {
	PorPersona bool `json:"por_persona"`
	PorCliente bool `json:"por_cliente"`
	PorTipo    bool `json:"por_tipo"`
}

type RangoEstadisticasAdmin struct {
	Desde   string `json:"desde"`
	Hasta   string `json:"hasta"`
	Agrupar string `json:"agrupar"`
}

type EstadisticasAdminResponse struct {
	Rango      RangoEstadisticasAdmin    `json:"rango"`
	Totales    TotalesAdmin              `json:"totales"`
	Serie      []*PuntoSerieAdmin        `json:"serie"`
	PorPersona []*ItemPersonaEstadistica `json:"por_persona"`
	PorCliente []*ItemClienteEstadistica `json:"por_cliente"`
	PorTipo    []*ItemTipoEstadistica    `json:"por_tipo"`
	HayMas     HayMasEstadisticas        `json:"hay_mas"`
	EsteMes    *TotalesYo                `json:"este_mes,omitempty"`
	Total      *TotalesYo                `json:"total,omitempty"`
}

// Store define las operaciones que necesita el backend para F0 y F2.
// StoreF5 (equipo, adjuntos, asignaciones, Drive, piezas, cortes y push) se
// incrusta para que un solo tipo cubra todo lo que usan los handlers.
type Store interface {
	StoreF5
	StoreNotificaciones
	StoreRIA
	StoreApariencia
	StoreCelular
	StoreDriveOAuth
	StoreAdjuntosAsignacion
	StoreRetencion
	ActualizarTarea(ctx context.Context, id int64, campos map[string]any) (*Tarea, error)

	// Perfiles & Auth
	ObtenerPerfilPorID(ctx context.Context, id string) (*Perfil, error)
	ObtenerPerfilPorCorreo(ctx context.Context, correo string) (*Perfil, error)
	CrearOActualizarPerfil(ctx context.Context, perfil *Perfil) error
	ActualizarNombre(ctx context.Context, id string, nombre string) (*Perfil, error)
	ActualizarFoto(ctx context.Context, id string, fotoPath string) (*Perfil, error)

	// Equipo (solo miembros aprobados)
	ListarEquipo(ctx context.Context) ([]*Perfil, error)
	ObtenerMiembroEquipo(ctx context.Context, id string) (*Perfil, error)

	// Chat
	ListarMensajesChat(ctx context.Context, antesID int64, despuesID int64, limite int) ([]*ChatMensaje, error)
	CrearMensajeChat(ctx context.Context, autorID string, cuerpo string) (*ChatMensaje, error)
	EnviarChat(ctx context.Context, autorID, cuerpo string, respuesta *int64, adjuntos []int64, tarea ...int64) (*ChatMensaje, error)
	ObtenerMensajeChatPorID(ctx context.Context, id int64, incluirBorrado bool) (*ChatMensaje, error)
	EditarMensajeChat(ctx context.Context, id int64, autorID string, cuerpo string) (*ChatMensaje, error)
	EliminarMensajeChat(ctx context.Context, id int64, actorID string, esAdmin bool) error
	RestaurarMensajeChat(ctx context.Context, id int64, actorID string, esAdmin bool, ventana time.Duration) (*ChatMensaje, error)

	// Roles
	ListarRoles(ctx context.Context, soloActivos bool) ([]*Rol, error)
	CrearRol(ctx context.Context, rol *Rol) (*Rol, error)
	ActualizarRol(ctx context.Context, id int, campos map[string]any) (*Rol, error)

	// Admin
	ListarMiembros(ctx context.Context, filtro FiltroMiembros) ([]*Perfil, error)
	AprobarMiembro(ctx context.Context, id string) (*Perfil, error)
	SuspenderMiembro(ctx context.Context, id string) (*Perfil, error)
	ReactivarMiembro(ctx context.Context, id string) (*Perfil, error)
	AsignarRolesMiembro(ctx context.Context, id string, rolIDs []int) (*Perfil, error)
	CambiarEsAdmin(ctx context.Context, id string, esAdmin bool) (*Perfil, error)

	// Storage (avatares)
	GuardarAvatar(ctx context.Context, nombreArchivo string, datos []byte, contentType string) (string, error)

	// F2: Tipos de Trabajo
	ListarTiposTrabajo(ctx context.Context, soloActivos bool) ([]*TipoTrabajo, error)
	ObtenerTipoTrabajoPorID(ctx context.Context, id int) (*TipoTrabajo, error)
	CrearTipoTrabajo(ctx context.Context, t *TipoTrabajo) (*TipoTrabajo, error)
	ActualizarTipoTrabajo(ctx context.Context, id int, campos map[string]any) (*TipoTrabajo, error)

	// F3: Clientes
	ListarClientes(ctx context.Context, soloActivos bool) ([]*Cliente, error)
	ObtenerClientePorID(ctx context.Context, id int) (*Cliente, error)
	CrearCliente(ctx context.Context, nombre string) (*Cliente, error)
	ActualizarCliente(ctx context.Context, id int, campos map[string]any) (*Cliente, error)
	GuardarFotoCliente(context.Context, int, string, string, []byte) error
	LeerFotoCliente(context.Context, int, string) ([]byte, error)

	// F2 y F3: Tareas
	CrearTarea(ctx context.Context, t *Tarea) (*Tarea, error)
	ObtenerTareaPorID(ctx context.Context, id int64) (*Tarea, error)
	ListarTareas(ctx context.Context, filtro FiltroTareas) ([]*Tarea, error)
	ContarTareasPorRevisar(ctx context.Context) (int, error)
	MarcarTareaHecha(ctx context.Context, id int64, asignadoID string, nota *string, cantidad *int, enlaceMedios *string) (*Tarea, error)
	EntregarTarea(ctx context.Context, id int64, asignadoID string, entrada EntregaInput) (*Tarea, error)
	RevertirEntregaTarea(ctx context.Context, id int64, asignadoID string) (*ResultadoReversionEntrega, error)
	AceptarTarea(ctx context.Context, id int64, adminID string, cantidad *int) (*Tarea, error)
	EliminarCliente(ctx context.Context, id int, nombre string) error
	ArchivarTarea(ctx context.Context, id int64, actor string, archivar bool) error
	BorrarTrabajosArchivados(ctx context.Context, actor string, ids []int64) (pendienteStorage bool, err error)
	LimpiarStorageArchivados(ctx context.Context) error
	GuardarPublicaciones(ctx context.Context, id int64, actor string, enlaces []Publicacion) ([]Publicacion, error)
	PedirDeNuevoTarea(ctx context.Context, id int64, adminID string, motivo string, plazo ...string) (*Tarea, error)
	RechazarTarea(ctx context.Context, id int64, adminID string, motivo string) (*Tarea, error)
	RechazarTareaConDetalle(ctx context.Context, id int64, adminID string, motivo string, driveAdjuntos []ReferenciaDriveTrabajo) (*Tarea, error)
	ObtenerHistorialTarea(ctx context.Context, tareaID int64) ([]*TareaHistorialItem, error)
	AdminsVieronTareaDesde(ctx context.Context, tareaID int64, desde *time.Time) ([]string, error)
	CancelarTarea(ctx context.Context, id int64, adminID string) (*Tarea, error)

	// F2 y F3: Facturas
	ObtenerFacturaAbierta(ctx context.Context, perfilID string) (*Factura, error)
	ListarFacturasPerfil(ctx context.Context, perfilID string) ([]*Factura, error)
	ObtenerFacturaPorID(ctx context.Context, id int64) (*Factura, error)
	ListarResumenFacturasAdmin(ctx context.Context) ([]*ResumenFacturasPersona, error)
	MarcarFacturaPagada(ctx context.Context, id int64, adminID string) (*Factura, error)
	QuitarLineaFactura(ctx context.Context, facturaID int64, lineaID int64, adminID string) (*Factura, error)

	// F3: Estadísticas
	ObtenerEstadisticasYo(ctx context.Context, perfilID string, filtro FiltroEstadisticasYo) (*EstadisticasYoResponse, error)
	ObtenerEstadisticasAdmin(ctx context.Context, filtro FiltroEstadisticasAdmin) (*EstadisticasAdminResponse, error)
}
