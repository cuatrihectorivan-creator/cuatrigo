import type { ReactElement } from 'react'
import { useState } from 'react'
import { formatCurrencyCop, formatDateTime } from '../lib/format'
import type {
  Atv,
  BrincaSession,
  ComboFinanceRow,
  ComboFinanceSummary,
  FinanceByAtvRow,
  FinanceTotalRow,
  PaymentMethod,
  PaymentStatus,
  RideSession,
} from '../types/domain'
import type { FinanceRangeMode } from '../lib/dates'
import {
  getErrorMessage,
  shortTransactionId,
  paymentStatusLabel,
  paymentMethodLabel,
  closedStatusLabel,
} from '../lib/labels'

export function FinanceTab(props: {
  byAtv: FinanceByAtvRow[]
  total: FinanceTotalRow | null
  recentSessions: RideSession[]
  brincaTotal: FinanceTotalRow | null
  brincaRecentSessions: BrincaSession[]
  comboFinance: ComboFinanceSummary | null
  comboFinanceRows: ComboFinanceRow[]
  atvs: Atv[]
  rangeMode: FinanceRangeMode
  rangeLabel: string
  selectedDay: string
  selectedMonth: string
  rangeStartDay: string
  rangeEndDay: string
  rangeMonthsBack: number
  onRangeModeChange: (value: FinanceRangeMode) => void
  onDayChange: (value: string) => void
  onMonthChange: (value: string) => void
  onRangeStartDayChange: (value: string) => void
  onRangeEndDayChange: (value: string) => void
  onRangeMonthsBackChange: (value: number) => void
  onApplyLastMonths: () => void
  onSetSessionPayment: (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => Promise<void>
  onSetBrincaPayment: (sessionId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => Promise<void>
  onExportExcel: () => void
  onError: (message: string) => void
}): ReactElement {
  const {
    byAtv,
    total,
    recentSessions,
    brincaTotal,
    brincaRecentSessions,
    comboFinance,
    comboFinanceRows,
    atvs,
    rangeMode,
    rangeLabel,
    selectedDay,
    selectedMonth,
    rangeStartDay,
    rangeEndDay,
    rangeMonthsBack,
    onRangeModeChange,
    onDayChange,
    onMonthChange,
    onRangeStartDayChange,
    onRangeEndDayChange,
    onRangeMonthsBackChange,
    onApplyLastMonths,
    onSetSessionPayment,
    onSetBrincaPayment,
    onExportExcel,
    onError,
  } = props
  const globalSessionCount = (total?.session_count ?? 0) + (brincaTotal?.session_count ?? 0)
  const globalMinutes = (total?.minutes_total ?? 0) + (brincaTotal?.minutes_total ?? 0)
  const globalAmountCop = (total?.amount_total_cop ?? 0) + (brincaTotal?.amount_total_cop ?? 0)
  const [motoPaymentDrafts, setMotoPaymentDrafts] = useState<Record<string, { status: PaymentStatus; method: PaymentMethod }>>({})
  const [brincaPaymentDrafts, setBrincaPaymentDrafts] = useState<Record<string, { status: PaymentStatus; method: PaymentMethod }>>({})
  const [savingMotoPaymentId, setSavingMotoPaymentId] = useState<string | null>(null)
  const [savingBrincaPaymentId, setSavingBrincaPaymentId] = useState<string | null>(null)

  function getAtvName(atvId: string): string {
    return atvs.find((item) => item.id === atvId)?.name ?? atvId
  }

  function getMotoPaymentDraft(session: RideSession): { status: PaymentStatus; method: PaymentMethod } {
    return (
      motoPaymentDrafts[session.id] ?? {
        status: session.payment_status,
        method: session.payment_method,
      }
    )
  }

  function getBrincaPaymentDraft(session: BrincaSession): { status: PaymentStatus; method: PaymentMethod } {
    return (
      brincaPaymentDrafts[session.id] ?? {
        status: session.payment_status,
        method: session.payment_method,
      }
    )
  }

  async function handleSaveMotoPayment(session: RideSession): Promise<void> {
    const draft = getMotoPaymentDraft(session)
    const method = draft.status === 'paid' ? draft.method : null
    if (draft.status === 'paid' && !method) {
      onError('Para marcar pagado debes elegir medio de pago (Efectivo o Nequi).')
      return
    }

    setSavingMotoPaymentId(session.id)
    try {
      await onSetSessionPayment(session.id, draft.status, method)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSavingMotoPaymentId(null)
    }
  }

  async function handleSaveBrincaPayment(session: BrincaSession): Promise<void> {
    const draft = getBrincaPaymentDraft(session)
    const method = draft.status === 'paid' ? draft.method : null
    if (draft.status === 'paid' && !method) {
      onError('Para marcar pagado debes elegir medio de pago (Efectivo o Nequi).')
      return
    }

    setSavingBrincaPaymentId(session.id)
    try {
      await onSetBrincaPayment(session.id, draft.status, method)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSavingBrincaPaymentId(null)
    }
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Resumen financiero</h2>
        <p className="muted">Consolidado de motos + Brinca + combos para: {rangeLabel}.</p>
        <div className="finance-controls">
          <label>
            Corte
            <select value={rangeMode} onChange={(event) => onRangeModeChange(event.target.value as FinanceRangeMode)}>
              <option value="today">Hoy</option>
              <option value="day">Dia</option>
              <option value="month">Mes</option>
              <option value="range">Rango</option>
            </select>
          </label>
          {rangeMode === 'day' ? (
            <label>
              Dia
              <input
                type="date"
                value={selectedDay}
                onChange={(event) => {
                  if (event.target.value) {
                    onDayChange(event.target.value)
                  }
                }}
              />
            </label>
          ) : null}
          {rangeMode === 'month' ? (
            <label>
              Mes
              <input
                type="month"
                value={selectedMonth}
                onChange={(event) => {
                  if (event.target.value) {
                    onMonthChange(event.target.value)
                  }
                }}
              />
            </label>
          ) : null}
          {rangeMode === 'range' ? (
            <>
              <label>
                Desde
                <input
                  type="date"
                  value={rangeStartDay}
                  onChange={(event) => {
                    if (event.target.value) {
                      onRangeStartDayChange(event.target.value)
                    }
                  }}
                />
              </label>
              <label>
                Hasta
                <input
                  type="date"
                  value={rangeEndDay}
                  onChange={(event) => {
                    if (event.target.value) {
                      onRangeEndDayChange(event.target.value)
                    }
                  }}
                />
              </label>
              <label>
                Ultimos meses
                <input
                  type="number"
                  min={1}
                  max={24}
                  step={1}
                  value={rangeMonthsBack}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value)
                    onRangeMonthsBackChange(Number.isFinite(nextValue) ? nextValue : 1)
                  }}
                />
              </label>
              <button type="button" className="secondary" onClick={onApplyLastMonths}>
                Aplicar X meses
              </button>
            </>
          ) : null}
          <button type="button" className="secondary" onClick={onExportExcel}>
            Descargar Excel
          </button>
        </div>
      </header>

      <section className="summary-grid finance finance-block finance-block-motos">
        <article className="summary-card">
          <span>Sesiones motos</span>
          <strong>{total?.session_count ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Minutos motos</span>
          <strong>{total?.minutes_total ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Total motos</span>
          <strong>{formatCurrencyCop(total?.amount_total_cop ?? 0)}</strong>
        </article>
      </section>

      <section className="summary-grid finance finance-block finance-block-brinca">
        <article className="summary-card">
          <span>Sesiones brinca</span>
          <strong>{brincaTotal?.session_count ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Minutos brinca</span>
          <strong>{brincaTotal?.minutes_total ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Total brinca</span>
          <strong>{formatCurrencyCop(brincaTotal?.amount_total_cop ?? 0)}</strong>
        </article>
      </section>

      <section className="summary-grid finance finance-block finance-block-combos">
        <article className="summary-card">
          <span>Combos cobrados</span>
          <strong>{comboFinance?.combo_count ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Sesiones de combo</span>
          <strong>{comboFinance?.session_count ?? 0}</strong>
        </article>
        <article className="summary-card">
          <span>Ingresos combos</span>
          <strong>{formatCurrencyCop(comboFinance?.amount_total_cop ?? 0)}</strong>
        </article>
      </section>

      <h3>Detalle de combos del periodo</h3>
      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>ID Combo</th>
              <th>Nino</th>
              <th>Moto COP</th>
              <th>Brinca COP</th>
              <th>Total COP</th>
              <th>Pago combo</th>
              <th>Medio</th>
            </tr>
          </thead>
          <tbody>
            {comboFinanceRows.length === 0 ? (
              <tr>
                <td colSpan={7}>No hay combos con ingresos en este periodo.</td>
              </tr>
            ) : (
              comboFinanceRows.map((row) => (
                <tr key={row.combo_id}>
                  <td data-label="ID Combo">{shortTransactionId(row.combo_id)}</td>
                  <td data-label="Nino">{row.child_name}</td>
                  <td data-label="Moto COP">{formatCurrencyCop(row.moto_amount_cop)}</td>
                  <td data-label="Brinca COP">{formatCurrencyCop(row.brinca_amount_cop)}</td>
                  <td data-label="Total COP">{formatCurrencyCop(row.amount_total_cop)}</td>
                  <td data-label="Pago combo">{paymentStatusLabel(row.combo_payment_status)}</td>
                  <td data-label="Medio">{paymentMethodLabel(row.combo_payment_method)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <section className="summary-grid finance finance-block">
        <article className="summary-card">
          <span>Sesiones global</span>
          <strong>{globalSessionCount}</strong>
        </article>
        <article className="summary-card">
          <span>Minutos global</span>
          <strong>{globalMinutes}</strong>
        </article>
        <article className="summary-card">
          <span>Total global</span>
          <strong>{formatCurrencyCop(globalAmountCop)}</strong>
        </article>
      </section>

      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>Cuatrimoto</th>
              <th>Sesiones</th>
              <th>Minutos</th>
              <th>Total COP</th>
            </tr>
          </thead>
          <tbody>
            {byAtv.map((row) => (
              <tr key={row.atv_id}>
                <td data-label="Cuatrimoto">{row.atv_name}</td>
                <td data-label="Sesiones">{row.session_count}</td>
                <td data-label="Minutos">{row.minutes_total}</td>
                <td data-label="Total COP">{formatCurrencyCop(row.amount_total_cop)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Ultimas sesiones cerradas</h3>
      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Moto</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>Minutos</th>
              <th>Valor</th>
              <th>Estado</th>
              <th>Estado pago</th>
              <th>Medio</th>
              <th>Accion</th>
            </tr>
          </thead>
          <tbody>
            {recentSessions.length === 0 ? (
              <tr>
                <td colSpan={10}>No hay sesiones cerradas en este periodo.</td>
              </tr>
            ) : (
              recentSessions.map((session) => {
                const draft = getMotoPaymentDraft(session)
                const isCancelled = session.status === 'cancelled'
                return (
                  <tr key={session.id}>
                    <td data-label="ID">{shortTransactionId(session.id)}</td>
                    <td data-label="Moto">{getAtvName(session.atv_id)}</td>
                    <td data-label="Inicio">{formatDateTime(session.started_at)}</td>
                    <td data-label="Fin">{formatDateTime(session.ended_at)}</td>
                    <td data-label="Minutos">{session.minutes_billed ?? 0}</td>
                    <td data-label="Valor">{formatCurrencyCop(session.amount_cop ?? 0)}</td>
                    <td data-label="Estado">
                      <span className={`badge ${isCancelled ? 'inactive' : 'finished'}`}>
                        {closedStatusLabel(session.status)}
                      </span>
                    </td>
                    <td data-label="Estado pago">
                      <select
                        value={draft.status}
                        disabled={isCancelled}
                        onChange={(event) => {
                          const status = event.target.value as PaymentStatus
                          setMotoPaymentDrafts((current) => ({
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
                    </td>
                    <td data-label="Medio">
                      <select
                        value={draft.method ?? ''}
                        disabled={isCancelled || draft.status !== 'paid'}
                        onChange={(event) => {
                          const value = event.target.value as 'cash' | 'nequi' | ''
                          setMotoPaymentDrafts((current) => ({
                            ...current,
                            [session.id]: {
                              status: draft.status,
                              method: value ? value : null,
                            },
                          }))
                        }}
                      >
                        <option value="">Seleccionar</option>
                        <option value="cash">Efectivo</option>
                        <option value="nequi">Nequi</option>
                      </select>
                    </td>
                    <td data-label="Accion">
                      {isCancelled ? (
                        <span className="muted">No aplica</span>
                      ) : (
                        <button
                          type="button"
                          className="secondary"
                          disabled={savingMotoPaymentId === session.id}
                          onClick={() => void handleSaveMotoPayment(session)}
                        >
                          {savingMotoPaymentId === session.id ? 'Guardando...' : 'Guardar'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <h3>Ultimas sesiones Brinca cerradas</h3>
      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Nino</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>Minutos</th>
              <th>Valor</th>
              <th>Estado</th>
              <th>Estado pago</th>
              <th>Medio</th>
              <th>Accion</th>
            </tr>
          </thead>
          <tbody>
            {brincaRecentSessions.length === 0 ? (
              <tr>
                <td colSpan={10}>No hay sesiones Brinca cerradas en este periodo.</td>
              </tr>
            ) : (
              brincaRecentSessions.map((session) => {
                const draft = getBrincaPaymentDraft(session)
                const isCancelled = session.status === 'cancelled'
                return (
                  <tr key={session.id}>
                    <td data-label="ID">{shortTransactionId(session.id)}</td>
                    <td data-label="Nino">{session.child_name}</td>
                    <td data-label="Inicio">{formatDateTime(session.started_at)}</td>
                    <td data-label="Fin">{formatDateTime(session.ended_at)}</td>
                    <td data-label="Minutos">{session.minutes_billed ?? 0}</td>
                    <td data-label="Valor">{formatCurrencyCop(session.amount_cop ?? 0)}</td>
                    <td data-label="Estado">
                      <span className={`badge ${isCancelled ? 'inactive' : 'finished'}`}>
                        {closedStatusLabel(session.status)}
                      </span>
                    </td>
                    <td data-label="Estado pago">
                      <select
                        value={draft.status}
                        disabled={isCancelled}
                        onChange={(event) => {
                          const status = event.target.value as PaymentStatus
                          setBrincaPaymentDrafts((current) => ({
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
                    </td>
                    <td data-label="Medio">
                      <select
                        value={draft.method ?? ''}
                        disabled={isCancelled || draft.status !== 'paid'}
                        onChange={(event) => {
                          const value = event.target.value as 'cash' | 'nequi' | ''
                          setBrincaPaymentDrafts((current) => ({
                            ...current,
                            [session.id]: {
                              status: draft.status,
                              method: value ? value : null,
                            },
                          }))
                        }}
                      >
                        <option value="">Seleccionar</option>
                        <option value="cash">Efectivo</option>
                        <option value="nequi">Nequi</option>
                      </select>
                    </td>
                    <td data-label="Accion">
                      {isCancelled ? (
                        <span className="muted">No aplica</span>
                      ) : (
                        <button
                          type="button"
                          className="secondary"
                          disabled={savingBrincaPaymentId === session.id}
                          onClick={() => void handleSaveBrincaPayment(session)}
                        >
                          {savingBrincaPaymentId === session.id ? 'Guardando...' : 'Guardar'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
