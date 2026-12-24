import { describe, expect, it, vi } from 'vitest'
import { dayRangeFromKey, monthRangeFromKey, shiftMonthKey } from '../src/lib/dates'
import { createReloader } from '../src/lib/reloader'
import { computeComboFinanceRows, computeFinance } from '../src/services/api'
import type { Atv, BrincaSession, Combo, RideSession } from '../src/types/domain'

vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

describe('rangos en hora de Bogota', () => {
  it('un dia empieza a las 05:00 UTC', () => {
    expect(dayRangeFromKey('2026-03-10')).toEqual({
      startIso: '2026-03-10T05:00:00.000Z',
      endIso: '2026-03-11T05:00:00.000Z',
    })
  })

  it('diciembre termina en enero del ano siguiente', () => {
    expect(monthRangeFromKey('2026-12').endIso).toBe('2027-01-01T05:00:00.000Z')
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12')
  })
})

describe('resumen financiero', () => {
  const moto = { id: 'm1', atv_id: 'a1', minutes_billed: 15, amount_cop: 8000 } as RideSession
  const brinca = { id: 'b1', minutes_billed: 15, amount_cop: 5000 } as BrincaSession

  it('suma por moto', () => {
    const { total } = computeFinance([{ id: 'a1', name: 'Roja' } as Atv], [moto])
    expect(total).toEqual({ session_count: 1, minutes_total: 15, amount_total_cop: 8000 })
  })

  it('un combo solo esta pagado si ambas partes lo estan', () => {
    const combo = { id: 'c1', status: 'completed', moto_session_id: 'm1', brinca_session_id: 'b1' } as Combo
    const [row] = computeComboFinanceRows([combo], [{ ...moto, payment_status: 'paid' }], [brinca])
    expect(row).toMatchObject({ amount_total_cop: 13000, combo_payment_status: 'pending' })
  })
})

describe('agrupacion de recargas', () => {
  it('junta las que llegan mientras otra esta en curso', async () => {
    const batches: string[][] = []
    let release = () => {}
    const reload = createReloader<string>(async (scopes) => {
      batches.push([...scopes].sort())
      if (batches.length === 1) {
        await new Promise<void>((resolve) => (release = resolve))
      }
    })

    const first = reload(['moto'])
    await vi.waitFor(() => expect(batches).toHaveLength(1))
    const second = reload(['combos'])
    const third = reload(['moto'])
    release()
    await Promise.all([first, second, third])

    expect(batches).toEqual([['moto'], ['combos', 'moto']])
  })

  it('un fallo no bloquea las siguientes', async () => {
    let calls = 0
    const reload = createReloader<string>(async () => {
      if (++calls === 1) {
        throw new Error('sin red')
      }
    })
    await expect(reload(['moto'])).rejects.toThrow('sin red')
    await reload(['moto'])
    expect(calls).toBe(2)
  })
})
