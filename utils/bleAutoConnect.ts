import bluetoothCurd, { resetDeviceFoundHandlerFlag } from '@/utils/bluetoothCurd.ts'
import store from '@/store'
import { safeUniOn } from '@/utils/safeUni.ts'
import { getBleDeviceAddrByName } from '@/utils/bleDeviceMap.ts'
import { isDeviceDeleted } from '@/services/bleData'
// 【P0 修复】导入 DeviceNameManager 单一数据源
import { setAutoDeviceName, getDeviceName, clearDeviceName } from '@/utils/bleDeviceNameManager.ts'
// 【Ralph Loop #1】统一定时器管理
import { timerManager } from '@/utils/bleTimerManager'
// 【统一状态机迁移】完全迁移到统一状态机
import {
	bleState as bleUnifiedState,
	GlobalState,
	DeviceState
} from '@/utils/bleUnifiedState'

// 兼容旧代码的枚举别名
const BleState = GlobalState

// 兼容旧代码的 StateTransitionReason 枚举
const StateTransitionReason = {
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

// 兼容旧代码的常量（直接导出）
const AUTO_CONNECT_START = StateTransitionReason.AUTO_CONNECT_START
const UNKNOWN = StateTransitionReason.UNKNOWN

// ========== 常量配置 ==========
const AUTO_CONNECT_INTERVAL = 5 * 1000  // 5秒自动连接检查
const SUPPRESS_DURATION = 60 * 1000  // 连接成功后抑制1分钟
const DEVICE_CONNECT_TIMEOUT = 10 * 1000  // 设备连接超时10秒
const MAX_RECONNECT_DEVICES = 5  // 最多同时重连设备数
const AUTO_CONNECT_EXECUTION_TIMEOUT = 20 * 1000  // 自动连接执行超时20秒（扫描15秒+连接5秒，防止卡死）
const SCAN_TIMEOUT_MS = 20 * 1000  // 【P0修复】自动连接扫描超时20秒，确保有足够时间发现设备

// 【Ralph Loop #6】使用统一的 BLE 状态机，不再定义独立的状态机
// 抑制期用单独标志管理，不作为状态机状态
let autoConnectSuppressed = false

// ========== 超时保护工具 ==========
const withTimeout = <T>(promise: Promise<T>, timeoutMs: number, reason: string): Promise<T> => {
	console.log(`[BLE][AUTO] 🔧 withTimeout 开始: reason=${reason}, timeout=${timeoutMs}ms`)
	if (timeoutMs <= 0) {
		console.error(`[BLE][AUTO] ❌ withTimeout 无效的超时时间: ${timeoutMs}ms`)
		return Promise.reject(new Error(`Invalid timeout: ${timeoutMs}ms`))
	}
	return Promise.race([
		promise.then(result => {
			console.log(`[BLE][AUTO] ✅ withTimeout 完成: reason=${reason}`)
			return result
		}, error => {
			console.log(`[BLE][AUTO] ❌ withTimeout 异常: reason=${reason}, error=`, error)
			throw error
		}),
		new Promise<T>((_, reject) =>
			setTimeout(() => {
				console.log(`[BLE][AUTO] ⚠️ 执行超时: ${reason} (${timeoutMs}ms)`)
				reject(new Error(`Timeout: ${reason}`))
			}, timeoutMs)
		)
	])
}

// ========== 自动连接指标 ==========
class AutoConnectMetrics {
	scanCount = 0
	connectCount = 0
	successCount = 0
	failureCount = 0
	timeoutCount = 0
	lastError?: string
	lastErrorTime?: number

	recordScan() { this.scanCount++ }
	recordConnect() { this.connectCount++ }
	recordSuccess() { this.successCount++ }
	recordFailure(error: string) {
		this.failureCount++
		this.lastError = error
		this.lastErrorTime = Date.now()
	}
	recordTimeout() { this.timeoutCount++ }

	getStats() {
		return {
			scanCount: this.scanCount,
			connectCount: this.connectCount,
			successCount: this.successCount,
			failureCount: this.failureCount,
			timeoutCount: this.timeoutCount,
			successRate: this.connectCount > 0 ? (this.successCount / this.connectCount * 100).toFixed(1) + '%' : 'N/A',
			lastError: this.lastError,
			lastErrorTime: this.lastErrorTime
		}
	}

	reset() {
		this.scanCount = 0
		this.connectCount = 0
		this.successCount = 0
		this.failureCount = 0
		this.timeoutCount = 0
		this.lastError = undefined
		this.lastErrorTime = undefined
	}
}

const metrics = new AutoConnectMetrics()

type BoundDeviceRecord = {
	deviceId: string
	deviceName: string
	serviceId?: string
	boundLocal?: boolean
}

type BindableDevice = BoundDeviceRecord & { prefer?: boolean }

type BlueConfig = {
	bleStartConnect?: boolean
	bleStartBinding?: boolean
	connectDeviceAddress?: string
	deviceName?: string
	bleConnectDevInfo?: any[]
	serviceId?: string
	isAutoConnecting?: boolean
}

// 当前正在连接的设备集合（使用 deviceName 作为 key，因为云端不返回 deviceId）
const connectingDevices = new Set<string>()
// 【P0 修复】保存设备连接超时定时器，防止泄漏
const deviceConnectingTimers = new Map<string, number>()

const autoState = {
	enabled: false,  // 自动连接开关
	suppressedUntil: 0,  // 抑制期截止时间
	// timer: 0 as any,  // 【Ralph Loop #1】移除，改用 timerManager 管理
	listenerBound: false  // 监听器是否已绑定
	// 【架构修复】不再需要动态注册 findDeviceHandler，因为 handleFindDeviceEvent 始终注册
}

const ensureListener = () => {
	if (autoState.listenerBound) {
		return
	}
	if (typeof uni === 'undefined' || typeof uni.$on !== 'function') {
		console.log('[BLE][AUTO] attach listener failed: uni.$on missing')
		return
	}
	safeUniOn('blue', handleBlueBroadcast)
	// 【架构修复】findDeviceHandler 始终注册，不动态注册
	safeUniOn('blue', handleFindDeviceEvent)
	// 【Ralph Loop #3】监听 ble:deviceConnected 事件，处理连接成功
	safeUniOn('ble:deviceConnected', handleDeviceConnected)
	autoState.listenerBound = true
	console.log('[BLE][AUTO] 事件监听器已注册: handleBlueBroadcast + handleFindDeviceEvent + handleDeviceConnected')
}

const isSuppressed = () => {
	// 【Ralph Loop #6】优先检查抑制期标志
	if (!autoConnectSuppressed) return false
	// 检查抑制期是否已过
	if (autoState.suppressedUntil && Date.now() >= autoState.suppressedUntil) {
		autoConnectSuppressed = false
		return false
	}
	return true
}

const suppressAutoConnect = (durationMs: number) => {
	const newUntil = Date.now() + Math.max(0, Number(durationMs) || 0)
	if (newUntil > autoState.suppressedUntil) {
		autoState.suppressedUntil = newUntil
	}
	// 【Ralph Loop #6】设置抑制期标志
	autoConnectSuppressed = true
}

// 标记设备正在连接（超时后自动清除，防止卡住）
const markDeviceConnecting = (deviceName: string) => {
	// 清除已有定时器（防止重复标记时泄漏）
	const existingTimer = deviceConnectingTimers.get(deviceName)
	if (existingTimer) {
		clearTimeout(existingTimer)
	}

	connectingDevices.add(deviceName)
	// 保存定时器引用，确保可以清理
	const timer = setTimeout(() => {
		console.log('[BLE][AUTO] ⏱️ 设备连接超时，自动清除标记:', deviceName)
		unmarkDeviceConnecting(deviceName)
	}, DEVICE_CONNECT_TIMEOUT) as any
	deviceConnectingTimers.set(deviceName, timer)
}

// 取消设备正在连接的标记
const unmarkDeviceConnecting = (deviceName: string) => {
	connectingDevices.delete(deviceName)
	// 清除对应的定时器
	const timer = deviceConnectingTimers.get(deviceName)
	if (timer) {
		clearTimeout(timer)
		deviceConnectingTimers.delete(deviceName)
	}
}

// 检查设备是否正在连接
const isDeviceConnecting = (deviceName: string) => {
	return connectingDevices.has(deviceName)
}

// 清空所有正在连接的标记
const clearConnectingDevices = () => {
	connectingDevices.clear()
	// 【P0 修复】清理所有定时器，防止内存泄漏
	deviceConnectingTimers.forEach(timer => clearTimeout(timer))
	deviceConnectingTimers.clear()
}

// 获取所有需要自动连接的设备列表
const pickPreferredDevices = (): BindableDevice[] => {
	try {
		const devices: BindableDevice[] = []
		const myDevices = uni.getStorageSync('MY_DEVICES_CACHED') || []

		if (!Array.isArray(myDevices) || myDevices.length === 0) {
			console.log('[BLE][AUTO] MY_DEVICES_CACHED 为空或无效')
			return []
		}

		// 遍历所有已绑定设备
		for (const d of myDevices) {
			const name = String(d?.name || d?.deviceName || '').trim()
			if (!name) continue
			if (isDeviceDeleted(name)) {
				console.log('[BLE][AUTO] 设备已删除，跳过:', name)
				continue
			}

			// 优先使用缓存的 deviceId，否则使用映射获取
			let deviceId = d?.deviceId || d?.id || ''
			if (!deviceId) {
				deviceId = getBleDeviceAddrByName(name) || ''
			}

			// 【关键修复】即使没有 deviceId 也保留，扫描时会通过设备名称匹配获取
			// 这样可以解决 deviceId 不持久化导致的设备无法自动连接问题
			devices.push({
				deviceId,  // 可能为空字符串
				deviceName: name,  // 必须有设备名称
				boundLocal: true,
				prefer: true
			})

			if (!deviceId) {
				console.log('[BLE][AUTO] 设备暂无 deviceId，将使用设备名称扫描匹配:', name)
			}
		}

		console.log('[BLE][AUTO] 发现可连接设备列表', devices.length, '个', devices.map(d => `${d.deviceName}(${d.deviceId || '无ID'})`))
		return devices
	} catch (e) {
		console.log('[BLE][AUTO] pickPreferredDevices 异常:', e)
		return []
	}
}

const pickPreferredDevice = (): BindableDevice | null => {
	try {
		// 【Ralph Loop #5】使用状态机检查连接状态（更可靠）
		if (bleUnifiedState.isConnected()) {
			console.log('[BLE][AUTO] 设备已连接（来自状态机），跳过自动连接')
			return null
		}

		const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
		const activeCandidate = buildPreferredDevice(active?.deviceName || active?.name, active?.deviceId || active?.id)
		if (activeCandidate && !isDeviceDeleted(activeCandidate.deviceName)) {
			// 检查设备是否在"我的设备"中
			const myDevices = uni.getStorageSync('MY_DEVICES_CACHED') || []
			const isInMyDevices = Array.isArray(myDevices) && myDevices.some((d: any) => {
				const nameKey = String(d?.name || d?.deviceName || '').trim().toLowerCase()
				const targetKey = String(activeCandidate.deviceName || '').trim().toLowerCase()
				return nameKey && nameKey === targetKey
			})
			if (isInMyDevices) {
				return activeCandidate
			}
		}

		// fallback 到上次连接的设备
		const cfg = bluetoothCurd?.blueConfig as BlueConfig || {}
		const last = uni.getStorageSync('LAST_BLE_DEVICE') || {}
		const fallbackCandidate = buildPreferredDevice(
			cfg?.deviceName || cfg?.bleConnectDevInfo?.[0] || last?.name,
			cfg?.connectDeviceAddress || cfg?.bleConnectDevInfo?.[1] || last?.id || last?.deviceId
		)
		if (fallbackCandidate && !isDeviceDeleted(fallbackCandidate.deviceName)) {
			return fallbackCandidate
		}

		return null
	} catch (_) {
		return null
	}
}

const buildPreferredDevice = (nameRaw: any, idRaw: any): BindableDevice | null => {
	const name = String(nameRaw || '').trim()
	const id = String(idRaw || '').trim()
	const mappedId = id || (name ? getBleDeviceAddrByName(name) : '')
	if (!name && !mappedId) {
		return null
	}
	return {
		deviceId: mappedId || '',
		deviceName: name || mappedId,
		boundLocal: true,
		prefer: true
	}
}

// 自动连接执行锁（防止多轮定时器并发执行）
let autoConnectRunning = false

// 批量连接状态
type BatchConnectionState = {
	resolve: ((success: boolean) => void) | null
	targetDevices: BindableDevice[]  // 所有目标设备列表
	resolved: boolean
	// scanTimer: number | null  // 【Ralph Loop #1】移除，改用 timerManager 管理
	// delayScanTimer: number | null  // 【Ralph Loop #1】移除，改用 timerManager 管理
	discoveredDevices: Array<{ name: string; deviceId: string }>  // 扫描发现的设备
}
let batchState: BatchConnectionState = {
	resolve: null,
	targetDevices: [],
	resolved: false,
	// scanTimer: null,  // 【Ralph Loop #1】移除
	discoveredDevices: []
}

// 批量自动连接：广播扫描 → 收集所有发现的设备 → 扫描超时后随机选择 1 个连接
const attemptBatchAutoConnection = (devicesToTry: BindableDevice[]): Promise<boolean> => {
	return new Promise((batchResolve) => {
		// 检查自动连接是否被禁用
		if (!autoState.enabled) {
			console.log('[BLE][AUTO] 自动连接已禁用，跳过')
			batchResolve(false)
			return
		}

		if (devicesToTry.length === 0) {
			console.log('[BLE][AUTO] 没有设备需要连接')
			batchResolve(false)
			return
		}

		// 【Ralph Loop #6】检查状态机是否卡死，使用统一状态机
		const currentState = bleUnifiedState.currentState
		const isStuck = currentState !== BleState.IDLE &&
						currentState !== BleState.DISCONNECTED &&
						currentState !== BleState.UNINITIALIZED
		if (isStuck) {
			console.log('[BLE][AUTO] ⚠️ 状态机卡在非空闲状态，强制重置', { currentState })
			bleUnifiedState.reset()
		}

		// 【Ralph Loop #6】状态转换：使用统一状态机
		bleUnifiedState.transitionTo(BleState.SCANNING, AUTO_CONNECT_START)
		metrics.recordScan()

		console.log('[BLE][AUTO] 开始广播扫描，目标设备:', devicesToTry.map(d => d.deviceName))

		// 【P0 修复】设置扫描配置，确保使用正确的设备名称过滤
		// 从目标设备列表中提取设备名称前缀，确保能扫描到目标设备
		const deviceNamePatterns = devicesToTry.map(d => {
			const name = String(d.deviceName || '').trim()
			// 提取设备名称前缀（如 'hx-a'）
			return name.substring(0, name.length > 3 ? 4 : name.length)
		}).filter(name => name.length > 0)

		if (deviceNamePatterns.length > 0) {
			try {
				bluetoothCurd.setScanDevicesConfigs({
					mode: 2,
					scanTimeOut: SCAN_TIMEOUT_MS,
					deviceNames: deviceNamePatterns,
					isFilter: true,
					isAutoConnect: true  // 【P0 修复】标记为自动连接扫描
				})
				console.log('[BLE][AUTO] 📋 设置扫描配置，deviceNames:', deviceNamePatterns, 'isAutoConnect: true')
			} catch (e) {
				console.log('[BLE][AUTO] 设置扫描配置失败:', e)
			}
		}

		// 【架构修复】不再动态注册 findDeviceHandler，因为 handleFindDeviceEvent 始终注册

		// 初始化批量连接状态
		batchState = {
			resolve: batchResolve,
			targetDevices: devicesToTry,
			resolved: false,
			// scanTimer: null,  // 【Ralph Loop #1】移除，改用 timerManager 管理
			// delayScanTimer: null,  // 【Ralph Loop #1】移除，改用 timerManager 管理
			discoveredDevices: []  // 保留用于调试
		}
		console.log('[BLE][AUTO] 🔄 batchState 已初始化，resolved:', batchState.resolved)

		// 启动扫描
		startScan()
	})
}

// 清除扫描定时器
const clearScanTimer = () => {
	// 【Ralph Loop #1】使用 timerManager 清理扫描相关定时器
	timerManager.clear('auto-connect-scan')
	timerManager.clear('auto-connect-delay-scan')
	// 【P0 修复】清除自动连接扫描标志
	try {
		if (bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnectScanning = false
		}
	} catch (_) {}
}

// 启动扫描
const startScan = () => {
	console.log('[BLE][AUTO] 📍 startScan 入口，resolved:', batchState.resolved)
	if (batchState.resolved) {
		console.log('[BLE][AUTO] 批量已 resolve，跳过扫描')
		return
	}

	console.log('[BLE][AUTO] 开始扫描...')

	// 【P0 修复】设置自动连接扫描保护标志，防止系统监听器误改扫描状态
	if (bluetoothCurd.blueConfig) {
		bluetoothCurd.blueConfig.isAutoConnectScanning = true
		console.log('[BLE][AUTO] 🛡️ 设置 isAutoConnectScanning = true（保护扫描状态）')
	}

	// 【P0 修复】检查是否已有扫描在进行
	const wasScanning = bluetoothCurd.blueConfig?.isSearch || false
	if (wasScanning) {
		console.log('[BLE][AUTO] ⚠️ 已有扫描在进行，不停止，直接使用现有扫描')
		// 已有扫描在进行，不停止，直接等待设备发现
		// 但仍然设置超时定时器
		clearScanTimer()
		// 【Ralph Loop #1】使用 timerManager 设置扫描超时定时器
		timerManager.set('auto-connect-scan', () => {
			console.log('[BLE][AUTO] ⏰', SCAN_TIMEOUT_MS, 'ms 超时到达，resolved:', batchState.resolved)
			if (batchState.resolved) return

			// 【P0 修复】超时时也要清除保护标志
			try {
				if (bluetoothCurd.blueConfig) {
					bluetoothCurd.blueConfig.isAutoConnectScanning = false
					console.log('[BLE][AUTO] 🛡️ 扫描超时：清除 isAutoConnectScanning = false')
				}
			} catch (_) {}

			// 停止扫描
			try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}

			if (bleUnifiedState.isConnecting()) {
				console.log('[BLE][AUTO] 扫描超时，但已在连接中，等待连接结果')
				return
			}

			console.log('[BLE][AUTO] 扫描超时，未发现目标设备')
			metrics.recordFailure('未发现目标设备')
			batchResolve(false)
		}, SCAN_TIMEOUT_MS)
		return
	}

	// 停止之前的扫描
	try {
		bluetoothCurd.stopBluetoothDevicesDiscovery()
		// 【P0 修复】停止扫描后重置设备发现监听器标志，确保重新启动时能重新注册
		// 如果不重置，监听器不会重新注册，导致无法发现设备
		resetDeviceFoundHandlerFlag()
		// 【P0 修复】立即清除 isSearch 标志，因为 stopBluetoothDevicesDiscovery 是异步的
		// 如果不立即清除，后续的 startBluetoothDevicesDiscovery 会因为 isSearch=true 而跳过
		if (bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isSearch = false
			console.log('[BLE][AUTO] 已立即重置 isSearch = false')
		}
	} catch (_) {}

	// 延迟启动扫描，确保停止操作完成
	// 【Ralph Loop #1】使用 timerManager 管理延迟扫描定时器
	console.log('[BLE][AUTO] 📅 安排 300ms 延迟扫描，当前 resolved:', batchState.resolved)
	try {
		timerManager.set('auto-connect-delay-scan', () => {
			try {
				console.log('[BLE][AUTO] ⏰ 300ms 延迟到达，resolved:', batchState.resolved)
				if (batchState.resolved) {
					console.log('[BLE][AUTO] 延迟扫描启动时发现已 resolve，跳过')
					return
				}
				// 【P0 修复】重新设置扫描配置，确保配置不被覆盖
				const deviceNamePatterns = batchState.targetDevices.map(d => {
					const name = String(d.deviceName || '').trim()
					return name.substring(0, name.length > 3 ? 4 : name.length)
				}).filter(name => name.length > 0)

				if (deviceNamePatterns.length > 0) {
					bluetoothCurd.setScanDevicesConfigs({
						mode: 2,
						scanTimeOut: SCAN_TIMEOUT_MS,
						deviceNames: deviceNamePatterns,
						isFilter: true,
						isAutoConnect: true  // 【P0 修复】标记为自动连接扫描
					})
					console.log('[BLE][AUTO] 📋 重新设置扫描配置，deviceNames:', deviceNamePatterns, 'isAutoConnect: true')
				}

				// 启动新的扫描
				try {
					console.log('[BLE][AUTO] 正在调用 startBluetoothDevicesDiscovery, isSearch:', bluetoothCurd.blueConfig?.isSearch)
					bluetoothCurd.startBluetoothDevicesDiscovery()
					console.log('[BLE][AUTO] 扫描已启动, isSearch:', bluetoothCurd.blueConfig?.isSearch)
				} catch (e) {
					console.log('[BLE][AUTO] 启动扫描失败:', e)
					batchResolve(false)
				}
			} catch (e) {
				console.log('[BLE][AUTO] ❌ 300ms 延迟回调异常:', e)
			}
		}, 300)
	} catch (e) {
		console.log('[BLE][AUTO] ❌ 安排 300ms 延迟扫描异常:', e)
	}

	// 15秒后扫描超时（兜底：如果之前没发现设备，超时后结束）
	// 【Ralph Loop #1】使用 timerManager 管理扫描超时定时器
	// 【P0 修复】只清除扫描超时定时器，不清除延迟启动扫描的定时器
	timerManager.clear('auto-connect-scan')
	console.log('[BLE][AUTO] 📅 安排', SCAN_TIMEOUT_MS, 'ms 超时定时器，当前 resolved:', batchState.resolved)
	timerManager.set('auto-connect-scan', () => {
		console.log('[BLE][AUTO] ⏰ 15000ms 超时到达，resolved:', batchState.resolved)
		if (batchState.resolved) return

		// 停止扫描
		try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}

		// 如果发现设备后已经立即连接，这里只需要处理超时未发现的情况
		if (bleUnifiedState.isConnecting()) {
			console.log('[BLE][AUTO] 扫描超时，但已在连接中，等待连接结果')
			// 不 resolve，等待连接结果
			return
		}

		console.log('[BLE][AUTO] 扫描超时，未发现目标设备')
		metrics.recordFailure('未发现目标设备')
		batchResolve(false)
	}, SCAN_TIMEOUT_MS)
}

// 尝试连接设备
const tryConnectDevice = (deviceName: string, deviceId: string) => {
	if (batchState.resolved) {
		console.log('[BLE][AUTO] 批量已 resolve，跳过连接')
		return
	}

	// 跳过正在连接的设备（但不结束本轮，让实际连接结果通过 handleBlueBroadcast 处理）
	if (isDeviceConnecting(deviceName)) {
		console.log('[BLE][AUTO] 设备正在连接中，跳过重复发现:', deviceName)
		return
	}

	// 【Ralph Loop #6】状态转换：使用统一状态机
	bleUnifiedState.transitionTo(BleState.CONNECTING, AUTO_CONNECT_START, { deviceName })
	metrics.recordConnect()

	console.log('[BLE][AUTO] 尝试连接设备:', deviceName, 'deviceId:', deviceId)

	// 标记设备正在连接
	markDeviceConnecting(deviceName)

	// 【P0 修复】使用 DeviceNameManager 设置设备名称（单一数据源，优先级保护）
	const nameSet = setAutoDeviceName(deviceName, 'bleAutoConnect.tryConnectDevice')
	if (nameSet) {
		console.log('[BLE][AUTO] ✅ deviceName 已通过 DeviceNameManager 设置')
	} else {
		console.warn('[BLE][AUTO] ⚠️ deviceName 设置被拒绝（可能被更高优先级覆盖）')
	}

	// 标记为自动连接
	try {
		bluetoothCurd.blueConfig.isAutoConnecting = true
		// 【P0 修复】只有在 DeviceNameManager 接受设置后才更新 blueConfig.deviceName
		if (nameSet) {
			bluetoothCurd.blueConfig.deviceName = deviceName
		}
	} catch (_) {}

	// 连接设备
	try {
		bluetoothCurd.createBLEConnection(deviceId)
	} catch (e) {
		console.log('[BLE][AUTO] 连接调用失败:', e)
		metrics.recordFailure(`连接调用失败: ${e}`)
		batchResolve(false)
	}
}

// 批量连接 resolve
const batchResolve = (success: boolean) => {
	if (batchState.resolved) {
		console.log('[BLE][AUTO] 批量已 resolve，跳过')
		return
	}
	console.log('[BLE][AUTO] 🔵 batchResolve 被调用，success:', success)
	batchState.resolved = true

	// 停止扫描
	try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}
	clearScanTimer()

	// 清理所有正在连接的标记
	for (const device of batchState.targetDevices) {
		unmarkDeviceConnecting(device.deviceName)
	}

	// 重置自动连接标志
	try {
		if (bluetoothCurd?.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnecting = false
		}
	} catch (_) {}

	// 【P0 修复】清除自动连接扫描保护标志
	try {
		if (bluetoothCurd?.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnectScanning = false
			console.log('[BLE][AUTO] 🛡️ 清除 isAutoConnectScanning = false（释放扫描状态保护）')
		}
	} catch (_) {}

	// 【Ralph Loop #6】状态转换：回到 IDLE，使用统一状态机
	if (success) {
		bleUnifiedState.transitionTo(BleState.IDLE, UNKNOWN)
	} else {
		// 失败时也回到 IDLE 或 DISCONNECTED 状态
		const currentState = bleUnifiedState.currentState
		if (currentState === BleState.CONNECTED_READY) {
			// 已连接状态，不要改变
		} else {
			bleUnifiedState.transitionTo(BleState.IDLE, UNKNOWN)
		}
	}

	if (success) {
		metrics.recordSuccess()
	}

	console.log('[BLE][AUTO] 扫描连接结束:', success ? '成功' : '失败', '指标:', metrics.getStats())

	// 调用外部 resolve
	if (batchState.resolve) {
		batchState.resolve(success)
		batchState.resolve = null
	}

	// 清空状态
	batchState.targetDevices = []
	batchState.discoveredDevices = []

	// 【架构修复】不再需要清理动态注册的监听器，因为 handleFindDeviceEvent 始终注册
}

// 【架构修复】findDevice 事件处理器（始终注册，不动态注册）
const handleFindDeviceEvent = (event: any) => {
	const { type, curd, data } = event || {}

	// 只处理 findDevice 事件
	if (type !== 'findDevice' || curd !== 'success') {
		return
	}

	// 【关键】data 可能是数组 [deviceName, deviceId, ...] 或设备对象
	let foundDeviceName = ''
	let foundDeviceId = ''

	if (Array.isArray(data) && data.length >= 2) {
		// 数组格式：[deviceName, deviceId, ...]
		foundDeviceName = String(data[0] || '').trim()
		foundDeviceId = String(data[1] || '').trim()
	} else if (data && typeof data === 'object') {
		// 对象格式：{ deviceId, name, ... }
		foundDeviceName = String(data.name || data.deviceName || data.localName || '').trim()
		foundDeviceId = String(data.deviceId || data.id || '').trim()
	}

	if (!foundDeviceName) {
		return  // 没有设备名称，跳过
	}

	// 只在自动连接启用时处理
	if (!autoState.enabled) {
		return
	}

	// 只在有正在进行的批量连接时处理（避免随意连接）
	if (!batchState.targetDevices || batchState.targetDevices.length === 0) {
		return
	}

	if (batchState.resolved) {
		return
	}

	// 检查是否是目标设备（忽略大小写）
	const isTargetDevice = batchState.targetDevices.some(d =>
		String(d.deviceName).toLowerCase() === foundDeviceName.toLowerCase()
	)

	if (isTargetDevice) {
		// 检查是否已收集过此设备（避免重复）
		const alreadyCollected = batchState.discoveredDevices.some(
			d => d.name.toLowerCase() === foundDeviceName.toLowerCase()
		)
		if (!alreadyCollected) {
			console.log('[BLE][AUTO] 🎯 发现目标设备:', foundDeviceName, 'deviceId:', foundDeviceId || '(扫描中)')

			// 立即停止扫描并连接
			clearScanTimer()
			try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}

			// 立即尝试连接
			tryConnectDevice(foundDeviceName, foundDeviceId)
		}
	}
}

// 【Ralph Loop #3】处理 ble:deviceConnected 事件（来自 bluetoothCurd.ts）
// 这是连接成功的可靠事件，在这里调用 batchResolve(true)
const handleDeviceConnected = (data: any) => {
	try {
		const { deviceName, deviceId, isAutoConnecting } = data || {}
		console.log('[BLE][AUTO] ✅ 收到 ble:deviceConnected 事件', { deviceName, deviceId, isAutoConnecting })

		// 如果不是自动连接，不需要处理批量连接
		if (!isAutoConnecting) {
			console.log('[BLE][AUTO] ⚠️ 非自动连接，跳过处理')
			return
		}

		// 检查是否在批量连接流程中
		if (!batchState.resolve || batchState.resolved) {
			console.log('[BLE][AUTO] ⚠️ 不在批量连接流程中，跳过', { hasResolve: !!batchState.resolve, resolved: batchState.resolved })
			return
		}

		// 【Ralph Loop #4】先清除扫描超时定时器，防止竞争条件
		clearScanTimer()
		console.log('[BLE][AUTO] 🧹 已清除扫描超时定时器')

		// 连接成功！调用 batchResolve(true)
		console.log('[BLE][AUTO] 🎉 批量连接成功，调用 batchResolve(true)')
		batchResolve(true)
	} catch (e) {
		console.log('[BLE][AUTO] ❌ 处理 ble:deviceConnected 事件失败', e)
	}
}

const handleBlueBroadcast = (event: any) => {
	const { type, curd, data } = event || {}
	const deviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress || ''
	const deviceName = bluetoothCurd?.blueConfig?.deviceName || bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || ''

	// 检查是否是自动连接
	const isAutoConnecting = bluetoothCurd?.blueConfig?.isAutoConnecting || false

	// 【P0 修复】连接请求已发出（curd === 'connect'）
	// 不在这里清除 isAutoConnecting，等待连接真正建立
	if (type === 'connect' && curd === 'connect') {
		console.log('[BLE][AUTO] 连接请求已发出，是否自动连接:', isAutoConnecting)
		// 不清除 isAutoConnecting，让后续的 curd === 'connected' 来清除
		return
	}

	// 【P0 修复】连接已建立（curd === 'connected'）
	// 这里才是真正的连接成功，清除 isAutoConnecting 标志
	if (type === 'connect' && curd === 'connected') {
		console.log('[BLE][AUTO] 连接已建立，是否自动连接:', isAutoConnecting)

		// 【P0 修复】确保 bleConnectDevInfo[0] 被设置为设备名称（不是 deviceId）
		// 这是前端匹配设备、点亮绿灯的关键
		if (bluetoothCurd?.blueConfig) {
			const config = bluetoothCurd.blueConfig
			// 优先使用 deviceName，如果 deviceName 为空或看起来像 deviceId，则使用当前连接的实际设备名称
			let actualDeviceName = deviceName
			if (!actualDeviceName || actualDeviceName.includes(':')) {
				// deviceName 为空或看起来像 deviceId，尝试从其他地方获取
				actualDeviceName = config.bleConnectDevInfo?.[0] || config.deviceName || ''
			}
			// 确保 bleConnectDevInfo[0] 是设备名称（不是 deviceId）
			if (actualDeviceName && !actualDeviceName.includes(':')) {
				if (!Array.isArray(config.bleConnectDevInfo)) {
					config.bleConnectDevInfo = []
				}
				config.bleConnectDevInfo[0] = actualDeviceName
				config.bleConnectDevInfo[1] = deviceId
				console.log('[BLE][AUTO] ✅ 已更新 bleConnectDevInfo[0] 为设备名称:', actualDeviceName, 'deviceId:', deviceId)
			} else {
				console.warn('[BLE][AUTO] ⚠️ 无法获取有效的设备名称，deviceName:', deviceName, 'deviceId:', deviceId)
			}
		}

		suppressAutoConnect(SUPPRESS_DURATION)
		// 清除正在连接的标记（使用 deviceName 作为 key）
		if (deviceName) {
			unmarkDeviceConnecting(deviceName)
		}
		// 【P0 修复】现在才清除 isAutoConnecting 标志
		if (isAutoConnecting) {
			try {
				if (bluetoothCurd?.blueConfig) {
					bluetoothCurd.blueConfig.isAutoConnecting = false
				}
			} catch (_) {}
		}
		// 自动连接成功时也显示提示
		if (isAutoConnecting) {
			uni.showToast({ title: '连接成功', icon: 'success' })
			// 【修复】自动连接成功后，通知页面更新设备列表中的 connected 状态
			// 发出事件让 device/index.vue 更新 myDevices 列表
			uni.$emit('ble:deviceConnected', { deviceName, deviceId })
			// 如果是批量自动连接，resolve 整个批次
			if (batchState.resolve && !batchState.resolved) {
				console.log('[BLE][AUTO] 批量连接成功，准备调用 batchResolve(true)')
				// 【Ralph Loop #4】先清除扫描超时定时器，防止竞争条件
				clearScanTimer()
				batchResolve(true)
			}
		}
		return
	}

	// 连接失败：清除标记，结束本轮
	if (type === 'error') {
		console.log('[BLE][AUTO] 连接失败，是否自动连接:', isAutoConnecting)
		// 清除正在连接的标记（使用 deviceName 作为 key）
		if (deviceName) {
			unmarkDeviceConnecting(deviceName)
		}
		// 重置自动连接标志
		try {
			if (bluetoothCurd?.blueConfig) {
				bluetoothCurd.blueConfig.isAutoConnecting = false
			}
		} catch (_) {}
		// 【P0 修复】连接失败时也要清除自动连接扫描保护标志
		try {
			if (bluetoothCurd?.blueConfig) {
				bluetoothCurd.blueConfig.isAutoConnectScanning = false
				console.log('[BLE][AUTO] 🛡️ 连接失败：清除 isAutoConnectScanning = false')
			}
		} catch (_) {}
		// 如果是批量自动连接，结束本轮（等待下一轮5秒定时器）
		if (isAutoConnecting && batchState.resolve && !batchState.resolved) {
			console.log('[BLE][AUTO] 连接失败，结束本轮自动连接')
			batchResolve(false)
		}
		return
	}
}

const startAutoConnect = () => {
	// 【Ralph Loop #1】使用 timerManager 检查和设置定时器
	if (timerManager.has('auto-connect-main')) {
		return  // 定时器已在运行
	}

	timerManager.setInterval('auto-connect-main', async () => {
		if (!autoState.enabled) {
			return
		}

		// 【Ralph Loop #6】检查状态机是否卡死（使用统一状态机）
		const currentState = bleUnifiedState.currentState
		const isStuck = currentState !== BleState.IDLE &&
						currentState !== BleState.DISCONNECTED &&
						currentState !== BleState.UNINITIALIZED
		if (isStuck) {
			console.log('[BLE][AUTO] ⚠️ 状态机卡在非空闲状态，强制重置', { currentState })
			autoConnectRunning = false
			bleUnifiedState.reset()
			// 清理可能卡住的连接状态
			clearConnectingDevices()
			try {
				if (batchState.resolve && !batchState.resolved) {
					batchResolve(false)
				}
			} catch (_) {}
			// 停止可能卡住的扫描
			try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}
			clearScanTimer()
			// 【Ralph Loop #1】清理所有定时器，防止泄漏
			timerManager.clearAll()
			// 【Ralph Loop #2】清理自动连接扫描保护标志
			try {
				if (bluetoothCurd.blueConfig) {
					bluetoothCurd.blueConfig.isAutoConnectScanning = false
					console.log('[BLE][AUTO] ✅ 已清理 isAutoConnectScanning 标志')
				}
			} catch (_) {}
		}

		// 检查是否正在执行中（防止多轮定时器并发执行）
		if (autoConnectRunning) {
			console.log('[BLE][AUTO] 上一轮自动连接还在执行中，跳过本次')
			return
		}

		// 检查抑制期
		if (isSuppressed()) {
			// 【Ralph Loop #6】抑制期不是状态机的状态，只是标志
			console.log('[BLE][AUTO] 在抑制期内，跳过本次连接')
			return
		}

		// 检查 token
		const token = store.state['ithingsToken']
		if (!token) {
			console.log('[BLE][AUTO] 无token，跳过本次连接')
			return
		}

		// 获取所有"我的设备"
		const allDevices = pickPreferredDevices()
		if (allDevices.length === 0) {
			console.log('[BLE][AUTO] 没有可连接设备')
			return
		}

		// 获取当前已连接的设备地址
		const connectedDeviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress || ''
		// 【Ralph Loop #5】使用状态机检查连接状态（更可靠）
		const isConnect = bleUnifiedState.isConnected()
		// 保留 blueConfig.isConnect 用于对比调试
		const blueConfigIsConnect = bluetoothCurd?.blueConfig?.isConnect || false

		console.log('[BLE][AUTO] 定时检查', {
			设备数量: allDevices.length,
			已连接设备: connectedDeviceId || '无',
			是否已连接_状态机: isConnect,
			是否已连接_blueConfig: blueConfigIsConnect,
			同步状态: isConnect === blueConfigIsConnect ? '✅ 一致' : '❌ 不一致',
			正在连接的设备: Array.from(connectingDevices),
			状态机_当前状态: bleUnifiedState.currentState,
			抑制期: autoConnectSuppressed
		})

			// 设置执行锁
		autoConnectRunning = true
		console.log('[BLE][AUTO] 🔒 获取执行锁，当前时间:', new Date().toISOString())

		try {
			// 【关键修复】使用 withTimeout 包装整个执行过程，防止卡死
			console.log('[BLE][AUTO] 🚀 开始执行自动连接..., 超时时间:', AUTO_CONNECT_EXECUTION_TIMEOUT + 'ms')
			const result = await withTimeout(
				executeAutoConnect(allDevices),
				AUTO_CONNECT_EXECUTION_TIMEOUT,
				'自动连接执行超时'
			)
			console.log('[BLE][AUTO] ✅ 自动连接执行完成，结果:', result)
		} catch (e) {
			console.log('[BLE][AUTO] ⚠️ 自动连接执行异常或超时:', e)
			console.log('[BLE][AUTO] 异常类型:', e?.constructor?.name || typeof e)
			console.log('[BLE][AUTO] 异常消息:', e?.message || String(e))
			console.log('[BLE][AUTO] 异常堆栈:', e?.stack || 'no stack')
			metrics.recordTimeout()
			// 【Ralph Loop #6】异常时也要重置状态（使用统一状态机）
			bleUnifiedState.reset()
			if (batchState.resolve && !batchState.resolved) {
				batchResolve(false)
			}
		} finally {
			// 释放执行锁
			autoConnectRunning = false
			console.log('[BLE][AUTO] 🔓 释放执行锁，当前时间:', new Date().toISOString())
		}
	}, AUTO_CONNECT_INTERVAL)

	console.log('[BLE][AUTO] 5秒自动重连已启动')
}

// 执行自动连接的逻辑（提取为独立函数以便使用 withTimeout）
const executeAutoConnect = async (allDevices: BindableDevice[]): Promise<void> => {
	console.log('[BLE][AUTO] 🔧 executeAutoConnect 开始, allDevices:', allDevices.length)
	try {
		// 只过滤掉正在连接的设备（不跳过已连接设备，让扫描自然处理）
		const devicesToTry = allDevices.filter(device => {
			// 跳过正在连接的设备（防止重复连接）
			if (isDeviceConnecting(device.deviceName)) {
				console.log('[BLE][AUTO] 跳过正在连接的设备:', device.deviceName)
				return false
			}
			return true
		})

		if (devicesToTry.length === 0) {
			console.log('[BLE][AUTO] 没有需要尝试连接的设备')
			return
		}

		console.log('[BLE][AUTO] 可扫描设备列表:', devicesToTry.map(d => d.deviceName))

		// 【架构决策】自动连接只使用扫描方式，不直接连接
		// 原因：
		// 1. 用户明确要求："每次定时任务只有扫描到才能连接"
		// 2. 直接连接可能导致连接到不在广播的设备（可能已关机/离线）
		// 3. 扫描可以确保设备真正在线且可连接
		console.log('[BLE][AUTO] 🔍 使用扫描方式查找设备')
		await attemptBatchAutoConnection(devicesToTry)
		console.log('[BLE][AUTO] 🔧 executeAutoConnect 完成')
	} catch (e) {
		console.log('[BLE][AUTO] ❌ executeAutoConnect 异常:', e)
		throw e
	}
}

const stopAutoConnect = () => {
	// 【Ralph Loop #1】使用 timerManager 清理定时器
	if (timerManager.has('auto-connect-main')) {
		timerManager.clear('auto-connect-main')
		console.log('[BLE][AUTO] 5秒自动重连已停止')
	}
}

export const initBleAutoConnect = () => {
	ensureListener()
}

export const startBleAutoConnect = () => {
	ensureListener()
	autoState.enabled = true
	startAutoConnect()
}

export const stopBleAutoConnect = () => {
	autoState.enabled = false
	stopAutoConnect()
}

export const cancelAutoConnect = () => {
	// 清除 enabled 标志，防止已安排的批量连接继续执行
	autoState.enabled = false
	stopAutoConnect()
	clearConnectingDevices()
	// 重置执行锁
	autoConnectRunning = false
	// 【架构修复】不再需要清理 findDeviceHandler 绑定标志
	// 清理批量连接状态
	if (batchState.resolve && !batchState.resolved) {
		batchState.resolve(false)
		batchState.resolve = null
	}
	// 停止扫描
	try { bluetoothCurd.stopBluetoothDevicesDiscovery() } catch (_) {}
	clearScanTimer()
	// 【Ralph Loop #1】清理所有定时器，包括扫描超时定时器
	timerManager.clearAll()
	batchState.targetDevices = []
	batchState.discoveredDevices = []
	batchState.resolved = true
	// 重置自动连接标志
	try {
		if (bluetoothCurd?.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnecting = false
		}
	} catch (_) {}
	// 【P0 修复】取消自动连接时也要清除保护标志
	try {
		if (bluetoothCurd?.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnectScanning = false
			console.log('[BLE][AUTO] 🛡️ cancelAutoConnect：清除 isAutoConnectScanning = false')
		}
	} catch (_) {}
}

export const suppressAutoConnectFor = (durationMs: number) => {
	suppressAutoConnect(durationMs)
}

// 等待位置权限授权
const waitForLocationAuthorization = (): Promise<boolean> => {
	if (bluetoothCurd.blueConfig?.isAuthLocalMap) {
		return Promise.resolve(true)
	}
	return new Promise((resolve) => {
		let settled = false
		const cleanup = () => {
			if (settled) return
			settled = true
			try { uni.$off('blue', handler) } catch (_) {}
			clearTimeout(timer)
		}
		const handler = (event: any) => {
			if (!event) return
			if (event.type === 'local' && event.curd === 'success') {
				cleanup()
				resolve(true)
			} else if (event.type === 'error' && String(event.code) === '10099') {
				cleanup()
				resolve(false)
			}
		}
		const timer = setTimeout(() => {
			console.log('[BLE][AUTO] location auth timeout')
			cleanup()
			resolve(false)
		}, 10000)
		try { uni.$on('blue', handler) } catch (_) {}
		try {
			console.log('[BLE][AUTO] request location authorization')
			bluetoothCurd.checkBlueAuth()
		} catch (error) {
			console.log('[BLE][AUTO] checkBlueAuth dispatch failed', error)
		}
	})
}

// 确保适配器就绪并启动扫描（独立函数，不依赖自动连接状态）
const ensureAdapterReady = async (options?: { forceRestart?: boolean }) => {
	const { forceRestart = false } = options || {}
	const hasLocation = await waitForLocationAuthorization()
	if (!hasLocation) {
		console.log('[BLE][AUTO] location permission missing, but continuing anyway')
	}
	console.log('[BLE][AUTO] ensureAdapterReady -> checking adapter status', {
		isAdapter: bluetoothCurd.blueConfig?.isAdapter,
		isSearch: bluetoothCurd.blueConfig?.isSearch,
		isListenConnect: bluetoothCurd.blueConfig?.isListenConnect,
		forceRestart
	})
	try {
		bluetoothCurd.checkBlueAuth()
	} catch (error) {
		console.log('[BLE][AUTO] checkBlueAuth failed', error)
	}
	try {
		bluetoothCurd.openBluetoothAdapterStateChange()
	} catch (_) {}
	if (!bluetoothCurd.blueConfig?.isListenConnect) {
		try { bluetoothCurd.openBLEConnectionStateChange() } catch (_) {}
	}
	if (!bluetoothCurd.blueConfig?.isAdapter) {
		try { bluetoothCurd.openBluetoothAdapter() } catch (error) { console.log('[BLE][AUTO] open adapter failed', error) }
	}
	// 强制重启扫描：如果 forceScan=true 或当前正在扫描，先停止再启动
	// 【P0 修复】如果正在进行自动连接扫描，不要停止，避免干扰自动连接流程
	const isAutoScanning = bluetoothCurd.blueConfig?.isAutoConnectScanning || false
	const shouldRestart = forceRestart || (bluetoothCurd.blueConfig?.isSearch && !isAutoScanning)
	try {
		if (shouldRestart) {
			console.log('[BLE][AUTO] stopping previous scan before starting new one')
			bluetoothCurd.stopBluetoothDevicesDiscovery()
			// 【关键修复】停止扫描后重置设备发现监听器标志，确保重新启动时能重新注册
			resetDeviceFoundHandlerFlag()
			// 立即清除 isSearch 标志，因为 stopBluetoothDevicesDiscovery 是异步的
			// 如果不立即清除，后续的 startBluetoothDevicesDiscovery 会因为 isSearch=true 而跳过
			if (bluetoothCurd.blueConfig) {
				bluetoothCurd.blueConfig.isSearch = false
			}
		} else if (isAutoScanning) {
			console.log('[BLE][AUTO] 检测到自动连接扫描正在进行，不停止扫描')
		}
	} catch (e) {
		console.log('[BLE][AUTO] stop discovery failed', e)
	}
	// 延迟启动扫描，确保适配器已就绪
	// 如果强制重启扫描，增加延迟确保完全停止
	const delay = shouldRestart ? 500 : 200
	await new Promise<void>((resolve) => {
		setTimeout(() => {
			try {
				console.log('[BLE][AUTO] startBluetoothDevicesDiscovery dispatch, isSearch:', bluetoothCurd.blueConfig?.isSearch)
				bluetoothCurd.startBluetoothDevicesDiscovery()
			} catch (error) {
				console.log('[BLE][AUTO] start discovery failed', error)
			}
			try {
				console.log('[BLE][AUTO] getBlueDevices dispatch')
				bluetoothCurd.getBlueDevices()
			} catch (error) {
				console.log('[BLE][AUTO] get devices failed', error)
			}
			resolve()  // 扫描启动完成后 resolve
		}, delay)
	})
}

export const ensureBleDiscovery = async (options?: { forceRestart?: boolean }) => {
	ensureListener()
	// 启动自动连接定时器
	if (!autoState.enabled) {
		autoState.enabled = true
		startAutoConnect()
	}
	// 启动扫描（恢复之前被删除的逻辑）
	await ensureAdapterReady(options)
}

// 导出 ensureAdapterReady 供需要只启动扫描的场景使用
export { ensureAdapterReady }

export const triggerAutoConnectIfNeeded = (options?: { force?: boolean; ignoreSuppressed?: boolean }) => {
	// 立即触发一次连接（不设置定时器）
	const { force = false, ignoreSuppressed = false } = options || {}

	// 检查抑制期（除非明确忽略）
	if (!ignoreSuppressed && isSuppressed()) {
		console.log('[BLE][AUTO] 已抑制，跳过触发')
		return
	}

	const target = pickPreferredDevice()
	if (target) {
		// 使用批量连接逻辑，即使只有一个设备
		attemptBatchAutoConnection([target])
	}
}

export const getAutoConnectTarget = (): BindableDevice | null => {
	return pickPreferredDevice()
}

// 【架构修复】不再停止自动连接，让自动连接始终运行
// 手动扫描和自动连接可以共存：自动连接会在扫描到"我的设备"时自动连接
// 这个函数现在只记录状态，不实际控制自动连接的启停
export const setManualScanMode = (enabled: boolean) => {
	// 不再停止自动连接，只记录状态供调试
	// autoState.enabled = false
	// stopAutoConnect()

	// 确保自动连接在运行
	if (!autoState.enabled) {
		console.log('[BLE][AUTO] 恢复自动连接（之前被停止）')
		autoState.enabled = true
		startAutoConnect()
	}

	console.log('[BLE][AUTO] 手动扫描模式:', enabled ? '开启' : '结束', '（自动连接保持运行）')
}

// ========== 调试导出 ==========
export const getAutoConnectDebugInfo = () => {
	// 【Ralph Loop #6】使用统一状态机的诊断信息
	const stateMachineDiagnostics = bleUnifiedState.getDiagnostics()
	return {
		enabled: autoState.enabled,
		suppressedUntil: autoState.suppressedUntil,
		suppressedRemaining: Math.max(0, autoState.suppressedUntil - Date.now()),
		suppressed: autoConnectSuppressed,  // 【Ralph Loop #6】新增抑制期标志
		running: autoConnectRunning,
		stateMachine: {
			currentState: stateMachineDiagnostics.currentState,
			stateDescription: stateMachineDiagnostics.stateDescription,
			recentTransitions: stateMachineDiagnostics.recentTransitions
		},
		metrics: metrics.getStats(),
		connectingDevices: Array.from(connectingDevices),
		batchState: {
			hasResolve: !!batchState.resolve,
			resolved: batchState.resolved,
			targetDevicesCount: batchState.targetDevices.length,
			discoveredDevicesCount: batchState.discoveredDevices.length,
			// 【Ralph Loop #1】使用 timerManager 检查定时器
			hasScanTimer: timerManager.has('auto-connect-scan'),
			hasDelayScanTimer: timerManager.has('auto-connect-delay-scan'),
			// 新增：timerManager 调试信息
			timerManagerSize: timerManager.size,
			timerManagerKeys: timerManager.getAllInfo().map(t => t.key)
		}
	}
}

export const resetAutoConnectMetrics = () => {
	metrics.reset()
}

export const resetAutoConnectStateMachine = () => {
	// 【Ralph Loop #6】重置统一的状态机
	bleUnifiedState.reset()
	// 同时清除抑制期标志
	autoConnectSuppressed = false
	autoState.suppressedUntil = 0
}

export const getAutoConnectState = () => {
	// 【Ralph Loop #6】返回统一状态机的当前状态
	return bleUnifiedState.currentState
}
