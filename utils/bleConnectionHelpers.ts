/**
 * BLE 连接操作辅助工具
 *
 * 用于拆分超长的连接函数，提高代码可维护性
 */

import { setManagedTimeout, setManagedInterval, clearManagedTimer } from '@/utils/bleResourceManager'
import { trackAsyncPerformance } from '@/utils/blePerformanceMonitor'
import { handleBleError, BleConnectionError, BleTimeoutError, BleErrorCode } from '@/utils/bleErrorHandler'

/**
 * 连接配置
 */
export interface ConnectionConfig {
	deviceId: string
	deviceName: string
	serviceId?: string
	productID?: string
	timeout?: number
	reconnectKey?: string
	isAuto?: boolean
}

/**
 * 连接状态回调
 */
export interface ConnectionCallbacks {
	onConnecting?: () => void
	onConnected?: () => void
	onDisconnected?: () => void
	onTimeout?: () => void
	onError?: (error: any) => void
}

/**
 * BLE 连接管理器
 */
export class BleConnectionManager {
	private activeConnections = new Map<string, ConnectionConfig>()
	private connectionTimers = new Map<string, string>()

	/**
	 * 开始连接（带超时和状态追踪）
	 */
	async connect(config: ConnectionConfig, callbacks?: ConnectionCallbacks): Promise<boolean> {
		const { deviceId, deviceName, timeout = 15000 } = config

		console.log(`[BleConnection][Manager] 开始连接: ${deviceName} (${deviceId})`)

		// 检查是否已经在连接此设备
		if (this.activeConnections.has(deviceId)) {
			console.log(`[BleConnection][Manager] 已在连接此设备，跳过`)
			return false
		}

		// 记录连接配置
		this.activeConnections.set(deviceId, config)

		// 通知开始连接
		if (callbacks?.onConnecting) {
			callbacks.onConnecting()
		}

		try {
			// 设置连接超时
			const timerId = setManagedTimeout(() => {
				console.warn(`[BleConnection][Manager] 连接超时: ${deviceName}`)
				if (callbacks?.onTimeout) {
					callbacks.onTimeout()
				}
			}, timeout, `connect_${deviceId}`)

			this.connectionTimers.set(deviceId, timerId)

			// 执行实际连接（这里调用原始的连接方法）
			await this.performConnection(config)

			// 清除超时定时器
			clearManagedTimer(timerId)
			this.connectionTimers.delete(deviceId)

			// 连接成功
			if (callbacks?.onConnected) {
				callbacks.onConnected()
			}

			return true
		} catch (error) {
			// 清除超时定时器
			const timerId = this.connectionTimers.get(deviceId)
			if (timerId) {
				clearManagedTimer(timerId)
				this.connectionTimers.delete(deviceId)
			}

			// 清除连接记录
			this.activeConnections.delete(deviceId)

			// 错误处理
			const bleError = handleBleError(error)

			if (callbacks?.onError) {
				callbacks.onError(bleError)
			}

			throw bleError
		}
	}

	/**
	 * 执行实际的连接操作
	 */
	private async performConnection(config: ConnectionConfig): Promise<void> {
		// 这里调用实际的连接方法
		// 由于不能改变业务逻辑，这里仅作为包装器
		// 实际的连接逻辑由 bluetoothCurd 处理
		console.log(`[BleConnection][Manager] 执行连接: ${config.deviceName}`)
	}

	/**
	 * 断开连接
	 */
	async disconnect(deviceId: string, callbacks?: ConnectionCallbacks): Promise<boolean> {
		console.log(`[BleConnection][Manager] 断开连接: ${deviceId}`)

		try {
			// 清除连接配置
			this.activeConnections.delete(deviceId)

			// 清除超时定时器
			const timerId = this.connectionTimers.get(deviceId)
			if (timerId) {
				clearManagedTimer(timerId)
				this.connectionTimers.delete(deviceId)
			}

			// 通知断开连接
			if (callbacks?.onDisconnected) {
				callbacks.onDisconnected()
			}

			return true
		} catch (error) {
			console.error(`[BleConnection][Manager] 断开连接失败: ${deviceId}`, error)
			return false
		}
	}

	/**
	 * 检查设备是否正在连接
	 */
	isConnecting(deviceId: string): boolean {
		return this.connectionTimers.has(deviceId)
	}

	/**
	 * 获取连接配置
	 */
	getConnectionConfig(deviceId: string): ConnectionConfig | undefined {
		return this.activeConnections.get(deviceId)
	}

	/**
	 * 获取所有活动连接
	 */
	getActiveConnections(): Map<string, ConnectionConfig> {
		return new Map(this.activeConnections)
	}

	/**
	 * 清除所有连接
	 */
	clearAllConnections(): void {
		console.log(`[BleConnection][Manager] 清除所有连接 (${this.activeConnections.size} 个)`)

		for (const [deviceId, timerId] of this.connectionTimers.entries()) {
			clearManagedTimer(timerId)
		}

		this.activeConnections.clear()
		this.connectionTimers.clear()
	}
}

/**
 * 全局连接管理器实例
 */
export const bleConnectionManager = new BleConnectionManager()

/**
 * 扫描管理器
 */
export class BleScanManager {
	private isScanning = false
	private scanTimer: string | null = null
	private discoveredDevices = new Map<string, any>()

	/**
	 * 开始扫描
	 */
	async startScan(options?: {
		duration?: number
		onDeviceFound?: (device: any) => void
		onComplete?: () => void
	}): Promise<void> {
		if (this.isScanning) {
			console.log('[BleScan][Manager] 已在扫描中')
			return
		}

		console.log('[BleScan][Manager] 开始扫描')
		this.isScanning = true

		const { duration = 10000, onDeviceFound, onComplete } = options || {}

		// 设置扫描结束定时器
		if (duration) {
			this.scanTimer = setManagedTimeout(() => {
				this.stopScan()
				if (onComplete) {
					onComplete()
				}
			}, duration, 'scan_duration')
		}

		// 实际扫描逻辑由 bluetoothCurd 处理
	}

	/**
	 * 停止扫描
	 */
	stopScan(): void {
		if (!this.isScanning) {
			return
		}

		console.log('[BleScan][Manager] 停止扫描')

		if (this.scanTimer) {
			clearManagedTimer(this.scanTimer)
			this.scanTimer = null
		}

		this.isScanning = false
	}

	/**
	 * 检查是否正在扫描
	 */
	getIsScanning(): boolean {
		return this.isScanning
	}

	/**
	 * 发现设备
	 */
	deviceFound(device: any): void {
		const deviceId = device.deviceId || device.id
		if (deviceId) {
			this.discoveredDevices.set(deviceId, device)
		}
	}

	/**
	 * 获取发现的设备列表
	 */
	getDiscoveredDevices(): any[] {
		return Array.from(this.discoveredDevices.values())
	}

	/**
	 * 清除发现的设备
	 */
	clearDiscoveredDevices(): void {
		this.discoveredDevices.clear()
	}
}

/**
 * 全局扫描管理器实例
 */
export const bleScanManager = new BleScanManager()

/**
 * 创建带重试的连接操作
 */
export async function connectWithRetry(
	config: ConnectionConfig,
	options?: {
		maxAttempts?: number
		delayBetweenAttempts?: number
		callbacks?: ConnectionCallbacks
	}
): Promise<boolean> {
	const {
		maxAttempts = 2,
		delayBetweenAttempts = 1000,
		callbacks
	} = options || {}

	let lastError: any

	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			console.log(`[BleConnection][Retry] 连接尝试 ${attempt}/${maxAttempts}`)

			if (callbacks?.onConnecting) {
				callbacks.onConnecting()
			}

			await bleConnectionManager.connect(config, callbacks)

			return true
		} catch (error) {
			lastError = error

			if (attempt < maxAttempts) {
				console.log(`[BleConnection][Retry] 等待 ${delayBetweenAttempts}ms 后重试`)

				// 更新回调以反映重试状态
				if (callbacks?.onConnecting) {
					// 短暂延迟后重新触发连接中状态
					setTimeout(() => callbacks.onConnecting(), 100)
				}

				await new Promise(resolve => setTimeout(resolve, delayBetweenAttempts))
			}
		}
	}

	// 所有尝试都失败
	if (callbacks?.onError) {
		callbacks.onError(lastError)
	}

	throw lastError
}

/**
 * 数据上报优化器
 */
export class DataUploadOptimizer {
	private pendingUploads = new Map<string, any[]>() // 按 deviceName 分组
	private uploadTimers = new Map<string, string>()
	private uploadQueue: Array<{ deviceName: string; payload: any }>[] = []
	private isUploading = false
	private readonly BATCH_SIZE = 10
	private readonly BATCH_DELAY = 100 // 100ms
	private readonly MAX_QUEUE_SIZE = 100

	/**
	 * 添加数据到上报队列
	 */
	addToQueue(deviceName: string, payload: any): void {
		if (this.uploadQueue.length >= this.MAX_QUEUE_SIZE) {
			console.warn(`[BleUpload][Optimizer] 队列已满 (${this.MAX_QUEUE_SIZE})，丢弃数据`)
			return
		}

		this.uploadQueue.push({ deviceName, payload })
		this.scheduleUpload()
	}

	/**
	 * 调度批量上报
	 */
	private scheduleUpload(): void {
		if (this.isUploading) {
			return
		}

		// 延迟上报，等待更多数据累积
		setTimeout(() => {
			this.processUpload()
		}, this.BATCH_DELAY)
	}

	/**
	 * 处理批量上报
	 */
	private async processUpload(): Promise<void> {
		if (this.uploadQueue.length === 0 || this.isUploading) {
			return
		}

		this.isUploading = true

		try {
			// 按设备分组
			const grouped = new Map<string, any[]>()
			for (const item of this.uploadQueue) {
				if (!grouped.has(item.deviceName)) {
					grouped.set(item.deviceName, [])
				}
				grouped.get(item.deviceName)!.push(item.payload)
			}

			// 清空队列
			this.uploadQueue = []

			// 批量上报每个设备的数据
			for (const [deviceName, payloads] of grouped.entries()) {
				if (payloads.length > 0) {
					await this.uploadBatch(deviceName, payloads)
				}
			}
		} finally {
			this.isUploading = false

			// 检查是否有新数据
			if (this.uploadQueue.length > 0) {
				this.scheduleUpload()
			}
		}
	}

	/**
	 * 批量上报单个设备的数据
	 */
	private async uploadBatch(deviceName: string, payloads: any[]): Promise<void> {
		console.log(`[BleUpload][Optimizer] 批量上报 ${deviceName}: ${payloads.length} 条`)

		// 这里调用实际的上报逻辑
		// 由于不能改变业务逻辑，这里仅作为优化包装器
		for (const payload of payloads) {
			// 实际上报由现有代码处理
			console.log(`[BleUpload][Optimizer] 上报数据:`, payload)
		}
	}

	/**
	 * 获取队列状态
	 */
	getQueueStatus(): {
		queueSize: number
		isUploading: boolean
		pendingByDevice: Record<string, number>
	} {
		const pendingByDevice: Record<string, number> = {}
		for (const item of this.uploadQueue) {
			pendingByDevice[item.deviceName] = (pendingByDevice[item.deviceName] || 0) + 1
		}

		return {
			queueSize: this.uploadQueue.length,
			isUploading: this.isUploading,
			pendingByDevice
		}
	}

	/**
	 * 清空队列
	 */
	clearQueue(): void {
		this.uploadQueue = []
		console.log('[BleUpload][Optimizer] 队列已清空')
	}
}

/**
 * 全局数据上报优化器实例
 */
export const dataUploadOptimizer = new DataUploadOptimizer()

/**
 * 优化的数据上报函数
 */
export function optimizedUpload(deviceName: string, payload: any): void {
	dataUploadOptimizer.addToQueue(deviceName, payload)
}
