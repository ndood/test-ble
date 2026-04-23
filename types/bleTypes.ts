/**
 * BLE 系统类型定义
 *
 * 用于增强类型安全，减少 any 使用
 */

// ========== 设备相关类型 ==========

/**
 * 设备基本信息
 */
export interface BleDevice {
	deviceId: string
	deviceName: string
	localName?: string
	name?: string
	id?: string
	rssi?: number
 advertisData?: ArrayBuffer
}

/**
 * 设备绑定信息
 */
export interface BoundDeviceInfo extends BleDevice {
	productID?: string
	productName?: string
	serviceId?: string
	boundLocal?: boolean
	deviceAlias?: string
	registration_date?: number
	cloudId?: string
}

/**
 * 设备状态
 */
export interface DeviceState {
	isConnected: boolean
	isConnecting: boolean
	isScanning: boolean
	lastSeen?: number
	rssi?: number
}

// ========== 连接相关类型 ==========

/**
 * 连接请求参数
 */
export interface ConnectionRequest {
	deviceId: string
	deviceName: string
	serviceId?: string
	productID?: string
	timeout?: number
	isAuto?: boolean
	reconnectKey?: string
}

/**
 * BLE 错误类型
 */
export interface BleError {
	code?: number | string
	message?: string
	errCode?: number
	errMsg?: string
}

/**
 * 连接结果
 */
export interface ConnectionResult {
	success: boolean
	error?: BleError
	duration?: number
	deviceId?: string
	deviceName?: string
}

/**
 * 蓝牙适配器状态
 */
export interface AdapterState {
	isAvailable: boolean
	isEnabled: boolean
	isScanning: boolean
}

// ========== 数据相关类型 ==========

/**
 * BLE 数据包
 */
export interface BlePacket {
	otp?: string
	timestamp?: number
	data?: any
	deviceId?: string
}

/**
 * 数据序列配置
 */
export interface SeriesUploadConfig {
	otp: string
	normalizeValue?: (value: number) => number
	valueFilter: (value: number) => boolean
	intervalSec: number
	buildPayload: (timestampMs: number, value: number) => Record<string, any> | null
}

/**
 * 待上报数据
 */
export interface PendingUpload {
	id?: number
	deviceName: string
	productID: string
	payload: Record<string, any>
	_deviceName?: string
	_productID?: string
}

/**
 * 每日指标
 */
export interface DailyMetrics {
	date: string
	deviceName: string
	step_total: number
	sleep_total: number
	lux_avg_day: number
	hr_avg_day: number
	lux_latest_day?: number
	hr_latest_day?: number
	steps?: HourlyData[]
	heart?: HourlyData[]
	lux?: HourlyData[]
	sleep?: HourlyData[]
}

/**
 * 小时数据
 */
export interface HourlyData {
	timestamp: number
	value: number
}

// ========== 错误相关类型 ==========

/**
 * 错误上下文
 */
export interface ErrorContext {
	operation?: string
	deviceName?: string
	deviceId?: string
	retryCount?: number
	originalError?: any
	additionalInfo?: Record<string, any>
}

/**
 * 重试配置
 */
export interface RetryConfig {
	maxRetries: number
	initialDelay: number
	maxDelay: number
	backoffMultiplier: number
	jitterFactor: number
	shouldRetry: (error: BleError) => boolean
	onRetry?: (error: BleError, attempt: number) => void
}

// ========== 性能相关类型 ==========

/**
 * 性能指标
 */
export interface PerformanceMetric {
	name: string
	startTime: number
	endTime?: number
	duration?: number
	success?: boolean
	error?: string
	metadata?: Record<string, any>
}

/**
 * 性能统计
 */
export interface PerformanceStatistics {
	total: number
	success: number
	failed: number
	successRate: number
	avgDuration: number
	minDuration: number
	maxDuration: number
	p50: number
	p95: number
	p99: number
}

// ========== 状态机相关类型 ==========

/**
 * 状态转换
 */
export interface StateTransition {
	from: BleConnectionState
	to: BleConnectionState
	reason: StateTransitionReason
	timestamp: number
	metadata?: Record<string, any>
}

/**
 * 连接状态枚举
 */
export enum BleConnectionState {
	UNINITIALIZED = 'uninitialized',
	INITIALIZING = 'initializing',
	IDLE = 'idle',
	SCANNING = 'scanning',
	CONNECTING = 'connecting',
	CONNECTED = 'connected',
	DISCONNECTING = 'disconnecting',
	DISCONNECTED = 'disconnected',
	FAILED = 'failed',
	ERROR = 'error'
}

/**
 * 状态转换原因枚举
 */
export enum StateTransitionReason {
	USER_CONNECT_REQUEST = 'user_connect_request',
	USER_DISCONNECT_REQUEST = 'user_disconnect_request',
	USER_SCAN_START = 'user_scan_start',
	USER_SCAN_STOP = 'user_scan_stop',
	ADAPTER_OPENED = 'adapter_opened',
	ADAPTER_CLOSED = 'adapter_closed',
	DEVICE_FOUND = 'device_found',
	CONNECTION_ESTABLISHED = 'connection_established',
	CONNECTION_LOST = 'connection_lost',
	CONNECTION_TIMEOUT = 'connection_timeout',
	CONNECTION_FAILED = 'connection_failed',
	AUTO_CONNECT_START = 'auto_connect_start',
	AUTO_CONNECT_STOP = 'auto_connect_stop',
	AUTO_RECONNECT = 'auto_reconnect',
	ERROR_RECOVERY = 'error_recovery',
	RETRY = 'retry',
	UNKNOWN = 'unknown'
}

// ========== 监听器类型 ==========

/**
 * 蓝牙事件回调
 */
export type BlueEventHandler = (event: BlueEvent) => void

/**
 * 蓝牙事件
 */
export interface BlueEvent {
	type: string
	curd?: string
	code?: string | number
	err?: any
	data?: any
	msg?: string
	time?: string
	[key: string]: any
}

/**
 * 蓝牙数据事件
 */
export interface BleDataEvent {
	otp: string
	packet: BlePacket
	deviceId?: string
}

// ========== 存储相关类型 ==========

/**
 * 存储键
 */
export enum StorageKey {
	MY_DEVICES = 'MY_DEVICES_CACHED',
	DELETED_DEVICES = 'BLE_DELETED_DEVICES',
	LAST_BLE_DEVICE = 'LAST_BLE_DEVICE',
	ACTIVE_DEVICE_FOR_TODAY = 'ACTIVE_DEVICE_FOR_TODAY',
	DEVICE_REGISTRATION_DATES = 'BLE_DEVICE_REGISTRATION_DATES',
	PENDING_UPLOAD_DATA = 'BLE_PENDING_UPLOAD_DATA'
}

/**
 * 存储操作结果
 */
export interface StorageResult<T = any> {
	success: boolean
	data?: T
	error?: Error
}

// ========== 类型守卫 ==========

/**
 * 检查是否为有效的设备对象
 */
export function isValidDevice(obj: any): obj is BleDevice {
	return (
		obj &&
		typeof obj === 'object' &&
		typeof obj.deviceId === 'string' &&
		typeof obj.deviceName === 'string'
	)
}

/**
 * 检查是否为有效的连接请求
 */
export function isValidConnectionRequest(obj: any): obj is ConnectionRequest {
	return (
		obj &&
		typeof obj === 'object' &&
		typeof obj.deviceId === 'string' &&
		typeof obj.deviceName === 'string' &&
		obj.deviceId.length > 0 &&
		obj.deviceName.length > 0
	)
}

/**
 * 检查是否为有效的 BLE 数据包
 */
export function isValidBlePacket(obj: any): obj is BlePacket {
	return (
		obj &&
		typeof obj === 'object' &&
		(!obj.otp || typeof obj.otp === 'string') &&
		(!obj.timestamp || typeof obj.timestamp === 'number')
	)
}

/**
 * 检查是否为错误对象
 */
export function isError(obj: any): obj is Error {
	return (
		obj instanceof Error ||
		(obj && typeof obj === 'object' && obj.message && typeof obj.name === 'string')
	)
}

/**
 * 检查值是否为空
 */
export function isEmpty(value: any): boolean {
	if (value === null || value === undefined) {
		return true
	}
	if (typeof value === 'string' && value.trim().length === 0) {
		return true
	}
	if (Array.isArray(value) && value.length === 0) {
		return true
	}
	if (typeof value === 'object' && Object.keys(value).length === 0) {
		return true
	}
	return false
}

/**
 * 断言非空
 */
export function assertNotEmpty<T>(value: T, message?: string): asserts value is NonNullable<T> {
	if (isEmpty(value)) {
		throw new Error(message || '值不能为空')
	}
}

/**
 * 断言设备有效
 */
export function assertValidDevice(obj: any): asserts obj is BleDevice {
	if (!isValidDevice(obj)) {
		throw new Error('无效的设备对象')
	}
}

/**
 * 断言连接请求有效
 */
export function assertValidConnectionRequest(obj: any): asserts obj is ConnectionRequest {
	if (!isValidConnectionRequest(obj)) {
		throw new Error('无效的连接请求')
	}
}

/**
 * 安全获取设备名称
 */
export function getDeviceName(device: Partial<BleDevice> | string | undefined | null): string {
	if (typeof device === 'string') {
		return device.trim()
	}
	if (device && typeof device === 'object') {
		return String(device.deviceName || device.name || '').trim()
	}
	return ''
}

/**
 * 安全获取设备ID
 */
export function getDeviceId(device: Partial<BleDevice> | string | undefined | null): string {
	if (typeof device === 'string') {
		return device.trim()
	}
	if (device && typeof device === 'object') {
		return String(device.deviceId || device.id || '').trim()
	}
	return ''
}

/**
 * 类型安全的设备名称检查
 */
export function hasDeviceName(device: Partial<BleDevice> | null | undefined): boolean {
	const name = getDeviceName(device)
	return name.length > 0 && name !== 'null' && name !== 'undefined' && name !== '未知设备'
}

/**
 * 类型安全的设备ID检查
 */
export function hasDeviceId(device: Partial<BleDevice> | null | undefined): boolean {
	const id = getDeviceId(device)
	return id.length > 0
}
