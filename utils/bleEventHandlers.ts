/**
 * BLE 事件处理辅助工具
 *
 * 用于拆分 handleBlueEvent 超长函数，提取事件处理逻辑
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { getDeviceName, getDeviceId, hasDeviceName, hasDeviceId } from '@/types/bleTypes'

/**
 * 蓝牙事件类型
 */
export enum BleEventType {
	AUTH = 'auth',
	ADAPTER = 'adapter',
	SEARCH = 'search',
	DEVICES = 'devices',
	CHARACTERISTICS = 'characteristics',
	SERVICES = 'services',
	FIND_DEVICE = 'findDevice',
	CONNECT = 'connect',
	DISCONNECT = 'disconnect',
	CALLBACK = 'callback',
	DATA = 'data'
}

/**
 * 蓝牙事件操作
 */
export enum BleEventCurd {
	OPEN = 'open',
	CLOSE = 'close',
	START = 'start',
	END = 'end',
	CONNECT = 'connect',
	DISCONNECTED = 'disconnected',
	CONNECTED = 'connected',
	NOTIFY = 'notify',
	SUCCESS = 'success',
	FAIL = 'fail'
}

/**
 * 标准化的蓝牙事件
 */
export interface NormalizedBleEvent {
	type: BleEventType | string
	curd?: BleEventCurd | string
	err?: any
	msg?: string
	data?: any
}

/**
 * 事件处理器上下文
 */
export interface EventHandlerContext {
	// 蓝牙配置
	getBlueConfig: () => any
	// 扫描状态
	getScanning: () => boolean
	setScanning: (value: boolean) => void
	getScanRequested: () => boolean
	setScanRequested: (value: boolean) => void
	// 连接状态
	getIsConnected: () => boolean
	setIsConnected: (value: boolean) => void
	getHelloAcknowledged: () => boolean
	setHelloAcknowledged: (value: boolean) => void
	// 设备信息
	getDeviceIdForSync: () => string
	setDeviceIdForSync: (value: string) => void
	getConnectedDeviceName: () => string
	setConnectedDeviceName: (value: string) => void
	// 操作
	openBluetoothAdapter: () => void
	resetBleLogs: (options?: { clearStorage?: boolean }) => void
	clearConnectTimer: () => void
	clearScanTimer: () => void
	stopRssiPolling: () => void
	resumeAvailableScanIfNeeded: (reason: string) => void
	stopAvailableScan: (reason: string) => void
	clearReconnectLoading: () => void
	updateMyDeviceServiceId: (key: string, serviceId: string) => void
	updateMyDeviceCheckedAt: (deviceId: string) => void
	sendBleGreeting: (delay?: number) => void
	sendHelloCommand: (delay?: number) => void
	findMyDeviceByName: (name: string) => any
	setLastDevice: (device: any) => void
	setScanLockedUntilRefresh: (value: boolean) => void
	setShowAvailable: (value: boolean) => void
	setManualDisconnecting: (value: boolean) => void
	setSendEndAckWeJustReplied: (value: boolean) => void
	setLastDisconnectTs: (value: number) => void
	// 设备处理
	mergeDevices: (newDevices: any[]) => any[]
	handleBleDeviceResolved: (device: any) => boolean
	maybeAutoConnectFromAvailable: () => void
	processScannedDevice: (device: any) => Promise<void>
}

/**
 * 事件处理结果
 */
export interface EventHandlerResult {
	handled: boolean
	action?: string
}

/**
 * 处理 auth 事件
 */
export function handleAuthEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	const cfg = context.getBlueConfig()
	if (!cfg || cfg.isAdapter) {
		return { handled: true }
	}

	try {
		context.openBluetoothAdapter()
	} catch (error) {
		logger.connection.error('打开蓝牙适配器失败', error)
	}

	return { handled: true, action: 'open_adapter' }
}

/**
 * 处理 adapter 事件
 */
export function handleAdapterEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.OPEN) {
		if (event.msg === 'ok') {
			// 适配器已打开
			logger.connection.info('蓝牙适配器已打开')
		} else if (event.msg === 'fail') {
			// 复位扫描状态
			context.setScanning(false)
			context.setScanRequested(false)
			logger.connection.warn('蓝牙授权失败')
			uni.showToast({ title: '蓝牙授权失败', icon: 'none' })
		}
		return { handled: true, action: event.msg === 'ok' ? 'adapter_opened' : 'adapter_failed' }
	}

	return { handled: false }
}

/**
 * 处理 search 事件
 */
export function handleSearchEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.START) {
		context.setScanning(true)
		context.setScanRequested(true)
		logger.scan.info('扫描开始')
		return { handled: true, action: 'scan_started' }
	}

	if (event.curd === BleEventCurd.END) {
		logger.scan.info('扫描结束，更新本地状态')
		context.setScanning(false)
		context.setScanRequested(false)
		context.clearScanTimer()
		return { handled: true, action: 'scan_ended' }
	}

	return { handled: false }
}

/**
 * 处理 devices 事件
 */
export function handleDevicesEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	const rawList = Array.isArray(event.data?.devices)
		? event.data.devices
		: Array.isArray(event.data)
		? event.data
		: []

	if (rawList.length === 0) {
		return { handled: true }
	}

	// 记录发现的设备
	try {
		rawList.forEach((dev) => {
			const devId = getDeviceId(dev)
			const devName = getDeviceName(dev)
			logger.scan.info('发现设备', { deviceId: devId, deviceName: devName })
		})
	} catch (logErr) {
		logger.scan.error('记录设备列表失败', logErr)
	}

	// 合并设备列表
	const mergedDevices = context.mergeDevices(rawList)
	logger.scan.info('合并设备列表', { count: mergedDevices.length })

	// 处理每个设备
	rawList.forEach((dev) => {
		context.handleBleDeviceResolved(dev)
	})

	// 刷新设备列表后尝试自动连接
	context.maybeAutoConnectFromAvailable()

	return { handled: true, action: 'devices_updated' }
}

/**
 * 处理 characteristics 事件
 */
export function handleCharacteristicsEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.NOTIFY) {
		logger.connection.info('notify 就绪，发送问候')

		// 记录服务ID到本地缓存
		try {
			const cfg = context.getBlueConfig()
			const sid = String(cfg?.serviceId || cfg?.bleStaticWorkId || '').toUpperCase()
			const key = context.getDeviceIdForSync() || context.getConnectedDeviceName() || ''
			if (sid && key) {
				context.updateMyDeviceServiceId(key, sid)
				logger.storage.info('缓存服务ID', { key, serviceId: sid })
			}
		} catch (error) {
			logger.storage.error('缓存服务ID失败', error)
		}

		// 发送 BLE 问候
		context.sendBleGreeting(200)

		return { handled: true, action: 'notify_ready' }
	}

	return { handled: false }
}

/**
 * 处理 services 事件
 */
export function handleServicesEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	try {
		const svcList = Array.isArray(event.data?.services) ? event.data.services : event.data
		const cfg = context.getBlueConfig()
		const targetUuid = String(cfg?.bleStaticWorkId || '').toUpperCase()

		const matched = (svcList || []).some((svc) => {
			const uuid = String(svc?.uuid || svc?.serviceId || '').toUpperCase()
			return uuid === targetUuid
		})

		if (matched) {
			logger.connection.info('发现目标服务')

			// 缓存服务ID
			try {
				const sid = String(cfg?.serviceId || cfg?.bleStaticWorkId || '').toUpperCase()
				const key = context.getDeviceIdForSync() || context.getConnectedDeviceName() || ''
				if (sid && key) {
					context.updateMyDeviceServiceId(key, sid)
				}
			} catch (error) {
				logger.storage.error('缓存服务ID失败', error)
			}

			// 发送 hello 握手
			if (context.getIsConnected() && !context.getHelloAcknowledged()) {
				context.sendHelloCommand(300)
			}
		} else {
			logger.connection.info('目标服务尚未发现，跳过 hello')
		}
	} catch (serviceErr) {
		logger.connection.error('解析 services 事件失败', serviceErr)
	}

	return { handled: true, action: 'services_processed' }
}

/**
 * 处理 findDevice 事件
 */
export function handleFindDeviceEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.SUCCESS) {
		const result = Array.isArray(event.data) ? event.data : []

		if (result.length >= 2) {
			const deviceName = String(result[0] || '').trim()
			const deviceId = String(result[1] || '').trim()

			logger.scan.info('findDevice 事件', { deviceId, deviceName })

			const device = {
				deviceId,
				name: deviceName,
				advertisServiceUUIDs: result[2] ? [result[2]] : []
			}

			const matched = context.handleBleDeviceResolved(device)
			if (!matched) {
				void context.processScannedDevice(device)
			}

			return { handled: true, action: 'device_found' }
		}
	}

	return { handled: false }
}

/**
 * 处理 connect 事件
 */
export function handleConnectEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.CONNECT) {
		context.resetBleLogs({ clearStorage: true })
		return { handled: true, action: 'connect_initiated' }
	}

	if (event.curd === BleEventCurd.DISCONNECTED) {
		logger.connection.info('设备已断开连接')
		context.setIsConnected(false)
		context.setHelloAcknowledged(false)
		context.stopRssiPolling()
		context.setLastDisconnectTs(Date.now())
		context.setScanLockedUntilRefresh(false)
		context.setManualDisconnecting(false)
		context.resumeAvailableScanIfNeeded('connect_disconnected')
		return { handled: true, action: 'disconnected' }
	}

	if (event.curd === BleEventCurd.CONNECTED) {
		logger.connection.info('设备已连接')

		// 隐藏 loading
		try { uni.hideLoading() } catch (_) {}

		context.clearConnectTimer()
		context.stopAvailableScan('connect_event_connected')
		context.setScanLockedUntilRefresh(true)
		context.setIsConnected(true)
		context.clearReconnectLoading()
		context.setShowAvailable(false)

		// 记录设备信息
		const cfg = context.getBlueConfig()
		const id = cfg?.connectDeviceAddress || (event.data?.data?.deviceId || '')
		if (id) {
			context.setDeviceIdForSync(id)
		}

		// 更新设备名称
		const deviceName = cfg?.deviceName || ''
		if (deviceName) {
			context.setConnectedDeviceName(deviceName)

			// 更新 LAST_BLE_DEVICE
			const lastDevice = { id: id || '', name: deviceName }
			context.setLastDevice(lastDevice)
			try { uni.setStorageSync('LAST_BLE_DEVICE', lastDevice) } catch (_) {}

			// 从 myDevices 获取 productID
			const saved = context.findMyDeviceByName(deviceName)
			if (saved?.productID) {
				try { cfg.productID = String(saved.productID) } catch (_) {}
			}

			// 更新 ACTIVE_DEVICE_FOR_TODAY
			try {
				const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
				uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', {
					deviceName: deviceName,
					deviceId: id || active.deviceId || '',
					profileName: active.profileName || ''
				})
			} catch (_) {}
		}

		// 发送 hello 握手
		if (!context.getHelloAcknowledged()) {
			context.sendHelloCommand(300)
		}

		return { handled: true, action: 'connected' }
	}

	return { handled: false }
}

/**
 * 处理 disconnect 事件
 */
export function handleDisconnectEvent(
	event: NormalizedBleEvent,
	context: EventHandlerContext
): EventHandlerResult {
	if (event.curd === BleEventCurd.CLOSE) {
		logger.connection.info('断开连接，复位状态')

		try {
			const id = context.getDeviceIdForSync() || context.getBlueConfig()?.connectDeviceAddress || ''
			if (id) {
				context.updateMyDeviceCheckedAt(id)
			}
		} catch (_) {}

		context.setSendEndAckWeJustReplied(false)
		context.setManualDisconnecting(false)
		context.setHelloAcknowledged(false)
		context.stopRssiPolling()
		context.setScanLockedUntilRefresh(false)
		context.resumeAvailableScanIfNeeded('disconnect_close')

		return { handled: true, action: 'disconnected_closed' }
	}

	return { handled: false }
}

/**
 * 事件处理器映射
 */
const EVENT_HANDLERS: Record<string, (event: NormalizedBleEvent, context: EventHandlerContext) => EventHandlerResult> = {
	[BleEventType.AUTH]: handleAuthEvent,
	[BleEventType.ADAPTER]: handleAdapterEvent,
	[BleEventType.SEARCH]: handleSearchEvent,
	[BleEventType.DEVICES]: handleDevicesEvent,
	[BleEventType.CHARACTERISTICS]: handleCharacteristicsEvent,
	[BleEventType.SERVICES]: handleServicesEvent,
	[BleEventType.FIND_DEVICE]: handleFindDeviceEvent,
	[BleEventType.CONNECT]: handleConnectEvent,
	[BleEventType.DISCONNECT]: handleDisconnectEvent
}

/**
 * 标准化事件对象
 */
export function normalizeBleEvent(event: any): NormalizedBleEvent | null {
	if (!event || typeof event !== 'object') {
		return null
	}

	return {
		type: event.type,
		curd: event.curd,
		err: event.err,
		msg: event.msg,
		data: event.data
	}
}

/**
 * 处理蓝牙事件（主入口）
 */
export function handleBleEvent(
	event: any,
	context: EventHandlerContext
): EventHandlerResult {
	const normalized = normalizeBleEvent(event)
	if (!normalized) {
		logger.connection.warn('无效的蓝牙事件', { event })
		return { handled: false }
	}

	const handler = EVENT_HANDLERS[normalized.type]
	if (handler) {
		return handler(normalized, context)
	}

	logger.connection.debug('未处理的事件类型', { type: normalized.type, curd: normalized.curd })
	return { handled: false }
}

/**
 * 创建事件处理器（用于 Vue 组件）
 */
export function createBleEventHandler(context: EventHandlerContext) {
	return {
		handle: (event: any) => handleBleEvent(event, context)
	}
}
