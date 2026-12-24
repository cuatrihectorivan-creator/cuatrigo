import type { PaymentMethod, PaymentStatus, SessionStatus } from '../types/domain'

export function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message)
  }

  return 'Ocurrio un error inesperado.'
}

export function shortTransactionId(id: string): string {
  const firstBlock = id.split('-')[0]
  return firstBlock.toUpperCase()
}

export function paymentStatusLabel(status: PaymentStatus): string {
  return status === 'paid' ? 'Pagado' : 'Pendiente'
}

export function paymentMethodLabel(method: PaymentMethod): string {
  if (method === 'cash') {
    return 'Efectivo'
  }
  if (method === 'nequi') {
    return 'Nequi'
  }
  return '-'
}

export function closedStatusLabel(status: SessionStatus): string {
  if (status === 'cancelled') {
    return 'Anulada'
  }
  if (status === 'completed') {
    return 'Completada'
  }
  if (status === 'paused') {
    return 'Pausada'
  }
  return 'Activa'
}
