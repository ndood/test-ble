/**
 * bleLogger.ts 单元测试
 *
 * 测试日志级别、模块、性能追踪等功能
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
const vi = jest
import {
	LogLevel,
	LogModule,
	LogEntry,
	configureLogger,
	getLoggerConfig,
	enableDebugMode,
	disableDebugMode,
	logDebug,
	logInfo,
	logWarn,
	logError,
	getLogHistory,
	clearLogHistory,
	exportLogHistory,
	createModuleLogger,
	logger,
	perfTracker,
	setLoggerSampleRate,
	getLoggerSampleRate
} from '../utils/bleLogger'

// Mock console
const mockConsole = {
	log: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn()
}

beforeEach(() => {
	// Mock console
	global.console = mockConsole as any
	// 清空日志历史
	clearLogHistory()
})

afterEach(() => {
	vi.clearAllMocks()
})

describe('bleLogger - 日志级别测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该正确设置日志级别', () => {
		configureLogger({ minLevel: LogLevel.WARN })

		const config = getLoggerConfig()
		expect(config.minLevel).toBe(LogLevel.WARN)
	})

	it('DEBUG 级别应该记录所有日志', () => {
		configureLogger({ minLevel: LogLevel.DEBUG })

		logDebug(LogModule.STATE, 'debug message')
		logInfo(LogModule.STATE, 'info message')
		logWarn(LogModule.STATE, 'warn message')
		logError(LogModule.STATE, 'error message')

		expect(mockConsole.log).toHaveBeenCalled()
		expect(mockConsole.info).toHaveBeenCalled()
		expect(mockConsole.warn).toHaveBeenCalled()
		expect(mockConsole.error).toHaveBeenCalled()
	})

	it('INFO 级别不应该记录 DEBUG 日志', () => {
		configureLogger({ minLevel: LogLevel.INFO })

		logDebug(LogModule.STATE, 'debug message')
		logInfo(LogModule.STATE, 'info message')

		expect(mockConsole.log).not.toHaveBeenCalled() // DEBUG 使用 console.log
		expect(mockConsole.info).toHaveBeenCalled()
	})

	it('ERROR 级别只应该记录错误日志', () => {
		configureLogger({ minLevel: LogLevel.ERROR })

		logDebug(LogModule.STATE, 'debug message')
		logInfo(LogModule.STATE, 'info message')
		logWarn(LogModule.STATE, 'warn message')
		logError(LogModule.STATE, 'error message')

		expect(mockConsole.log).not.toHaveBeenCalled()
		expect(mockConsole.info).not.toHaveBeenCalled()
		expect(mockConsole.warn).not.toHaveBeenCalled()
		expect(mockConsole.error).toHaveBeenCalled()
	})

	it('SILENT 级别不应该记录任何日志', () => {
		configureLogger({ minLevel: LogLevel.SILENT })

		logDebug(LogModule.STATE, 'debug message')
		logInfo(LogModule.STATE, 'info message')
		logWarn(LogModule.STATE, 'warn message')
		logError(LogModule.STATE, 'error message')

		expect(mockConsole.log).not.toHaveBeenCalled()
		expect(mockConsole.info).not.toHaveBeenCalled()
		expect(mockConsole.warn).not.toHaveBeenCalled()
		expect(mockConsole.error).not.toHaveBeenCalled()
	})
})

describe('bleLogger - 调试模式测试', () => {
	it('启用调试模式应该设置 DEBUG 级别', () => {
		enableDebugMode()

		const config = getLoggerConfig()
		expect(config.minLevel).toBe(LogLevel.DEBUG)
		expect(config.enableStackTrace).toBe(true)
	})

	it('禁用调试模式应该设置 INFO 级别', () => {
		disableDebugMode()

		const config = getLoggerConfig()
		expect(config.minLevel).toBe(LogLevel.INFO)
		expect(config.enableStackTrace).toBe(false)
	})
})

describe('bleLogger - 模块日志测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该创建模块专用日志器', () => {
		const stateLogger = createModuleLogger(LogModule.STATE)

		stateLogger.debug('debug message')
		stateLogger.info('info message')
		stateLogger.warn('warn message')
		stateLogger.error('error message')

		expect(mockConsole.log).toHaveBeenCalled()
		expect(mockConsole.info).toHaveBeenCalled()
		expect(mockConsole.warn).toHaveBeenCalled()
		expect(mockConsole.error).toHaveBeenCalled()
	})

	it('全局 logger 应该包含所有模块', () => {
		expect(logger.state).toBeDefined()
		expect(logger.connection).toBeDefined()
		expect(logger.scan).toBeDefined()
		expect(logger.data).toBeDefined()
		expect(logger.upload).toBeDefined()
		expect(logger.storage).toBeDefined()
		expect(logger.resource).toBeDefined()
		expect(logger.error).toBeDefined()
		expect(logger.perf).toBeDefined()
		expect(logger.retry).toBeDefined()
	})

	it('模块日志器应该正确工作', () => {
		logger.state.info('state message')
		logger.connection.info('connection message')

		expect(mockConsole.info).toHaveBeenCalledTimes(2)
	})
})

describe('bleLogger - 日志历史测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该记录日志历史', () => {
		logInfo(LogModule.STATE, 'message 1')
		logInfo(LogModule.STATE, 'message 2')

		const history = getLogHistory()
		expect(history).toHaveLength(2)
		expect(history[0].message).toBe('message 1')
		expect(history[1].message).toBe('message 2')
	})

	it('应该限制历史记录数量', () => {
		// 记录超过限制的日志（MAX_LOG_HISTORY = 500）
		for (let i = 0; i < 510; i++) {
			logInfo(LogModule.STATE, `message ${i}`)
		}

		const history = getLogHistory()
		expect(history.length).toBeLessThanOrEqual(500)
	})

	it('应该能够按级别过滤历史', () => {
		logDebug(LogModule.STATE, 'debug message')
		logInfo(LogModule.STATE, 'info message')
		logWarn(LogModule.STATE, 'warn message')
		logError(LogModule.STATE, 'error message')

		const warnHistory = getLogHistory({ level: LogLevel.WARN })
		expect(warnHistory).toHaveLength(2) // WARN + ERROR
	})

	it('应该能够按模块过滤历史', () => {
		logInfo(LogModule.STATE, 'state message')
		logInfo(LogModule.CONNECTION, 'connection message')

		const stateHistory = getLogHistory({ module: LogModule.STATE })
		expect(stateHistory).toHaveLength(1)
		expect(stateHistory[0].module).toBe(LogModule.STATE)
	})

	it('应该能够限制返回数量', () => {
		for (let i = 0; i < 10; i++) {
			logInfo(LogModule.STATE, `message ${i}`)
		}

		const last5 = getLogHistory({ limit: 5 })
		expect(last5).toHaveLength(5)
		expect(last5[0].message).toBe('message 5') // 最后 5 条
	})

	it('应该能够清空历史', () => {
		logInfo(LogModule.STATE, 'message 1')
		logInfo(LogModule.STATE, 'message 2')

		clearLogHistory()

		const history = getLogHistory()
		expect(history).toHaveLength(0)
	})

	it('应该能够导出历史为字符串', () => {
		logInfo(LogModule.STATE, 'test message')

		const exported = exportLogHistory()
		expect(exported).toContain('test message')
		expect(exported).toContain('[INFO]')
		expect(exported).toContain('[STATE]')
	})
})

describe('bleLogger - 采样率测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该能够设置采样率', () => {
		setLoggerSampleRate(0.5)

		expect(getLoggerSampleRate()).toBe(0.5)
	})

	it('应该限制采样率在 0-1 之间', () => {
		setLoggerSampleRate(1.5)
		expect(getLoggerSampleRate()).toBe(1)

		setLoggerSampleRate(-0.5)
		expect(getLoggerSampleRate()).toBe(0)
	})

	it('采样率应该影响日志记录', () => {
		setLoggerSampleRate(0) // 0% 采样

		for (let i = 0; i < 100; i++) {
			logInfo(LogModule.STATE, `message ${i}`)
		}

		// 只有少量日志可能被记录（误差范围内）
		expect(mockConsole.info).not.toHaveBeenCalled()
	})

	it('ERROR 级别不应该受采样率影响', () => {
		setLoggerSampleRate(0) // 0% 采样

		logInfo(LogModule.STATE, 'info message')
		logError(LogModule.STATE, 'error message')

		expect(mockConsole.info).not.toHaveBeenCalled() // INFO 被采样过滤
		expect(mockConsole.error).toHaveBeenCalled() // ERROR 不受采样影响
	})
})

describe('bleLogger - 性能追踪测试', () => {
	beforeEach(() => {
		// 清空性能追踪器
		perfTracker.clear()
	})

	it('应该能够追踪操作性能', () => {
		const stop = perfTracker.start('test_operation')

		// 模拟操作
		const start = Date.now()
		while (Date.now() - start < 10) {
			// 等待 10ms
		}

		stop()

		const stats = perfTracker.getStats('test_operation')
		expect(stats).toBeDefined()
		if (stats) {
			expect(stats.test_operation).toBeDefined()
			expect(stats.test_operation.count).toBe(1)
		}
	})

	it('应该计算平均耗时', () => {
		const stop1 = perfTracker.start('test_operation')
		// 模拟 10ms 操作
		const start1 = Date.now()
		while (Date.now() - start1 < 10) {}
		stop1()

		const stop2 = perfTracker.start('test_operation')
		// 模拟 20ms 操作
		const start2 = Date.now()
		while (Date.now() - start2 < 20) {}
		stop2()

		const stats = perfTracker.getStats('test_operation')
		expect(stats?.test_operation.avg).toBeGreaterThan(10)
		expect(stats?.test_operation.avg).toBeLessThan(25)
	})

	it('应该能够获取所有操作统计', () => {
		perfTracker.start('op1')()
		perfTracker.start('op2')()

		const allStats = perfTracker.getStats()
		expect(Object.keys(allStats)).toContain('op1')
		expect(Object.keys(allStats)).toContain('op2')
	})

	it('应该能够清空统计数据', () => {
		perfTracker.start('test_operation')()

		perfTracker.clear()

		const stats = perfTracker.getStats('test_operation')
		expect(stats).toBeNull()
	})

	it('应该能够获取诊断信息', () => {
		perfTracker.start('fast_op')()
		const stopSlow = perfTracker.start('slow_op')
		// 慢操作
		const start = Date.now()
		while (Date.now() - start < 50) {}
		stopSlow()

		const diagnostics = perfTracker.getDiagnostics()
		expect(diagnostics.totalOperations).toBe(2)
		expect(diagnostics.slowestOperation).toContain('slow_op')
	})
})

describe('bleLogger - 边界条件测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该处理空消息', () => {
		expect(() => logInfo(LogModule.STATE, '')).not.toThrow()
	})

	it('应该处理特殊字符', () => {
		expect(() => logInfo(LogModule.STATE, '测试中文\n\r\t')).not.toThrow()
	})

	it('应该处理大数据', () => {
		const largeData = { data: 'x'.repeat(10000) }
		expect(() => logInfo(LogModule.STATE, 'message', largeData)).not.toThrow()
	})

	it('应该处理循环引用数据', () => {
		const circular: any = { a: 1 }
		circular.self = circular

		// 应该能处理，不会崩溃
		expect(() => logInfo(LogModule.STATE, 'message', circular)).not.toThrow()
	})
})

describe('bleLogger - 配置测试', () => {
	it('应该支持自定义配置', () => {
		configureLogger({
			minLevel: LogLevel.WARN,
			enableTimestamp: false,
			enableModulePrefix: false,
			enableStackTrace: true
		})

		const config = getLoggerConfig()
		expect(config.minLevel).toBe(LogLevel.WARN)
		expect(config.enableTimestamp).toBe(false)
		expect(config.enableModulePrefix).toBe(false)
		expect(config.enableStackTrace).toBe(true)
	})

	it('应该支持部分配置更新', () => {
		const originalConfig = getLoggerConfig()

		configureLogger({ minLevel: LogLevel.ERROR })

		const newConfig = getLoggerConfig()
		expect(newConfig.minLevel).toBe(LogLevel.ERROR)
		expect(newConfig.enableTimestamp).toBe(originalConfig.enableTimestamp)
	})
})

describe('bleLogger - 自定义过滤器测试', () => {
	beforeEach(() => {
		configureLogger({ minLevel: LogLevel.DEBUG })
	})

	it('应该支持自定义过滤器', () => {
		// 只记录包含 "important" 的日志
		configureLogger({
			customFilters: [/important/]
		})

		logInfo(LogModule.STATE, 'important message')
		logInfo(LogModule.STATE, 'normal message')

		// 只有包含 "important" 的日志应该被记录
		expect(mockConsole.info).toHaveBeenCalledTimes(1)
	})

	it('应该支持多个过滤器', () => {
		configureLogger({
			customFilters: [/important/, /error/]
		})

		logInfo(LogModule.STATE, 'important message')
		logInfo(LogModule.STATE, 'error message')
		logInfo(LogModule.STATE, 'normal message')

		// 前 2 条应该匹配，第 3 条不匹配
		expect(mockConsole.info).toHaveBeenCalledTimes(2)
	})

	it('过滤器不匹配时不应该记录日志', () => {
		configureLogger({
			customFilters: [/specific/]
		})

		logInfo(LogModule.STATE, 'other message')

		expect(mockConsole.info).not.toHaveBeenCalled()
	})
})
