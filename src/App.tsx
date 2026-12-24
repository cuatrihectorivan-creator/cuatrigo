import type { ReactElement } from 'react'
import { useCallback, useMemo, useState } from 'react'
import { LoginPanel } from './components/LoginPanel'
import { ThemeToggle } from './components/ThemeToggle'
import { useActions } from './hooks/useActions'
import { useAuth } from './hooks/useAuth'
import { useClock } from './hooks/useClock'
import { useDashboardData } from './hooks/useDashboardData'
import { useExpiryAlerts } from './hooks/useExpiryAlerts'
import { useFinanceRange } from './hooks/useFinanceRange'
import { useTheme } from './hooks/useTheme'
import { useToast } from './hooks/useToast'
import { downloadFinanceExcel } from './lib/exportFinanceExcel'
import { formatCurrencyCop } from './lib/format'
import { AtvAdminTab } from './tabs/AtvAdminTab'
import { BrincaTab } from './tabs/BrincaTab'
import { CombosTab } from './tabs/CombosTab'
import { FinanceTab } from './tabs/FinanceTab'
import { OperationsTab } from './tabs/OperationsTab'

type Tab = 'operations' | 'brinca' | 'combos' | 'atvs' | 'finance'

function App(): ReactElement {
  const { theme, toggleTheme } = useTheme()
  const { toast, notify } = useToast()
  const { authReady, user, authPending, authError, handleSignIn, handleSignUp, handleLogout } = useAuth(notify)
  const [tab, setTab] = useState<Tab>('operations')
  const userId = user?.id ?? null

  const {
    financeRange,
    financeRangeMode,
    setFinanceRangeMode,
    selectedDay,
    setSelectedDay,
    selectedMonth,
    setSelectedMonth,
    rangeStartDay,
    setRangeStartDay,
    rangeEndDay,
    setRangeEndDay,
    rangeMonthsBack,
    setRangeMonthsBack,
    handleApplyLastMonthsRange,
  } = useFinanceRange()
  const {
    profile,
    atvs,
    openSessions,
    lastClosedSessionByAtv,
    brincaSettings,
    brincaOpenSessions,
    brincaRecentlyClosedSessions,
    brincaRecentSessions,
    brincaFinanceTotal,
    comboFinanceTotal,
    comboFinanceRows,
    combos,
    comboSettings,
    recentSessions,
    financeByAtv,
    financeTotal,
    loading,
    reload,
  } = useDashboardData(userId, financeRange, notify)
  const tickMs = useClock(Boolean(userId))
  const { soundArmed, soundActivating, handleActivateSound } = useExpiryAlerts({
    atvs,
    openSessions,
    brincaOpenSessions,
    tickMs,
    notify,
    reload,
  })
  const {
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
  } = useActions(reload, notify)
  const isAdmin = profile?.role === 'admin'

  const openSessionByAtv = useMemo(() => {
    return new Map(openSessions.map((session) => [session.atv_id, session]))
  }, [openSessions])
  const openMotoSessionById = useMemo(() => {
    return new Map(openSessions.map((session) => [session.id, session]))
  }, [openSessions])
  const openBrincaSessionById = useMemo(() => {
    return new Map(brincaOpenSessions.map((session) => [session.id, session]))
  }, [brincaOpenSessions])
  const comboMotoSessionIds = useMemo(() => {
    const ids = new Set<string>()
    for (const combo of combos) {
      if (combo.status === 'cancelled' || !combo.moto_session_id) {
        continue
      }
      ids.add(combo.moto_session_id)
    }
    return ids
  }, [combos])
  const comboBrincaSessionIds = useMemo(() => {
    const ids = new Set<string>()
    for (const combo of combos) {
      if (combo.status === 'cancelled' || !combo.brinca_session_id) {
        continue
      }
      ids.add(combo.brinca_session_id)
    }
    return ids
  }, [combos])

  const activeAtvCount = openSessions.filter((session) => session.status === 'active').length
  const activeBrincaCount = brincaOpenSessions.filter((session) => session.status === 'active').length
  const inactiveAtvCount = atvs.filter((atv) => !atv.active).length

  const handleExportFinanceExcel = useCallback(() => {
    downloadFinanceExcel({
      periodKey: financeRange.fileSuffix,
      periodLabel: financeRange.label,
      byAtv: financeByAtv,
      total: financeTotal,
      recentSessions,
      brincaTotal: brincaFinanceTotal,
      brincaRecentSessions,
      comboFinance: comboFinanceTotal,
      comboFinanceRows,
      atvs,
    })
    notify('success', `Reporte Excel descargado (${financeRange.label}).`)
  }, [
    atvs,
    brincaFinanceTotal,
    brincaRecentSessions,
    comboFinanceTotal,
    comboFinanceRows,
    financeRange.fileSuffix,
    financeRange.label,
    financeByAtv,
    financeTotal,
    notify,
    recentSessions,
  ])

  if (!authReady) {
    return (
      <main className="splash">
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
        <p>Cargando autenticacion...</p>
      </main>
    )
  }

  if (!userId || !user) {
    return (
      <LoginPanel
        pending={authPending}
        error={authError}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
      />
    )
  }

  return (
    <main className="app-layout">
      <header className="topbar">
        <div>
          <p className="brand">CuatriGo</p>
          <h1>Operacion diaria</h1>
          <p className="muted">
            Usuario: {user.email ?? user.id} | Rol: {profile?.role ?? 'cargando...'}
          </p>
        </div>

        <div className="topbar-actions">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <button
            type="button"
            className={`secondary ${soundArmed ? 'is-armed' : ''}`}
            onClick={() => void handleActivateSound()}
            disabled={soundActivating}
          >
            {soundActivating ? 'Activando sonido...' : soundArmed ? 'Sonido activado' : 'Activar sonido'}
          </button>
          <button type="button" className="secondary" onClick={() => void reload()} disabled={loading}>
            {loading ? 'Actualizando...' : 'Actualizar'}
          </button>
          <button type="button" className="danger" onClick={() => void handleLogout()}>
            Salir
          </button>
        </div>
      </header>

      <section className="summary-grid">
        <article className="summary-card">
          <span>Motos registradas</span>
          <strong>{atvs.length}</strong>
        </article>
        <article className="summary-card">
          <span>Sesiones activas</span>
          <strong>{activeAtvCount}</strong>
        </article>
        <article className="summary-card">
          <span>Brinca activas</span>
          <strong>{activeBrincaCount}</strong>
        </article>
        <article className="summary-card">
          <span>Motos inactivas</span>
          <strong>{inactiveAtvCount}</strong>
        </article>
        <article className="summary-card">
          <span>Total del mes</span>
          <strong>
            {formatCurrencyCop((financeTotal?.amount_total_cop ?? 0) + (brincaFinanceTotal?.amount_total_cop ?? 0))}
          </strong>
        </article>
      </section>

      <nav className="tabs" aria-label="Secciones de trabajo">
        <button type="button" className={tab === 'operations' ? 'active' : ''} onClick={() => setTab('operations')}>
          Operacion
        </button>
        <button type="button" className={tab === 'brinca' ? 'active' : ''} onClick={() => setTab('brinca')}>
          Brinca
        </button>
        <button type="button" className={tab === 'combos' ? 'active' : ''} onClick={() => setTab('combos')}>
          Combos
        </button>
        <button type="button" className={tab === 'atvs' ? 'active' : ''} onClick={() => setTab('atvs')}>
          Cuatrimotos
        </button>
        <button type="button" className={tab === 'finance' ? 'active' : ''} onClick={() => setTab('finance')}>
          Finanzas
        </button>
      </nav>

      {tab === 'operations' ? (
        <OperationsTab
          atvs={atvs}
          lastClosedSessionByAtv={lastClosedSessionByAtv}
          openSessionByAtv={openSessionByAtv}
          comboMotoSessionIds={comboMotoSessionIds}
          tickMs={tickMs}
          onStartSession={handleStartSession}
          onStopSession={handleStopSession}
          onPauseSession={handlePauseSession}
          onResumeSession={handleResumeSession}
          onRestartSession={handleRestartSession}
          onExtendSession={handleExtendSession}
          onCancelSession={handleCancelSession}
          onSetSessionPayment={handleSetSessionPayment}
          onError={(message) => notify('error', message)}
        />
      ) : null}

      {tab === 'brinca' ? (
        <BrincaTab
          canEdit={isAdmin}
          settings={brincaSettings}
          openSessions={brincaOpenSessions}
          recentlyClosedSessions={brincaRecentlyClosedSessions}
          comboBrincaSessionIds={comboBrincaSessionIds}
          tickMs={tickMs}
          onUpdateSettings={handleUpdateBrincaSettings}
          onStartSession={handleStartBrincaSession}
          onPauseSession={handlePauseBrincaSession}
          onResumeSession={handleResumeBrincaSession}
          onExtendSession={handleExtendBrincaSession}
          onStopSession={handleStopBrincaSession}
          onCancelSession={handleCancelBrincaSession}
          onSetSessionPayment={handleSetBrincaPayment}
          onError={(message) => notify('error', message)}
        />
      ) : null}

      {tab === 'atvs' ? (
        <AtvAdminTab
          atvs={atvs}
          canEdit={isAdmin}
          onAddAtv={handleAddAtv}
          onUpdateRates={handleUpdateRates}
          onToggleActive={handleToggleActive}
          onDeleteAtv={handleDeleteAtv}
          onError={(message) => notify('error', message)}
        />
      ) : null}

      {tab === 'combos' ? (
        <CombosTab
          canEdit={isAdmin}
          settings={comboSettings}
          onUpdateSettings={handleUpdateComboSettings}
          combos={combos}
          atvs={atvs}
          openSessionByAtv={openSessionByAtv}
          openMotoSessionById={openMotoSessionById}
          openBrincaSessionById={openBrincaSessionById}
          comboFinanceRows={comboFinanceRows}
          brincaSettings={brincaSettings}
          tickMs={tickMs}
          onCreateCombo={handleCreateCombo}
          onStartMotoLeg={handleStartComboMotoLeg}
          onStartBrincaLeg={handleStartComboBrincaLeg}
          onSetComboPayment={handleSetComboPayment}
          onCancelCombo={handleCancelCombo}
          onError={(message) => notify('error', message)}
        />
      ) : null}

      {tab === 'finance' ? (
        <FinanceTab
          byAtv={financeByAtv}
          total={financeTotal}
          recentSessions={recentSessions}
          brincaTotal={brincaFinanceTotal}
          brincaRecentSessions={brincaRecentSessions}
          comboFinance={comboFinanceTotal}
          comboFinanceRows={comboFinanceRows}
          atvs={atvs}
          rangeMode={financeRangeMode}
          rangeLabel={financeRange.label}
          selectedDay={selectedDay}
          selectedMonth={selectedMonth}
          rangeStartDay={rangeStartDay}
          rangeEndDay={rangeEndDay}
          rangeMonthsBack={rangeMonthsBack}
          onRangeModeChange={setFinanceRangeMode}
          onDayChange={setSelectedDay}
          onMonthChange={setSelectedMonth}
          onRangeStartDayChange={setRangeStartDay}
          onRangeEndDayChange={setRangeEndDay}
          onRangeMonthsBackChange={setRangeMonthsBack}
          onApplyLastMonths={handleApplyLastMonthsRange}
          onSetSessionPayment={handleSetSessionPayment}
          onSetBrincaPayment={handleSetBrincaPayment}
          onExportExcel={handleExportFinanceExcel}
          onError={(message) => notify('error', message)}
        />
      ) : null}

      {toast ? <aside className={`toast ${toast.type}`}>{toast.message}</aside> : null}
    </main>
  )
}

export default App
