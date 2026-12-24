import { useCallback, useMemo, useState } from 'react'
import {
  dayLabelFromKey,
  dayRangeFromKey,
  monthLabelFromKey,
  monthRangeFromKey,
  parseDayKey,
  shiftMonthKey,
  toBogotaDateKey,
  toBogotaMonthKey,
} from '../lib/dates'
import type { FinanceRangeMode } from '../lib/dates'

export function useFinanceRange() {
  const [financeRangeMode, setFinanceRangeMode] = useState<FinanceRangeMode>('today')
  const [selectedDay, setSelectedDay] = useState(() => toBogotaDateKey(new Date()))
  const [selectedMonth, setSelectedMonth] = useState(() => toBogotaMonthKey(new Date()))
  const [rangeStartDay, setRangeStartDay] = useState(() => {
    const today = new Date()
    const start = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000)
    return toBogotaDateKey(start)
  })
  const [rangeEndDay, setRangeEndDay] = useState(() => toBogotaDateKey(new Date()))
  const [rangeMonthsBack, setRangeMonthsBack] = useState(1)

  const financeRange = useMemo(() => {
    const todayKey = toBogotaDateKey(new Date())

    if (financeRangeMode === 'today') {
      const { startIso, endIso } = dayRangeFromKey(todayKey)
      return {
        startIso,
        endIso,
        label: `Hoy (${dayLabelFromKey(todayKey)})`,
        fileSuffix: todayKey,
      }
    }

    if (financeRangeMode === 'day') {
      const key = parseDayKey(selectedDay) ? selectedDay : todayKey
      const { startIso, endIso } = dayRangeFromKey(key)
      return {
        startIso,
        endIso,
        label: dayLabelFromKey(key),
        fileSuffix: key,
      }
    }

    if (financeRangeMode === 'month') {
      const key = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : toBogotaMonthKey(new Date())
      const { startIso, endIso } = monthRangeFromKey(key)
      return {
        startIso,
        endIso,
        label: monthLabelFromKey(key),
        fileSuffix: key,
      }
    }

    const validStart = parseDayKey(rangeStartDay) ? rangeStartDay : todayKey
    const validEnd = parseDayKey(rangeEndDay) ? rangeEndDay : todayKey
    const orderedStart = validStart <= validEnd ? validStart : validEnd
    const orderedEnd = validStart <= validEnd ? validEnd : validStart
    const start = dayRangeFromKey(orderedStart)
    const end = dayRangeFromKey(orderedEnd)
    return {
      startIso: start.startIso,
      endIso: end.endIso,
      label: `${dayLabelFromKey(orderedStart)} - ${dayLabelFromKey(orderedEnd)}`,
      fileSuffix: `${orderedStart}_${orderedEnd}`,
    }
  }, [financeRangeMode, rangeEndDay, rangeStartDay, selectedDay, selectedMonth])

  const handleApplyLastMonthsRange = useCallback(() => {
    const months = Number.isFinite(rangeMonthsBack) ? Math.floor(rangeMonthsBack) : 1
    const safeMonths = Math.min(24, Math.max(1, months))
    const todayKey = toBogotaDateKey(new Date())
    const currentMonthKey = todayKey.slice(0, 7)
    const startMonthKey = shiftMonthKey(currentMonthKey, -(safeMonths - 1))
    setRangeStartDay(`${startMonthKey}-01`)
    setRangeEndDay(todayKey)
    setFinanceRangeMode('range')
  }, [rangeMonthsBack])

  return {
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
  }
}
