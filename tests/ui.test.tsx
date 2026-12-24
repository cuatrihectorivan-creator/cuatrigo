// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'

const state = vi.hoisted(() => ({
  realtime: new Map<string, () => void>(),
  calls: [] as string[],
}))

vi.mock('../src/lib/supabase', () => {
  const user = { id: 'u1', email: 'admin@test.local' }
  const rows: Record<string, unknown> = {
    profiles: { id: 'u1', role: 'admin' },
    atvs: [{ id: 'a1', name: 'Roja', active: true, color_hex: '#ff0000', base_minutes: 10, base_price_cop: 12000 }],
    brinca_settings: { base_minutes: 15, base_price_cop: 5000 },
    combo_settings: { moto_minutes: 15, moto_price_cop: 9000, brinca_minutes: 15, brinca_price_cop: 6000 },
  }
  const from = (table: string) => {
    state.calls.push(table)
    const data = rows[table] ?? []
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) => resolve({ data, error: null }),
      maybeSingle: () => Promise.resolve({ data: Array.isArray(data) ? null : data, error: null }),
    }
    for (const method of ['select', 'is', 'in', 'eq', 'gte', 'lt', 'order', 'limit']) {
      query[method] = () => query
    }
    return query
  }
  const channel = {
    on: (_type: string, filter: { table: string }, callback: () => void) => {
      state.realtime.set(filter.table, callback)
      return channel
    },
    subscribe: () => channel,
  }

  return {
    supabase: {
      from,
      channel: () => channel,
      removeChannel: () => Promise.resolve(),
      rpc: () => Promise.resolve({ data: 0, error: null }),
      auth: {
        getSession: () => Promise.resolve({ data: { session: { user } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  }
})

afterEach(cleanup)

const openTab = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('app', () => {
  it('carga los datos, muestra cada pestana y recarga solo lo que cambia', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
    await waitFor(() => expect(screen.getByText(/Rol: admin/)).toBeTruthy())
    expect(screen.getAllByText('Roja').length).toBeGreaterThan(0)

    openTab('Brinca')
    openTab('Cuatrimotos')
    openTab('Finanzas')
    openTab('Combos')
    expect(screen.getByText(/Tarifa combo: Moto 15 min/).textContent).toContain('9.000')
    expect(screen.getByRole('button', { name: 'Guardar tarifa combo' })).toBeTruthy()

    state.calls.length = 0
    await act(async () => {
      state.realtime.get('atvs')?.()
      state.realtime.get('atvs')?.()
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
    expect(state.calls).toEqual(['atvs'])
  })
})
