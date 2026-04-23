/**
 * BLE 结构化日志工具
 *
 * 提供统一的日志格式，便于调试和分析
 */

/**
 * 日志级别
 */
export enum LogLevel {
	DEBUG = 0,
	INFO = 1,
	WARN = 2,
	ERROR = 3,
	SILENT = 4
}

/**
 * 日志模块
 */
export enum LogModule {
	STATE = 'STATE',
	CONNECTION = 'CONN',
	SCAN = 'SCAN',
	DATA = 'DATA',
	UPLOAD = 'UPLOAD',
	STORAGE = 'STORAGE',
	RESOURCE = 'RES',
	ERROR = 'ERROR',
	PERF = 'PERF',
	RETRY = 'RETRY'
}

/**
 * 日志配置
 */
interface LoggerConfig {
	minLevel: LogLevel
	enableTimestamp: boolean
	enableModulePrefix: boolean
	enableStackTrace: boolean
	enableModuleName?: boolean
	customFilters?: RegExp[]
}

/**
 * 当前日志配置
 */
let config: LoggerConfig = {
	minLevel: process.env.NODE_ENV === 'production' ? LogLevel.INFO : LogLevel.DEBUG,
	enableTimestamp: true,
	enableModulePrefix: true,
	enableStackTrace: false,
	customFilters: undefined
}

/**
 * 采样率配置（生产环境可降低采样率减少性能开销）
 */
let sampleRate = 1.0 // 1.0 = 100%, 0.1 = 10%

/**
 * 模块颜色映射（用于控制台输出）
 */
const MODULE_COLORS: Record<LogModule, string> = {
	[LogModule.STATE]: '#9C27B0',
	[LogModule.CONNECTION]: '#2196F3',
	[LogModule.SCAN]: '#4CAF50',
	[LogModule.DATA]: '#FF9800',
	[LogModule.UPLOAD]: '#F44336',
	[LogModule.STORAGE]: '#795548',
	[LogModule.RESOURCE]: '#607D8B',
	[LogModule.ERROR]: '#D32F2F',
	[LogModule.PERF]: '#FFEB3B',
	[LogModule.RETRY]: '#FF9800'
}

/**
 * 日志级别颜色
 */
const LEVEL_COLORS: Record<LogLevel, string> = {
	[LogLevel.DEBUG]: '#9E9E9E',
	[LogLevel.INFO]: '#2196F3',
	[LogLevel.WARN]: '#FF9800',
	[LogLevel.ERROR]: '#F44336',
	[LogLevel.SILENT]: '#9E9E9E'
}

/**
 * 日志条目
 */
export interface LogEntry {
	timestamp: number
	level: LogLevel
	module: LogModule
	message: string
	data?: any
	stackTrace?: string
}

/**
 * 日志历史（用于调试）
 */
const logHistory: LogEntry[] = []
const MAX_LOG_HISTORY = 500

/**
 * 设置日志配置
 */
export function configureLogger(options: Partial<LoggerConfig>): void {
	config = { ...config, ...options }
	console.log('[BLE][Logger] 日志配置已更新', config)
}

/**
 * 设置采样率
 */
export function setLoggerSampleRate(rate: number): void {
	sampleRate = Math.max(0, Math.min(1, rate))
	console.log('[BLE][Logger] 采样率已更新', { sampleRate })
}

/**
 * 获取采样率
 */
export function getLoggerSampleRate(): number {
	return sampleRate
}

/**
 * 获取日志配置
 */
export function getLoggerConfig(): LoggerConfig {
	return { ...config }
}

/**
 * 启用调试模式
 */
export function enableDebugMode(): void {
	config.minLevel = LogLevel.DEBUG
	config.enableStackTrace = true
	console.log('[BLE][Logger] 调试模式已启用')
}

/**
 * 禁用调试模式
 */
export function disableDebugMode(): void {
	config.minLevel = LogLevel.INFO
	config.enableStackTrace = false
	console.log('[BLE][Logger] 调试模式已禁用')
}

/**
 * 核心日志函数
 */
function log(
	level: LogLevel,
	module: LogModule,
	message: string,
	data?: any
): void {
	// 检查日志级别
	if (level < config.minLevel) {
		return
	}

	// 采样率检查（ERROR 级别不受采样影响）
	if (level < LogLevel.ERROR && sampleRate < 1.0) {
		if (Math.random() > sampleRate) {
			return
		}
	}

	// 检查自定义过滤器
	if (config.customFilters) {
		const fullMessage = `[BLE][${module}] ${message}`
		const matchesFilter = config.customFilters.some(filter => filter.test(fullMessage))
		if (!matchesFilter) {
			return
		}
	}

	// 创建日志条目
	const entry: LogEntry = {
		timestamp: Date.now(),
		level,
		module,
		message,
		data
	}

	// 记录历史（带内存保护）
	logHistory.push(entry)
	if (logHistory.length > MAX_LOG_HISTORY) {
		// 移除最旧的日志（批量移除以提高性能）
		const removeCount = Math.min(100, logHistory.length - MAX_LOG_HISTORY)
		logHistory.splice(0, removeCount)
	}

	// 格式化输出
	const levelName = LogLevel[level]
	const moduleName = `[${module}]`

	const timestamp = config.enableTimestamp
		? `[${new Date(entry.timestamp).toISOString().slice(11, 23)}] `
		: ''

	const modulePrefix = config.enableModuleName ? moduleName : ''

	// 选择输出方法
	const logMethod =
		level === LogLevel.ERROR ? console.error :
		level === LogLevel.WARN ? console.warn :
		level === LogLevel.INFO ? console.info :
		level === LogLevel.DEBUG ? console.log :
		console.log

	// 输出日志（带颜色）
	if (typeof console !== 'undefined' && typeof console.log === 'function') {
		const levelColor = LEVEL_COLORS[level]
		const moduleColor = MODULE_COLORS[module]

		const logArgs = [
			`%c${timestamp}${modulePrefix}${message}`,
			`color: ${levelColor}; font-weight: bold`
		]

		if (module !== LogModule.ERROR) {
			logArgs.push(`%c${moduleName}`, `color: ${moduleColor}`)
		}

		if (data !== undefined) {
			logArgs.push(data)
		}

		logMethod(...logArgs)
	}

	// 输出堆栈跟踪（如果启用）
	if (config.enableStackTrace && level >= LogLevel.WARN) {
		const stack = new Error().stack?.split('\n').slice(2, 4).join('\n')
		if (stack) {
			console.log(`[BLE][Logger] 堆栈跟踪:\n${stack}`)
		}
	}
}

/**
 * DEBUG 级别日志
 */
export function logDebug(module: LogModule, message: string, data?: any): void {
	log(LogLevel.DEBUG, module, message, data)
}

/**
 * INFO 级别日志
 */
export function logInfo(module: LogModule, message: string, data?: any): void {
	log(LogLevel.INFO, module, message, data)
}

/**
 * WARN 级别日志
 */
export function logWarn(module: LogModule, message: string, data?: any): void {
	log(LogLevel.WARN, module, message, data)
}

/**
 * ERROR 级别日志
 */
export function logError(module: LogModule, message: string, data?: any): void {
	log(LogLevel.ERROR, module, message, data)
}

/**
 * 获取日志历史
 */
export function getLogHistory(options?: {
	limit?: number
	level?: LogLevel
	module?: LogModule
}): LogEntry[] {
	let filtered = [...logHistory]

	// 按级别过滤
	if (options?.level !== undefined) {
		filtered = filtered.filter(entry => entry.level >= options.level)
	}

	// 按模块过滤
	if (options?.module !== undefined) {
		filtered = filtered.filter(entry => entry.module === options.module)
	}

	// 限制数量
	if (options?.limit !== undefined) {
		filtered = filtered.slice(-options.limit)
	}

	return filtered
}

/**
 * 清空日志历史
 */
export function clearLogHistory(): void {
	logHistory.length = 0
	console.log('[BLE][Logger] 日志历史已清空')
}

/**
 * 导出日志历史
 */
export function exportLogHistory(): string {
	const logs = logHistory.map(entry => {
		const timestamp = new Date(entry.timestamp).toISOString()
		const level = LogLevel[entry.level]
		const module = LogModule[entry.module]
		const data = entry.data ? ` ${JSON.stringify(entry.data)}` : ''
		return `${timestamp} [${level}] [${module}] ${entry.message}${data}`
	}).join('\n')

	return logs
}

/**
 * 创建模块专用的日志器
 */
export function createModuleLogger(module: LogModule) {
	return {
		debug: (message: string, data?: any) => logDebug(module, message, data),
		info: (message: string, data?: any) => logInfo(module, message, data),
		warn: (message: string, data?: any) => logWarn(module, message, data),
		error: (message: string, data?: any) => logError(module, message, data)
	}
}

/**
 * 预配置的模块日志器
 */
export const logger = {
	state: createModuleLogger(LogModule.STATE),
	connection: createModuleLogger(LogModule.CONNECTION),
	scan: createModuleLogger(LogModule.SCAN),
	data: createModuleLogger(LogModule.DATA),
	upload: createModuleLogger(LogModule.UPLOAD),
	storage: createModuleLogger(LogModule.STORAGE),
	resource: createModuleLogger(LogModule.RESOURCE),
	error: createModuleLogger(LogModule.ERROR),
	perf: createModuleLogger(LogModule.PERF),
	retry: createModuleLogger(LogModule.RETRY)
}

/**
 * 性能追踪日志器
 */
export class PerformanceTracker {
	private operations = new Map<string, number[]>()

	/**
	 * 开始追踪操作
	 */
	start(operation: string): () => void {
		const startTime = Date.now()
		return () => {
			const duration = Date.now() - startTime

			if (!this.operations.has(operation)) {
				this.operations.set(operation, [])
			}

			this.operations.get(operation)!.push(duration)

			// 记录性能日志
			const count = this.operations.get(operation)!.length
			const avg = this.operations.get(operation)!.reduce((a, b) => a + b, 0) / count

			if (duration > avg * 2) {
				// 如果本次耗时超过平均值的2倍，记录警告
				logger.perf.warn(`${operation} 耗时较长`, {
					duration,
					average: avg,
					count
				})
			}
		}
	}

	/**
	 * 获取操作统计
	 */
	getStats(operation?: string): Record<string, { count: number; avg: number; min: number; max: number }> | null {
		if (operation) {
			const durations = this.operations.get(operation)
			if (!durations || durations.length === 0) {
				return null
			}

			const sorted = [...durations].sort((a, b) => a - b)

			return {
				[operation]: {
					count: durations.length,
					avg: durations.reduce((a, b) => a + b, 0) / durations.length,
					min: sorted[0],
					max: sorted[sorted.length - 1]
				}
			}
		}

		// 返回所有操作的统计
		const result: Record<string, { count: number; avg: number; min: number; max: number }> = {}

		for (const [op, durations] of this.operations.entries()) {
			if (durations.length > 0) {
				const sorted = [...durations].sort((a, b) => a - b)
				result[op] = {
					count: durations.length,
					avg: durations.reduce((a, b) => a + b, 0) / durations.length,
					min: sorted[0],
					max: sorted[sorted.length - 1]
				}
			}
		}

		return result
	}

	/**
	 * 清空统计数据
	 */
	clear(): void {
		this.operations.clear()
	}

	/**
	 * 获取诊断信息
	 */
	getDiagnostics(): {
		totalOperations: number
		slowestOperation: string
		fastestOperation: string
	} {
		const allStats = this.getStats()
		if (!allStats) {
			return {
				totalOperations: 0,
				slowestOperation: 'N/A',
				fastestOperation: 'N/A'
			}
		}

		let slowest = { name: 'N/A', avg: 0 }
		let fastest = { name: 'N/A', avg: Infinity }

		for (const [op, stats] of Object.entries(allStats)) {
			if (stats.avg > slowest.avg) {
				slowest = { name: op, avg: stats.avg }
			}
			if (stats.avg < fastest.avg) {
				fastest = { name: op, avg: stats.avg }
			}
		}

		return {
			totalOperations: Object.keys(allStats).length,
			slowestOperation: slowest.name !== 'N/A' ? `${slowest.name} (${slowest.avg.toFixed(2)}ms)` : 'N/A',
			fastestOperation: fastest.name !== 'N/A' ? `${fastest.name} (${fastest.avg.toFixed(2)}ms)` : 'N/A'
		}
	}
}

/**
 * 全局性能追踪器实例
 */
export const perfTracker = new PerformanceTracker()
