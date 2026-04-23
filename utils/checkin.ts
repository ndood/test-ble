// Daily check-in utility with local storage
// Storage format: array of date keys in 'YYYY-MM-DD'

const STORAGE_KEY = 'CHECKIN_DATES_V1'

export type CheckinStats = {
  totalDays: number
  streakDays: number
  lastDate: string | null
  history: string[]
}

export function formatDateKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map((n) => parseInt(n, 10))
  return new Date(y, (m || 1) - 1, d || 1)
}

function loadHistory(): string[] {
  try {
    const arr = uni.getStorageSync(STORAGE_KEY)
    if (Array.isArray(arr)) {
      return arr.filter((s) => typeof s === 'string')
    }
  } catch (e) {}
  return []
}

function saveHistory(history: string[]) {
  try {
    uni.setStorageSync(STORAGE_KEY, history)
  } catch (e) {}
}

export function isCheckedToday(): boolean {
  const history = loadHistory()
  const today = formatDateKey()
  return history.includes(today)
}

export function checkInToday(): boolean {
  const today = formatDateKey()
  const history = loadHistory()
  if (history.includes(today)) {
    return false
  }
  const newHistory = Array.from(new Set([...history, today])).sort()
  saveHistory(newHistory)
  return true
}

export function getStats(): CheckinStats {
  const history = loadHistory().sort()
  const totalDays = history.length
  let streakDays = 0
  let lastDate: string | null = null

  if (history.length > 0) {
    const set = new Set(history)
    const today = formatDateKey()
    // Use today if already checked, otherwise use the most recent check-in day
    lastDate = set.has(today) ? today : history[history.length - 1]

    let curr = parseDateKey(lastDate)
    streakDays = 1

    while (true) {
      const prev = new Date(
        curr.getFullYear(),
        curr.getMonth(),
        curr.getDate() - 1
      )
      const key = formatDateKey(prev)
      if (set.has(key)) {
        streakDays += 1
        curr = prev
      } else {
        break
      }
    }
  }

  return { totalDays, streakDays, lastDate, history }
}

export function resetCheckin() {
  saveHistory([])
}

// 根据云端打卡状态同步本地存储
export function syncCheckinFromCloud(isChecked: boolean) {
  const today = formatDateKey()
  const history = loadHistory()
  const hasToday = history.includes(today)

  if (isChecked && !hasToday) {
    // 云端已打卡，本地没有，添加今天
    const newHistory = Array.from(new Set([...history, today])).sort()
    saveHistory(newHistory)
  } else if (!isChecked && hasToday) {
    // 云端未打卡，本地有今天，移除今天
    const newHistory = history.filter((d) => d !== today)
    saveHistory(newHistory)
  }
  // 其他情况保持一致，不需要修改
}
