import type { ReactElement } from 'react'
import { useState } from 'react'
import {
  formatCurrencyCop,
  formatDateTime,
  formatMinutes,
  formatRemainingClock,
  formatTimeAgo,
  getRemainingMs,
} from '../lib/format'
import type { Atv, PaymentMethod, PaymentStatus, RideSession } from '../types/domain'
import { getErrorMessage, shortTransactionId, paymentStatusLabel, paymentMethodLabel } from '../lib/labels'

export const RECENT_FINISH_SIGNAL_MS = 15 * 60 * 1000

export function OperationsTab(props: {
  atvs: Atv[]
  lastClosedSessionByAtv: Record<string, RideSession>
  openSessionByAtv: Map<string, RideSession>
  comboMotoSessionIds: ReadonlySet<string>
  tickMs: number
  onStartSession: (atvId: string, durationMinutes: number) => Promise<string>
  onStopSession: (sessionId: string) => Promise<void>
  onPauseSession: (sessionId: string) => Promise<void>
  onResumeSession: (sessionId: string) => Promise<void>
  onRestartSession: (sessionId: string, durationMinutes: number) => Promise<void>
  onExtendSession: (sessionId: string, extraMinutes: number) => Promise<void>
  onCancelSession: (sessionId: string, annulKey: string) => Promise<void>
  onSetSessionPayment: (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => Promise<void>
  onError: (message: string) => void
}): ReactElement {
  const {
    atvs,
    lastClosedSessionByAtv,
    openSessionByAtv,
    comboMotoSessionIds,
    tickMs,
    onStartSession,
    onStopSession,
    onPauseSession,
    onResumeSession,
    onRestartSession,
    onExtendSession,
    onCancelSession,
    onSetSessionPayment,
    onError,
  } = props
  const [startingFor, setStartingFor] = useState<string | null>(null)
  const [durationByAtv, setDurationByAtv] = useState<Record<string, number>>({})
  const [startPaymentByAtv, setStartPaymentByAtv] = useState<
    Record<string, { status: PaymentStatus; method: PaymentMethod }>
  >({})
  const [paymentDraftBySessionId, setPaymentDraftBySessionId] = useState<
    Record<string, { status: PaymentStatus; method: PaymentMethod }>
  >({})

  function getStartPaymentDraft(atvId: string): { status: PaymentStatus; method: PaymentMethod } {
    return startPaymentByAtv[atvId] ?? { status: 'pending', method: null }
  }

  function getSessionPaymentDraft(session: RideSession): { status: PaymentStatus; method: PaymentMethod } {
    return paymentDraftBySessionId[session.id] ?? { status: session.payment_status, method: session.payment_method }
  }

  async function handleStart(atv: Atv): Promise<void> {
    const duration = Math.max(1, Math.floor(durationByAtv[atv.id] ?? atv.base_minutes))
    const paymentDraft = getStartPaymentDraft(atv.id)
    const paymentMethod = paymentDraft.status === 'paid' ? paymentDraft.method : null
    if (paymentDraft.status === 'paid' && !paymentMethod) {
      return
    }

    setStartingFor(atv.id)
    try {
      const sessionId = await onStartSession(atv.id, duration)
      await onSetSessionPayment(sessionId, paymentDraft.status, paymentMethod)
    } finally {
      setStartingFor(null)
    }
  }

  async function handleStop(sessionId: string): Promise<void> {
    const confirmed = window.confirm('Seguro que deseas detener esta sesion? Se cerrara y quedara cobrada.')
    if (!confirmed) {
      return
    }

    setStartingFor(sessionId)
    try {
      await onStopSession(sessionId)
    } finally {
      setStartingFor(null)
    }
  }

  async function handlePause(sessionId: string): Promise<void> {
    setStartingFor(sessionId)
    try {
      await onPauseSession(sessionId)
    } finally {
      setStartingFor(null)
    }
  }

  async function handleResume(sessionId: string): Promise<void> {
    setStartingFor(sessionId)
    try {
      await onResumeSession(sessionId)
    } finally {
      setStartingFor(null)
    }
  }

  async function handleExtend(sessionId: string): Promise<void> {
    const value = window.prompt('Cuantos minutos adicionales?', '5')
    if (!value) {
      return
    }

    const extraMinutes = Number(value)
    if (!Number.isFinite(extraMinutes) || extraMinutes <= 0) {
      return
    }

    const confirmed = window.confirm(`Confirmas agregar ${Math.floor(extraMinutes)} minutos a esta sesion?`)
    if (!confirmed) {
      return
    }

    setStartingFor(sessionId)
    try {
      await onExtendSession(sessionId, Math.floor(extraMinutes))
    } finally {
      setStartingFor(null)
    }
  }

  async function handleRestart(sessionId: string, defaultMinutes: number): Promise<void> {
    const value = window.prompt('Reiniciar con cuantos minutos?', String(defaultMinutes))
    if (!value) {
      return
    }

    const durationMinutes = Number(value)
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
      return
    }

    setStartingFor(sessionId)
    try {
      await onRestartSession(sessionId, Math.floor(durationMinutes))
    } finally {
      setStartingFor(null)
    }
  }

  async function handleCancel(sessionId: string): Promise<void> {
    const annulKey = window.prompt('Ingresa la clave de anulacion para esta sesion')
    if (!annulKey) {
      return
    }

    const confirmed = window.confirm('Confirmas anular esta sesion? No se cobrara en finanzas.')
    if (!confirmed) {
      return
    }

    setStartingFor(sessionId)
    try {
      await onCancelSession(sessionId, annulKey)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setStartingFor(null)
    }
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Operacion y tiempo de uso</h2>
        <p className="muted">El contador se calcula con hora de servidor para no depender del celular.</p>
      </header>

      <div className="card-grid">
        {atvs.map((atv) => {
          const openSession = openSessionByAtv.get(atv.id)
          const isComboSession = openSession ? comboMotoSessionIds.has(openSession.id) : false
          const lastClosedSession = lastClosedSessionByAtv[atv.id]
          const atvColor = atv.color_hex ?? '#3b82f6'
          const lastClosedEndedMs = lastClosedSession?.ended_at ? new Date(lastClosedSession.ended_at).getTime() : null
          const nowForSession =
            openSession?.status === 'paused'
              ? new Date(openSession.paused_at ?? openSession.updated_at).getTime()
              : tickMs
          const remainingMs = openSession ? getRemainingMs(openSession.target_end_at, nowForSession) : 0
          const isExpired = Boolean(openSession && remainingMs <= 0)
          const isRunning = openSession?.status === 'active'
          const isPaused = openSession?.status === 'paused'
          const isRecentlyFinished = Boolean(
            !openSession && lastClosedEndedMs !== null && tickMs - lastClosedEndedMs <= RECENT_FINISH_SIGNAL_MS,
          )
          const hasRecentFinishSignal = isExpired || isRecentlyFinished

          const availabilityLabel = !atv.active
            ? 'Fuera de servicio'
            : isRunning
              ? 'En uso'
              : isPaused
                ? 'Pausada'
                : 'Disponible'

          const availabilityClass = !atv.active
            ? 'inactive'
            : isRunning
              ? 'busy'
              : isPaused
                ? 'paused'
                : 'ok'

          return (
            <article key={atv.id} className={`atv-card ${isExpired ? 'expired' : ''} ${hasRecentFinishSignal ? 'recent-finished' : ''}`}>
              <header>
                <h3>{atv.name}</h3>
                <span className={`badge ${availabilityClass}`}>{availabilityLabel}</span>
              </header>

              <div className="atv-image-wrap" style={{ boxShadow: `inset 0 0 0 1px ${atvColor}4a, 0 14px 28px ${atvColor}2e` }}>
                <img src="/atv-kid-blue.webp" alt={`Cuatrimoto infantil de referencia para ${atv.name}`} className="atv-image" loading="lazy" />
                <span className="atv-image-shade" style={{ backgroundColor: atvColor }} aria-hidden="true" />
                <span className="atv-image-tint" style={{ backgroundColor: atvColor }} aria-hidden="true" />
              </div>

              <p className="meta">
                Color: <span className="color-chip" style={{ backgroundColor: atvColor }} aria-hidden="true" /> {atvColor.toUpperCase()}
              </p>
              <p className="meta">
                Tarifa base: {formatMinutes(atv.base_minutes)} = {formatCurrencyCop(atv.base_price_cop)}
              </p>

              {openSession ? (
                <>
                  <p className="meta">ID transaccion: {shortTransactionId(openSession.id)}</p>
                  <p className="meta">Inicio: {formatDateTime(openSession.started_at)}</p>
                  <p className="meta">Fin objetivo: {formatDateTime(openSession.target_end_at)}</p>
                  {isPaused ? <p className="meta">Pausa desde: {formatDateTime(openSession.paused_at)}</p> : null}
                  <p className={`clock ${isExpired ? 'danger-text' : ''}`}>
                    {isExpired ? 'Vencido' : isPaused ? 'Tiempo restante (pausado)' : 'Tiempo restante'}:{' '}
                    {formatRemainingClock(remainingMs)}
                  </p>
                  <p className="meta">
                    Pago: {paymentStatusLabel(openSession.payment_status)} | Medio: {paymentMethodLabel(openSession.payment_method)}
                  </p>
                  {!isExpired ? (
                    <div className="button-row">
                      {(() => {
                        const paymentDraft = getSessionPaymentDraft(openSession)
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
                                    [openSession.id]: {
                                      status,
                                      method:
                                        status === 'pending'
                                          ? null
                                          : current[openSession.id]?.method ?? openSession.payment_method ?? 'cash',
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
                                disabled={paymentDraft.status !== 'paid' || startingFor === openSession.id}
                                onChange={(event) => {
                                  const value = event.target.value as 'cash' | 'nequi' | ''
                                  setPaymentDraftBySessionId((current) => ({
                                    ...current,
                                    [openSession.id]: {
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
                              disabled={
                                startingFor === openSession.id ||
                                (paymentDraft.status === 'paid' && !paymentDraft.method)
                              }
                              onClick={() =>
                                void (async () => {
                                  setStartingFor(openSession.id)
                                  try {
                                    await onSetSessionPayment(
                                      openSession.id,
                                      paymentDraft.status,
                                      paymentDraft.status === 'paid' ? paymentDraft.method : null,
                                    )
                                  } finally {
                                    setStartingFor(null)
                                  }
                                })()
                              }
                            >
                              Guardar pago
                            </button>
                          </>
                        )
                      })()}
                    </div>
                  ) : null}
                  {isComboSession ? <p className="meta">Sesion de combo: no permite agregar tiempo.</p> : null}
                  {isExpired ? <p className="meta danger-text">Vencido {formatTimeAgo(openSession.target_end_at, tickMs)}.</p> : null}
                  {hasRecentFinishSignal ? <p className="recent-finish-indicator">Tiempo finalizado recientemente</p> : null}

                  {!isExpired ? (
                    <div className="button-row">
                      {isRunning ? (
                        <button
                          type="button"
                          className="secondary"
                          disabled={startingFor === openSession.id}
                          onClick={() => void handlePause(openSession.id)}
                        >
                          Pausar
                        </button>
                      ) : null}
                      {isPaused ? (
                        <button
                          type="button"
                          className="secondary"
                          disabled={startingFor === openSession.id}
                          onClick={() => void handleResume(openSession.id)}
                        >
                          Reanudar
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="secondary"
                        disabled={startingFor === openSession.id || isComboSession}
                        onClick={() => void handleExtend(openSession.id)}
                      >
                        + Minutos
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={startingFor === openSession.id}
                        onClick={() => void handleRestart(openSession.id, atv.base_minutes)}
                      >
                        Reiniciar
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={startingFor === openSession.id}
                        onClick={() => void handleStop(openSession.id)}
                      >
                        Detener
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={startingFor === openSession.id}
                        onClick={() => void handleCancel(openSession.id)}
                      >
                        Anular
                      </button>
                    </div>
                  ) : null}
                  {isExpired ? <p className="meta danger-text">Cierre automatico en proceso...</p> : null}
                </>
              ) : (
                <>
                  {lastClosedSession?.ended_at ? (
                    <p className="meta">
                      Ultima sesion: termino {formatTimeAgo(lastClosedSession.ended_at, tickMs)} (
                      {formatDateTime(lastClosedSession.ended_at)})
                    </p>
                  ) : null}
                  {lastClosedSession ? <p className="meta">ID transaccion: {shortTransactionId(lastClosedSession.id)}</p> : null}
                  {lastClosedSession ? (
                    <p className="meta">
                      Pago: {paymentStatusLabel(lastClosedSession.payment_status)} | Medio:{' '}
                      {paymentMethodLabel(lastClosedSession.payment_method)}
                    </p>
                  ) : null}
                  {isRecentlyFinished ? <p className="recent-finish-indicator">Tiempo finalizado recientemente</p> : null}
                  <label>
                    Duracion (minutos)
                    <input
                      type="number"
                      min={1}
                      value={durationByAtv[atv.id] ?? atv.base_minutes}
                      onChange={(event) => {
                        setDurationByAtv((current) => ({
                          ...current,
                          [atv.id]: Number(event.target.value),
                        }))
                      }}
                    />
                  </label>
                  <label>
                    Estado pago inicial
                    <select
                      value={getStartPaymentDraft(atv.id).status}
                      onChange={(event) => {
                        const status = event.target.value as PaymentStatus
                        setStartPaymentByAtv((current) => ({
                          ...current,
                          [atv.id]: {
                            status,
                            method: status === 'pending' ? null : current[atv.id]?.method ?? 'cash',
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
                      value={getStartPaymentDraft(atv.id).method ?? ''}
                      disabled={getStartPaymentDraft(atv.id).status !== 'paid' || startingFor === atv.id}
                      onChange={(event) => {
                        const value = event.target.value as 'cash' | 'nequi' | ''
                        setStartPaymentByAtv((current) => ({
                          ...current,
                          [atv.id]: {
                            status: getStartPaymentDraft(atv.id).status,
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
                    disabled={
                      !atv.active ||
                      startingFor === atv.id ||
                      (getStartPaymentDraft(atv.id).status === 'paid' && !getStartPaymentDraft(atv.id).method)
                    }
                    onClick={() => void handleStart(atv)}
                  >
                    {startingFor === atv.id ? 'Iniciando...' : 'Iniciar tiempo'}
                  </button>
                </>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
