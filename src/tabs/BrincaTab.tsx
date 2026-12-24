import type { FormEvent, ReactElement } from 'react'
import { useMemo, useRef, useState } from 'react'
import {
  formatCurrencyCop,
  formatDateTime,
  formatMinutes,
  formatRemainingClock,
  formatTimeAgo,
  getRemainingMs,
} from '../lib/format'
import type { BrincaSession, BrincaSettings, PaymentMethod, PaymentStatus } from '../types/domain'
import { getErrorMessage, shortTransactionId, paymentStatusLabel, paymentMethodLabel } from '../lib/labels'
import { RECENT_FINISH_SIGNAL_MS } from './OperationsTab'

export function BrincaTab(props: {
  canEdit: boolean
  settings: BrincaSettings | null
  openSessions: BrincaSession[]
  recentlyClosedSessions: BrincaSession[]
  comboBrincaSessionIds: ReadonlySet<string>
  tickMs: number
  onUpdateSettings: (baseMinutes: number, basePriceCop: number) => Promise<void>
  onStartSession: (childName: string, durationMinutes: number, requestId: string) => Promise<string>
  onPauseSession: (sessionId: string) => Promise<void>
  onResumeSession: (sessionId: string) => Promise<void>
  onExtendSession: (sessionId: string, extraMinutes: number) => Promise<void>
  onStopSession: (sessionId: string) => Promise<void>
  onCancelSession: (sessionId: string, annulKey: string) => Promise<void>
  onSetSessionPayment: (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => Promise<void>
  onError: (message: string) => void
}): ReactElement {
  const {
    canEdit,
    settings,
    openSessions,
    recentlyClosedSessions,
    comboBrincaSessionIds,
    tickMs,
    onUpdateSettings,
    onStartSession,
    onPauseSession,
    onResumeSession,
    onExtendSession,
    onStopSession,
    onCancelSession,
    onSetSessionPayment,
    onError,
  } = props

  const [childName, setChildName] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(15)
  const [startPaymentStatus, setStartPaymentStatus] = useState<PaymentStatus>('pending')
  const [startPaymentMethod, setStartPaymentMethod] = useState<PaymentMethod>(null)
  const [baseMinutesDraft, setBaseMinutesDraft] = useState<number | null>(null)
  const [basePriceDraft, setBasePriceDraft] = useState<number | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [busySessionId, setBusySessionId] = useState<string | null>(null)
  const [startingSession, setStartingSession] = useState(false)
  const startingSessionRef = useRef(false)
  const startRequestIdRef = useRef<string | null>(null)
  const [paymentDraftBySessionId, setPaymentDraftBySessionId] = useState<
    Record<string, { status: PaymentStatus; method: PaymentMethod }>
  >({})
  const visibleRecentlyClosedSessions = useMemo(() => {
    return recentlyClosedSessions.filter((session) => {
      if (!session.ended_at) {
        return false
      }

      const endedAtMs = new Date(session.ended_at).getTime()
      const elapsedMs = tickMs - endedAtMs
      return Number.isFinite(endedAtMs) && elapsedMs >= 0 && elapsedMs <= RECENT_FINISH_SIGNAL_MS
    })
  }, [recentlyClosedSessions, tickMs])

  function getPaymentDraft(session: BrincaSession): { status: PaymentStatus; method: PaymentMethod } {
    return paymentDraftBySessionId[session.id] ?? { status: session.payment_status, method: session.payment_method }
  }

  async function handleSaveSettings(): Promise<void> {
    if (!canEdit) {
      onError('Solo admin puede actualizar tarifa de Brinca.')
      return
    }

    setSavingSettings(true)
    try {
      const nextBaseMinutes = Math.max(1, Math.floor(baseMinutesDraft ?? settings?.base_minutes ?? 15))
      const nextBasePrice = Math.max(5000, Math.floor(basePriceDraft ?? settings?.base_price_cop ?? 5000))
      await onUpdateSettings(nextBaseMinutes, nextBasePrice)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleStartSession(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (startingSessionRef.current) {
      return
    }

    const name = childName.trim()
    if (!name) {
      onError('Debes escribir el nombre del nino.')
      return
    }

    const fallback = settings?.base_minutes ?? 15
    const duration = Math.max(1, Math.floor(durationMinutes || fallback))
    if (startPaymentStatus === 'paid' && !startPaymentMethod) {
      onError('Si el pago inicial es Pagado, debes elegir Efectivo o Nequi.')
      return
    }

    const requestId = startRequestIdRef.current ?? window.crypto.randomUUID()
    startRequestIdRef.current = requestId
    startingSessionRef.current = true
    setStartingSession(true)
    try {
      const sessionId = await onStartSession(name, duration, requestId)
      startRequestIdRef.current = null
      setChildName('')
      try {
        await onSetSessionPayment(sessionId, startPaymentStatus, startPaymentStatus === 'paid' ? startPaymentMethod : null)
      } catch (error) {
        onError(`La sesion inicio, pero no se pudo actualizar el pago: ${getErrorMessage(error)}`)
      }
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      startingSessionRef.current = false
      setStartingSession(false)
    }
  }

  async function handleStopSession(sessionId: string): Promise<void> {
    const confirmed = window.confirm('Seguro que deseas detener esta sesion de Brinca? Se cerrara y quedara cobrada.')
    if (!confirmed) {
      return
    }

    setBusySessionId(sessionId)
    try {
      await onStopSession(sessionId)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  async function handlePauseSession(sessionId: string): Promise<void> {
    setBusySessionId(sessionId)
    try {
      await onPauseSession(sessionId)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  async function handleResumeSession(sessionId: string): Promise<void> {
    setBusySessionId(sessionId)
    try {
      await onResumeSession(sessionId)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  async function handleExtendSession(sessionId: string): Promise<void> {
    const value = window.prompt('Cuantos minutos adicionales para esta sesion de Brinca?', '5')
    if (!value) {
      return
    }

    const extraMinutes = Number(value)
    if (!Number.isFinite(extraMinutes) || extraMinutes <= 0) {
      onError('Debes ingresar minutos validos.')
      return
    }

    const confirmed = window.confirm(`Confirmas agregar ${Math.floor(extraMinutes)} minutos a esta sesion?`)
    if (!confirmed) {
      return
    }

    setBusySessionId(sessionId)
    try {
      await onExtendSession(sessionId, Math.floor(extraMinutes))
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  async function handleCancelSession(sessionId: string): Promise<void> {
    const annulKey = window.prompt('Ingresa la clave de anulacion para esta sesion de Brinca')
    if (!annulKey) {
      return
    }

    const confirmed = window.confirm('Confirmas anular esta sesion? No se cobrara en finanzas.')
    if (!confirmed) {
      return
    }

    setBusySessionId(sessionId)
    try {
      await onCancelSession(sessionId, annulKey)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  async function handleSaveSessionPayment(session: BrincaSession): Promise<void> {
    const draft = getPaymentDraft(session)
    if (draft.status === 'paid' && !draft.method) {
      onError('Para marcar pagado debes elegir Efectivo o Nequi.')
      return
    }

    setBusySessionId(session.id)
    try {
      await onSetSessionPayment(session.id, draft.status, draft.status === 'paid' ? draft.method : null)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusySessionId(null)
    }
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Operacion Brinca</h2>
        <p className="muted">Sesiones por nino para cama elastica, con cobro automatico por tiempo.</p>
      </header>

      <div className="brinca-hero">
        <div className="atv-image-wrap brinca-image-wrap">
          <img
            src="/brinca-trampolin.webp"
            alt="Trampolin de cama elastica para sesiones de Brinca"
            className="atv-image brinca-image"
            loading="lazy"
          />
        </div>
        <div className="brinca-rate-card">
          <h3>Tarifa Brinca</h3>
          <p className="meta">
            Base actual: {formatMinutes(settings?.base_minutes ?? 15)} = {formatCurrencyCop(settings?.base_price_cop ?? 5000)}
          </p>
          <div className="button-row">
            <label>
              Base minutos
              <input
                type="number"
                min={1}
                value={baseMinutesDraft ?? settings?.base_minutes ?? 15}
                disabled={!canEdit}
                onChange={(event) => setBaseMinutesDraft(Number(event.target.value))}
              />
            </label>
            <label>
              Base precio (COP)
              <input
                type="number"
                min={5000}
                value={basePriceDraft ?? settings?.base_price_cop ?? 5000}
                disabled={!canEdit}
                onChange={(event) => setBasePriceDraft(Number(event.target.value))}
              />
            </label>
            <button type="button" className="secondary" disabled={!canEdit || savingSettings} onClick={() => void handleSaveSettings()}>
              {savingSettings ? 'Guardando...' : 'Guardar tarifa'}
            </button>
          </div>
        </div>
      </div>

      <form className="inline-form brinca-start-form" onSubmit={handleStartSession}>
        <label>
          Nombre del nino
          <input
            required
            value={childName}
            onChange={(event) => setChildName(event.target.value)}
            placeholder="Ej: Samuel"
          />
        </label>
        <label>
          Duracion (minutos)
          <input
            type="number"
            min={1}
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(Number(event.target.value))}
          />
        </label>
        <label>
          Estado pago inicial
          <select
            value={startPaymentStatus}
            onChange={(event) => {
              const status = event.target.value as PaymentStatus
              setStartPaymentStatus(status)
              if (status === 'pending') {
                setStartPaymentMethod(null)
              }
            }}
          >
            <option value="pending">Pendiente</option>
            <option value="paid">Pagado</option>
          </select>
        </label>
        <label>
          Medio pago
          <select
            value={startPaymentMethod ?? ''}
            disabled={startPaymentStatus !== 'paid' || startingSession}
            onChange={(event) => {
              const value = event.target.value as 'cash' | 'nequi' | ''
              setStartPaymentMethod(value ? value : null)
            }}
          >
            <option value="">Seleccionar</option>
            <option value="cash">Efectivo</option>
            <option value="nequi">Nequi</option>
          </select>
        </label>
        <button type="submit" disabled={startingSession}>
          {startingSession ? 'Iniciando...' : 'Iniciar sesion Brinca'}
        </button>
      </form>

      <div className="card-grid">
        {openSessions.length === 0 ? (
          <article className="atv-card">
            <p className="meta">No hay sesiones de Brinca abiertas.</p>
          </article>
        ) : (
          openSessions.map((session) => {
            const isComboSession = comboBrincaSessionIds.has(session.id)
            const nowForSession =
              session.status === 'paused'
                ? new Date(session.paused_at ?? session.updated_at).getTime()
                : tickMs
            const remainingMs = getRemainingMs(session.target_end_at, nowForSession)
            const isExpired = remainingMs <= 0
            const isPaused = session.status === 'paused'
            const isRunning = session.status === 'active'

            return (
              <article key={session.id} className={`atv-card ${isExpired ? 'expired' : ''}`}>
                <header>
                  <h3>{session.child_name}</h3>
                  <span className={`badge ${isPaused ? 'paused' : isRunning ? 'busy' : 'inactive'}`}>
                    {isPaused ? 'Pausada' : isRunning ? 'En uso' : 'Cerrando...'}
                  </span>
                </header>

                <p className="meta">ID transaccion: {shortTransactionId(session.id)}</p>
                <p className="meta">Inicio: {formatDateTime(session.started_at)}</p>
                <p className="meta">Fin objetivo: {formatDateTime(session.target_end_at)}</p>
                <p className="meta">
                  Tarifa aplicada: {formatMinutes(session.base_minutes)} = {formatCurrencyCop(session.base_price_cop)}
                </p>
                <p className={`clock ${isExpired ? 'danger-text' : ''}`}>
                  {isExpired ? 'Vencido' : isPaused ? 'Tiempo restante (pausado)' : 'Tiempo restante'}:{' '}
                  {formatRemainingClock(remainingMs)}
                </p>
                <p className="meta">
                  Pago: {paymentStatusLabel(session.payment_status)} | Medio: {paymentMethodLabel(session.payment_method)}
                </p>
                {!isExpired ? (
                  <div className="button-row">
                    {(() => {
                      const paymentDraft = getPaymentDraft(session)
                      return (
                        <>
                          <label>
                            Estado pago
                            <select
                              value={paymentDraft.status}
                              onChange={(event) => {
                                const status = event.target.value as PaymentStatus
                                setPaymentDraftBySessionId((current) => ({
                                  ...current,
                                  [session.id]: {
                                    status,
                                    method: status === 'pending' ? null : current[session.id]?.method ?? session.payment_method ?? 'cash',
                                  },
                                }))
                              }}
                            >
                              <option value="pending">Pendiente</option>
                              <option value="paid">Pagado</option>
                            </select>
                          </label>
                          <label>
                            Medio pago
                            <select
                              value={paymentDraft.method ?? ''}
                              disabled={paymentDraft.status !== 'paid' || busySessionId === session.id}
                              onChange={(event) => {
                                const value = event.target.value as 'cash' | 'nequi' | ''
                                setPaymentDraftBySessionId((current) => ({
                                  ...current,
                                  [session.id]: {
                                    status: paymentDraft.status,
                                    method: value ? value : null,
                                  },
                                }))
                              }}
                            >
                              <option value="">Seleccionar</option>
                              <option value="cash">Efectivo</option>
                              <option value="nequi">Nequi</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            className="secondary"
                            disabled={busySessionId === session.id || (paymentDraft.status === 'paid' && !paymentDraft.method)}
                            onClick={() => void handleSaveSessionPayment(session)}
                          >
                            Guardar pago
                          </button>
                        </>
                      )
                    })()}
                  </div>
                ) : null}
                {isComboSession ? <p className="meta">Sesion de combo: no permite agregar tiempo.</p> : null}

                <div className="button-row">
                  {isRunning ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busySessionId === session.id || isExpired}
                      onClick={() => void handlePauseSession(session.id)}
                    >
                      Pausar
                    </button>
                  ) : null}
                  {isPaused ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busySessionId === session.id || isExpired}
                      onClick={() => void handleResumeSession(session.id)}
                    >
                      Reanudar
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="secondary"
                    disabled={busySessionId === session.id || isExpired || isComboSession}
                    onClick={() => void handleExtendSession(session.id)}
                  >
                    + Minutos
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busySessionId === session.id || isExpired}
                    onClick={() => void handleStopSession(session.id)}
                  >
                    Detener
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busySessionId === session.id || isExpired}
                    onClick={() => void handleCancelSession(session.id)}
                  >
                    Anular
                  </button>
                </div>
              </article>
            )
          })
        )}
      </div>

      {visibleRecentlyClosedSessions.length > 0 ? (
        <>
          <header className="recent-section-header">
            <h3>Brinca recien cerradas</h3>
            <p className="muted">Se mantienen visibles durante 15 minutos para consulta rapida.</p>
          </header>
          <div className="card-grid">
            {visibleRecentlyClosedSessions.map((session) => (
              <article key={session.id} className="atv-card recent-finished">
                <header>
                  <h3>{session.child_name}</h3>
                  <span className="badge finished">Finalizada</span>
                </header>
                <p className="meta">ID transaccion: {shortTransactionId(session.id)}</p>
                <p className="meta">Inicio: {formatDateTime(session.started_at)}</p>
                <p className="meta">
                  Termino {formatTimeAgo(session.ended_at ?? session.target_end_at, tickMs)} (
                  {formatDateTime(session.ended_at)})
                </p>
                <p className="meta">
                  Tiempo cobrado: {formatMinutes(session.minutes_billed ?? 0)} | Valor:{' '}
                  {formatCurrencyCop(session.amount_cop ?? 0)}
                </p>
                <p className="meta">
                  Pago: {paymentStatusLabel(session.payment_status)} | Medio: {paymentMethodLabel(session.payment_method)}
                </p>
                {comboBrincaSessionIds.has(session.id) ? <p className="meta">Sesion perteneciente a combo.</p> : null}
                <p className="recent-finish-indicator">Tiempo finalizado recientemente</p>
              </article>
            ))}
          </div>
        </>
      ) : null}

    </section>
  )
}
