import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getErrorMessage } from '../lib/labels'
import { createReloader } from '../lib/reloader'
import { supabase } from '../lib/supabase'
import {
  computeBrincaFinance,
  computeComboFinance,
  computeComboFinanceRows,
  computeFinance,
  fetchAtvs,
  fetchBrincaSettings,
  fetchClosedBrincaSessionsByRange,
  fetchClosedSessionsByRange,
  fetchComboSettings,
  fetchCombos,
  fetchCompletedBrincaSessionsByRange,
  fetchCompletedSessionsByRange,
  fetchMyProfile,
  fetchOpenBrincaSessions,
  fetchOpenSessions,
  fetchRecentCompletedBrincaSessions,
  fetchRecentSessions,
} from '../services/api'
import type { Atv, BrincaSession, BrincaSettings, Combo, ComboSettings, Profile, RideSession } from '../types/domain'
import type { Notify } from './useToast'

export type Scope = 'profile' | 'atvs' | 'moto' | 'brinca' | 'combos'
export type Reload = (scopes?: readonly Scope[]) => Promise<void>

const ALL_SCOPES: readonly Scope[] = ['profile', 'atvs', 'moto', 'brinca', 'combos']
const REALTIME_DEBOUNCE_MS = 300
const TABLE_SCOPES: Record<string, Scope> = {
  atvs: 'atvs',
  sessions: 'moto',
  payments: 'moto',
  brinca_sessions: 'brinca',
  brinca_settings: 'brinca',
  combos: 'combos',
  combo_settings: 'combos',
}

interface DashboardData {
  profile: Profile | null
  atvs: Atv[]
  openSessions: RideSession[]
  completedSessions: RideSession[]
  closedSessions: RideSession[]
  latestSessions: RideSession[]
  brincaSettings: BrincaSettings | null
  brincaOpenSessions: BrincaSession[]
  brincaRecentlyClosedSessions: BrincaSession[]
  brincaCompletedSessions: BrincaSession[]
  brincaClosedSessions: BrincaSession[]
  combos: Combo[]
  comboSettings: ComboSettings | null
}

const EMPTY_DATA: DashboardData = {
  profile: null,
  atvs: [],
  openSessions: [],
  completedSessions: [],
  closedSessions: [],
  latestSessions: [],
  brincaSettings: null,
  brincaOpenSessions: [],
  brincaRecentlyClosedSessions: [],
  brincaCompletedSessions: [],
  brincaClosedSessions: [],
  combos: [],
  comboSettings: null,
}

async function fetchScope(
  scope: Scope,
  userId: string,
  range: { startIso: string; endIso: string },
): Promise<Partial<DashboardData>> {
  if (scope === 'profile') {
    return { profile: await fetchMyProfile(userId) }
  }
  if (scope === 'atvs') {
    return { atvs: await fetchAtvs() }
  }
  if (scope === 'combos') {
    const [combos, comboSettings] = await Promise.all([fetchCombos(500), fetchComboSettings()])
    return { combos, comboSettings }
  }
  if (scope === 'moto') {
    const [openSessions, completedSessions, closedSessions, latestSessions] = await Promise.all([
      fetchOpenSessions(),
      fetchCompletedSessionsByRange(range.startIso, range.endIso),
      fetchClosedSessionsByRange(range.startIso, range.endIso),
      fetchRecentSessions(200),
    ])
    return { openSessions, completedSessions, closedSessions, latestSessions }
  }

  const [brincaSettings, brincaOpenSessions, brincaRecentlyClosedSessions, brincaCompletedSessions, brincaClosedSessions] =
    await Promise.all([
      fetchBrincaSettings(),
      fetchOpenBrincaSessions(),
      fetchRecentCompletedBrincaSessions(100),
      fetchCompletedBrincaSessionsByRange(range.startIso, range.endIso),
      fetchClosedBrincaSessionsByRange(range.startIso, range.endIso),
    ])
  return {
    brincaSettings,
    brincaOpenSessions,
    brincaRecentlyClosedSessions,
    brincaCompletedSessions,
    brincaClosedSessions,
  }
}

export function useDashboardData(userId: string | null, range: { startIso: string; endIso: string }, notify: Notify) {
  const [data, setData] = useState<DashboardData>(EMPTY_DATA)
  const [loading, setLoading] = useState(false)
  const [dataUserId, setDataUserId] = useState(userId)
  const rangeRef = useRef(range)
  const reloaderRef = useRef<((scopes: readonly Scope[]) => Promise<void>) | null>(null)
  const { startIso, endIso } = range

  // Al cerrar sesion o cambiar de usuario no se muestran datos del anterior.
  if (dataUserId !== userId) {
    setDataUserId(userId)
    setData(EMPTY_DATA)
    setLoading(false)
  }

  const reload = useCallback<Reload>((scopes = ALL_SCOPES) => reloaderRef.current?.(scopes) ?? Promise.resolve(), [])

  useEffect(() => {
    if (!userId) {
      return
    }

    let disposed = false
    reloaderRef.current = createReloader<Scope>(async (scopes) => {
      setLoading(true)
      try {
        const parts = await Promise.all(Array.from(scopes, (scope) => fetchScope(scope, userId, rangeRef.current)))
        if (!disposed) {
          setData((current) => Object.assign({}, current, ...parts))
        }
      } catch (error) {
        if (!disposed) {
          notify('error', getErrorMessage(error))
        }
      } finally {
        if (!disposed) {
          setLoading(false)
        }
      }
    })

    const changed = new Set<Scope>()
    let timeout: number | undefined
    let channel = supabase.channel(`cuatrigo-live-${userId}`)
    for (const [table, scope] of Object.entries(TABLE_SCOPES)) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        changed.add(scope)
        window.clearTimeout(timeout)
        timeout = window.setTimeout(() => {
          void reload(Array.from(changed))
          changed.clear()
        }, REALTIME_DEBOUNCE_MS)
      })
    }
    channel.subscribe()

    return () => {
      disposed = true
      reloaderRef.current = null
      window.clearTimeout(timeout)
      void supabase.removeChannel(channel)
    }
  }, [notify, reload, userId])

  // Debe ir despues del efecto que crea el recargador.
  useEffect(() => {
    rangeRef.current = { startIso, endIso }
    if (userId) {
      void reload()
    }
  }, [endIso, reload, startIso, userId])

  const derived = useMemo(() => {
    const { atvs, combos, completedSessions, brincaCompletedSessions } = data
    const { byAtv, total } = computeFinance(atvs, completedSessions)
    const lastClosedSessionByAtv: Record<string, RideSession> = {}
    for (const session of data.latestSessions) {
      if (session.status === 'completed' && session.ended_at && !lastClosedSessionByAtv[session.atv_id]) {
        lastClosedSessionByAtv[session.atv_id] = session
      }
    }

    return {
      lastClosedSessionByAtv,
      financeByAtv: byAtv,
      financeTotal: total,
      brincaFinanceTotal: computeBrincaFinance(brincaCompletedSessions),
      comboFinanceTotal: computeComboFinance(combos, completedSessions, brincaCompletedSessions),
      comboFinanceRows: computeComboFinanceRows(combos, data.closedSessions, data.brincaClosedSessions),
      recentSessions: data.closedSessions.slice(0, 120),
      brincaRecentSessions: data.brincaClosedSessions.slice(0, 120),
    }
  }, [data])

  return { ...data, ...derived, loading, reload }
}
