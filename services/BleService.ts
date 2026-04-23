/**
 * BLE 服务门面 (Facade Pattern)
 *
 * 统一 BLE 操作接口，隐藏底层复杂性
 * 降低模块间耦合，提高可测试性
 *
 * 职责：
 * - 统一所有 BLE 操作入口
 * - 协调不同子服务
 * - 提供清晰的 API 接口
 * - 隔离第三方依赖
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { bleState as bleUnifiedState } from '@/utils/bleUnifiedState'

/**
 * BLE 服务接口定义
 */
interface IBleService {
	// 连接管理
	connect(deviceId: string, options?: ConnectOptions): Promise<void>
	disconnect(deviceId?: string): void
	reconnect(deviceId: string): Promise<void>

	// 扫描管理
	startScan(options?: ScanOptions): Promise<void>
	stopScan(): void

	// 数据传输
	sendData(data: ArrayBuffer, options?: SendOptions): Promise<void>

	// 状态查询
	isConnected(): boolean
	isScanning(): boolean
	getConnectedDevice(): ConnectedDevice | null

	// 事件管理
	on(event: BleEvent, callback: Function): void
	off(event: BleEvent, callback?: Function): void
}

/**
 * 连接选项
 */
interface ConnectOptions {
	timeout?: number
	autoReconnect?: boolean
	retryAttempts?: number
}

/**
 * 扫描选项
 */
interface ScanOptions {
	duration?: number
	serviceUUIDs?: string[]
	allowDuplicates?: boolean
}

/**
 * 发送选项
 */
interface SendOptions {
	timeout?: number
	retryOnFailure?: boolean
}

/**
 * 已连接设备信息
 */
interface ConnectedDevice {
	deviceId: string
	name: string
	rssi?: number
	connectedAt: number
}

/**
 * BLE 事件类型
 */
export enum BleEvent {
	DEVICE_FOUND = 'device:found',
	CONNECTING = 'connection:connecting',
	CONNECTED = 'connection:connected',
	DISCONNECTED = 'connection:disconnected',
	DATA_RECEIVED = 'data:received',
	ERROR = 'error',
	SCAN_STARTED = 'scan:started',
	SCAN_STOPPED = 'scan:stopped'
}

/**
 * BLE 服务事件回调
 */
type BleEventCallback = (data: any) => void

/**
 * BLE 服务实现
 */
class BleService implements IBleService {
	private eventListeners: Map<BleEvent, Set<BleEventCallback>> = new Map()
	private currentDevice: ConnectedDevice | null = null

	/**
	 * 构造函数
	 */
	constructor() {
		this.initialize()
	}

	/**
	 * 初始化服务
	 */
	private initialize(): void {
		logger.connection.info('BLE 服务初始化')

		// 初始化事件监听器映射
		Object.values(BleEvent).forEach(event => {
			this.eventListeners.set(event as BleEvent, new Set())
		})
	}

	// ========== 连接管理 ==========

	/**
	 * 连接到设备
	 */
	async connect(deviceId: string, options: ConnectOptions = {}): Promise<void> {
		logger.connection.info('BLE 服务：开始连接', { deviceId, options })

		this.emit(BleEvent.CONNECTING, { deviceId })

		try {
			// TODO: 实际的连接逻辑
			// 这里目前使用事件通知，让原有代码处理
			// 后续可以逐步迁移到直接调用底层服务

			return new Promise((resolve, reject) => {
				uni.$emit('ble:service:connect', {
					deviceId,
					options,
					resolve,
					reject
				})
			})
		} catch (error) {
			logger.connection.error('BLE 服务：连接失败', error)
			this.emit(BleEvent.ERROR, { error, deviceId })
			throw error
		}
	}

	/**
	 * 断开连接
	 */
	disconnect(deviceId?: string): void {
		const targetDeviceId = deviceId || this.currentDevice?.deviceId

		if (!targetDeviceId) {
			logger.connection.warn('BLE 服务：没有可断开的设备')
			return
		}

		logger.connection.info('BLE 服务：断开连接', { deviceId: targetDeviceId })

		try {
			uni.$emit('ble:service:disconnect', { deviceId: targetDeviceId })
			this.currentDevice = null
		} catch (error) {
			logger.connection.error('BLE 服务：断开连接失败', error)
		}
	}

	/**
	 * 重连设备
	 */
	async reconnect(deviceId: string): Promise<void> {
		logger.connection.info('BLE 服务：重连设备', { deviceId })

		try {
			await this.connect(deviceId, { autoReconnect: true })
		} catch (error) {
			logger.connection.error('BLE 服务：重连失败', error)
			throw error
		}
	}

	// ========== 扫描管理 ==========

	/**
	 * 开始扫描
	 */
	async startScan(options: ScanOptions = {}): Promise<void> {
		logger.scan.info('BLE 服务：开始扫描', options)

		this.emit(BleEvent.SCAN_STARTED, { options })

		try {
			return new Promise((resolve, reject) => {
				uni.$emit('ble:service:startScan', {
					options,
					resolve,
					reject
				})
			})
		} catch (error) {
			logger.scan.error('BLE 服务：扫描失败', error)
			this.emit(BleEvent.ERROR, { error })
			throw error
		}
	}

	/**
	 * 停止扫描
	 */
	stopScan(): void {
		logger.scan.info('BLE 服务：停止扫描')

		try {
			uni.$emit('ble:service:stopScan')
			this.emit(BleEvent.SCAN_STOPPED)
		} catch (error) {
			logger.scan.error('BLE 服务：停止扫描失败', error)
		}
	}

	// ========== 数据传输 ==========

	/**
	 * 发送数据
	 */
	async sendData(data: ArrayBuffer, options: SendOptions = {}): Promise<void> {
		if (!this.currentDevice) {
			const error = new Error('没有已连接的设备')
			logger.data.error('BLE 服务：发送数据失败', error)
			throw error
		}

		logger.data.debug('BLE 服务：发送数据', {
			deviceId: this.currentDevice.deviceId,
			dataLength: data.byteLength,
			options
		})

		try {
			return new Promise((resolve, reject) => {
				uni.$emit('ble:service:sendData', {
					data,
					options,
					resolve,
					reject
				})
			})
		} catch (error) {
			logger.data.error('BLE 服务：发送数据失败', error)
			throw error
		}
	}

	// ========== 状态查询 ==========

	/**
	 * 检查是否已连接
	 */
	isConnected(): boolean {
		return bleUnifiedState.isConnected()
	}

	/**
	 * 检查是否正在扫描
	 */
	isScanning(): boolean {
		return bleUnifiedState.isScanning()
	}

	/**
	 * 获取已连接的设备
	 */
	getConnectedDevice(): ConnectedDevice | null {
		if (!bleUnifiedState.isConnected()) {
			return null
		}

		const deviceName = bleUnifiedState.getConnectedDevice()
		if (!deviceName) {
			return null
		}

		const deviceState = bleUnifiedState.getDeviceState(deviceName)

		return {
			deviceId: deviceState?.deviceId || '',
			name: deviceName,
			connectedAt: deviceState?.connectionTime || Date.now()
		}
	}

	// ========== 事件管理 ==========

	/**
	 * 注册事件监听器
	 */
	on(event: BleEvent, callback: BleEventCallback): void {
		const listeners = this.eventListeners.get(event)
		if (listeners) {
			listeners.add(callback)
			logger.connection.debug('BLE 服务：注册事件监听器', { event })
		}
	}

	/**
	 * 移除事件监听器
	 */
	off(event: BleEvent, callback?: BleEventCallback): void {
		const listeners = this.eventListeners.get(event)
		if (listeners) {
			if (callback) {
				listeners.delete(callback)
			} else {
				listeners.clear()
			}
			logger.connection.debug('BLE 服务：移除事件监听器', { event })
		}
	}

	/**
	 * 触发事件
	 */
	private emit(event: BleEvent, data?: any): void {
		const listeners = this.eventListeners.get(event)
		if (listeners && listeners.size > 0) {
			listeners.forEach(callback => {
				try {
					callback(data)
				} catch (error) {
					logger.connection.error('BLE 服务：事件回调错误', {
						event,
						error
					})
				}
			})
		}
	}

	/**
	 * 处理设备连接成功事件
	 */
	handleDeviceConnected(device: ConnectedDevice): void {
		this.currentDevice = device
		this.emit(BleEvent.CONNECTED, device)
	}

	/**
	 * 处理设备断开事件
	 */
	handleDeviceDisconnected(deviceId: string): void {
		if (this.currentDevice?.deviceId === deviceId) {
			this.currentDevice = null
		}
		this.emit(BleEvent.DISCONNECTED, { deviceId })
	}

	/**
	 * 处理接收到数据事件
	 */
	handleDataReceived(data: ArrayBuffer): void {
		this.emit(BleEvent.DATA_RECEIVED, { data })
	}
}

// ========== 单例导出 ==========

/**
 * BLE 服务单例
 */
export const bleService = new BleService()

/**
 * 获取 BLE 服务实例
 */
export function getBleService(): BleService {
	return bleService
}

export default bleService
