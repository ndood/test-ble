// Simple local daily reminder service for check-in
// Works on App (app-plus) via plus.push local notifications and on H5 via Web Notification API when page is open

const STORAGE_KEY = 'CHECKIN_REMINDER_SETTINGS_V1'

export type ReminderSettings = {
  enabled: boolean
  time: string // HH:mm
}

let timer: number | null = null

function defaultSettings(): ReminderSettings {
  return { enabled: true, time: '08:00' }
}

export function loadSettings(): ReminderSettings {
  try {
    const s = uni.getStorageSync(STORAGE_KEY)
    if (s && typeof s === 'object' && typeof s.enabled === 'boolean' && typeof s.time === 'string') {
      return { enabled: s.enabled, time: s.time }
    }
    // migrate legacy key
    const legacy = uni.getStorageSync('reminderTime')
    if (typeof legacy === 'string' && /\d{2}:\d{2}/.test(legacy)) {
      const settings = { enabled: true, time: legacy }
      uni.setStorageSync(STORAGE_KEY, settings)
      return settings
    }
  } catch (e) {}
  return defaultSettings()
}

function saveSettings(s: ReminderSettings) {
  try { uni.setStorageSync(STORAGE_KEY, s) } catch (e) {}
}

function parseTime(time: string): { h: number; m: number } {
  const [hh, mm] = time.split(':')
  const h = Math.min(23, Math.max(0, parseInt(hh, 10) || 0))
  const m = Math.min(59, Math.max(0, parseInt(mm, 10) || 0))
  return { h, m }
}

function msUntilNext(time: string): number {
  const { h, m } = parseTime(time)
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0)
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1)
  }
  return next.getTime() - now.getTime()
}

function triggerNotification() {
  const title = '打卡提醒'
  const body = '该打卡啦！坚持就是胜利💪'
  // App (app-plus) local push
  const isAppPlus = typeof plus !== 'undefined'
  if (isAppPlus && plus && plus.push && typeof plus.push.createMessage === 'function') {
    try {
      plus.push.createMessage(body, 'checkin', {
        title,
        cover: false,
        sound: 'system',
        vibrate: true
      })
      return
    } catch (e) { /* fall through */ }
  }
  // H5 Web Notification
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') {
      try {
        const n = new Notification(title, {
          body,
          icon: '/static/logo.png'
        })
        setTimeout(() => n.close && n.close(), 5000)
        return
      } catch (e) { /* fall through */ }
    }
  }
  // Fallback: in-app toast
  uni.showToast({ title: body, icon: 'none' })
}

function clearTimer() {
  if (timer) {
    try { clearTimeout(timer as any) } catch (e) {}
    timer = null
  }
}

function scheduleNext(time: string) {
  clearTimer()
  const delay = msUntilNext(time)
  timer = setTimeout(() => {
    triggerNotification()
    // schedule next day
    scheduleNext(time)
  }, delay) as any
}

export async function ensureWebNotificationPermissionIfNeeded() {
  if (typeof Notification === 'undefined') return
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission() } catch (e) {}
  }
}

export function startReminderService() {
  const s = loadSettings()
  if (!s.enabled) {
    clearTimer()
    return
  }
  // For H5, ensure permission to show notifications
  ensureWebNotificationPermissionIfNeeded()
  scheduleNext(s.time)
}

export function setReminderEnabled(enabled: boolean) {
  const s = loadSettings()
  const next = { ...s, enabled }
  saveSettings(next)
  if (enabled) {
    startReminderService()
  } else {
    clearTimer()
  }
}

export function setReminderTime(time: string) {
  const s = loadSettings()
  const next = { ...s, time }
  saveSettings(next)
  if (next.enabled) {
    startReminderService()
  }
}
