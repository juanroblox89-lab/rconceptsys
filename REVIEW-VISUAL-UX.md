# Review visual y de UX — rconceptsys

> Auditoría integral de solo lectura sobre el worktree `rconceptsys-review` (HEAD `2d2d647`).
> Evidencia: **204 capturas headless** (`capturas-review-visual/`, 375×812 y 1280×800 en Claro, Oscuro y Glass; 3 roles: Admin, Camarógrafo y Editor; 0 errores de runtime) + mediciones DOM (`capturas-review-visual/mediciones.json`) + lectura directa de código.

---

## Resumen ejecutivo (5 mejoras de mayor impacto)

1. **Corregir contrastes WCAG AA rotos en toda la app y unificar la paleta semántica:** en claro, `--rc-texto-secundario` (`4,10:1`, 502 instancias), `--rc-texto-tenue` (`4,24:1`), `--rc-verde-texto` (`4,12–4,29:1`) y `--rc-morado` (`3,05:1`) fallan AA; en Glass oscuro el contador `.navBadge` llega a **`1,23:1`** (blanco sobre celeste `#CCEDFF`) y los chips de rol en el chat oscuro caen a **`3,00–3,31:1`**.
2. **Arreglar los 4 fallos visibles de maquetación y corte:** nombres de cliente partidos letra por letra (`Estu / dio / Nort / e`) en `MisTareas`; enlaces de `Publicaciones` saliéndose a `x = 407 px` en móvil (375 px); columnas de `FilaTrabajo` desalineadas entre filas en 1280 px; y hueco vacío de 160 px por `flex: 1 1 160px` en `AdminEquipo`.
3. **Subir objetivos táctiles a ≥ 40 px y campos móviles a 16 px:** en 375 px hay entre 4 y 36 controles `< 40 px` por pantalla (`.rc-btn--sm` a 32 px, menú hamburguesa a 28×28 px, `.rc-input-contenedor` a 30 px con texto de 13–14 px que dispara zoom en iOS, `roleToggle` a 28 px, `Interruptor` a 20 px).
4. **Eliminar rodeos con atajos directos y paleta `Ctrl+K`:** hoy asignar desde la ficha del cliente toma 4 clics, abrir un trabajo desde «Recientes» lleva a la lista genérica (y repite 3 veces «Grabación Eva»), y en `/trabajos/[id]` el trabajador no puede entregar ni el admin aprobar/rechazar sin volver a `/tareas`.
5. **Limpiar animaciones rotas, ruido visual heredado y consistencia:** reparar `@keyframes rc-entrada` roto en `chat.module.css`, el parpadeo estroboscópico de `280 ms` en `Esqueleto`, la pérdida de transición de `box-shadow` en `.rc-btn`, retirar botones `variante="vidrio"` y `.rc-mancha` residuales, y unificar nombres de estado (hoy conviven *Devuelto / Por corregir / Rechazada*) y trazos SVG (hoy 10 grosores distintos).

---

## Hallazgos por pantalla

### 0. Shell global, barra lateral, navegación y controles base

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 0.1 | **Contador `.navBadge` ilegible en Glass oscuro (`1,23:1`) y bajo en Claro/Oscuro (`2,46:1`).** `menu-camarografo-375-glass.png`, `ria-1280-glass.png`; `components/Sidebar.module.css:147-148` usa `background: var(--rc-azul); color: #ffffff`. | Usar `background: var(--rc-acento-solido); color: var(--rc-acento-sobre);` (ver paleta: `5,82:1` claro, `7,39:1` oscuro, `9,46:1` Glass). | Alto | S |
| 0.2 | **«Recientes» en la barra lateral repite textos idénticos y no abre el trabajo.** En `chat-1280-claro.png` y `trabajos-1280-claro.png` aparecen 3 filas iguales («Grabación Eva») y todas enlazan a `/asignaciones` (`components/Sidebar.tsx:78-86, 277-279`). | En `Sidebar.tsx`, enlazar cada ítem a `/trabajos/${asignacion.tarea.id}?desde=recientes` y mostrar título corto o `Cliente · Persona` (`tarea.cliente?.nombre ?? tarea.titulo`), con punto de estado por color semántico. | Alto | S |
| 0.3 | **Objetivos táctiles `< 40 px` en cabecera y drawer móvil.** En 375 px (`chat-375-claro.png`, `menu-camarografo-375-glass.png`): `Abrir menú` mide `28×28 px` (`AppShell.module.css:63-64`), `Cerrar barra` `30×30 px` (`Sidebar.module.css:61-62`), campana `38×38 px` (`CampanaNotificaciones.module.css:2`), ítems de «Recientes» `26 px` (`Sidebar.module.css:221`), `.perfilBoton` `36 px` (`Sidebar.module.css:289`) y `.perfilMenuItem` `30 px` (`Sidebar.module.css:374`). | Subir en móvil (`@media (max-width: 767px)`) a `min-height: 40px; min-width: 40px` en `.menuButton`, `.collapseButton`, `.boton` de campana, `.recienteItem`, `.perfilBoton` y `.perfilMenuItem`. | Alto | S |
| 0.4 | **Inconsistencias de rol y tamaño de íconos en `Sidebar` y riel colapsado.** En `Sidebar.tsx:335` vs `348`, los enlaces del menú de perfil usan `size={20}` y «Cerrar sesión» `size={14}`. Para Camarógrafo (`Sidebar.tsx:327-330`) el menú inferior oculta *Personalización* y *Ayuda*, dejándolo sin acceso a `/personalizacion`. En el riel colapsado (`AppShell.tsx:154`) `pathname === href` pierde el estado activo en subrutas (`/trabajos/10`, `/clientes/7`) y no muestra el contador de Tareas. | Unificar íconos del menú en `size={18} strokeWidth={1.75}`; dejar enlace a *Personalización* y *Ayuda* también para Camarógrafo; usar `pathname.startsWith(item.href)` y pasar contador de Tareas al riel en `AppShell.tsx`. | Medio | S |
| 0.5 | **Botones pequeños (`.rc-btn--sm`), `.rc-btn--icono` y campos `<Campo>` por debajo de mínimos táctiles y de fuente móvil.** `app/estilo/componentes.css:271-275, 389-395, 445-479, 2266-2269`: `.rc-btn--sm` queda en `32 px` en 375 px, `.rc-btn--icono` en `37 px`, `.rc-input-contenedor` en `30 px` con `font-size: 13–14 px` (dispara zoom iOS) mientras `<Selector>` (`controles.module.css:1`) mide `40 px` con `16 px`. | En `app/estilo/componentes.css` y `escala-movimiento.css`: fijar `.rc-input-contenedor` y `.rc-select-contenedor` a `min-height: 40px` (`44px` en `< 768px`) y `font-size: 16px` en `< 768px`; fijar `.rc-btn--sm` y `.rc-btn--icono` a `min-height: 40px; min-width: 40px` en `@media (max-width: 767px)`. | Alto | M |
| 0.6 | **Transición de `box-shadow` pisada en todos los `<button>` y foco invisible en `Radio` y `Slider`.** `app/estilo/escala-movimiento.css:13` (`button:not([disabled])`, especificidad `(0,1,1)`) sobrescribe `.rc-btn` (`(0,1,0)`) y deja `transition-property: scale, color, background-color` (medido en `mediciones.json`), anulando el relieve neumórfico. Además `app/globals.css:83-94` aplica `outline: none !important` a todos los `input`, y `componentes.css:619-735` carece de `:focus-visible` para `.rc-radio__input` y `.rc-slider__input`. | Mover `scale` dentro de `.rc-btn` o ampliar `escala-movimiento.css:13` sin sobreescribir `box-shadow`; añadir `.rc-radio__input:focus-visible + .rc-radio__circulo` y `.rc-slider__input:focus-visible ~ .rc-slider__perilla` con `box-shadow: var(--rc-elev-foco-azul)`. | Medio | S |
| 0.7 | **Animación estroboscópica en `<Esqueleto />`, `Modal` sin focus-trap y `ProveedorAvisos` montado dos veces.** `components/ui/Esqueleto.tsx:46-47` activa a la vez `rc-espera 280ms infinite alternate` (`escala-movimiento.css:15`, parpadeo casi 2 Hz) y `rc-pulso 1.6s` (`componentes.css:1515`). `components/ui/Modal.tsx:37-60` no atrapa `Tab`, no bloquea scroll del fondo, no usa portal y muestra un borde azul alrededor de todo el diálogo al abrir (`pedir-de-nuevo-375-claro.png`). `app/layout.tsx:40` y `app/(app)/layout.tsx:9` anidan dos `ProveedorAvisos`. | Eliminar `rc-espera` de 280 ms y dejar un solo pulso suave (`1.4s var(--rc-curva)`) con `prefers-reduced-motion`; añadir `createPortal`, focus-trap y `outline: none` al contenedor `tabIndex={-1}` en `Modal.tsx` (enfocando el primer control o título); quitar `ProveedorAvisos` duplicado de `app/(app)/layout.tsx` y añadir prop `accion` («Deshacer») en `Aviso.tsx`. | Medio | M |
| 0.8 | **Doble petición `api.getYo()` y botón `cargando` que borra la etiqueta.** `AppShell.tsx:35` y `Sidebar.tsx:142` consultan `/api/yo` en paralelo (y cada página repite). `components/ui/Boton.tsx:72` oculta `children` al estar `cargando={true}`, dejando texto muerto en `pendiente/page.tsx:86` y `perfil/page.tsx:189, 239`. | Consumir `usePerfilActual()` en `Sidebar` y pantallas; en `Boton.tsx`, mantener `children` junto al spinner inline (con `gap`) o aceptar `textoCargando` opcional para que los botones de ancho completo no queden vacíos. | Bajo | S |

---

### 1. Login, Registro y Pendiente (`/login`, `/registro`, `/pendiente`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 1.1 | **Botón principal con `variante="vidrio"` y mancha difusa se ve lavado/deshabilitado.** `login-375-claro.png`, `login-375-glass.png`, `registro-375-claro.png`, `pendiente-375-claro.png`; `app/login/page.tsx:102`, `app/registro/page.tsx:157`, `app/pendiente/page.tsx:79`. | Cambiar a `variante="primario"` sólido (con `--rc-acento-solido` / `--rc-acento-sobre`) y altura `min-height: 48px` (`font-size: 16px`), retirando `.rc-mancha` y `rc-vidrio` de Auth. | Alto | S |
| 1.2 | **Campos de formulario raquíticos (`30 px`, `14 px` en móvil), botón «Ver contraseña» diminuto (`24×24 px`) y desnivel en Registro.** `login-375-claro.png`, `registro-375-claro.png`; `app/login/login.module.css:70-85`. En `/registro`, `<CampoCelular>` (`40 px`) queda mezclado entre inputs de `30 px`. | En `app/login/login.module.css`, subir `.rc-input-contenedor` a `min-height: 46px` y `font-size: 16px` (`compact-ui` §5); ampliar `.togglePasswordBtn` a `40×40 px` y `.link` del pie a `min-height: 40px; display: inline-flex; align-items: center`. | Alto | S |
| 1.3 | **Banner de error sin `role="alert"` y descripción en `/pendiente` bajo contraste (`4,10:1`).** `app/login/page.tsx:50`, `app/registro/page.tsx:64`, `pendiente-375-claro.png`. | Añadir `role="alert"` a `.errorBanner`; aplicar `--rc-texto-secundario` actualizado (`6,47:1`). | Medio | S |

---

### 2. Chat de equipo y barra derecha «Equipo» (`/`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 2.1 | **Chips de rol ilegibles en oscuro (`3,00–3,31:1`) y justos en claro (`4,45:1`).** `chat-375-oscuro.png`, `chat-375-claro.png`; `app/(app)/page.tsx:617` inyecta `style={{ color: rol.color }}` (hex de modo claro `#2563EB`, `#7C3AED`) directo sobre fondo oscuro. | Mapear roles a tokens semánticos por tema (`--rc-rol-cam-bg/texto`, `--rc-rol-ed-bg/texto`, `--rc-rol-sub-bg/texto`, o derivación `color-mix` adaptada a `light-dark()`) garantizando `≥ 6,5:1` en los 3 temas. | Alto | S |
| 2.2 | **Animación de entrada de burbujas rota (dead CSS).** `app/(app)/chat.module.css:178` referencia `animation: rc-entrada 180ms ...`, pero `@keyframes rc-entrada` no existe dentro de `chat.module.css` (CSS Modules renombra el identificador global). | Definir `@keyframes rc-entrada` dentro de `app/(app)/chat.module.css` (`from { opacity: 0.7; transform: translateY(4px); } to { opacity: 1; transform: none; }`) respetando `prefers-reduced-motion`. | Medio | S |
| 2.3 | **Botón `✕` muerto en `EquipoBarra` en desktop (1280 px), botón «Reintentar» roto y botón `Info` sin acción.** `chat-1280-claro.png`; en `components/EquipoBarra.module.css:23` `.cerrar { display: none; }` queda pisado por `.iconoBoton { display: grid; }` en la línea `81`. En `components/EquipoBarra.tsx:137`, `Reintentar` solo llama `setCargando(true)` sin invocar `cargar()`, dejando esqueleto infinito; y líneas `108-115` renderizan un `<button>` con solo `title` nativo sin `onClick`. | Mover `@media (min-width: 1280px) { .cerrar { display: none; } }` después de `.iconoBoton`; arreglar `onClick={() => { setCargando(true); void cargar(); }}`; sustituir el botón `Info` muerto por un `<Tooltip>` real o texto breve debajo del título. | Alto | S |
| 2.4 | **Carga del chat sin skeleton, `.rc-mancha` residual en botón enviar y botones `< 40 px` en móvil.** `app/(app)/page.tsx:583-587` muestra texto plano «Cargando mensajes…»; línea `865` mantiene `.rc-mancha--azul`; `chat.module.css:27-28` deja `.infoBoton` en `32×32 px` y `AdjuntoVista` deja «Abrir carpeta» en `32 px`. | Reemplazar texto de carga por 3 burbujas `<Esqueleto />`; quitar `.rc-mancha--azul` del botón enviar; subir `.infoBoton` y botón de adjunto a `40 px` en móvil. | Medio | S |

---

### 3. Notificaciones (`CampanaNotificaciones`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 3.1 | **Sin acciones rápidas desde la notificación (3–4 clics para entregar o revisar) y sin marcar individual como leída sin navegar.** `notificaciones-375-claro.png`, `components/CampanaNotificaciones.tsx:153-172`. Además, el estado de carga (`línea 141`) es texto plano («Cargando avisos…») y «Marcar todo» no da feedback visual. | Añadir acción rápida contextual por tipo (`tarea-nueva` / `entrega-devuelta` → botón *Entregar* directo a `/tareas?entregar=<id>`; `entrega-hecha` → botón *Revisar* y acceso a Drive si existe) + botón discreto «Marcar leída» por ítem + 3 filas `<Esqueleto />` al cargar + toast al marcar todo. | Alto | M |
| 3.2 | **Controles `< 40 px` en móvil, color morado de RIA fuera de tokens y contraste verde bajo (`4,12:1`).** `notificaciones-375-claro.png`; `CampanaNotificaciones.module.css:2, 38, 46, 59` (38/36/36/32 px), línea `84` hardcodea `light-dark(#6d3fd6, #c4a6ff)`, y `ENTREGA POR REVISAR` usa `--rc-verde-texto` (`4,12:1` en claro). Trazos mezclados (`1.75`, `1.8`, `2`) en `CampanaNotificaciones.tsx:116, 128, 161`. | Subir `.boton`, `.marcarTodo`, `.engranaje` y `.pestana` a `min-height: 40px` en móvil; usar tokens `--rc-ria-texto/suave` y `--rc-exito-texto/suave`; unificar `strokeWidth={1.75}`; añadir degradado inferior sutil cuando la lista tiene scroll. | Medio | S |

---

### 4. Mis tareas — Camarógrafo y Editor (`/tareas` + Archivadas + Modal Entregar)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 4.1 | **BUG VISUAL GRAVE: el nombre del cliente se parte letra por letra en vertical (`Estu / dio / Nort / e / Arq / uite / ctur / a` y `Café / Álam / o`).** `tareas-editor-1280-oscuro.png`, `tareas-camarografo-375-claro.png`; `app/(app)/tareas/tareas.module.css:115-126` enfrenta `.tareaIdentidad` (`overflow-wrap: anywhere`) contra `.entregaFecha` (`flex-shrink: 0`) en la misma fila flex. Además, cuando `relativa` ya muestra fecha (`5 de dic de 2026 · 6:00 p. m.`), `<small>{fecha.absoluta}</small>` (`MisTareas.tsx:1120`) la duplica idéntica debajo. | Reestructurar la cabecera de `TarjetaTarea` (`MisTareas.tsx:1102-1126`) en 2 filas claras: fila 1 = Avatar + Nombre del cliente (`overflow-wrap: break-word; line-clamp: 2`) + chip de tipo; fila 2 = píldora de plazo/urgencia (sin repetir `absoluta` si `relativa` ya la contiene). | Alto | S |
| 4.2 | **Sin jerarquía visual de urgencia por hora límite y confusión naranja/rojo en «Por corregir».** `tareas-camarografo-375-claro.png`; `lib/fecha-entrega.ts:24` solo distingue ya vencidas (`urgente`), dejando «Entrega hoy a las 11:30 a. m.» igual que un trabajo para la semana siguiente. En `tareas.module.css:81`, `.tareaCardPorCorregir` usa borde naranja mientras `.motivoRechazoBox` (`línea 173`) es rojo. | Ampliar `fechaEntrega()` en `lib/fecha-entrega.ts` con niveles `vencida` (rojo suave + ícono alerta), `hoy` / `<= 4 h` (naranja suave + ícono reloj), `manana` (acento tenue) y `normal` (neutro). Usar borde rojo semántico (`--rc-peligro`) en «Por corregir» para alinear tarjeta, badge y caja de motivo. | Alto | S |
| 4.3 | **Todos los botones del pie de tarjeta miden `32 px` en móvil y desalineación de altura en grilla desktop.** `tareas-camarografo-375-claro.png`, `tareas-editor-375-claro.png` (`mediciones.json`: 14–19 targets `< 40 px`: *Entregar*, *Ver trabajo*, *Corregir*, *Cambiar*, *Archivar*, *Copiar guion*, *Abrir*). | Cambiar acciones de `TarjetaTarea` (`MisTareas.tsx:1230-1262`) a altura táctil `40 px` en móvil, fijar `.tareaFooter { margin-top: auto; }` y en desktop usar `align-items: stretch` con pies alineados al fondo (`compact-ui` §4). | Alto | S |
| 4.4 | **Modal «Marcar tarea como hecha» con inputs de `30 px` / `14 px` (zoom iOS) y textarea de solo `48 px`.** `entregar-modal-375-oscuro.png` (`mediciones.json`: `Minutos grabados` `h=30, fontSize=14`, textareas `h=48, fontSize=14`, botón cerrar `36×36`). Además, las pestañas «Entrega por Drive» / «Entrega por WhatsApp» parten en 2 líneas en 375 px. | Heredar campos de `44 px` y `16 px` en móvil; dar `min-height: 88px` a los textareas del modal; acortar etiquetas del segmentado a «Por Drive» / «Por WhatsApp» y botón cerrar a `40×40 px`. | Medio | S |
| 4.5 | **Estado vacío de 4 secciones apila tarjetas vacías largas y confusión de término «Mis tareas» vs «Tareas».** En `MisTareas.tsx:580-650`, si no hay tareas en revisión o aceptadas, cada bloque muestra una `<Tarjeta variante="vacia" />` completa, alargando la página. Sidebar llama «Mis tareas» a Camarógrafo y «Tareas» a Editor, pero ambos ven el título «Mis tareas». | Colapsar secciones vacías secundarias (*Por revisar (0)*, *Aceptadas (0)*) a una línea compacta o pestañas de filtro rápido (`Activas / Por revisar / Aceptadas / Archivadas`), reduciendo el alto móvil ~35 %. | Medio | M |

---

### 5. Bandeja de tareas — Admin (`/tareas` como Admin)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 5.1 | **Botón «Archivados» huérfano fuera de `<CabeceraPagina>` y tarjetas de «Bandeja por revisar» desalineadas.** `tareas-admin-1280-claro.png`; en `components/AdminTareas.tsx`, «Archivados» queda solo en una fila extra bajo el título en vez de acompañar a «+ Asignar trabajo» en `acciones`. Las dos tarjetas lado a lado no alinean `Nota`, `Entregables` ni `Valor` cuando una tiene `Minutos grabados`. | Mover «Archivados» a `CabeceraPagina acciones` (igual que `/asignaciones`). Aplicar `subgrid` en desktop para `.reviewGrid` / `.reviewCard` (`compact-ui` §4) o separar fila fija de pie (`Valor` + botonera con `margin-top: auto`). | Medio | S |
| 5.2 | **Chip verde usado para el nombre del Cliente (confunde con estado Aprobado) y contraste bajo en `$ 75.000` (`4,12:1`) y «Entregado por WhatsApp» (`4,29:1`).** `tareas-admin-1280-claro.png`; `AdminTareas.tsx:450-457` usa `<Chip punto="verde">` para clientes y `<Chip punto="azul">` para cualquier rol. En 375 px (`tareas-admin-375-claro.png`), `Abrir`, `Rechazar`, `Aceptar`, `Abrir en Drive` y `Carpeta de la tarea` miden `32 px` (28 targets `< 40 px`). | Reservar el verde solo para éxito/aprobación/pagos; mostrar cliente en chip neutro (`--rc-neutro-suave`) con ícono o inicial, y rol con su token de rol. Subir botones de tarjeta a `40 px` en móvil y aplicar `--rc-exito-texto` (`6,46:1`). | Alto | S |
| 5.3 | **Inconsistencia terminológica de estados en la misma pantalla.** En `AdminTareas.tsx:579-584`, el filtro dice *Por revisar (hecha)* / *Aceptada* / *Por corregir*, mientras las filas debajo (`FilaTrabajo.tsx:10-12`) muestran *Entregado* / *Aprobado* / *Devuelto* — y el modal de aceptar (`AdminTareas.tsx:616`) titula «Anotar tarea en la factura» con botón «Anotar» (distinto a «Aceptar»). | Adoptar un glosario único en toda la app: **Pendiente · En curso · Por revisar · Por corregir · Aceptada · Vencida · Archivada · Cancelada**, y titular el modal «Aceptar y anotar en factura» con CTA «Aceptar entrega». | Alto | S |

---

### 6. Trabajos y Archivados (`/asignaciones`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 6.1 | **Columnas desalineadas en 1280 px y quiebre feo de `p. m.` en una línea huérfana.** `trabajos-1280-claro.png`; `components/FlujoTrabajo.module.css:78` define `grid-template-columns: minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1.1fr) 90px auto;`. Las filas con botón «Archivar» ensanchan el `auto` final y corren 50–80 px a la izquierda `Persona`, `Meta` y `Estado` respecto a las filas sin «Archivar». Además, `6:00 p. m.` se parte en `6:00 p.` / `m.`. | Fijar la columna de estado a `108px` y la de acciones a un ancho fijo compartido (`196px` con `justify-content: flex-end`), y formatear `p.\u00A0m.` / `a.\u00A0m.` con espacio indivisible (`\u00A0`) en `lib/fecha-entrega.ts:23`. | Alto | S |
| 6.2 | **Sin buscador de texto, sin filtro por Cliente, sin «Pedir de nuevo» ni acceso rápido a Drive desde la lista.** `trabajos-1280-claro.png`, `app/(app)/asignaciones/page.tsx:114-177`. Además, las etiquetas del bloque de filtros mezclan 2 estilos (`Persona`/`Estado` en 12 px tenue vs `Desde`/`Hasta` en 14 px semibold), y el select dice *Entregada / Aprobada / Rechazada* frente a badges *Entregado / Aprobado / Devuelto*. | Añadir buscador rápido por título/cliente + selector de Cliente; incluir en cada `FilaTrabajo` botón ícono de Drive (si tiene carpeta/entrega) y `BotonPedirDeNuevo` en trabajos aceptados (evitando entrar al detalle); unificar etiquetas de filtros con `.rc-campo-etiqueta`. | Alto | M |
| 6.3 | **«Archivar» desaparece la fila en silencio (sin toast ni «Deshacer») y mide `32 px` en móvil.** `components/AccionesDiciembre.tsx:71-76`, `app/(app)/asignaciones/page.tsx:176`. | Mostrar toast `mostrarAviso({ tipo: 'info', titulo: 'Trabajo archivado', accion: { etiqueta: 'Deshacer', onClick: ... } })` y aplicar `min-height: 40px` en móvil. | Medio | S |
| 6.4 | **Estado «Vencido» pisa y oculta «Devuelto» (`Por corregir`), y «Pendiente» / «Cancelado» son visualmente idénticos.** `components/FilaTrabajo.tsx:38-41`, `FlujoTrabajo.module.css:64-68`. | Separar **Estado** (Pendiente, Por revisar, Por corregir, Aceptada, Cancelada, Archivada) de **Urgencia de plazo** (píldora o color en la fecha: «Vencida hace 2 d» / «Hoy 11:30 a. m.»), evitando que «Vencido» borre «Por corregir». | Alto | S |

---

### 7. Detalle de trabajo (`/trabajos/[id]`), Asignar trabajo (`/trabajos/nuevo`) y Pedir de nuevo

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 7.1 | **En `/trabajos/[id]` no se puede entregar (trabajador) ni aceptar/rechazar (admin) sin regresar a `/tareas`.** `trabajo-detalle-cam-375-claro.png`, `components/PaginaTrabajo.tsx:77-116`. Además, las confirmaciones («Cambios guardados.», «El trabajo volvió a pendiente.») se imprimen como `<p role="status">` sin estilo (`línea 83`) en vez de toast. | Añadir botón primario **Entregar / Volver a entregar** en cabecera para el asignado (`pendiente`/`rechazada`) y botones **Aceptar / Rechazar** para admin cuando `estado === "hecha"` (reutilizando los modales existentes); migrar `exito` a `useAviso()`. | Alto | M |
| 7.2 | **En `FormularioAsignacion`: 3 estilos distintos de etiquetas, placeholder regional («coge los medios»), carga sin skeleton y sin soporte `?cliente=<id>`.** `asignar-trabajo-375-claro.png`; `components/FormularioAsignacion.tsx:31, 257, 282`, `app/(app)/trabajos/nuevo/page.tsx:3`. | Unificar todas las etiquetas de `Campo`, `CampoFecha`, `CampoHora` y `SelectorCarpetaTrabajo` a un solo estilo (`13px`, `600`, `--rc-texto`); cambiar placeholder a *«Indica qué tomas, formato o referencias usar…»*; mostrar `<Esqueleto />` mientras carga el catálogo; aceptar `clienteInicial` desde `?cliente=<id>` y preseleccionar su carpeta de Drive automáticamente. | Medio | S |
| 7.3 | **Enlaces de «Publicaciones» desbordan a `x = 407 px` en móvil (375 px) y se recortan.** `pedir-de-nuevo-375-claro.png`, `cliente-ficha-375-claro.png` (`mediciones.json`: `left: 29, right: 407, vw: 375`); `components/FlujoTrabajo.module.css:279-281` omite `min-width: 0` en `.publicaciones > li` y `.publicacion`, haciendo que la URL con `white-space: nowrap` rompa el ancho del panel. | En `FlujoTrabajo.module.css:279-282`: añadir `.publicaciones { grid-template-columns: minmax(0, 1fr); }`, `.publicaciones > li { min-width: 0; }` y `.publicacion { min-width: 0; max-width: 100%; }` para que `text-overflow: ellipsis` recorte limpio dentro de 375 px. | Alto | S |
| 7.4 | **Modal «Pedir de nuevo» con contorno azul perimetral al abrir y botón `✕` de `36×36 px`.** `pedir-de-nuevo-375-claro.png`; heredado de `Modal.tsx:42` + `globals.css:77` y `componentes.css:1854`. | Se resuelve con el hallazgo `0.7` (enfocar primer input o suprimir ring del wrapper `tabIndex={-1}`, y ampliar `✕` a `40×40 px`). | Bajo | S |

---

### 8. Clientes y Ficha de cliente (`/clientes`, `/clientes/[id]`, `/clientes/[id]/editar`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 8.1 | **Imposible asignar un trabajo desde la ficha del cliente (obliga a 4 clics y 2 pantallas).** `cliente-ficha-1280-oscuro.png`, `cliente-ficha-375-claro.png`; `components/PaginaCliente.tsx:80` solo muestra botón «Editar». | Añadir botón primario **+ Asignar trabajo** junto a «Editar» en `PaginaCliente.tsx:80` enlazando a `/trabajos/nuevo?desde=cliente-${cliente.id}&cliente=${cliente.id}` (y acción rápida equivalente en `ClientesPanel.tsx`). | Alto | S |
| 8.2 | **Lista de clientes aún expone `paquete` retirado, no distingue visualmente «Inactivo» y carece de acceso rápido a Drive.** `clientes-1280-claro.png`; `components/ClientesPanel.tsx:48` imprime `c.paquete?.trim()` («12 reels/mes») aunque `Paquete contratado` salió de la UI en F7; «Activo» e «Inactivo» comparten el mismo texto gris; solo ofrece «Ver >» (`32 px` en móvil). | Quitar `c.paquete` de `ClientesPanel.tsx:48`; mostrar badge semántico `Inactivo` (neutro tenue) cuando `!c.activo`; añadir botón rápido «Drive» (si tiene `drive_url`) y subir «Ver» a `40 px` en móvil. | Medio | S |
| 8.3 | **Rejilla de Estadísticas con 7 ítems deja hueco vacío (4+3 en desktop, 2+2+2+1 en móvil), enlaces de Publicaciones desbordan en 375 px y enlaces de Drive con alturas dispares.** `cliente-ficha-1280-oscuro.png`, `cliente-ficha-375-claro.png`; `PaginaCliente.tsx:100-108`. | Mostrar «Última entrega» como subtítulo de la cabecera de Estadísticas (dejando **6 KPIs pares**: 3×2 en desktop, 2×3 en móvil, cero huecos); aplicar corrección `7.3` a `Publicaciones`; unificar píldoras de Drive con `align-items: stretch` y altura mínima homogénea. | Medio | S |

---

### 9. Drive: selector (Google Picker), aviso de cuenta y `/drive-cambio`

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 9.1 | **Fricción repetitiva de `AvisoCuentaDrive` en cada selección de Drive.** `components/ui/AvisoCuentaDrive.tsx:28-46`, `SelectorCarpetaTrabajo.tsx:155-165`, `MisTareas.tsx:840-848`. Cada vez que se pulsa *Añadir carpeta* o *Elegir de Drive*, aparece una tarjeta intermedia exigiendo otro clic (*Abrir Google Drive*) sin opción de recordar durante la sesión. | Añadir casilla opcional *«Ya inicié sesión con esta cuenta hoy»* (guardada en `sessionStorage` por 12 h) para que el segundo uso abra Google Picker en **1 clic**, manteniendo un aviso compacto en línea del correo esperado. | Medio | S |
| 9.2 | **Botones de referencias de Drive (`Abrir`, `Cambiar`, `Quitar`, `Añadir carpeta`) miden `32 px` en móvil y `/drive-cambio` queda sin jerarquía.** `drive-picker-375-oscuro.png`, `drive-cambio-375-claro.png`; `FlujoTrabajo.module.css:147-153` deja `.botonReferenciaTrabajo` en `min-height: 32px` incluso en móvil; `app/(app)/drive-cambio/page.tsx:13-14` usa `secundario sm` para ambas acciones. | Subir `.botonReferenciaTrabajo` a `min-height: 40px` en `< 768px`; en `drive-cambio/page.tsx`, usar `CabeceraPagina`, `variante="primario"` para «Abrir archivo en Drive» y panel contenedor uniforme. | Bajo | S |

---

### 10. RIA (`/ria` y `/ria?ayuda=1`) — *solo observación, sin chocar con sesión activa*

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 10.1 | **Contraste del badge de sidebar en Glass (`1,23:1`) y controles del header móvil (`28×28`, `38×38`) visibles al abrir `/ria`, más botón «Volver a la conversación» de `32 px` en `/ria?ayuda=1`.** `ria-1280-glass.png`, `ria-ayuda-375-claro.png`; `app/(app)/ria/page.tsx:257` usa `Boton tamano="sm"`. | Los fixes globales de Shell (`0.1`, `0.3`, `0.5`) corrigen automáticamente los controles en `/ria` **sin editar ningún archivo de RIA**. Dejar el ajuste menor de `ria/page.tsx:257` (y animación `pensando` de `ria.module.css:22` usando `--rc-curva`) para cuando cierre la sesión paralela de RIA. | Bajo | S |

---

### 11. Admin / Gestión (`/admin`) y Equipo (`/equipo`, `/equipo/[id]`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 11.1 | **BUG VISUAL GRAVE en Gestión → Equipo: hueco vacío de ~140 px debajo de «Nombre del equipo».** `admin-equipo-1280-claro.png`; `components/admin/admin-paneles.module.css:10-18` (`.bloque` es `flex-direction: column`) combinado con `.campo { flex: 1 1 160px; }` (`línea 53`) convierte `160px` en altura mínima de cada campo dentro de una columna. | Cambiar `.campo` en `admin-paneles.module.css:53` a `flex: 0 1 auto;` y aplicar `flex: 1 1 160px;` únicamente dentro de `.filaCampos > .campo` (donde la dirección sí es `row`). | Alto | S |
| 11.2 | **Arquitectura de nombres confusa entre Sidebar y pestañas de Gestión.** Sidebar muestra `Trabajos`, `Equipo`, `Clientes`, `Gestión`; al abrir `/admin` (`admin-tipos-1280-claro.png`), el título dice *Panel de administración* (no *Gestión*), la pestaña 1 dice *Trabajos* (en realidad *Tarifas / Tipos de trabajo*) con botón *+ Nuevo trabajo* (confunde con asignar trabajo), y la pestaña 5 dice *Equipo* (en realidad *Configuración y Drive*). | Alinear título a **Gestión**, renombrar pestañas a **Tarifas**, **Clientes**, **Estadísticas**, **Facturas**, **Drive y equipo** y **Miembros y roles**, y renombrar CTA a **+ Nuevo tipo**. | Alto | S |
| 11.3 | **Múltiples defectos en Gestión → Tipos de trabajo (`admin-tipos-1280-claro.png`) y Miembros (`admin-miembros-375-claro.png`).** (a) `Interruptor.tsx:39` proyecta mancha azul difusa incluso cuando está **Inactivo** y mide `40×20 px`. (b) Se expone texto técnico `clave: grabacion_video` (`admin/page.tsx:577, 635`). (c) En móvil `CampoCOP` reporta `fontSize: 13px, h: 20px`. (d) En Miembros: 36 targets `< 40 px` (`roleToggle` 28 px, `muestraRol` 24×24 px, pestañas 28 px con flecha `<` montándose sobre «Estadísticas»); estado en minúscula `• aprobado` (`admin/page.tsx:1190`); toggle `Admin` en morado `--rc-morado` con contraste **`3,05:1`** (`admin/page.tsx:1220`); swatches con `aria-label="Color #2F7FE0"` (`línea 1337`); `handleToggleRol` (`líneas 340-347`) sin `try/catch`, sin spinner ni toast; y gate inicial (`línea 92`) con `<p>Comprobando acceso…</p>` sin skeleton. | Retirar `.rc-mancha` de `Interruptor` y darle área táctil de `44×40 px`; ocultar `clave:` (o mostrarla solo en tooltip); subir `roleToggle`, `muestraRol` y `.rc-tab` móvil a `40 px`; capitalizar `Aprobado`/`Suspendido`; usar `--rc-ria-texto` (`7,83:1`) para «Admin»; poner nombres humanos a los colores de rol; envolver `handleToggleRol` en `try/catch` con toast; usar `<Esqueleto />` en `AdminPage:92`. | Alto | M |
| 11.4 | **Gestión → Facturas y Estadísticas: pluralización rota y fechas ISO crudas.** `admin-facturas-1280-claro.png` muestra `1 trabajos por pagar` (`admin/page.tsx:965`). `admin-estadisticas-1280-oscuro.png` muestra `2026-11-01 a 2026-11-29`, 20 targets `< 40 px` en móvil (`.rc-segmento` 30 px, botones de métrica 26 px) y los 4 filtros no ocupan el ancho de la tarjeta. | Corregir singular/plural (`1 trabajo por pagar`); formatear rango en español (`1 nov – 29 nov 2026`); subir `.rc-segmento` a `min-height: 40px` en móvil y dar `grid-template-columns: repeat(4, minmax(0, 1fr))` en desktop a `.statsFiltrosComb`. | Medio | S |
| 11.5 | **Equipo (`/equipo` y `/equipo/[id]`): roles ignoran color configurado, avatar 72 px con inicial diminuta de `10 px`, botón `vidrio` inconsistente y copy «Enviar trabajo».** `equipo-detalle-1280-claro.png`; `app/(app)/equipo/page.tsx:76` y `equipo/[id]/page.tsx:99` hardcodean `punto="azul"`; `equipo/[id]/page.tsx:90` aplica `fontSize: 28px` al contenedor pero `.rc-avatar--40 .rc-avatar__interior` (`componentes.css:2001`) la pisa con `10px`; línea `123` usa `variante="vidrio"` justo encima de `variante="primario"` («Enviar trabajo» en vez de «Asignar trabajo»), y «Enviar mensaje en el chat» navega a `/` sin mencionar a la persona; fecha usa `es-ES` en vez de `es-CO`. | Soportar prop `tamano={72}` en `Avatar` escalando la fuente interna; aplicar token de color por rol; cambiar «Enviar mensaje en el chat» a `variante="secundario"` con `/?mencionar=${encodeURIComponent(miembro.nombre)}`; unificar «Asignar trabajo» y locale `es-CO`; añadir botón rápido «Asignar» en `/equipo` para admins. | Medio | M |

---

### 12. Factura / Pagos (`/factura`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 12.1 | **Símbolo `$` se queda huérfano en otra línea, pluralización rota (`1 trabajos`), título incoherente para Camarógrafo y trabajadores no pueden abrir sus propios trabajos.** `factura-375-claro.png`; `app/(app)/factura/page.tsx:74, 87, 148, 171, 232, 239`. En móvil se ve `$ / 225.000` y `90 min × $ 1.500 = $ / 135.000`; `Factura #18` dice `(1 trabajos)`; el `<div role="button">` (`línea 216`) carece de `aria-expanded`; el cliente usa `<Chip punto="verde">` (color de estado); Camarógrafo entra desde «Pagos» pero el título dice «Mi factura». | Formatear moneda con `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })` + `white-space: nowrap`; corregir singular `1 trabajo`; añadir `aria-expanded={expandida}`; permitir al trabajador hacer clic en el título hacia `/trabajos/${t.id}?desde=factura`; sincronizar título *Pagos* / *Mi factura* con el menú del rol. | Alto | S |

---

### 13. Perfil (`/perfil`), Configuración (`/configuracion`) y Personalización (`/personalizacion`)

| # | Qué pasa (evidencia) | Propuesta concreta | Impacto | Esfuerzo |
|---|---|---|---|---|
| 13.1 | **Secciones duplicadas entre `/perfil` y `/configuracion` (`FormularioCelular` y `AvisosPush`), inputs desiguales en móvil y colores fijos de modo claro en `perfil.module.css`.** `perfil-375-oscuro.png`, `configuracion-375-claro.png`; `perfil/page.tsx:247-248` y `configuracion/page.tsx:71-72` duplican exactamente ambos bloques. En `/perfil` no hay `<Esqueleto />` al cargar (parpadea avatar «U» y «Pendiente de aprobación»), los inputs miden `30 px` (`14 px` font) encima de `<Selector>` (`40 px`), y `perfil.module.css:174, 255, 284, 320` hardcodea bordes claros `rgba(199, 205, 216, 0.45)`, degradado azul y botones de período de `26 px` con `transition: all 120ms ease`. | Dejar `FormularioCelular` en `/perfil` (datos personales) y `AvisosPush` solo en `/configuracion` (notificaciones) con enlace cruzado directo; añadir `<Esqueleto />` inicial en `/perfil`; migrar `perfil.module.css` a tokens `--rc-gris-100`, `--rc-acento-solido`, `.rc-segmentos` (40 px en móvil) y `var(--rc-curva)`. | Alto | M |
| 13.2 | **En `/configuracion`: botón «Guardar preferencias» separado 3 tarjetas de su formulario y «Quitar horario» en rojo aunque esté vacío.** `app/(app)/configuracion/page.tsx:68, 74-77`. Además, usa `<p role="status">` plano en vez de toast, y `ActualizacionesApp.module.css:89` hardcodea `#22c55e` con switches de `44×26 px`. | Colocar el botón «Guardar preferencias» dentro o inmediatamente al cierre del `<form id="preferencias-avisos">` (antes de `AvisosPush` y `ActualizacionesApp`); cambiar «Quitar horario» a `variante="secundario"` deshabilitado cuando no haya horario; confirmar con `useAviso()`; reemplazar `#22c55e` por `var(--rc-exito)`. | Medio | S |
| 13.3 | **En `/personalizacion`: redundancia confusa entre Modo (`Claro/Oscuro`) y Tema (`RConcept / RConcept Dark / Glass`), tarjetas de tema desalineadas y perilla de slider oscura sobre fondo oscuro.** `personalizacion-375-glass.png`; `app/(app)/personalizacion/page.tsx:13-14, 97, 145` y `personalizacion.module.css:22, 41`. `RConcept Dark` parte a 2 líneas desnivelando las 3 tarjetas; elegir `Modo: Claro` tras `RConcept Dark` deja estado híbrido confuso; `.panel summary` mide `28 px`; los inputs de tamaño usan `fontSize: 13px`; el estado de guardado no usa toast. | Separar limpiamente **Modo** (`Sistema / Claro / Oscuro`) de **Estilo visual** (`Sólido RConcept` vs `Glass`) eliminando la opción redundante `RConcept Dark`; usar `subgrid` en `.opciones`; subir `summary` y botones de color a `40 px` en móvil; usar color claro explícito (`#F5F7FA`) para el thumb del slider en oscuro/Glass; confirmar con `useAviso()`. | Medio | M |

---

## Paleta semántica propuesta

Principio (`compact-ui` + `jestavgent` §5): **superficies neutras sólidas (o tinte controlado en Glass) + 1 acento principal + 4 tonos semánticos estrictos (Éxito, Aviso, Peligro, Neutro) + 1 tono reservado para IA/Admin**. Cero colores sueltos fuera de `:root`.

### Tokens exactos (`app/estilo/tokens.css` y `app/estilo/apariencia.css`)

```css
:root {
  /* Superficies y texto — Claro (por defecto) */
  --rc-superficie: #ECEEF3;
  --rc-superficie-clara: #F5F6FA;
  --rc-superficie-hundida: #E2E5EE;
  --rc-texto: #171C26;
  --rc-texto-secundario: #4B5567;    /* antes #6B7385 (4.10 FAIL) -> ahora 6.47 AA */
  --rc-texto-tenue: #576174;         /* antes #667185 (4.24 FAIL) -> ahora 5.37 AA */
  --rc-borde: #D0D6E2;

  /* Acción primaria / En curso / Por revisar */
  --rc-acento-solido: #1D5FD1;
  --rc-acento-hover: #174EB0;
  --rc-acento-sobre: #FFFFFF;        /* reemplaza #fff sobre #5AA9FF (2.46 FAIL) */
  --rc-acento-suave: #E3EEFF;
  --rc-acento-texto: #174EB0;

  /* Éxito / Aceptada / Guardar */
  --rc-exito-solido: #157347;
  --rc-exito-sobre: #FFFFFF;
  --rc-exito-suave: #E2F5EB;
  --rc-exito-texto: #12613B;         /* antes #238252 (4.12 FAIL) -> ahora 6.46 AA */

  /* Aviso / Urgente hoy (<=4 h) / Vencida leve / Reabierta */
  --rc-aviso-solido: #B84A00;
  --rc-aviso-sobre: #FFFFFF;
  --rc-aviso-suave: #FFF0E0;
  --rc-aviso-texto: #9A3B00;

  /* Peligro / Por corregir / Vencida crítica / Destructiva */
  --rc-peligro-solido: #C62828;
  --rc-peligro-sobre: #FFFFFF;
  --rc-peligro-suave: #FDE9EA;
  --rc-peligro-texto: #A51E22;

  /* Neutro / Pendiente / Archivada / Cancelada */
  --rc-neutro-suave: #E3E7F0;
  --rc-neutro-texto: #3E4656;

  /* IA (RIA) y distintivo Admin */
  --rc-ria-solido: #6236C6;
  --rc-ria-suave: #EFEAFF;
  --rc-ria-texto: #5329B0;           /* antes #9B6BFF (3.05 FAIL) -> ahora 7.83 AAA */

  /* Roles (chips consistentes en Chat, Equipo, Perfil y Tareas) */
  --rc-rol-cam-suave: #E3EEFF;  --rc-rol-cam-texto: #184FA8;
  --rc-rol-ed-suave:  #EFEAFF;  --rc-rol-ed-texto:  #5329B0;
  --rc-rol-sub-suave: #E2F5EB;  --rc-rol-sub-texto: #12613B;
  --rc-rol-adm-suave: #E3E7F0;  --rc-rol-adm-texto: #2D3442;
}

html:root[data-rc-modo="oscuro"] {
  --rc-superficie: #151A23;
  --rc-superficie-clara: #1D2430;
  --rc-superficie-hundida: #10141C;
  --rc-texto: #F1F4FA;
  --rc-texto-secundario: #B5C0D4;
  --rc-texto-tenue: #94A2B8;
  --rc-borde: #2D3748;

  --rc-acento-solido: #5AA9FF;  --rc-acento-hover: #78BAFF;  --rc-acento-sobre: #0B1626;
  --rc-acento-suave:  #1C2E47;  --rc-acento-texto: #8BC3FF;

  --rc-exito-solido:  #34C37A;  --rc-exito-sobre:  #071F13;
  --rc-exito-suave:   #153328;  --rc-exito-texto:  #7CE4B0;

  --rc-aviso-solido:  #F59E0B;  --rc-aviso-sobre:  #1F1202;
  --rc-aviso-suave:   #382510;  --rc-aviso-texto:  #FFBE76;

  --rc-peligro-solido: #F26469; --rc-peligro-sobre: #24080A;
  --rc-peligro-suave:  #3B1E24; --rc-peligro-texto: #FFA3A7;

  --rc-neutro-suave:  #252E3D;  --rc-neutro-texto: #C8D2E3;
  --rc-ria-solido:    #A78BFA;  --rc-ria-suave: #292045;  --rc-ria-texto: #CBB8FF;

  --rc-rol-cam-suave: #1C2E47;  --rc-rol-cam-texto: #8BC3FF;
  --rc-rol-ed-suave:  #292045;  --rc-rol-ed-texto:  #CBB8FF;
  --rc-rol-sub-suave: #153328;  --rc-rol-sub-texto: #7CE4B0;
  --rc-rol-adm-suave: #252E3D;  --rc-rol-adm-texto: #D7DFEE;
}

/* Glass: paneles con opacidad suficiente (>= 72 % oscuro / >= 78 % claro) */
html[data-rc-tema="glass"] {
  --rc-superficie: light-dark(rgb(238 242 248 / 78%), rgb(20 27 40 / 74%));
  --rc-superficie-hundida: light-dark(rgb(206 215 230 / 82%), rgb(14 19 29 / 82%));
  --rc-texto: light-dark(#111622, #F7F9FC);
  --rc-texto-secundario: light-dark(#2E384B, #D4DCEB);
  --rc-texto-tenue: light-dark(#3F4B61, #B2C0D6);

  --rc-acento-solido: light-dark(#1554C0, #7CC0FF);
  --rc-acento-sobre:  light-dark(#FFFFFF, #0A1524);  /* corrige 1.23:1 -> 9.46:1 */
  --rc-acento-suave:  light-dark(#DCEBFF, #1A304A);
  --rc-acento-texto:  light-dark(#0F439E, #AED8FF);

  --rc-exito-solido:  light-dark(#11693F, #46D48B);  --rc-exito-sobre: light-dark(#FFFFFF, #061D11);
  --rc-exito-suave:   light-dark(#DAF3E6, #133527);  --rc-exito-texto: light-dark(#0E5634, #94EFC0);

  --rc-aviso-solido:  light-dark(#A64100, #FFA940);  --rc-aviso-sobre: light-dark(#FFFFFF, #211100);
  --rc-aviso-suave:   light-dark(#FFEAD6, #3E260E);  --rc-aviso-texto: light-dark(#8A3400, #FFD093);

  --rc-peligro-solido: light-dark(#B71F24, #FF787D); --rc-peligro-sobre: light-dark(#FFFFFF, #240709);
  --rc-peligro-suave:  light-dark(#FCE3E5, #401D24); --rc-peligro-texto: light-dark(#96171B, #FFB5B8);

  --rc-neutro-suave:  light-dark(#D4DCEB, #222C3D);  --rc-neutro-texto: light-dark(#262F40, #DCE3F0);
  --rc-ria-solido:    light-dark(#562BB5, #C0A8FF);  --rc-ria-suave: light-dark(#EAE2FF, #2C214A);  --rc-ria-texto: light-dark(#47219A, #DDD0FF);

  --rc-rol-cam-suave: light-dark(#DCEBFF, #1A304A);  --rc-rol-cam-texto: light-dark(#0F439E, #AED8FF);
  --rc-rol-ed-suave:  light-dark(#EAE2FF, #2C214A);  --rc-rol-ed-texto:  light-dark(#47219A, #DDD0FF);
  --rc-rol-sub-suave: light-dark(#DAF3E6, #133527);  --rc-rol-sub-texto: light-dark(#0E5634, #94EFC0);
  --rc-rol-adm-suave: light-dark(#D4DCEB, #222C3D);  --rc-rol-adm-texto: light-dark(#1E2636, #E6ECF7);
}
```

### Contraste medido (WCAG 2.1, mínimo exigido AA = `4,50:1`)

| Par semántico / Uso | Claro (antes → **propuesto**) | Oscuro (antes → **propuesto**) | Glass oscuro (**propuesto**) | Glass claro (**propuesto**) |
|---|---|---|---|---|
| Texto principal / superficie | 12,8:1 → **14,70:1 (AAA)** | 14,9:1 → **15,83:1 (AAA)** | **14,77:1 (AAA)** | **14,00:1 (AAA)** |
| Texto secundario / superficie | `4,10:1 FAIL` → **6,47:1 (AA)** | 8,9:1 → **9,52:1 (AAA)** | **11,31:1 (AAA)** | **9,12:1 (AAA)** |
| Texto secundario / hundida | `3,70:1 FAIL` → **5,97:1 (AA)** | 9,5:1 → **10,06:1 (AAA)** | **13,49:1 (AAA)** | **8,12:1 (AAA)** |
| Texto tenue / superficie | `4,24:1 FAIL` → **5,37:1 (AA)** | 7,2:1 → **6,74:1 (AA)** | **8,46:1 (AAA)** | **6,80:1 (AA)** |
| CTA primario y `.navBadge` (`sobre / sólido`) | `2,46:1 FAIL` → **5,82:1 (AA)** | `2,46:1 FAIL` → **7,39:1 (AAA)** | `1,23:1 FAIL` → **9,46:1 (AAA)** | **6,86:1 (AA)** |
| En curso / Entregada / Por revisar (`texto / suave`) | 5,1:1 → **6,52:1 (AA)** | 6,9:1 → **7,41:1 (AAA)** | **8,98:1 (AAA)** | **7,50:1 (AAA)** |
| Aceptada / Éxito (`texto / suave` y precios) | `4,12–4,29:1 FAIL` → **6,46–6,61:1 (AA)** | 7,8:1 → **8,84:1 (AAA)** | **9,81:1 (AAA)** | **7,48:1 (AAA)** |
| Botón Guardar (`sobre / sólido`) | 4,7:1 → **5,87:1 (AA)** | 7,1:1 → **7,60:1 (AAA)** | **9,27:1 (AAA)** | **6,74:1 (AA)** |
| Urgente hoy / Vencida leve (`texto / suave`) | 5,4:1 → **6,26:1 (AA)** | 8,3:1 → **8,94:1 (AAA)** | **9,87:1 (AAA)** | **7,00:1 (AAA)** |
| Por corregir / Error / Vencida crítica (`texto / suave`) | 4,8:1 → **6,42:1 (AA)** | 6,5:1 → **7,91:1 (AAA)** | **8,85:1 (AAA)** | **7,09:1 (AAA)** |
| Acción destructiva (`sobre / sólido`) | 4,6:1 → **5,62:1 (AA)** | 5,7:1 → **6,11:1 (AA)** | **7,42:1 (AAA)** | **6,49:1 (AA)** |
| Pendiente / Archivada / Cancelada (`texto / suave`) | 5,2:1 → **7,65:1 (AAA)** | 7,4:1 → **8,97:1 (AAA)** | **10,89:1 (AAA)** | **9,75:1 (AAA)** |
| RIA y toggle Admin (`texto / superficie`) | `3,05:1 FAIL` → **7,83:1 (AAA)** | 6,2:1 → **9,83:1 (AAA)** | **10,79:1 (AAA)** | **8,33:1 (AAA)** |
| Chips de rol (Camarógrafo / Editor / Subidor) | `4,45:1 FAIL` → **6,59–7,74:1** | `3,00–3,31:1 FAIL` → **7,41–8,84:1** | **8,98–10,21:1 (AAA)** | **7,48–8,62:1 (AAA)** |

### Dónde aplicar cada color semántico (mapa único)

| Dominio | Valor | Token de fondo / texto | Detalle visual |
|---|---|---|---|
| **Estados de tarea** | Pendiente | `--rc-neutro-suave` / `--rc-neutro-texto` | Punto gris, borde neutro |
| | En curso (si se habilita) | `--rc-acento-suave` / `--rc-acento-texto` | Punto azul sólido |
| | Entregada / Por revisar | `--rc-acento-suave` / `--rc-acento-texto` | Borde izquierdo `--rc-acento-solido` en bandeja |
| | Por corregir (devuelta) | `--rc-peligro-suave` / `--rc-peligro-texto` | Borde izquierdo `--rc-peligro-solido` + caja motivo mismo tono |
| | Aceptada | `--rc-exito-suave` / `--rc-exito-texto` | Check verde + monto en `--rc-exito-texto` |
| | Archivada | `--rc-neutro-suave` / `--rc-neutro-texto` | Ícono archivo, menor peso visual |
| | Cancelada | `--rc-neutro-suave` / `--rc-neutro-texto` | Texto tachado sutil + ícono `Ban` |
| **Urgencia por hora límite** | Vencida (`< 0 min`) | `--rc-peligro-suave` / `--rc-peligro-texto` | Píldora independiente del estado (no sobrescribe «Por corregir») |
| | Vence hoy (`≤ 4 h` o mismo día) | `--rc-aviso-suave` / `--rc-aviso-texto` | Ícono reloj + «Hoy 11:30 a. m.» |
| | Mañana (`≤ 24 h`) | `--rc-acento-suave` / `--rc-acento-texto` | Sutil, sin ruido |
| | Normal (`> 24 h`) | transparente / `--rc-texto-secundario` | Texto plano tabular |
| **Acciones** | Primaria (1 por vista/modal) | `--rc-acento-solido` / `--rc-acento-sobre` | Sólido (sin `.rc-mancha` ni `vidrio`) |
| | Guardar cambios | `--rc-exito-solido` / `--rc-exito-sobre` | Solo en formularios con cambios persistentes |
| | Secundaria | `--rc-superficie-clara` / `--rc-texto` | Borde `1px solid var(--rc-borde)` |
| | Destructiva (cancelar, suspender, eliminar) | `--rc-peligro-suave` / `--rc-peligro-texto` (y sólido solo en confirmación final) | Siempre con confirmación o «Deshacer» |
| **Roles** | Camarógrafo / Editor / Subidor / Admin | `--rc-rol-{cam,ed,sub,adm}-{suave,texto}` | Mismo chip en Chat, Equipo, Perfil, Tareas y Gestión (clientes nunca en verde) |

---

## Atajos propuestos (para no dar vueltas)

| Acción | Hoy (clics / pantallas) | Propuesta concreta | Después | Atajo de teclado |
|---|---|---|---|---|
| **Saltar a cualquier pantalla, cliente o trabajo** | 2–4 clics recorriendo sidebar y filtros | **Paleta de comandos global** en `AppShell` (rutas por rol + búsqueda instantánea de clientes, miembros y trabajos recientes + acciones rápidas) | **1 atajo + escribir** | `Ctrl+K` / `⌘+K` |
| **Asignar trabajo desde la ficha del cliente** | 4 clics / 2 pantallas (Sidebar → Trabajos → + Asignar → elegir cliente) | Botón primario **+ Asignar trabajo** en `PaginaCliente.tsx:80` pasando `?cliente=<id>` a `FormularioAsignacion` (preselecciona cliente y su carpeta de Drive) | **1 clic** | `N` (en `/clientes/[id]`) |
| **Abrir trabajo específico desde «Recientes»** | 3 clics / 2 pantallas (Recientes → `/asignaciones` → buscar fila → Abrir) | Enlazar cada fila de `Sidebar.tsx:277` directo a `/trabajos/${id}` mostrando `Cliente · Título corto` | **1 clic** | — |
| **Entregar trabajo desde notificación o `/trabajos/[id]`** | 3–4 clics / 2 pantallas (Notificación → `/trabajos/[id]` → Volver a tareas → buscar tarjeta → Entregar) | Acción rápida **Entregar** en `CampanaNotificaciones` (`/tareas?entregar=<id>`) y botón primario **Entregar** directo en cabecera de `PaginaTrabajo.tsx` | **1 clic** | `E` (en `/trabajos/[id]`) |
| **Aceptar o rechazar entrega desde `/trabajos/[id]`** | 3 clics / 2 pantallas (Detalle → «Revisar entrega» → `/tareas` → Aceptar/Rechazar) | Botones **Aceptar** y **Rechazar** en cabecera de `PaginaTrabajo.tsx` cuando `admin && estado === "hecha"` | **1 clic** | `A` / `R` (en detalle por revisar) |
| **Abrir carpeta/entrega de Drive desde lista de Trabajos** | 3 clics / 2 pantallas (`/asignaciones` → Abrir → bajar a Referencias → Abrir Drive) | Botón ícono de Drive en `FilaTrabajo.tsx` cuando exista `drive_carpeta_url` o `entrega_drive[0]` | **1 clic** | — |
| **«Pedir de nuevo» desde la lista de Trabajos** | 3 clics / 2 pantallas (`/asignaciones` → Abrir → Pedir de nuevo) | Incluir `BotonPedirDeNuevo` (o menú `⋯`) en filas `aceptada` de `app/(app)/asignaciones/page.tsx:176` | **1 clic** | — |
| **Elegir archivos en Google Drive sin alerta repetida** | 3 clics cada vez (Añadir → Confirmar aviso cuenta → Picker) | Recordar confirmación de `AvisoCuentaDrive` en `sessionStorage` por 12 h tras el primer aviso | **1 clic** (desde el 2.º uso) | — |
| **Mencionar a un miembro en el chat desde su perfil** | 3 clics + escribir nombre manualmente (`Equipo/[id]` → Enviar mensaje → escribir `@Eva`) | Pasar `/?mencionar=Eva` desde `app/(app)/equipo/[id]/page.tsx:122` para prellenar y enfocar el compositor | **1 clic** | — |
| **Nuevo trabajo rápido desde cualquier vista (Admin)** | 2–3 clics (ir a Trabajos/Tareas → + Asignar trabajo) | Acción global en `AppShell` (cuando no hay input enfocado) y primera acción en `Ctrl+K` | **1 tecla** | `Shift+N` |
| **Navegación rápida entre secciones** | Clic en sidebar (en móvil: abrir drawer + clic = 2 toques) | Secuencia tipo Linear en `AppShell` (fuera de inputs) | **2 teclas** | `G` luego `C` (Chat), `T` (Tareas), `W` (Trabajos), `L` (Clientes), `F` (Factura/Pagos), `R` (RIA), `A` (Gestión) |
| **Enfocar búsqueda en Clientes / Trabajos** | Clic manual en input de búsqueda | Atajo `/` fuera de campos de texto en `/clientes` y `/asignaciones` | **1 tecla** | `/` |
| **Enviar formularios y modales** | Scroll hasta botón Guardar / Enviar | Enviar con teclado en `FormularioAsignacion`, `ModalPedirDeNuevo` y modal de entrega/rechazo | **1 atajo** | `Ctrl+Enter` / `⌘+Enter` |

---

## Animaciones, feedback y consistencia transversal

### Qué falta
- **Skeletons coherentes:** añadir `<Esqueleto />` en `app/(app)/page.tsx:583` (chat), `CampanaNotificaciones.tsx:141`, `FormularioAsignacion.tsx:257`, `app/(app)/admin/page.tsx:92`, `app/(app)/perfil/page.tsx:18` y `app/(app)/personalizacion/page.tsx:30`.
- **Confirmaciones visibles y «Deshacer»:** migrar `<p role="status">` planos en `PaginaTrabajo.tsx:83`, `configuracion/page.tsx:75` y `personalizacion/page.tsx:145` a `useAviso()`; añadir toast + «Deshacer» (6 s) al archivar en `AccionesDiciembre.tsx:73` y al alternar roles en `admin/page.tsx:345`.
- **Micro-interacciones útiles (`120–240 ms`, curva única `--rc-curva: cubic-bezier(0.2, 0.8, 0.2, 1)`):** transición de salida de toasts (`160 ms`), despliegue suave del acordeón de filtros en `/asignaciones`, y reparación de `@keyframes rc-entrada` dentro de `chat.module.css`.
- **Focus-trap y foco de teclado universal:** atrapar `Tab` en `Modal.tsx`, restaurar foco en `:focus-visible` para `Radio` y `Slider`, y evitar que `globals.css:83-94` borre el foco de inputs fuera de `.rc-input-contenedor`.

### Qué sobra (retirar)
- **Animación estroboscópica de `280 ms` en skeletons:** `app/estilo/escala-movimiento.css:15` (`rc-espera 280ms infinite alternate`) duplica y acelera `rc-pulso` (`1.6s`).
- **Manchas borrosas (`.rc-mancha`) y botones `variante="vidrio"` residuales:** presentes en `login/page.tsx`, `registro/page.tsx`, `pendiente/page.tsx`, `equipo/[id]/page.tsx`, `app/(app)/page.tsx:865`, `Interruptor.tsx:39`, `Aviso.tsx:58`, `Pestanas.tsx:88`, `Tarjeta.tsx:55` y `Menu.tsx:30` (contradicen el diseño sólido de `jestavgent` §5 y manchan interruptores inactivos).
- **Regla global que machaca transiciones de botones:** `escala-movimiento.css:13` sobrescribe `box-shadow` en `.rc-btn`.

### Consistencia (trazos, tipografía, tonos y copy)
- **Íconos SVG:** hoy hay **10 valores distintos de `strokeWidth`** (`1.5, 1.6, 1.65, 1.75, 1.8, 1.85, 1.9, 2, 2.2, 2.5`) y 14 tamaños. Estandarizar a `strokeWidth={1.75}` (y 4 tamaños fijos: `14 / 16 / 18 / 20 px`).
- **Etiquetas de formulario:** unificar `.rc-subtitulo`, `controles.module.css:.etiqueta` y `<strong>` en una sola clase `.rc-campo-etiqueta` (`13px`, peso `600`, color `--rc-texto`).
- **Textos robóticos o inconsistentes:**
  - `FormularioAsignacion.tsx:282`: *«En este video, coge los medios de...»* → *«Indica qué tomas, estilo o referencias usar…»*
  - `admin/page.tsx:577, 635`: ocultar `clave: grabacion_video` de la vista normal.
  - `admin/page.tsx:1190`: `aprobado` / `suspendido` → `Aprobado` / `Suspendido`.
  - `admin/page.tsx:965` y `factura/page.tsx:232`: `1 trabajos` → `1 trabajo`.
  - `equipo/[id]/page.tsx:134`: *Enviar trabajo* → *Asignar trabajo*; locales `es-ES` (`equipo/page.tsx:38`, `equipo/[id]/page.tsx:56`) → `es-CO`.
  - Glosario de estados unificado en `FilaTrabajo`, `MisTareas`, `AdminTareas` y `asignaciones/page.tsx`.

---

## Plan por tandas (listo para briefs de implementación)

Ordenado por **impacto / esfuerzo** y diseñado para **cero colisión** con la sesión activa de RIA (no toca `backend/internal/httpapi/ria*`, `app/(app)/ria/*`, `components/RespuestaRIA*`, `components/VisualizacionRIA*`, `components/ComandosChat*`, `lib/ria.ts`).

### Tanda 1 — Base semántica, WCAG AA, táctil móvil 40 px y bugs visuales críticos *(Impacto: Muy alto · Esfuerzo: M)*
**Objetivo:** resolver el 100 % de fallos de contraste, cortes de texto/desbordes y targets `< 40 px`, y limpiar `.rc-mancha` / `variante="vidrio"` + animaciones rotas.
- **Archivos que toca:**
  - `app/estilo/tokens.css`, `app/estilo/apariencia.css`, `app/estilo/componentes.css`, `app/estilo/escala-movimiento.css`, `app/globals.css`
  - `components/ui/Boton.tsx`, `components/ui/Estado.tsx`, `components/ui/Esqueleto.tsx`, `components/ui/Interruptor.tsx`, `components/ui/Modal.tsx`, `components/ui/Aviso.tsx`, `components/ui/Avatar.tsx`, `components/ui/controles.module.css`
  - `app/layout.tsx`, `app/(app)/layout.tsx`
  - `app/login/page.tsx`, `app/login/login.module.css`, `app/registro/page.tsx`, `app/pendiente/page.tsx`
  - `components/AppShell.module.css`, `components/Sidebar.module.css`, `components/CampanaNotificaciones.module.css`
  - `app/(app)/tareas/tareas.module.css`, `components/FlujoTrabajo.module.css`, `components/admin/admin-paneles.module.css`, `components/EquipoBarra.module.css`, `components/EquipoBarra.tsx`
  - `app/(app)/chat.module.css`, `app/(app)/page.tsx` *(solo `roleChip`, carga skeleton y `.rc-mancha` del botón enviar; sin tocar lógica RIA)*
- **Criterio de aceptación:** 0 fallos WCAG AA en Claro/Oscuro/Glass, 0 elementos desbordados en 375 px, 0 botones/campos interactivos `< 40 px` en 375 px, 0 inputs `< 16 px` en 375 px, nombres de cliente intactos en `MisTareas`, sin hueco de 160 px en `AdminEquipo`.

### Tanda 2 — Jerarquía de estados/urgencias, alineación de tablas y consistencia de flujo de trabajos *(Impacto: Alto · Esfuerzo: M)*
**Objetivo:** unificar glosario de estados, añadir urgencia por hora límite, alinear columnas en `/asignaciones` y `Bandeja por revisar`, y añadir atajos en tarjetas, detalle de trabajo y ficha de cliente.
- **Archivos que toca:**
  - `lib/fecha-entrega.ts` *(niveles `vencida / hoy / manana / normal` y espacio indivisible en `p.\u00A0m.`)*
  - `components/FilaTrabajo.tsx`, `components/MisTareas.tsx`, `components/AdminTareas.tsx`, `components/PaginaTrabajo.tsx`, `components/FormularioAsignacion.tsx`, `components/AccionesDiciembre.tsx`, `components/PedirDeNuevoTrabajo.tsx`
  - `app/(app)/asignaciones/page.tsx`, `app/(app)/trabajos/nuevo/page.tsx`
  - `components/PaginaCliente.tsx`, `components/ClientesPanel.tsx`, `components/ui/AvisoCuentaDrive.tsx`
  - `components/Sidebar.tsx`, `components/AppShell.tsx` *(enlaces directos en Recientes + estado activo en riel + acceso Personalización para Camarógrafo)*
- **Criterio de aceptación:** asignar desde cliente en 1 clic, entregar/aprobar/rechazar desde `/trabajos/[id]`, Drive y «Pedir de nuevo» desde `/asignaciones`, columnas verticales alineadas a 1280 px, toast con «Deshacer» al archivar, glosario único en toda la app.

### Tanda 3 — Paleta de comandos (`Ctrl+K`), atajos de teclado y notificaciones accionables *(Impacto: Alto · Esfuerzo: M)*
**Objetivo:** eliminar navegación repetitiva para usuarios frecuentes (admin, editores y camarógrafos) y hacer accionable la campana.
- **Archivos que toca:**
  - `components/PaletaComandos.tsx` *(nuevo)* y `components/PaletaComandos.module.css` *(nuevo)*
  - `components/AppShell.tsx` *(montaje de `Ctrl+K`, secuencia `G + letra`, `Shift+N`)*
  - `components/CampanaNotificaciones.tsx`, `components/CampanaNotificaciones.module.css` *(acciones rápidas, marcar leída individual, skeleton)*
  - `app/(app)/clientes/page.tsx` y `app/(app)/asignaciones/page.tsx` *(atajo `/` para enfocar búsqueda)*
- **Criterio de aceptación:** `Ctrl+K` respeta permisos de los 3 roles, navegable 100 % por teclado (`↑/↓/Enter/Esc`), atajos inactivos cuando un campo tiene foco, notificaciones abren entrega/revisión en 1 clic.

### Tanda 4 — Pulido de Gestión, Equipo, Factura, Perfil, Configuración y Personalización *(Impacto: Medio · Esfuerzo: M)*
**Objetivo:** quitar duplicaciones entre Perfil/Configuración, clarificar pestañas de Gestión, pulir moneda/pluralización en Facturas, simplificar Personalización y unificar trazos SVG.
- **Archivos que toca:**
  - `app/(app)/admin/page.tsx`, `app/(app)/admin/admin.module.css`, `components/admin/AdminEquipo.tsx`
  - `app/(app)/equipo/page.tsx`, `app/(app)/equipo/[id]/page.tsx`, `components/TrabajosHechos.tsx`
  - `app/(app)/factura/page.tsx`, `app/(app)/factura/factura.module.css`
  - `app/(app)/perfil/page.tsx`, `app/(app)/perfil/perfil.module.css`
  - `app/(app)/configuracion/page.tsx`, `app/(app)/configuracion/configuracion.module.css`, `components/ActualizacionesApp.module.css`
  - `app/(app)/personalizacion/page.tsx`, `app/(app)/personalizacion/personalizacion.module.css`
  - `app/(app)/drive-cambio/page.tsx`
- **Criterio de aceptación:** cero duplicación de Celular/Push entre Perfil y Configuración, pestañas de Gestión renombradas sin ambigüedad, `$` nunca separado del monto, cero `1 trabajos`, `strokeWidth={1.75}` uniforme, Personalización con 2 ejes claros (Modo + Estilo). *(Cuando cierre la sesión activa de RIA, aplicar el micro-ajuste pendiente de `app/(app)/ria/page.tsx:257` y `ria.module.css:22` en un commit aparte).*

---

## ESTADO PARA RETOMAR

- **Trabajo completado:** auditoría visual, de UX, accesibilidad y consistencia de todo `rconceptsys` (solo informe, sin modificar archivos rastreados del repo).
- **Entregables generados:**
  - `REVIEW-VISUAL-UX.md` (este informe).
  - `scripts/qa-review-visual.mjs` (script Playwright Edge headless con auditoría DOM automática y monitor de RAM).
  - `capturas-review-visual/` (**204 capturas PNG** en `375 px` y `1280 px` para `claro`, `oscuro` y `glass` cubriendo los 3 roles + `capturas-review-visual/mediciones.json`).
- **Estado del repositorio y procesos:** `git diff` limpio (0 archivos del repo editados, sin commit ni push); compilación temporal `.next/` generada con `--webpack` (ignorada por git); servidor temporal Next QA (`PID 20732`, puerto `3388`) cerrado y puerto liberado; 0 ventanas visibles abiertas; RAM libre al cierre > 3 GB.
- **Siguiente paso recomendado:** convertir la **Tanda 1** en `BRIEF-UX-TANDA-1.md` y ejecutarla en una sesión dedicada (sin colisión con la sesión activa de RIA), reutilizando `scripts/qa-review-visual.mjs` como verificación antes/después.
