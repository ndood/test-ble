/**
 * BLE 设备操作辅助工具
 *
 * 用于拆分超长函数，提取公共逻辑，降低代码复杂度
 */

/**
 * 设备标识标准化
 */
export interface DeviceIdentifier {
	name: string
	id: string
	nameKey: string
	idKey: string
}

/**
 * 标准化设备标识
 */
export function normalizeDeviceIdentifier(
	rawName: string | undefined | null,
	rawId: string | undefined | null,
	mappedIdByName?: string
): DeviceIdentifier {
	const name = String(rawName || '').trim()
	const id = String(rawId || mappedIdByName || '').trim()

	// 生成统一的 key（用于比较）
	const nameKey = name.toLowerCase()
	const idKey = id.toLowerCase()

	return { name, id, nameKey, idKey }
}

/**
 * 检查两个设备标识是否匹配
 */
export function isDeviceMatch(
	target: DeviceIdentifier,
	candidate: DeviceIdentifier
): boolean {
	// 名称匹配
	if (target.nameKey && candidate.nameKey && target.nameKey === candidate.nameKey) {
		return true
	}
	// ID 匹配
	if (target.idKey && candidate.idKey && target.idKey === candidate.idKey) {
		return true
	}
	return false
}

/**
 * 创建设备匹配器函数
 */
export function createDeviceMatcher(targetName: string, targetId?: string, mappedId?: string) {
	const target = normalizeDeviceIdentifier(targetName, targetId, mappedId)

	return (candidateName: string, candidateId?: string): boolean => {
		const candidate = normalizeDeviceIdentifier(candidateName, candidateId)
		return isDeviceMatch(target, candidate)
	}
}

/**
 * 批量过滤设备列表
 */
export function filterDevices<T extends Record<string, any>>(
	devices: T[],
	matcher: (device: T) => boolean
): T[] {
	if (!Array.isArray(devices)) return []
	return devices.filter(matcher)
}

/**
 * 安全执行并记录日志
 */
export async function safeExecute<T>(
	operation: string,
	fn: () => Promise<T> | T,
	defaultValue?: T
): Promise<T> {
	try {
		return await fn()
	} catch (error) {
		console.warn(`[BLE][Utils] ${operation} 失败`, error)
		return defaultValue as T
	}
}

/**
 * 批量安全执行
 */
export async function safeExecuteAll(
	operations: Array<{
		name: string
		fn: () => Promise<void> | void
		skipError?: boolean
	}>
): Promise<{ success: number; failed: number }> {
	let success = 0
	let failed = 0

	for (const op of operations) {
		try {
			await op.fn()
			success++
		} catch (error) {
			failed++
			console.warn(`[BLE][Utils] ${op.name} 失败`, error)
			if (!op.skipError) {
				throw error
			}
		}
	}

	return { success, failed }
}

/**
 * 带重试的异步操作
 */
export async function withRetryOperation<T>(
	operation: () => Promise<T>,
	options: {
		maxRetries?: number
		delay?: number
		shouldRetry?: (error: any) => boolean
		onRetry?: (attempt: number) => void
	} = {}
): Promise<T> {
	const {
		maxRetries = 3,
		delay = 500,
		shouldRetry = () => true,
		onRetry
	} = options

	let lastError: any

	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		try {
			return await operation()
		} catch (error) {
			lastError = error

			if (attempt < maxRetries && shouldRetry(error)) {
				console.log(`[BLE][Utils] 操作失败，${delay}ms 后重试 ${attempt + 1}/${maxRetries}`)
				if (onRetry) {
					onRetry(attempt + 1)
				}
				await new Promise(resolve => setTimeout(resolve, delay))
			} else {
				throw error
			}
		}
	}

	throw lastError
}

/**
 * 创建带超时的 Promise
 */
export function withTimeout<T>(
	promise: Promise<T>,
	timeoutMs: number,
	operationName = 'operation'
): Promise<T> {
	return Promise.race([
		promise,
		new Promise<T>((_, reject) => {
			setTimeout(() => {
				reject(new Error(`${operationName} timeout after ${timeoutMs}ms`))
			}, timeoutMs)
		})
	])
}

/**
 * 批量本地存储操作
 */
export class BatchStorage {
	private pendingWrites = new Map<string, any>()
	private pendingDeletes = new Set<string>()
	private writeTimer: any = null
	private writeDelay = 50 // 50ms 批量延迟

	/**
	 * 设置值（延迟写入）
	 */
	set(key: string, value: any): void {
		this.pendingWrites.set(key, value)
		this.pendingDeletes.delete(key)
		this.scheduleWrite()
	}

	/**
	 * 删除值（延迟写入）
	 */
	delete(key: string): void {
		this.pendingDeletes.add(key)
		this.pendingWrites.delete(key)
		this.scheduleWrite()
	}

	/**
	 * 立即获取值（不触发写入）
	 */
	get(key: string): any {
		if (this.pendingWrites.has(key)) {
			return this.pendingWrites.get(key)
		}
		try {
			return uni.getStorageSync(key)
		} catch (_) {
			return undefined
		}
	}

	/**
	 * 立即获取值（不触发写入）
	 */
	has(key: string): boolean {
		if (this.pendingWrites.has(key)) {
			return true
		}
		if (this.pendingDeletes.has(key)) {
			return false
		}
		try {
			const value = uni.getStorageSync(key)
			return value !== undefined && value !== null && value !== ''
		} catch (_) {
			return false
		}
	}

	/**
	 * 调度批量写入
	 */
	private scheduleWrite(): void {
		if (this.writeTimer) {
			return
		}
		this.writeTimer = setTimeout(() => {
			this.flush()
			this.writeTimer = null
		}, this.writeDelay)
	}

	/**
	 * 立即刷新所有挂起的操作
	 */
	flush(): void {
		if (this.pendingWrites.size === 0 && this.pendingDeletes.size === 0) {
			return
		}

		try {
			// 先删除
			for (const key of this.pendingDeletes) {
				try {
					uni.removeStorageSync(key)
				} catch (_) {}
			}
			this.pendingDeletes.clear()

			// 后写入
			for (const [key, value] of this.pendingWrites.entries()) {
				try {
					uni.setStorageSync(key, value)
				} catch (_) {}
			}
			this.pendingWrites.clear()

			console.log(`[BLE][BatchStorage] 批量操作: 写入 ${this.pendingWrites.size} 项, 删除 ${this.pendingDeletes.size} 项`)
		} catch (error) {
			console.error('[BLE][BatchStorage] 批量操作失败', error)
		}
	}

	/**
	 * 销毁批量存储（执行所有挂起的操作）
	 */
	destroy(): void {
		if (this.writeTimer) {
			clearTimeout(this.writeTimer)
			this.writeTimer = null
		}
		this.flush()
	}
}

/**
 * 全局批量存储实例
 */
export const batchStorage = new BatchStorage()

/**
 * 使用批量存储的 getStorageSync 替代
 */
export function getStorage(key: string): any {
	return batchStorage.get(key)
}

/**
 * 使用批量存储的 setStorageSync 替代
 */
export function setStorage(key: string, value: any): void {
	batchStorage.set(key, value)
}

/**
 * 使用批量存储的 removeStorageSync 替代
 */
export function removeStorage(key: string): void {
	batchStorage.delete(key)
}

/**
 * 刷新批量存储
 */
export function flushStorage(): void {
	batchStorage.flush()
}

/**
 * 设备操作步骤执行器
 */
export class DeviceOperationSteps {
	private steps: Array<{
		name: string
		fn: () => Promise<void>
		required: boolean
	}> = []

	/**
	 * 添加步骤
	 */
	addStep(
		name: string,
		fn: () => Promise<void>,
		required: boolean = true
	): DeviceOperationSteps {
		this.steps.push({ name, fn, required })
		return this
	}

	/**
	 * 执行所有步骤
	 */
	async execute(options?: {
		onStepStart?: (step: string, index: number) => void
		onStepComplete?: (step: string, index: number) => void
		onStepError?: (step: string, index: number, error: any) => void
	}): Promise<void> {
		const { onStepStart, onStepComplete, onStepError } = options || {}
		let completedSteps = 0

		for (let i = 0; i < this.steps.length; i++) {
			const step = this.steps[i]

			try {
				if (onStepStart) {
					onStepStart(step.name, i)
				}

				console.log(`[BLE][Steps] 步骤 ${i + 1}/${this.steps.length}: ${step.name}`)
				await step.fn()

				if (onStepComplete) {
					onStepComplete(step.name, i)
				}

				completedSteps++
			} catch (error) {
				console.error(`[BLE][Steps] 步骤 ${i + 1}/${this.steps.length} 失败: ${step.name}`, error)

				if (onStepError) {
					onStepError(step.name, i, error)
				}

				// 如果是必需步骤，抛出错误
				if (step.required) {
					throw error
				}
			}
		}

		console.log(`[BLE][Steps] 完成 ${completedSteps}/${this.steps.length} 个步骤`)
	}

	/**
	 * 获取步骤数量
	 */
	get count(): number {
		return this.steps.length
	}
}

/**
 * 创建设备操作步骤执行器
 */
export function createDeviceOperation(): DeviceOperationSteps {
	return new DeviceOperationSteps()
}
