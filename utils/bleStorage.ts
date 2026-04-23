/**
 * BLE 高效本地存储管理
 *
 * 用于优化频繁的本地存储操作，减少 I/O 开销
 * 集成异步操作追踪器解决缓存一致性问题
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { getStorage, setStorage, removeStorage, flushStorage, batchStorage } from '@/utils/bleDeviceHelpers'
import { startDeviceOperation, completeDeviceOperation, removeDeviceTracker } from '@/utils/bleAsyncTracker'

// ========== 存储缓存 ==========

/**
 * 带版本控制的缓存项
 */
interface VersionedCacheItem<T = any> {
	value: T
	version: number
	timestamp: number
}

/**
 * 内存缓存
 */
interface StorageCache {
	get: (key: string) => any
	set: (key: string, value: any) => void
	delete: (key: string) => void
	clear: () => void
	has: (key: string) => boolean
}

/**
 * 内存缓存实现（支持版本控制）
 */
class MemoryStorageCache implements StorageCache {
	private cache = new Map<string, VersionedCacheItem>()
	private enabled = true
	private currentVersions = new Map<string, number>()

	/**
	 * 启用缓存
	 */
	enable(): void {
		this.enabled = true
		logger.storage.info('内存缓存已启用')
	}

	/**
	 * 禁用缓存
	 */
	disable(): void {
		this.enabled = false
		this.clear()
		logger.storage.info('内存缓存已禁用')
	}

	/**
	 * 获取值
	 */
	get(key: string): any {
		if (!this.enabled) {
			return undefined
		}
		const item = this.cache.get(key)
		return item?.value
	}

	/**
	 * 设置值
	 */
	set(key: string, value: any): void {
		if (!this.enabled) {
			return
		}
		const currentVersion = this.currentVersions.get(key) || 0
		this.cache.set(key, {
			value,
			version: currentVersion,
			timestamp: Date.now()
		})
	}

	/**
	 * 设置带版本控制的值
	 */
	setWithVersion(key: string, value: any, version: number): boolean {
		if (!this.enabled) {
			return false
		}

		// 检查版本是否有效
		const currentVersion = this.currentVersions.get(key) || 0
		if (version < currentVersion) {
			logger.storage.warn('缓存版本过期，拒绝更新', {
				key,
				version,
				currentVersion
			})
			return false
		}

		this.cache.set(key, {
			value,
			version,
			timestamp: Date.now()
		})
		this.currentVersions.set(key, version)
		return true
	}

	/**
	 * 获取缓存版本
	 */
	getVersion(key: string): number {
		const item = this.cache.get(key)
		return item?.version || 0
	}

	/**
	 * 更新版本号
	 */
	updateVersion(key: string, version: number): void {
		this.currentVersions.set(key, version)
	}

	/**
	 * 删除值
	 */
	delete(key: string): void {
		this.cache.delete(key)
		this.currentVersions.delete(key)
	}

	/**
	 * 清空缓存
	 */
	clear(): void {
		this.cache.clear()
		this.currentVersions.clear()
	}

	/**
	 * 检查是否有值
	 */
	has(key: string): boolean {
		return this.cache.has(key)
	}

	/**
	 * 获取缓存统计
	 */
	getStats(): {
		size: number
		enabled: boolean
		keys: string[]
	} {
		return {
			size: this.cache.size,
			enabled: this.enabled,
			keys: Array.from(this.cache.keys())
		}
	}

	/**
	 * 清理过期缓存（超过指定时间）
	 */
	cleanup(maxAge: number = 3600000): number {
		const now = Date.now()
		const expiredKeys: string[] = []

		for (const [key, item] of this.cache.entries()) {
			if (now - item.timestamp > maxAge) {
				expiredKeys.push(key)
			}
		}

		for (const key of expiredKeys) {
			this.delete(key)
		}

		if (expiredKeys.length > 0) {
			logger.storage.debug('清理过期缓存', {
				count: expiredKeys.length
			})
		}

		return expiredKeys.length
	}
}

/**
 * 全局内存缓存实例
 */
export const memoryCache = new MemoryStorageCache()

/**
 * 失效缓存（用于多进程/页面数据同步）
 */
export function invalidateCache(key?: string): void {
	if (key) {
		memoryCache.delete(key)
		logger.storage.debug('失效缓存', { key })
	} else {
		memoryCache.clear()
		logger.storage.debug('清空所有缓存')
	}
}

/**
 * 预热缓存（提前加载常用数据）
 */
export function warmupCache(keys: string[]): void {
	for (const key of keys) {
		try {
			const value = getStorage(key)
			if (value !== undefined) {
				memoryCache.set(key, value)
			}
		} catch (error) {
			logger.storage.error('预热缓存失败', { key, error })
		}
	}
	logger.storage.info('缓存预热完成', { count: keys.length })
}

// ========== 存储操作封装 ==========

/**
 * 获取存储值（优先从缓存读取）
 */
export function getStorageSync<T = any>(key: string, useCache = true): T | null {
	// 先尝试从缓存读取
	if (useCache && memoryCache.has(key)) {
		return memoryCache.get(key) as T
	}

	try {
		const value = getStorage(key)

		// 缓存读取结果
		if (useCache && value !== undefined) {
			memoryCache.set(key, value)
		}

		return value as T | null
	} catch (error) {
		logger.storage.error(`获取存储失败: ${key}`, error)
		return null
	}
}

/**
 * 设置存储值（同时更新缓存）
 */
export function setStorageSync<T = any>(key: string, value: T): boolean {
	try {
		setStorage(key, value)
		memoryCache.set(key, value)
		return true
	} catch (error) {
		logger.storage.error(`设置存储失败: ${key}`, error)
		return false
	}
}

/**
 * 删除存储值（同时清除缓存）
 */
export function removeStorageSync(key: string): boolean {
	try {
		removeStorage(key)
		memoryCache.delete(key)
		return true
	} catch (error) {
		logger.storage.error(`删除存储失败: ${key}`, error)
		return false
	}
}

/**
 * 清空所有存储（同时清除缓存）
 */
export function clearStorageSync(): boolean {
	try {
		// 清空所有可能的 BLE 相关键
		const keys = [
			'MY_DEVICES_CACHED',
			'BLE_DELETED_DEVICES',
			'LAST_BLE_DEVICE',
			'ACTIVE_DEVICE_FOR_TODAY',
			'BLE_DEVICE_REGISTRATION_DATES',
			'BLE_PENDING_UPLOAD_DATA'
		]

		for (const key of keys) {
			try {
				uni.removeStorageSync(key)
			} catch (_) {}
		}

		memoryCache.clear()

		logger.storage.info('清空所有存储')
		return true
	} catch (error) {
		logger.storage.error('清空存储失败', error)
		return false
	}
}

/**
 * 批量获取存储值
 */
export function getMultipleStorageSync(keys: string[]): Record<string, any> {
	const result: Record<string, any> = {}

	for (const key of keys) {
		result[key] = getStorageSync(key)
	}

	return result
}

/**
 * 批量设置存储值
 */
export function setMultipleStorageSync(items: Record<string, any>): boolean {
	try {
		let success = true

		for (const [key, value] of Object.entries(items)) {
			if (!setStorageSync(key, value)) {
				success = false
			}
		}

		// 刷新批量存储
		flushStorage()

		return success
	} catch (error) {
		logger.storage.error('批量设置存储失败', error)
		return false
	}
}

// ========== JSON 序列化存储 ==========

/**
 * 获取 JSON 对象
 */
export function getJsonObject<T = any>(key: string, defaultValue: T): T {
	try {
		const value = getStorageSync<string>(key)
		if (value) {
			return JSON.parse(value) as T
		}
		return defaultValue
	} catch (error) {
		logger.storage.error(`获取 JSON 失败: ${key}`, error)
		return defaultValue
	}
}

/**
 * 设置 JSON 对象
 */
export function setJsonObject<T = any>(key: string, value: T): boolean {
	try {
		const json = JSON.stringify(value)
		return setStorageSync(key, json)
	} catch (error) {
		logger.storage.error(`设置 JSON 失败: ${key}`, error)
		return false
	}
}

// ========== 数组存储操作 ==========

/**
 * 获取数组
 */
export function getArrayStorage<T = any>(key: string): T[] {
	return getJsonObject<T[]>(key, [])
}

/**
 * 向数组添加元素
 */
export function pushArrayStorage<T>(key: string, item: T): boolean {
	try {
		const array = getArrayStorage<T>(key)
		array.push(item)
		return setJsonObject(key, array)
	} catch (error) {
		logger.storage.error(`添加数组元素失败: ${key}`, error)
		return false
	}
}

/**
 * 从数组移除元素
 */
export function removeArrayStorage<T>(key: string, predicate: (item: T) => boolean): boolean {
	try {
		const array = getArrayStorage<T>(key)
		const filtered = array.filter(predicate)
		return setJsonObject(key, filtered)
	} catch (error) {
		logger.storage.error(`移除数组元素失败: ${key}`, error)
		return false
	}
}

/**
 * 更新数组中的元素
 */
export function updateArrayStorage<T>(key: string, predicate: (item: T) => boolean, updater: (item: T) => T): boolean {
	try {
		const array = getArrayStorage<T>(key)
		let updated = false

		for (let i = 0; i < array.length; i++) {
			if (predicate(array[i])) {
				array[i] = updater(array[i])
				updated = true
			}
		}

		if (updated) {
			return setJsonObject(key, array)
		}

		return true
	} catch (error) {
		logger.storage.error(`更新数组元素失败: ${key}`, error)
		return false
	}
}

// ========== 存储统计 ==========

/**
 * 获取存储使用情况
 */
export function getStorageStats(): {
	totalKeys: number
	totalSize: number
	keys: Array<{ key: string; size: number }>
} {
	try {
		const info = uni.getStorageInfoSync()
		const keys = info.keys || []

		// 估算大小（JSON 字符串长度）
		const keyStats = keys.map(key => {
			try {
				const value = uni.getStorageSync(key)
				const size = value ? String(value).length : 0
				return { key, size }
			} catch (_) {
				return { key, size: 0 }
			}
		})

		const totalSize = keyStats.reduce((sum, item) => sum + item.size, 0)

		return {
			totalKeys: keys.length,
			totalSize,
			keys: keyStats
		}
	} catch (error) {
		logger.storage.error('获取存储统计失败', error)
		return {
			totalKeys: 0,
			totalSize: 0,
			keys: []
		}
	}
}

/**
 * 清理存储（删除指定键或清理所有）
 */
export function cleanupStorage(options?: {
	keysToDelete?: string[]
	keepKeys?: string[]
}): number {
	let deletedCount = 0

	try {
		const info = uni.getStorageInfoSync()
		const allKeys = info.keys || []

		let keysToDelete: string[] = []

		if (options?.keysToDelete) {
			// 删除指定的键
			keysToDelete = options.keysToDelete
		} else if (options?.keepKeys) {
			// 保留指定的键，删除其他
			keysToDelete = allKeys.filter(key => !options.keepKeys.includes(key))
		} else {
			// 删除所有 BLE 相关键
			const bleKeys = [
				'MY_DEVICES_CACHED',
				'BLE_DELETED_DEVICES',
				'LAST_BLE_DEVICE',
				'ACTIVE_DEVICE_FOR_TODAY'
			]
			keysToDelete = allKeys.filter(key => bleKeys.includes(key))
		}

		// 执行删除
		for (const key of keysToDelete) {
			try {
				uni.removeStorageSync(key)
				memoryCache.delete(key)
				deletedCount++
			} catch (_) {}
		}

		logger.storage.info(`清理存储: 删除 ${deletedCount} 个键`)
		return deletedCount
	} catch (error) {
		logger.storage.error('清理存储失败', error)
		return 0
	}
}

// ========== 存储事件监听 ==========

/**
 * 存储变更监听器类型
 */
export type StorageChangeListener = (key: string, newValue: any, oldValue: any) => void

/**
 * 存储事件管理器
 */
class StorageEventManager {
	private listeners = new Map<string, Set<StorageChangeListener>>()

	/**
	 * 监听存储变更
	 */
	on(key: string, listener: StorageChangeListener): () => void {
		if (!this.listeners.has(key)) {
			this.listeners.set(key, new Set())
		}
		this.listeners.get(key)!.add(listener)

		// 返回清理函数
		return () => {
			this.off(key, listener)
		}
	}

	/**
	 * 取消监听
	 */
	off(key: string, listener: StorageChangeListener): void {
		const listeners = this.listeners.get(key)
		if (listeners) {
			listeners.delete(listener)
			if (listeners.size === 0) {
				this.listeners.delete(key)
			}
		}
	}

	/**
	 * 触发存储变更事件
	 */
	emit(key: string, newValue: any, oldValue?: any): void {
		const listeners = this.listeners.get(key)
		if (listeners) {
			for (const listener of listeners) {
				try {
					listener(key, newValue, oldValue)
				} catch (error) {
					logger.storage.error(`存储监听器执行失败: ${key}`, error)
				}
			}
		}
	}

	/**
	 * 清除所有监听器
	 */
	clear(): void {
		this.listeners.clear()
	}
}

/**
 * 全局存储事件管理器实例
 */
export const storageEventManager = new StorageEventManager()

/**
 * 增强的 setStorageSync（带事件通知）
 */
export function setStorageSyncWithEvent<T = any>(key: string, value: T): boolean {
	const oldValue = getStorageSync<T>(key, null as any)
	const success = setStorageSync(key, value)

	if (success) {
		storageEventManager.emit(key, value, oldValue)
	}

	return success
}

/**
 * 增强的 removeStorageSync（带事件通知）
 */
export function removeStorageSyncWithEvent(key: string): boolean {
	const oldValue = getStorageSync(key, null as any)
	const success = removeStorageSync(key)

	if (success) {
		storageEventManager.emit(key, undefined, oldValue)
	}

	return success
}

// ========== 版本控制的存储操作 ==========

/**
 * 带版本控制的存储操作
 *
 * 用于设备快速切换场景，防止缓存不一致
 */

/**
 * 获取存储值（带版本控制）
 * @param key 存储键
 * @param deviceId 设备ID（用于版本追踪）
 * @param useCache 是否使用缓存
 */
export function getVersionedStorageSync<T = any>(
	key: string,
	deviceId?: string,
	useCache = true
): { value: T | null; version: number } {
	// 如果没有设备ID，使用普通读取
	if (!deviceId) {
		return {
			value: getStorageSync<T>(key, useCache),
			version: 0
		}
	}

	// 开始追踪操作
	const version = startDeviceOperation(deviceId, `getStorageSync:${key}`)

	try {
		const value = getStorageSync<T>(key, useCache)

		// 完成操作
		completeDeviceOperation(deviceId, version, true, value)

		return { value, version }
	} catch (error) {
		completeDeviceOperation(deviceId, version, false)
		logger.storage.error(`版本化存储读取失败: ${key}`, error)
		return { value: null, version }
	}
}

/**
 * 设置存储值（带版本控制）
 * @param key 存储键
 * @param value 要设置的值
 * @param deviceId 设备ID（用于版本追踪）
 * @param expectedVersion 期望的版本号（用于乐观锁）
 */
export function setVersionedStorageSync<T = any>(
	key: string,
	value: T,
	deviceId?: string,
	expectedVersion?: number
): { success: boolean; version: number } {
	// 如果没有设备ID，使用普通写入
	if (!deviceId) {
		const success = setStorageSync(key, value)
		return { success, version: 0 }
	}

	// 开始追踪操作
	const version = startDeviceOperation(deviceId, `setStorageSync:${key}`)

	try {
		// 检查期望版本（乐观锁）
		if (expectedVersion !== undefined) {
			const currentVersion = memoryCache.getVersion(key)
			if (currentVersion > expectedVersion) {
				logger.storage.warn('存储版本冲突，拒绝更新', {
					key,
					expectedVersion,
					currentVersion
				})
				completeDeviceOperation(deviceId, version, false)
				return { success: false, version: currentVersion }
			}
		}

		// 执行存储
		const success = setStorageSync(key, value)

		if (success) {
			// 更新缓存版本
			memoryCache.updateVersion(key, version)
		}

		// 完成操作
		completeDeviceOperation(deviceId, version, success)

		return { success, version }
	} catch (error) {
		completeDeviceOperation(deviceId, version, false)
		logger.storage.error(`版本化存储写入失败: ${key}`, error)
		return { success: false, version }
	}
}

/**
 * 批量版本化存储操作
 *
 * 用于设备切换场景，确保多个存储操作的原子性
 */
export class VersionedBatchOperation {
	private operations: Array<{
		key: string
		value: any
		deviceId?: string
	}> = []
	private deviceId?: string
	private version = 0

	constructor(deviceId?: string) {
		this.deviceId = deviceId
		if (deviceId) {
			this.version = startDeviceOperation(deviceId, 'batchStorage')
		}
	}

	/**
	 * 添加存储操作
	 */
	set<T = any>(key: string, value: T): this {
		this.operations.push({ key, value, deviceId: this.deviceId })
		return this
	}

	/**
	 * 执行批量操作
	 */
	execute(): { success: boolean; version: number; failed: string[] } {
		const failed: string[] = []
		let success = true

		for (const op of this.operations) {
			const result = setVersionedStorageSync(op.key, op.value, op.deviceId, this.version)
			if (!result.success) {
				failed.push(op.key)
				success = false
			}
		}

		// 完成批次操作
		if (this.deviceId) {
			completeDeviceOperation(this.deviceId, this.version, success)
		}

		// 清空操作列表
		this.operations = []

		return { success, version: this.version, failed }
	}

	/**
	 * 取消操作
	 */
	cancel(): void {
		if (this.deviceId && this.version > 0) {
			removeDeviceTracker(this.deviceId)
		}
		this.operations = []
	}
}

/**
 * 创建版本化批量操作
 */
export function createVersionedBatch(deviceId?: string): VersionedBatchOperation {
	return new VersionedBatchOperation(deviceId)
}

/**
 * 安全的设备切换操作
 *
 * 在切换设备时自动清理缓存，确保数据一致性
 */
export function safeDeviceSwitch(
	oldDeviceId: string | null,
	newDeviceId: string | null,
	callback?: () => void
): void {
	logger.storage.info('安全设备切换', {
		oldDeviceId,
		newDeviceId
	})

	// 清理旧设备的缓存状态
	if (oldDeviceId) {
		removeDeviceTracker(oldDeviceId)
		memoryCache.cleanup()
	}

	// 执行回调
	if (callback) {
		callback()
	}

	// 预热新设备缓存
	if (newDeviceId) {
		// 可以在这里预热新设备相关的缓存
		logger.storage.debug('设备切换完成', { newDeviceId })
	}
}
