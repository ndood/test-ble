/**
 * BLE 存储管理器
 *
 * 解决存储满时的降级方案问题
 * 实现存储容量监控、LRU清理和降级策略
 */

import { logger } from './bleLogger'
import { getStorageInfoSync, removeStorageSync, getStorageSync, setStorageSync } from './bleStorage'

/**
 * 存储状态
 */
export enum StorageStatus {
	NORMAL = 'normal',
	WARNING = 'warning',      // 容量警告（>80%）
	FULL = 'full',            // 存储满
	ERROR = 'error'           // 存储错误
}

/**
 * 清理策略
 */
export enum CleanupStrategy {
	LRU = 'lru',              // 最近最少使用
	FIFO = 'fifo',            // 先进先出
	LARGEST_FIRST = 'largest', // 优先清理大文件
	CUSTOM = 'custom'         // 自定义策略
}

/**
 * 存储项元数据
 */
export interface StorageItemMetadata {
	key: string
	size: number
	createdAt: number
	lastAccessedAt: number
	accessCount: number
	priority: number          // 优先级（数字越小优先级越高）
	persistent: boolean       // 是否持久保存（不可清理）
}

/**
 * 存储配置
 */
export interface StorageManagerConfig {
	warningThreshold: number     // 警告阈值（0-1）
	cleanupThreshold: number     // 清理阈值（0-1）
	defaultCleanupStrategy: CleanupStrategy
	enableCompression: boolean
	enableAutoCleanup: boolean
	cleanupInterval: number
	preservedKeys: string[]      // 受保护的键（不可清理）
}

/**
 * 存储统计信息
 */
export interface StorageStats {
	totalSize: number
	usedSize: number
	availableSize: number
	usagePercent: number
	status: StorageStatus
	itemCount: number
	metadataCount: number
}

/**
 * 存储管理器
 */
export class StorageManager {
	private metadata = new Map<string, StorageItemMetadata>()
	private config: StorageManagerConfig
	private cleanupTimer: any = null
	private isInitialized = false

	constructor(config?: Partial<StorageManagerConfig>) {
		this.config = {
			warningThreshold: 0.8,
			cleanupThreshold: 0.9,
			defaultCleanupStrategy: CleanupStrategy.LRU,
			enableCompression: false,
			enableAutoCleanup: true,
			cleanupInterval: 300000,  // 5分钟
			preservedKeys: [
				'USER_TOKEN',
				'USER_INFO',
				'MY_DEVICES_CACHED',
				'LAST_BLE_DEVICE'
			],
			...config
		}

		if (this.config.enableAutoCleanup) {
			this.startAutoCleanup()
		}
	}

	/**
	 * 初始化（需要在应用启动时调用）
	 */
	async initialize(): Promise<void> {
		if (this.isInitialized) {
			return
		}

		try {
			// 加载元数据
			await this.loadMetadata()

			// 检查存储状态
			const stats = this.getStats()

			if (stats.status === StorageStatus.FULL) {
				logger.storage.warn('存储已满，执行清理')
				await this.executeCleanup()
			}

			this.isInitialized = true
			logger.storage.info('存储管理器初始化完成')
		} catch (error) {
			logger.storage.error('存储管理器初始化失败', error)
		}
	}

	/**
	 * 加载元数据
	 */
	private async loadMetadata(): Promise<void> {
		try {
			const savedMetadata = getStorageSync<Record<string, StorageItemMetadata>>('BLE_STORAGE_METADATA')

			if (savedMetadata) {
				for (const [key, meta] of Object.entries(savedMetadata)) {
					this.metadata.set(key, meta)
				}
			}

			logger.storage.debug('加载存储元数据', {
				count: this.metadata.size
			})
		} catch (error) {
			logger.storage.error('加载元数据失败', error)
		}
	}

	/**
	 * 保存元数据
	 */
	private async saveMetadata(): Promise<void> {
		try {
			const metadataObj: Record<string, StorageItemMetadata> = {}

			for (const [key, meta] of this.metadata.entries()) {
				metadataObj[key] = meta
			}

			setStorageSync('BLE_STORAGE_METADATA', metadataObj)
		} catch (error) {
			logger.storage.error('保存元数据失败', error)
		}
	}

	/**
	 * 获取存储统计信息
	 */
	getStats(): StorageStats {
		try {
			const info = getStorageInfoSync()

			const totalSize = info.limitSize || 10 * 1024 * 1024  // 默认10MB
			const usedSize = info.currentSize || 0
			const availableSize = totalSize - usedSize
			const usagePercent = totalSize > 0 ? usedSize / totalSize : 0

			let status = StorageStatus.NORMAL

			if (usagePercent >= 1) {
				status = StorageStatus.FULL
			} else if (usagePercent >= this.config.cleanupThreshold) {
				status = StorageStatus.WARNING
			}

			return {
				totalSize,
				usedSize,
				availableSize,
				usagePercent,
				status,
				itemCount: info.keys?.length || 0,
				metadataCount: this.metadata.size
			}
		} catch (error) {
			logger.storage.error('获取存储统计失败', error)

			return {
				totalSize: 0,
				usedSize: 0,
				availableSize: 0,
				usagePercent: 0,
				status: StorageStatus.ERROR,
				itemCount: 0,
				metadataCount: 0
			}
		}
	}

	/**
	 * 设置存储（带元数据管理）
	 */
	set<T>(key: string, value: T, options?: {
		priority?: number
		persistent?: boolean
	}): boolean {
		try {
			// 检查存储状态
			const stats = this.getStats()

			if (stats.status === StorageStatus.FULL) {
				logger.storage.warn('存储已满，尝试清理')
				this.executeCleanup()
			}

			// 序列化值
			const json = JSON.stringify(value)
			const size = json.length

			// 设置值
			setStorageSync(key, value)

			// 更新元数据
			const now = Date.now()
			let meta = this.metadata.get(key)

			if (meta) {
				meta.lastAccessedAt = now
				meta.accessCount++
				meta.size = size
			} else {
				meta = {
					key,
					size,
					createdAt: now,
					lastAccessedAt: now,
					accessCount: 1,
					priority: options?.priority ?? 999,
					persistent: options?.persistent ?? this.config.preservedKeys.includes(key)
				}
			}

			this.metadata.set(key, meta)
			this.saveMetadata()

			return true
		} catch (error) {
			logger.storage.error('设置存储失败', { key, error })

			// 尝试降级策略
			return this.handleStorageFailure(key, value)
		}
	}

	/**
	 * 获取存储（更新访问时间）
	 */
	get<T>(key: string): T | null {
		try {
			const value = getStorageSync<T>(key)

			// 更新元数据
			const meta = this.metadata.get(key)
			if (meta) {
				meta.lastAccessedAt = Date.now()
				meta.accessCount++
			}

			return value
		} catch (error) {
			logger.storage.error('获取存储失败', { key, error })
			return null
		}
	}

	/**
	 * 删除存储
	 */
	remove(key: string): boolean {
		try {
			removeStorageSync(key)
			this.metadata.delete(key)
			this.saveMetadata()
			return true
		} catch (error) {
			logger.storage.error('删除存储失败', { key, error })
			return false
		}
	}

	/**
	 * 处理存储失败（降级策略）
	 */
	private handleStorageFailure<T>(key: string, value: T): boolean {
		logger.storage.warn('存储失败，执行降级策略')

		// 策略1：清理并重试
		const cleaned = this.executeCleanup()

		if (cleaned > 0) {
			try {
				setStorageSync(key, value)
				return true
			} catch (error) {
				logger.storage.error('清理后重试失败', error)
			}
		}

		// 策略2：内存缓存
		logger.storage.warn('存储降级：使用内存缓存', { key })

		// 这里可以将值存储到内存缓存中
		// 注意：应用关闭后会丢失

		return false
	}

	/**
	 * 执行清理
	 */
	executeCleanup(strategy: CleanupStrategy = this.config.defaultCleanupStrategy): number {
		const stats = this.getStats()

		if (stats.status === StorageStatus.NORMAL) {
			return 0
		}

		logger.storage.info('执行存储清理', {
			strategy,
			usagePercent: stats.usagePercent
		})

		let cleaned = 0

		switch (strategy) {
			case CleanupStrategy.LRU:
				cleaned = this.cleanupLRU()
				break
			case CleanupStrategy.FIFO:
				cleaned = this.cleanupFIFO()
				break
			case CleanupStrategy.LARGEST_FIRST:
				cleaned = this.cleanupLargestFirst()
				break
			default:
				cleaned = this.cleanupLRU()
		}

		if (cleaned > 0) {
			logger.storage.info('存储清理完成', { cleaned })
		}

		return cleaned
	}

	/**
	 * LRU清理策略
	 */
	private cleanupLRU(): number {
		// 收集可清理的项
		const cleanupCandidates: StorageItemMetadata[] = []

		for (const meta of this.metadata.values()) {
			if (!meta.persistent) {
				cleanupCandidates.push(meta)
			}
		}

		// 按最后访问时间排序（最久未访问的在前）
		cleanupCandidates.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt)

		// 清理20%的项
		const cleanupCount = Math.ceil(cleanupCandidates.length * 0.2)

		for (let i = 0; i < cleanupCount; i++) {
			const meta = cleanupCandidates[i]
			this.remove(meta.key)
		}

		return cleanupCount
	}

	/**
	 * FIFO清理策略
	 */
	private cleanupFIFO(): number {
		const cleanupCandidates: StorageItemMetadata[] = []

		for (const meta of this.metadata.values()) {
			if (!meta.persistent) {
				cleanupCandidates.push(meta)
			}
		}

		// 按创建时间排序（最早的在前）
		cleanupCandidates.sort((a, b) => a.createdAt - b.createdAt)

		const cleanupCount = Math.ceil(cleanupCandidates.length * 0.2)

		for (let i = 0; i < cleanupCount; i++) {
			const meta = cleanupCandidates[i]
			this.remove(meta.key)
		}

		return cleanupCount
	}

	/**
	 * 大文件优先清理策略
	 */
	private cleanupLargestFirst(): number {
		const cleanupCandidates: StorageItemMetadata[] = []

		for (const meta of this.metadata.values()) {
			if (!meta.persistent) {
				cleanupCandidates.push(meta)
			}
		}

		// 按大小排序（最大的在前）
		cleanupCandidates.sort((a, b) => b.size - a.size)

		// 清理足够释放20%空间的文件
		const stats = this.getStats()
		const targetFreeSize = stats.totalSize * 0.2
		let freedSize = 0
		let cleaned = 0

		for (const meta of cleanupCandidates) {
			if (freedSize >= targetFreeSize) {
				break
			}

			this.remove(meta.key)
			freedSize += meta.size
			cleaned++
		}

		return cleaned
	}

	/**
	 * 启动自动清理
	 */
	private startAutoCleanup(): void {
		this.cleanupTimer = setInterval(() => {
			const stats = this.getStats()

			if (stats.status === StorageStatus.WARNING || stats.status === StorageStatus.FULL) {
				this.executeCleanup()
			}
		}, this.config.cleanupInterval)
	}

	/**
	 * 停止自动清理
	 */
	private stopAutoCleanup(): void {
		if (this.cleanupTimer) {
			clearInterval(this.cleanupTimer)
			this.cleanupTimer = null
		}
	}

	/**
	 * 获取存储项元数据
	 */
	getItemMetadata(key: string): StorageItemMetadata | null {
		return this.metadata.get(key) || null
	}

	/**
	 * 设置项优先级
	 */
	setItemPriority(key: string, priority: number): void {
		const meta = this.metadata.get(key)
		if (meta) {
			meta.priority = priority
			this.saveMetadata()
		}
	}

	/**
	 * 销毁管理器
	 */
	destroy(): void {
		this.stopAutoCleanup()
		this.metadata.clear()
		logger.storage.info('销毁存储管理器')
	}
}

/**
 * 全局存储管理器实例
 */
export const storageManager = new StorageManager()

/**
 * 便捷函数：初始化存储管理器
 */
export async function initStorageManager(): Promise<void> {
	return storageManager.initialize()
}

/**
 * 便捷函数：获取存储统计
 */
export function getStorageStats(): StorageStats {
	return storageManager.getStats()
}

/**
 * 便捷函数：执行存储清理
 */
export function cleanupStorage(strategy?: CleanupStrategy): number {
	return storageManager.executeCleanup(strategy)
}
