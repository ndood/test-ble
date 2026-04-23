/**
 * BLE 自动连接重构版本
 *
 * 设计原则：
 * 1. 单一真理源 - 状态机作为唯一状态管理
 * 2. 依赖注入 - 所有依赖通过接口传入，便于测试
 * 3. 可观测性 - 所有状态变更都有日志
 * 4. 可测试性 - 每个组件都可以独立测试
 */

import bluetoothCurd from '@/utils/bluetoothCurd'
import { getBleDeviceAddrByName } from '@/utils/bleDeviceMap'
import { isDeviceDeleted } from '@/services/bleData'
import store from '@/store'

// ========== 类型定义 ==========

export enum AutoConnectState {
	IDLE = 'IDLE',
	SCANNING = 'SCANNING',
	CONNECTING = 'CONNECTING',
	SUPPRESSED = 'SUPPRESSED',
	DISABLED = 'DISABLED',
	ERROR = 'ERROR'
}

export interface BindableDevice {
	deviceId: string
	deviceName: string
	boundLocal?: boolean
	prefer?: boolean
}

export interface AutoConnectConfig {
	interval: number           // 检查间隔（毫秒）
	suppressDuration: number   // 抑制期（毫秒）
	scanTimeout: number        // 扫描超时（毫秒）
	connectTimeout: number     // 连接超时（毫秒）
	executionTimeout: number   // 执行超时（毫秒）
}

interface DeviceDiscoveryEvent {
	deviceName: string
	deviceId: string
	rssi?: number
}

// ========== 接口定义（便于 mock）==========

interface IBluetoothAdapter {
	startScan(): Promise<void>
	stopScan(): Promise<void>
	connect(deviceId: string): Promise<void>
	isScanning(): boolean
	getConnectedDevice(): { deviceId: string; deviceName: string } | null
}

interface IDeviceRepository {
	getMyDevices(): BindableDevice[]
	isDeviceDeleted(deviceName: string): boolean
}

interface IEventBus {
	on(event: string, handler: Function): void
	off(event: string, handler: Function): void
	emit(event: string, data: any): void
}

interface ILogger {
	debug(message: string, meta?: any): void
	info(message: string, meta?: any): void
	warn(message: string, meta?: any): void
	error(message: string, meta?: any): void
}

interface IMetrics {
	recordScan(): void
	recordConnect(): void
	recordSuccess(): void
	recordFailure(reason: string): void
	recordTimeout(): void
	getStats(): any
}

// ========== 状态机（单一真理源）==========

interface IAutoConnectStateMachine {
	getState(): AutoConnectState
	getTargetDevices(): BindableDevice[]
	isEnabled(): boolean
	isProcessing(): boolean
	canProcessDevice(): boolean
	shouldScan(): boolean

	// 状态转换
	enable(): void
	disable(): void
	startScanning(devices: BindableDevice[]): void
	stopScanning(): void
	startConnecting(): void
	suppress(duration: number): void
	reset(): void

	// 查询
	getDebugInfo(): any
}

export class AutoConnectStateMachine implements IAutoConnectStateMachine {
	private state: AutoConnectState = AutoConnectState.IDLE
	private targetDevices: BindableDevice[] = []
	private suppressedUntil: number = 0
	private lastStateChange: number = Date.now()
	private stateHistory: Array<{ state: AutoConnectState; time: number; reason?: string }> = []

	constructor(private logger: ILogger) {}

	getState(): AutoConnectState {
		return this.state
	}

	getTargetDevices(): BindableDevice[] {
		return this.targetDevices
	}

	isEnabled(): boolean {
		return this.state !== AutoConnectState.DISABLED
	}

	isProcessing(): boolean {
		return this.state === AutoConnectState.SCANNING || this.state === AutoConnectState.CONNECTING
	}

	canProcessDevice(): boolean {
		if (!this.isEnabled()) {
			this.logger.debug('[StateMachine] 自动连接已禁用，不处理设备')
			return false
		}
		if (this.isSuppressed()) {
			this.logger.debug('[StateMachine] 在抑制期内，不处理设备')
			return false
		}
		if (this.targetDevices.length === 0) {
			this.logger.debug('[StateMachine] 无目标设备，不处理设备')
			return false
		}
		if (!this.isProcessing()) {
			this.logger.debug('[StateMachine] 未在扫描/连接中，不处理设备')
			return false
		}
		return true
	}

	shouldScan(): boolean {
		return this.state === AutoConnectState.IDLE && !this.isSuppressed()
	}

	private isSuppressed(): boolean {
		return Date.now() < this.suppressedUntil
	}

	// 状态转换方法
	enable(): void {
		this.transition(AutoConnectState.IDLE, 'enable')
	}

	disable(): void {
		this.transition(AutoConnectState.DISABLED, 'disable')
	}

	startScanning(devices: BindableDevice[]): void {
		this.targetDevices = devices
		this.transition(AutoConnectState.SCANNING, `startScanning(${devices.length} devices)`)
	}

	stopScanning(): void {
		this.targetDevices = []
		this.transition(AutoConnectState.IDLE, 'stopScanning')
	}

	startConnecting(): void {
		this.transition(AutoConnectState.CONNECTING, 'startConnecting')
	}

	suppress(duration: number): void {
		this.suppressedUntil = Date.now() + duration
		this.logger.info('[StateMachine] 设置抑制期', { duration, until: new Date(this.suppressedUntil) })
	}

	reset(): void {
		this.transition(AutoConnectState.IDLE, 'reset')
		this.targetDevices = []
		this.suppressedUntil = 0
		this.stateHistory = []
	}

	private transition(newState: AutoConnectState, reason?: string): void {
		if (this.state === newState) return

		this.logger.info('[StateMachine] 状态转换', {
			from: this.state,
			to: newState,
			reason,
			duration: Date.now() - this.lastStateChange
		})

		this.state = newState
		this.lastStateChange = Date.now()
		this.stateHistory.push({
			state: newState,
			time: this.lastStateChange,
			reason
		})

		// 只保留最近 20 条历史
		if (this.stateHistory.length > 20) {
			this.stateHistory.shift()
		}
	}

	getDebugInfo(): any {
		return {
			currentState: this.state,
			targetDevicesCount: this.targetDevices.length,
			targetDevices: this.targetDevices.map(d => d.deviceName),
			suppressedUntil: this.suppressedUntil,
			suppressedRemaining: Math.max(0, this.suppressedUntil - Date.now()),
			lastStateChange: this.lastStateChange,
			stateDuration: Date.now() - this.lastStateChange,
			recentHistory: this.stateHistory.slice(-10)
		}
	}
}

// ========== 扫描管理器 ==========

export class DeviceScanner {
	private scanTimer?: number
	private discoveredDevices: Map<string, DeviceDiscoveryEvent> = new Map()

	constructor(
		private bluetooth: IBluetoothAdapter,
		private logger: ILogger,
		private config: AutoConnectConfig
	) {}

	async startScan(): Promise<void> {
		this.logger.info('[Scanner] 启动扫描')
		await this.bluetooth.startScan()

		// 设置扫描超时
		this.scanTimer = setTimeout(() => {
			this.logger.info('[Scanner] 扫描超时', {
				discoveredCount: this.discoveredDevices.size
			})
		}, this.config.scanTimeout) as any
	}

	async stopScan(): Promise<void> {
		if (this.scanTimer) {
			clearTimeout(this.scanTimer)
			this.scanTimer = undefined
		}
		this.logger.info('[Scanner] 停止扫描')
		await this.bluetooth.stopScan()
		this.discoveredDevices.clear()
	}

	addDiscoveredDevice(device: DeviceDiscoveryEvent): boolean {
		const key = `${device.deviceName}-${device.deviceId}`
		if (this.discoveredDevices.has(key)) {
			return false
		}
		this.discoveredDevices.set(key, device)
		this.logger.debug('[Scanner] 发现新设备', {
			deviceName: device.deviceName,
			deviceId: device.deviceId,
			total: this.discoveredDevices.size
		})
		return true
	}

	getDiscoveredDevices(): DeviceDiscoveryEvent[] {
		return Array.from(this.discoveredDevices.values())
	}

	getDebugInfo(): any {
		return {
			isScanning: !!this.scanTimer,
			discoveredCount: this.discoveredDevices.size,
			devices: Array.from(this.discoveredDevices.keys())
		}
	}
}

// ========== 连接管理器 ==========

export class DeviceConnector {
	private connectingDevices: Set<string> = new Set()

	constructor(
		private bluetooth: IBluetoothAdapter,
		private stateMachine: IAutoConnectStateMachine,
		private logger: ILogger,
		private config: AutoConnectConfig,
		private metrics: IMetrics
	) {}

	async connect(deviceName: string, deviceId: string): Promise<boolean> {
		if (this.connectingDevices.has(deviceName)) {
			this.logger.warn('[Connector] 设备正在连接中', { deviceName })
			return false
		}

		this.connectingDevices.add(deviceName)
		this.stateMachine.startConnecting()
		this.metrics.recordConnect()

		this.logger.info('[Connector] 开始连接', { deviceName, deviceId })

		try {
			await Promise.race([
				this.bluetooth.connect(deviceId),
				this.createTimeout(this.config.connectTimeout, '连接超时')
			])

			this.logger.info('[Connector] 连接成功', { deviceName })
			this.metrics.recordSuccess()
			return true
		} catch (error) {
			this.logger.error('[Connector] 连接失败', { deviceName, error })
			this.metrics.recordFailure(String(error))
			return false
		} finally {
			this.connectingDevices.delete(deviceName)
		}
	}

	private createTimeout(ms: number, reason: string): Promise<never> {
		return new Promise((_, reject) => {
			setTimeout(() => reject(new Error(reason)), ms)
		})
	}

	getDebugInfo(): any {
		return {
			connectingCount: this.connectingDevices.size,
			connectingDevices: Array.from(this.connectingDevices)
		}
	}
}

// ========== 自动连接控制器（核心）==========

export class AutoConnectController {
	private timer?: number
	private executionLock = false

	constructor(
		private stateMachine: IAutoConnectStateMachine,
		private scanner: DeviceScanner,
		private connector: DeviceConnector,
		private deviceRepo: IDeviceRepository,
		private eventBus: IEventBus,
		private logger: ILogger,
		private config: AutoConnectConfig
	) {
		// 注册设备发现监听器
		this.eventBus.on('blue', this.handleFindDeviceEvent)
	}

	// 启动自动连接
	start(): void {
		if (this.timer) {
			this.logger.warn('[AutoConnect] 定时器已在运行')
			return
		}

		this.logger.info('[AutoConnect] 启动自动连接', { interval: this.config.interval })
		this.stateMachine.enable()

		this.timer = setInterval(() => {
			this.runCycle().catch(error => {
				this.logger.error('[AutoConnect] 周期执行异常', { error })
			})
		}, this.config.interval) as any
	}

	// 停止自动连接
	stop(): void {
		if (this.timer) {
			clearInterval(this.timer)
			this.timer = undefined
		}
		this.stateMachine.disable()
		this.logger.info('[AutoConnect] 停止自动连接')
	}

	// 抑制自动连接
	suppress(duration: number): void {
		this.stateMachine.suppress(duration)
	}

	// 执行一个周期
	private async runCycle(): Promise<void> {
		// 检查执行锁
		if (this.executionLock) {
			this.logger.debug('[AutoConnect] 上一周期还在执行，跳过')
			return
		}

		// 检查是否应该扫描
		if (!this.stateMachine.shouldScan()) {
			return
		}

		this.executionLock = true

		try {
			// 获取目标设备
			const devices = this.getTargetDevices()
			if (devices.length === 0) {
				this.logger.debug('[AutoConnect] 无目标设备')
				return
			}

			// 开始扫描
			this.stateMachine.startScanning(devices)
			await this.scanner.startScan()

			// 等待扫描超时（由 handleFindDeviceEvent 处理发现的设备）
			await new Promise(resolve => setTimeout(resolve, this.config.scanTimeout))

			// 停止扫描
			await this.scanner.stopScan()
			this.stateMachine.stopScanning()
		} finally {
			this.executionLock = false
		}
	}

	// 处理设备发现事件
	private handleFindDeviceEvent = (event: any): void => {
		const { type, curd, data } = event || {}

		if (type !== 'findDevice' || curd !== 'success') {
			return
		}

		// 解析设备信息
		const deviceEvent = this.parseDeviceEvent(data)
		if (!deviceEvent) {
			return
		}

		this.logger.debug('[AutoConnect] 收到设备发现事件', deviceEvent)

		// 检查是否应该处理
		if (!this.stateMachine.canProcessDevice()) {
			return
		}

		// 检查是否是目标设备
		const isTarget = this.isTargetDevice(deviceEvent.deviceName)
		if (!isTarget) {
			return
		}

		this.logger.info('[AutoConnect] 🎯 发现目标设备', deviceEvent)

		// 停止扫描并连接
		this.scanner.stopScan()
		this.connector.connect(deviceEvent.deviceName, deviceEvent.deviceId)
			.then(success => {
				if (success) {
					// 连接成功，抑制一段时间
					this.stateMachine.suppress(this.config.suppressDuration)
				}
			})
	}

	// 解析设备事件
	private parseDeviceEvent(data: any): DeviceDiscoveryEvent | null {
		let deviceName = ''
		let deviceId = ''

		if (Array.isArray(data) && data.length >= 2) {
			deviceName = String(data[0] || '').trim()
			deviceId = String(data[1] || '').trim()
		} else if (data && typeof data === 'object') {
			deviceName = String(data.name || data.deviceName || data.localName || '').trim()
			deviceId = String(data.deviceId || data.id || '').trim()
		}

		if (!deviceName || !deviceId) {
			return null
		}

		return { deviceName, deviceId }
	}

	// 检查是否是目标设备
	private isTargetDevice(deviceName: string): boolean {
		const targets = this.stateMachine.getTargetDevices()
		return targets.some(d =>
			d.deviceName.toLowerCase() === deviceName.toLowerCase()
		)
	}

	// 获取目标设备
	private getTargetDevices(): BindableDevice[] {
		const myDevices = this.deviceRepo.getMyDevices()
		const targets: BindableDevice[] = []

		for (const device of myDevices) {
			if (this.deviceRepo.isDeviceDeleted(device.deviceName)) {
				continue
			}
			targets.push(device)
		}

		return targets
	}

	// 获取调试信息
	getDebugInfo(): any {
		return {
			stateMachine: this.stateMachine.getDebugInfo(),
			scanner: this.scanner.getDebugInfo(),
			connector: this.connector.getDebugInfo(),
			executionLock: this.executionLock,
			timerRunning: !!this.timer
		}
	}
}

// ========== 依赖注入工厂 ==========

export class AutoConnectFactory {
	static createController(
		customConfig?: Partial<AutoConnectConfig>
	): AutoConnectController {
		// 默认配置
		const config: AutoConnectConfig = {
			interval: 5000,
			suppressDuration: 60000,
			scanTimeout: 15000,
			connectTimeout: 10000,
			executionTimeout: 30000,
			...customConfig
		}

		// 创建依赖
		const logger = this.createLogger()
		const metrics = this.createMetrics()
		const bluetooth = this.createBluetoothAdapter()
		const stateMachine = new AutoConnectStateMachine(logger)
		const scanner = new DeviceScanner(bluetooth, logger, config)
		const connector = new DeviceConnector(bluetooth, stateMachine, logger, config, metrics)
		const deviceRepo = this.createDeviceRepository()
		const eventBus = this.createEventBus()

		return new AutoConnectController(
			stateMachine,
			scanner,
			connector,
			deviceRepo,
			eventBus,
			logger,
			config
		)
	}

	private static createLogger(): ILogger {
		return {
			debug: (msg, meta) => console.log(`[DEBUG] ${msg}`, meta || ''),
			info: (msg, meta) => console.log(`[INFO] ${msg}`, meta || ''),
			warn: (msg, meta) => console.warn(`[WARN] ${msg}`, meta || ''),
			error: (msg, meta) => console.error(`[ERROR] ${msg}`, meta || '')
		}
	}

	private static createMetrics(): IMetrics {
		class Metrics implements IMetrics {
			private scanCount = 0
			private connectCount = 0
			private successCount = 0
			private failureCount = 0
			private timeoutCount = 0

			recordScan() { this.scanCount++ }
			recordConnect() { this.connectCount++ }
			recordSuccess() { this.successCount++ }
			recordFailure(reason: string) { this.failureCount++ }
			recordTimeout() { this.timeoutCount++ }

			getStats() {
				return {
					scanCount: this.scanCount,
					connectCount: this.connectCount,
					successCount: this.successCount,
					failureCount: this.failureCount,
					timeoutCount: this.timeoutCount,
					successRate: this.connectCount > 0
						? (this.successCount / this.connectCount * 100).toFixed(1) + '%'
						: 'N/A'
				}
			}
		}
		return new Metrics()
	}

	private static createBluetoothAdapter(): IBluetoothAdapter {
		return {
			startScan: async () => {
				await bluetoothCurd.startBluetoothDevicesDiscovery()
			},
			stopScan: async () => {
				await bluetoothCurd.stopBluetoothDevicesDiscovery()
			},
			connect: async (deviceId: string) => {
				await bluetoothCurd.createBLEConnection(deviceId)
			},
			isScanning: () => bluetoothCurd.blueConfig?.isSearch || false,
			getConnectedDevice: () => {
				if (!bluetoothCurd.blueConfig?.isConnect) return null
				return {
					deviceId: bluetoothCurd.blueConfig.connectDeviceAddress || '',
					deviceName: bluetoothCurd.blueConfig.deviceName || ''
				}
			}
		}
	}

	private static createDeviceRepository(): IDeviceRepository {
		return {
			getMyDevices: (): BindableDevice[] => {
				const cached = uni.getStorageSync('MY_DEVICES_CACHED') || []
				return cached.map((d: any) => {
					const name = d?.name || d?.deviceName || ''
					const deviceId = d?.deviceId || d?.id || getBleDeviceAddrByName(name) || ''
					return {
						deviceId,
						deviceName: name,
						boundLocal: true,
						prefer: true
					}
				})
			},
			isDeviceDeleted: (deviceName: string) => isDeviceDeleted(deviceName)
		}
	}

	private static createEventBus(): IEventBus {
		return {
			on: (event: string, handler: Function) => {
				uni.$on(event, handler as any)
			},
			off: (event: string, handler: Function) => {
				uni.$off(event, handler as any)
			},
			emit: (event: string, data: any) => {
				uni.$emit(event, data)
			}
		}
	}
}

// ========== 导出便捷函数 ==========

let controller: AutoConnectController | null = null

export const initAutoConnect = () => {
	controller = AutoConnectFactory.createController()
	controller.start()
}

export const stopAutoConnect = () => {
	if (controller) {
		controller.stop()
		controller = null
	}
}

export const getAutoConnectDebugInfo = () => {
	return controller?.getDebugInfo() || { error: 'Controller not initialized' }
}
