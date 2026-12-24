import { useCallback, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Notify } from './useToast'

export function useAuth(notify: Notify) {
  const [authReady, setAuthReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [authPending, setAuthPending] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthReady(true)
    })

    return () => {
      data.subscription.unsubscribe()
    }
  }, [])

  const handleSignIn = useCallback(async (email: string, password: string) => {
    setAuthPending(true)
    setAuthError(null)

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setAuthError(error.message)
      setAuthPending(false)
      return
    }

    notify('success', 'Sesion iniciada')
    setAuthPending(false)
  }, [notify])

  const handleSignUp = useCallback(async (email: string, password: string) => {
    setAuthPending(true)
    setAuthError(null)

    const { error } = await supabase.auth.signUp({ email, password })

    if (error) {
      setAuthError(error.message)
      setAuthPending(false)
      return
    }

    notify('success', 'Usuario creado. Si aplica, confirma el correo para ingresar.')
    setAuthPending(false)
  }, [notify])

  const handleLogout = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      notify('error', error.message)
      return
    }

    notify('success', 'Sesion finalizada')
  }, [notify])

  return { authReady, user, authPending, authError, handleSignIn, handleSignUp, handleLogout }
}
