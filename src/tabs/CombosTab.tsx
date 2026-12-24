import type { FormEvent, ReactElement } from 'react'
import { useMemo, useState } from 'react'
import {
  formatCurrencyCop,
  formatDateTime,
  formatMinutes,
  formatRemainingClock,
  formatTimeAgo,
  getRemainingMs,
} from '../lib/format'
import type {
  Atv,
  BrincaSession,
  BrincaSettings,
  Combo,
  ComboFinanceRow,
  ComboSettings,
  ComboStartMode,
  PaymentMethod,
  PaymentStatus,
  RideSession,
} from '../types/domain'
import { getErrorMessage, shortTransactionId, paymentStatusLabel, paymentMethodLabel } from '../lib/labels'

const COMBO_HISTORY_VISIBILITY_MS = 5 * 60 * 1000
// Tarifas vigentes antes de la migracion 0018.
const DEFAULT_SETTINGS: ComboSettings = {
  moto_minutes: 15,
  moto_price_cop: 8000,
  brinca_minutes: 15,
  brinca_price_cop: 5000,
}
const SETTINGS_FIELDS: Array<{ key: keyof ComboSettings; label: string }> = [
  { key: 'moto_minutes', label: 'Moto: minutos del bloque' },
  { key: 'moto_price_cop', label: 'Moto: precio (COP)' },
  { key: 'brinca_minutes', label: 'Brinca: minutos del bloque' },
  { key: 'brinca_price_cop', label: 'Brinca: precio (COP)' },
]

export function CombosTab(props: {
  combos: Combo[]
  atvs: Atv[]
  openSessionByAtv: Map<string, RideSession>
  openMotoSessionById: Map<string, RideSession>
  openBrincaSessionById: Map<string, BrincaSession>
  comboFinanceRows: ComboFinanceRow[]
  brincaSettings: BrincaSettings | null
  settings: ComboSettings | null
  canEdit: boolean
  onUpdateSettings: (input: ComboSettings) => Promise<void>
  tickMs: number
  onCreateCombo: (input: {
    childName: string
    startMode: ComboStartMode
    motoDurationMinutes: number
    brincaDurationMinutes: number
    atvId?: string | null
  }) => Promise<void>
  onStartMotoLeg: (comboId: string, atvId?: string | null) => Promise<void>
  onStartBrincaLeg: (comboId: string) => Promise<void>
  onSetComboPayment: (comboId: string, paymentStatus: PaymentStatus, paymentMethod: PaymentMethod) => Promise<void>
  onCancelCombo: (comboId: string, annulKey: string) => Promise<void>
  onError: (message: string) => void
}): ReactElement {
  const {
    combos,
    atvs,
    openSessionByAtv,
    openMotoSessionById,
    openBrincaSessionById,
    comboFinanceRows,
    brincaSettings,
    settings,
    canEdit,
    onUpdateSettings,
    tickMs,
    onCreateCombo,
    onStartMotoLeg,
    onStartBrincaLeg,
    onSetComboPayment,
    onCancelCombo,
    onError,
  } = props

  const [childName, setChildName] = useState('')
  const [startMode, setStartMode] = useState<ComboStartMode>('either')
  const [selectedAtvId, setSelectedAtvId] = useState('')
  const rates = settings ?? DEFAULT_SETTINGS
  const [motoDurationDraft, setMotoDurationMinutes] = useState<number | null>(null)
  const [brincaDurationDraft, setBrincaDurationMinutes] = useState<number | null>(null)
  const motoDurationMinutes = motoDurationDraft ?? rates.moto_minutes
  const brincaDurationMinutes = brincaDurationDraft ?? rates.brinca_minutes
  const [settingsDraft, setSettingsDraft] = useState<Partial<ComboSettings>>({})
  const [savingSettings, setSavingSettings] = useState(false)
  const [creating, setCreating] = useState(false)
  const [busyComboId, setBusyComboId] = useState<string | null>(null)
  const [atvDraftByCombo, setAtvDraftByCombo] = useState<Record<string, string>>({})
  const [comboPaymentDraftById, setComboPaymentDraftById] = useState<
    Record<string, { status: PaymentStatus; method: PaymentMethod }>
  >({})
  const [savingComboPaymentId, setSavingComboPaymentId] = useState<string | null>(null)

  const availableAtvs = useMemo(() => {
    return atvs.filter((atv) => atv.active && !openSessionByAtv.has(atv.id))
  }, [atvs, openSessionByAtv])

  const availableAtvIds = useMemo(() => new Set(availableAtvs.map((atv) => atv.id)), [availableAtvs])
  const comboRowById = useMemo(() => new Map(comboFinanceRows.map((row) => [row.combo_id, row])), [comboFinanceRows])
  const visibleCombos = useMemo(() => {
    return combos.filter((combo) => {
      if (combo.status !== 'completed' && combo.status !== 'cancelled') {
        return true
      }

      const referenceAt = combo.completed_at ?? combo.updated_at
      const referenceMs = new Date(referenceAt).getTime()
      if (!Number.isFinite(referenceMs)) {
        return false
      }

      return tickMs - referenceMs <= COMBO_HISTORY_VISIBILITY_MS
    })
  }, [combos, tickMs])

  function comboStatusBadge(status: Combo['status']): { label: string; className: string } {
    if (status === 'completed') {
      return { label: 'Completado', className: 'finished' }
    }
    if (status === 'cancelled') {
      return { label: 'Cancelado', className: 'inactive' }
    }
    if (status === 'in_progress') {
      return { label: 'En curso', className: 'busy' }
    }
    return { label: 'Pendiente', className: 'ok' }
  }

  function legStatusBadge(
    hasSession: boolean,
    completedAt: string | null,
    openStatus: 'active' | 'paused' | null,
  ): { label: string; className: string } {
    if (!hasSession) {
      return { label: 'Pendiente', className: 'ok' }
    }
    if (completedAt) {
      return { label: 'Completada', className: 'finished' }
    }
    if (openStatus === 'paused') {
      return { label: 'Pausada', className: 'paused' }
    }
    return { label: 'En uso', className: 'busy' }
  }

  function startModeLabel(mode: ComboStartMode): string {
    if (mode === 'moto_first') {
      return 'Moto primero'
    }
    if (mode === 'brinca_first') {
      return 'Brinca primero'
    }
    return 'Cualquiera primero'
  }

  function getComboPaymentDraft(
    comboId: string,
    fallbackStatus: PaymentStatus,
    fallbackMethod: PaymentMethod,
  ): { status: PaymentStatus; method: PaymentMethod } {
    return comboPaymentDraftById[comboId] ?? { status: fallbackStatus, method: fallbackMethod }
  }

  async function handleSaveComboPayment(comboId: string, status: PaymentStatus, method: PaymentMethod): Promise<void> {
    const normalizedMethod = status === 'paid' ? method : null
    if (status === 'paid' && !normalizedMethod) {
      onError('Para marcar combo como pagado debes elegir Efectivo o Nequi.')
      return
    }

    setSavingComboPaymentId(comboId)
    try {
      await onSetComboPayment(comboId, status, normalizedMethod)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSavingComboPaymentId(null)
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSavingSettings(true)
    try {
      await onUpdateSettings({ ...rates, ...settingsDraft })
      setSettingsDraft({})
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleCreateCombo(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const name = childName.trim()
    if (!name) {
      onError('Debes ingresar el nombre del nino.')
      return
    }

    setCreating(true)
    try {
      await onCreateCombo({
        childName: name,
        startMode,
        motoDurationMinutes: Math.max(1, Math.floor(motoDurationMinutes || rates.moto_minutes)),
        brincaDurationMinutes: Math.max(1, Math.floor(brincaDurationMinutes || brincaSettings?.base_minutes || rates.brinca_minutes)),
        atvId: selectedAtvId || null,
      })
      setChildName('')
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  async function handleStartMoto(combo: Combo): Promise<void> {
    const atvId = atvDraftByCombo[combo.id] ?? combo.atv_id ?? ''
    if (!atvId) {
      onError('Selecciona una cuatrimoto disponible para iniciar la parte de moto.')
      return
    }

    setBusyComboId(combo.id)
    try {
      await onStartMotoLeg(combo.id, atvId)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusyComboId(null)
    }
  }

  async function handleStartBrinca(combo: Combo): Promise<void> {
    setBusyComboId(combo.id)
    try {
      await onStartBrincaLeg(combo.id)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusyComboId(null)
    }
  }

  async function handleCancel(comboId: string): Promise<void> {
    const annulKey = window.prompt('Ingresa la clave de anulacion para este combo')
    if (!annulKey) {
      return
    }

    const confirmed = window.confirm('Seguro que deseas cancelar este combo?')
    if (!confirmed) {
      return
    }

    setBusyComboId(comboId)
    try {
      await onCancelCombo(comboId, annulKey)
    } catch (error) {
      onError(getErrorMessage(error))
    } finally {
      setBusyComboId(null)
    }
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Combos</h2>
        <p className="muted">
          Crea combos para un nino (Moto + Brinca), elige que inicia primero y dispara cada parte cuando toque.
        </p>
        <p className="muted">
          Tarifa combo: Moto {rates.moto_minutes} min = {formatCurrencyCop(rates.moto_price_cop)}, Brinca{' '}
          {rates.brinca_minutes} min = {formatCurrencyCop(rates.brinca_price_cop)}.
        </p>
        <p className="muted">Pago combo unificado: al marcar pagado/pending se sincronizan Moto y Brinca.</p>
        <p className="muted">Los combos completados o cancelados se ocultan automaticamente despues de 5 minutos.</p>
      </header>

      {canEdit && settings ? (
        <form className="inline-form" onSubmit={handleSaveSettings}>
          {SETTINGS_FIELDS.map(({ key, label }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={1}
                step={1}
                required
                value={settingsDraft[key] ?? settings[key]}
                onChange={(event) => setSettingsDraft((draft) => ({ ...draft, [key]: Number(event.target.value) }))}
              />
            </label>
          ))}
          <button type="submit" className="secondary" disabled={savingSettings}>
            {savingSettings ? 'Guardando...' : 'Guardar tarifa combo'}
          </button>
        </form>
      ) : null}

      <form className="inline-form combo-create-form" onSubmit={handleCreateCombo}>
        <label>
          Nombre del nino
          <input
            required
            value={childName}
            onChange={(event) => setChildName(event.target.value)}
            placeholder="Ej: Mateo"
          />
        </label>
        <label>
          Orden del combo
          <select value={startMode} onChange={(event) => setStartMode(event.target.value as ComboStartMode)}>
            <option value="either">Cualquiera primero</option>
            <option value="moto_first">Moto primero</option>
            <option value="brinca_first">Brinca primero</option>
          </select>
        </label>
        <label>
          Moto (minutos)
          <input
            type="number"
            min={1}
            value={motoDurationMinutes}
            onChange={(event) => setMotoDurationMinutes(Number(event.target.value))}
          />
        </label>
        <label>
          Brinca (minutos)
          <input
            type="number"
            min={1}
            value={brincaDurationMinutes}
            onChange={(event) => setBrincaDurationMinutes(Number(event.target.value))}
          />
        </label>
        <label>
          Cuatrimoto (opcional)
          <select value={selectedAtvId} onChange={(event) => setSelectedAtvId(event.target.value)}>
            <option value="">Elegir al iniciar moto</option>
            {availableAtvs.map((atv) => (
              <option key={atv.id} value={atv.id}>
                {atv.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={creating}>
          {creating ? 'Creando...' : 'Crear combo'}
        </button>
      </form>

      <div className="card-grid">
        {visibleCombos.length === 0 ? (
          <article className="atv-card">
            <p className="meta">Todavia no hay combos creados.</p>
          </article>
        ) : (
          visibleCombos.map((combo) => {
            const statusBadge = comboStatusBadge(combo.status)
            const comboRow = comboRowById.get(combo.id)
            const motoOpen = combo.moto_session_id ? openMotoSessionById.get(combo.moto_session_id) : undefined
            const brincaOpen = combo.brinca_session_id ? openBrincaSessionById.get(combo.brinca_session_id) : undefined
            const motoOpenStatus = motoOpen ? (motoOpen.status === 'paused' ? 'paused' : 'active') : null
            const brincaOpenStatus = brincaOpen ? (brincaOpen.status === 'paused' ? 'paused' : 'active') : null
            const motoBadge = legStatusBadge(Boolean(combo.moto_session_id), combo.moto_completed_at, motoOpenStatus)
            const brincaBadge = legStatusBadge(Boolean(combo.brinca_session_id), combo.brinca_completed_at, brincaOpenStatus)
            const motoRemaining = motoOpen ? getRemainingMs(motoOpen.target_end_at, tickMs) : null
            const brincaRemaining = brincaOpen ? getRemainingMs(brincaOpen.target_end_at, tickMs) : null
            const comboAtvValue = atvDraftByCombo[combo.id] ?? combo.atv_id ?? ''
            const motoPaymentStatus = motoOpen?.payment_status ?? comboRow?.moto_payment_status ?? 'pending'
            const brincaPaymentStatus = brincaOpen?.payment_status ?? comboRow?.brinca_payment_status ?? 'pending'
            const comboPaymentStatus: PaymentStatus =
              motoPaymentStatus === 'paid' && brincaPaymentStatus === 'paid' ? 'paid' : 'pending'
            const comboPaymentMethod: PaymentMethod =
              comboPaymentStatus === 'paid'
                ? motoOpen?.payment_method ??
                  brincaOpen?.payment_method ??
                  comboRow?.combo_payment_method ??
                  null
                : null
            const paymentDraft = getComboPaymentDraft(combo.id, comboPaymentStatus, comboPaymentMethod)
            const canEditComboPayment = combo.status !== 'cancelled' && (Boolean(combo.moto_session_id) || Boolean(combo.brinca_session_id))

            return (
              <article key={combo.id} className="atv-card combo-card">
                <header>
                  <h3>{combo.child_name}</h3>
                  <span className={`badge ${statusBadge.className}`}>{statusBadge.label}</span>
                </header>

                <p className="meta">ID combo: {shortTransactionId(combo.id)}</p>
                <p className="meta">Orden: {startModeLabel(combo.start_mode)}</p>
                <p className="meta">Creado: {formatDateTime(combo.created_at)}</p>
                <p className="meta">
                  Moto asignada:{' '}
                  {combo.atv_id ? atvs.find((atv) => atv.id === combo.atv_id)?.name ?? 'Moto no encontrada' : 'Sin seleccionar'}
                </p>
                <p className="meta">
                  Pago combo: {paymentStatusLabel(comboPaymentStatus)} | Medio: {paymentMethodLabel(comboPaymentMethod)}
                </p>

                {canEditComboPayment ? (
                  <div className="button-row">
                    <label>
                      Estado pago combo
                      <select
                        value={paymentDraft.status}
                        disabled={savingComboPaymentId === combo.id}
                        onChange={(event) => {
                          const status = event.target.value as PaymentStatus
                          setComboPaymentDraftById((current) => ({
                            ...current,
                            [combo.id]: {
                              status,
                              method: status === 'pending' ? null : current[combo.id]?.method ?? comboPaymentMethod ?? 'cash',
                            },
                          }))
                        }}
                      >
                        <option value="pending">Pendiente</option>
                        <option value="paid">Pagado</option>
                      </select>
                    </label>
                    <label>
                      Medio pago combo
                      <select
                        value={paymentDraft.method ?? ''}
                        disabled={paymentDraft.status !== 'paid' || savingComboPaymentId === combo.id}
                        onChange={(event) => {
                          const value = event.target.value as 'cash' | 'nequi' | ''
                          setComboPaymentDraftById((current) => ({
                            ...current,
                            [combo.id]: {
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
                      disabled={savingComboPaymentId === combo.id || (paymentDraft.status === 'paid' && !paymentDraft.method)}
                      onClick={() => void handleSaveComboPayment(combo.id, paymentDraft.status, paymentDraft.method)}
                    >
                      {savingComboPaymentId === combo.id ? 'Guardando...' : 'Guardar pago combo'}
                    </button>
                  </div>
                ) : null}

                <section className="combo-leg">
                  <div className="combo-leg-row">
                    <strong>Moto</strong>
                    <span className={`badge ${motoBadge.className}`}>{motoBadge.label}</span>
                  </div>
                  {combo.moto_session_id ? <p className="meta">ID transaccion moto: {shortTransactionId(combo.moto_session_id)}</p> : null}
                  <p className="meta">Duracion: {formatMinutes(combo.moto_duration_minutes)}</p>
                  {combo.moto_completed_at ? (
                    <p className="meta">
                      Cerrada: {formatTimeAgo(combo.moto_completed_at, tickMs)} ({formatDateTime(combo.moto_completed_at)})
                    </p>
                  ) : null}
                  {motoRemaining !== null ? (
                    <p className={`clock ${motoRemaining <= 0 ? 'danger-text' : ''}`}>Tiempo restante: {formatRemainingClock(motoRemaining)}</p>
                  ) : null}

                  {!combo.moto_session_id && combo.status !== 'cancelled' ? (
                    <div className="button-row">
                      <label className="combo-atv-select">
                        Cuatrimoto
                        <select
                          value={comboAtvValue}
                          onChange={(event) =>
                            setAtvDraftByCombo((current) => ({
                              ...current,
                              [combo.id]: event.target.value,
                            }))
                          }
                        >
                          <option value="">Seleccionar</option>
                          {atvs
                            .filter((atv) => atv.active)
                            .map((atv) => {
                              const isBusy = openSessionByAtv.has(atv.id)
                              const isSelected = comboAtvValue === atv.id
                              return (
                                <option key={atv.id} value={atv.id} disabled={isBusy && !isSelected}>
                                  {atv.name}
                                  {isBusy && !isSelected ? ' (ocupada)' : ''}
                                </option>
                              )
                            })}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={busyComboId === combo.id || !comboAtvValue || !availableAtvIds.has(comboAtvValue)}
                        onClick={() => void handleStartMoto(combo)}
                      >
                        Iniciar moto
                      </button>
                    </div>
                  ) : null}
                </section>

                <section className="combo-leg">
                  <div className="combo-leg-row">
                    <strong>Brinca</strong>
                    <span className={`badge ${brincaBadge.className}`}>{brincaBadge.label}</span>
                  </div>
                  {combo.brinca_session_id ? <p className="meta">ID transaccion brinca: {shortTransactionId(combo.brinca_session_id)}</p> : null}
                  <p className="meta">Duracion: {formatMinutes(combo.brinca_duration_minutes)}</p>
                  {combo.brinca_completed_at ? (
                    <p className="meta">
                      Cerrada: {formatTimeAgo(combo.brinca_completed_at, tickMs)} ({formatDateTime(combo.brinca_completed_at)})
                    </p>
                  ) : null}
                  {brincaRemaining !== null ? (
                    <p className={`clock ${brincaRemaining <= 0 ? 'danger-text' : ''}`}>
                      Tiempo restante: {formatRemainingClock(brincaRemaining)}
                    </p>
                  ) : null}

                  {!combo.brinca_session_id && combo.status !== 'cancelled' ? (
                    <button
                      type="button"
                      disabled={busyComboId === combo.id}
                      onClick={() => void handleStartBrinca(combo)}
                    >
                      Iniciar Brinca
                    </button>
                  ) : null}
                </section>

                {combo.status !== 'cancelled' && combo.status !== 'completed' ? (
                  <button type="button" className="danger" disabled={busyComboId === combo.id} onClick={() => void handleCancel(combo.id)}>
                    Cancelar combo
                  </button>
                ) : null}
              </article>
            )
          })
        )}
      </div>
    </section>
  )
}
