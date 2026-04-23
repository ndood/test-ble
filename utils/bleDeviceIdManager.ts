/**
 * BLE 多设备ID管理器
 *
 * 解决全局deviceIdForSync在多设备场景下的冲突问题
 * 使用Map结构为每个设备维护独立的deviceId
 */

import { logger } from './bleLogger'

/**
 * 设备同步状态
 */
export interface DeviceSyncState {
	deviceId: string
	deviceName: string
	isConnected: boolean
	syncInProgress: boolean
	lastSyncTime: number
	connectTime: number
}

/**
 * 设备ID管理器配置
 */
export interface DeviceIdManagerConfig {
	maxDevices: number
	sessionTimeout: number
}

/**
 * 多设备ID管理器
 *
 * 为每个设备维护独立的同步状态和设备ID
 */
export class DeviceIdManager {
	private deviceMap = new Map<string, DeviceSyncState>()
	private currentDeviceKey: string | null = null
	private config: DeviceIdManagerConfig

	constructor(config?: Partial<DeviceIdManagerConfig>) {
		this.config = {
			maxDevices: 10,
			sessionTimeout: 3600000, // 1小时
			...config
		}
	}

	/**
	 * 生成设备唯一键
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID（可选）
	 */
	private generateDeviceKey(deviceName: string, deviceId?: string): string {
		if (deviceId) {
			return `${deviceName}::${deviceId}`
		}
		return deviceName
	}

	/**
	 * 注册设备
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID
	 * @returns 设备唯一键
	 */
	registerDevice(deviceName: string, deviceId: string): string {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)

		// 如果设备已存在，更新设备ID
		if (this.deviceMap.has(deviceKey)) {
			const state = this.deviceMap.get(deviceKey)!
			state.deviceId = deviceId
			logger.state.debug('更新设备ID', { deviceKey, deviceId })
		} else {
			// 检查是否超过最大设备数
			if (this.deviceMap.size >= this.config.maxDevices) {
				this.cleanupOldDevices()
			}

			this.deviceMap.set(deviceKey, {
				deviceId,
				deviceName,
				isConnected: false,
				syncInProgress: false,
				lastSyncTime: 0,
				connectTime: Date.now()
			})

			logger.state.info('注册新设备', {
				deviceKey,
				deviceId,
				totalDevices: this.deviceMap.size
			})
		}

		return deviceKey
	}

	/**
	 * 获取设备的deviceIdForSync
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID（可选）
	 * @returns 设备ID，如果设备不存在则返回null
	 */
	getDeviceIdForSync(deviceName: string, deviceId?: string): string | null {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)

		if (state) {
			return state.deviceId
		}

		logger.state.warn('设备未注册', { deviceKey })
		return null
	}

	/**
	 * 设置当前活动设备
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID（可选）
	 */
	setCurrentDevice(deviceName: string, deviceId?: string): void {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		this.currentDeviceKey = deviceKey

		logger.state.debug('设置当前设备', { deviceKey })
	}

	/**
	 * 获取当前设备的deviceIdForSync
	 * @returns 当前设备的ID，如果没有当前设备则返回null
	 */
	getCurrentDeviceId(): string | null {
		if (!this.currentDeviceKey) {
			return null
		}

		const state = this.deviceMap.get(this.currentDeviceKey)
		return state?.deviceId || null
	}

	/**
	 * 获取当前设备信息
	 */
	getCurrentDevice(): {
		deviceKey: string | null
		deviceId: string | null
		state: DeviceSyncState | null
	} {
		if (!this.currentDeviceKey) {
			return {
				deviceKey: null,
				deviceId: null,
				state: null
			}
		}

		const state = this.deviceMap.get(this.currentDeviceKey) || null
		return {
			deviceKey: this.currentDeviceKey,
			deviceId: state?.deviceId || null,
			state
		}
	}

	/**
	 * 更新设备连接状态
	 * @param deviceName 设备名称
	 * @param isConnected 是否连接
	 * @param deviceId 设备ID（可选）
	 */
	updateConnectionStatus(deviceName: string, isConnected: boolean, deviceId?: string): void {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)

		if (state) {
			state.isConnected = isConnected
			if (isConnected) {
				state.connectTime = Date.now()
			}

			logger.state.debug('更新连接状态', {
				deviceKey,
				isConnected
			})
		}
	}

	/**
	 * 更新设备同步状态
	 * @param deviceName 设备名称
	 * @param syncInProgress 同步是否进行中
	 * @param deviceId 设备ID（可选）
	 */
	updateSyncStatus(deviceName: string, syncInProgress: boolean, deviceId?: string): void {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)

		if (state) {
			state.syncInProgress = syncInProgress
			if (!syncInProgress) {
				state.lastSyncTime = Date.now()
			}

			logger.state.debug('更新同步状态', {
				deviceKey,
				syncInProgress
			})
		}
	}

	/**
	 * 标记同步开始
	 */
	startSync(deviceName: string, deviceId?: string): boolean {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)

		if (!state) {
			logger.state.warn('同步开始：设备未注册', { deviceKey })
			return false
		}

		if (state.syncInProgress) {
			logger.state.warn('同步已在进行中', { deviceKey })
			return false
		}

		state.syncInProgress = true
		return true
	}

	/**
	 * 标记同步完成
	 */
	endSync(deviceName: string, deviceId?: string, success = true): void {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)

		if (state) {
			state.syncInProgress = false
			if (success) {
				state.lastSyncTime = Date.now()
			}

			logger.state.debug('同步完成', {
				deviceKey,
				success
			})
		}
	}

	/**
	 * 检查设备是否正在同步
	 */
	isSyncing(deviceName: string, deviceId?: string): boolean {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const state = this.deviceMap.get(deviceKey)
		return state?.syncInProgress || false
	}

	/**
	 * 移除设备
	 * @param deviceName 设备名称
	 * @param deviceId 设备ID（可选）
	 * @returns 是否成功移除
	 */
	removeDevice(deviceName: string, deviceId?: string): boolean {
		const deviceKey = this.generateDeviceKey(deviceName, deviceId)
		const removed = this.deviceMap.delete(deviceKey)

		if (removed) {
			// 如果移除的是当前设备，清除当前设备
			if (this.currentDeviceKey === deviceKey) {
				this.currentDeviceKey = null
			}

			logger.state.info('移除设备', { deviceKey })
		}

		return removed
	}

	/**
	 * 清理旧设备（超时未使用的设备）
	 */
	private cleanupOldDevices(): void {
		const now = Date.now()
		const expiredDevices: string[] = []

		for (const [deviceKey, state] of this.deviceMap.entries()) {
			const idleTime = now - Math.max(state.lastSyncTime, state.connectTime)

			// 清理超过超时时间且未连接的设备
			if (idleTime > this.config.sessionTimeout && !state.isConnected && !state.syncInProgress) {
				expiredDevices.push(deviceKey)
			}
		}

		for (const deviceKey of expiredDevices) {
			this.deviceMap.delete(deviceKey)
			logger.state.debug('清理超时设备', { deviceKey })
		}

		if (expiredDevices.length > 0) {
			logger.state.info('清理超时设备', { count: expiredDevices.length })
		}
	}

	/**
	 * 获取所有设备状态
	 */
	getAllDeviceStates(): Map<string, DeviceSyncState> {
		return new Map(this.deviceMap)
	}

	/**
	 * 获取设备数量
	 */
	getDeviceCount(): number {
		return this.deviceMap.size
	}

	/**
	 * 获取正在同步的设备列表
	 */
	getSyncingDevices(): string[] {
		const syncing: string[] = []

		for (const [deviceKey, state] of this.deviceMap.entries()) {
			if (state.syncInProgress) {
				syncing.push(deviceKey)
			}
		}

		return syncing
	}

	/**
	 * 获取已连接的设备列表
	 */
	getConnectedDevices(): string[] {
		const connected: string[] = []

		for (const [deviceKey, state] of this.deviceMap.entries()) {
			if (state.isConnected) {
				connected.push(deviceKey)
			}
		}

		return connected
	}

	/**
	 * 清空所有设备
	 */
	clearAll(): void {
		const count = this.deviceMap.size
		this.deviceMap.clear()
		this.currentDeviceKey = null

		logger.state.info('清空所有设备', { count })
	}

	/**
	 * 获取管理器状态
	 */
	getStatus(): {
		currentDeviceKey: string | null
		deviceCount: number
		syncingCount: number
		connectedCount: number
		devices: Array<{
			deviceKey: string
			deviceName: string
			deviceId: string
			isConnected: boolean
			syncInProgress: boolean
		}>
	} {
		const devices: Array<{
			deviceKey: string
			deviceName: string
			deviceId: string
			isConnected: boolean
			syncInProgress: boolean
		}> = []

		for (const [deviceKey, state] of this.deviceMap.entries()) {
			devices.push({
				deviceKey,
				deviceName: state.deviceName,
				deviceId: state.deviceId,
				isConnected: state.isConnected,
				syncInProgress: state.syncInProgress
			})
		}

		return {
			currentDeviceKey: this.currentDeviceKey,
			deviceCount: this.deviceMap.size,
			syncingCount: this.getSyncingDevices().length,
			connectedCount: this.getConnectedDevices().length,
			devices
		}
	}

	/**
	 * 查找设备（支持多种查找方式）
	 */
	findDevice(deviceName?: string, deviceId?: string): DeviceSyncState | null {
		if (deviceName && deviceId) {
			const deviceKey = this.generateDeviceKey(deviceName, deviceId)
			return this.deviceMap.get(deviceKey) || null
		}

		if (deviceName) {
			for (const state of this.deviceMap.values()) {
				if (state.deviceName === deviceName) {
					return state
				}
			}
		}

		if (deviceId) {
			for (const state of this.deviceMap.values()) {
				if (state.deviceId === deviceId) {
					return state
				}
			}
		}

		return null
	}
}

/**
 * 全局设备ID管理器实例
 */
export const deviceIdManager = new DeviceIdManager()

/**
 * 便捷函数：获取设备ID（兼容旧代码）
 * @deprecated 使用 deviceIdManager.getDeviceIdForSync() 代替
 */
export function getDeviceIdForSync(deviceName: string, deviceId?: string): string | null {
	return deviceIdManager.getDeviceIdForSync(deviceName, deviceId)
}

/**
 * 便捷函数：设置当前设备
 */
export function setCurrentDevice(deviceName: string, deviceId?: string): void {
	deviceIdManager.setCurrentDevice(deviceName, deviceId)
}

/**
 * 便捷函数：获取当前设备ID
 */
export function getCurrentDeviceId(): string | null {
	return deviceIdManager.getCurrentDeviceId()
}

/**
 * 便捷函数：注册设备
 */
export function registerDevice(deviceName: string, deviceId: string): string {
	return deviceIdManager.registerDevice(deviceName, deviceId)
}

/**
 * 便捷函数：移除设备
 */
export function unregisterDevice(deviceName: string, deviceId?: string): boolean {
	return deviceIdManager.removeDevice(deviceName, deviceId)
}

/**
 * 便捷函数：开始同步
 */
export function startDeviceSync(deviceName: string, deviceId?: string): boolean {
	return deviceIdManager.startSync(deviceName, deviceId)
}

/**
 * 便捷函数：结束同步
 */
export function endDeviceSync(deviceName: string, deviceId?: string, success = true): void {
	deviceIdManager.endSync(deviceName, deviceId, success)
}
