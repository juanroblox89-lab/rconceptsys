-- 038_quitar_linea_factura.sql
-- Permite quitar una línea (trabajo activo o trabajo ya eliminado) de una factura abierta
-- sin borrar el trabajo del sistema. Idempotente y exclusivo para service_role.
begin;

-- Permitir que una tarea aceptada quede desvinculada de factura (factura_id IS NULL)
-- cuando un administrador la quita explícitamente de la factura abierta.
alter table public.tareas
  drop constraint if exists ck_tareas_aceptada_datos;

alter table public.tareas
  add constraint ck_tareas_aceptada_datos check (
    (estado = 'aceptada'
      and precio_congelado is not null
      and precio_unitario_congelado is not null
      and cantidad_aceptada is not null) or
    (estado <> 'aceptada')
  );

create or replace function public.rc_quitar_linea_factura(
  p_factura bigint,
  p_linea bigint,
  p_admin uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
  v_archivadas jsonb;
begin
  perform 1
  from public.perfiles
  where id = p_admin and estado = 'aprobado' and es_admin = true
  for share;
  if not found then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  select estado, lineas_archivadas
  into v_estado, v_archivadas
  from public.facturas
  where id = p_factura
  for update;
  if not found then
    raise exception 'factura_no_encontrada' using errcode = 'P0002';
  end if;
  if v_estado <> 'abierta' then
    raise exception 'factura_no_abierta' using errcode = 'P0003';
  end if;

  -- 1. Caso trabajo activo: se desvincula de la factura sin borrar ni alterar su estado.
  update public.tareas
  set factura_id = null
  where id = p_linea
    and factura_id = p_factura
    and estado = 'aceptada';
  if found then
    return true;
  end if;

  -- 2. Caso trabajo ya eliminado: vive en facturas.lineas_archivadas como JSONB.
  if exists (
    select 1
    from jsonb_array_elements(coalesce(v_archivadas, '[]'::jsonb)) elem
    where elem->>'id' = p_linea::text
  ) then
    update public.facturas
    set lineas_archivadas = coalesce((
      select jsonb_agg(elem order by ord)
      from jsonb_array_elements(coalesce(v_archivadas, '[]'::jsonb)) with ordinality as t(elem, ord)
      where elem->>'id' <> p_linea::text
    ), '[]'::jsonb)
    where id = p_factura;
    return true;
  end if;

  raise exception 'linea_no_encontrada' using errcode = 'P0004';
end;
$$;

revoke all on function public.rc_quitar_linea_factura(bigint, bigint, uuid) from public, anon, authenticated;
grant execute on function public.rc_quitar_linea_factura(bigint, bigint, uuid) to service_role;

commit;
