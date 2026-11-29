-- Borrado atómico de trabajos archivados y cola durable para binarios privados.
begin;
alter table public.chat_mensajes add column if not exists tarea_id bigint references public.tareas(id) on delete cascade;
create index if not exists chat_mensajes_tarea_idx on public.chat_mensajes(tarea_id) where tarea_id is not null;

create table if not exists public.trabajos_storage_pendiente (
  bucket text not null check (bucket in ('asignaciones-adjuntos', 'chat')),
  ruta text not null,
  tarea_id bigint not null,
  creada_en timestamptz not null default now(),
  primary key(bucket,ruta)
);
alter table public.trabajos_storage_pendiente enable row level security;
revoke all on table public.trabajos_storage_pendiente from public, anon, authenticated;
grant select, delete on table public.trabajos_storage_pendiente to service_role;

-- Conserva solo los datos contables mínimos, nunca el guion, archivos ni relaciones.
alter table public.facturas add column if not exists lineas_archivadas jsonb not null default '[]'::jsonb;

create or replace function public.rc_borrar_trabajos_archivados(p_actor uuid,p_ids bigint[])
returns setof public.trabajos_storage_pendiente language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_archivo timestamptz;
  v_chat bigint[];
begin
  perform 1 from public.perfiles where id=p_actor and estado='aprobado' and es_admin for share;
  if not found then raise exception 'no_autorizado' using errcode='42501'; end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 30 or array_position(p_ids,null) is not null then
    raise exception 'lote_invalido' using errcode='22023';
  end if;
  for v_id in select distinct id from unnest(p_ids) id order by id loop
    select archivado_en into v_archivo from public.tareas where id=v_id for update;
    if not found then raise exception 'tarea_no_encontrada' using errcode='P0002'; end if;
    if v_archivo is null then raise exception 'trabajo_no_archivado' using errcode='P0003'; end if;
  end loop;

  -- No se borra chat por coincidencia de texto: solo mensajes vinculados de verdad.
  select array(select m.id from public.chat_mensajes m where m.tarea_id=any(p_ids) for update) into v_chat;
  insert into public.trabajos_storage_pendiente(bucket,ruta,tarea_id)
    select 'chat',a.storage_path,m.tarea_id from public.chat_adjuntos a join public.chat_mensajes m on m.id=a.mensaje_id
    where m.id=any(v_chat) and a.storage_path is not null and a.tipo<>'drive'
    on conflict do nothing;
  insert into public.trabajos_storage_pendiente(bucket,ruta,tarea_id)
    select 'asignaciones-adjuntos',a.ruta,a.tarea_id from public.asignacion_adjuntos a where a.tarea_id=any(p_ids)
    union all
    select 'asignaciones-adjuntos',a.tarea_id::text||'/'||a.id::text||'/parte-'||n,a.tarea_id
      from public.asignacion_adjuntos a cross join lateral pg_catalog.generate_series(0,(a.tamano-1)/2097152) n
      where a.tarea_id=any(p_ids)
    on conflict do nothing;

  foreach v_id in array p_ids loop
    delete from public.notificaciones where url ~ ('^/trabajos/'||v_id||'([?#]|$)')
      or url ~ ('^/tareas[?]tarea='||v_id||'([&#]|$)');
    delete from public.notificaciones_eventos where clave ~ ('^(tarea|tarea-cancelada|aprobada|rechazada|entrega|retiro|pedido-de-nuevo|reasignacion|pedido-act|vence|vencio):'||v_id||'(:|$)');
    delete from public.ria_acciones where (herramienta in ('actualizar_tarea','comentar_tarea','anotar_tarea','marcar_hecha','archivar_tarea') and args->>'id'=v_id::text)
      or resultado->>'enlace' ~ ('^/trabajos/'||v_id||'([?#]|$)');
  end loop;
  delete from public.notificaciones where exists(select 1 from unnest(v_chat) i where url ~ ('^/[?]mensaje='||i||'([&#]|$)'));
  delete from public.notificaciones_eventos where exists (select 1 from unnest(v_chat) i where clave = 'mensaje:' || i::text);
  delete from public.ria_consultas_grupo where consulta_id=any(v_chat) or respuesta_id=any(v_chat);
  update public.facturas f set lineas_archivadas = f.lineas_archivadas || (
    select jsonb_agg(jsonb_build_object('id',t.id,'titulo','Trabajo eliminado','estado','aceptada',
      'precio_congelado',t.precio_congelado,'cantidad_aceptada',t.cantidad_aceptada,'resuelta_en',t.resuelta_en) order by t.id)
    from public.tareas t where t.id=any(p_ids) and t.factura_id=f.id and t.estado='aceptada'
  ) where exists (select 1 from public.tareas t where t.id=any(p_ids) and t.factura_id=f.id and t.estado='aceptada');
  -- Entregas, historial, adjuntos, publicaciones, chat y vistas tienen FK en cascada.
  delete from public.tareas where id=any(p_ids);
  return query select q.* from public.trabajos_storage_pendiente q where q.tarea_id=any(p_ids) order by q.bucket,q.ruta;
end;
$$;
revoke all on function public.rc_borrar_trabajos_archivados(uuid,bigint[]) from public, anon, authenticated;
grant execute on function public.rc_borrar_trabajos_archivados(uuid,bigint[]) to service_role;
-- Publicación explícita en el chat de equipo con relación verificable.
create or replace function public.rc_enviar_chat_trabajo(p_autor uuid,p_cuerpo text,p_respuesta bigint,p_adjuntos bigint[],p_tarea bigint)
returns bigint language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  perform 1 from public.tareas t join public.perfiles p on p.id=p_autor and p.estado='aprobado'
    where t.id=p_tarea and t.archivado_en is null and (p.es_admin or t.asignado_a=p_autor) for update of t;
  if not found then raise exception 'trabajo_no_disponible' using errcode='PT404'; end if;
  v_id := public.rc_enviar_chat(p_autor,p_cuerpo,p_respuesta,p_adjuntos);
  if v_id is not null then update public.chat_mensajes set tarea_id=p_tarea where id=v_id; end if;
  return v_id;
end $$;
revoke all on function public.rc_enviar_chat_trabajo(uuid,text,bigint,bigint[],bigint) from public,anon,authenticated;
grant execute on function public.rc_enviar_chat_trabajo(uuid,text,bigint,bigint[],bigint) to service_role;
commit;
