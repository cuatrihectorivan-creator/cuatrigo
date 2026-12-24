import { useCallback, useEffect, useRef, useState } from 'react'
import { armExpirySound, maybeNotifyExpiry, playExpirySound, triggerExpiryVibration } from '../lib/alerts'
import { getRemainingMs } from '../lib/format'
import { getErrorMessage } from '../lib/labels'
import { refreshExpiredBrincaSessions, refreshExpiredSessions } from '../services/api'
import type { Atv, BrincaSession, RideSession } from '../types/domain'
import type { Reload } from './useDashboardData'
import type { Notify } from './useToast'

export function useExpiryAlerts(input: {
  atvs: Atv[]
  openSessions: RideSession[]
  brincaOpenSessions: BrincaSession[]
  tickMs: number
  notify: Notify
  reload: Reload
}) {
  const { atvs, openSessions, brincaOpenSessions, tickMs, notify, reload } = input
  const [soundArmed, setSoundArmed] = useState(false)
  const [soundActivating, setSoundActivating] = useState(false)
  const notifiedExpiryRef = useRef<Set<string>>(new Set())
  const notifiedBrincaExpiryRef = useRef<Set<string>>(new Set())
  const autoClosingRef = useRef<Set<string>>(new Set())
  const autoClosingBrincaRef = useRef<Set<string>>(new Set())
  const warnedSoundRef = useRef(false)
  const vibrationSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

  const triggerAlarmFeedback = useCallback(() => {
    const vibrated = triggerExpiryVibration()

    if (!soundArmed) {
      if (!warnedSoundRef.current) {
        warnedSoundRef.current = true
        window.setTimeout(() => {
          notify(
            'error',
            vibrated
              ? 'Sonido no activado. Pulsa "Activar sonido" para alerta completa.'
              : 'Sonido no activado y vibracion no disponible. Pulsa "Activar sonido".',
          )
        }, 0)
      }
      return
    }

    void playExpirySound().catch(() => {
      if (!warnedSoundRef.current) {
        warnedSoundRef.current = true
        window.setTimeout(() => {
          notify('error', 'No se pudo reproducir el sonido de alerta en este navegador.')
        }, 0)
      }
    })
  }, [notify, soundArmed])

  useEffect(() => {
    const justExpiredAtvNames: string[] = []

    for (const session of openSessions) {
      if (session.status !== 'active') {
        continue
      }
      const remainingMs = getRemainingMs(session.target_end_at, tickMs)
      if (remainingMs > 0 || notifiedExpiryRef.current.has(session.id)) {
        continue
      }

      const atvName = atvs.find((atv) => atv.id === session.atv_id)?.name ?? 'cuatrimoto'
      notifiedExpiryRef.current.add(session.id)
      justExpiredAtvNames.push(atvName)
      void maybeNotifyExpiry(`La cuatrimoto ${atvName} ya supero su tiempo de uso.`)
    }

    if (justExpiredAtvNames.length > 0) {
      const label =
        justExpiredAtvNames.length === 1
          ? `Tiempo finalizado: ${justExpiredAtvNames[0]}.`
          : `Tiempo finalizado en ${justExpiredAtvNames.length} cuatrimotos.`
      window.setTimeout(() => {
        notify('error', label)
      }, 0)
      triggerAlarmFeedback()
    }
  }, [openSessions, atvs, tickMs, notify, triggerAlarmFeedback])

  useEffect(() => {
    const justExpiredKids: string[] = []

    for (const session of brincaOpenSessions) {
      if (session.status !== 'active') {
        continue
      }
      const remainingMs = getRemainingMs(session.target_end_at, tickMs)
      if (remainingMs > 0 || notifiedBrincaExpiryRef.current.has(session.id)) {
        continue
      }

      notifiedBrincaExpiryRef.current.add(session.id)
      justExpiredKids.push(session.child_name)
      void maybeNotifyExpiry(`La sesion de ${session.child_name} en Brinca finalizo.`)
    }

    if (justExpiredKids.length > 0) {
      const label =
        justExpiredKids.length === 1
          ? `Brinca finalizado: ${justExpiredKids[0]}.`
          : `Brinca finalizado en ${justExpiredKids.length} sesiones de ninos.`
      window.setTimeout(() => {
        notify('error', label)
      }, 0)
      triggerAlarmFeedback()
    }
  }, [brincaOpenSessions, tickMs, notify, triggerAlarmFeedback])

  useEffect(() => {
    const sessionsToClose = openSessions.filter(
      (session) =>
        session.status === 'active' &&
        getRemainingMs(session.target_end_at, tickMs) <= 0 &&
        !autoClosingRef.current.has(session.id),
    )

    if (sessionsToClose.length === 0) {
      return
    }

    for (const session of sessionsToClose) {
      autoClosingRef.current.add(session.id)
    }

    void (async () => {
      try {
        await refreshExpiredSessions()
        await reload(['moto', 'combos'])
      } catch (error) {
        notify('error', `No se pudo cerrar una sesion vencida automaticamente: ${getErrorMessage(error)}`)
      } finally {
        for (const session of sessionsToClose) {
          autoClosingRef.current.delete(session.id)
        }
      }
    })()
  }, [reload, notify, openSessions, tickMs])

  useEffect(() => {
    const sessionsToClose = brincaOpenSessions.filter(
      (session) =>
        session.status === 'active' &&
        getRemainingMs(session.target_end_at, tickMs) <= 0 &&
        !autoClosingBrincaRef.current.has(session.id),
    )

    if (sessionsToClose.length === 0) {
      return
    }

    for (const session of sessionsToClose) {
      autoClosingBrincaRef.current.add(session.id)
    }

    void (async () => {
      try {
        await refreshExpiredBrincaSessions()
        await reload(['brinca', 'combos'])
      } catch (error) {
        notify('error', `No se pudo cerrar una sesion de Brinca vencida automaticamente: ${getErrorMessage(error)}`)
      } finally {
        for (const session of sessionsToClose) {
          autoClosingBrincaRef.current.delete(session.id)
        }
      }
    })()
  }, [brincaOpenSessions, reload, notify, tickMs])

  const handleActivateSound = useCallback(async () => {
    setSoundActivating(true)
    try {
      const ready = await armExpirySound()
      if (!ready) {
        notify('error', 'No se pudo activar el sonido en este navegador.')
        return
      }

      setSoundArmed(true)
      warnedSoundRef.current = false
      notify(
        'success',
        vibrationSupported
          ? 'Sonido activado. Vibracion lista como respaldo.'
          : 'Sonido activado. Vibracion no disponible en este dispositivo.',
      )
    } catch {
      notify('error', 'No se pudo activar el sonido en este navegador.')
    } finally {
      setSoundActivating(false)
    }
  }, [notify, vibrationSupported])

  return { soundArmed, soundActivating, handleActivateSound }
}
