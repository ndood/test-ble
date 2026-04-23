/**
 * BLE 单调时钟
 *
 * 解决缓存超时依赖系统时间的问题
 * 使用 performance.now() 替代 Date.now()，防止手动修改时间破坏缓存
 */

import { logger } from './bleLogger'

/**
 * 时间戳类型
 */
export enum TimestampType {
	REALTIME = 'realtime',      // 系统时间（Date.now()）
	MONOTONIC = 'monotonic',    // 单调时间（performance.now()）
	HYBRID = 'hybrid'            // 混合时间
}

/**
 * 时间点
 */
export interface TimePoint {
	monotonic: number    // 单调时间（ms，从页面加载开始）
	readonly: boolean    // 是否为只读时间
}

/**
 * 时钟配置
 */
export interface MonotonicClockConfig {
	enableClockDriftDetection: boolean
	maxClockDrift: number       // 最大时钟漂移（ms）
	syncInterval: number        // 同步间隔（ms）
}

/**
 * 单调时钟
 *
 * 提供不受系统时间修改影响的时间戳
 */
export class MonotonicClock {
	private startTime: number
	private lastMonotonicTime: number = 0
	private config: MonotonicClockConfig
	private syncTimer: any = null
	private detectedDrift = false

	constructor(config?: Partial<MonotonicClockConfig>) {
		this.startTime = Date.now()
		this.config = {
			enableClockDriftDetection: true,
			maxClockDrift: 1000,  // 1秒
			syncInterval: 60000,  // 1分钟
			...config
		}

		if (this.config.enableClockDriftDetection) {
			this.startDriftDetection()
		}
	}

	/**
	 * 获取单调时间（毫秒）
	 * 从页面加载开始计时，不受系统时间修改影响
	 */
	getMonotonicTime(): number {
		return performance.now()
	}

	/**
	 * 获取单调时间戳（秒）
	 */
	getMonotonicTimestamp(): number {
		return Math.floor(this.getMonotonicTime() / 1000)
	}

	/**
	 * 创建时间点
	 */
	createTimePoint(): TimePoint {
		return {
			monotonic: this.getMonotonicTime(),
			readonly: true
		}
	}

	/**
	 * 计算时间差（毫秒）
	 */
	getElapsedTime(point: TimePoint): number {
		return this.getMonotonicTime() - point.monotonic
	}

	/**
	 * 检查时间是否过期
	 */
	isExpired(point: TimePoint, timeout: number): boolean {
		return this.getElapsedTime(point) > timeout
	}

	/**
	 * 创建带超时的缓存项
	 */
	createCacheItem<T>(value: T, ttl: number): {
		value: T
		timePoint: TimePoint
		ttl: number
		isExpired: () => boolean
	} {
		const timePoint = this.createTimePoint()

		return {
			value,
			timePoint,
			ttl,
			isExpired: () => this.isExpired(timePoint, ttl)
		}
	}

	/**
	 * 启动时钟漂移检测
	 */
	private startDriftDetection(): void {
		this.syncTimer = setInterval(() => {
			this.detectClockDrift()
		}, this.config.syncInterval)
	}

	/**
	 * 检测时钟漂移
	 */
	private detectClockDrift(): void {
		const now = Date.now()
		const expectedElapsed = this.getMonotonicTime()
		const actualElapsed = now - this.startTime
		const drift = Math.abs(actualElapsed - expectedElapsed)

		if (drift > this.config.maxClockDrift) {
			this.detectedDrift = true

			logger.security.warn('检测到系统时钟漂移', {
				drift,
				maxDrift: this.config.maxClockDrift,
				expectedElapsed,
				actualElapsed
			})

			// 触发时钟漂移事件
			this.onClockDrift(detected => {
				logger.security.warn('时钟漂移已恢复', {
					wasDetected: detected
				})
			})
		} else if (this.detectedDrift) {
			this.detectedDrift = false
		}
	}

	/**
	 * 时钟漂移回调
	 */
	private onClockDrift(callback: (detected: boolean) => void): void {
		// 简单实现：立即检查是否恢复
		setTimeout(() => {
			callback(!this.detectedDrift)
		}, 1000)
	}

	/**
	 * 获取时钟状态
	 */
	getStatus(): {
		monotonicTime: number
		detectedDrift: boolean
		uptime: number
	} {
		return {
			monotonicTime: this.getMonotonicTime(),
			detectedDrift: this.detectedDrift,
			uptime: this.getMonotonicTime()
		}
	}

	/**
	 * 销毁时钟
	 */
	destroy(): void {
		if (this.syncTimer) {
			clearInterval(this.syncTimer)
			this.syncTimer = null
		}
	}
}

/**
 * 带单调时钟的缓存
 *
 * 使用单调时间管理缓存过期
 */
export class MonotonicCache<K, V> {
	private cache = new Map<K, { value: V; timePoint: TimePoint; ttl: number }>()
	private clock: MonotonicClock
	private cleanupInterval: any = null

	constructor(clock?: MonotonicClock, cleanupInterval = 60000) {
		this.clock = clock || new MonotonicClock()

		// 定期清理过期缓存
		this.cleanupInterval = setInterval(() => {
			this.cleanup()
		}, cleanupInterval)
	}

	/**
	 * 设置缓存
	 */
	set(key: K, value: V, ttl: number): void {
		this.cache.set(key, {
			value,
			timePoint: this.clock.createTimePoint(),
			ttl
		})
	}

	/**
	 * 获取缓存
	 */
	get(key: K): V | undefined {
		const item = this.cache.get(key)

		if (!item) {
			return undefined
		}

		// 检查是否过期
		if (this.clock.isExpired(item.timePoint, item.ttl)) {
			this.cache.delete(key)
			return undefined
		}

		return item.value
	}

	/**
	 * 删除缓存
	 */
	delete(key: K): boolean {
		return this.cache.delete(key)
	}

	/**
	 * 清空缓存
	 */
	clear(): void {
		this.cache.clear()
	}

	/**
	 * 清理过期缓存
	 */
	cleanup(): number {
		let cleaned = 0

		for (const [key, item] of this.cache.entries()) {
			if (this.clock.isExpired(item.timePoint, item.ttl)) {
				this.cache.delete(key)
				cleaned++
			}
		}

		return cleaned
	}

	/**
	 * 获取缓存大小
	 */
	size(): number {
		return this.cache.size
	}

	/**
	 * 获取所有键
	 */
	keys(): K[] {
		return Array.from(this.cache.keys())
	}

	/**
	 * 销毁缓存
	 */
	destroy(): void {
		if (this.cleanupInterval) {
			clearInterval(this.cleanupInterval)
			this.cleanupInterval = null
		}
		this.clear()
	}
}

/**
 * 全局单调时钟实例
 */
export const monotonicClock = new MonotonicClock()

/**
 * 便捷函数：获取单调时间
 */
export function getMonotonicTime(): number {
	return monotonicClock.getMonotonicTime()
}

/**
 * 便捷函数：创建时间点
 */
export function createTimePoint(): TimePoint {
	return monotonicClock.createTimePoint()
}

/**
 * 便捷函数：检查是否过期
 */
export function isExpired(point: TimePoint, timeout: number): boolean {
	return monotonicClock.isExpired(point, timeout)
}

/**
 * 便捷函数：创建单调缓存
 */
export function createMonotonicCache<K, V>(
	cleanupInterval?: number
): MonotonicCache<K, V> {
	return new MonotonicCache(monotonicClock, cleanupInterval)
}
