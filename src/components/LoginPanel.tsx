import type { FormEvent, ReactElement } from 'react'
import { useState } from 'react'
import type { Theme } from '../lib/theme'
import { ThemeToggle } from './ThemeToggle'

export function LoginPanel(props: {
  pending: boolean
  error: string | null
  theme: Theme
  onToggleTheme: () => void
  onSignIn: (email: string, password: string) => Promise<void>
  onSignUp: (email: string, password: string) => Promise<void>
}): ReactElement {
  const { pending, error, theme, onToggleTheme, onSignIn, onSignUp } = props
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    await onSignIn(email, password)
  }

  async function handleSignUp(): Promise<void> {
    await onSignUp(email, password)
  }

  return (
    <main className="auth-layout">
      <section className="auth-card">
        <div className="auth-actions">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
        <div className="auth-brand">
          <span className="brand-mark" aria-hidden="true">
            <img src="/atv-kid-blue.webp" alt="" className="brand-mark-img" loading="lazy" />
          </span>
          <div>
            <h1>CuatriGo</h1>
            <p className="muted">Control de tiempos, cobros y finanzas para cuatrimotos.</p>
          </div>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            Correo
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="admin@empresa.com"
              required
            />
          </label>

          <label>
            Contrasena
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Minimo 6 caracteres"
              minLength={6}
              required
            />
          </label>

          {error ? <p className="error-text">{error}</p> : null}

          <div className="button-row">
            <button type="submit" disabled={pending}>
              {pending ? 'Ingresando...' : 'Ingresar'}
            </button>
            <button type="button" className="secondary" disabled={pending} onClick={handleSignUp}>
              {pending ? 'Creando...' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
