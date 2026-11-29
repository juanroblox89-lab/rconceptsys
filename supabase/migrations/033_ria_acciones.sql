-- Confirmaciones privadas de RIA. No ejecuta ni transforma datos anteriores.
begin;

create table if not exists public.ria_acciones (
  id uuid primary key,
  perfil_id uuid not null references public.perfiles(id) on delete cascade,
  herramienta text not null,
  args jsonb not null check (jsonb_typeof(args) = 'object'),
  resumen text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','ejecutando','hecha','cancelada','fallida')),
  vence_en timestamptz not null,
  resultado jsonb,
  creado_en timestamptz not null default now()
);
create index if not exists ria_acciones_perfil_vence_idx on public.ria_acciones (perfil_id, vence_en desc);
alter table public.ria_acciones enable row level security;
revoke all on table public.ria_acciones from public, anon, authenticated;
grant select (id, perfil_id, herramienta, resumen, estado, vence_en, resultado, creado_en)
  on public.ria_acciones to authenticated;
grant select, insert, update, delete on public.ria_acciones to service_role;
drop policy if exists ria_acciones_dueño on public.ria_acciones;
create policy ria_acciones_dueño on public.ria_acciones for select to authenticated
  using (perfil_id = (select auth.uid()));

-- Un solo reclamante incluso con varias instancias del API. Un reclamo no se
-- rearma: un fallo de red después de una mutación no habilita duplicarla.
create or replace function public.rc_transicion_ria_accion(
  p_perfil uuid, p_id uuid, p_desde text, p_hasta text, p_resultado jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not ((p_desde = 'pendiente' and p_hasta in ('ejecutando','cancelada'))
       or (p_desde = 'ejecutando' and p_hasta in ('hecha','fallida'))) then
    return false;
  end if;
  update public.ria_acciones set estado = p_hasta, resultado = p_resultado
  where id = p_id and perfil_id = p_perfil and estado = p_desde
    and (p_desde <> 'pendiente' or vence_en > clock_timestamp());
  return found;
end;
$$;

-- Append atómico: nunca pisa una nota escrita por otra confirmación a la vez.
create or replace function public.rc_anotar_cliente_ria(p_actor uuid, p_id integer, p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_notas text;
begin
  perform 1 from public.perfiles where id = p_actor and estado = 'aprobado' and es_admin for share;
  if not found then raise exception 'no_autorizado'; end if;
  p_nota := btrim(p_nota);
  if coalesce(char_length(p_nota), 0) not between 1 and 500 then raise exception 'nota_invalida'; end if;
  select notas into v_notas from public.clientes where id = p_id and eliminado_en is null for update;
  if not found then raise exception 'cliente_no_encontrado'; end if;
  v_notas := concat_ws(E'\n', nullif(v_notas, ''),
    to_char(clock_timestamp() at time zone 'America/Bogota', 'YYYY-MM-DD HH24:MI') || ' · ' || p_nota);
  if char_length(v_notas) > 1000 then raise exception 'notas_llenas'; end if;
  update public.clientes set notas = v_notas where id = p_id;
end;
$$;

alter table public.tarea_historial drop constraint if exists tarea_historial_evento_check;
alter table public.tarea_historial add constraint tarea_historial_evento_check
  check (evento in ('entrega_enviada','entrega_retirada','entrega_rechazada','entrega_aceptada','pedido_de_nuevo','comentario'));

create or replace function public.rc_comentar_tarea(p_actor uuid, p_id bigint, p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admin boolean;
begin
  select es_admin into v_admin from public.perfiles where id = p_actor and estado = 'aprobado' for share;
  if not found then raise exception 'no_autorizado'; end if;
  p_nota := btrim(p_nota);
  if coalesce(char_length(p_nota), 0) not between 1 and 500 then raise exception 'nota_invalida'; end if;
  perform 1 from public.tareas where id = p_id and (v_admin or asignado_a = p_actor) for share;
  if not found then raise exception 'tarea_no_encontrada'; end if;
  insert into public.tarea_historial(tarea_id,actor_id,evento,detalle) values (p_id,p_actor,'comentario',p_nota);
end;
$$;

revoke all on function public.rc_transicion_ria_accion(uuid,uuid,text,text,jsonb),
  public.rc_anotar_cliente_ria(uuid,integer,text), public.rc_comentar_tarea(uuid,bigint,text)
  from public, anon, authenticated;
grant execute on function public.rc_transicion_ria_accion(uuid,uuid,text,text,jsonb),
  public.rc_anotar_cliente_ria(uuid,integer,text), public.rc_comentar_tarea(uuid,bigint,text)
  to service_role;

commit;
