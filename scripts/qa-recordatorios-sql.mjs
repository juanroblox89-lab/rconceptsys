// Uso: node scripts/qa-recordatorios-sql.mjs <entrypoint-local-de-PGlite>
// PostgreSQL WASM en memoria: sin credenciales, servidor ni red.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

assert.ok(process.argv[2], 'Indica el entrypoint local de PGlite.');
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])).href);
const db = new PGlite();
const sql037 = readFileSync(new URL('../supabase/migrations/037_recordatorios_pendientes.sql', import.meta.url), 'utf8');
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const ejecutarComo = async (rol, uidActual, fn) => {
  if (uidActual) await db.query("select set_config('qa.uid', $1, false)", [uidActual]);
  else await db.query("select set_config('qa.uid', '', false)");
  await db.exec(`set role ${rol}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
};
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [admin, miembro, adminSusp] = [1, 2, 3].map(uid);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('qa.uid', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    create table public.perfiles (
      id uuid primary key,
      estado text not null,
      es_admin boolean not null
    );
    grant select on public.perfiles to authenticated, service_role;
    create table public.tareas (
      id bigint primary key,
      asignado_a uuid references public.perfiles(id),
      estado text not null,
      entrega_limite_en timestamptz,
      archivado_en timestamptz,
      archivado_asignado_en timestamptz
    );
    insert into public.perfiles (id, estado, es_admin) values
      ('${admin}', 'aprobado', true),
      ('${miembro}', 'aprobado', false),
      ('${adminSusp}', 'suspendido', true);
  `);

  // Dos aplicaciones consecutivas para verificar idempotencia.
  await db.exec(sql037);
  await db.exec(sql037);

  // 1. Valores por defecto de la fila singleton.
  const filas = await q('select * from public.recordatorios_configuracion');
  assert.equal(filas.length, 1);
  assert.equal(filas[0].id, 1);
  assert.equal(filas[0].activo, true);
  assert.equal(filas[0].intervalo_normal_min, 60);
  assert.equal(filas[0].umbral_urgente_min, 120);
  assert.equal(filas[0].intervalo_urgente_min, 15);
  assert.equal(filas[0].silencio_desde, '22:00');
  assert.equal(filas[0].silencio_hasta, '07:00');

  // 2. Índice parcial creado.
  const idx = await q("select indexname from pg_indexes where schemaname = 'public' and indexname = 'idx_tareas_recordatorios_pendientes'");
  assert.equal(idx.length, 1);

  // 3. Restricciones CHECK rechazan valores inválidos.
  await assert.rejects(() => db.exec('insert into public.recordatorios_configuracion (id) values (2)'));
  await assert.rejects(() => db.exec('update public.recordatorios_configuracion set intervalo_normal_min = 3 where id = 1'));
  await assert.rejects(() => db.exec('update public.recordatorios_configuracion set umbral_urgente_min = 30, intervalo_urgente_min = 45 where id = 1'));
  await assert.rejects(() => db.exec("update public.recordatorios_configuracion set silencio_desde = '22:00', silencio_hasta = '22:00' where id = 1"));
  await assert.rejects(() => db.exec("update public.recordatorios_configuracion set silencio_desde = '22:00', silencio_hasta = '' where id = 1"));

  // 4. RLS y permisos: anon bloqueado, miembro regular sin filas, admin suspendido sin filas, admin aprobado solo SELECT, service_role lectura/escritura.
  await assert.rejects(
    () => ejecutarComo('anon', null, () => q('select * from public.recordatorios_configuracion')),
    /permission denied/i,
  );
  const filasMiembro = await ejecutarComo('authenticated', miembro, () => q('select * from public.recordatorios_configuracion'));
  assert.equal(filasMiembro.length, 0);

  const filasAdminSusp = await ejecutarComo('authenticated', adminSusp, () => q('select * from public.recordatorios_configuracion'));
  assert.equal(filasAdminSusp.length, 0);

  const filasAdmin = await ejecutarComo('authenticated', admin, () => q('select * from public.recordatorios_configuracion'));
  assert.equal(filasAdmin.length, 1);

  await assert.rejects(
    () => ejecutarComo('authenticated', admin, () => db.exec('update public.recordatorios_configuracion set activo = false where id = 1')),
    /permission denied/i,
  );

  await ejecutarComo('service_role', null, () =>
    db.exec(`update public.recordatorios_configuracion set activo = false, silencio_desde = '', silencio_hasta = '', actualizado_por = '${admin}' where id = 1`),
  );
  const trasUpdate = await q('select activo, silencio_desde, silencio_hasta from public.recordatorios_configuracion where id = 1');
  assert.equal(trasUpdate[0].activo, false);
  assert.equal(trasUpdate[0].silencio_desde, '');
  assert.equal(trasUpdate[0].silencio_hasta, '');

  // Tercera aplicación tras modificar datos: conserva los ajustes guardados.
  await db.exec(sql037);
  const trasReaplicar = await q('select activo from public.recordatorios_configuracion where id = 1');
  assert.equal(trasReaplicar[0].activo, false);

  console.log('SQL 037 OK: idempotencia (3 ejecuciones), constraints, índice parcial y RLS verificados.');
} finally {
  await db.close();
}
