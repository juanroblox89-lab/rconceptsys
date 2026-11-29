-- PDF en adjuntos privados de asignación y rechazo. Idempotente.
begin;
alter table public.asignacion_adjuntos drop constraint if exists asignacion_adjuntos_tipo_check;
alter table public.asignacion_adjuntos add constraint asignacion_adjuntos_tipo_check
  check (tipo in ('imagen','video','audio','archivo'));
alter table public.asignacion_adjuntos drop constraint if exists asignacion_adjuntos_tamano_check;
alter table public.asignacion_adjuntos add constraint asignacion_adjuntos_tamano_check
  check (tamano > 0 and tamano <= case tipo when 'imagen' then 10485760 when 'video' then 52428800 when 'archivo' then 20971520 else 26214400 end);
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'application/pdf')
where id = 'asignaciones-adjuntos' and allowed_mime_types is not null
  and not ('application/pdf' = any(allowed_mime_types));

-- Hasta diez elementos de Drive; son referencias, no cargas binarias.
alter table public.tareas drop constraint if exists ck_tareas_entrega_drive;
alter table public.tareas add constraint ck_tareas_entrega_drive
  check (jsonb_typeof(entrega_drive) = 'array' and jsonb_array_length(entrega_drive) <= 10);
alter table public.tarea_entregas drop constraint if exists ck_tarea_entregas_entrega_drive;
alter table public.tarea_entregas add constraint ck_tarea_entregas_entrega_drive
  check (jsonb_typeof(entrega_drive) = 'array' and jsonb_array_length(entrega_drive) <= 10);
alter table public.tarea_historial drop constraint if exists ck_tarea_historial_entrega_drive;
alter table public.tarea_historial add constraint ck_tarea_historial_entrega_drive
  check (jsonb_typeof(entrega_drive) = 'array' and jsonb_array_length(entrega_drive) <= 10);

create or replace function public.rc_entregar_tarea_drive(
  p_tarea bigint,
  p_perfil uuid,
  p_metodo text default 'drive',
  p_nota text default null,
  p_cantidad integer default null,
  p_enlace text default null,
  p_entrega_nombre text default null,
  p_entrega_tipo text default null,
  p_elementos jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea record;
  v_tipo record;
  v_ahora timestamptz := now();
  v_elementos jsonb := coalesce(p_elementos, '[]'::jsonb);
  v_primero jsonb;
  v_enlace text;
  v_nombre text;
  v_entrega_tipo text;
  v_nota text;
  v_cantidad integer;
  v_entrega_id bigint;
  v_distintos integer;
  v_invalidos integer;
begin
  if jsonb_typeof(v_elementos) <> 'array'
     or jsonb_array_length(v_elementos) < 1
     or jsonb_array_length(v_elementos) > 10 then
    raise exception 'elementos_drive_invalidos' using errcode = 'P0005';
  end if;

  select count(*), count(*) filter (
    where jsonb_typeof(elem) <> 'object'
       or coalesce(btrim(elem->>'id'), '') = ''
       or coalesce(btrim(elem->>'nombre'), '') = ''
       or char_length(btrim(elem->>'nombre')) > 200
       or coalesce(btrim(elem->>'url'), '') !~ '^https://(drive|docs|drive\.usercontent)\.google\.com/'
       or coalesce(elem->>'tipo', '') not in ('carpeta', 'archivo')
  )
  into v_distintos, v_invalidos
  from jsonb_array_elements(v_elementos) elem;

  if v_invalidos > 0 then
    raise exception 'elementos_drive_invalidos' using errcode = 'P0005';
  end if;

  select count(distinct elem->>'id') into v_distintos
  from jsonb_array_elements(v_elementos) elem;

  if v_distintos <> jsonb_array_length(v_elementos) then
    raise exception 'elementos_drive_duplicados' using errcode = 'P0005';
  end if;

  select * into v_tarea from public.tareas where id = p_tarea for update;
  if not found then
    raise exception 'tarea_no_encontrada' using errcode = 'P0002';
  end if;
  if v_tarea.asignado_a <> p_perfil then
    raise exception 'tarea_ajena' using errcode = 'P0001';
  end if;
  if v_tarea.estado not in ('pendiente', 'rechazada') then
    raise exception 'estado_invalido:%', v_tarea.estado using errcode = 'P0003';
  end if;

  select * into v_tipo from public.tipos_trabajo where id = v_tarea.tipo_id;
  if not found then
    raise exception 'tipo_no_encontrado' using errcode = 'P0004';
  end if;

  if v_tipo.unidad = 'minuto' then
    if p_cantidad is null or p_cantidad < 1 or p_cantidad > 1440 then
      raise exception 'cantidad_invalida' using errcode = 'P0005';
    end if;
    v_cantidad := p_cantidad;
  else
    v_cantidad := null;
  end if;

  v_nota := nullif(btrim(coalesce(p_nota, '')), '');
  if v_nota is not null and char_length(v_nota) > 500 then
    raise exception 'nota_larga' using errcode = 'P0005';
  end if;

  v_primero := v_elementos->0;
  v_enlace := btrim(v_primero->>'url');
  v_nombre := left(btrim(v_primero->>'nombre'), 200);
  v_entrega_tipo := btrim(v_primero->>'tipo');

  update public.tarea_entregas
  set estado = 'reemplazada', actualizada_en = v_ahora
  where tarea_id = p_tarea and estado = 'activa';

  insert into public.tarea_entregas (
    tarea_id, perfil_id, metodo_entrega, enlace_medios, entrega_nombre, entrega_tipo,
    entrega_drive, nota, cantidad, estado, creada_en, actualizada_en
  ) values (
    p_tarea, p_perfil, 'drive', v_enlace, v_nombre, v_entrega_tipo,
    v_elementos, v_nota, v_cantidad, 'activa', v_ahora, v_ahora
  )
  returning id into v_entrega_id;

  update public.tareas
  set estado = 'hecha',
      hecha_en = v_ahora,
      nota_persona = v_nota,
      cantidad = v_cantidad,
      metodo_entrega = 'drive',
      enlace_medios = v_enlace,
      entrega_nombre = v_nombre,
      entrega_tipo = v_entrega_tipo,
      entrega_drive = v_elementos,
      motivo_rechazo = null
  where id = p_tarea;

  insert into public.tarea_historial (
    tarea_id, actor_id, evento, detalle, metodo_entrega, enlace_medios, entrega_nombre,
    entrega_tipo, entrega_drive, nota, cantidad, metadatos, creado_en
  ) values (
    p_tarea, p_perfil, 'entrega_enviada', 'Entrega enviada por Drive', 'drive', v_enlace, v_nombre,
    v_entrega_tipo, v_elementos, v_nota, v_cantidad,
    jsonb_build_object('entrega_id', v_entrega_id), v_ahora
  );

  return jsonb_build_object('tarea_id', p_tarea, 'entrega_id', v_entrega_id, 'estado', 'hecha');
end;
$$;

revoke all on function public.rc_entregar_tarea_drive(bigint, uuid, text, text, integer, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.rc_entregar_tarea_drive(bigint, uuid, text, text, integer, text, text, text, jsonb) to service_role;

commit;
