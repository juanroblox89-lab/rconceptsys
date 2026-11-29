begin;

alter table public.clientes
  add column if not exists eliminado_en timestamptz,
  add column if not exists descripcion text check (char_length(descripcion) <= 1000),
  add column if not exists redes jsonb not null default '[]'::jsonb check (jsonb_typeof(redes) = 'array' and jsonb_array_length(redes) <= 8);

-- Los nombres borrados son parte del historial, pero no bloquean un alta nueva.
drop index if exists public.idx_clientes_nombre_lower;
create unique index if not exists idx_clientes_nombre_vigente on public.clientes (lower(nombre)) where eliminado_en is null;
drop policy if exists clientes_select_miembros on public.clientes;
create policy clientes_select_miembros on public.clientes for select to authenticated
  using (eliminado_en is null and public.es_miembro());

create table if not exists public.tarea_publicaciones (
  tarea_id bigint not null references public.tareas(id) on delete cascade,
  orden smallint not null check (orden between 1 and 10),
  url text not null check (char_length(url) <= 1500 and url ~ '^https?://[^[:space:]]+$'),
  red text not null check (red in ('Instagram','TikTok','YouTube','Facebook','Otro')),
  primary key (tarea_id, orden), unique (tarea_id, url)
);
alter table public.tarea_publicaciones enable row level security;
revoke all on table public.tarea_publicaciones from public, anon, authenticated;
grant select, insert, update, delete on table public.tarea_publicaciones to service_role;

create or replace function public.rc_eliminar_cliente(p_id integer, p_nombre text)
returns void language plpgsql set search_path = '' as $$
declare v_nombre text;
begin
  select nombre into v_nombre from public.clientes where id = p_id and eliminado_en is null for update;
  if not found then raise exception 'cliente_no_encontrado' using errcode = 'PT404'; end if;
  if p_nombre is distinct from v_nombre then raise exception 'confirmacion_invalida' using errcode = 'PT400'; end if;
  if exists (select 1 from public.tareas where cliente_id = p_id and estado in ('pendiente','rechazada')) then
    raise exception 'cliente_con_trabajos' using errcode = 'PT409';
  end if;
  update public.clientes set eliminado_en = now(), activo = false where id = p_id;
end $$;

-- El alta y la reactivación de un trabajo se serializan con el borrado del cliente.
create or replace function public.rc_validar_cliente_trabajo()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.cliente_id is not distinct from old.cliente_id and new.estado = old.estado then return new; end if;
  end if;
  if new.cliente_id is not null and new.estado in ('pendiente','rechazada') then
    perform 1 from public.clientes where id = new.cliente_id and eliminado_en is null for share;
    if not found then raise exception 'cliente_eliminado' using errcode = 'PT409'; end if;
  end if;
  if tg_op = 'UPDATE' and new.estado not in ('hecha','aceptada','cancelada') then
    new.archivado_en := null;
    new.archivado_asignado_en := null;
  end if;
  return new;
end $$;
drop trigger if exists rc_validar_cliente_trabajo on public.tareas;
create trigger rc_validar_cliente_trabajo before insert or update of cliente_id, estado on public.tareas
for each row execute function public.rc_validar_cliente_trabajo();

create or replace function public.rc_archivar_tarea(p_id bigint, p_actor uuid, p_archivar boolean)
returns void language plpgsql set search_path = '' as $$
declare v_admin boolean; v_tarea public.tareas%rowtype;
begin
  select es_admin into v_admin from public.perfiles where id = p_actor and estado = 'aprobado';
  if not found then raise exception 'no_autorizado' using errcode = 'PT403'; end if;
  select * into v_tarea from public.tareas where id = p_id for update;
  if not found or (not v_admin and v_tarea.asignado_a <> p_actor) then raise exception 'tarea_no_encontrada' using errcode = 'PT404'; end if;
  if v_admin and v_tarea.estado in ('hecha','aceptada','cancelada') then
    update public.tareas set archivado_en = case when p_archivar then coalesce(archivado_en,now()) else null end where id = p_id;
  elsif not v_admin and v_tarea.estado in ('hecha','aceptada') then
    update public.tareas set archivado_asignado_en = case when p_archivar then coalesce(archivado_asignado_en,now()) else null end where id = p_id;
  else raise exception 'estado_invalido' using errcode = 'PT409'; end if;
end $$;

create or replace function public.rc_guardar_publicaciones(p_id bigint, p_actor uuid, p_enlaces jsonb)
returns setof public.tarea_publicaciones language plpgsql set search_path = '' as $$
declare v_admin boolean; v_tarea public.tareas%rowtype; v_tipo text; v_estado text; v_entregador uuid;
begin
  select es_admin into v_admin from public.perfiles where id = p_actor and estado = 'aprobado';
  if not found then raise exception 'no_autorizado' using errcode = 'PT403'; end if;
  select * into v_tarea from public.tareas where id = p_id for update;
  if not found or (not v_admin and v_tarea.asignado_a <> p_actor) then raise exception 'tarea_no_encontrada' using errcode = 'PT404'; end if;
  select perfil_id into v_entregador from public.tarea_entregas
    where tarea_id = p_id and estado in ('activa','aceptada') order by id desc limit 1;
  if not v_admin and coalesce(v_entregador,v_tarea.asignado_a) <> p_actor then raise exception 'no_autorizado' using errcode = 'PT403'; end if;
  select clave || ' ' || nombre into v_tipo from public.tipos_trabajo where id = v_tarea.tipo_id;
  v_estado := v_tarea.estado;
  if v_estado not in ('hecha','aceptada') or lower(coalesce(v_tipo,'')) not like '%video%' then
    raise exception 'estado_invalido' using errcode = 'PT409';
  end if;
  if p_enlaces is null or jsonb_typeof(p_enlaces) <> 'array' or jsonb_array_length(p_enlaces) > 10 then
    raise exception 'enlaces_invalidos' using errcode = 'PT400';
  end if;
  delete from public.tarea_publicaciones where tarea_id = p_id;
  insert into public.tarea_publicaciones (tarea_id, orden, url, red)
    select p_id, i::smallint, x->>'url', x->>'red' from jsonb_array_elements(p_enlaces) with ordinality as enlaces(x,i);
  return query select * from public.tarea_publicaciones where tarea_id = p_id order by orden;
end $$;

revoke execute on function public.rc_eliminar_cliente(integer,text), public.rc_validar_cliente_trabajo(),
  public.rc_archivar_tarea(bigint,uuid,boolean), public.rc_guardar_publicaciones(bigint,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.rc_eliminar_cliente(integer,text), public.rc_validar_cliente_trabajo(),
  public.rc_archivar_tarea(bigint,uuid,boolean), public.rc_guardar_publicaciones(bigint,uuid,jsonb) to service_role;

-- La entrega y sus enlaces se confirman juntos, no mediante dos peticiones.
create or replace function public.rc_entregar_con_publicaciones(
  p_tarea bigint, p_perfil uuid, p_metodo text, p_nota text, p_cantidad integer,
  p_enlace text, p_entrega_nombre text, p_entrega_tipo text, p_elementos jsonb, p_publicaciones jsonb
) returns jsonb language plpgsql set search_path = '' as $$
declare v_resultado jsonb;
begin
  if p_elementos is null then
    v_resultado := public.rc_entregar_tarea(p_tarea,p_perfil,p_metodo,p_nota,p_cantidad,p_enlace,p_entrega_nombre,p_entrega_tipo);
  else
    v_resultado := public.rc_entregar_tarea_drive(p_tarea,p_perfil,p_metodo,p_nota,p_cantidad,p_enlace,p_entrega_nombre,p_entrega_tipo,p_elementos);
  end if;
  perform * from public.rc_guardar_publicaciones(p_tarea,p_perfil,p_publicaciones);
  return v_resultado;
end $$;
revoke execute on function public.rc_entregar_con_publicaciones(bigint,uuid,text,text,integer,text,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.rc_entregar_con_publicaciones(bigint,uuid,text,text,integer,text,text,text,jsonb,jsonb) to service_role;

commit;
