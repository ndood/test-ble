/**
 * BLE 统一状态管理器（Round 5 架构修复版本）
 *
 * 整合全局状态和设备状态，实现双向同步机制
 *
 * 核心设计：
 * 1. 全局状态：App全局的连接资源状态（互斥）
 * 2. 设备状态池：每个设备的独立状态
 * 3. 双向同步：状态变化自动同步（防止循环调用）
 * 4. 设备竞争：优先级队列 + 重试机制
 * 5. 定时器管理：内置定时器管理（兼容旧设计）
 * 6. 重连状态管理：内置重连状态（兼容旧设计）
 *
 * Round 5 架构修复：
 * - 添加 _syncing 标志防止双向同步循环调用
 * - updateDevice 添加锁保护，防止并发问题
 * - 新增定时器管理功能（从旧设计1迁移）
 * - 新增重连状态管理（从旧设计2迁移）
 * - 保持业务逻辑与旧设计完全一致
 *
 * 使用方式：
 * ```typescript
 * import { bleState } from '@/utils/bleUnifiedState'
 *
 * // 全局状态操作
 * bleState.transitionToSimple(GlobalState.SCANNING)
 * bleState.isConnected()
 * bleState.isIdle()
 *
 * // 设备状态操作
 * bleState.updateDevice('设备A', { connectionState: DeviceState.CONNECTED })
 * bleState.getDeviceState('设备A')
 *
 * // 定时器操作（兼容旧设计）
 * bleState.setTimer('connect-timeout', callback, 10000)
 * bleState.clearTimer('connect-timeout')
 *
 * // 重连状态（兼容旧设计）
 * bleState.reconnect.setTarget(device)
 * bleState.reconnect.clear()
 * ```
 */

import { EventEmitter } from 'events'

// ========== 枚举定义 ==========

/**
 * 全局连接资源状态
 */
export enum GlobalState {
	UNINITIALIZED = 'UNINITIALIZED',
	DISCONNECTED = 'DISCONNECTED',  // 兼容旧代码
	IDLE = 'IDLE',
	SCANNING = 'SCANNING',
	CONNECTING = 'CONNECTING',
	CONNECTED = 'CONNECTED',
	CONNECTED_READY = 'CONNECTED',  // 兼容旧代码（与CONNECTED相同）
	DISCONNECTING = 'DISCONNECTING',
	ERROR = 'ERROR'
}

/**
 * 状态转换原因（兼容旧代码）
 */
export const StateTransitionReason = {
	USER_CONNECT_REQUEST: 'user_connect_request',
	USER_DISCONNECT_REQUEST: 'user_disconnect_request',
	USER_SCAN_START: 'user_scan_start',
	USER_SCAN_STOP: 'user_scan_stop',
	ADAPTER_OPENED: 'adapter_opened',
	ADAPTER_CLOSED: 'adapter_closed',
	DEVICE_FOUND: 'device_found',
	CONNECTION_ESTABLISHED: 'connection_established',
	CONNECTION_LOST: 'connection_lost',
	CONNECTION_TIMEOUT: 'connection_timeout',
	CONNECTION_FAILED: 'connection_failed',
	AUTO_CONNECT_START: 'auto_connect_start',
	AUTO_CONNECT_STOP: 'auto_connect_stop',
	AUTO_RECONNECT: 'auto_reconnect',
	HELLO_RECEIVED: 'hello_received',
	HELLO_TIMEOUT: 'hello_timeout',
	ERROR_RECOVERY: 'error_recovery',
	RETRY: 'retry',
	UNKNOWN: 'unknown'
} as const

/**
 * 设备连接状态
 */
export enum DeviceState {
	DISCONNECTED = 'DISCONNECTED',
	CONNECTING = 'CONNECTING',
	CONNECTED = 'CONNECTED',
	READY = 'READY'  // 连接且握手完成
}

/**
 * BLE 事件类型
 */
export enum BleEventType {
	// 全局状态事件
	GLOBAL_STATE_CHANGED = 'ble:global:state:changed',
	SCAN_STARTED = 'ble:scan:started',
	SCAN_STOPPED = 'ble:scan:stopped',

	// 设备事件
	DEVICE_CONNECTED = 'ble:device:connected',
	DEVICE_DISCONNECTED = 'ble:device:disconnected',
	DEVICE_STATE_CHANGED = 'ble:device:state:changed',
	DEVICE_HELLO_ACKED = 'ble:device:hello:acked',
	DEVICE_HEARTBEAT_MISSED = 'ble:device:heartbeat:missed',

	// 错误事件
	ERROR = 'ble:error'
}

// ========== 类型定义 ==========

/**
 * 定时器信息
 */
export interface TimerInfo {
	key: string
	callback: () => void
	delay: number
	createdAt: number
	timerId: any
	interval: boolean  // true=setInterval, false=setTimeout
}

/**
 * 状态转换结果
 */
export interface TransitionResult {
	success: boolean
	error?: {
		type: 'LOCKED' | 'INVALID_TRANSITION' | 'DEVICE_NOT_FOUND'
		message: string
		from?: GlobalState
		to?: GlobalState
	}
}

/**
 * 状态转换元数据
 */
export interface TransitionMetadata {
	deviceName?: string
	reason?: string
	timestamp?: number
}

/**
 * 设备连接尝试（用于竞争队列）
 */
export interface DeviceConnectionAttempt {
	deviceName: string
	deviceId: string | null
	priority: number      // 优先级（数字越小越优先）
	retryCount: number    // 重试次数
	lastAttempt: number  // 上次尝试时间
	lastError?: string    // 最后错误
}

/**
 * 设备完整状态
 */
export interface DeviceFullState {
	// 基本信息
	deviceName: string
	deviceId: string | null

	// 连接状态
	connectionState: DeviceState
	connectionTime: number | null
	lastDisconnectTime: number | null
	errorCount: number

	// 握手/协议状态
	helloAcked: boolean
	handshakeTime: number | null

	// BLE 服务信息
	serviceId: string | null
	notifyId: string | null
	writeId: string | null

	// 心跳状态
	heartbeatEnabled: boolean
	lastHeartbeat: number | null
	heartbeatMissCount: number

	// 数据状态
	dataReceived: boolean
	lastDataTime: number | null
	uploadPending: boolean
	lastUploadTime: number | null
}

/**
 * 状态转换记录
 */
export interface StateTransition {
	from: GlobalState
	to: GlobalState
	reason: string
	timestamp: number
	metadata?: Record<string, any>
}

/**
 * 全局诊断信息
 */
export interface GlobalDiagnostics {
	currentState: GlobalState
	activeDevice: string | null
	connectedDevice: string | null
	scanning: boolean
	deviceCount: number
	connectedDeviceCount: number
	waitingQueueCount: number
	timersCount: number
	reconnecting: boolean
	stateDescription: string  // 兼容旧代码
	recentTransitions: StateTransition[]  // 兼容旧代码
}

/**
 * 重连状态
 */
export interface ReconnectState {
	target: any
	reconnectLoadingKey: string
}

/**
 * 定时器子状态
 */
export interface TimersSubState {
	items: Map<string, TimerInfo>
}

/**
 * 操作标志子状态（兼容旧设计）
 */
export interface FlagsSubState {
	manualDisconnecting: boolean
	autoConnectLocked: boolean
}

// ========== 常量配置 ==========

const MAX_RETRY_COUNT = 3
const RETRY_DELAY_MS = 5000
const PRIORITY_PENALTY = 10  // 失败后优先级降级值

// ========== BLE 统一状态管理器 ==========

export class BleUnifiedState extends EventEmitter {
	// ========== 全局状态 ==========
	private _currentState: GlobalState = GlobalState.UNINITIALIZED
	private _activeDevice: string | null = null
	private _connectedDevice: string | null = null

	// ========== 设备状态池 ==========
	private _devices = new Map<string, DeviceFullState>()

	// ========== 等待队列（带重试机制）==========
	private _waitingQueue: DeviceConnectionAttempt[] = []

	// ========== 定时任务状态 ==========
	private _autoConnect5sEnabled = false
	private _autoConnect5sRunning = false

	// ========== 状态转换锁 ==========
	private _transitionLock = false

	// ========== 同步锁（防止循环调用）==========
	private _syncing = false

	// ========== 状态转换历史（兼容旧设计1）==========
	private _transitionHistory: StateTransition[] = []
	private readonly _maxHistorySize = 100

	// ========== 定时器管理（兼容旧设计1）==========
	private _timers: TimersSubState = {
		items: new Map<string, TimerInfo>()
	}

	// ========== 重连状态（兼容旧设计2）==========
	private _reconnect: ReconnectState = {
		target: null,
		reconnectLoadingKey: ''
	}

	// ========== 操作标志（兼容旧设计2）==========
	private _flags: FlagsSubState = {
		manualDisconnecting: false,
		autoConnectLocked: false
	}

	// ========== 构造函数 ==========
	constructor() {
		super()
		this._setupEventListeners()
	}

	// ========== 全局状态转换 ==========

	/**
	 * 转换全局状态（增强版，返回详细结果）
	 * 支持3种调用方式：
	 * 1. transitionTo(state, { reason, ...metadata })
	 * 2. transitionTo(state, reason, {...metadata}) - 兼容旧代码
	 * 3. transitionTo(state) - 简化调用
	 */
	transitionTo(targetState: GlobalState, reasonOrMetadata?: string | TransitionMetadata, metadata?: Record<string, any>): TransitionResult | boolean {
		// 兼容旧的3参数调用方式: transitionTo(state, reason, metadata)
		if (typeof reasonOrMetadata === 'string') {
			const combinedMetadata: TransitionMetadata = { reason: reasonOrMetadata, ...metadata }
			return this._doTransition(targetState, combinedMetadata)
		}
		// 新的2参数调用方式: transitionTo(state, metadata)
		return this._doTransition(targetState, reasonOrMetadata)
	}

	/**
	 * 内部状态转换实现
	 */
	private _doTransition(targetState: GlobalState, metadata?: TransitionMetadata): TransitionResult {
		if (this._transitionLock) {
			console.warn('[BleState] 状态转换被锁定')
			return {
				success: false,
				error: {
					type: 'LOCKED',
					message: '状态转换被锁定，拒绝并发转换',
					from: this._currentState,
					to: targetState
				}
			}
		}

		const oldState = this._currentState
		if (oldState === targetState) {
			return { success: true }
		}

		// 验证状态转换
		if (!this._isValidTransition(oldState, targetState)) {
			console.error('[BleState] 非法状态转换', { from: oldState, to: targetState })
			return {
				success: false,
				error: {
					type: 'INVALID_TRANSITION',
					message: `不允许从 ${oldState} 转换到 ${targetState}`,
					from: oldState,
					to: targetState
				}
			}
		}

		// 执行转换
		this._transitionLock = true
		try {
			this._currentState = targetState

			// 更新相关字段
			this._updateRelatedFields(targetState, metadata)

			// 同步设备状态
			if (metadata?.deviceName) {
				this._syncDeviceStateFromGlobal(targetState, metadata.deviceName)
			}

			// 记录转换历史
			this._recordTransition(oldState, targetState, metadata)

			// 发出事件（补充扫描事件）
			this.emit(BleEventType.GLOBAL_STATE_CHANGED, { oldState, newState: targetState, metadata })
			this._emitSpecificStateEvent(oldState, targetState, metadata)

			console.log(`[BleState] ${oldState} → ${targetState}`, metadata)
			return { success: true }
		} finally {
			this._transitionLock = false
		}
	}

	/**
	 * 转换全局状态（兼容旧版API）
	 */
	transitionToSimple(targetState: GlobalState, metadata?: TransitionMetadata): boolean {
		const result = this.transitionTo(targetState, metadata)
		return typeof result === 'boolean' ? result : result.success
	}

	/**
	 * 转换全局状态（兼容旧版3参数API）
	 * @deprecated 使用 transitionTo(state, { reason, ...metadata })
	 */
	transitionToLegacy(targetState: GlobalState, reason: string, metadata?: Record<string, any>): boolean {
		const result = this.transitionTo(targetState, reason, metadata)
		return typeof result === 'boolean' ? result : result.success
	}

	// ========== 设备状态管理 ==========

	/**
	 * 获取设备状态
	 */
	getDeviceState(deviceName: string): DeviceFullState | undefined {
		return this._devices.get(deviceName)
	}

	/**
	 * 更新设备状态（带同步和锁保护）
	 */
	updateDevice(deviceName: string, update: Partial<DeviceFullState>): void {
		// 检查状态转换锁，防止并发问题
		if (this._transitionLock) {
			console.warn('[BleState] 状态转换中，延迟更新设备状态')
			// 使用微任务延迟执行
			Promise.resolve().then(() => this.updateDevice(deviceName, update))
			return
		}

		// 检查同步锁，防止循环调用
		if (this._syncing) {
			console.log('[BleState] 正在同步中，跳过设备状态更新')
			return
		}

		const current = this._devices.get(deviceName)

		if (!current) {
			// 新建设备状态
			const newState = this._createDefaultDeviceState(deviceName)
			Object.assign(newState, update)
			this._devices.set(deviceName, newState)
			console.log(`[BleState] 新建设备: ${deviceName}`, update)

			// 同步全局状态
			this._syncGlobalStateFromDevice(deviceName, newState)
		} else {
			const oldState = { ...current }
			Object.assign(current, update)
			this._devices.set(deviceName, current)

			// 同步全局状态
			this._syncGlobalStateFromDevice(deviceName, current)
		}
	}

	/**
	 * 移除设备
	 */
	removeDevice(deviceName: string): void {
		const wasConnected = this._devices.get(deviceName)?.connectionState === DeviceState.CONNECTED

		this._devices.delete(deviceName)

		// 从等待队列中移除
		this._waitingQueue = this._waitingQueue.filter(d => d.deviceName !== deviceName)

		// 如果移除的是已连接设备，可能需要更新全局状态
		if (wasConnected && this._connectedDevice === deviceName) {
			// 检查是否还有其他已连接设备
			const otherConnected = this.getConnectedDevices()
			if (otherConnected.length === 0) {
				this.transitionToSimple(GlobalState.IDLE, { reason: '所有设备已断开' })
			} else {
				this._connectedDevice = otherConnected[0].deviceName
			}
		}

		console.log(`[BleState] 移除设备: ${deviceName}`)
	}

	// ========== 设备竞争管理 ==========

	/**
	 * 加入等待队列
	 */
	enqueueDevice(deviceInfo: DeviceConnectionAttempt): void {
		// 检查是否已在队列中
		if (this._waitingQueue.some(d => d.deviceName === deviceInfo.deviceName)) {
			return
		}

		this._waitingQueue.push({
			...deviceInfo,
			retryCount: 0,
			lastAttempt: Date.now()
		})

		// 按优先级排序
		this._sortWaitingQueue()

		console.log(`[BleState] 设备加入等待队列: ${deviceInfo.deviceName} (优先级: ${deviceInfo.priority})`)
	}

	/**
	 * 获取下一个待连接设备（考虑重试和优先级）
	 */
	getNextDevice(): DeviceConnectionAttempt | null {
		// 过滤掉超过最大重试次数的设备
		const available = this._waitingQueue.filter(d => d.retryCount < MAX_RETRY_COUNT)
		if (available.length === 0) {
			return null
		}

		// 返回优先级最高的设备
		return available.sort((a, b) => {
			if (a.priority !== b.priority) return a.priority - b.priority
			return a.lastAttempt - b.lastAttempt  // 优先尝试最早尝试的
		})[0]
	}

	/**
	 * 标记连接失败（增加重试次数，可能降级优先级）
	 */
	markConnectionFailed(deviceName: string, error: string): void {
		const device = this._waitingQueue.find(d => d.deviceName === deviceName)
		if (device) {
			device.retryCount++
			device.lastAttempt = Date.now()
			device.lastError = error

			// 达到重试次数时，降级优先级
			if (device.retryCount >= 2) {
				const oldPriority = device.priority
				device.priority += PRIORITY_PENALTY
				console.log(`[BleState] 设备降级: ${deviceName}, 优先级: ${oldPriority} → ${device.priority}`)
			}

			console.log(`[BleState] 连接失败: ${deviceName}, 重试次数: ${device.retryCount}, 错误: ${error}`)
		}
	}

	/**
	 * 标记连接成功（从队列移除）
	 */
	markConnectionSuccess(deviceName: string): void {
		const index = this._waitingQueue.findIndex(d => d.deviceName === deviceName)
		if (index > -1) {
			this._waitingQueue.splice(index, 1)
			console.log(`[leState] 连接成功，从队列移除: ${deviceName}`)

			// 重置重试计数
			this._resetDeviceRetryCount(deviceName)
		}
	}

	/**
	 * 清空等待队列
	 */
	clearWaitingQueue(): void {
		this._waitingQueue = []
		console.log('[BleState] 清空等待队列')
	}

	// ========== 定时器管理（兼容旧设计1）==========

	/**
	 * 设置一次性定时器（setTimeout）
	 */
	setTimer(key: string, callback: () => void, delay: number): void {
		// 先清除同名定时器
		this.clearTimer(key)

		const timerId = setTimeout(() => {
			// 回调执行后自动删除
			this._timers.items.delete(key)
			try {
				callback()
			} catch (e) {
				console.error(`[BleState] 定时器回调异常 [${key}]:`, e)
			}
		}, delay)

		this._timers.items.set(key, {
			key,
			callback,
			delay,
			createdAt: Date.now(),
			timerId,
			interval: false
		})

		console.log(`[BleState] ✅ 设置定时器 [${key}], ${delay}ms`)
	}

	/**
	 * 设置周期性定时器（setInterval）
	 */
	setInterval(key: string, callback: () => void, interval: number): void {
		// 先清除同名定时器
		this.clearTimer(key)

		const timerId = setInterval(() => {
			try {
				callback()
			} catch (e) {
				console.error(`[BleState] 定时器回调异常 [${key}]:`, e)
			}
		}, interval)

		this._timers.items.set(key, {
			key,
			callback,
			delay: interval,
			createdAt: Date.now(),
			timerId,
			interval: true
		})

		console.log(`[BleState] ✅ 设置周期定时器 [${key}], ${interval}ms`)
	}

	/**
	 * 清除指定定时器
	 */
	clearTimer(key: string): void {
		const info = this._timers.items.get(key)
		if (info) {
			if (info.interval) {
				clearInterval(info.timerId)
			} else {
				clearTimeout(info.timerId)
			}
			this._timers.items.delete(key)
			console.log(`[BleState] 🗑️ 清除定时器 [${key}]`)
		}
	}

	/**
	 * 清除所有定时器
	 */
	clearAllTimers(): void {
		const count = this._timers.items.size
		this._timers.items.forEach((info) => {
			if (info.interval) {
				clearInterval(info.timerId)
			} else {
				clearTimeout(info.timerId)
			}
		})
		this._timers.items.clear()
		console.log(`[BleState] 🗑️ 清除所有定时器，共 ${count} 个`)
	}

	/**
	 * 检查指定定时器是否存在
	 */
	hasTimer(key: string): boolean {
		return this._timers.items.has(key)
	}

	/**
	 * 获取定时器数量
	 */
	get timersCount(): number {
		return this._timers.items.size
	}

	// ========== 重连状态管理（兼容旧设计2）==========

	/**
	 * 重连状态（只读，兼容旧设计）
	 */
	get reconnect(): Readonly<ReconnectState> {
		return this._reconnect
	}

	/**
	 * 操作标志（只读，兼容旧设计）
	 */
	get flags(): Readonly<FlagsSubState> {
		return this._flags
	}

	/**
	 * 设置重连目标
	 */
	setReconnectTarget(target: any): void {
		this._reconnect.target = target
		console.log('[BleState] 设置重连目标')
	}

	/**
	 * 清除重连状态
	 */
	clearReconnect(): void {
		this._reconnect.target = null
		this._reconnect.reconnectLoadingKey = ''
		this.clearTimer('__internal__reconnect')
		console.log('[BleState] 清除重连状态')
	}

	/**
	 * 是否正在重连
	 */
	isReconnecting(): boolean {
		return !!this._reconnect.target
	}

	/**
	 * 设置重连Loading
	 */
	setReconnectLoading(key: string): void {
		this._reconnect.reconnectLoadingKey = key
		// 15秒后自动清除
		this.setTimer('__internal__reconnectLoading', () => {
			if (this._reconnect.reconnectLoadingKey === key) {
				this._reconnect.reconnectLoadingKey = ''
			}
		}, 15000)
	}

	/**
	 * 清除重连Loading
	 */
	clearReconnectLoading(key?: string): void {
		if (!key || this._reconnect.reconnectLoadingKey === key) {
			this._reconnect.reconnectLoadingKey = ''
		}
	}

	/**
	 * 更新操作标志
	 */
	updateFlags(update: Partial<FlagsSubState>): void {
		Object.assign(this._flags, update)
		console.log('[BleState] 操作标志更新', update)
	}

	// ========== 兼容旧设计1的API ==========

	/**
	 * 更新连接子状态（兼容旧设计1）
	 */
	updateConnectionState(update: {
		deviceName?: string | null
		deviceId?: string | null
		helloAcknowledged?: boolean
		lastHeartbeat?: number | null
		serviceId?: string | null
		notifyId?: string | null
		writeId?: string | null
	}): void {
		if (update.deviceName) {
			this.updateDevice(update.deviceName, {
				deviceId: update.deviceId ?? undefined,
				helloAcked: update.helloAcknowledged ?? undefined,
				lastHeartbeat: update.lastHeartbeat ?? undefined,
				serviceId: update.serviceId ?? undefined,
				notifyId: update.notifyId ?? undefined,
				writeId: update.writeId ?? undefined
			})
		}
	}

	/**
	 * 更新扫描子状态（兼容旧设计1）
	 */
	updateScanState(update: {
		status?: 'IDLE' | 'SCANNING'
		mode?: 'MANUAL' | 'AUTO'
		startTime?: number | null
		timeout?: number | null
		targetDevices?: string[]
	}): void {
		// 扫描状态现在通过全局状态管理
		if (update.status === 'SCANNING' && !this.isScanning()) {
			this.transitionToSimple(GlobalState.SCANNING)
		} else if (update.status === 'IDLE' && this.isScanning()) {
			this.transitionToSimple(GlobalState.IDLE)
		}
	}

	/**
	 * 更新自动连接子状态（兼容旧设计1）
	 */
	updateAutoConnectState(update: {
		enabled?: boolean
		running?: boolean
	}): void {
		if (update.enabled !== undefined) {
			this._autoConnect5sEnabled = update.enabled
		}
		if (update.running !== undefined) {
			this._autoConnect5sRunning = update.running
		}
	}

	// ========== 兼容旧设计2的API ==========

	/**
	 * 检查指定设备是否已连接（兼容旧设计2）
	 */
	isDeviceConnectedByName(deviceName: string): boolean {
		const device = this._devices.get(deviceName)
		return device?.connectionState === DeviceState.CONNECTED || device?.connectionState === DeviceState.READY || false
	}

	/**
	 * 获取连接信息（兼容旧设计2）
	 */
	getDeviceInfo() {
		return {
			name: this._connectedDevice || '',
			id: this._devices.get(this._connectedDevice || '')?.deviceId || '',
			connected: this.isConnected()
		}
	}

	/**
	 * 获取连接状态显示名称（兼容旧设计2）
	 */
	get displayName(): string {
		return this._connectedDevice || '未连接设备'
	}

	// ========== 查询方法（兼容旧 API）==========

	/** 当前全局状态 */
	get currentState(): GlobalState {
		return this._currentState
	}

	/** 是否空闲 */
	isIdle(): boolean {
		return this._currentState === GlobalState.IDLE
	}

	/** 是否在扫描 */
	isScanning(): boolean {
		return this._currentState === GlobalState.SCANNING
	}

	/** 是否在连接 */
	isConnecting(): boolean {
		return this._currentState === GlobalState.CONNECTING
	}

	/** 是否已连接（全局状态） */
	isConnected(): boolean {
		return this._currentState === GlobalState.CONNECTED
	}

	/** 检查指定设备是否已连接 */
	isDeviceConnected(deviceName: string): boolean {
		const device = this._devices.get(deviceName)
		return device?.connectionState === DeviceState.CONNECTED || device?.connectionState === DeviceState.READY || false
	}

	/** 是否就绪（已连接且握手完成，兼容旧设计1）*/
	isReady(): boolean {
		return this.isConnected() && this._devices.get(this._connectedDevice || '')?.helloAcked || false
	}

	/** 当前连接的设备名称 */
	getConnectedDevice(): string | null {
		return this._connectedDevice
	}

	/** 当前操作的设备名称 */
	getActiveDevice(): string | null {
		return this._activeDevice
	}

	/** 获取所有已连接设备 */
	getConnectedDevices(): DeviceFullState[] {
		return Array.from(this._devices.values())
			.filter(d => d.connectionState === DeviceState.CONNECTED || d.connectionState === DeviceState.READY)
	}

	/** 获取所有设备 */
	getAllDevices(): DeviceFullState[] {
		return Array.from(this._devices.values())
	}

	/** 5s自动连接是否在运行 */
	isAutoConnect5sRunning(): boolean {
		return this._autoConnect5sRunning
	}

	/** 启动5s自动连接 */
	startAutoConnect5s(): void {
		this._autoConnect5sEnabled = true
		this._autoConnect5sRunning = true
		console.log('[BleState] 5s自动连接已启动')
	}

	/** 停止5s自动连接 */
	stopAutoConnect5s(): void {
		this._autoConnect5sRunning = false
		console.log('[BleState] 5s自动连接已停止')
	}

	// ========== 诊断信息 ==========

	/**
	 * 获取诊断信息
	 */
	getDiagnostics(): GlobalDiagnostics {
		return {
			currentState: this._currentState,
			activeDevice: this._activeDevice,
			connectedDevice: this._connectedDevice,
			scanning: this.isScanning(),
			deviceCount: this._devices.size,
			connectedDeviceCount: this.getConnectedDevices().length,
			waitingQueueCount: this._waitingQueue.length,
			timersCount: this._timers.items.size,
			reconnecting: this.isReconnecting(),
			stateDescription: this.getStateDescription(),
			recentTransitions: this._transitionHistory.slice(-10)
		}
	}

	/**
	 * 获取状态描述
	 */
	getStateDescription(): string {
		const state = this._currentState
		const device = this._connectedDevice || this._activeDevice
		return device ? `${state}(${device})` : state
	}

	/**
	 * 获取状态转换历史（兼容旧代码）
	 */
	getTransitionHistory(limit?: number): StateTransition[] {
		if (limit) {
			return this._transitionHistory.slice(-limit)
		}
		return [...this._transitionHistory]
	}

	/**
	 * 重置到初始状态
	 */
	reset(): void {
		this.transitionToSimple(GlobalState.UNINITIALIZED, { reason: 'reset' })
		this._devices.clear()
		this.clearWaitingQueue()
		this.clearAllTimers()
		this._connectedDevice = null
		this._activeDevice = null

		// 重置重连状态
		this._reconnect = {
			target: null,
			reconnectLoadingKey: ''
		}

		// 重置操作标志
		this._flags = {
			manualDisconnecting: false,
			autoConnectLocked: false
		}

		// 重置同步锁
		this._syncing = false

		console.log('[BleState] 状态机已重置')
	}

	// ========== 私有方法 ==========

	/**
	 * 记录状态转换历史
	 */
	private _recordTransition(from: GlobalState, to: GlobalState, metadata?: TransitionMetadata): void {
		const transition: StateTransition = {
			from,
			to,
			reason: metadata?.reason || 'unknown',
			timestamp: Date.now(),
			metadata: metadata as Record<string, any>
		}
		this._transitionHistory.push(transition)
		// 限制历史记录大小
		if (this._transitionHistory.length > this._maxHistorySize) {
			this._transitionHistory.shift()
		}
	}

	/**
	 * 验证状态转换是否有效
	 */
	private _isValidTransition(from: GlobalState, to: GlobalState): boolean {
		const validTransitions: Record<GlobalState, GlobalState[]> = {
			[GlobalState.UNINITIALIZED]: [GlobalState.IDLE],
			[GlobalState.DISCONNECTED]: [GlobalState.IDLE, GlobalState.SCANNING, GlobalState.CONNECTING],
			[GlobalState.IDLE]: [GlobalState.SCANNING, GlobalState.CONNECTING, GlobalState.ERROR],
			[GlobalState.SCANNING]: [GlobalState.IDLE, GlobalState.CONNECTING, GlobalState.ERROR],
			[GlobalState.CONNECTING]: [GlobalState.CONNECTED, GlobalState.IDLE, GlobalState.ERROR],
			[GlobalState.CONNECTED]: [GlobalState.DISCONNECTING, GlobalState.SCANNING, GlobalState.ERROR],
			[GlobalState.DISCONNECTING]: [GlobalState.IDLE, GlobalState.SCANNING],
			[GlobalState.ERROR]: [GlobalState.IDLE, GlobalState.UNINITIALIZED]
		}
		return validTransitions[from]?.includes(to) || false
	}

	/**
	 * 更新相关字段
	 */
	private _updateRelatedFields(targetState: GlobalState, metadata?: { deviceName?: string; reason?: string }): void {
		switch (targetState) {
			case GlobalState.CONNECTED:
				if (metadata?.deviceName) {
					this._connectedDevice = metadata.deviceName
				}
				this._activeDevice = null
				break

			case GlobalState.CONNECTING:
				if (metadata?.deviceName) {
					this._activeDevice = metadata.deviceName
				}
				break

			case GlobalState.IDLE:
				this._activeDevice = null
				break

			case GlobalState.SCANNING:
				this._activeDevice = null
				break
		}
	}

	/**
	 * 从全局状态同步到设备状态（带循环调用保护和异常安全）
	 */
	private _syncDeviceStateFromGlobal(globalState: GlobalState, deviceName: string): void {
		// 检查同步锁，防止循环调用
		if (this._syncing) {
			console.log('[BleState] 已在同步中，跳过全局到设备的同步')
			return
		}

		const device = this._devices.get(deviceName)
		if (!device) return

		// 使用 try-finally 保护同步锁
		this._syncing = true
		try {
			let update: Partial<DeviceFullState> | null = null

			switch (globalState) {
				case GlobalState.CONNECTING:
					update = {
						connectionState: DeviceState.CONNECTING
					}
					break

				case GlobalState.CONNECTED:
					update = {
						connectionState: DeviceState.CONNECTED,
						connectionTime: Date.now()
					}
					break

				case GlobalState.DISCONNECTING:
					update = {
						connectionState: DeviceState.DISCONNECTED,
						lastDisconnectTime: Date.now()
					}
					break

				case GlobalState.ERROR:
					update = {
						connectionState: DeviceState.DISCONNECTED,
						errorCount: (device.errorCount || 0) + 1
					}
					break

				case GlobalState.IDLE:
					// 从连接状态回到空闲，设备断开
					if (device.connectionState === DeviceState.CONNECTED || device.connectionState === DeviceState.CONNECTING) {
						update = {
							connectionState: DeviceState.DISCONNECTED,
							lastDisconnectTime: Date.now()
						}
					}
					break
			}

			if (update) {
				const oldConnectionState = device.connectionState
				Object.assign(device, update)
				console.log(`[BleState] 同步全局状态到设备: ${deviceName}`, update)

				// 发出设备状态变化事件
				this.emit(BleEventType.DEVICE_STATE_CHANGED, {
					deviceName,
					oldState: { connectionState: oldConnectionState },
					newState: device
				})

				// 发出设备连接/断开事件
				if (update.connectionState === DeviceState.CONNECTED) {
					this.emit(BleEventType.DEVICE_CONNECTED, { deviceName })
				} else if (update.connectionState === DeviceState.DISCONNECTED && oldConnectionState === DeviceState.CONNECTED) {
					this.emit(BleEventType.DEVICE_DISCONNECTED, { deviceName })
				}
			}
		} finally {
			this._syncing = false
		}
	}

	/**
	 * 从设备状态同步到全局状态（带循环调用保护和异常安全）
	 */
	private _syncGlobalStateFromDevice(deviceName: string, device: DeviceFullState): void {
		// 检查同步锁，防止循环调用
		if (this._syncing) {
			console.log('[BleState] 已在同步中，跳过设备到全局的同步')
			return
		}

		// 使用 try-finally 保护同步锁
		this._syncing = true
		try {
			// 如果设备状态变为已连接，全局状态也应该变为已连接
			if ((device.connectionState === DeviceState.CONNECTED || device.connectionState === DeviceState.READY) &&
				this._currentState !== GlobalState.CONNECTED) {
				this.transitionToSimple(GlobalState.CONNECTED, { deviceName, reason: '设备已连接' })
			}
			// 如果设备变为断开，且这是当前连接的设备，可能需要更新全局状态
			else if (device.connectionState === DeviceState.DISCONNECTED && this._connectedDevice === deviceName) {
				// 检查是否还有其他已连接设备
				const otherConnected = this.getConnectedDevices()
				if (otherConnected.length > 0) {
					this._connectedDevice = otherConnected[0].deviceName
				} else {
					this.transitionToSimple(GlobalState.IDLE, { reason: '所有设备已断开' })
				}
			}
		} finally {
			this._syncing = false
		}
	}

	/**
	 * 重置设备的重试计数
	 */
	private _resetDeviceRetryCount(deviceName: string): void {
		const device = this._waitingQueue.find(d => d.deviceName === deviceName)
		if (device) {
			device.retryCount = 0
			device.lastError = undefined
		}
	}

	/**
	 * 发出特定状态事件（SCAN_STARTED, SCAN_STOPPED等）
	 */
	private _emitSpecificStateEvent(oldState: GlobalState, newState: GlobalState, metadata?: TransitionMetadata): void {
		switch (newState) {
			case GlobalState.SCANNING:
				this.emit(BleEventType.SCAN_STARTED, metadata)
				break
			case GlobalState.IDLE:
				// 如果是从扫描状态回到空闲，发出扫描停止事件
				if (oldState === GlobalState.SCANNING) {
					this.emit(BleEventType.SCAN_STOPPED, metadata)
				}
				break
		}
	}

	/**
	 * 设置事件监听器
	 */
	private _setupEventListeners(): void {
		// 监听设备状态变化，自动发出握手完成事件
		this.on(BleEventType.DEVICE_STATE_CHANGED, ({ deviceName, oldState, newState }) => {
			if (!oldState || newState.helloAcked && !oldState.helloAcked) {
				console.log(`[BleState] ✅ 设备握手完成: ${deviceName}`)
				this.emit(BleEventType.DEVICE_HELLO_ACKED, { deviceName })
			}
		})
	}

	/**
	 * 排序等待队列（按优先级）
	 */
	private _sortWaitingQueue(): void {
		this._waitingQueue.sort((a, b) => {
			if (a.priority !== b.priority) return a.priority - b.priority
			return a.lastAttempt - b.lastAttempt  // 优先尝试最早尝试的
		})
	}

	/**
	 * 创建默认设备状态
	 */
	private _createDefaultDeviceState(deviceName: string): DeviceFullState {
		return {
			deviceName,
			deviceId: null,
			connectionState: DeviceState.DISCONNECTED,
			connectionTime: null,
			lastDisconnectTime: null,
			errorCount: 0,

			helloAcked: false,
			handshakeTime: null,

			serviceId: null,
			notifyId: null,
			writeId: null,

			heartbeatEnabled: false,
			lastHeartbeat: null,
			heartbeatMissCount: 0,

			dataReceived: false,
			lastDataTime: null,
			uploadPending: false,
			lastUploadTime: null
		}
	}
}

// ========== 导出单例 ==========
export const bleState = new BleUnifiedState()

// ========== 兼容旧代码的导出 ==========
// 导出别名以兼容旧代码
export { bleState as bleUnifiedState }

// 导出兼容常量
export const UNKNOWN = StateTransitionReason.UNKNOWN
export const ADAPTER_OPENED = StateTransitionReason.ADAPTER_OPENED
export const USER_SCAN_START = StateTransitionReason.USER_SCAN_START
export const USER_SCAN_STOP = StateTransitionReason.USER_SCAN_STOP
export const USER_DISCONNECT_REQUEST = StateTransitionReason.USER_DISCONNECT_REQUEST
export const CONNECTION_ESTABLISHED = StateTransitionReason.CONNECTION_ESTABLISHED
export const CONNECTION_LOST = StateTransitionReason.CONNECTION_LOST
export const AUTO_CONNECT_START = StateTransitionReason.AUTO_CONNECT_START

// ========== 默认导出（兼容旧代码）==========
export default bleState
