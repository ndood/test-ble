/**
 * BLE 统一错误处理系统
 *
 * 功能：
 * 1. 定义错误类型体系
 * 2. 实现可配置重试策略
 * 3. 统一错误上报和日志
 * 4. 错误恢复策略
 */

// ========== 错误类型定义 ==========

/**
 * BLE 错误码枚举
 */
export enum BleErrorCode {
	// 通用错误 (1000-1999)
	UNKNOWN_ERROR = 1000,
	INVALID_STATE = 1001,
	INVALID_PARAMETER = 1002,
	OPERATION_TIMEOUT = 1003,
	OPERATION_CANCELLED = 1004,

	// 蓝牙适配器错误 (2000-2999)
	ADAPTER_NOT_AVAILABLE = 2000,
	ADAPTER_INIT_FAILED = 2001,
	ADAPTER_DISABLED = 2002,
	LOCATION_PERMISSION_DENIED = 2003,

	// 设备扫描错误 (3000-3999)
	SCAN_FAILED = 3000,
	SCAN_TIMEOUT = 3001,
	DEVICE_NOT_FOUND = 3002,

	// 设备连接错误 (4000-4999)
	CONNECTION_FAILED = 4000,
	CONNECTION_TIMEOUT = 4001,
	CONNECTION_LOST = 4002,
	DISCONNECTION_FAILED = 4003,
	ALREADY_CONNECTED = 4004,
	DEVICE_NOT_CONNECTED = 4005,

	// 服务发现错误 (5000-5999)
	SERVICE_DISCOVERY_FAILED = 5000,
	SERVICE_NOT_FOUND = 5001,
	CHARACTERISTIC_NOT_FOUND = 5002,
	NOTIFICATION_NOT_SUPPORTED = 5003,

	// 数据传输错误 (6000-6999)
	WRITE_FAILED = 6000,
	READ_FAILED = 6001,
	NOTIFICATION_FAILED = 6002,
	DATA_CORRUPTED = 6003,
	CHECKSUM_ERROR = 6004,

	// 加密错误 (7000-7999)
	ENCRYPTION_FAILED = 7000,
	DECRYPTION_FAILED = 7001,
	KEY_EXCHANGE_FAILED = 7002,
	AUTHENTICATION_FAILED = 7003,

	// 数据存储错误 (8000-8999)
	STORAGE_READ_FAILED = 8000,
	STORAGE_WRITE_FAILED = 8001,
	DATABASE_ERROR = 8002,

	// 网络错误 (9000-9999)
	NETWORK_ERROR = 9000,
	UPLOAD_FAILED = 9001,
	DOWNLOAD_FAILED = 9002,
	SERVER_ERROR = 9003
}

/**
 * BLE 错误严重程度
 */
export enum BleErrorSeverity {
	/** 信息级别，不影响功能 */
	INFO = 'info',
	/** 警告级别，可能影响部分功能 */
	WARNING = 'warning',
	/** 错误级别，影响功能但可恢复 */
	ERROR = 'error',
	/** 严重级别，需要用户介入 */
	CRITICAL = 'critical',
	/** 致命级别，系统无法继续运行 */
	FATAL = 'fatal'
}

/**
 * BLE 错误基类
 */
export class BleError extends Error {
	public readonly code: BleErrorCode
	public readonly severity: BleErrorSeverity
	public readonly context: Record<string, any>
	public readonly timestamp: number
	public readonly retryable: boolean
	public readonly suggestedUserMessage?: string

	constructor(
		message: string,
		code: BleErrorCode = BleErrorCode.UNKNOWN_ERROR,
		severity: BleErrorSeverity = BleErrorSeverity.ERROR,
		context: Record<string, any> = {},
		retryable: boolean = false,
		suggestedUserMessage?: string
	) {
		super(message)
		this.name = 'BleError'
		this.code = code
		this.severity = severity
		this.context = context
		this.timestamp = Date.now()
		this.retryable = retryable
		this.suggestedUserMessage = suggestedUserMessage

		// 维护正确的堆栈跟踪
		if (Error.captureStackTrace) {
			Error.captureStackTrace(this, BleError)
		}
	}

	/**
	 * 转换为可序列化的对象
	 */
	toJSON(): Record<string, any> {
		return {
			name: this.name,
			message: this.message,
			code: this.code,
			severity: this.severity,
			context: this.context,
			timestamp: this.timestamp,
			retryable: this.retryable,
			suggestedUserMessage: this.suggestedUserMessage,
			stack: this.stack
		}
	}

	/**
	 * 获取用户友好的错误消息
	 */
	getUserMessage(): string {
		return this.suggestedUserMessage || this.message
	}
}

/**
 * 连接错误
 */
export class BleConnectionError extends BleError {
	constructor(
		message: string,
		code: BleErrorCode = BleErrorCode.CONNECTION_FAILED,
		context: Record<string, any> = {}
	) {
		super(message, code, BleErrorSeverity.ERROR, context, true, '连接失败，请重试')
		this.name = 'BleConnectionError'
	}
}

/**
 * 超时错误
 */
export class BleTimeoutError extends BleError {
	constructor(
		message: string,
		context: Record<string, any> = {}
	) {
		super(message, BleErrorCode.OPERATION_TIMEOUT, BleErrorSeverity.WARNING, context, true, '操作超时，请重试')
		this.name = 'BleTimeoutError'
	}
}

/**
 * 权限错误
 */
export class BlePermissionError extends BleError {
	constructor(
		message: string,
		context: Record<string, any> = {}
	) {
		super(message, BleErrorCode.LOCATION_PERMISSION_DENIED, BleErrorSeverity.CRITICAL, context, false, '需要位置权限才能使用蓝牙功能')
		this.name = 'BlePermissionError'
	}
}

/**
 * 数据错误
 */
export class BleDataError extends BleError {
	constructor(
		message: string,
		code: BleErrorCode = BleErrorCode.DATA_CORRUPTED,
		context: Record<string, any> = {}
	) {
		super(message, code, BleErrorSeverity.ERROR, context, false, '数据错误')
		this.name = 'BleDataError'
	}
}

// ========== 重试策略 ==========

/**
 * 重试策略配置
 */
export interface RetryConfig {
	/** 最大重试次数 */
	maxRetries: number
	/** 初始重试延迟（毫秒） */
	initialDelay: number
	/** 最大重试延迟（毫秒） */
	maxDelay: number
	/** 延迟倍数 */
	backoffMultiplier: number
	/** 抖动因子（0-1），用于避免雷击效应 */
	jitterFactor: number
	/** 重试条件判断 */
	shouldRetry: (error: BleError) => boolean
	/** 重试前的回调 */
	onRetry?: (error: BleError, attempt: number) => void
}

/**
 * 默认重试策略
 */
export const DEFAULT_RETRY_CONFIG: RetryConfig = {
	maxRetries: 3,
	initialDelay: 1000,
	maxDelay: 10000,
	backoffMultiplier: 2,
	jitterFactor: 0.1,
	shouldRetry: (error: BleError) => error.retryable
}

/**
 * 激进重试策略（适用于网络不稳定场景）
 */
export const AGGRESSIVE_RETRY_CONFIG: RetryConfig = {
	...DEFAULT_RETRY_CONFIG,
	maxRetries: 5,
	initialDelay: 500
}

/**
 * 保守重试策略（适用于避免频繁重试的场景）
 */
export const CONSERVATIVE_RETRY_CONFIG: RetryConfig = {
	...DEFAULT_RETRY_CONFIG,
	maxRetries: 1,
	initialDelay: 2000
}

/**
 * 计算重试延迟（带指数退避和抖动）
 */
function calculateRetryDelay(
	attempt: number,
	config: RetryConfig
): number {
	// 指数退避
	let delay = config.initialDelay * Math.pow(config.backoffMultiplier, attempt)

	// 限制最大延迟
	delay = Math.min(delay, config.maxDelay)

	// 添加抖动
	if (config.jitterFactor > 0) {
		const jitter = delay * config.jitterFactor * (Math.random() * 2 - 1)
		delay = delay + jitter
	}

	return Math.max(0, delay)
}

/**
 * 延迟函数
 */
function delay(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 带重试的异步操作执行器
 */
export async function withRetry<T>(
	operation: () => Promise<T>,
	config: Partial<RetryConfig> = {}
): Promise<T> {
	const mergedConfig: RetryConfig = { ...DEFAULT_RETRY_CONFIG, ...config }
	let lastError: BleError | undefined

	for (let attempt = 0; attempt <= mergedConfig.maxRetries; attempt++) {
		try {
			return await operation()
		} catch (error) {
			// 转换为 BleError
			const bleError = error instanceof BleError
				? error
				: new BleError(
					error instanceof Error ? error.message : String(error),
					BleErrorCode.UNKNOWN_ERROR,
					BleErrorSeverity.ERROR,
					{ originalError: error }
				)

			lastError = bleError

			// 检查是否应该重试
			if (attempt < mergedConfig.maxRetries && mergedConfig.shouldRetry(bleError)) {
				const retryDelay = calculateRetryDelay(attempt, mergedConfig)

				console.warn('[BLE][ErrorHandler] 操作失败，准备重试', {
					attempt: attempt + 1,
					maxRetries: mergedConfig.maxRetries,
					delay: retryDelay,
					error: bleError.toJSON()
				})

				// 调用重试回调
				if (mergedConfig.onRetry) {
					try {
						mergedConfig.onRetry(bleError, attempt + 1)
					} catch (callbackError) {
						console.error('[BLE][ErrorHandler] 重试回调执行失败', callbackError)
					}
				}

				// 等待后重试
				await delay(retryDelay)
			} else {
				// 不再重试，抛出错误
				console.error('[BLE][ErrorHandler] 操作失败，已达最大重试次数', {
					attempt: attempt + 1,
					error: bleError.toJSON()
				})
				throw bleError
			}
		}
	}

	// 理论上不会到达这里
	throw lastError || new BleError('未知错误')
}

// ========== 错误处理器 ==========

/**
 * 错误统计
 */
interface ErrorStats {
	total: number
	byCode: Record<number, number>
	bySeverity: Record<BleErrorSeverity, number>
	recentErrors: Array<{ error: BleError; timestamp: number }>
}

/**
 * 错误处理器类
 */
class BleErrorHandler {
	private stats: ErrorStats = {
		total: 0,
		byCode: {},
		bySeverity: {
			[BleErrorSeverity.INFO]: 0,
			[BleErrorSeverity.WARNING]: 0,
			[BleErrorSeverity.ERROR]: 0,
			[BleErrorSeverity.CRITICAL]: 0,
			[BleErrorSeverity.FATAL]: 0
		},
		recentErrors: []
	}
	private maxRecentErrors = 50
	private errorListeners = new Set<(error: BleError) => void>()

	/**
	 * 处理错误
	 */
	handle(error: Error | BleError | unknown): BleError {
		// 转换为 BleError
		const bleError = error instanceof BleError
			? error
			: new BleError(
				error instanceof Error ? error.message : String(error),
				BleErrorCode.UNKNOWN_ERROR,
				BleErrorSeverity.ERROR,
				{ originalError: error }
			)

		// 更新统计
		this.updateStats(bleError)

		// 记录日志
		this.logError(bleError)

		// 通知监听器
		this.notifyListeners(bleError)

		// 根据严重程度采取行动
		this.takeAction(bleError)

		return bleError
	}

	/**
	 * 创建错误
	 */
	create(
		message: string,
		code?: BleErrorCode,
		severity?: BleErrorSeverity,
		context?: Record<string, any>
	): BleError {
		return new BleError(message, code, severity, context)
	}

	/**
	 * 创建连接错误
	 */
	createConnectionError(
		message: string,
		code?: BleErrorCode,
		context?: Record<string, any>
	): BleConnectionError {
		return new BleConnectionError(message, code, context)
	}

	/**
	 * 创建超时错误
	 */
	createTimeoutError(
		message: string,
		context?: Record<string, any>
	): BleTimeoutError {
		return new BleTimeoutError(message, context)
	}

	/**
	 * 创建权限错误
	 */
	createPermissionError(
		message: string,
		context?: Record<string, any>
	): BlePermissionError {
		return new BlePermissionError(message, context)
	}

	/**
	 * 创建数据错误
	 */
	createDataError(
		message: string,
		code?: BleErrorCode,
		context?: Record<string, any>
	): BleDataError {
		return new BleDataError(message, code, context)
	}

	/**
	 * 更新错误统计
	 */
	private updateStats(error: BleError): void {
		this.stats.total++
		this.stats.byCode[error.code] = (this.stats.byCode[error.code] || 0) + 1
		this.stats.bySeverity[error.severity]++

		// 记录最近的错误
		this.stats.recentErrors.push({ error, timestamp: Date.now() })
		if (this.stats.recentErrors.length > this.maxRecentErrors) {
			this.stats.recentErrors.shift()
		}
	}

	/**
	 * 记录错误日志
	 */
	private logError(error: BleError): void {
		const logMethod = {
			[BleErrorSeverity.INFO]: console.log,
			[BleErrorSeverity.WARNING]: console.warn,
			[BleErrorSeverity.ERROR]: console.error,
			[BleErrorSeverity.CRITICAL]: console.error,
			[BleErrorSeverity.FATAL]: console.error
		}[error.severity]

		logMethod('[BLE][ErrorHandler]', error.message, {
			code: error.code,
			severity: error.severity,
			context: error.context,
			timestamp: error.timestamp,
			stack: error.stack
		})
	}

	/**
	 * 通知错误监听器
	 */
	private notifyListeners(error: BleError): void {
		this.errorListeners.forEach(listener => {
			try {
				listener(error)
			} catch (err) {
				console.error('[BLE][ErrorHandler] 错误监听器执行失败', err)
			}
		})
	}

	/**
	 * 根据错误严重程度采取行动
	 */
	private takeAction(error: BleError): void {
		switch (error.severity) {
			case BleErrorSeverity.FATAL:
				// 致命错误：可能需要重启应用
				console.error('[BLE][ErrorHandler] 检测到致命错误，建议重启应用')
				break

			case BleErrorSeverity.CRITICAL:
				// 严重错误：需要用户介入
				if (error.suggestedUserMessage && typeof uni !== 'undefined') {
					try {
						uni.showToast({
							title: error.suggestedUserMessage,
							icon: 'none',
							duration: 3000
						})
					} catch (_) {}
				}
				break

			default:
				// 其他错误仅记录
				break
		}
	}

	/**
	 * 添加错误监听器
	 */
	addErrorListener(listener: (error: BleError) => void): () => void {
		this.errorListeners.add(listener)
		return () => {
			this.errorListeners.delete(listener)
		}
	}

	/**
	 * 获取错误统计
	 */
	getStats(): ErrorStats {
		return {
			total: this.stats.total,
			byCode: { ...this.stats.byCode },
			bySeverity: { ...this.stats.bySeverity },
			recentErrors: [...this.stats.recentErrors]
		}
	}

	/**
	 * 清空统计
	 */
	clearStats(): void {
		this.stats = {
			total: 0,
			byCode: {},
			bySeverity: {
				[BleErrorSeverity.INFO]: 0,
				[BleErrorSeverity.WARNING]: 0,
				[BleErrorSeverity.ERROR]: 0,
				[BleErrorSeverity.CRITICAL]: 0,
				[BleErrorSeverity.FATAL]: 0
			},
			recentErrors: []
		}
	}
}

// ========== 导出全局实例 ==========

/**
 * 全局 BLE 错误处理器实例
 */
export const bleErrorHandler = new BleErrorHandler()

// ========== 便捷函数 ==========

/**
 * 处理错误
 */
export function handleBleError(error: Error | BleError | unknown): BleError {
	return bleErrorHandler.handle(error)
}

/**
 * 包装异步函数，自动处理错误
 */
export function withBleErrorHandling<T extends (...args: any[]) => any>(
	fn: T,
	errorContext?: Record<string, any>
): T {
	return ((...args: any[]) => {
		try {
			const result = fn(...args)
			if (result && typeof result.catch === 'function') {
				return result.catch((error: unknown) => {
					throw bleErrorHandler.handle(error)
				})
			}
			return result
		} catch (error) {
			throw bleErrorHandler.handle(error)
		}
	}) as T
}

/**
 * 获取错误统计
 */
export function getErrorStats(): ErrorStats {
	return bleErrorHandler.getStats()
}

/**
 * 添加错误监听器
 */
export function onError(listener: (error: BleError) => void): () => void {
	return bleErrorHandler.addErrorListener(listener)
}
