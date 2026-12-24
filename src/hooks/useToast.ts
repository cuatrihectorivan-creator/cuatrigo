import { useCallback, useEffect, useState } from 'react'

export type ToastType = 'error' | 'success'

export type Notify = (type: ToastType, message: string) => void

export interface ToastState {
  type: ToastType
  message: string
}

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)

  const notify = useCallback<Notify>((type, message) => {
    setToast({ type, message })
  }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setToast(null)
    }, toast?.type === 'error' ? 7000 : 3000)

    return () => {
      window.clearTimeout(timeout)
    }
  }, [toast])

  return { toast, notify }
}
