import { beforeAll, describe, expect, it } from 'vitest'
import { createDb } from './db'

let ctx: Awaited<ReturnType<typeof createDb>>
let atvCount = 0

beforeAll(async () => {
  ctx = await createDb()
})

const newAtv = () =>
  ctx.value<string>(
    'insert into atvs (name, base_minutes, base_price_cop) values ($1, 10, 12000) returning id as value',
    [`Moto ${++atvCount}`],
  )

/** Simula que la sesion empezo hace `minutes` minutos, sin mover la duracion contratada. */
const age = (table: 'sessions' | 'brinca_sessions', id: string, minutes: number) =>
  ctx.db.query(
    `update ${table} set started_at = started_at - make_interval(secs => $2),
       target_end_at = target_end_at - make_interval(secs => $2) where id = $1`,
    [id, minutes * 60 - 5],
  )

const amountOf = (table: 'sessions' | 'brinca_sessions', id: string) =>
  ctx.value<number>(`select amount_cop as value from ${table} where id = $1`, [id])

async function comboSessions() {
  const atvId = await newAtv()
  const comboId = await ctx.value<string>("select create_combo('Ana', 'either', 15, 15, $1) as value", [atvId])
  const moto = await ctx.value<string>('select start_combo_moto_leg($1) as value', [comboId])
  const brinca = await ctx.value<string>('select start_combo_brinca_leg($1) as value', [comboId])
  return { moto, brinca }
}

describe('cobro individual', () => {
  it.each([
    [1, 12000],
    [10, 12000],
    [11, 24000],
  ])('moto: %i min usados cuestan %i', async (minutes, expected) => {
    const id = await ctx.value<string>('select start_session($1, 30) as value', [await newAtv()])
    await age('sessions', id, minutes)
    await ctx.db.query('select stop_session($1)', [id])
    expect(await amountOf('sessions', id)).toBe(expected)
  })

  it('no cobra por encima del tiempo contratado', async () => {
    const id = await ctx.value<string>('select start_session($1, 10) as value', [await newAtv()])
    await age('sessions', id, 45)
    await ctx.db.query('select stop_session($1)', [id])
    expect(await amountOf('sessions', id)).toBe(12000)
  })

  it('brinca: un bloque de 15 min cuesta 5000', async () => {
    const id = await ctx.value<string>("select start_brinca_session('Luis', 15) as value")
    await age('brinca_sessions', id, 15)
    await ctx.db.query('select stop_brinca_session($1)', [id])
    expect(await amountOf('brinca_sessions', id)).toBe(5000)
  })
})

describe('cobro en combo', () => {
  it('cierre manual: 8000 por la moto y 5000 por brinca', async () => {
    const { moto, brinca } = await comboSessions()
    await age('sessions', moto, 15)
    await age('brinca_sessions', brinca, 15)
    await ctx.db.query('select stop_session($1)', [moto])
    await ctx.db.query('select stop_brinca_session($1)', [brinca])
    expect(await amountOf('sessions', moto)).toBe(8000)
    expect(await amountOf('brinca_sessions', brinca)).toBe(5000)
  })

  it('cierre automatico: cobra lo mismo que el manual', async () => {
    const { moto, brinca } = await comboSessions()
    await age('sessions', moto, 20)
    await age('brinca_sessions', brinca, 20)
    await ctx.db.query('select refresh_expired_sessions()')
    await ctx.db.query('select refresh_expired_brinca_sessions()')
    expect(await amountOf('sessions', moto)).toBe(8000)
    expect(await amountOf('brinca_sessions', brinca)).toBe(5000)
  })
})

describe('tarifa de combo configurable', () => {
  it('el cobro usa la tarifa guardada', async () => {
    await ctx.db.query('select update_combo_settings(15, 9000, 15, 6000)')
    const { moto, brinca } = await comboSessions()
    await age('sessions', moto, 15)
    await age('brinca_sessions', brinca, 20)
    await ctx.db.query('select stop_session($1)', [moto])
    await ctx.db.query('select refresh_expired_brinca_sessions()')
    expect(await amountOf('sessions', moto)).toBe(9000)
    expect(await amountOf('brinca_sessions', brinca)).toBe(6000)
  })

  it('rechaza precios en cero', async () => {
    await expect(ctx.db.query('select update_combo_settings(15, 0, 15, 5000)')).rejects.toThrow()
  })

  it('solo un admin puede cambiarla', async () => {
    await ctx.db.query("select set_config('test.uid', '', false)")
    await expect(ctx.db.query('select update_combo_settings(15, 1, 15, 1)')).rejects.toThrow('Solo admin')
  })
})
