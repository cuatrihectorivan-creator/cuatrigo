import { useCallback } from 'react'
import {
  cancelBrincaSession,
  cancelCombo,
  cancelSession,
  createAtv,
  createCombo,
  deleteAtv,
  extendBrincaSession,
  extendSession,
  pauseBrincaSession,
  pauseSession,
  restartSession,
  resumeBrincaSession,
  resumeSession,
  setBrincaPayment,
  setComboPayment,
  setSessionPayment,
  startBrincaSession,
  startComboBrincaLeg,
  startComboMotoLeg,
  startSession,
  stopBrincaSession,
  stopSession,
  toggleAtvActive,
  updateAtvRates,
  updateBrincaSettings,
  updateComboSettings,
} from '../services/api'
import type { ComboSettings, ComboStartMode, PaymentMethod, PaymentStatus } from '../types/domain'
import type { Reload } from './useDashboardData'
import type { Notify } from './useToast'

export function useActions(reload: Reload, notify: Notify) {
  const handleAddAtv = useCallback(
    async (input: { name: string; colorHex?: string; baseMinutes: number; basePriceCop: number }) => {
      await createAtv(input)
      notify('success', 'Cuatrimoto creada')
      await reload(['atvs'])
    },
    [reload, notify],
  )

  const handleUpdateRates = useCallback(
    async (atvId: string, input: { baseMinutes: number; basePriceCop: number; colorHex?: string }) => {
      await updateAtvRates(atvId, input)
      notify('success', 'Tarifa actualizada')
      await reload(['atvs'])
    },
    [reload, notify],
  )

  const handleToggleActive = useCallback(
    async (atvId: string, active: boolean) => {
      await toggleAtvActive(atvId, active)
      notify('success', active ? 'Cuatrimoto habilitada' : 'Cuatrimoto deshabilitada')
      await reload(['atvs'])
    },
    [reload, notify],
  )

  const handleDeleteAtv = useCallback(
    async (atvId: string) => {
      await deleteAtv(atvId)
      notify('success', 'Cuatrimoto eliminada')
      await reload(['atvs', 'moto'])
    },
    [reload, notify],
  )

  const handleStartSession = useCallback(
    async (atvId: string, durationMinutes: number) => {
      const sessionId = await startSession(atvId, durationMinutes)
      notify('success', 'Tiempo iniciado')
      await reload(['moto'])
      return sessionId
    },
    [reload, notify],
  )

  const handleStopSession = useCallback(
    async (sessionId: string) => {
      await stopSession(sessionId)
      notify('success', 'Sesion cerrada')
      await reload(['moto', 'combos'])
    },
    [reload, notify],
  )

  const handleSetSessionPayment = useCallback(
    async (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => {
      await setSessionPayment(sessionId, paymentStatus, paymentMethod)
      notify('success', 'Pago de moto actualizado')
      await reload(['moto'])
    },
    [reload, notify],
  )

  const handleCancelSession = useCallback(
    async (sessionId: string, annulKey: string) => {
      await cancelSession(sessionId, annulKey)
      notify('success', 'Sesion anulada')
      await reload(['moto', 'combos'])
    },
    [reload, notify],
  )

  const handlePauseSession = useCallback(
    async (sessionId: string) => {
      await pauseSession(sessionId)
      notify('success', 'Sesion pausada')
      await reload(['moto'])
    },
    [reload, notify],
  )

  const handleResumeSession = useCallback(
    async (sessionId: string) => {
      await resumeSession(sessionId)
      notify('success', 'Sesion reanudada')
      await reload(['moto'])
    },
    [reload, notify],
  )

  const handleRestartSession = useCallback(
    async (sessionId: string, durationMinutes: number) => {
      await restartSession(sessionId, durationMinutes)
      notify('success', 'Tiempo reiniciado')
      await reload(['moto'])
    },
    [reload, notify],
  )

  const handleExtendSession = useCallback(
    async (sessionId: string, extraMinutes: number) => {
      await extendSession(sessionId, extraMinutes)
      notify('success', 'Tiempo extendido')
      await reload(['moto'])
    },
    [reload, notify],
  )

  const handleUpdateBrincaSettings = useCallback(
    async (baseMinutes: number, basePriceCop: number) => {
      await updateBrincaSettings({ baseMinutes, basePriceCop })
      notify('success', 'Tarifa de Brinca actualizada')
      await reload(['brinca'])
    },
    [reload, notify],
  )

  const handleStartBrincaSession = useCallback(
    async (childName: string, durationMinutes: number, requestId: string) => {
      const sessionId = await startBrincaSession({ childName, durationMinutes, requestId })
      notify('success', 'Sesion de Brinca iniciada')
      await reload(['brinca'])
      return sessionId
    },
    [reload, notify],
  )

  const handlePauseBrincaSession = useCallback(
    async (sessionId: string) => {
      await pauseBrincaSession(sessionId)
      notify('success', 'Sesion de Brinca pausada')
      await reload(['brinca'])
    },
    [reload, notify],
  )

  const handleResumeBrincaSession = useCallback(
    async (sessionId: string) => {
      await resumeBrincaSession(sessionId)
      notify('success', 'Sesion de Brinca reanudada')
      await reload(['brinca'])
    },
    [reload, notify],
  )

  const handleExtendBrincaSession = useCallback(
    async (sessionId: string, extraMinutes: number) => {
      await extendBrincaSession(sessionId, extraMinutes)
      notify('success', 'Tiempo de Brinca extendido')
      await reload(['brinca'])
    },
    [reload, notify],
  )

  const handleStopBrincaSession = useCallback(
    async (sessionId: string) => {
      await stopBrincaSession(sessionId)
      notify('success', 'Sesion de Brinca cerrada')
      await reload(['brinca', 'combos'])
    },
    [reload, notify],
  )

  const handleSetBrincaPayment = useCallback(
    async (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => {
      await setBrincaPayment(sessionId, paymentStatus, paymentMethod)
      notify('success', 'Pago de Brinca actualizado')
      await reload(['brinca'])
    },
    [reload, notify],
  )

  const handleCancelBrincaSession = useCallback(
    async (sessionId: string, annulKey: string) => {
      await cancelBrincaSession(sessionId, annulKey)
      notify('success', 'Sesion de Brinca anulada')
      await reload(['brinca', 'combos'])
    },
    [reload, notify],
  )

  const handleUpdateComboSettings = useCallback(
    async (input: ComboSettings) => {
      await updateComboSettings(input)
      notify('success', 'Tarifa de combos actualizada')
      await reload(['combos'])
    },
    [reload, notify],
  )

  const handleCreateCombo = useCallback(
    async (input: {
      childName: string
      startMode: ComboStartMode
      motoDurationMinutes: number
      brincaDurationMinutes: number
      atvId?: string | null
    }) => {
      await createCombo(input)
      notify('success', 'Combo creado')
      await reload(['combos'])
    },
    [reload, notify],
  )

  const handleStartComboMotoLeg = useCallback(
    async (comboId: string, atvId?: string | null) => {
      await startComboMotoLeg(comboId, atvId)
      notify('success', 'Sesion de moto iniciada para el combo')
      await reload(['moto', 'combos'])
    },
    [reload, notify],
  )

  const handleStartComboBrincaLeg = useCallback(
    async (comboId: string) => {
      await startComboBrincaLeg(comboId)
      notify('success', 'Sesion de Brinca iniciada para el combo')
      await reload(['brinca', 'combos'])
    },
    [reload, notify],
  )

  const handleSetComboPayment = useCallback(
    async (comboId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => {
      await setComboPayment(comboId, paymentStatus, paymentMethod)
      notify('success', 'Pago de combo actualizado')
      await reload(['moto', 'brinca', 'combos'])
    },
    [reload, notify],
  )

  const handleCancelCombo = useCallback(
    async (comboId: string, annulKey: string) => {
      await cancelCombo(comboId, annulKey)
      notify('success', 'Combo cancelado')
      await reload(['moto', 'brinca', 'combos'])
    },
    [reload, notify],
  )

  return {
    handleAddAtv,
    handleUpdateRates,
    handleToggleActive,
    handleDeleteAtv,
    handleStartSession,
    handleStopSession,
    handleSetSessionPayment,
    handleCancelSession,
    handlePauseSession,
    handleResumeSession,
    handleRestartSession,
    handleExtendSession,
    handleUpdateBrincaSettings,
    handleStartBrincaSession,
    handlePauseBrincaSession,
    handleResumeBrincaSession,
    handleExtendBrincaSession,
    handleStopBrincaSession,
    handleSetBrincaPayment,
    handleCancelBrincaSession,
    handleUpdateComboSettings,
    handleCreateCombo,
    handleStartComboMotoLeg,
    handleStartComboBrincaLeg,
    handleSetComboPayment,
    handleCancelCombo,
  }
}
