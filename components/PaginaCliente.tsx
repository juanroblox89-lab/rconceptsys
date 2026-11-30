"use client";

import { Casilla } from "@/components/ui/Casilla";
import { EnlaceExterno } from "@/components/ui/EnlaceExterno";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { usePerfilActual } from "./AppShell";
import type { Cliente, FichaClienteDatos } from "@/lib/types";
import { Boton } from "@/components/ui/Boton";
import { Campo } from "@/components/ui/Campo";
import { Modal } from "./ui/Modal";
import { enlacesDeTexto, ListaPublicaciones } from "./AccionesDiciembre";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { FotoCliente } from "./ClientesPanel";
import { FilaTrabajo, fechaTrabajo } from "./FilaTrabajo";
import { BotonPedirDeNuevo } from "./PedirDeNuevoTrabajo";
import { PickerDriveCliente, type ReferenciaDrive } from "./PickerDriveCliente";
import { useCambiosSinGuardar } from "./CambiosSinGuardar";
import styles from "./FlujoTrabajo.module.css";

/** Lista de referencias del cliente; acepta clientes que solo tienen la referencia única anterior. */
function referenciasDe(c?: Cliente): ReferenciaDrive[] {
  if (c?.drive_referencias?.length) return c.drive_referencias.map(r => ({ id: r.id, nombre: r.nombre, url: r.url, ruta: r.ruta }));
  return c?.drive_referencia_id ? [{ id: c.drive_referencia_id, nombre: c.drive_referencia_nombre ?? "Referencia de Drive", url: c.drive_referencia_url ?? undefined }] : [];
}

function EnlaceCliente({ href, ruta, children }: { href?: string | null; ruta?: string; children: string }) {
  return href && /^https:\/\/(drive|docs)\.google\.com\//.test(href) ? (
    <EnlaceExterno
      className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.enlaceCliente}`}
      href={href}
      aria-label={children}
      title={ruta ? `${ruta} / ${children}` : children}
    >
      <span className={styles.enlaceClienteTexto}>
        {ruta && <span className={styles.rutaReferenciaCliente}>{ruta}</span>}
        <span>{children}</span>
      </span>
      <ExternalLink size={14} aria-hidden="true" />
    </EnlaceExterno>
  ) : null;
}

export function PaginaCliente({ id, editar = false, admin = false }: { id?: number; editar?: boolean; admin?: boolean }) {
  const router = useRouter();
  const perfil = usePerfilActual();
  const puedeEditar = perfil?.estado === "aprobado" && perfil.es_admin;
  const verEditor = editar && puedeEditar;
  const desdeGestion = admin && puedeEditar;
  const [respuesta, setRespuesta] = useState<FichaClienteDatos | string | null>(null);
  const [intento, setIntento] = useState(0);
  const [eliminar, setEliminar] = useState(false);
  const [nombreConfirmado, setNombreConfirmado] = useState("");
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState("");
  const desde = desdeGestion ? "?desde=admin" : "";
  const lista = desdeGestion ? "/admin?pestana=clientes" : "/clientes";
  const ficha = id === undefined ? lista : `/clientes/${id}${desde}`;
  const dato = typeof respuesta === "object" ? respuesta : null;
  const cliente = dato?.cliente;
  useEffect(() => {
    if (id === undefined) return;
    let vigente = true;
    api.getFichaCliente(id).then(d => { if (vigente) setRespuesta(d); }).catch(e => { if (vigente) setRespuesta(e instanceof Error ? e.message : "No pudimos cargar la ficha."); });
    return () => { vigente = false; };
  }, [id, intento]);

  // Atajo N para asignar trabajo desde la ficha del cliente (fuera de campos/modales)
  useEffect(() => {
    if (!puedeEditar || !cliente || verEditor || eliminar) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "n") return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']"))) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      e.preventDefault();
      router.push(`/trabajos/nuevo?desde=cliente-${cliente.id}&cliente=${cliente.id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [puedeEditar, cliente, verEditor, eliminar, router]);

  if ((editar || id === undefined) && perfil === undefined) return <Esqueleto filas={5} />;
  if (id === undefined && !puedeEditar) return <section className={styles.pagina}><h1>Nuevo cliente</h1><p>Solo los administradores pueden crear clientes.</p><Link className="rc-btn rc-btn--secundario rc-btn--sm" href={lista}>Volver a clientes</Link></section>;
  return <section className={`${styles.pagina} ${styles.paginaDetalle}`}>
    <Link className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.enlace}`} href={verEditor ? ficha : lista}><ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />{verEditor && cliente ? "Volver a la ficha" : "Volver a clientes"}</Link>
    <header className={styles.cabecera}>
      <div className={styles.identidad}>{cliente && !verEditor && <FotoCliente cliente={cliente} grande />}<div>
        <h1>{id === undefined ? "Nuevo cliente" : verEditor ? "Editar cliente" : cliente?.nombre ?? "Cliente"}</h1>
        {cliente && <p>{verEditor ? cliente.nombre : cliente.activo ? "Cliente activo" : "Cliente inactivo"}</p>}
      </div></div>
      {puedeEditar && cliente && !verEditor && (
        <div className={styles.acciones}>
          <Link className={`rc-btn rc-btn--primario rc-btn--sm ${styles.abrir}`} href={`/trabajos/nuevo?desde=cliente-${cliente.id}&cliente=${cliente.id}`}>
            <Plus size={15} strokeWidth={1.75} aria-hidden="true" /> Asignar trabajo
          </Link>
          <Link className={`rc-btn rc-btn--secundario rc-btn--sm ${styles.abrir}`} href={`/clientes/${cliente.id}/editar${desde}`}>
            <Pencil size={15} strokeWidth={1.75} aria-hidden="true" /> Editar
          </Link>
        </div>
      )}
    </header>
    {editar && !puedeEditar && <p className={styles.ayuda}>Ficha de solo lectura.</p>}
    {typeof respuesta === "string" ? <div className={styles.panel}><p role="alert" className={styles.error}>{respuesta}</p><Boton variante="secundario" onClick={() => { setRespuesta(null); setIntento(n => n + 1); }}>Reintentar</Boton></div> :
      id !== undefined && !dato ? <Esqueleto filas={5} /> : verEditor || id === undefined ?
      <EditorCliente cliente={cliente} onCerrar={() => router.push(ficha)} onGuardar={c => router.push(`/clientes/${c.id}${desde}`)} /> : dato && <>
        <section className={styles.panel}>
          <h2>Negocio, notas y referencias</h2>
          {dato.cliente.descripcion && <p className={styles.textoLargo}>{dato.cliente.descripcion}</p>}
          <p className={styles.textoLargo}>{dato.cliente.notas || "Sin notas."}</p>
          {Boolean(dato.cliente.redes?.length) && <ul className={styles.publicaciones}>{dato.cliente.redes?.map(url => <li key={url}><EnlaceExterno className={styles.publicacion} href={url} title={url}><span>{url}</span><ExternalLink size={15} strokeWidth={1.75} aria-hidden="true" /></EnlaceExterno></li>)}</ul>}
          <div className={styles.accionesDrive}>
            {referenciasDe(dato.cliente).map(r => <EnlaceCliente key={r.id} href={r.url} ruta={r.ruta}>{r.nombre}</EnlaceCliente>)}
            <EnlaceCliente href={dato.cliente.drive_url}>{dato.cliente.drive_carpeta_id ? "Carpeta del cliente" : "Referencia anterior"}</EnlaceCliente>
            {dato.cliente.material_carpeta_id && <EnlaceCliente href={`https://drive.google.com/drive/folders/${encodeURIComponent(dato.cliente.material_carpeta_id)}`}>Material del lugar</EnlaceCliente>}
            {dato.cliente.producto_carpeta_id && <EnlaceCliente href={`https://drive.google.com/drive/folders/${encodeURIComponent(dato.cliente.producto_carpeta_id)}`}>Producto</EnlaceCliente>}
          </div>
        </section>
        <section className={styles.panel}>
          <div className={styles.estadisticasCabecera}>
            <h2>Estadísticas</h2>
            <span className={styles.ayuda}>
              Última entrega: {dato.estadisticas.ultima_entrega ? fechaTrabajo(dato.estadisticas.ultima_entrega) : "Sin entregas"}
            </span>
          </div>
          <dl className={styles.estadisticasCliente}>
            <div><dt>Trabajos totales</dt><dd>{dato.estadisticas.total}</dd></div>
            <div><dt>Activos</dt><dd>{dato.estadisticas.activos}</dd></div>
            <div><dt>Entregados</dt><dd>{dato.estadisticas.entregados}</dd></div>
            <div><dt>Por revisar</dt><dd>{dato.estadisticas.por_revisar}</dd></div>
            <div><dt>Aceptados</dt><dd>{dato.estadisticas.aprobados}</dd></div>
            <div><dt>Cancelados</dt><dd>{dato.estadisticas.cancelados}</dd></div>
          </dl>
        </section>
        <section className={styles.panel} aria-label="Publicaciones"><h2>Publicaciones</h2>
          <ListaPublicaciones enlaces={[...new Map(dato.trabajos.flatMap(t => t.publicaciones ?? []).map(p => [p.url, p])).values()]} />
        </section>
        <section className={styles.panel}><h2>Trabajos ({dato.estadisticas.total})</h2>
          {!dato.trabajos.length ? <p className={styles.ayuda}>Sin trabajos.</p> : <ul className={styles.listaTrabajos}>{dato.trabajos.map(t => <FilaTrabajo key={t.id} tarea={t} origen={`cliente-${dato.cliente.id}`} soloLectura={!puedeEditar}
            accion={puedeEditar && t.estado === "aceptada" && <BotonPedirDeNuevo id={t.id} origen={`cliente-${dato.cliente.id}`} />} />)}</ul>}
        </section>
        {puedeEditar && <div><Boton variante="peligro" onClick={() => { setNombreConfirmado(""); setErrorEliminar(""); setEliminar(true); }}><Trash2 size={16} aria-hidden="true" /> Eliminar cliente</Boton></div>}
      </>}
    {eliminar && puedeEditar && cliente && <Modal titulo="¿Eliminar cliente?"
      descripcion="La ficha dejará de aparecer en listas y selectores. Sus trabajos y su carpeta de Drive se conservarán."
      onCerrar={() => { if (!eliminando) setEliminar(false); }}
      accionSecundaria={<Boton variante="secundario" disabled={eliminando} onClick={() => setEliminar(false)}>Cancelar</Boton>}
      accionPrimaria={<Boton variante="peligro" cargando={eliminando} disabled={nombreConfirmado.trim() !== cliente.nombre} onClick={async () => {
        setEliminando(true); setErrorEliminar("");
        try { await api.eliminarCliente(cliente.id,nombreConfirmado); setEliminar(false); router.replace(lista); }
        catch(e) { setErrorEliminar(e instanceof Error ? e.message : "No pudimos eliminar el cliente."); }
        finally { setEliminando(false); }
      }}>Confirmar eliminación</Boton>}>
      <p>Escribe <strong>{cliente.nombre}</strong> para confirmar.</p>
      <Campo etiqueta="Nombre exacto del cliente" value={nombreConfirmado} onChange={e => setNombreConfirmado(e.target.value)} disabled={eliminando} maxLength={80} autoComplete="off" />
      {errorEliminar && <p className={styles.error} role="alert">{errorEliminar}</p>}
    </Modal>}
  </section>;
}

async function prepararLogo(foto: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(foto.type) || foto.size > 8 * 1024 * 1024) throw new Error("Elige un JPEG, PNG o WebP de hasta 8 MB.");
  const imagen = await createImageBitmap(foto);
  try {
    const lado = Math.min(imagen.width, imagen.height);
    if (lado < 1 || imagen.width * imagen.height > 25_000_000) throw new Error("La imagen es demasiado grande.");
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = Math.min(lado, 256);
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("No se pudo preparar el logo.");
    ctx.drawImage(imagen, (imagen.width-lado)/2, (imagen.height-lado)/2, lado, lado, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>(resolve => lienzo.toBlob(resolve,"image/webp",0.85));
    if (!blob) throw new Error("No se pudo comprimir el logo.");
    return new File([blob], blob.type === "image/webp" ? "logo.webp" : "logo.png", {type:blob.type});
  } finally { imagen.close(); }
}

function EditorCliente({ cliente, onCerrar, onGuardar }: { cliente?: Cliente; onCerrar(): void; onGuardar(c: Cliente): void }) {
  const [base, setBase] = useState(cliente);
  const [nombre, setNombre] = useState(cliente?.nombre ?? "");
  const [foto, setFoto] = useState<File | null>(null);
  const [notas, setNotas] = useState(cliente?.notas ?? "");
  const [descripcion,setDescripcion] = useState(cliente?.descripcion ?? "");
  const [redes,setRedes] = useState((cliente?.redes ?? []).join("\n"));
  const [activo, setActivo] = useState(cliente?.activo ?? true);
  const [referencias, setReferencias] = useState<ReferenciaDrive[]>(() => referenciasDe(cliente));
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const inputFoto = useRef<HTMLInputElement>(null);
  const vistaPrevia = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia); }, [vistaPrevia]);

  const guardado = base ?? cliente;
  const sucio =
    nombre !== (guardado?.nombre ?? "") ||
    notas !== (guardado?.notas ?? "") || descripcion !== (guardado?.descripcion ?? "") || redes !== (guardado?.redes ?? []).join("\n") ||
    activo !== (guardado?.activo ?? true) ||
    foto !== null ||
    referencias.map((r) => r.id).join("|") !== referenciasDe(guardado).map((r) => r.id).join("|");
  const { confirmarSalida, limpiarRegistro } = useCambiosSinGuardar(sucio);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;

    setOcupado(true); setError("");
    try {
      let actual = base ?? await api.adminPostCliente(nombre.trim());
      setBase(actual);
      const ids = referencias.map(r => r.id);
      const cambiaron = ids.join("|") !== referenciasDe(actual).map(r => r.id).join("|");
      actual = await api.adminPatchCliente(actual.id, { nombre: nombre.trim(), notas: notas.trim(), descripcion: descripcion.trim(), redes: enlacesDeTexto(redes), activo,
        ...(cambiaron ? { drive_referencias: ids } : {}) });
      setBase(actual);
      if (foto) { actual = await api.adminSubirFotoCliente(actual.id, await prepararLogo(foto)); setBase(actual); setFoto(null); }
      limpiarRegistro();
      onGuardar(actual);
    } catch (e) { setError(e instanceof Error ? e.message : "No pudimos guardar la ficha."); }
    finally { setOcupado(false); }
  }
  return <form className={`${styles.panel} ${styles.form}`} onSubmit={guardar}>
    <Campo etiqueta="Nombre" required maxLength={80} value={nombre} onChange={e => setNombre(e.target.value)} />
    <div className={styles.fotoEditor}>
      {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), next/image no aplica */}
      {vistaPrevia ? <img className={styles.fotoPrevia} src={vistaPrevia} alt="Foto elegida" /> : base ? <FotoCliente cliente={base} grande /> : <span className={styles.fotoVacia} aria-hidden="true"><Camera size={22} strokeWidth={1.75} /></span>}
      <div className={styles.fotoTexto}>
        <span className={styles.fotoTitulo}>Foto de perfil</span>
        <span className={styles.ayuda}>{foto ? foto.name : "JPEG, PNG o WebP de hasta 8 MB. Se recorta al centro y se comprime."}</span>
        <Boton type="button" variante="secundario" tamano="sm" onClick={() => inputFoto.current?.click()} disabled={ocupado}>{foto || base?.foto_url ? "Cambiar foto" : "Elegir foto"}</Boton>
      </div>
      <input ref={inputFoto} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => {
        setFoto(e.currentTarget.files?.[0] ?? null); setError(""); e.currentTarget.value = "";
      }} />
    </div>
    <Campo como="textarea" etiqueta="Descripción del negocio" filas={3} maxLength={1000} value={descripcion} onChange={e => setDescripcion(e.target.value)} />
    <Campo como="textarea" etiqueta="Redes sociales (un enlace por línea)" filas={3} value={redes} onChange={e => setRedes(e.target.value)} />
    <Campo como="textarea" etiqueta="Notas" filas={5} maxLength={1000} value={notas} onChange={e => setNotas(e.target.value)} />
    <PickerDriveCliente clienteId={base?.id} valor={referencias} onChange={setReferencias} disabled={ocupado} />
    {base?.drive_carpeta_id && base.drive_url && <div className={styles.acciones}>
      <EnlaceCliente href={base.drive_url}>Abrir carpeta del cliente</EnlaceCliente>
    </div>}
    {cliente && <Casilla etiqueta="Cliente activo" checked={activo} onChange={e => setActivo(e.target.checked)} />}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.accionesFormulario}><Boton variante="secundario" disabled={ocupado} onClick={() => confirmarSalida(onCerrar)}>Volver sin guardar</Boton><Boton type="submit" variante="guardar" cargando={ocupado}>Guardar ficha</Boton></div>
  </form>;
}
