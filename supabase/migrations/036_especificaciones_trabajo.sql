-- Especificaciones por tipo, sin sobreescribir ajustes ya guardados.
begin;
alter table public.tipos_trabajo add column if not exists especificaciones jsonb;
alter table public.tareas alter column hora_limite drop not null;
update public.tipos_trabajo set especificaciones=jsonb_build_object(
  'permite_guion', not (lower(clave) ~ 'subir[-_ ]?video' or lower(btrim(nombre)) = 'subir video'),
  'requiere_guion',false,'requiere_entrega_drive',false,
  'permite_enlaces_publicacion', lower(clave||' '||nombre) like '%video%',
  'requiere_hora_limite',true,'hora_limite_defecto','18:00','adjuntos_maximos',10,
  'modo_entrega',case when lower(clave) ~ 'subir[-_ ]?video' or lower(btrim(nombre)) = 'subir video' then 'enlace' else 'drive' end)
where especificaciones is null;
alter table public.tipos_trabajo drop constraint if exists tipo_especificaciones_objeto;
alter table public.tipos_trabajo add constraint tipo_especificaciones_objeto check (especificaciones is null or (jsonb_typeof(especificaciones)='object'
  and especificaciones->>'modo_entrega' in ('drive','enlace','drive_y_enlace')
  and (especificaciones->>'adjuntos_maximos')::integer between 0 and 10
  and (especificaciones->>'hora_limite_defecto') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));

create or replace function public.rc_reservar_adjunto(p jsonb)
returns setof public.asignacion_adjuntos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea bigint := (p->>'tarea_id')::bigint;
  v_id uuid := (p->>'id')::uuid;
  v_origen text := coalesce(nullif(p->>'origen', ''), 'asignacion');
  v_historial bigint := nullif(p->>'historial_id', '')::bigint;
  v_cupo smallint;
  v_max integer := 10;
begin
  if v_origen = 'rechazo' then
    if v_historial is null then
      return;
    end if;
    perform 1 from public.tareas where id = v_tarea and estado = 'rechazada' for update;
    if not found then return; end if;
    perform 1 from public.tarea_historial where id = v_historial and tarea_id = v_tarea and evento = 'entrega_rechazada';
    if not found then return; end if;
  else
    v_origen := 'asignacion';
    v_historial := null;
    perform 1 from public.tareas where id = v_tarea and estado in ('pendiente', 'rechazada') for update;
    if not found then return; end if;
  end if;

  return query select * from public.asignacion_adjuntos where id = v_id and tarea_id = v_tarea;
  if found then return; end if;

  if v_origen='asignacion' then
    select coalesce((tt.especificaciones->>'adjuntos_maximos')::integer,10) into v_max
      from public.tareas t join public.tipos_trabajo tt on tt.id=t.tipo_id where t.id=v_tarea;
    if (select count(*) from public.asignacion_adjuntos where tarea_id=v_tarea and origen='asignacion') >= v_max then return; end if;
  end if;
  select i into v_cupo
  from pg_catalog.generate_series(1, v_max) i
  where not exists (
    select 1 from public.asignacion_adjuntos a
    where a.tarea_id = v_tarea
      and a.origen = v_origen
      and coalesce(a.historial_id, 0) = coalesce(v_historial, 0)
      and a.cupo = i
  )
  order by i
  limit 1;

  if v_cupo is null then return; end if;

  insert into public.asignacion_adjuntos (
    id, tarea_id, cupo, origen, historial_id, tipo, ruta, nombre, tamano, mime, duracion_ms, resumir, creado_por
  ) values (
    v_id, v_tarea, v_cupo, v_origen, v_historial, p->>'tipo', p->>'ruta', p->>'nombre',
    (p->>'tamano')::integer, p->>'mime', (p->>'duracion_ms')::integer,
    coalesce((p->>'resumir')::boolean, false), (p->>'creado_por')::uuid
  );

  return query select * from public.asignacion_adjuntos where id = v_id;
end;
$$;

revoke all on function public.rc_reservar_adjunto(jsonb) from public, anon, authenticated;
grant execute on function public.rc_reservar_adjunto(jsonb) to service_role;

create or replace function public.rc_guardar_publicaciones(p_id bigint, p_actor uuid, p_enlaces jsonb)
returns setof public.tarea_publicaciones language plpgsql set search_path = '' as $$
declare v_admin boolean; v_tarea public.tareas%rowtype; v_permite boolean; v_modo text; v_estado text; v_entregador uuid;
begin
  select es_admin into v_admin from public.perfiles where id = p_actor and estado = 'aprobado';
  if not found then raise exception 'no_autorizado' using errcode = 'PT403'; end if;
  select * into v_tarea from public.tareas where id = p_id for update;
  if not found or (not v_admin and v_tarea.asignado_a <> p_actor) then raise exception 'tarea_no_encontrada' using errcode = 'PT404'; end if;
  select perfil_id into v_entregador from public.tarea_entregas
    where tarea_id = p_id and estado in ('activa','aceptada') order by id desc limit 1;
  if not v_admin and coalesce(v_entregador,v_tarea.asignado_a) <> p_actor then raise exception 'no_autorizado' using errcode = 'PT403'; end if;
  select coalesce((especificaciones->>'permite_enlaces_publicacion')::boolean,lower(clave||' '||nombre) like '%video%'), especificaciones->>'modo_entrega' into v_permite,v_modo from public.tipos_trabajo where id = v_tarea.tipo_id;
  v_estado := v_tarea.estado;
  if v_estado not in ('hecha','aceptada') or not coalesce(v_permite,false) then
    raise exception 'estado_invalido' using errcode = 'PT409';
  end if;
  if p_enlaces is null or jsonb_typeof(p_enlaces) <> 'array' or jsonb_array_length(p_enlaces) > 10 then
    raise exception 'enlaces_invalidos' using errcode = 'PT400';
  end if;
  if (v_modo='enlace' and jsonb_array_length(p_enlaces)<>1) or (v_modo='drive_y_enlace' and jsonb_array_length(p_enlaces)<1) then
    raise exception 'publicacion_requerida' using errcode='PT400';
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
