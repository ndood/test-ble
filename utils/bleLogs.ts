export const BLE_LOG_STORAGE_KEY = 'BLE_LIVE_DATA_FLOW'
export const BLE_LOG_MAX_ENTRIES = 5000

function ensureLogArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter((entry) => typeof entry === 'string') as string[]
}

export function formatBleLogRecord(content: string, timestamp?: number): string {
  const ts = Number.isFinite(timestamp as number) ? Number(timestamp) : Date.now()
  const iso = new Date(ts).toISOString()
  return `${iso} ${String(content || '')}`
}

export function readBleLogsFromStorage(): string[] {
  try {
    const stored = uni.getStorageSync(BLE_LOG_STORAGE_KEY)
    const normalized = ensureLogArray(stored)
    return normalized.slice(-BLE_LOG_MAX_ENTRIES)
  } catch (error) {
    console.log('[BLE][LOG] read failed', error)
    return []
  }
}

export function persistBleLogRecord(record: string) {
  try {
    const logs = readBleLogsFromStorage()
    const last = logs.length ? logs[logs.length - 1] : null
    if (last === record) {
      return
    }
    logs.push(record)
    if (logs.length > BLE_LOG_MAX_ENTRIES) {
      logs.splice(0, logs.length - BLE_LOG_MAX_ENTRIES)
    }
    uni.setStorageSync(BLE_LOG_STORAGE_KEY, logs)
  } catch (error) {
    console.log('[BLE][LOG] write failed', error)
  }
}

export function appendBleLogToStorage(content: string, options: { timestamp?: number } = {}) {
  if (typeof content !== 'string' || !content.trim()) {
    return ''
  }
  const record = formatBleLogRecord(content, options.timestamp)
  persistBleLogRecord(record)
  return record
}

export function clearBleLogsStorage() {
  try {
    uni.removeStorageSync(BLE_LOG_STORAGE_KEY)
  } catch (error) {
    console.log('[BLE][LOG] clear failed', error)
  }
}
