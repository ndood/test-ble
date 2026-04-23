/**
 * BLE 资源管理器
 *
 * 职责：
 * 1. 统一管理定时器生命周期
 * 2. 统一管理事件监听器
 * 3. 确保异常路径的资源清理
 * 4. 检测资源泄漏
 * 5. 提供资源使用统计
 */

// ========== 类型定义 ==========

/**
 * 定时器类型
 */
export enum TimerType {
	/** 一次性定时器 */
	TIMEOUT = 'timeout',
	/** 周期性定时器 */
	INTERVAL = 'interval',
	/** 即时定时器 */
	IMMEDIATE = 'immediate'
}

/**
 * 定时器元数据
 */
interface TimerMetadata {
	id: string
	type: TimerType
	handler: Function
	createdAt: number
	clearedAt?: number
	description: string
	stackTrace?: string
}

/**
 * 监听器元数据
 */
interface ListenerMetadata {
	eventName: string
	handler: Function
	createdAt: number
	removedAt?: number
	description: string
	stackTrace?: string
}

/**
 * 资源统计信息
 */
export interface ResourceStats {
	timers: {
		active: number
		total: number
		byType: Record<TimerType, number>
	}
	listeners: {
		active: number
		total: number
		byEvent: Record<string, number>
	}
}

// ========== 定时器管理器 ==========

class TimerManager {
	private timers = new Map<string, NodeJS.Timeout | number>()
	private metadata = new Map<string, TimerMetadata>()
	private counter = 0
	private enableTracking = true

	/**
	 * 设置一次性定时器
	 */
	setTimeout(
		handler: Function,
		delay: number,
		description = 'setTimeout'
	): string {
		const id = this.generateId('timeout')
		const metadata: TimerMetadata = {
			id,
			type: TimerType.TIMEOUT,
			handler,
			createdAt: Date.now(),
			description,
			stackTrace: this.enableTracking ? new Error().stack?.split('\n').slice(2, 4).join('\n') : undefined
		}

		const timer = setTimeout(() => {
			try {
				handler()
			} catch (error) {
				console.error('[BLE][ResourceManager] setTimeout handler 执行失败', {
					id,
					description,
					error
				})
			} finally {
				// 执行后自动清理
				this.clear(id)
			}
		}, delay)

		this.timers.set(id, timer)
		this.metadata.set(id, metadata)

		this.logTimerOperation('setTimeout', id, description, delay)
		return id
	}

	/**
	 * 设置周期性定时器
	 */
	setInterval(
		handler: Function,
		interval: number,
		description = 'setInterval'
	): string {
		const id = this.generateId('interval')
		const metadata: TimerMetadata = {
			id,
			type: TimerType.INTERVAL,
			handler,
			createdAt: Date.now(),
			description,
			stackTrace: this.enableTracking ? new Error().stack?.split('\n').slice(2, 4).join('\n') : undefined
		}

		const timer = setInterval(() => {
			try {
				handler()
			} catch (error) {
				console.error('[BLE][ResourceManager] setInterval handler 执行失败', {
					id,
					description,
					error
				})
			}
		}, interval)

		this.timers.set(id, timer)
		this.metadata.set(id, metadata)

		this.logTimerOperation('setInterval', id, description, interval)
		return id
	}

	/**
	 * 清除定时器
	 */
	clear(id: string): boolean {
		const timer = this.timers.get(id)
		const metadata = this.metadata.get(id)

		if (!timer) {
			console.warn('[BLE][ResourceManager] 尝试清除不存在的定时器', { id })
			return false
		}

		try {
			if (metadata?.type === TimerType.TIMEOUT) {
				clearTimeout(timer as NodeJS.Timeout)
			} else if (metadata?.type === TimerType.INTERVAL) {
				clearInterval(timer as NodeJS.Timeout)
			}

			metadata!.clearedAt = Date.now()
			this.logTimerOperation('clear', id, metadata!.description)

			this.timers.delete(id)
			this.metadata.delete(id)
			return true
		} catch (error) {
			console.error('[BLE][ResourceManager] 清除定时器失败', { id, error })
			return false
		}
	}

	/**
	 * 清除所有定时器
	 */
	clearAll(): number {
		let count = 0
		for (const id of this.timers.keys()) {
			if (this.clear(id)) {
				count++
			}
		}
		console.log('[BLE][ResourceManager] 清除所有定时器', { count })
		return count
	}

	/**
	 * 获取活跃定时器数量
	 */
	getActiveCount(): number {
		return this.timers.size
	}

	/**
	 * 获取定时器统计
	 */
	getStats(): { active: number; total: number; byType: Record<TimerType, number> } {
		const active = this.timers.size
		const total = this.metadata.size
		const byType: Record<TimerType, number> = {
			[TimerType.TIMEOUT]: 0,
			[TimerType.INTERVAL]: 0,
			[TimerType.IMMEDIATE]: 0
		}

		for (const metadata of this.metadata.values()) {
			if (!metadata.clearedAt) {
				byType[metadata.type]++
			}
		}

		return { active, total, byType }
	}

	/**
	 * 检测潜在的泄漏定时器
	 */
	detectLeaks(maxAge = 60000): string[] {
		const now = Date.now()
		const leaks: string[] = []

		for (const [id, metadata] of this.metadata.entries()) {
			if (!metadata.clearedAt && (now - metadata.createdAt) > maxAge) {
				leaks.push(id)
				console.warn('[BLE][ResourceManager] 检测到潜在的泄漏定时器', {
					id,
					description: metadata.description,
					age: now - metadata.createdAt,
					stackTrace: metadata.stackTrace
				})
			}
		}

		return leaks
	}

	/**
	 * 生成唯一 ID
	 */
	private generateId(prefix: string): string {
		return `${prefix}_${Date.now()}_${++this.counter}`
	}

	/**
	 * 记录定时器操作日志
	 */
	private logTimerOperation(operation: string, id: string, description: string, duration?: number): void {
		if (process.env.NODE_ENV === 'development') {
			console.log(`[BLE][ResourceManager] ${operation}`, {
				id,
				description,
				duration,
				activeCount: this.timers.size
			})
		}
	}
}

// ========== 监听器管理器 ==========

class ListenerManager {
	private listeners = new Map<string, Function>()
	private metadata = new Map<string, ListenerMetadata>()
	private counter = 0

	/**
	 * 添加事件监听器
	 */
	on(
		eventName: string,
		handler: Function,
		description = 'event listener'
	): string {
		const id = this.generateId(eventName)
		const metadata: ListenerMetadata = {
			eventName,
			handler,
			createdAt: Date.now(),
			description,
			stackTrace: new Error().stack?.split('\n').slice(2, 4).join('\n')
		}

		try {
			if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
				uni.$on(eventName, handler as any)
			}
		} catch (error) {
			console.error('[BLE][ResourceManager] 注册监听器失败', { eventName, error })
			return id
		}

		this.listeners.set(id, handler)
		this.metadata.set(id, metadata)

		this.logListenerOperation('on', eventName, description)
		return id
	}

	/**
	 * 移除事件监听器
	 */
	off(id: string): boolean {
		const handler = this.listeners.get(id)
		const metadata = this.metadata.get(id)

		if (!handler) {
			console.warn('[BLE][ResourceManager] 尝试移除不存在的监听器', { id })
			return false
		}

		try {
			if (typeof uni !== 'undefined' && typeof uni.$off === 'function') {
				uni.$off(metadata!.eventName, handler as any)
			}

			metadata!.removedAt = Date.now()
			this.logListenerOperation('off', metadata!.eventName, metadata!.description)

			this.listeners.delete(id)
			this.metadata.delete(id)
			return true
		} catch (error) {
			console.error('[BLE][ResourceManager] 移除监听器失败', { id, error })
			return false
		}
	}

	/**
	 * 移除指定事件的所有监听器
	 */
	offAll(eventName?: string): number {
		let count = 0

		if (eventName) {
			// 移除特定事件的所有监听器
			for (const [id, metadata] of this.metadata.entries()) {
				if (metadata.eventName === eventName && !metadata.removedAt) {
					if (this.off(id)) {
						count++
					}
				}
			}
		} else {
			// 移除所有监听器
			for (const id of this.listeners.keys()) {
				if (this.off(id)) {
					count++
				}
			}
		}

		console.log('[BLE][ResourceManager] 批量移除监听器', { eventName, count })
		return count
	}

	/**
	 * 获取活跃监听器数量
	 */
	getActiveCount(): number {
		return this.listeners.size
	}

	/**
	 * 获取监听器统计
	 */
	getStats(): { active: number; total: number; byEvent: Record<string, number> } {
		const active = this.listeners.size
		const total = this.metadata.size
		const byEvent: Record<string, number> = {}

		for (const metadata of this.metadata.values()) {
			if (!metadata.removedAt) {
				byEvent[metadata.eventName] = (byEvent[metadata.eventName] || 0) + 1
			}
		}

		return { active, total, byEvent }
	}

	/**
	 * 生成唯一 ID
	 */
	private generateId(prefix: string): string {
		return `listener_${prefix}_${Date.now()}_${++this.counter}`
	}

	/**
	 * 记录监听器操作日志
	 */
	private logListenerOperation(operation: string, eventName: string, description: string): void {
		if (process.env.NODE_ENV === 'development') {
			console.log(`[BLE][ResourceManager] ${operation}`, {
				eventName,
				description,
				activeCount: this.listeners.size
			})
		}
	}
}

// ========== 资源管理器主类 ==========

class BleResourceManager {
	private timers = new TimerManager()
	private listeners = new ListenerManager()
	private cleanupHandlers = new Set<() => void>()
	private isDestroyed = false

	// ========== 定时器管理 ==========

	setTimeout(handler: Function, delay: number, description?: string): string {
		this.checkNotDestroyed()
		return this.timers.setTimeout(handler, delay, description)
	}

	setInterval(handler: Function, interval: number, description?: string): string {
		this.checkNotDestroyed()
		return this.timers.setInterval(handler, interval, description)
	}

	clearTimeout(id: string): boolean {
		return this.timers.clear(id)
	}

	clearInterval(id: string): boolean {
		return this.timers.clear(id)
	}

	clearAllTimers(): number {
		return this.timers.clearAll()
	}

	// ========== 监听器管理 ==========

	on(eventName: string, handler: Function, description?: string): string {
		this.checkNotDestroyed()
		return this.listeners.on(eventName, handler, description)
	}

	off(id: string): boolean {
		return this.listeners.off(id)
	}

	offAllListeners(eventName?: string): number {
		return this.listeners.offAll(eventName)
	}

	// ========== 清理管理 ==========

	/**
	 * 注册清理处理器（在 destroy 时调用）
	 */
	registerCleanup(handler: () => void): () => void {
		this.cleanupHandlers.add(handler)
		return () => {
			this.cleanupHandlers.delete(handler)
		}
	}

	/**
	 * 执行 try-finally 模式，确保资源清理
	 */
	async withCleanup<T>(
		setup: () => string | string[] | void,
		operation: () => Promise<T> | T,
		cleanup?: (resourceIds: string | string[] | void) => void
	): Promise<T> {
		const resourceIds = setup()
		try {
			return await operation()
		} finally {
			if (cleanup) {
				cleanup(resourceIds)
			} else if (Array.isArray(resourceIds)) {
				for (const id of resourceIds) {
					this.timers.clear(id) || this.listeners.off(id)
				}
			} else if (resourceIds) {
				this.timers.clear(resourceIds) || this.listeners.off(resourceIds)
			}
		}
	}

	/**
	 * 销毁资源管理器，清理所有资源
	 */
	destroy(): void {
		if (this.isDestroyed) {
			return
		}

		console.log('[BLE][ResourceManager] 开始销毁资源管理器')

		// 清理所有定时器
		this.timers.clearAll()

		// 清理所有监听器
		this.listeners.offAll()

		// 执行注册的清理处理器
		for (const handler of this.cleanupHandlers) {
			try {
				handler()
			} catch (error) {
				console.error('[BLE][ResourceManager] 清理处理器执行失败', error)
			}
		}
		this.cleanupHandlers.clear()

		this.isDestroyed = true
		console.log('[BLE][ResourceManager] 资源管理器已销毁')
	}

	/**
	 * 检查管理器是否已销毁
	 */
	private checkNotDestroyed(): void {
		if (this.isDestroyed) {
			throw new Error('[BLE][ResourceManager] 资源管理器已销毁')
		}
	}

	// ========== 统计和诊断 ==========

	/**
	 * 获取资源统计信息
	 */
	getStats(): ResourceStats {
		return {
			timers: this.timers.getStats(),
			listeners: this.listeners.getStats()
		}
	}

	/**
	 * 检测资源泄漏
	 */
	detectLeaks(options?: { maxTimerAge?: number; maxListenerAge?: number }): {
		timerLeaks: string[]
		listenerLeaks: number
	} {
		const timerLeaks = this.timers.detectLeaks(options?.maxTimerAge)
		const listenerLeaks = this.listeners.getActiveCount()

		return { timerLeaks, listenerLeaks }
	}

	/**
	 * 获取诊断信息
	 */
	getDiagnostics(): {
		stats: ResourceStats
		isDestroyed: boolean
		cleanupHandlersCount: number
		leaks: ReturnType<typeof bleResourceManager.detectLeaks>
	} {
		return {
			stats: this.getStats(),
			isDestroyed: this.isDestroyed,
			cleanupHandlersCount: this.cleanupHandlers.size,
			leaks: bleResourceManager.detectLeaks.call(this)
		}
	}
}

// ========== 导出全局实例 ==========

/**
 * 全局 BLE 资源管理器实例
 */
export const bleResourceManager = new BleResourceManager()

// ========== 便捷函数 ==========

/**
 * 使用资源管理器设置定时器
 */
export function setManagedTimeout(
	handler: Function,
	delay: number,
	description?: string
): string {
	return bleResourceManager.setTimeout(handler, delay, description)
}

/**
 * 使用资源管理器设置周期性定时器
 */
export function setManagedInterval(
	handler: Function,
	interval: number,
	description?: string
): string {
	return bleResourceManager.setInterval(handler, interval, description)
}

/**
 * 使用资源管理器清除定时器
 */
export function clearManagedTimer(id: string): boolean {
	return bleResourceManager.clearTimeout(id) || bleResourceManager.clearInterval(id)
}

/**
 * 使用资源管理器注册事件监听器
 */
export function addManagedListener(
	eventName: string,
	handler: Function,
	description?: string
): string {
	return bleResourceManager.on(eventName, handler, description)
}

/**
 * 使用资源管理器移除事件监听器
 */
export function removeManagedListener(id: string): boolean {
	return bleResourceManager.off(id)
}

/**
 * 获取资源统计信息
 */
export function getResourceStats(): ResourceStats {
	return bleResourceManager.getStats()
}

/**
 * 检测资源泄漏
 */
export function detectResourceLeaks(): ReturnType<typeof bleResourceManager.detectLeaks> {
	return bleResourceManager.detectLeaks()
}
