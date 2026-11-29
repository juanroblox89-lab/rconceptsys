-- Plazo civil de Bogotá: se conserva fecha_limite por compatibilidad con lectores anteriores.
begin;

alter table public.tareas
  add column if not exists hora_limite time(0) not null default time '18:00',
  add column if not exists entrega_limite_en timestamptz generated always as
    ((fecha_limite + hora_limite) at time zone 'America/Bogota') stored,
  add column if not exists archivado_en timestamptz,
  add column if not exists archivado_asignado_en timestamptz;

create index if not exists idx_tareas_entrega_limite on public.tareas (entrega_limite_en)
  where estado in ('pendiente','rechazada');

-- Mantiene el historial, los candados de pago y la valoración de la migración 028.
create or replace function public.rc_registrar_reapertura_tarea()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_actor uuid := new.resuelta_por;
  v_motivo text := nullif(new.motivo_reapertura, '');
  v_ahora timestamptz := clock_timestamp();
  v_hoy date := (v_ahora at time zone 'America/Bogota')::date;
  v_factura_estado text;
  v_corte_pagada_en timestamptz;
  v_entrega_id bigint;
begin
  if not exists (select 1 from public.perfiles where id = v_actor and es_admin and estado = 'aprobado') then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if char_length(v_motivo) > 500 then
    raise exception 'motivo_invalido' using errcode = '22023';
  end if;

  if old.factura_id is not null then
    select estado into v_factura_estado from public.facturas where id = old.factura_id for update;
    if v_factura_estado = 'pagada' then
      raise exception 'corte_pagado' using errcode = 'PT409';
    end if;
  end if;

  if old.resuelta_en is not null then
    for v_corte_pagada_en in
      select l.pagada_en from public.corte_lineas l join public.cortes c on c.id = l.corte_id
      where l.perfil_id = old.asignado_a
        and old.resuelta_en >= (c.desde::timestamp at time zone 'UTC')
        and old.resuelta_en <= ((c.hasta::timestamp + interval '23 hours 59 minutes 59 seconds') at time zone 'UTC')
        and old.resuelta_en <= c.creado_en
      order by l.corte_id for update of l
    loop
      if v_corte_pagada_en is not null then
        raise exception 'corte_pagado' using errcode = 'PT409';
      end if;
    end loop;
  end if;

  update public.tarea_entregas set estado = 'reabierta', actualizada_en = v_ahora
    where id = (select id from public.tarea_entregas where tarea_id = old.id order by id desc limit 1)
      and estado in ('activa', 'aceptada')
    returning id into v_entrega_id;

  if v_entrega_id is null then
    insert into public.tarea_entregas (
      tarea_id, perfil_id, metodo_entrega, enlace_medios, entrega_nombre, entrega_tipo,
      entrega_drive, nota, cantidad, estado, creada_en, actualizada_en
    ) values (
      old.id, old.asignado_a, old.metodo_entrega, old.enlace_medios, old.entrega_nombre,
      old.entrega_tipo, coalesce(old.entrega_drive, '[]'::jsonb), old.nota_persona, old.cantidad, 'reabierta',
      coalesce(old.hecha_en, old.resuelta_en, v_ahora), v_ahora
    ) returning id into v_entrega_id;
  end if;

  insert into public.tarea_historial (
    tarea_id, actor_id, evento, detalle, motivo, metodo_entrega, enlace_medios, entrega_nombre,
    entrega_tipo, entrega_drive, nota, cantidad, metadatos, creado_en
  ) values (
    old.id, v_actor, 'pedido_de_nuevo', 'Se pidió rehacer', v_motivo, old.metodo_entrega,
    old.enlace_medios, old.entrega_nombre, old.entrega_tipo, coalesce(old.entrega_drive, '[]'::jsonb),
    old.nota_persona, old.cantidad,
    jsonb_build_object('entrega_id', v_entrega_id, 'factura_id', old.factura_id,
                       'precio_congelado', old.precio_congelado), v_ahora
  );

  new.cantidad_aceptada := null;
  new.precio_unitario_congelado := null;
  new.precio_congelado := null;
  new.factura_id := null;
  new.resuelta_en := null;
  new.resuelta_por := null;
  new.hecha_en := null;
  new.metodo_entrega := null;
  new.enlace_medios := null;
  new.entrega_nombre := null;
  new.entrega_tipo := null;
  new.entrega_drive := '[]'::jsonb;
  new.nota_persona := null;
  new.cantidad := null;
  new.motivo_rechazo := null;
  new.motivo_reapertura := null;
  if new.fecha_limite is not distinct from old.fecha_limite and old.fecha_limite < v_hoy then
    new.fecha_limite := v_hoy;
  end if;
  new.archivado_en := null;
  new.archivado_asignado_en := null;
  return new;
end;
$$;

commit;
