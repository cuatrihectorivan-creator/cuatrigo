const BOGOTA_UTC_OFFSET = '-05:00'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function toBogotaDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = Number(parts.find((part) => part.type === 'year')?.value ?? '0')
  const month = Number(parts.find((part) => part.type === 'month')?.value ?? '1')
  const day = Number(parts.find((part) => part.type === 'day')?.value ?? '1')
  return `${year}-${pad2(month)}-${pad2(day)}`
}

export function toBogotaMonthKey(date: Date): string {
  const dayKey = toBogotaDateKey(date)
  return dayKey.slice(0, 7)
}

export function parseDayKey(dayKey: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    return null
  }

  const [yearStr, monthStr, dayStr] = dayKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  return { year, month, day }
}

export function dayRangeFromKey(dayKey: string): { startIso: string; endIso: string } {
  const parsed = parseDayKey(dayKey)
  const fallbackKey = toBogotaDateKey(new Date())
  const safeParsed = parsed ?? parseDayKey(fallbackKey)

  if (!safeParsed) {
    const now = new Date()
    const start = now.toISOString()
    return { startIso: start, endIso: start }
  }

  const start = new Date(
    `${safeParsed.year}-${pad2(safeParsed.month)}-${pad2(safeParsed.day)}T00:00:00${BOGOTA_UTC_OFFSET}`,
  )
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return { startIso: start.toISOString(), endIso: end.toISOString() }
}

export function monthRangeFromKey(monthKey: string): { startIso: string; endIso: string } {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)

  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    const now = new Date()
    const fallback = toBogotaMonthKey(now)
    return monthRangeFromKey(fallback)
  }

  const nextMonthYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1

  // Rango mensual alineado a America/Bogota (UTC-5) para que cierre contable coincida con la operacion local.
  const start = new Date(`${yearStr}-${monthStr.padStart(2, '0')}-01T00:00:00${BOGOTA_UTC_OFFSET}`)
  const end = new Date(
    `${String(nextMonthYear)}-${String(nextMonth).padStart(2, '0')}-01T00:00:00${BOGOTA_UTC_OFFSET}`,
  )

  return { startIso: start.toISOString(), endIso: end.toISOString() }
}

export function monthLabelFromKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const date = new Date(Date.UTC(year, month - 1, 1))

  return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(date)
}

export function dayLabelFromKey(dayKey: string): string {
  const parsed = parseDayKey(dayKey)
  if (!parsed) {
    return dayKey
  }
  const dayDate = new Date(
    `${parsed.year}-${pad2(parsed.month)}-${pad2(parsed.day)}T00:00:00${BOGOTA_UTC_OFFSET}`,
  )
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(dayDate)
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return toBogotaMonthKey(new Date())
  }
  const base = new Date(Date.UTC(year, month - 1, 1))
  base.setUTCMonth(base.getUTCMonth() + deltaMonths)
  const shiftedYear = base.getUTCFullYear()
  const shiftedMonth = base.getUTCMonth() + 1
  return `${shiftedYear}-${pad2(shiftedMonth)}`
}

export type FinanceRangeMode = 'today' | 'day' | 'month' | 'range'
