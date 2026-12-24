import { beforeAll, describe, expect, it } from 'vitest'
import { createDb } from './db'

let ctx: Awaited<ReturnType<typeof createDb>>
let atvCount = 0

beforeAll(async () => {
  ctx = await createDb()
})

type Table = 'sessions' | 'brinca_sessions'

/** Simula el paso del tiempo moviendo todas las marcas de la sesion hacia atras. */
const pass = (table: Table, id: string, minutes: number) =>
  ctx.db.query(
    `update ${table} set started_at = started_at - make_interval(mins => $2),
       target_end_at = target_end_at - make_interval(mins => $2),
       paused_at = paused_at - make_interval(mins => $2) where id = $1`,
    [id, minutes],
  )

const amountOf = (table: Table, id: string) =>
  ctx.value<number>(`select amount_cop as value from ${table} where id = $1`, [id])

const newAtv = () =>
  ctx.value<string>(
    'insert into atvs (name, base_minutes, base_price_cop) values ($1, 10, 12000) returning id as value',
    [`Moto ${++atvCount}`],
  )

const kinds = [
  {
    name: 'moto',
    table: 'sessions' as const,
    start: async () => ctx.value<string>('select start_session($1, 10) as value', [await newAtv()]),
    fn: (action: string) => `select ${action}_session($1)`,
    refresh: 'select refresh_expired_sessions()',
    price: 12000,
  },
  {
    name: 'brinca',
    table: 'brinca_sessions' as const,
    start: () => ctx.value<string>("select start_brinca_session('Luis', 15) as value"),
    fn: (action: string) => `select ${action}_brinca_session($1)`,
    refresh: 'select refresh_expired_brinca_sessions()',
    price: 5000,
  },
]

describe.each(kinds)('$name: el tiempo en pausa no se cobra', ({ table, start, fn, refresh, price }) => {
  async function pausedAndResumed() {
    const id = await start()
    await pass(table, id, 4)
    await ctx.db.query(fn('pause'), [id])
    await pass(table, id, 20)
    await ctx.db.query(fn('resume'), [id])
    return id
  }

  it('al detener despues de reanudar', async () => {
    const id = await pausedAndResumed()
    await pass(table, id, 3)
    await ctx.db.query(fn('stop'), [id])
    expect(await amountOf(table, id)).toBe(price)
  })

  it('al cerrarse sola por tiempo', async () => {
    const id = await pausedAndResumed()
    await pass(table, id, 30)
    await ctx.db.query(refresh)
    expect(await amountOf(table, id)).toBe(price)
  })

  it('al detener estando en pausa por segunda vez', async () => {
    const id = await pausedAndResumed()
    await ctx.db.query(fn('pause'), [id])
    await ctx.db.query(fn('stop'), [id])
    expect(await amountOf(table, id)).toBe(price)
  })
})
