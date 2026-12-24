import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url)

/** Postgres en memoria con las migraciones del repo y un stub minimo de Supabase Auth. */
export async function createDb() {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  `)

  for (const file of readdirSync(MIGRATIONS).sort()) {
    // pg_cron y pg_net no existen en PGlite; el cierre programado no se prueba aqui.
    const sql = readFileSync(new URL(file, MIGRATIONS), 'utf8').replace(/create extension if not exists (pg_cron|pg_net)[^;]*;/gi, '')
    await db.exec(sql)
  }

  const userId = '00000000-0000-0000-0000-000000000001'
  await db.query('insert into auth.users (id, email) values ($1, $2)', [userId, 'admin@test.local'])
  await db.query("select set_config('test.uid', $1, false)", [userId])

  async function value<T>(sql: string, params: unknown[] = []): Promise<T> {
    const result = await db.query<{ value: T }>(sql, params)
    return result.rows[0]?.value as T
  }

  return { db, value }
}
