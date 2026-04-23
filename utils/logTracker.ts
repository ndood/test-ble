/**
 * 日志跟踪工具
 * 用于从持久化存储中读取和跟踪调试日志
 */

import { readBleLogsFromStorage, BLE_LOG_STORAGE_KEY } from './bleLogs'

export interface LogEntry {
  timestamp: string
  content: string
  raw: string
}

/**
 * 从持久化存储读取最后 N 行日志
 */
export function getLastLogLines(count: number = 1000): LogEntry[] {
  try {
    const logs = readBleLogsFromStorage()
    const sliced = logs.slice(-count)

    return sliced.map((raw) => {
      // 日志格式: "2024-01-01T12:00:00.000Z [BLE] message"
      const match = raw.match(/^(\S{8,})\s+(.*)$/)
      if (match) {
        return {
          timestamp: match[1],
          content: match[2],
          raw
        }
      }
      return {
        timestamp: '',
        content: raw,
        raw
      }
    })
  } catch (error) {
    console.error('[LogTracker] 读取日志失败:', error)
    return []
  }
}

/**
 * 获取日志统计信息
 */
export function getLogStats(): {
  totalLines: number
  storageKey: string
  sampleLines: string[]
} {
  try {
    const logs = readBleLogsFromStorage()
    return {
      totalLines: logs.length,
      storageKey: BLE_LOG_STORAGE_KEY,
      sampleLines: logs.slice(-10)
    }
  } catch (error) {
    console.error('[LogTracker] 获取统计信息失败:', error)
    return {
      totalLines: 0,
      storageKey: BLE_LOG_STORAGE_KEY,
      sampleLines: []
    }
  }
}

/**
 * 导出日志为文本格式
 */
export function exportLogsAsText(count: number = 1000): string {
  const logs = getLastLogLines(count)
  return logs.map((entry) => entry.raw).join('\n')
}

/**
 * 搜索包含关键词的日志
 */
export function searchLogs(keyword: string, maxResults: number = 100): LogEntry[] {
  const logs = readBleLogsFromStorage()
  const results: LogEntry[] = []

  for (let i = logs.length - 1; i >= 0 && results.length < maxResults; i--) {
    const raw = logs[i]
    if (raw.toLowerCase().includes(keyword.toLowerCase())) {
      const match = raw.match(/^(\S{8,})\s+(.*)$/)
      results.push({
        timestamp: match ? match[1] : '',
        content: match ? match[2] : raw,
        raw
      })
    }
  }

  return results.reverse() // 按时间正序返回
}

/**
 * 获取特定时间范围的日志
 */
export function getLogsInTimeRange(startTime: number, endTime: number): LogEntry[] {
  const logs = readBleLogsFromStorage()
  const results: LogEntry[] = []

  for (const raw of logs) {
    const match = raw.match(/^(\S{8,})\s+(.*)$/)
    if (match) {
      const timestamp = new Date(match[1]).getTime()
      if (timestamp >= startTime && timestamp <= endTime) {
        results.push({
          timestamp: match[1],
          content: match[2],
          raw
        })
      }
    }
  }

  return results
}

/**
 * 打印日志摘要到控制台
 */
export function printLogSummary() {
  const stats = getLogStats()
  console.log('[LogTracker] ========== 日志摘要 ==========')
  console.log('[LogTracker] 存储键:', stats.storageKey)
  console.log('[LogTracker] 总行数:', stats.totalLines)
  console.log('[LogTracker] ========== 最后10条 ==========')
  stats.sampleLines.forEach((line, idx) => {
    console.log(`[LogTracker] [${idx + 1}]`, line)
  })
  console.log('[LogTracker] ========== 摘要结束 ==========')
}

/**
 * 实时日志跟踪器（轮询模式）
 * 用于在调试时定期输出新日志
 */
export class LogTracker {
  private intervalId: number | null = null
  private lastLogCount = 0
  private pollInterval = 2000 // 2秒轮询一次

  constructor(pollInterval: number = 2000) {
    this.pollInterval = pollInterval
  }

  /**
   * 启动跟踪
   */
  start(options: {
    onNewLogs?: (logs: LogEntry[]) => void
    maxDisplayLines?: number
  } = {}) {
    const { onNewLogs, maxDisplayLines = 20 } = options

    console.log('[LogTracker] 启动日志跟踪，轮询间隔:', this.pollInterval)

    // 初始化日志计数
    const logs = readBleLogsFromStorage()
    this.lastLogCount = logs.length

    this.intervalId = setInterval(() => {
      try {
        const currentLogs = readBleLogsFromStorage()
        const newLogs = currentLogs.slice(this.lastLogCount)

        if (newLogs.length > 0) {
          this.lastLogCount = currentLogs.length

          const entries = newLogs.map((raw) => {
            const match = raw.match(/^(\S{8,})\s+(.*)$/)
            if (match) {
              return {
                timestamp: match[1],
                content: match[2],
                raw
              }
            }
            return {
              timestamp: '',
              content: raw,
              raw
            }
          })

          // 打印新日志到控制台
          const displayLogs = entries.slice(-maxDisplayLines)
          displayLogs.forEach((entry) => {
            console.log('[LogTracker]', entry.raw)
          })

          // 触发回调
          if (onNewLogs) {
            onNewLogs(entries)
          }
        }
      } catch (error) {
        console.error('[LogTracker] 轮询错误:', error)
      }
    }, this.pollInterval) as unknown as number
  }

  /**
   * 停止跟踪
   */
  stop() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId)
      this.intervalId = null
      console.log('[LogTracker] 日志跟踪已停止')
    }
  }

  /**
   * 获取跟踪的日志数量
   */
  getTrackedCount(): number {
    try {
      const logs = readBleLogsFromStorage()
      return logs.length
    } catch {
      return 0
    }
  }
}

// 全局单例
let globalLogTracker: LogTracker | null = null

/**
 * 启动全局日志跟踪
 */
export function startGlobalLogTracking(pollInterval: number = 2000) {
  if (globalLogTracker) {
    console.log('[LogTracker] 全局跟踪已在运行')
    return globalLogTracker
  }

  globalLogTracker = new LogTracker(pollInterval)
  globalLogTracker.start({
    maxDisplayLines: 50,
    onNewLogs: (logs) => {
      // 可以在这里添加自定义处理逻辑
      // 比如过滤特定类型的日志
      const importantLogs = logs.filter((log) =>
        log.content.includes('[BLE]') ||
        log.content.includes('[ERROR]') ||
        log.content.includes('[WARN]')
      )
      if (importantLogs.length > 0) {
        console.log('[LogTracker] 重要日志:', importantLogs.length, '条')
      }
    }
  })

  return globalLogTracker
}

/**
 * 停止全局日志跟踪
 */
export function stopGlobalLogTracking() {
  if (globalLogTracker) {
    globalLogTracker.stop()
    globalLogTracker = null
  }
}

/**
 * 获取最后 N 行日志并打印到控制台
 */
export function dumpLastLogs(count: number = 100) {
  const logs = getLastLogLines(count)
  console.log(`[LogTracker] ========== 最后 ${logs.length} 条日志 ==========`)
  logs.forEach((entry, idx) => {
    console.log(`[LogTracker] [${idx + 1}] ${entry.raw}`)
  })
  console.log('[LogTracker] ========== 日志结束 ==========')
  return logs
}
