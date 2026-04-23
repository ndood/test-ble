/**
 * BLE 异步操作追踪器
 *
 * 解决设备快速切换时的缓存一致性问题
 * 通过版本号机制确保操作的有效性
 */

import { logger } from './bleLogger'

/**
 * 操作结果
 */
export interface OperationResult<T = any> {
	success: boolean
	data?: T
	error?: any
	version: number
}

/**
 * 操作回调
 */
export type OperationCallback<T = any> = (result: OperationResult<T>) => void

/**
 * 异步操作追踪器
 *
 * 用于追踪异步操作的版本，防止过期的操作结果覆盖新数据
 */
export class AsyncOperationTracker {
	private currentVersion = 0
	private pendingVersion = 0
	private operations = new Map<number, {
		startTime: number
		callbacks: OperationCallback[]
		description: string
	}>()

	/**
	 * 开始一个新操作
	 * @param description 操作描述（用于调试）
	 * @returns 操作版本号
	 */
	startOperation(description: string = 'unknown'): number {
		const version = ++this.pendingVersion
		this.operations.set(version, {
			startTime: Date.now(),
			callbacks: [],
			description
		})

		logger.state.debug('开始异步操作', {
			version,
			description,
			pendingCount: this.operations.size
		})

		return version
	}

	/**
	 * 完成操作
	 * @param version 操作版本号
	 * @param success 是否成功
	 * @param data 操作数据
	 * @returns 操作是否有效（true=数据应该被使用，false=数据已过期）
	 */
	completeOperation<T>(version: number, success: boolean, data?: T): boolean {
		// 检查操作是否已过期
		if (version < this.currentVersion) {
			logger.state.warn('操作已完成，丢弃过期结果', {
				version,
				currentVersion: this.currentVersion
			})

			// 清理过期操作
			this.operations.delete(version)
			return false
		}

		// 检查操作是否已被取消
		const operation = this.operations.get(version)
		if (!operation) {
			logger.state.warn('操作不存在或已取消', { version })
			return false
		}

		// 更新当前版本
		this.currentVersion = version

		// 执行所有回调
		const result: OperationResult<T> = {
			success,
			data,
			version
		}

		for (const callback of operation.callbacks) {
			try {
				callback(result)
			} catch (error) {
				logger.state.error('操作回调执行失败', error)
			}
		}

		// 清理已完成的操作
		this.operations.delete(version)

		// 清理所有旧版本的操作
		this.cleanupOldOperations()

		logger.state.debug('完成异步操作', {
			version,
			success,
			duration: Date.now() - operation.startTime,
			pendingCount: this.operations.size
		})

		return true
	}

	/**
	 * 取消操作
	 * @param version 操作版本号
	 */
	cancelOperation(version: number): void {
		const operation = this.operations.get(version)
		if (operation) {
			this.operations.delete(version)
			logger.state.debug('取消异步操作', {
				version,
				description: operation.description
			})
		}
	}

	/**
	 * 注册操作完成回调
	 * @param version 操作版本号
	 * @param callback 回调函数
	 */
	onOperationComplete<T>(version: number, callback: OperationCallback<T>): void {
		const operation = this.operations.get(version)
		if (operation) {
			operation.callbacks.push(callback as OperationCallback)
		}
	}

	/**
	 * 检查操作是否有效
	 * @param version 操作版本号
	 */
	isOperationValid(version: number): boolean {
		return version >= this.currentVersion && this.operations.has(version)
	}

	/**
	 * 获取当前版本号
	 */
	getCurrentVersion(): number {
		return this.currentVersion
	}

	/**
	 * 获取待处理操作数量
	 */
	getPendingCount(): number {
		return this.operations.size
	}

	/**
	 * 清理旧版本的操作（超过当前版本的操作）
	 */
	private cleanupOldOperations(): void {
		const expiredVersions: number[] = []

		for (const [version, operation] of this.operations.entries()) {
			// 超过30秒的操作视为过期
			if (Date.now() - operation.startTime > 30000) {
				expiredVersions.push(version)
			}
		}

		for (const version of expiredVersions) {
			const operation = this.operations.get(version)
			this.operations.delete(version)
			logger.state.warn('清理超时操作', {
				version,
				description: operation?.description,
				duration: Date.now() - (operation?.startTime || 0)
			})
		}
	}

	/**
	 * 取消所有待处理操作
	 */
	cancelAll(): void {
		const count = this.operations.size
		this.operations.clear()
		this.currentVersion = 0
		this.pendingVersion = 0

		logger.state.info('取消所有异步操作', { count })
	}

	/**
	 * 获取操作状态
	 */
	getStatus(): {
		currentVersion: number
		pendingVersion: number
		pendingCount: number
		operations: Array<{
			version: number
			description: string
			duration: number
		}>
	} {
		return {
			currentVersion: this.currentVersion,
			pendingVersion: this.pendingVersion,
			pendingCount: this.operations.size,
			operations: Array.from(this.operations.entries()).map(([version, op]) => ({
				version,
				description: op.description,
				duration: Date.now() - op.startTime
			}))
		}
	}

	/**
	 * 重置追踪器
	 */
	reset(): void {
		this.cancelAll()
		logger.state.info('重置异步操作追踪器')
	}
}

/**
 * 设备级别的异步操作追踪器
 *
 * 为每个设备维护独立的操作版本
 */
export class DeviceOperationTracker {
	private trackers = new Map<string, AsyncOperationTracker>()
	private globalTracker: AsyncOperationTracker

	constructor() {
		this.globalTracker = new AsyncOperationTracker()
	}

	/**
	 * 获取设备的追踪器
	 */
	private getTracker(deviceId: string): AsyncOperationTracker {
		if (!this.trackers.has(deviceId)) {
			this.trackers.set(deviceId, new AsyncOperationTracker())
		}
		return this.trackers.get(deviceId)!
	}

	/**
	 * 开始设备操作
	 */
	startDeviceOperation(deviceId: string, description: string): number {
		return this.getTracker(deviceId).startOperation(description)
	}

	/**
	 * 完成设备操作
	 */
	completeDeviceOperation<T>(
		deviceId: string,
		version: number,
		success: boolean,
		data?: T
	): boolean {
		return this.getTracker(deviceId).completeOperation(version, success, data)
	}

	/**
	 * 取消设备操作
	 */
	cancelDeviceOperation(deviceId: string, version: number): void {
		const tracker = this.trackers.get(deviceId)
		if (tracker) {
			tracker.cancelOperation(version)
		}
	}

	/**
	 * 取消设备的所有操作
	 */
	cancelAllDeviceOperations(deviceId: string): void {
		const tracker = this.trackers.get(deviceId)
		if (tracker) {
			tracker.cancelAll()
		}
	}

	/**
	 * 移除设备追踪器
	 */
	removeDevice(deviceId: string): void {
		const tracker = this.trackers.get(deviceId)
		if (tracker) {
			tracker.cancelAll()
			this.trackers.delete(deviceId)
			logger.state.debug('移除设备追踪器', { deviceId })
		}
	}

	/**
	 * 获取设备状态
	 */
	getDeviceStatus(deviceId: string) {
		const tracker = this.trackers.get(deviceId)
		return tracker ? tracker.getStatus() : null
	}

	/**
	 * 获取所有设备状态
	 */
	getAllStatus(): Record<string, any> {
		const status: Record<string, any> = {}
		for (const [deviceId, tracker] of this.trackers.entries()) {
			status[deviceId] = tracker.getStatus()
		}
		return status
	}

	/**
	 * 重置所有追踪器
	 */
	resetAll(): void {
		for (const tracker of this.trackers.values()) {
			tracker.reset()
		}
		this.globalTracker.reset()
	}

	/**
	 * 清理不活跃的设备追踪器
	 */
	cleanupInactiveDevices(maxIdleTime: number = 300000): void {
		const inactiveDevices: string[] = []

		for (const [deviceId, tracker] of this.trackers.entries()) {
			if (tracker.getPendingCount() === 0) {
				const status = tracker.getStatus()
				// 如果没有待处理操作且版本长时间未更新
				if (status.pendingVersion > 0 && status.currentVersion === status.pendingVersion) {
					inactiveDevices.push(deviceId)
				}
			}
		}

		for (const deviceId of inactiveDevices) {
			this.removeDevice(deviceId)
		}

		if (inactiveDevices.length > 0) {
			logger.state.info('清理不活跃设备追踪器', {
				count: inactiveDevices.length
			})
		}
	}
}

/**
 * 全局设备操作追踪器实例
 */
export const deviceOperationTracker = new DeviceOperationTracker()

/**
 * 便捷函数：开始设备操作
 */
export function startDeviceOperation(deviceId: string, description: string): number {
	return deviceOperationTracker.startDeviceOperation(deviceId, description)
}

/**
 * 便捷函数：完成设备操作
 */
export function completeDeviceOperation<T>(
	deviceId: string,
	version: number,
	success: boolean,
	data?: T
): boolean {
	return deviceOperationTracker.completeDeviceOperation(deviceId, version, success, data)
}

/**
 * 便捷函数：取消设备操作
 */
export function cancelDeviceOperation(deviceId: string, version: number): void {
	deviceOperationTracker.cancelDeviceOperation(deviceId, version)
}

/**
 * 便捷函数：移除设备
 */
export function removeDeviceTracker(deviceId: string): void {
	deviceOperationTracker.removeDevice(deviceId)
}
