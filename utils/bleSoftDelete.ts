/**
 * BLE 软删除管理器
 *
 * 解决删除操作与上报队列的竞态条件问题
 * 使用标记删除策略，确保数据安全清理
 */

import { logger } from './bleLogger'

/**
 * 软删除状态
 */
export enum SoftDeleteStatus {
	PENDING = 'pending',     // 等待删除
	SAFE_TO_DELETE = 'safe', // 可以安全删除
	DELETING = 'deleting',   // 正在删除
	DELETED = 'deleted'      // 已删除
}

/**
 * 软删除项
 */
export interface SoftDeleteItem {
	deviceName: string
	deviceId?: string
	productID?: string
	status: SoftDeleteStatus
	markedAt: number
	safeToDeleteAt: number
	retryCount: number
	pendingUploads: number
	metadata?: Record<string, any>
}

/**
 * 软删除管理器配置
 */
export interface SoftDeleteConfig {
	gracePeriod: number          // 宽限期（ms）
	checkInterval: number        // 检查间隔（ms）
	maxRetryCount: number        // 最大重试次数
	enableAutoCleanup: boolean   // 是否自动清理
}

/**
 * 软删除管理器
 *
 * 实现标记删除策略，防止删除操作与上报队列冲突
 */
export class SoftDeleteManager {
	private deletedItems = new Map<string, SoftDeleteItem>()
	private cleanupTimer: any = null
	private config: SoftDeleteConfig

	constructor(config?: Partial<SoftDeleteConfig>) {
		this.config = {
			gracePeriod: 30000,      // 30秒宽限期
			checkInterval: 5000,     // 5秒检查一次
			maxRetryCount: 3,
			enableAutoCleanup: true,
			...config
		}

		if (this.config.enableAutoCleanup) {
			this.startCleanupTimer()
		}
	}

	/**
	 * 生成删除项的唯一键
	 */
	private generateItemKey(deviceName: string, deviceId?: string): string {
		if (deviceId) {
			return `${deviceName}::${deviceId}`
		}
		return deviceName
	}

	/**
	 * 标记设备为待删除
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID（可选）
	 * @param pendingUploads 待上传数据数量
	 * @param metadata 额外元数据
	 */
	markDeviceDeleted(
		deviceName: string,
		deviceId?: string,
		pendingUploads = 0,
		metadata?: Record<string, any>
	): void {
		const key = this.generateItemKey(deviceName, deviceId)

		// 如果已经存在，更新状态
		if (this.deletedItems.has(key)) {
			const item = this.deletedItems.get(key)!
			item.pendingUploads = pendingUploads
			item.metadata = { ...item.metadata, ...metadata }
			logger.state.debug('更新软删除标记', { key, pendingUploads })
			return
		}

		const now = Date.now()
		const item: SoftDeleteItem = {
			deviceName,
			deviceId,
			productID: metadata?.productID,
			status: SoftDeleteStatus.PENDING,
			markedAt: now,
			safeToDeleteAt: now + this.config.gracePeriod,
			retryCount: 0,
			pendingUploads,
			metadata
		}

		this.deletedItems.set(key, item)

		logger.state.info('标记设备为待删除', {
			key,
			pendingUploads,
			gracePeriod: this.config.gracePeriod
		})
	}

	/**
	 * 检查设备是否被标记为删除
	 */
	isDeviceDeleted(deviceName: string, deviceId?: string): boolean {
		const key = this.generateItemKey(deviceName, deviceId)
		return this.deletedItems.has(key)
	}

	/**
	 * 检查设备是否可以安全删除
	 */
	isSafeToDelete(deviceName: string, deviceId?: string): boolean {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (!item) {
			return false
		}

		// 检查宽限期是否已过且没有待上传数据
		const now = Date.now()
		return now >= item.safeToDeleteAt && item.pendingUploads <= 0
	}

	/**
	 * 更新待上传数据数量
	 */
	updatePendingUploads(deviceName: string, deviceId: string, count: number): void {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (item) {
			item.pendingUploads = count

			logger.state.debug('更新待上传数量', {
				key,
				count,
				isSafe: this.isSafeToDelete(deviceName, deviceId)
			})
		}
	}

	/**
	 * 减少待上传数据数量（上报成功后调用）
	 */
	decrementPendingUploads(deviceName: string, deviceId?: string): void {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (item && item.pendingUploads > 0) {
			item.pendingUploads--
			logger.state.debug('减少待上传数量', {
				key,
				remaining: item.pendingUploads
			})
		}
	}

	/**
	 * 增加待上传数据数量（上报失败后调用）
	 */
	incrementPendingUploads(deviceName: string, deviceId?: string): void {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (item) {
			item.pendingUploads++
			logger.state.debug('增加待上传数量', {
				key,
				total: item.pendingUploads
			})
		}
	}

	/**
	 * 获取软删除项
	 */
	getDeleteItem(deviceName: string, deviceId?: string): SoftDeleteItem | null {
		const key = this.generateItemKey(deviceName, deviceId)
		return this.deletedItems.get(key) || null
	}

	/**
	 * 获取所有待删除项
	 */
	getPendingDeletes(): SoftDeleteItem[] {
		return Array.from(this.deletedItems.values()).filter(
			item => item.status !== SoftDeleteStatus.DELETED
		)
	}

	/**
	 * 获取可以安全删除的项
	 */
	getSafeToDeleteItems(): SoftDeleteItem[] {
		return Array.from(this.deletedItems.values()).filter(item =>
			this.isSafeToDelete(item.deviceName, item.deviceId)
		)
	}

	/**
	 * 确认删除（在安全删除后调用）
	 */
	confirmDelete(deviceName: string, deviceId?: string): boolean {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (!item) {
			return false
		}

		item.status = SoftDeleteStatus.DELETED

		logger.state.info('确认删除设备', { key })

		// 从列表中移除
		this.deletedItems.delete(key)

		return true
	}

	/**
	 * 取消删除（如果设备被重新添加）
	 */
	cancelDelete(deviceName: string, deviceId?: string): boolean {
		const key = this.generateItemKey(deviceName, deviceId)
		const removed = this.deletedItems.delete(key)

		if (removed) {
			logger.state.info('取消删除设备', { key })
		}

		return removed
	}

	/**
	 * 执行安全删除（检查是否可以删除，然后执行删除）
	 */
	async executeSafeDelete(
		deviceName: string,
		deviceId?: string,
		deleteCallback?: (item: SoftDeleteItem) => Promise<boolean>
	): Promise<boolean> {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (!item) {
			logger.state.warn('尝试删除不存在的软删除项', { key })
			return false
		}

		// 检查是否可以安全删除
		if (!this.isSafeToDelete(deviceName, deviceId)) {
			logger.state.warn('设备尚未达到安全删除条件', {
				key,
				pendingUploads: item.pendingUploads,
				remainingTime: Math.max(0, item.safeToDeleteAt - Date.now())
			})
			return false
		}

		item.status = SoftDeleteStatus.DELETING

		try {
			// 执行删除回调
			if (deleteCallback) {
				const success = await deleteCallback(item)
				if (!success) {
					item.status = SoftDeleteStatus.PENDING
					item.retryCount++

					if (item.retryCount >= this.config.maxRetryCount) {
						logger.state.error('删除重试次数超限', { key })
						return false
					}

					return false
				}
			}

			// 标记为已删除
			this.confirmDelete(deviceName, deviceId)

			logger.state.info('成功执行安全删除', { key })
			return true
		} catch (error) {
			logger.state.error('执行安全删除失败', { key, error })
			item.status = SoftDeleteStatus.PENDING
			return false
		}
	}

	/**
	 * 清理所有可以安全删除的项
	 */
	async cleanupAllSafeItems(
		deleteCallback?: (item: SoftDeleteItem) => Promise<boolean>
	): Promise<{ success: number; failed: number; total: number }> {
		const safeItems = this.getSafeToDeleteItems()

		let success = 0
		let failed = 0

		for (const item of safeItems) {
			const result = await this.executeSafeDelete(
				item.deviceName,
				item.deviceId,
				deleteCallback
			)

			if (result) {
				success++
			} else {
				failed++
			}
		}

		logger.state.info('清理安全删除项', {
			total: safeItems.length,
			success,
			failed
		})

		return { success, failed, total: safeItems.length }
	}

	/**
	 * 启动自动清理定时器
	 */
	private startCleanupTimer(): void {
		if (this.cleanupTimer) {
			return
		}

		this.cleanupTimer = setInterval(() => {
			this.performAutoCleanup()
		}, this.config.checkInterval)

		logger.state.info('启动软删除自动清理定时器', {
			interval: this.config.checkInterval
		})
	}

	/**
	 * 停止自动清理定时器
	 */
	stopCleanupTimer(): void {
		if (this.cleanupTimer) {
			clearInterval(this.cleanupTimer)
			this.cleanupTimer = null
			logger.state.info('停止软删除自动清理定时器')
		}
	}

	/**
	 * 执行自动清理
	 */
	private async performAutoCleanup(): Promise<void> {
		try {
			const safeItems = this.getSafeToDeleteItems()

			if (safeItems.length === 0) {
				return
			}

			logger.state.debug('自动清理：发现可删除项', {
				count: safeItems.length
			})

			// 执行清理
			await this.cleanupAllSafeItems()
		} catch (error) {
			logger.state.error('自动清理失败', error)
		}
	}

	/**
	 * 获取统计信息
	 */
	getStats(): {
		totalItems: number
		pendingItems: number
		safeItems: number
		deletingItems: number
		totalPendingUploads: number
	} {
		const items = Array.from(this.deletedItems.values())

		return {
			totalItems: items.length,
			pendingItems: items.filter(i => i.status === SoftDeleteStatus.PENDING).length,
			safeItems: this.getSafeToDeleteItems().length,
			deletingItems: items.filter(i => i.status === SoftDeleteStatus.DELETING).length,
			totalPendingUploads: items.reduce((sum, i) => sum + i.pendingUploads, 0)
		}
	}

	/**
	 * 清空所有删除项
	 */
	clearAll(): void {
		const count = this.deletedItems.size
		this.deletedItems.clear()

		logger.state.info('清空所有软删除项', { count })
	}

	/**
	 * 销毁管理器
	 */
	destroy(): void {
		this.stopCleanupTimer()
		this.clearAll()
	}

	/**
	 * 获取所有删除项（用于调试）
	 */
	getAllItems(): SoftDeleteItem[] {
		return Array.from(this.deletedItems.values())
	}

	/**
	 * 强制设置删除状态（用于测试）
	 */
	forceSetStatus(deviceName: string, deviceId: string, status: SoftDeleteStatus): void {
		const key = this.generateItemKey(deviceName, deviceId)
		const item = this.deletedItems.get(key)

		if (item) {
			item.status = status
		}
	}
}

/**
 * 全局软删除管理器实例
 */
export const softDeleteManager = new SoftDeleteManager()

/**
 * 便捷函数：标记设备删除
 */
export function markDeviceDeleted(
	deviceName: string,
	deviceId?: string,
	pendingUploads?: number
): void {
	softDeleteManager.markDeviceDeleted(deviceName, deviceId, pendingUploads)
}

/**
 * 便捷函数：检查设备是否被删除
 */
export function isDeviceDeleted(deviceName: string, deviceId?: string): boolean {
	return softDeleteManager.isDeviceDeleted(deviceName, deviceId)
}

/**
 * 便捷函数：检查是否可以安全删除
 */
export function isSafeToDelete(deviceName: string, deviceId?: string): boolean {
	return softDeleteManager.isSafeToDelete(deviceName, deviceId)
}

/**
 * 便捷函数：更新待上传数量
 */
export function updatePendingUploads(deviceName: string, deviceId: string, count: number): void {
	softDeleteManager.updatePendingUploads(deviceName, deviceId, count)
}

/**
 * 便捷函数：确认删除
 */
export function confirmDeviceDelete(deviceName: string, deviceId?: string): boolean {
	return softDeleteManager.confirmDelete(deviceName, deviceId)
}

/**
 * 便捷函数：取消删除
 */
export function cancelDeviceDelete(deviceName: string, deviceId?: string): boolean {
	return softDeleteManager.cancelDelete(deviceName, deviceId)
}
