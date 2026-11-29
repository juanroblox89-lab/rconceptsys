-- Recordatorios push de trabajos pendientes: ajustes globales e índice de pendientes activas.
-- Idempotente; aplicar después de 036_especificaciones_trabajo.sql.
begin;

create table if not exists public.recordatorios_configuracion (
  id smallint primary key default 1,
  activo boolean not null default true,
  intervalo_normal_min integer not null default 60,
  umbral_urgente_min integer not null default 120,
  intervalo_urgente_min integer not null default 15,
  silencio_desde text not null default '22:00',
  silencio_hasta text not null default '07:00',
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id) on delete set null
);

alter table public.recordatorios_configuracion
  drop constraint if exists recordatorios_config_singleton,
  drop constraint if exists recordatorios_intervalo_normal_valido,
  drop constraint if exists recordatorios_umbral_urgente_valido,
  drop constraint if exists recordatorios_intervalo_urgente_valido,
  drop constraint if exists recordatorios_intervalo_menor_umbral,
  drop constraint if exists recordatorios_silencio_valido;

alter table public.recordatorios_configuracion
  add constraint recordatorios_config_singleton check (id = 1),
  add constraint recordatorios_intervalo_normal_valido check (intervalo_normal_min between 5 and 720),
  add constraint recordatorios_umbral_urgente_valido check (umbral_urgente_min between 15 and 1440),
  add constraint recordatorios_intervalo_urgente_valido check (intervalo_urgente_min between 5 and 120),
  add constraint recordatorios_intervalo_menor_umbral check (intervalo_urgente_min <= umbral_urgente_min),
  add constraint recordatorios_silencio_valido check (
    (silencio_desde = '' and silencio_hasta = '')
    or (
      silencio_desde ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and silencio_hasta ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and silencio_desde <> silencio_hasta
    )
  );

insert into public.recordatorios_configuracion (id)
values (1)
on conflict (id) do nothing;

alter table public.recordatorios_configuracion enable row level security;
revoke all on table public.recordatorios_configuracion from public, anon, authenticated;
grant select on public.recordatorios_configuracion to authenticated;
grant select, insert, update, delete on public.recordatorios_configuracion to service_role;

drop policy if exists recordatorios_configuracion_select_admin on public.recordatorios_configuracion;
create policy recordatorios_configuracion_select_admin
  on public.recordatorios_configuracion
  for select
  to authenticated
  using (
    exists (
      select 1 from public.perfiles p
      where p.id = (select auth.uid())
        and p.estado = 'aprobado'
        and p.es_admin
    )
  );

create index if not exists idx_tareas_recordatorios_pendientes
  on public.tareas (asignado_a, entrega_limite_en, id)
  where estado in ('pendiente', 'rechazada')
    and archivado_en is null
    and archivado_asignado_en is null;

commit;
