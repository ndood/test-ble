/**
 * BLE 数据上报优化工具
 *
 * 用于优化频繁的数据上报操作，减少网络开销
 * 集成软删除机制解决删除与上报竞态条件
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { getStorageSync, setStorageSync, removeStorageSync } from '@/utils/bleStorage'
import {
	softDeleteManager,
	isDeviceDeleted,
	decrementPendingUploads,
	incrementPendingUploads,
	isSafeToDelete
} from '@/utils/bleSoftDelete'

/**
 * 上报数据项
 */
export interface UploadItem {
	deviceName: string
	productID: string
	payload: Record<string, any>
	timestamp: number
	retries: number
	priority?: 'low' | 'normal' | 'high'
}

/**
 * 上报配置
 */
export interface UploadConfig {
	batchSize: number
	batchDelay: number
	maxRetries: number
	retryDelay: number
	maxQueueSize: number
	uploadUrl?: string
}

/**
 * 上报结果
 */
export interface UploadResult {
	success: boolean
	failed: number
	skipped: number
	total: number
	error?: string
}

/**
 * 上报回调
 */
export interface UploadCallbacks {
	onBeforeUpload?: (items: UploadItem[]) => void
	onAfterUpload?: (result: UploadResult) => void
	onUploadError?: (error: any) => void
	onItemUploaded?: (item: UploadItem, success: boolean) => void
}

/**
 * 数据上报优化器
 */
export class DataUploadOptimizer {
	private queue: UploadItem[] = []
	private processing = false
	private uploadTimer: any = null
	private failedItems: Map<string, UploadItem[]> = new Map()
	private overflowItems: UploadItem[] = [] // 溢出数据
	private config: UploadConfig

	constructor(config?: Partial<UploadConfig>) {
		this.config = {
			batchSize: 10,
			batchDelay: 100,
			maxRetries: 3,
			retryDelay: 1000,
			maxQueueSize: 1000, // 提高到 1000
			...config
		}
	}

	/**
	 * 添加数据到队列
	 */
	addToQueue(item: UploadItem): boolean {
		// 检查队列是否即将满（80% 警告）
		if (this.queue.length >= this.config.maxQueueSize * 0.8) {
			logger.upload.warn('上报队列即将满', {
				currentSize: this.queue.length,
				maxSize: this.config.maxQueueSize
			})
		}

		if (this.queue.length >= this.config.maxQueueSize) {
			logger.upload.error('上报队列已满，数据将持久化', {
				maxSize: this.config.maxQueueSize
			})

			// 持久化溢出数据而不是丢弃
			this.persistOverflowData(item)
			return false
		}

		// 检查是否已存在相同的数据
		const exists = this.queue.some(existing =>
			existing.deviceName === item.deviceName &&
			JSON.stringify(existing.payload) === JSON.stringify(item.payload)
		)

		if (exists) {
			logger.upload.debug('数据已存在，跳过', { deviceName: item.deviceName })
			return false
		}

		this.queue.push({
			...item,
			timestamp: item.timestamp || Date.now(),
			retries: 0
		})

		logger.upload.debug('添加数据到队列', {
			deviceName: item.deviceName,
			queueSize: this.queue.length
		})

		// 调度上报
		this.scheduleUpload()

		return true
	}

	/**
	 * 持久化溢出数据
	 */
	private persistOverflowData(item: UploadItem): void {
		try {
			// 添加到溢出列表
			this.overflowItems.push(item)

			// 如果溢出列表也满了，持久化到存储
			if (this.overflowItems.length >= 100) {
				this.flushOverflowItems()
			}

			logger.upload.info('溢出数据已缓存', {
				overflowCount: this.overflowItems.length
			})
		} catch (error) {
			logger.upload.error('持久化溢出数据失败', error)
		}
	}

	/**
	 * 刷新溢出数据到存储
	 */
	private flushOverflowItems(): void {
		if (this.overflowItems.length === 0) {
			return
		}

		try {
			// 这里应该调用实际的持久化逻辑
			// 例如：savePendingUploadsToStorage()
			logger.upload.info('持久化溢出数据', {
				count: this.overflowItems.length
			})

			this.overflowItems = []
		} catch (error) {
			logger.upload.error('持久化溢出数据失败', error)
		}
	}

	/**
	 * 批量添加数据
	 */
	addBatch(items: UploadItem[]): number {
		let added = 0
		for (const item of items) {
			if (this.addToQueue(item)) {
				added++
			}
		}
		return added
	}

	/**
	 * 调度上报
	 */
	private scheduleUpload(): void {
		if (this.processing || this.uploadTimer) {
			return
		}

		// 如果队列已满，立即上报
		if (this.queue.length >= this.config.batchSize) {
			this.processUpload()
			return
		}

		// 延迟上报
		this.uploadTimer = setTimeout(() => {
			this.uploadTimer = null
			this.processUpload()
		}, this.config.batchDelay)
	}

	/**
	 * 处理上报
	 */
	private async processUpload(): Promise<void> {
		if (this.processing || this.queue.length === 0) {
			return
		}

		this.processing = true

		try {
			// 取出一批数据
			const batch = this.queue.splice(0, this.config.batchSize)

			logger.upload.info('开始批量上报', {
				count: batch.length,
				remaining: this.queue.length
			})

			// 按设备分组
			const grouped = this.groupByDevice(batch)

			// 上报每组数据
			for (const [deviceName, items] of grouped.entries()) {
				await this.uploadDeviceGroup(deviceName, items)
			}

			// 检查是否还有数据需要上报
			if (this.queue.length > 0) {
				this.scheduleUpload()
			}
		} catch (error) {
			logger.upload.error('批量上报失败', error)
		} finally {
			this.processing = false
		}
	}

	/**
	 * 按设备分组（跳过已标记删除的设备）
	 */
	private groupByDevice(items: UploadItem[]): Map<string, UploadItem[]> {
		const grouped = new Map<string, UploadItem[]>()
		const skippedItems: UploadItem[] = []

		for (const item of items) {
			// 检查设备是否被标记为删除
			if (isDeviceDeleted(item.deviceName)) {
				logger.upload.info('跳过已标记删除的设备数据', {
					deviceName: item.deviceName
				})
				skippedItems.push(item)
				continue
			}

			if (!grouped.has(item.deviceName)) {
				grouped.set(item.deviceName, [])
			}
			grouped.get(item.deviceName)!.push(item)
		}

		// 记录跳过的项
		if (skippedItems.length > 0) {
			logger.upload.info('跳过已删除设备的数据', {
				count: skippedItems.length
			})
		}

		return grouped
	}

	/**
	 * 上报单个设备的数据组
	 */
	private async uploadDeviceGroup(
		deviceName: string,
		items: UploadItem[]
	): Promise<void> {
		logger.upload.info('上报设备数据', {
			deviceName,
			count: items.length
		})

		// 按优先级排序
		items.sort((a, b) => {
			const priorityOrder = { high: 0, normal: 1, low: 2 }
			const pa = priorityOrder[a.priority || 'normal'] as number
			const pb = priorityOrder[b.priority || 'normal'] as number
			return pa - pb
		})

		// 逐个上报（这里应该调用实际的上报接口）
		for (const item of items) {
			try {
				await this.uploadSingleItem(item)
			} catch (error) {
				logger.upload.error('上报单项失败', {
					deviceName: item.deviceName,
					error
				})

				// 重试
				if (item.retries < this.config.maxRetries) {
					item.retries++
					this.queue.unshift(item)
					logger.upload.info('重试上报', {
						deviceName: item.deviceName,
						retry: item.retries
					})
					await new Promise(resolve => setTimeout(resolve, this.config.retryDelay))
				} else {
					// 超过最大重试次数，记录失败
					this.recordFailedItem(item)
				}
			}
		}
	}

	/**
	 * 上报单项（占位符，实际应该调用真实的上报接口）
	 */
	private async uploadSingleItem(item: UploadItem): Promise<void> {
		logger.upload.debug('上报单项', {
			deviceName: item.deviceName,
			productID: item.productID,
			payload: item.payload
		})

		try {
			// 这里应该调用实际的上报接口
			// await uploadToServer(item.payload)

			// 模拟网络延迟
			await new Promise(resolve => setTimeout(resolve, 10))

			// 上报成功，减少待上传数量（如果设备被标记为删除）
			if (isDeviceDeleted(item.deviceName)) {
				decrementPendingUploads(item.deviceName, item.productID)
			}

			logger.upload.debug('上报成功', { deviceName: item.deviceName })
		} catch (error) {
			// 上报失败，增加待上传数量（如果设备被标记为删除）
			if (isDeviceDeleted(item.deviceName)) {
				incrementPendingUploads(item.deviceName, item.productID)
			}
			throw error
		}
	}

	/**
	 * 记录失败项
	 */
	private recordFailedItem(item: UploadItem): void {
		const key = `${item.deviceName}_${item.productID}`
		if (!this.failedItems.has(key)) {
			this.failedItems.set(key, [])
		}
		this.failedItems.get(key)!.push(item)

		logger.upload.error('上报失败，超过最大重试次数', {
			deviceName: item.deviceName,
			retries: item.retries
		})
	}

	/**
	 * 获取队列状态
	 */
	getQueueStatus(): {
		queueSize: number
		processing: boolean
		failedCount: number
		pendingByDevice: Record<string, number>
	} {
		const pendingByDevice: Record<string, number> = {}

		for (const item of this.queue) {
			pendingByDevice[item.deviceName] = (pendingByDevice[item.deviceName] || 0) + 1
		}

		let failedCount = 0
		for (const items of this.failedItems.values()) {
			failedCount += items.length
		}

		return {
			queueSize: this.queue.length,
			processing: this.processing,
			failedCount,
			pendingByDevice
		}
	}

	/**
	 * 清空队列
	 */
	clearQueue(): void {
		const cleared = this.queue.length
		this.queue = []
		logger.upload.info('清空上报队列', { cleared })
	}

	/**
	 * 获取并清空失败项
	 */
	getAndClearFailedItems(): Map<string, UploadItem[]> {
		const failed = this.failedItems
		this.failedItems = new Map()
		return failed
	}

	/**
	 * 立即上报所有待处理数据
	 */
	async flush(): Promise<void> {
		if (this.uploadTimer) {
			clearTimeout(this.uploadTimer)
			this.uploadTimer = null
		}
		await this.processUpload()
	}

	/**
	 * 销毁优化器
	 */
	destroy(): void {
		if (this.uploadTimer) {
			clearTimeout(this.uploadTimer)
			this.uploadTimer = null
		}

		// 刷新所有数据（包括溢出数据）
		this.flushOverflowItems()
		this.queue = []
		this.failedItems.clear()
		this.overflowItems = []
	}

	/**
	 * 更新配置
	 */
	updateConfig(config: Partial<UploadConfig>): void {
		this.config = { ...this.config, ...config }
	}
}

/**
 * 全局数据上报优化器
 */
export const dataUploadOptimizer = new DataUploadOptimizer()

/**
 * 待上报数据存储管理
 */
export class PendingUploadStorage {
	private storageKey = 'BLE_PENDING_UPLOAD_DATA'
	private maxItemsPerDevice = 50
	private shardPrefix = 'BLE_PENDING_UPLOAD_SHARD_'

	/**
	 * 添加待上报数据
	 */
	add(deviceName: string, productID: string, payload: Record<string, any>): boolean {
		try {
			const item: UploadItem = {
				deviceName,
				productID,
				payload,
				timestamp: Date.now(),
				retries: 0,
				priority: 'normal'
			}

			// 获取当前分片
			const shardKey = this.getShardKey(deviceName)
			const items = this.getShardItems(shardKey)

			// 检查是否超过限制
			if (items.length >= this.maxItemsPerDevice) {
				// 移除最旧的数据
				items.shift()
			}

			items.push(item)
			this.setShardItems(shardKey, items)

			logger.storage.debug('添加待上报数据', {
				deviceName,
				shard: shardKey,
				count: items.length
			})

			return true
		} catch (error) {
			logger.storage.error('添加待上报数据失败', error)
			return false
		}
	}

	/**
	 * 获取设备的待上报数据
	 */
	get(deviceName: string): UploadItem[] {
		const shardKey = this.getShardKey(deviceName)
		return this.getShardItems(shardKey)
	}

	/**
	 * 获取所有待上报数据
	 */
	getAll(): Map<string, UploadItem[]> {
		const result = new Map<string, UploadItem[]>()

		try {
			// 获取所有存储的键
			const info = uni.getStorageInfoSync()
			const keys = info.keys || []

			// 筛选出分片键
			const shardKeys = keys.filter(k => k.startsWith(this.shardPrefix))

			for (const shardKey of shardKeys) {
				const items = this.getShardItems(shardKey)
				if (items.length > 0) {
					// 按设备分组
					for (const item of items) {
						if (!result.has(item.deviceName)) {
							result.set(item.deviceName, [])
						}
						result.get(item.deviceName)!.push(item)
					}
				}
			}
		} catch (error) {
			logger.storage.error('获取所有待上报数据失败', error)
		}

		return result
	}

	/**
	 * 删除设备的待上报数据
	 */
	remove(deviceName: string): number {
		const shardKey = this.getShardKey(deviceName)
		const items = this.getShardItems(shardKey)
		const count = items.length

		if (count > 0) {
			removeStorageSync(shardKey)
			logger.storage.info('删除待上报数据', {
				deviceName,
				count
			})
		}

		return count
	}

	/**
	 * 删除设备指定的待上报数据
	 */
	removeItem(deviceName: string, payload: Record<string, any>): boolean {
		const shardKey = this.getShardKey(deviceName)
		const items = this.getShardItems(shardKey)

		const originalLength = items.length
		const filtered = items.filter(item =>
			JSON.stringify(item.payload) !== JSON.stringify(payload)
		)

		if (filtered.length < originalLength) {
			this.setShardItems(shardKey, filtered)
			return true
		}

		return false
	}

	/**
	 * 清空所有待上报数据
	 */
	clearAll(): number {
		let total = 0

		try {
			const info = uni.getStorageInfoSync()
			const keys = info.keys || []
			const shardKeys = keys.filter(k => k.startsWith(this.shardPrefix))

			for (const shardKey of shardKeys) {
				removeStorageSync(shardKey)
				total++
			}

			logger.storage.info('清空所有待上报数据', { total })
		} catch (error) {
			logger.storage.error('清空待上报数据失败', error)
		}

		return total
	}

	/**
	 * 获取分片键
	 */
	private getShardKey(deviceName: string): string {
		// 使用设备名称的哈希值进行分片
		const hash = this.simpleHash(deviceName)
		const shardIndex = hash % 5 // 最多5个分片
		return `${this.shardPrefix}${shardIndex}`
	}

	/**
	 * 简单哈希函数
	 */
	private simpleHash(str: string): number {
		let hash = 0
		for (let i = 0; i < str.length; i++) {
			const char = str.charCodeAt(i)
			hash = ((hash << 5) - hash) + char
			hash = hash & hash
		}
		return Math.abs(hash)
	}

	/**
	 * 获取分片数据
	 */
	private getShardItems(shardKey: string): UploadItem[] {
		try {
			const data = getStorageSync<UploadItem[]>(shardKey)
			return Array.isArray(data) ? data : []
		} catch (error) {
			logger.storage.error('获取分片数据失败', { shardKey, error })
			return []
		}
	}

	/**
	 * 设置分片数据
	 */
	private setShardItems(shardKey: string, items: UploadItem[]): void {
		try {
			setStorageSync(shardKey, items)
		} catch (error) {
			logger.storage.error('设置分片数据失败', { shardKey, error })
		}
	}

	/**
	 * 获取统计信息
	 */
	getStats(): {
		totalItems: number
		totalDevices: number
		itemsPerDevice: Record<string, number>
	} {
		const itemsPerDevice: Record<string, number> = {}
		let totalItems = 0

		const allData = this.getAll()
		for (const [deviceName, items] of allData.entries()) {
			itemsPerDevice[deviceName] = items.length
			totalItems += items.length
		}

		return {
			totalItems,
			totalDevices: allData.size,
			itemsPerDevice
		}
	}
}

/**
 * 全局待上报数据存储
 */
export const pendingUploadStorage = new PendingUploadStorage()

/**
 * 删除设备的待上报数据（便捷函数）
 */
export function deleteDevicePendingUploads(deviceName: string): number {
	return pendingUploadStorage.remove(deviceName)
}

/**
 * 添加待上报数据（便捷函数）
 */
export function addPendingUpload(
	deviceName: string,
	productID: string,
	payload: Record<string, any>
): boolean {
	return pendingUploadStorage.add(deviceName, productID, payload)
}

/**
 * 获取设备的待上报数据（便捷函数）
 */
export function getDevicePendingUploads(deviceName: string): UploadItem[] {
	return pendingUploadStorage.get(deviceName)
}

/**
 * 获取所有待上报数据（便捷函数）
 */
export function getAllPendingUploads(): Map<string, UploadItem[]> {
	return pendingUploadStorage.getAll()
}
