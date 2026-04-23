import blue from "./bluetooths";
import tools from "./tools"
import crypto from "crypto-es";
import type { WordArray } from "crypto-es/lib/core";
import { ensureFirmwareUrl } from "@/utils/firmware.ts"
import { clearBleLogsStorage } from '@/utils/bleLogs.ts'
import { upsertBleDeviceAddr } from '@/utils/bleDeviceMap.ts'

// 【统一状态机迁移】完全迁移到统一状态机
// 使用 bleUnifiedState 作为唯一的状态管理源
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
const ADAPTER_OPENED = StateTransitionReason.ADAPTER_OPENED
const USER_SCAN_START = StateTransitionReason.USER_SCAN_START
const USER_SCAN_STOP = StateTransitionReason.USER_SCAN_STOP
const USER_DISCONNECT_REQUEST = StateTransitionReason.USER_DISCONNECT_REQUEST
const CONNECTION_ESTABLISHED = StateTransitionReason.CONNECTION_ESTABLISHED
const CONNECTION_LOST = StateTransitionReason.CONNECTION_LOST
const UNKNOWN = StateTransitionReason.UNKNOWN

// 【P0 修复】导入 DeviceNameManager 单一数据源
import { setSystemDeviceName, setResolveDeviceName, getDeviceName, clearDeviceName } from '@/utils/bleDeviceNameManager.ts'
// 【Ralph Loop #2】导入 ScanManager 同步更新扫描状态
import { scanManager, ScanMode } from '@/utils/bleScanManager'
type WriteType = "write" | "writeNoResponse";

// ========== 统一状态机已启用 ==========
// 所有状态管理使用 bleUnifiedState
const USE_UNIFIED_STATE_MACHINE = true

// ========== 全局 Loading 管理器（由状态机控制） ==========
// 统一管理 BLE 相关的 loading，由状态机驱动，避免分散管理导致的混乱
let stateMachineManagedLoading = false
let lastLoadingTitle = ''

const showBleLoadingFromStateMachine = (title: string) => {
	if (stateMachineManagedLoading) return // 已在显示，避免重复
	try {
		uni.showLoading({ title, mask: true })
		stateMachineManagedLoading = true
		lastLoadingTitle = title
		console.log('[BLE][Loading] 显示loading:', title)
	} catch (e) {
		console.log('[BLE][Loading] 显示loading失败', e)
	}
}

const hideBleLoadingFromStateMachine = () => {
	if (!stateMachineManagedLoading) return // 未显示，无需隐藏
	try {
		uni.hideLoading()
		stateMachineManagedLoading = false
		lastLoadingTitle = ''
		console.log('[BLE][Loading] 隐藏loading')
	} catch (e) {
		console.log('[BLE][Loading] 隐藏loading失败', e)
	}
}

// 清除状态机管理的 loading 标志，用于手动重置loading状态
export const clearStateMachineLoading = () => {
	if (stateMachineManagedLoading) {
		try {
			uni.hideLoading()
		} catch (_) {}
		stateMachineManagedLoading = false
		lastLoadingTitle = ''
		console.log('[BLE][Loading] 清除状态机loading标志')
	}
}

// ========== 统一状态机监听器 ==========
// 监听状态变化，管理 loading 和日志
// 注意：统一状态机没有内置的事件监听，需要通过轮询或包装函数实现
// 这里保留 loading 管理函数，由业务代码在适当时机调用


let blueConfig = {
	// 权限授予部分
	isAuthLocalMap: false,//是否开启本地地图授权
	isAuthBlue: false,//用户是否授权蓝牙
	longitude: 0,//经纬度
	latitude: 0,//经纬度

	// 适配器搜索部分
	isAdapter: false,//蓝牙适配器是否打开
	isAbnormalDisconnect: false,//非正常断开(出现true的原因大概率是设备主动断开)
	isOpen: false,//蓝牙是否打开
	isSearch: false,//是否正在搜索
	isAutoConnectScanning: false,//【P0修复】是否正在进行自动连接扫描（防止系统监听器误改扫描状态）
	isListenAdapter: false,//是否开启蓝牙状态监听

	// 连接部分
	drivingCloseConnect: false,//是否主动断开连接(非主动自动重新连接)
	isConnect: false,//当前是否有设备连接
	connectDeviceAddress: "",//连接的设备地址
	isListenConnect: false,//是否开启连接监听
	serviceId: "00001800-0000-1000-8000-00805F9B34FB",//设备服务ID
	notifyId: "",//设备监听服务特征值
	writeId: "",//设备写入服务特征值
	readId: "",//设备读取服务特征值
	indicateId: "",//设备备用服务特征值
	bleKey: "",
	isListenCharacteristic: false,//是否开启监听特征值变化
	// 记录当前选定写入特征值的首选写入类型（write 或 writeNoResponse），用于不同设备属性兼容
	writeTypePrefer: "write" as WriteType,
	// 接收数据监控与重试控制（用于提高写入后未收到数据的稳定性）
	rxTimeoutMs: 4000, // 写入请求后，若在此时间内未收到 cont_ack，则触发重试（适当放宽超时时间）
	contRetryCount: 0, // cont 重试次数
	contWatchdogTimer: 0 as any, // 超时定时器句柄
	lastNotifyTs: 0, // 最近一次收到通知数据的时间戳
	contAwaitAck: false, // 是否正在等待 cont_ack
	contAckReceived: false, // 是否已经收到 cont_ack
	// times_set ACK 跟踪
	timesSetAwaitAck: false,
	timesSetAckReceived: false,
	timesSetWatchdogTimer: 0 as any,
	timeSetAckCallback: null as null | (() => void),
	// ota_data_ack 跟踪（用于 OTA 节流）
	otaAckAwait: false,
	otaAckTimer: 0 as any,
	otaAckCallback: null as null | ((payload: any) => void),
	otaAckPending: null as any,
	otaAckTimeoutMs: 15000,
	otaSending: false,
	// BLE 文本回包可能出现粘包/拆包，缓存未完成 JSON 片段
	rxJsonBuffer: '',
	// 连接保活心跳（每 3 秒发送一次 {"otp":"ping"}）
	pingIntervalMs: 3000,
	pingTimer: 0 as any,
	pingInFlight: false,
	pingPayload: '{"otp":"ping"}',
	enablePingHeartbeat: true,
	//蓝牙扫描规则
	mode: 1,//1 扫描到对应的设备关闭扫描返回 2.扫到对应的时间返回
	scanTimeOut: 0,//扫描超时时间
	deviceNames: ["YK+"],//过滤设备时设备的名称
	isFilter: true,//是否开启过滤设备
	productID: "", //设备类型
	deviceName: "", //设备名称
	RSSI: 0, //设备信号值
	volt: 0, //设备的电压值
	isCheckBleToothAuth: true, //校验是否打开蓝牙适配器
	isOutSideClickCancel: false,  //是否外面点击取消
	showModal: false,  //显示未开启蓝牙状态
	obstacleSwitch: false, //遇阻开关
	topObstacleValue: -1, //上遇阻值
	bottomObstacleValue: -1, //下遇阻值
	openBlePermission: false,
	locationPromptShowing: false,
	lastLocationPromptTs: 0,



	/*新建的有用的代码*/
	bleStartBinding: false,//蓝牙开始绑定标志
	bleStartConnect: false,//蓝牙开始连接标志
	bleConnectDevInfo: [],//正在绑定或者连接的蓝牙信息  ["设备名字","设备ID","设备监听服务ID notifyId","设备写入服务ID writeId","版本"],//设备1
	bleConnectList: [
		["设备名字", "设备ID", "设备监听服务ID notifyId", "设备写入服务ID writeId"],
		// ["设备名字","设备ID","设备监听服务ID notifyId","设备写入服务ID writeId","版本"],//设备1
		// [],//设备2
	],//低功耗蓝牙连接所有的表格，用以管理所有蓝牙设备
	// bleStaticWorkId: "00002760-08c2-11e1-9073-0e8ac72e1001",
	// bleStaticWorkId : "00002760-08c2-11e1-9073-0e8ac72e1000",
	bleStaticNotifyId: "00002761-08c2-11e1-9073-0e8ac72e0002",//低功耗蓝牙固定设备监听服务ID notifyId
	bleStaticWriteId: "00002762-08c2-11e1-9073-0e8ac72e0001",//低功耗蓝牙固定设备写入服务ID writeId
	bleStaticWorkId: "00002760-08c2-11e1-9073-0e8ac72e1001",
	MTU: 500,

	// 断开-重连节流：记录最近一次断开时间，防止立即重复触发连接造成死循环
	lastDisconnectTs: 0,
	// 连接重试控制：限制最大重试次数，避免反复重连
	connectRetryCount: 0,
	connectRetryMaxAttempts: 1,  // 最大重试次数：0=不重试，1=只连一次
	connectRetryBypassLimit: false, // 手动重连时绕过最大重试次数限制
	isAutoConnecting: false, // 自动连接标志（用于区分自动连接和手动重连，自动连接可重试3次）
	connectRetryWindowStart: 0,
	connectRetryTimer: 0 as any,
	connectRetryTargetId: '',
	connectRetryMaxDelayMs: 8000,
	connectRetryReadyDelayMs: 3000,
	// 连接繁忙恢复节流
	busyRecovering: false,
	lastBusyRecoverAt: 0,

	// OTA 相关配置与缓存
	ota: {
		md5_16: "", // 固件 MD5 的中间16位(8~24)，设备校验用
		versions: "", // 目标升级版本号，例如 v0.0.3
		pack_size: 0, // 固件总字节长度
		pack_num: 0, // 固件分包数量
		bin_url: "", // 固件下载地址
		userConfirmed: false // 用户是否已确认升级（防止误触发）
		, suppressPromptInSession: false // 本次会话内是否不再弹窗提醒
	},
	bin: "", // 固件临时文件路径
	binData: new ArrayBuffer(0), // 固件二进制缓存
	binDataLen: 0 // 固件长度
}

type OtaAckCallback = (payload: any) => void
type OtaDeviceState = {
	sending: boolean
	ackAwait: boolean
	ackTimer: any
	ackCallback: null | OtaAckCallback
	ackPending: any
}

const otaDeviceStates: Record<string, OtaDeviceState> = {}

const normalizeDeviceIdKey = (deviceId: any) => String(deviceId || '').trim().toLowerCase()

const getActiveDeviceId = () => {
	return String(blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || '').trim()
}

const getOtaDeviceState = (deviceId?: string, create: boolean = true): OtaDeviceState | null => {
	const key = normalizeDeviceIdKey(deviceId)
	if (!key) return null
	if (!otaDeviceStates[key] && create) {
		otaDeviceStates[key] = {
			sending: false,
			ackAwait: false,
			ackTimer: 0,
			ackCallback: null,
			ackPending: null
		}
	}
	return otaDeviceStates[key] || null
}

const clearOtaAckTimerForState = (state: OtaDeviceState) => {
	if (!state) return
	if (state.ackTimer) {
		try { clearTimeout(state.ackTimer) } catch (_) { }
		state.ackTimer = 0
	}
}

const hasAnyOtaSending = () => {
	return Object.keys(otaDeviceStates).some((key) => Boolean(otaDeviceStates[key]?.sending))
}

const syncLegacyOtaStateForDevice = (deviceId?: string) => {
	const key = normalizeDeviceIdKey(deviceId || getActiveDeviceId())
	const state = key ? otaDeviceStates[key] : null
	blueConfig.otaAckAwait = Boolean(state?.ackAwait)
	blueConfig.otaAckTimer = state?.ackTimer || 0
	blueConfig.otaAckCallback = state?.ackCallback || null
	blueConfig.otaAckPending = state?.ackPending || null
	blueConfig.otaSending = hasAnyOtaSending()
}

const isDeviceOtaSending = (deviceId?: string) => {
	const state = getOtaDeviceState(deviceId, false)
	return Boolean(state?.sending)
}

const markDeviceOtaSending = (deviceId: string, sending: boolean) => {
	const state = getOtaDeviceState(deviceId, sending)
	if (!state) {
		blueConfig.otaSending = hasAnyOtaSending()
		return
	}
	state.sending = Boolean(sending)
	if (!sending) {
		state.ackAwait = false
		state.ackCallback = null
		state.ackPending = null
		clearOtaAckTimerForState(state)
	}
	syncLegacyOtaStateForDevice(deviceId)
}

const resetOtaStateForDevice = (deviceId?: string, removeEntry: boolean = false) => {
	const key = normalizeDeviceIdKey(deviceId)
	if (!key) return
	const state = getOtaDeviceState(key, false)
	if (!state) return
	clearOtaAckTimerForState(state)
	state.sending = false
	state.ackAwait = false
	state.ackCallback = null
	state.ackPending = null
	if (removeEntry) {
		delete otaDeviceStates[key]
	}
	syncLegacyOtaStateForDevice(deviceId)
}

const resetAllOtaDeviceStates = () => {
	Object.keys(otaDeviceStates).forEach((key) => {
		const state = otaDeviceStates[key]
		if (!state) return
		clearOtaAckTimerForState(state)
		delete otaDeviceStates[key]
	})
	blueConfig.otaAckAwait = false
	blueConfig.otaAckTimer = 0
	blueConfig.otaAckCallback = null
	blueConfig.otaAckPending = null
	blueConfig.otaSending = false
}

const sleep = (ms : number) => new Promise((resolve) => setTimeout(resolve, ms))

const uniPromise = (api : Function, options : Record<string, any> = {}) =>
	new Promise((resolve, reject) => {
		api({
			...options,
			success: resolve,
			fail: reject
		})
	})

const encodeBleTextFallback = (input : string) : number[] => {
	const encoded = encodeURIComponent(input)
	const bytes : number[] = []
	for (let i = 0; i < encoded.length; i++) {
		const ch = encoded.charAt(i)
		if (ch === '%' && i + 2 < encoded.length) {
			const hex = encoded.substr(i + 1, 2)
			const num = parseInt(hex, 16)
			if (!Number.isNaN(num)) {
				bytes.push(num)
				i += 2
				continue
			}
		}
		bytes.push(ch.charCodeAt(0) & 0xff)
	}
	return bytes
}

// 统一 BLE 文本编码，避免长时间运行后出现异常字节
const encodeBleText = (text : string) : number[] => {
	if (!text) return []
	const input = String(text)
	try {
		if (typeof TextEncoder !== 'undefined') {
			const encoder = new TextEncoder()
			return Array.from(encoder.encode(input))
		}
	} catch (_) { }
	try {
		return encodeBleTextFallback(input)
	} catch (_) {
		return input.split('').map((char) => char.charCodeAt(0) & 0xff)
	}
}

let androidClosing = false
// BLE 写入串行队列，避免并发写入导致数据错乱
let bleWriteQueue: Promise<void> = Promise.resolve()
const enqueueBleWrite = <T>(task: () => Promise<T>): Promise<T> => {
	const run = () => task()
	const queued = bleWriteQueue.then(run, run)
	bleWriteQueue = queued.then(() => {}, () => {})
	return queued
}

const clearPingTimer = () => {
	if (blueConfig.pingTimer) {
		try { clearInterval(blueConfig.pingTimer) } catch (_) { }
		blueConfig.pingTimer = 0
	}
}

const stopBleHeartbeat = (reason : string = 'manual') => {
	clearPingTimer()
	blueConfig.pingInFlight = false
	console.log(`[BLE][PING] 停止心跳: ${reason}`)
}

const getBleWriteTarget = () => {
	const deviceId = String(blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || '').trim()
	const serviceId = (blueConfig.bleStaticWorkId || blueConfig.serviceId || "").toUpperCase()
	const characteristicId = (blueConfig.writeId || blueConfig.bleConnectDevInfo?.[3] || "").toUpperCase()
	if (!deviceId || !serviceId || !characteristicId) return null
	return { deviceId, serviceId, characteristicId }
}

const sendBleHeartbeatOnce = (reason : string = 'interval') => {
	if (!blueConfig.enablePingHeartbeat) return
	// 【P0-3】使用状态机检查连接状态
	if (!bleUnifiedState.isConnected()) return
	if (blueConfig.pingInFlight) return
	if (hasAnyOtaSending()) return
	const target = getBleWriteTarget()
	if (!target) return
	const payload = String(blueConfig.pingPayload || '{"otp":"ping"}')
	const value = encodeBleText(payload)
	blueConfig.pingInFlight = true
	writeCharWithFallback({
		deviceId: target.deviceId,
		serviceId: target.serviceId,
		characteristicId: target.characteristicId,
		value,
		preferType: blueConfig.writeTypePrefer
	}).catch((err) => {
		const errCode = err?.errCode ?? err?.code ?? ''
		const errMsg = err?.errMsg ?? err?.message ?? ''
		console.log(`[BLE][PING] 发送失败(${reason})`, errCode, errMsg)
	}).finally(() => {
		blueConfig.pingInFlight = false
	})
}

const startBleHeartbeat = (reason : string = 'connected') => {
	if (!blueConfig.enablePingHeartbeat) return
	const intervalMs = Math.max(1000, Number(blueConfig.pingIntervalMs) || 3000)
	clearPingTimer()
	blueConfig.pingInFlight = false
	blueConfig.pingTimer = setInterval(() => {
		sendBleHeartbeatOnce('interval')
	}, intervalMs)
	// 首次快速发送一次，避免连接后短时间内无下行触发设备超时断开
	setTimeout(() => {
		sendBleHeartbeatOnce('startup')
	}, 800)
	console.log(`[BLE][PING] 启动心跳: ${intervalMs}ms (${reason})`)
}

// Deduplicate by device id/name and store a snapshot to avoid list growth on reconnect.
const upsertBleConnectList = (info: any[]) => {
	if (!Array.isArray(info) || info.length === 0) return
	if (!Array.isArray(blueConfig.bleConnectList)) {
		blueConfig.bleConnectList = []
	}
	const deviceId = String(info[1] || '').trim().toLowerCase()
	const name = String(info[0] || '').trim().toLowerCase()
	if (!deviceId && !name) return
	const index = blueConfig.bleConnectList.findIndex((item: any) => {
		if (!Array.isArray(item)) return false
		const itemId = String(item[1] || '').trim().toLowerCase()
		const itemName = String(item[0] || '').trim().toLowerCase()
		return (deviceId && itemId && deviceId === itemId) || (name && itemName && name === itemName)
	})
	const snapshot = info.slice()
	if (index >= 0) {
		blueConfig.bleConnectList[index] = snapshot
	} else {
		blueConfig.bleConnectList.push(snapshot)
	}
}

// 保留特征值变化监听器的引用，避免多次连接后回调叠加
let characteristicValueChangeHandler : ((ret : any) => void) | null = null

// 【P1-4】连接互斥锁，防止自动连接和手动连接同时执行
// 改进：缩短超时时间，改为状态检查模式
let connectionLock = {
	locked: false,
	owner: '' as string,  // 记录谁获取了锁：'auto' | 'manual' | ''
	acquiredAt: 0,
	safetyTimer: 0 as any  // 【P0 修复】安全定时器，确保锁最终被释放
}

// 检查是否允许发起连接（不持有锁，只检查状态）
const canInitiateConnection = (owner: string): boolean => {
	const currentState = bleUnifiedState.currentState
	// 如果正在连接或已连接，不允许发起新连接
	if (currentState === BleState.CONNECTING ||
	    currentState === BleState.CONNECTED_READY ||
	    currentState === BleState.DISCONNECTING) {
		console.log(`[BLE] 连接被跳过，当前状态: ${currentState}，请求者: ${owner}`)
		return false
	}

	// 检查锁是否被占用
	if (connectionLock.locked) {
		const elapsed = Date.now() - connectionLock.acquiredAt
		// 【优化】缩短超时时间到 15 秒（正常连接 3-5 秒）
		if (elapsed > 15000) {
			console.warn(`[BLE] 连接锁超时释放，原持有者: ${connectionLock.owner}, 持有时间: ${elapsed}ms`)
			connectionLock.locked = false
			connectionLock.owner = ''
			connectionLock.acquiredAt = 0
		} else {
			console.log(`[BLE] 连接锁已被占用，持有者: ${connectionLock.owner}，请求者: ${owner}`)
			return false
		}
	}
	return true
}

// 获取连接锁（轻量级，只在发起时检查）
const acquireConnectionLock = (owner: string): boolean => {
	if (!canInitiateConnection(owner)) {
		return false
	}
	connectionLock.locked = true
	connectionLock.owner = owner
	connectionLock.acquiredAt = Date.now()
	console.log(`[BLE] 🔒 连接锁已获取，持有者: ${owner}`)

	// 【P0 修复】设置安全定时器，确保锁在超时后被强制释放
	// 正常连接应该在 3-5 秒内完成，设置 20 秒超时作为兜底
	if (connectionLock.safetyTimer) {
		clearTimeout(connectionLock.safetyTimer)
	}
	connectionLock.safetyTimer = setTimeout(() => {
		if (connectionLock.locked && connectionLock.owner === owner) {
			const elapsed = Date.now() - connectionLock.acquiredAt
			console.warn(`[BLE] ⚠️ 连接锁安全超时释放，持有者: ${owner}，持有时间: ${elapsed}ms`)
			// 强制释放锁
			connectionLock.locked = false
			connectionLock.owner = ''
			connectionLock.acquiredAt = 0
			connectionLock.safetyTimer = 0
		}
	}, 20000) as any  // 20秒安全超时

	return true
}

// 释放连接锁
const releaseConnectionLock = (owner: string) => {
	// 【P0 修复】清除安全定时器
	if (connectionLock.safetyTimer) {
		clearTimeout(connectionLock.safetyTimer)
		connectionLock.safetyTimer = 0
	}

	if (connectionLock.owner === owner) {
		connectionLock.locked = false
		connectionLock.owner = ''
		connectionLock.acquiredAt = 0
		console.log(`[BLE] 🔓 连接锁已释放，持有者: ${owner}`)
	} else if (connectionLock.locked) {
		// 如果锁持有者不匹配，记录警告但仍然释放（防止死锁）
		console.warn(`[BLE] 强制释放连接锁，当前持有者: ${connectionLock.owner}，尝试者: ${owner}`)
		connectionLock.locked = false
		connectionLock.owner = ''
		connectionLock.acquiredAt = 0
	}
}
const getPlatform = () => {
	try {
		const info = uni.getSystemInfoSync()
		return (info?.platform || '').toLowerCase()
	} catch (error) {
		return ''
	}
}

const isAndroidPlatform = () => getPlatform() === 'android'

// 【P1-6】指数退避算法计算重试延迟
// baseDelayMs: 基础延迟时间（毫秒）
// retryCount: 当前重试次数
// maxDelayMs: 最大延迟时间（毫秒）
function calculateBackoffDelay(baseDelayMs: number, retryCount: number, maxDelayMs: number = 30000): number {
	// 指数退避：baseDelay * 2^retryCount
	const exponentialDelay = baseDelayMs * Math.pow(2, retryCount)
	// 添加随机抖动（±25%），避免多个客户端同时重试
	const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1)
	// 限制最大延迟
	return Math.min(maxDelayMs, Math.max(baseDelayMs, exponentialDelay + jitter))
}

const androidSafeDisconnect = async (deviceId : string, forceRestart = false) => {
	console.log('[BLE][Android] 进行安全断连', deviceId, { forceRestart, wasConnected: blueConfig.isConnect })

	// 记录当前连接状态
	const wasConnected = blueConfig.isConnect
	// 立即标记为断开状态，防止重复触发
	blueConfig.isConnect = false
	blueConfig.lastDisconnectTs = Date.now()

	// 1. 先关闭特征值通知监听
	if (blueConfig.isListenCharacteristic && blueConfig.bleStaticWorkId && blueConfig.bleStaticNotifyId) {
		try {
			await new Promise<void>((resolve) => {
				uni.notifyBLECharacteristicValueChange({
					deviceId: deviceId,
					serviceId: blueConfig.bleStaticWorkId,
					characteristicId: blueConfig.bleStaticNotifyId,
					state: false,
					success: () => {
						console.log('[BLE][Android] 关闭特征值监听成功')
						resolve()
					},
					fail: (err) => {
						console.log('[BLE][Android] 关闭特征值监听失败(忽略)', err)
						resolve()
					}
				})
			})
		} catch (_) {}
		blueConfig.isListenCharacteristic = false
	}

// 【P1-5】事件去重机制（优化版）
// 只对特定事件类型去重，使用 LRU 缓存，缩短去重窗口
type EventCacheEntry = {
	lastEmitTime: number
	eventData: any
	prev: EventCacheEntry | null
	next: EventCacheEntry | null
}

// LRU 缓存配置
const EVENT_CACHE_MAX_SIZE = 20  // 最大缓存条目数
const EVENT_DEBOUNCE_MS = 150     // 去重时间窗口（毫秒），缩短到 150ms

// 需要去重的事件类型（白名单模式）
const DEDUP_EVENT_TYPES = new Set([
	'connect.connect',      // 连接发起
	'connect.connected',    // 连接成功
	'connect.disconnected', // 连接断开
	'error.10006',          // 连接错误
])

// LRU 缓存实现
let eventCacheHead: EventCacheEntry | null = null
let eventCacheTail: EventCacheEntry | null = null
let eventCacheSize = 0

// 从缓存中移除条目
const removeEventCacheEntry = (entry: EventCacheEntry) => {
	if (entry.prev) {
		entry.prev.next = entry.next
	} else {
		eventCacheHead = entry.next
	}
	if (entry.next) {
		entry.next.prev = entry.prev
	} else {
		eventCacheTail = entry.prev
	}
	eventCacheSize--
}

// 将条目移到缓存头部（最近使用）
const moveToEventCacheHead = (entry: EventCacheEntry) => {
	if (entry.prev === eventCacheHead && entry === eventCacheHead) return
	removeEventCacheEntry(entry)
	entry.prev = null
	entry.next = eventCacheHead
	if (eventCacheHead) {
		eventCacheHead.prev = entry
	}
	eventCacheHead = entry
	if (!eventCacheTail) {
		eventCacheTail = entry
	}
	eventCacheSize++
}

// 添加到缓存头部
const addToEventCacheHead = (eventType: string, eventData: any): EventCacheEntry => {
	const entry: EventCacheEntry = {
		lastEmitTime: Date.now(),
		eventData,
		prev: null,
		next: eventCacheHead
	}
	if (eventCacheHead) {
		eventCacheHead.prev = entry
	}
	eventCacheHead = entry
	if (!eventCacheTail) {
		eventCacheTail = entry
	}
	eventCacheSize++

	// 超过最大容量时移除尾部
	if (eventCacheSize > EVENT_CACHE_MAX_SIZE) {
		if (eventCacheTail) {
			removeEventCacheEntry(eventCacheTail)
		}
	}
	return entry
}

// 检查事件是否应该被去重
const shouldEmitEvent = (eventType: string, eventData: any): boolean => {
	// 只对白名单内的事件类型进行去重
	const shouldDedup = DEDUP_EVENT_TYPES.has(eventType) ||
	                  DEDUP_EVENT_TYPES.has(`${eventType}.${eventData?.code}`)
	if (!shouldDedup) {
		return true  // 不在白名单内，允许发送
	}

	const now = Date.now()
	let current = eventCacheHead

	// 查找匹配的缓存条目
	while (current) {
		// 清理过期的缓存条目
		if (now - current.lastEmitTime > EVENT_DEBOUNCE_MS) {
			const next = current.next
			removeEventCacheEntry(current)
			current = next
			continue
		}

		// 检查事件类型和数据是否相同
		if (current.eventData?.type === eventData?.type &&
		    current.eventData?.curd === eventData?.curd &&
		    JSON.stringify(current.eventData?.data) === JSON.stringify(eventData?.data)) {
			console.log(`[BLE] 事件被去重: ${eventType}, 距离上次发送: ${now - current.lastEmitTime}ms`)
			return false
		}

		current = current.next
	}

	// 添加到缓存
	addToEventCacheHead(eventType, eventData)
	return true
}

// 安全发送事件（带去重）
const safeEmitEvent = (eventType: string, eventData: any) => {
	if (shouldEmitEvent(eventType, eventData)) {
		uni.$emit('blue', eventData)
	}
}

	// 2. 等待一小段时间让系统处理
	await sleep(100)

	// 3. 关闭 BLE 连接（只调用一次，等待完成）
	console.log('[BLE][Android] 开始关闭设备连接')
	try {
		await blue.closeBLEConnection(deviceId)
		console.log('[BLE][Android] 关闭连接成功', deviceId)
	} catch (err : any) {
		// 10006 表示连接不存在，可以忽略
		if (err?.errCode !== 10006) {
			console.log('[BLE][Android] 关闭连接失败(忽略)', err)
		}
	}

	// 4. 等待一小段时间确保连接释放
	await sleep(150)

	// 5. 只在真正连接过或强制要求时才重启蓝牙适配器
	// 避免在未连接时也重启，导致扫描功能异常
	const shouldRestartAdapter = wasConnected || forceRestart
	console.log('[BLE][Android] 是否重启适配器:', { wasConnected, forceRestart, shouldRestartAdapter })

	if (!shouldRestartAdapter) {
		console.log('[BLE][Android] 跳过适配器重启（未真正连接过）')
		return
	}

	// 模拟蓝牙重启：关闭适配器再重新打开，彻底释放底层资源
	console.log('[BLE][Android] 开始模拟蓝牙重启')
	try {
		// 先停止搜索
		try {
			uni.stopBluetoothDevicesDiscovery({})
		} catch (_) {}
		blueConfig.isSearch = false

		// 关闭适配器
		await new Promise<void>((resolve) => {
			uni.closeBluetoothAdapter({
				success: () => {
					console.log('[BLE][Android] 适配器关闭成功')
					resolve()
				},
				fail: (err) => {
					console.log('[BLE][Android] 适配器关闭失败(忽略)', err)
					resolve()
				}
			})
		})
		blueConfig.isAdapter = false
		blueConfig.isOpen = false

		// 等待系统完全释放资源
		await sleep(500)

		// 重新打开适配器
		await new Promise<void>((resolve, reject) => {
			uni.openBluetoothAdapter({
				success: () => {
					console.log('[BLE][Android] 适配器重新打开成功')
					blueConfig.isAdapter = true
					blueConfig.isOpen = true
					resolve()
				},
				fail: (err) => {
					console.log('[BLE][Android] 适配器重新打开失败', err)
					blueConfig.isAdapter = false
					blueConfig.isOpen = false
					reject(err)
				}
			})
		})

		// 重新注册监听器
		if (!blueConfig.isListenAdapter) {
			openBluetoothAdapterStateChange()
		}
		if (!blueConfig.isListenConnect) {
			openBLEConnectionStateChange()
		}

		console.log('[BLE][Android] 蓝牙重启完成')
	} catch (err) {
		console.log('[BLE][Android] 蓝牙重启过程出错', err)
	}
}

// 【P0-3】状态同步机制
// 确保 blueConfig.isConnect 与状态机保持一致（以状态机为准）
const syncIsConnectFromStateMachine = () => {
	const connected = bleUnifiedState.isConnected()
	if (blueConfig.isConnect !== connected) {
		console.log(`[BLE][SYNC] 同步连接状态: blueConfig.isConnect=${blueConfig.isConnect} -> ${connected} (来自状态机)`)
		blueConfig.isConnect = connected
	}
	return connected
}

// 获取连接状态的统一入口（以状态机为准）
const getIsConnect = () => {
	return bleUnifiedState.isConnected()
}

let adapterOpening = false
let deviceFoundHandlerRegistered = false

// 重置设备发现监听器标志（用于停止并重新启动扫描时）
export const resetDeviceFoundHandlerFlag = () => {
	// 【修复】不调用 uni.offBluetoothDeviceFound()，只重置标志
	// uni-app 的监听器由系统管理，手动注销可能导致问题
	// 下次 startBluetoothDevicesDiscovery 会重新注册监听器
	deviceFoundHandlerRegistered = false
	console.log('[BLE][SCAN] deviceFoundHandler flag reset (listener will re-register on next scan)')
}





// 保留监听器的稳定引用，确保能够精确解绑，避免重复触发
let adapterStateChangeHandler : ((res : UniApp.OnBluetoothAdapterStateChangeResult) => void) | null = null
let bleConnectionStateChangeHandler : ((res : any) => void) | null = null

//监听低功耗蓝牙状态变化（确保只注册一次且可精确解绑）
const openBluetoothAdapterStateChange = () => {
	// 如已有旧的回调引用，先解绑，避免重复触发
	// if (adapterStateChangeHandler) {
	// 	// 根据 UniApp 类型定义，offBluetoothAdapterStateChange 不接收回调参数；统一使用无参版本避免类型错误
	// 	try { uni.offBluetoothAdapterStateChange() } catch (_) { }
	// 	adapterStateChangeHandler = null
	// }
	// blueConfig.isListenAdapter = true
	adapterStateChangeHandler = (res : UniApp.OnBluetoothAdapterStateChangeResult) => {
		console.log("[BLE][STATE] adapter change raw", JSON.stringify(res))
		// console.log("监听低功耗蓝牙状态变化", res.available, res.discovering, blueConfig.isAdapter)
		// 适配器打开		
		if (res.available && !res.discovering && !blueConfig.isAdapter) {
			blueConfig.isOpen = true
			console.log("打开蓝牙适配器")
			openBluetoothAdapter()
			uni.$emit("blue", {
				type: "state",
				curd: "open",
				msg: "手机蓝牙打开",
				time: tools.timestampToDates(new Date().getTime())
			})
		}

		// 蓝牙关闭
		if (!res.available) {
			console.log("蓝牙关闭" + (res))
			blueConfig.isOpen = false
			// 同时关闭适配器
			if (blueConfig.isAdapter) {
				closeBluetoothAdapter()
			}

			uni.$emit("blue", {
				type: "state",
				curd: "close",
				msg: "手机蓝牙关闭",
				time: tools.timestampToDates(new Date().getTime())
			})

			console.log("监听低功耗蓝牙状态变化,手机蓝牙未打开", blueConfig.showModal)
			if ((blueConfig.isCheckBleToothAuth == false && blueConfig.isOutSideClickCancel == false) || (blueConfig.isCheckBleToothAuth == true && blueConfig.isOutSideClickCancel == false) && blueConfig.showModal == false) {
				uni.showModal({
					title: "温馨提示",
					content: "当前手机未开启蓝牙，是否前往开启？(备注:取消后将无法使用该功能，需打开蓝牙后重启小程序)",
					confirmText: "去开启",
					cancelText: "取消",
					success: ({ confirm, cancel }) => {
						if (confirm) {
							uni.openSystemBluetoothSetting({
								success(res) {
									console.log(res)
								}
							})
						}
						if (cancel) {
							uni.$emit("blue", {
								type: "adapter",
								curd: "open",
								msg: "fail",
								time: tools.timestampToDates(new Date().getTime())
							})
						}
					}
				})
				blueConfig.showModal = true
			}
		}


		// 适配器打开并且处于搜索状态
		if (res.available && res.discovering) {
			console.log("适配器打开并且处于搜索状态" + (res))
			blueConfig.isSearch = true
			uni.$emit("blue", {
				type: "search",
				curd: "start",
				msg: "低功耗蓝牙开始搜索",
				time: tools.timestampToDates(new Date().getTime())
			})
		}

		// 适配器打开并且处于停止搜索状态
		if (!res.discovering && blueConfig.isAdapter && blueConfig.isSearch && !blueConfig.isAutoConnectScanning) {
			console.log("适配器打开并且处于停止搜索状态", res)
			blueConfig.isSearch = false
			uni.$emit("blue", {
				type: "search",
				curd: "end",
				msg: "低功耗蓝牙结束搜索",
				time: tools.timestampToDates(new Date().getTime())
			})
		}
	}
	
	if ( blueConfig.isListenAdapter ==false )
	{
		blueConfig.isListenAdapter = true
		uni.onBluetoothAdapterStateChange(adapterStateChangeHandler)
	}
}


// 获取地理位置信息
const getLocation = () => {
	uni.getLocation({
		type: 'wgs84',
		success: (res) => {
			blueConfig.longitude = res.longitude
			blueConfig.latitude = res.latitude
		}
	})
}
type AuthSettingMap = Record<string, boolean>;

const isFunction = (value : unknown) : value is Function => typeof value === "function";

const openSettingCompat = (callback ?: (authSetting ?: AuthSettingMap) => void) => {
	if (isFunction(uni.openSetting)) {
		uni.openSetting({
			success(res) {
				// 统一转换为 AuthSettingMap，避免类型不匹配
				const auth = (res?.authSetting || {}) as AuthSettingMap
				callback && callback(auth);
			},
			fail() {
				callback && callback();
			}
		});
		return;
	}
	const openAppAuthorizeSetting = (uni as any).openAppAuthorizeSetting as ((options : UniNamespace.CallBackOptions) => void) | undefined;
	if (isFunction(openAppAuthorizeSetting)) {
		openAppAuthorizeSetting({
			success() {
				callback && callback();
			},
			fail() {
				callback && callback();
			}
		});
		return;
	}
	callback && callback();
};

const mapAppAuthorizeSetting = (setting ?: UniNamespace.GetAppAuthorizeSettingResult | null) : AuthSettingMap => {
	console.log("离谱")
	const authSetting : AuthSettingMap = {};
	if (!setting) {
		return authSetting;
	}
	if (typeof setting.locationAuthorized === "string") {//获取定位判断是不是成功
		authSetting["scope.userLocation"] = setting.locationAuthorized === "authorized";
	}
	if (typeof setting.bluetoothAuthorized === "string") {//获取蓝牙开关判断是不是成功
		authSetting["scope.bluetooth"] = setting.bluetoothAuthorized === "authorized";
	}
	return authSetting;
};

const authListBlueCurd = (authSetting : AuthSettingMap) => {
	if (authSetting['scope.bluetooth']) {
		console.log(" authSetting['scope.bluetooth'] ")
		blueConfig.isAuthBlue = true
		// 判断用户已授权蓝牙权限
		uni.$emit("blue", {
			type: "auth",
			curd: "success",
			msg: "用户已经授权蓝牙权限使用",
			time: tools.timestampToDates(new Date().getTime())
		})
		console.log(" authListBlueCurd 不执行？？？ ")
	} else {
		console.log(" scope.bluetooth not ")
		const emitDenied = () => {
			blueConfig.isAuthBlue = false
			uni.$emit("blue", {
				type: "error",
				code: "10098",
				err: "error",
				msg: "用户拒绝了蓝牙权限授权",
				time: tools.timestampToDates(new Date().getTime())
			})
		};
		if (isFunction(uni.authorize)) {
			uni.authorize({
				scope: 'scope.bluetooth',
				success() {
					blueConfig.isAuthBlue = true
					authSetting['scope.bluetooth'] = true
					uni.$emit("blue", {
						type: "auth",
						curd: "success",
						msg: "用户已经授权蓝牙权限使用",
						time: tools.timestampToDates(new Date().getTime())
					})
				},
				fail() {
					blueConfig.isAuthBlue = false
					uni.showModal({
						title: "温馨提示",
						content: "当前手机未授予蓝牙权限！",
						confirmText: "前往授权",
						cancelText: "取消",
						success: ({ confirm }) => {
							if (confirm) {
								openSettingCompat(() => {
									checkBlueAuth()
								})
							} else {
								emitDenied()
							}
						},
						fail: emitDenied
					})
				}
			});
		} else {
			blueConfig.isAuthBlue = false
			uni.showModal({
				title: "温馨提示",
				content: "当前手机未授予蓝牙权限！",
				confirmText: "前往授权",
				cancelText: "取消",
				success: ({ confirm }) => {
					if (confirm) {
						openSettingCompat(() => {
							checkBlueAuth()
						})
					} else {
						emitDenied()
					}
				},
				fail: emitDenied
			})
		}
	}
}

//判断用户是否授权蓝牙权限
const checkBlueAuth = () => {
	// 启用蓝牙权限检查
	blueConfig.openBlePermission = true
	const emitLocationSuccess = () => {
		// 【改进】授权成功，清除用户拒绝/跳过记录
		try { saveLocationAuthChoice('authorized') } catch (_) {}
		uni.$emit("blue", {
			type: "local",
			curd: "success",
			msg: "已授权定位权限",
			time: tools.timestampToDates(new Date().getTime())
		})
	}

	const emitLocationDenied = () => {
		// 【改进】记录用户选择"拒绝"
		saveLocationAuthChoice('denied')
		console.log("未授权定位权限")
		uni.$emit("blue", {
			type: "error",
			code: "10099",
			err: "error",
			msg: "未授权定位权限",
			time: tools.timestampToDates(new Date().getTime())
		})
	}

	const handleLocationAuthorized = (authSetting : AuthSettingMap) => {
		blueConfig.isAuthLocalMap = true
		getLocation()
		emitLocationSuccess()
		if (blueConfig.openBlePermission === true) {
			console.log("authListBlueCurd")
			authListBlueCurd(authSetting)
		}
	}

// 定位权限用户选择记录的存储键
const LOCATION_AUTH_CHOICES_KEY = 'LOCATION_AUTH_CHOICES'

// 获取定位权限用户选择记录
const getLocationAuthChoices = () => {
	try {
		const choices = uni.getStorageSync(LOCATION_AUTH_CHOICES_KEY)
		return choices || { deniedAt: 0, skippedAt: 0 }
	} catch (_) {
		return { deniedAt: 0, skippedAt: 0 }
	}
}

// 保存定位权限用户选择记录
const saveLocationAuthChoice = (choice: 'denied' | 'skipped' | 'authorized') => {
	try {
		const choices = getLocationAuthChoices()
		const now = Date.now()
		if (choice === 'denied') {
			choices.deniedAt = now
		} else if (choice === 'skipped') {
			choices.skippedAt = now
		} else {
			// 授权成功，清除记录
			choices.deniedAt = 0
			choices.skippedAt = 0
		}
		uni.setStorageSync(LOCATION_AUTH_CHOICES_KEY, choices)
	} catch (_) {}
}

const showLocationDeniedModal = () => {
	const now = Date.now()
	if (blueConfig.locationPromptShowing) {
		return
	}

	// 【改进1】延长冷却时间：从8秒改为5分钟
	const COOLDOWN_TIME = 5 * 60 * 1000  // 5分钟
	if (blueConfig.lastLocationPromptTs && now - blueConfig.lastLocationPromptTs < COOLDOWN_TIME) {
		console.log('[BLE][AUTH] 定位权限提示冷却中，跳过')
		return
	}

	// 【改进2】检查用户是否选择"不再提示"
	const choices = getLocationAuthChoices()
	const DENIED_COOLDOWN = 24 * 60 * 60 * 1000  // 拒绝后24小时内不再提示
	const SKIPPED_COOLDOWN = 2 * 60 * 60 * 1000   // 跳过后2小时内不再提示

	if (choices.deniedAt && now - choices.deniedAt < DENIED_COOLDOWN) {
		console.log('[BLE][AUTH] 用户已拒绝定位权限，24小时内不再提示')
		return
	}
	if (choices.skippedAt && now - choices.skippedAt < SKIPPED_COOLDOWN) {
		console.log('[BLE][AUTH] 用户已跳过定位权限，2小时内不再提示')
		return
	}

	blueConfig.locationPromptShowing = true

	// 【改进3】改进提示文案，更友好地解释为什么需要定位权限
	uni.showModal({
		title: "需要定位权限",
		content: "扫描蓝牙设备需要开启定位服务。\n\n我们仅使用定位来发现附近设备，不会收集您的位置信息。",
		confirmText: "去授权",
		cancelText: "跳过",
		success: ({ confirm }) => {
			blueConfig.locationPromptShowing = false
			if (confirm) {
				openSettingCompat(() => {
					checkBlueAuth()
				})
			} else {
				// 记录用户选择"跳过"
				saveLocationAuthChoice('skipped')
				blueConfig.isAuthLocalMap = false
				emitLocationDenied()
			}
			blueConfig.lastLocationPromptTs = Date.now()
		},
		fail() {
			blueConfig.locationPromptShowing = false
			blueConfig.lastLocationPromptTs = Date.now()
		}
	})
}

	const requestLocationAuthorization = (authSetting : AuthSettingMap) => {
		if (!isFunction(uni.authorize)) {
			showLocationDeniedModal()
			return
		}
		uni.authorize({
			scope: 'scope.userLocation',
			success() {
				blueConfig.isAuthLocalMap = true
				authSetting['scope.userLocation'] = true
				getLocation()
				emitLocationSuccess()
				if (blueConfig.openBlePermission === true) {
					authListBlueCurd(authSetting)
				}
			},
			fail() {
				blueConfig.isAuthLocalMap = false
				showLocationDeniedModal()
			}
		});
	}


	const handleAuthSetting = (authSetting : AuthSettingMap) => {
		if (authSetting['scope.userLocation']) {
			handleLocationAuthorized(authSetting)
		} else if (blueConfig.isAuthLocalMap === false) {
			requestLocationAuthorization(authSetting)
		}
	}

	const fallbackRequest = () => {
		uni.getLocation({
			type: 'wgs84',
			success(res) {
				console.log("用户已经授权蓝牙权限使用")
				blueConfig.longitude = res.longitude
				blueConfig.latitude = res.latitude
				blueConfig.isAuthLocalMap = true
				emitLocationSuccess()
				if (blueConfig.openBlePermission === true) {
					blueConfig.isAuthBlue = true
					uni.$emit("blue", {
						type: "auth",
						curd: "success",
						msg: "用户已经授权蓝牙权限使用",
						time: tools.timestampToDates(new Date().getTime())
					})
				}
			},
			fail() {
				showLocationDeniedModal()
			}
		})
	}
	// console.log("获取授权信息")



	//plus.os.name
	// console.log(plus.os.name)
	// 检验 API 是否存在
	// console.log("getAppAuthorizeSetting API:", typeof uni.getAppAuthorizeSetting);
	// console.log(typeof uni.getAppAuthorizeSetting);
	// debugger;
	if (isFunction(uni.getSetting)) {
		// 小程序走的本地校验
		console.log("if (isFunction(uni.getSetting)) {")
		uni.getSetting({
			success(res) {
				// 显式断言为 AuthSettingMap，修正 {} 到索引签名的类型不兼容
				const auth = (res?.authSetting || {}) as AuthSettingMap
				handleAuthSetting(auth)
			},
			fail: fallbackRequest
		});
	} else if (isFunction((uni as any).getAppAuthorizeSetting)) {
		// (uni as any).getAppAuthorizeSetting({
		// 	success(res: UniNamespace.GetAppAuthorizeSettingResult) {
		// 		const authSetting = mapAppAuthorizeSetting(res)
		// 		console.log("权限获取成功")
		// 		if (authSetting["scope.userLocation"] === true) {
		// 			handleLocationAuthorized(authSetting)
		// 		} else if (blueConfig.isAuthLocalMap === false) {
		// 			requestLocationAuthorization(authSetting)
		// 		}
		// 	},
		// 	// fail:fallbackRequest
		// 	fail(error: any) {
		// 		console.error("获取权限失败:", error)
		// 		console.log("获取权限失败")
		// 		fallbackRequest()
		// 	}
		// })


		const appAuthorizeSetting = uni.getAppAuthorizeSetting()
		const authSetting : AuthSettingMap = {};
		if (appAuthorizeSetting.locationAuthorized == "authorized") {
			authSetting["scope.userLocation"] = true;
			authSetting["scope.bluetooth"] = true;
			handleLocationAuthorized(authSetting)
			console.log("成功 ")
		}
		else {
			console.log("失败")
			authSetting["scope.userLocation"] = false;
			authSetting["scope.bluetooth"] = false;
			requestLocationAuthorization(authSetting)
		}




	} else {
		console.log("？？？失败？？？")
		fallbackRequest()
	}
}

// 打开蓝牙适配器
const openBluetoothAdapter = () => {

	console.log("打开适配器这边的问题", blueConfig.isAuthBlue, blueConfig.isAuthLocalMap)

	if (blueConfig.isAdapter) {
		console.log("蓝牙适配器已打开，跳过重复调用")
		return
	}

	if (adapterOpening) {
		console.log("蓝牙适配器正在打开中，跳过重复调用")
		return
	}

	if (blueConfig.isAuthBlue && blueConfig.isAuthLocalMap) {
		adapterOpening = true
		// 已经授权蓝牙权限和定位权限,才能进行蓝牙操作
		blue.openBluetoothAdapter().then(_res => {
			blueConfig.isAdapter = true
			// 状态机：转换到空闲状态
			bleUnifiedState.transitionTo(
				BleState.IDLE,
				ADAPTER_OPENED
			)

			adapterOpening = false
			if (!blueConfig.isListenAdapter) {
				blueConfig.isListenAdapter = true
				openBluetoothAdapterStateChange()
			}
			console.log("打开蓝牙适配器成功!")
			uni.$emit("blue", {
				type: "adapter",
				curd: "open",
				msg: "ok",
				time: tools.timestampToDates(new Date().getTime())
			})
		}).catch(err => {
			adapterOpening = false

			console.log("打开适配器这边出错了", err)

			if (err.errCode == 10001) {
				// 错误码10001不一定表示蓝牙没开启，可能只是暂时不可用
				// 检查真实的适配器状态，避免误判
				uni.getBluetoothAdapterState({
					success: (adapterState) => {
						if (adapterState.available) {
							// 适配器实际可用，可能只是初始化延迟，重试一次
							console.log('[BLE][ADAPTER] 适配器实际可用，重试打开')
							setTimeout(() => openBluetoothAdapter(), 200)
						} else {
							// 适配器确实不可用，显示提示
							if ((blueConfig.isCheckBleToothAuth == false && blueConfig.isOutSideClickCancel == false) || (blueConfig.isCheckBleToothAuth == true && blueConfig.isOutSideClickCancel == false) && blueConfig.showModal == false) {
								uni.showModal({
									title: "温馨提示",
									content: "当前手机未开启蓝牙，是否前往开启？(备注:取消后将无法使用该功能，需打开蓝牙后重启小程序)",
									confirmText: "去开启",
									cancelText: "取消",
									success: ({ confirm, cancel }) => {
										if (confirm) {
											uni.openSystemBluetoothSetting({
												success(res) {
													console.log(res)
												}
											})
										}
										if (cancel) {
											uni.$emit("blue", {
												type: "adapter",
												curd: "open",
												msg: "fail",
												time: tools.timestampToDates(new Date().getTime())
											})
										}
									}
								})
								blueConfig.showModal = true
							}
						}
					},
					fail: () => {
						// 无法获取适配器状态，延迟重试
						console.log('[BLE][ADAPTER] 无法获取适配器状态，延迟重试')
						setTimeout(() => {
							if (!blueConfig.isAdapter) {
								openBluetoothAdapter()
							}
						}, 500)
					}
				})
			}
			uni.$emit("blue", {
				type: "error",
				code: "10001",
				err: err,
				msg: "开启蓝牙适配器出错了",
				time: tools.timestampToDates(new Date().getTime())
			})
			blueConfig.isAdapter = false
		})
	}
};

// 关闭蓝牙适配器
const closeBluetoothAdapter = () => {
	console.log("关闭蓝牙适配器")
	stopBleHeartbeat('close_bluetooth_adapter')
	// 【P0-3】使用状态机检查连接状态
	if (bleUnifiedState.isConnected()) {
		//有蓝牙连接一起关闭
		console.log("这里断连GGG")
		closeBLEConnection(blueConfig.connectDeviceAddress)
	}
	// if(blueConfig.isListenAdapter){
	//     offBluetoothAdapterStateChange()
	// }
	return blue.closeBluetoothAdapter().then(res => {
		blueConfig.isAdapter = false
		blueConfig.isOpen = false
		blueConfig.isSearch = false
		// 【关键修复】关闭适配器会清除所有监听器，需要重置标志以便重新注册
		deviceFoundHandlerRegistered = false
		uni.$emit("blue", {
			type: "adapter",
			curd: "close",
			msg: "ok",
			time: tools.timestampToDates(new Date().getTime())
		})
		return true
	}).catch(err => {
		// 避免适配器状态残留导致后续无法重新打开
		blueConfig.isAdapter = false
		blueConfig.isOpen = false
		blueConfig.isSearch = false
		// 【关键修复】关闭失败时也要重置监听器标志
		deviceFoundHandlerRegistered = false
		uni.$emit("blue", {
			type: "error",
			code: "10002",
			err: err,
			msg: "关闭蓝牙适配器出错了",
			time: tools.timestampToDates(new Date().getTime())
		})
		return false
	})
}

// 关闭旧连接并重启新的连接
const reStartBlueConnection = (deviceId : string) => {
	console.log("关闭旧连接并重启新的连接")
	blue.closeBLEConnection(blueConfig.connectDeviceAddress).then(_res1 => {
		console.log("关闭就链接", _res1)
		// 【P0-3】从状态机同步连接状态
		syncIsConnectFromStateMachine()
		setTimeout(() => {
			createBLEConnection(deviceId)
		}, 500)
	}).catch((err) => {
		console.log("为什么写蓝牙丢", err.errCode)
		if (err.errCode == 10006) {
			blue.closeBluetoothAdapter().then(_res2 => {
				blueConfig.isAdapter = false
				blue.openBluetoothAdapter().then(_res3 => {
					blueConfig.isAdapter = true
					setTimeout(() => {
						createBLEConnection(deviceId)
					}, 500)
				})
			})
		}
	})
}


//关闭监听蓝牙低功耗蓝牙状态变化
const offBluetoothAdapterStateChange = () => {
	blueConfig.isListenAdapter = false
	if (adapterStateChangeHandler) {
		// 统一使用无参版本的 offBluetoothAdapterStateChange，避免"应有 0 个参数，但获得 1 个"的类型错误
		try { uni.offBluetoothAdapterStateChange() } catch (_) { }
		adapterStateChangeHandler = null
	} else {
		try { uni.offBluetoothAdapterStateChange() } catch (_) { }
	}
}

// 【P0 修复】扫描配置对象（独立于 blueConfig，避免不同扫描之间互相覆盖）
type ScanConfig = {
	mode: number
	scanTimeOut: number
	deviceNames: string[]
	isFilter: boolean
	isAutoConnect: boolean  // 标记是否为自动连接扫描
}

let currentScanConfig: ScanConfig = {
	mode: 1,
	scanTimeOut: 0,
	deviceNames: ["YK+"],
	isFilter: true,
	isAutoConnect: false
}

// 设置蓝牙扫描配置
const setScanDevicesConfigs = (config : any = null) => {
	console.log("[BLE][SCAN] 设置蓝牙扫描配置", config)
	// 【P0 修复】更新独立的配置对象，而不是直接修改 blueConfig
	currentScanConfig.mode = (config.mode == 2 ? config.mode = 2 : 1);
	currentScanConfig.scanTimeOut = config.scanTimeOut ? config.scanTimeOut : 0;
	currentScanConfig.deviceNames = config.deviceNames ? config.deviceNames : ["YK+"];
	currentScanConfig.isFilter = config.isFilter ? config.isFilter : true;
	// 【P0 修复】标记是否为自动连接扫描
	currentScanConfig.isAutoConnect = config.isAutoConnect || false;

	// 兼容旧代码：同时更新 blueConfig（但优先使用 currentScanConfig）
	blueConfig.mode = currentScanConfig.mode
	blueConfig.scanTimeOut = currentScanConfig.scanTimeOut
	blueConfig.deviceNames = currentScanConfig.deviceNames
	blueConfig.isFilter = currentScanConfig.isFilter

	console.log("[BLE][SCAN] 当前扫描配置 - deviceNames:", currentScanConfig.deviceNames, "isAutoConnect:", currentScanConfig.isAutoConnect)
}




//打开蓝牙扫描
const startBluetoothDevicesDiscovery = () => {
	// 状态机：转换到扫描中状态
	bleUnifiedState.transitionTo(
		BleState.SCANNING,
		USER_SCAN_START
	)

	//开始扫描蓝牙设备
	console.log('[BLE][SCAN] startBluetoothDevicesDiscovery called')
	console.log('[BLE][SCAN] 当前扫描配置 - deviceNames:', blueConfig.deviceNames, 'isFilter:', blueConfig.isFilter, 'isSearch:', blueConfig.isSearch)

	// 【Ralph Loop #2】使用 scanManager 检查扫描状态（同步）
	if (scanManager.isScanning) {
		console.log('[BLE][SCAN] 蓝牙已在搜索中，跳过重复调用 startBluetoothDevicesDiscovery')
		return
	}

	// BluetoothAdapter bluetoothAdapter = BluetoothAdapter.getDefaultAdapter();
	// if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) {
	//     // 处理蓝牙不可用的情况
	// }
	// onBlueToothDeviceFound 
	// 注册设备发现监听事件
	// 注册设备发现监听事件（仅注册一次，防止重复触发）
	if (!deviceFoundHandlerRegistered) {
		console.log('[BLE][SCAN] 注册 onBluetoothDeviceFound 监听器')
		uni.onBluetoothDeviceFound((res : UniApp.OnBluetoothDeviceFoundResult) => {
			try {
				res.devices.forEach((device) => {
					const deviceName = device.localName || device.name
					const devNameStr = String(deviceName || '').toLowerCase()

					// 【P0 修复】设备名称过滤逻辑 - 使用独立的 currentScanConfig
					// 1. 如果是自动连接扫描，使用自动连接的设备名称过滤规则
					// 2. 否则使用当前扫描配置的过滤规则
					let shouldAccept = false
					if (currentScanConfig.isAutoConnect && currentScanConfig.deviceNames.length > 0) {
						// 自动连接扫描：使用配置的设备名称模式
						shouldAccept = currentScanConfig.deviceNames.some((pattern : any) => {
							const patternStr = String(pattern || '').toLowerCase()
							return patternStr && devNameStr.startsWith(patternStr)
						})
					} else if (currentScanConfig.deviceNames.length > 0) {
						// 其他扫描：使用配置的过滤规则
						shouldAccept = currentScanConfig.deviceNames.some((pattern : any) => {
							const patternStr = String(pattern || '').toLowerCase()
							return patternStr && devNameStr.startsWith(patternStr)
						})
					} else {
						// 没有过滤规则，接受所有设备
						shouldAccept = true
					}

					if (!shouldAccept) {
						return  // 不匹配过滤规则，跳过此设备（静默跳过，不打印日志）
					}

					// 只打印匹配的设备
					console.log('[BLE][SCAN] ✅ 发现目标设备:', deviceName, 'deviceId:', device.deviceId)
					console.log(device, 'device')
					console.log('>>> 找到目标设备: ' + deviceName)
					console.log('>>> 设备ID: ' + device.deviceId)
					const _uuid0 = Array.isArray(device.advertisServiceUUIDs) ? device.advertisServiceUUIDs[0] : ''
					console.log('>>> advertisServiceUUIDsID: ' + _uuid0)
					console.log('>>> advertisData: ' + device.advertisData)
					console.log('>>> serviceData: ' + device.serviceData)
					const result : any[] = []
					result[0] = deviceName
					result[1] = device.deviceId
					result[2] = _uuid0
					result[3] = device.advertisData
				result[4] = device.serviceData
				// 广播设备发现事件
				uni.$emit("blue", {
					type: "findDevice",
					curd: "success",
					msg: "发现蓝牙设备",
					data: result,
					time: tools.timestampToDates(new Date().getTime())
				})
			})
			} catch (error) {
				console.error('处理蓝牙设备发现时出错:' + error);
			}
		})
		deviceFoundHandlerRegistered = true
	} else {
		console.log('[BLE][SCAN] onBluetoothDeviceFound 监听器已存在，跳过注册')
	}



	// 开始搜索蓝牙设备
	// 【Ralph Loop #2】立即更新扫描状态（同步），不依赖异步回调
	const scanMode = blueConfig.isAutoConnectScanning ? ScanMode.AUTO : ScanMode.MANUAL
	scanManager.start({
		mode: scanMode,
		timeout: blueConfig.scanTimeOut || 15000,
		deviceNames: blueConfig.deviceNames || []
	})

	// 调用底层 API 启动扫描（异步，但不影响状态）
	uni.startBluetoothDevicesDiscovery({
		allowDuplicatesKey: false,
		success: () => {
			// 【Ralph Loop #2】状态已同步更新，这里只记录日志
			console.log('[BLE][SCAN] ✅ uni.startBluetoothDevicesDiscovery 成功');
			// resolve();
		},
		fail: (err) => {
			// 【Ralph Loop #2】失败时也要清理扫描状态
			scanManager.stop('start-failed')
			console.error('[BLE][SCAN] ❌ uni.startBluetoothDevicesDiscovery 失败:' + err);
			console.log(err)
			// reject(err);
		}
	});



}

// 获取整个蓝牙整个活动期间搜索到的设备
const getBlueDevices = () => {
	console.log("getBlueDevices")
	blue.getBluetoothDevices().then((res : any) => {
		if (blueConfig.isFilter) {
			//开启了规则过滤
			let devices = res.devices as any[];
			let result : any[] = []
			if (blueConfig.deviceNames.length > 0) {
				// 需求：列表中只展示以指定前缀开头的设备（例如 hx-a）
				// 改为"前缀匹配 + 忽略大小写"，并且忽略空字符串过滤项
				blueConfig.deviceNames.map((pattern : any) => {
					const patLower = String(pattern ?? '').trim().toLowerCase()
					if (!patLower) {
						// 跳过空的过滤关键字，避免把所有设备误判为命中
						return
					}
					devices.map((dev : any) => {
						const devName = String(dev?.localName || dev?.name || "").trim()
						const nameLower = devName.toLowerCase()
						if (devName && typeof pattern === 'string' && nameLower.startsWith(patLower)) {
							result.push(dev)
						}
					})
				})

				// 保持持续扫描：不在此处根据 scanTimeOut==0 自动停止扫描，
				// 由页面层（如 device/index.vue 的 startScan 定时器）统一控制扫描周期。

				uni.$emit("blue", {
					type: "devices",
					curd: "search",
					msg: "获取蓝牙设备",
					data: result,
					time: tools.timestampToDates(new Date().getTime())
				})
			}
		} else {
			uni.$emit("blue", {
				type: "devices",
				curd: "search",
				msg: "获取蓝牙设备",
				data: res,
				time: tools.timestampToDates(new Date().getTime())
			})
		}
	})
}

//关闭蓝牙扫描
const stopBluetoothDevicesDiscovery = () => {
	// 【P0 修复】停止扫描时，如果正在连接，不要转到 IDLE（避免非法状态转换）
	// 只有在 SCANNING 状态时才转到 IDLE，CONNECTING 状态保持不变
	const currentState = bleUnifiedState.currentState
	if (currentState === BleState.SCANNING) {
		bleUnifiedState.transitionTo(
			BleState.IDLE,
			USER_SCAN_STOP
		)
	} else if (currentState !== BleState.CONNECTING) {
		// 如果不是 SCANNING 也不是 CONNECTING，才转到 IDLE
		bleUnifiedState.transitionTo(
			BleState.IDLE,
			USER_SCAN_STOP
		)
	} else {
		console.log('[BLE][SCAN] 停止扫描，但保持 CONNECTING 状态')
	}

	// 【Ralph Loop #2】使用 scanManager 检查和停止扫描（同步）
	if (scanManager.isScanning) {
		// 立即更新扫描状态（同步，不依赖异步回调）
		scanManager.stop('user-request')

		// 调用底层 API 停止扫描（异步，但不影响状态）
		blue.stopBluetoothDevicesDiscovery()
			.then(() => {
				// 【Ralph Loop #2】状态已同步更新，这里只处理副作用
				// 【修复】停止扫描后重置设备发现监听器标志，确保重新启动时能重新注册
				deviceFoundHandlerRegistered = false
				console.log('[BLE][SCAN] 停止扫描，重置 deviceFoundHandlerRegistered 标志')
				uni.$emit("blue", {
					type: "search",
					curd: "end",
					msg: "蓝牙搜索已停止",
					time: tools.timestampToDates(new Date().getTime())
				})
			})
			.catch(err => {
				// 停止失败时也要重置标志
				deviceFoundHandlerRegistered = false
				uni.$emit("blue", {
					type: "error",
					code: "10004",
					err: err,
					msg: "蓝牙结束搜索出错了",
					time: tools.timestampToDates(new Date().getTime())
				})
			})
	}
}

// 定义设备发现回调函数



//搜索并连接设备（避免重复注册设备发现回调，改用设备列表查询）
const searchBlueAndConnect = (name : string = "", delay : number = 2000) => {
	console.log("搜索并连接设备")
	const filters : any[] = (name && name.length > 0) ? [name] : blueConfig.deviceNames

	// 若当前未在扫描，则先启动扫描（统一走封装，避免重复注册回调）
	if (!blueConfig.isSearch) {
		try { startBluetoothDevicesDiscovery() } catch (e) { console.log('[BLE][SCAN] start discovery in searchBlueAndConnect error', e) }
	}

	setTimeout(() => {
		// 【P0-3】使用状态机检查连接状态
		if (bleUnifiedState.isConnected()) {
			console.log('[BLE] 已存在连接，跳过本次搜索连接')
			return
		}
		// 查询当前已发现设备列表，按名称或服务UUID匹配
		blue.getBluetoothDevices().then((res : any) => {
			const devices : any[] = Array.isArray(res?.devices) ? res.devices : []
			let target : any = null
			devices.forEach((dev : any) => {
				const devName = String(dev?.localName || dev?.name || '').trim()
				const nameLower = devName.toLowerCase()
				const matchedByName = Array.isArray(filters) && filters.some((pattern : any) => {
					const pat = typeof pattern === 'string' ? pattern : ''
					const patLower = pat.toLowerCase()
					return patLower && nameLower.includes(patLower)
				})
				let matched = matchedByName
				if (!matched && Array.isArray(dev?.advertisServiceUUIDs) && dev.advertisServiceUUIDs.length > 0 && blueConfig.bleStaticWorkId) {
					const targetUUID = String(blueConfig.bleStaticWorkId).toUpperCase()
					matched = dev.advertisServiceUUIDs.some((u : any) => String(u).toUpperCase() === targetUUID)
				}
				if (matched) {
					target = dev
				}
			})
			if (target && !blueConfig.isConnect) {
				const devName = String(target?.localName || target?.name || '').trim()
				const targetId = String(target?.deviceId || '').trim()
				// 【P0 修复】使用 DeviceNameManager 设置设备名称（优先级保护）
				// 只有在 DeviceNameManager 接受设置后才更新 blueConfig.deviceName
				const resolvedName = devName || targetId
				if (setResolveDeviceName(resolvedName, 'bluetoothCurd.getBlueDevices.listQuery')) {
					blueConfig.deviceName = resolvedName
				}
				blueConfig.RSSI = (typeof target?.RSSI === 'number') ? target.RSSI : blueConfig.RSSI
				console.log('[BLE] 命中设备（列表查询）：', target)
				// 同步更新存储（确保页面层能正确读取设备信息）
				if (typeof uni !== 'undefined' && devName) {
					try {
						const lastDevice = { id: targetId, name: devName }
						uni.setStorageSync('LAST_BLE_DEVICE', lastDevice)
						// 注意：这里不更新 ACTIVE_DEVICE_FOR_TODAY，因为连接还未成功
						// 连接成功后由页面层更新 ACTIVE_DEVICE_FOR_TODAY
					} catch (e) {
						console.log('[BLE] update LAST_BLE_DEVICE failed', e)
					}
				}
				createBLEConnection(target.deviceId)
			} else {
				console.log('[BLE] 未命中目标设备或已连接，跳过连接')
			}
		}).catch((err : any) => {
			console.log('[BLE] 查询设备列表失败', err)
		})
		// 保持扫描不中断
		if (blueConfig.isSearch) {
			console.log('持续扫描中（不再主动停止）')
		}
	}, delay)
}


const clearConnectRetryTimer = () => {
	if (blueConfig.connectRetryTimer) {
		try { clearTimeout(blueConfig.connectRetryTimer) } catch (_) { }
		blueConfig.connectRetryTimer = 0
	}
}

// 安排一次 createBLEConnection 调用（限制最大重试次数）
// maxAttemptsOverride: 可选，覆盖默认的最大重试次数（用于自动重连场景）
const scheduleCreateWithLimit = (deviceId : string, delay : number = 500, maxAttemptsOverride : number | undefined = undefined) => {
	const targetId = String(deviceId || '').trim()
	if (!targetId) return
	// 【P0-3】使用状态机检查连接状态
	if (bleUnifiedState.isConnected()) {
		clearConnectRetryTimer()
		blueConfig.connectRetryCount = 0
		blueConfig.connectRetryWindowStart = 0
		blueConfig.connectRetryTargetId = ''
		blueConfig.connectRetryBypassLimit = false
		return
	}
	const currentTarget = String(blueConfig.connectRetryTargetId || '').trim().toLowerCase()
	const nextTarget = targetId.toLowerCase()
	if (blueConfig.connectRetryTimer) {
		if (currentTarget === nextTarget) {
			console.log('[BLE] 重连任务已在排队，跳过重复调度', targetId)
			return
		}
		clearConnectRetryTimer()
	}
	const now = Date.now()
	if (currentTarget !== nextTarget) {
		blueConfig.connectRetryCount = 0
	}
	// 检查是否超过最大重试次数（手动重连时可绕过限制）
	const bypassLimit = Boolean(blueConfig.connectRetryBypassLimit)
	// 优先使用传入的 maxAttemptsOverride，否则使用配置的默认值
	// 自动连接时重试3次，手动重连时重试1次
	const maxAttempts = maxAttemptsOverride !== undefined
		? maxAttemptsOverride
		: (blueConfig.isAutoConnecting ? 3 : (Number(blueConfig.connectRetryMaxAttempts) || 1))
	if (!bypassLimit && blueConfig.connectRetryCount >= maxAttempts) {
		console.log(`[BLE] 已达到最大重试次数(${maxAttempts})，不再重试`, targetId)
		clearConnectRetryTimer()
		blueConfig.connectRetryCount = 0
		blueConfig.connectRetryTargetId = ''
		blueConfig.connectRetryBypassLimit = false
		blueConfig.isAutoConnecting = false  // 重置自动连接标志
		return
	}
	blueConfig.connectRetryWindowStart = now
	blueConfig.connectRetryTargetId = targetId
	blueConfig.connectRetryCount += 1
	const attempt = Math.max(1, blueConfig.connectRetryCount)
	const requestedDelay = Math.max(200, Number(delay) || 500)
	const maxDelay = Math.max(1000, Number(blueConfig.connectRetryMaxDelayMs) || 8000)
	const nextDelay = Math.min(requestedDelay + (attempt - 1) * 400, maxDelay)
	console.log(`[BLE] 第 ${attempt}/${bypassLimit ? '∞' : maxAttempts} 次连接排队，${nextDelay}ms 后执行`, targetId)
	blueConfig.connectRetryTimer = setTimeout(() => {
		blueConfig.connectRetryTimer = 0
		blueConfig.connectRetryBypassLimit = false
		try { createBLEConnection(targetId) } catch (_) { }
	}, nextDelay)
}

const isConnectionBusyError = (err : any) => {
	if (!err) return false
	const code = Number(err.errCode || err.code)
	const msg = String(err.errMsg || err.msg || '').toLowerCase()
	// status:133 是 Android GATT_ERROR（通用错误），不属于连接繁忙
	// 只有 status:147 才是真正的连接繁忙（GATT_CONN_BUSY）
	// 不再用 'connect fail' 做宽泛匹配，避免把所有连接失败都当 busy 处理
	return msg.includes('status:147')
}

//连接繁忙时的恢复逻辑：彻底重置蓝牙适配器
const recoverFromConnectionBusy = async (deviceId : string) => {
	const now = Date.now()
	if (blueConfig.busyRecovering && now - (blueConfig.lastBusyRecoverAt || 0) < 3000) {
		console.log('[BLE] recover busy skipped (in progress)')
		scheduleCreateWithLimit(deviceId, 1000)
		return
	}
	blueConfig.busyRecovering = true
	blueConfig.lastBusyRecoverAt = now
	console.log('[BLE] 开始从繁忙状态恢复', deviceId)
	// 先兜底安排一次重连，防止恢复流程在系统 API 处卡住
	const guardRetryDelay = Math.max(1200, Number(blueConfig.connectRetryReadyDelayMs) || 3000)
	scheduleCreateWithLimit(deviceId, guardRetryDelay)
	const waitStep = async <T>(promise : Promise<T>, timeoutMs : number, tag : string) : Promise<T | null> => {
		let timer : any = 0
		const timeoutPromise = new Promise<null>((resolve) => {
			timer = setTimeout(() => {
				console.warn(`[BLE] ${tag} timeout after ${timeoutMs}ms`)
				resolve(null)
			}, timeoutMs)
		})
		try {
			return await Promise.race([promise, timeoutPromise])
		} finally {
			if (timer) {
				try { clearTimeout(timer) } catch (_) { }
			}
		}
	}
	
	try {
		// 1. 先标记连接状态为断开（通过状态机）
		// 【P0-3】从状态机同步连接状态
		syncIsConnectFromStateMachine()
		blueConfig.lastDisconnectTs = now

		// 2. 关闭特征值监听
		if (blueConfig.isListenCharacteristic && blueConfig.bleStaticWorkId && blueConfig.bleStaticNotifyId) {
			try {
				await waitStep(new Promise<void>((resolve) => {
					uni.notifyBLECharacteristicValueChange({
						deviceId: deviceId,
						serviceId: blueConfig.bleStaticWorkId,
						characteristicId: blueConfig.bleStaticNotifyId,
						state: false,
						complete: () => resolve()
					})
				}), 1500, 'busy_recover_notify_off')
			} catch (_) {}
			blueConfig.isListenCharacteristic = false
		}
		
		// 3. 尝试关闭 BLE 连接
		try { 
			await waitStep(blue.closeBLEConnection(deviceId), 2000, 'busy_recover_close_connection')
		} catch (_) {}
		
		// 4. 停止搜索
		try { 
			uni.stopBluetoothDevicesDiscovery({}) 
		} catch (_) {}
		blueConfig.isSearch = false
		
		// 5. 等待一段时间让系统释放资源
		await sleep(200)
		
		// 6. 关闭并重新打开适配器
		try {
			await waitStep(new Promise<void>((resolve) => {
				uni.closeBluetoothAdapter({
					complete: () => {
						blueConfig.isAdapter = false
						blueConfig.isOpen = false
						resolve()
					}
				})
			}), 2200, 'busy_recover_close_adapter')
		} catch (_) {
			blueConfig.isAdapter = false
			blueConfig.isOpen = false
		}
		
		// 7. 等待适配器完全关闭
		await sleep(400)
		
		// 8. 重新打开适配器
		const openOk = await waitStep(new Promise<boolean>((resolve, reject) => {
			uni.openBluetoothAdapter({
				success: () => {
					blueConfig.isAdapter = true
					blueConfig.isOpen = true
					resolve(true)
				},
				fail: (err) => {
					blueConfig.isAdapter = false
					blueConfig.isOpen = false
					reject(err)
				}
			})
		}), 2600, 'busy_recover_open_adapter')
		if (!openOk) {
			throw new Error('busy recover open adapter timeout')
		}
		
		// 9. 重新注册监听器
		if (!blueConfig.isListenAdapter) {
			openBluetoothAdapterStateChange()
		}
		if (!blueConfig.isListenConnect) {
			openBLEConnectionStateChange()
		}
		
		console.log('[BLE] 适配器重置成功，准备重新连接')
		scheduleCreateWithLimit(deviceId, 500)
	} catch (err) {
		console.log('[BLE] 繁忙恢复过程出错', err)
		scheduleCreateWithLimit(deviceId, 1000)
	} finally {
		blueConfig.busyRecovering = false
	}
}

// 确保权限、适配器、监听等前置条件就绪后再发起连接，避免在 App 启动早期或权限未准备好时直接连接失败
const ensureBleConnectReady = async (deviceId ?: string) : Promise<boolean> => {
	try {
		console.log('[BLE][READY] ensureBleConnectReady', deviceId || '')
		const cfg = blueConfig
		// 触发一次权限检查（地理位置 + 蓝牙），内部会按需弹窗或走兜底逻辑
		try {
			checkBlueAuth()
		} catch (err) {
			console.log('[BLE][READY] checkBlueAuth error', err)
		}
		// 确保状态监听已开启（幂等，多次调用安全）
		try {
			if (!cfg.isListenAdapter) {
				openBluetoothAdapterStateChange()
			}
		} catch (err) {
			console.log('[BLE][READY] openBluetoothAdapterStateChange error', err)
		}
		try {
			if (!cfg.isListenConnect) {
				openBLEConnectionStateChange()
			}
		} catch (err) {
			console.log('[BLE][READY] openBLEConnectionStateChange error', err)
		}
		// 等待权限状态就绪
		const permDeadline = Date.now() + 5000
		while (Date.now() < permDeadline) {
			if (cfg.isAuthBlue && cfg.isAuthLocalMap) {
				break
			}
			await sleep(200)
		}
		if (!cfg.isAuthBlue || !cfg.isAuthLocalMap) {
			console.log('[BLE][READY] permissions not ready, skip connect', {
				isAuthBlue: cfg.isAuthBlue,
				isAuthLocalMap: cfg.isAuthLocalMap
			})
			return false
		}
		// 确保适配器已打开
		if (!cfg.isAdapter) {
			try {
				openBluetoothAdapter()
			} catch (err) {
				console.log('[BLE][READY] openBluetoothAdapter dispatch failed', err)
			}
		}
		const adapterDeadline = Date.now() + 3000
		while (Date.now() < adapterDeadline) {
			if (cfg.isAdapter) {
				break
			}
			await sleep(150)
		}
		if (!cfg.isAdapter) {
			console.log('[BLE][READY] adapter still not ready after wait, skip connect')
			return false
		}
		return true
	} catch (err) {
		console.log('[BLE][READY] ensureBleConnectReady fatal', err)
		return false
	}
}

// 实际执行连接逻辑的核心实现（假设前置条件已就绪）
const createBLEConnectionCore = (deviceId : string) => {
	console.log("正在进行连接蓝牙途中", deviceId)
	// 【关键】立即设置 connectDeviceAddress（在调用 createBLEConnection 之前）
	// 确保在 onBLEConnectionStateChange 回调被调用时，connectDeviceAddress 已经有值了
	blueConfig.connectDeviceAddress = deviceId

	try {
		clearBleLogsStorage()
	} catch (error) {
		console.log('[BLE] clear persisted logs before connect failed', error)
	}
	const serviceFilter : string[] = []

	if (blueConfig.bleStaticWorkId) {
		serviceFilter.push(String(blueConfig.bleStaticWorkId).toUpperCase())
	} else {
		serviceFilter.push("0000FFF0-0000-1000-8000-00805F9B34FB")
	}

	const normalizedServiceFilter = serviceFilter.filter(Boolean)

	blue.getConnectedBluetoothDevices(normalizedServiceFilter.length ? normalizedServiceFilter : []).then((ret : any) => {
		if (ret.devices.length > 0) {
			let isC = false;
			// 已经连接了
			ret.devices.map((i : any) => {
				if (i.deviceId == deviceId) {
					isC = true
					console.log("这里断连2")
					// 已经连接了,关闭这个连接
					blue.closeBLEConnection(deviceId).then(_res => {
						console.log("链接信息", _res, deviceId)
						//进行连接
						blue.createBLEConnection(deviceId).then(_res => {
							getBLEDeviceServices(deviceId)
							uni.$emit("blue", {
								type: "connect",
								curd: "connect",
								msg: "成功连接设备",
								time: tools.timestampToDates(new Date().getTime())
							})

						}).catch(err => {
							console.log("连接蓝牙错误", err, deviceId)
							if (err.errCode == 10004 || err.errCode == 10005) {
								closeBluetoothAdapter()
								scheduleCreateWithLimit(deviceId, 200)
							} 
							//CTT
							else if (isConnectionBusyError(err)) {
								recoverFromConnectionBusy(deviceId)//应该是自定连接已经绑定的设备的，应该放在蓝牙扫描那里才对
							} 
							else if (err.errCode == 10003) {
								scheduleCreateWithLimit(deviceId, 500)
							}
							uni.$emit("blue", {
								type: "error",
								code: "10005",
								err: err,
								msg: "连接设备出错",
								time: tools.timestampToDates(new Date().getTime())
							})
						})
					}).catch(err => {
						uni.$emit("blue", {
							type: "error",
							code: "10006",
							err: err,
							msg: "关闭连接出错",
							time: tools.timestampToDates(new Date().getTime())
						})
					})
				}
			})
			if (isC == false) {
				//进行连接
				blue.createBLEConnection(deviceId).then(_res => {
					blueConfig.connectDeviceAddress = deviceId
					getBLEDeviceServices(deviceId)
					uni.$emit("blue", {
						type: "connect",
						curd: "connect",
						msg: "成功连接设备",
						time: tools.timestampToDates(new Date().getTime())
					})


				}).catch(err => {
					console.log("问题1", err)
					if (err.errCode == 10004 || err.errCode == 10005) {
						console.log("这里断连3")
						blue.closeBLEConnection(deviceId).then(_res => {
							closeBluetoothAdapter()
							scheduleCreateWithLimit(deviceId, 200)
						})

					} 
					//CTT 
					else if (isConnectionBusyError(err)) {
						recoverFromConnectionBusy(deviceId)//应该是自定连接已经绑定的设备的，应该放在蓝牙扫描那里才对
					} 					
					else if (err.errCode == 10003 || err.errCode == 10002) {
						scheduleCreateWithLimit(deviceId, 500)
					}
					uni.$emit("blue", {
						type: "error",
						code: "10005",
						err: err,
						msg: "连接设备出错",
						time: tools.timestampToDates(new Date().getTime())
					})
				})
			}
		} else {
			console.log("准备连接已选设备", deviceId) 
			//进行连接
			setTimeout(() => {
				console.log("看看设备ID", deviceId)
				blue.createBLEConnection(deviceId).then(_res => {
					blueConfig.connectDeviceAddress = deviceId
					console.log("开始进行蓝牙连接", _res)
					getBLEDeviceServices(deviceId)
					uni.$emit("blue", {
						type: "connect",
						curd: "connect",
						msg: "成功连接设备",
						time: tools.timestampToDates(new Date().getTime())
					})
				}).catch(err => {
					console.log("连接出问题了", err, deviceId)
					const code = err && typeof err.errCode !== 'undefined' ? err.errCode : err?.code
					const errno = err && typeof err.errno !== 'undefined' ? err.errno : undefined
					if (code == 10004 || code == 10005) {
						// 适配器或连接状态异常：先关闭当前连接与适配器，再限次重试
						console.log("这里断连4")
						blue.closeBLEConnection(deviceId).then(_res => {
							closeBluetoothAdapter()
							scheduleCreateWithLimit(deviceId, 200)
						}).catch(() => {
							closeBluetoothAdapter()
							scheduleCreateWithLimit(deviceId, 400)
						})
					} else if (code == -1 && errno == 1509007) {
						// 系统认为已经连接：尝试彻底重启适配器后按重试窗口重新连接
						console.log("这里断连5")
						blue.closeBLEConnection(deviceId).then(_res => {
							closeBluetoothAdapter()
							scheduleCreateWithLimit(deviceId, 500)
						}).catch(() => {
							closeBluetoothAdapter()
							scheduleCreateWithLimit(deviceId, 800)
						})
					} else if (isConnectionBusyError(err)) {
						// 连接繁忙：走统一 busy 恢复逻辑
						recoverFromConnectionBusy(deviceId)//应该是自定连接已经绑定的设备的，应该放在蓝牙扫描那里才对
					} else if (code == 10003 || code == 10002 || (code == 10003 && errno == 1509001) || (code == 10012 && errno == 1509005)) {
						// 连接/操作超时：交给限次重试调度
						console.log("连接/操作超时，准备重试")
						scheduleCreateWithLimit(deviceId, 500)
					} else {
						// 其他错误：也走一次限次重试，提升首次连接成功率
						scheduleCreateWithLimit(deviceId, 600)
					}
					uni.$emit("blue", {
						type: "error",
						code: "10005",
						err: err,
						msg: "连接设备出错",
						time: tools.timestampToDates(new Date().getTime())
					})
				})
			}, 200)
		}
	}).catch((err : any) => {
		console.log('获取服务有问题', err)
	})
}

// 对外暴露的稳健连接方法：先确保前置 ready，再调用核心连接逻辑
const createBLEConnection = (deviceId : string) => {
	// 【P1-4】连接互斥锁检查
	const isAutoConnection = blueConfig.isAutoConnecting
	const lockOwner = isAutoConnection ? 'auto' : 'manual'

	if (!acquireConnectionLock(lockOwner)) {
		console.log(`[BLE][CONNECT] 连接被跳过，${lockOwner} 连接请求被拒绝（已有连接进行中）`)
		return
	}

	// 状态机：转换到连接中状态
	try {
		bleUnifiedState.transitionTo(
			BleState.CONNECTING,
			StateTransitionReason.USER_CONNECT_REQUEST,
			{ deviceId }
		)
	} catch (e) {
		console.log('[BLE][CONNECT] 状态转换失败', e)
		releaseConnectionLock(lockOwner)
	}

	// 异步串行执行：不改变现有调用签名，但在内部做前置准备
	(async () => {
		const ready = await ensureBleConnectReady(deviceId)
		if (!ready) {
			// 状态机：转换到失败状态
			try {
				bleUnifiedState.transitionTo(
					BleState.ERROR,
					StateTransitionReason.CONNECTION_FAILED,
					{ reason: 'adapter not ready', deviceId }
				)
			} catch (e) {
				console.log('[BLE][CONNECT] 状态转换失败', e)
			}

			// 【P1-4】释放锁
			releaseConnectionLock(lockOwner)

			uni.$emit('blue', {
				type: 'error',
				code: 'ADAPTER_NOT_READY',
				err: { msg: 'adapter or permission not ready' },
				msg: '蓝牙适配器未就绪，连接已跳过',
				time: tools.timestampToDates(new Date().getTime())
			})
			// 适配器/权限暂未就绪时持续重试，避免一次失败后停止
			scheduleCreateWithLimit(deviceId, Number(blueConfig.connectRetryReadyDelayMs) || 3000)
			return
		}
		createBLEConnectionCore(deviceId)
	})().catch((err) => {
		console.log('[BLE][READY] createBLEConnection wrapper error', err)
		// 【P1-4】异常时释放锁
		releaseConnectionLock(lockOwner)
	})
}

// 统一重置设备状态（断开连接时调用，确保设备回到初始状态）
const resetDeviceState = () => {
	// 【关键修复】解绑特征值监听器
	if (characteristicValueChangeHandler) {
		try {
			uni.offBLECharacteristicValueChange()
			console.log('[BLE] 特征值监听器已解绑')
		} catch (_) {}
		characteristicValueChangeHandler = null
	}

	// 连接状态
	blueConfig.isConnect = false
	blueConfig.connectDeviceAddress = ""
	// 【P0 修复】使用 DeviceNameManager 清空设备名称
	clearDeviceName('bluetoothCurd.closeBluetoothAdapter')
	blueConfig.deviceName = ""

	// 特征值
	blueConfig.serviceId = "00001800-0000-1000-8000-00805F9B34FB"
	blueConfig.notifyId = ""
	blueConfig.writeId = ""
	blueConfig.readId = ""
	blueConfig.indicateId = ""

	// 监听状态
	blueConfig.isListenCharacteristic = false
	blueConfig.isListenConnect = false

	// 【新增】扫描状态重置
	blueConfig.isSearch = false

	// 【新增】设备列表重置
	blueConfig.bleConnectList = []
	blueConfig.bleConnectDevInfo = []

	// 数据接收缓存
	blueConfig.rxJsonBuffer = ''
	blueConfig.lastNotifyTs = 0

	// cont 相关
	blueConfig.contRetryCount = 0
	if (blueConfig.contWatchdogTimer) {
		clearTimeout(blueConfig.contWatchdogTimer)
		blueConfig.contWatchdogTimer = 0
	}
	blueConfig.contAwaitAck = false
	blueConfig.contAckReceived = false

	// times_set 相关
	blueConfig.timesSetAwaitAck = false
	blueConfig.timesSetAckReceived = false
	if (blueConfig.timesSetWatchdogTimer) {
		clearTimeout(blueConfig.timesSetWatchdogTimer)
		blueConfig.timesSetWatchdogTimer = 0
	}
	blueConfig.timeSetAckCallback = null

	// ota 相关
	blueConfig.otaAckAwait = false
	if (blueConfig.otaAckTimer) {
		clearTimeout(blueConfig.otaAckTimer)
		blueConfig.otaAckTimer = 0
	}
	blueConfig.otaAckCallback = null
	blueConfig.otaAckPending = null
	blueConfig.otaSending = false

	// 心跳相关
	if (blueConfig.pingTimer) {
		clearTimeout(blueConfig.pingTimer)
		blueConfig.pingTimer = 0
	}
	blueConfig.pingInFlight = false

	// 连接重试相关
	blueConfig.connectRetryCount = 0
	blueConfig.connectRetryBypassLimit = false
	blueConfig.connectRetryWindowStart = 0
	blueConfig.connectRetryTargetId = ''
	if (blueConfig.connectRetryTimer) {
		clearTimeout(blueConfig.connectRetryTimer)
		blueConfig.connectRetryTimer = 0
	}

	// 其他
	blueConfig.drivingCloseConnect = false
	blueConfig.isAutoConnecting = false
	blueConfig.RSSI = 0
	blueConfig.volt = 0
	blueConfig.bleStartBinding = false
	blueConfig.bleStartConnect = false

	console.log('[BLE] 设备状态已重置')
}

// 关闭蓝牙连接
const closeBLEConnection = (deviceId : string) => {
	// 状态机：根据当前状态决定转换到哪个状态
	// 如果正在连接或已连接，转换到断开中状态
	// 否则（如扫描中、空闲等），直接转换到已断开状态
	const currentState = bleUnifiedState.currentState
	const shouldTransitionToDisconnecting = currentState === BleState.CONNECTING ||
		currentState === BleState.CONNECTED_READY

	if (shouldTransitionToDisconnecting) {
		bleUnifiedState.transitionTo(
			BleState.DISCONNECTING,
			USER_DISCONNECT_REQUEST,
			{ deviceId }
		)
	} else {
		// 扫描中或其他状态，直接转换到已断开
		bleUnifiedState.transitionTo(
			BleState.DISCONNECTED,
			USER_DISCONNECT_REQUEST,
			{ deviceId }
		)
	}

	stopBleHeartbeat('close_ble_connection')

	if (!deviceId) {
		return Promise.resolve()
	}
	blueConfig.lastDisconnectTs = Date.now()
	console.log("[BLE] 开始断开连接", deviceId)
	
	// 使用 async 包装，确保断开流程完整执行
	return (async () => {
		try {
			if (isAndroidPlatform()) {
				await androidSafeDisconnect(deviceId)
			} else {
				try {
					await blue.closeBLEConnection(deviceId)
				} catch (err : any) {
					if (err?.errCode !== 10006) {
						throw err
					}
				}
				await sleep(120)
			}
			console.log("[BLE] 断开连接流程完成", deviceId)
			uni.$emit("blue", {
				type: "disconnect",
				curd: "close",
				msg: "关闭连接",
				time: tools.timestampToDates(new Date().getTime())
			})
		} catch (err) {
			console.log("[BLE] 断开连接出错", err)
			blueConfig.lastDisconnectTs = Date.now()
			uni.$emit("blue", {
				type: "error",
				code: "10006",
				err: err,
				msg: "关闭连接出错",
				time: tools.timestampToDates(new Date().getTime())
			})
		} finally {
			// 统一重置设备状态
			resetDeviceState()
			resetOtaStateForDevice(deviceId, true)
		}
	})()
}

// 开启蓝牙连接状态监听（确保只注册一次且可精确解绑）
const openBLEConnectionStateChange = () => {
	// 如已有旧的回调引用，先解绑，避免重复触发
	if (bleConnectionStateChangeHandler) {
		try { uni.offBLEConnectionStateChange(bleConnectionStateChangeHandler) } catch (_) { }
		bleConnectionStateChangeHandler = null
	}
	blueConfig.isListenConnect = true
	bleConnectionStateChangeHandler = (res) => {
		if (res.connected) {
			// 状态机：转换到已连接状态
			bleUnifiedState.transitionTo(
				BleState.CONNECTED_READY,
				CONNECTION_ESTABLISHED,
				{ deviceId: res.deviceId }
			)

			// 【P0 修复】连接成功时，更新 deviceName
			// 【重要】deviceId 是临时的，不要用 deviceId 作为 deviceName
			// 只有当 bleConnectDevInfo[0]（真实设备名称）已设置时才更新
			// 否则保持 blueConfig.deviceName 不变，由 bleConnectionSucceedHandle 设置
			if (blueConfig.bleConnectDevInfo && blueConfig.bleConnectDevInfo[0]) {
				const actualDeviceName = String(blueConfig.bleConnectDevInfo[0]).trim()
				// 确保不是 deviceId（包含冒号）
				if (actualDeviceName && !actualDeviceName.includes(':')) {
					setSystemDeviceName(actualDeviceName, 'bluetoothCurd.connectionStateChangeHandler.forced')
					blueConfig.deviceName = actualDeviceName
				}
			}

			// 【P0-3】从状态机同步连接状态（以状态机为准）
			syncIsConnectFromStateMachine()

			clearConnectRetryTimer()
			blueConfig.connectRetryCount = 0
			blueConfig.connectRetryWindowStart = 0
			blueConfig.connectRetryTargetId = ''

			// 【P1-4】连接成功，释放锁
			releaseConnectionLock(blueConfig.isAutoConnecting ? 'auto' : 'manual')

			uni.$emit("blue", {
				type: "connect",
				curd: "connected",
				msg: "连接已打开",
				data: res,
				time: tools.timestampToDates(new Date().getTime())
			})
		} else {
			// 状态机：转换到已断开状态
			bleUnifiedState.transitionTo(
				BleState.DISCONNECTED,
				CONNECTION_LOST,
				{ deviceId: res.deviceId }
			)

			// 【P0-3】从状态机同步连接状态（以状态机为准）
			syncIsConnectFromStateMachine()

			stopBleHeartbeat('connection_state_disconnected')
			// 记录断开时间，供自动连接与设备发现逻辑进行节流判断
			try { blueConfig.lastDisconnectTs = Date.now() } catch (_) { }
			try {
				const disconnectedId = String(res?.deviceId || blueConfig.connectDeviceAddress || '').trim()
				if (disconnectedId) {
					resetOtaStateForDevice(disconnectedId, true)
				}
			} catch (_) { }

			// 【P1-4】连接失败/断开，释放锁
			releaseConnectionLock(blueConfig.isAutoConnecting ? 'auto' : 'manual')

			uni.$emit("blue", {
				type: "connect",
				curd: "disconnected",
				msg: "连接已关闭",
				data: res,
				time: tools.timestampToDates(new Date().getTime())
			})
		}
	}
	uni.onBLEConnectionStateChange(bleConnectionStateChangeHandler)
}

//关闭蓝牙连接状态监听（精确解绑对应回调）
const closeBluetoothAdapterStateChange = () => {
	blueConfig.isListenConnect = false
	if (bleConnectionStateChangeHandler) {
		try { uni.offBLEConnectionStateChange(bleConnectionStateChangeHandler) } catch (_) { }
		bleConnectionStateChangeHandler = null
	} else {
		try { uni.offBLEConnectionStateChange() } catch (_) { }
	}
}

//获取蓝牙设备的信号值
const getBLEDeviceRSSI = (deviceId : string) => {
	blue.getBLEDeviceRSSI(deviceId).then((res : any) => {
		// 兼容不同平台：多数平台只返回 errCode，不包含 errno
		const code = typeof res?.errCode === 'number' ? res.errCode : 0
		if (code === 0 && typeof res?.RSSI === 'number') {
			blueConfig.RSSI = res.RSSI
		} else {
			console.log("获取蓝牙设备信号值返回异常", res)
		}
	}).catch((err : any) => {
		console.log("获取蓝牙设备信号值失败", err)
	})
}

//关闭设备于于连接失败，在没有订阅特征值之前操作
const closeInBindingFail = (deviceId : string) => {
	blueConfig.bleStartBinding = false//蓝牙开始绑定标志
	blueConfig.bleStartConnect = false//蓝牙开始连接标志
	stopBleHeartbeat('close_in_binding_fail')
	// 在失败场景下保持扫描不中断，若当前未在扫描则重新启动
	if (!blueConfig.isSearch) {
		startBluetoothDevicesDiscovery()
	} else {
		console.log('扫描已在进行中，保持不变')
	}
	// uni.offBluetoothDeviceFound();
	// const services =  uni.getBLEServices(deviceId);



	blue.closeBLEConnection(deviceId).then(_res => {
		console.log("关闭设备" + deviceId + "成功")
	})
	resetOtaStateForDevice(deviceId, true)
}

//关闭设备于于正常连接，在操作了特征值订阅后操作
const closeInWorkFail = (deviceId : string) => {
	stopBleHeartbeat('close_in_work_fail')

	if (blueConfig.isListenCharacteristic) {
		// uni.onBLECharacteristicValueChange((ret) => null)
		// uni.onBLECharacteristicValueChange( (ret) => null )
		uni.notifyBLECharacteristicValueChange({
			deviceId: deviceId,
			serviceId: blueConfig.bleStaticWorkId,
			characteristicId: blueConfig.bleStaticNotifyId,
			state: false, // 关闭通知
			success: () => {
				console.log('关闭监听成功')
			},
			fail: (err) => console.error('关闭监听失败', err)
		});
	}


	// 保持扫描不中断，不再主动调用 stopBluetoothDevicesDiscovery()
	// if (!blueConfig.isSearch) {
	// 	startBluetoothDevicesDiscovery()
	// } else {
	// 	console.log('扫描已在进行中，保持不变')
	// }

	console.log("开始关闭设备")
	blue.closeBLEConnection(deviceId).then(_res => {
		console.log("关闭连接?" + deviceId + "成功")
	})
	resetOtaStateForDevice(deviceId, true)
	uni.stopBluetoothDevicesDiscovery()
	uni.startBluetoothDevicesDiscovery({
		allowDuplicatesKey: false,
		success: (res) => {
			// this.scanning = true
			console.log('关闭设备成功', res)
		},
		fail: (res) => {
			// this.scanning = true
			console.log('关闭设备失败', res)
		}
	})


	blueConfig.bleStartBinding = false//蓝牙开始绑定标志
	blueConfig.bleStartConnect = false//蓝牙开始连接标志
}



const startTimesSetFlow = (options: {
	deviceId: string
	serviceId: string
	characteristicId: string
	onAfterTimesSet: (reason: string) => void
}) => {
	const { deviceId, serviceId, characteristicId, onAfterTimesSet } = options
	if (hasAnyOtaSending()) {
		console.warn('[BLE] OTA sending in progress, skip times_set flow')
		return
	}
	try {
		// 重置 times_set ACK 状态，避免上一次连接残留导致跳过时间校对
		try {
			blueConfig.timesSetAckReceived = false
			blueConfig.timesSetAwaitAck = false
			blueConfig.timeSetAckCallback = null
			if (blueConfig.timesSetWatchdogTimer) {
				try { clearTimeout(blueConfig.timesSetWatchdogTimer) } catch (e) { }
				blueConfig.timesSetWatchdogTimer = 0
			}
		} catch (_) { }
		//去掉中国时间，转成标准时间戳
		const ts = Math.floor(Date.now() / 1000)
		const timePayload = JSON.stringify({ otp: 'times_set', timestamp: ts })
		const buildTimeArr = () => encodeBleText(timePayload)
		const timeArrPreview = buildTimeArr()
		console.log("校准时间是：", ts)
		console.log('[BLE] 准备时间校对', {
			deviceId,
			serviceId,
			characteristicId,
			writeTypePrefer: blueConfig.writeTypePrefer,
			payloadLen: timeArrPreview.length
		})
		setTimeout(() => {
			// times_set 写入和 ACK 等待的控制参数
			const maxTimesSetRetry = 5
			const timesSetRetryDelayMs = 800
			const timesSetInitialDelayMs = 300
			let nextSent = false
			const runNextIfNeeded = (reason: string) => {
				if (nextSent) return
				nextSent = true
				blueConfig.timeSetAckCallback = null
				onAfterTimesSet(reason)
			}

			// 启动等待 times_set_ack，同时负责调度重试
			const startTimesSetAckWait = (attempt: number) => {
				try {
					if (blueConfig.timesSetAckReceived) {
						runNextIfNeeded('ack_already')
						return
					}
					blueConfig.timesSetAckReceived = false
					blueConfig.timesSetAwaitAck = true
					if (blueConfig.timesSetWatchdogTimer) {
						try { clearTimeout(blueConfig.timesSetWatchdogTimer) } catch (e) { }
						blueConfig.timesSetWatchdogTimer = 0
					}
				} catch (_) { }
				try {
					const ackWaitMs = Math.max(timesSetRetryDelayMs, Math.min(blueConfig.rxTimeoutMs, 2000))
					const deadline = Date.now() + ackWaitMs
					const pollAck = () => {
						if (blueConfig.timesSetAckReceived) {
							runNextIfNeeded('ack')
							blueConfig.timesSetAwaitAck = false
							return
						}
						if (Date.now() >= deadline || nextSent) {
							return
						}
						setTimeout(pollAck, 120)
					}
					pollAck()
					blueConfig.timesSetWatchdogTimer = setTimeout(() => {
						if (blueConfig.timesSetAckReceived) {
							blueConfig.timesSetAwaitAck = false
							return
						}
						console.warn(`[BLE] 未收到 times_set_ack，第${attempt}次，将重试`)
						if (attempt < maxTimesSetRetry) {
							sendTimesSetWithRetry(attempt + 1)
						} else {
							runNextIfNeeded('times_set_retry_exhausted')
						}
						blueConfig.timesSetAwaitAck = false
					}, ackWaitMs)
				} catch (_) { }
			}

			// 发送时间校对，失败/未收到 ack 会在 startTimesSetAckWait 内重试
			const sendTimesSetWithRetry = (attempt: number = 1) => {
				if (blueConfig.timesSetAckReceived) {
					runNextIfNeeded('ack_already')
					return
				}
				const timeArr = buildTimeArr()
				console.log('[BLE][SEND]', timePayload)
				writeCharWithFallback({
					deviceId: deviceId,
					serviceId,
					characteristicId,
					value: timeArr,
					preferType: blueConfig.writeTypePrefer
				}).then(() => {
					console.log(`[BLE] 时间校对写入成功（第${attempt}次）`)
					startTimesSetAckWait(attempt)
				}).catch((err) => {
					console.error(`[BLE] 时间校对写入失败（第${attempt}次）` + (err?.errCode ?? '') + '---' + (err?.errMsg ?? ''))
					console.log('[BLE] 时间校对失败参数', {
						deviceId,
						serviceId,
						characteristicId,
						writeTypePrefer: blueConfig.writeTypePrefer,
						payloadPreview: timeArr.slice(0, 32)
					})
					// 失败也进入 ACK 等待与重试节奏
					startTimesSetAckWait(attempt)
				})
			}

			// 将 ACK 到达时的回调挂到全局，便于通知回调里触发下一步
			blueConfig.timeSetAckCallback = () => {
				runNextIfNeeded('ack_callback')
			}

			// 首次 times_set 写入增加延迟，等待通道完全就绪
			setTimeout(() => {
				sendTimesSetWithRetry(1)
			}, timesSetInitialDelayMs)
		}, 50)
	} catch (e) {
		console.log('时间校对写入异常', e)
	}
}


//发送获取设备授权信息
const bleSenGetBidingInfo = (deviceId: string) => {
	let data = '{"otp":"get_keys"}'
	let arr: any[] = encodeBleText(data)

	// console.log(deviceId+" 写入信息啥的 "+ data + serviceId+ " "+characteristicId )
	//发送必须加延时，不然会报错，连续发送不确定会不会报错?
	const serviceId = (blueConfig.bleStaticWorkId || blueConfig.serviceId || "").toUpperCase()
	const characteristicId = (blueConfig.writeId || blueConfig.bleConnectDevInfo?.[3] || "").toUpperCase()
	if (!serviceId || !characteristicId) {
		console.error('缺少写入特征值或服务ID，无法发送绑定请求', { serviceId, characteristicId })
		return
	}
	// 绑定流程先校对时间，再发 get_keys
	const sendGetKeys = (reason: string) => {
		console.log(`[BLE] 发送 get_keys (${reason})`)
		setTimeout(() => {
			console.log('[BLE][SEND]', data)
			writeCharWithFallback({
				deviceId: deviceId, // 不改变 deviceId 大小写，保持与系统返回一致
				serviceId,
				characteristicId,
				value: arr,
				preferType: blueConfig.writeTypePrefer
			}).then(() => {
				console.log('[BLE][SEND] get_keys ok')
			}).catch((err) => {
				console.error('数据写入失败 get_keys ' + (err?.errCode ?? '') + '---' + (err?.errMsg ?? ''))
			})
		}, 300)
	}
	startTimesSetFlow({
		deviceId,
		serviceId,
		characteristicId,
		onAfterTimesSet: sendGetKeys
	})
}


//发送获取设备历史信息
const bleSenGetHistoryInfo = (deviceId: string) => {
	let data = '{"otp":"cont"}'
	let arr: any[] = encodeBleText(data)
	const serviceId = (blueConfig.bleStaticWorkId || blueConfig.serviceId || "").toUpperCase()
	const characteristicId = (blueConfig.writeId || blueConfig.bleConnectDevInfo?.[3] || "").toUpperCase()
	if (!serviceId || !characteristicId) {
		console.error('缺少写入特征值或服务ID，无法请求历史记录', { serviceId, characteristicId })
		return
	}
	// 获取历史记录之前先下发时间戳，然后再发送 cont，避免设备未处理完成导致不回传
	const sendCont = () => {
		console.log('[BLE][SEND]', data)
		writeCharWithFallback({
			deviceId: deviceId,
			serviceId,
			characteristicId,
			value: arr,
			preferType: blueConfig.writeTypePrefer
		}).then(() => {
			console.log('数据写入成功 cont')
			// 启动 watchdog：若在超时时间内未收到 cont_ack，则尝试重发 cont（最多重试2次）
			try {
				blueConfig.contRetryCount = 0
				blueConfig.contAckReceived = false
				blueConfig.contAwaitAck = true
				if (blueConfig.contWatchdogTimer) {
					try { clearTimeout(blueConfig.contWatchdogTimer) } catch (e) { }
					blueConfig.contWatchdogTimer = 0
				}
				const scheduleRetry = () => {
					// 【P1-6】使用指数退避算法计算重试延迟
					const backoffDelay = calculateBackoffDelay(blueConfig.rxTimeoutMs, blueConfig.contRetryCount, 10000)

					blueConfig.contWatchdogTimer = setTimeout(() => {
						if (!blueConfig.contAckReceived) {
							if (blueConfig.contRetryCount < 2) {
								blueConfig.contRetryCount += 1
								console.warn(`[BLE] 未收到 cont_ack，重发 cont 第${blueConfig.contRetryCount}次，延迟: ${backoffDelay}ms`)
								writeCharWithFallback({
									deviceId: deviceId,
									serviceId,
									characteristicId,
									value: arr,
									preferType: blueConfig.writeTypePrefer
								}).then(() => {
									scheduleRetry()
								}).catch((err) => {
									console.error('重发 cont 失败 ' + (err?.errCode ?? '') + '---' + (err?.errMsg ?? ''))
								})
							} else {
								console.error('[BLE] cont_ack 未收到且重试已达上限，请检查服务/特征值或设备状态。')
							}
						} else {
							// 已收到 cont_ack，清理定时器并复位状态
							try { clearTimeout(blueConfig.contWatchdogTimer) } catch (e) { }
							blueConfig.contWatchdogTimer = 0
							blueConfig.contAwaitAck = false
						}
					}, backoffDelay)
				}
				scheduleRetry()
			} catch (e) { }
		}).catch((err) => {
			console.error('数据写入失败 cont ' + (err?.errCode ?? '') + '---' + (err?.errMsg ?? ''))
		})
	}
	startTimesSetFlow({
		deviceId,
		serviceId,
		characteristicId,
		onAfterTimesSet: (reason: string) => {
			console.log(`[BLE] 发送 cont (${reason})`)
			sendCont()
		}
	})
}


//蓝牙连接成功后的操作
const bleConnectionSucceed = () => {
	blueConfig.bleStartConnect = false
	upsertBleConnectList(blueConfig.bleConnectDevInfo)
	// 仅在已开启 notify 监听的情况下才直接请求历史；
	// 否则交由 bleConnectionSucceedHandle 在完成 notify 和 MTU 设置后统一下发
	if (blueConfig.isListenCharacteristic) {
		// 【P0 修复】检查 bleConnectDevInfo[1] 是否存在
		const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ''
		if (deviceId) {
			bleSenGetHistoryInfo(deviceId)
		}
	}
}


//绑定成功后的操作
const bleBidingSucceed = () => {

	//清空绑定标志和蓝牙连接中的标志
	blueConfig.bleStartBinding = false
	// 将当前设备写入本地映射（设备名 -> 蓝牙地址）
	try {
		const id = String(blueConfig?.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || '').trim()
		const name = String(blueConfig?.bleConnectDevInfo?.[0] || blueConfig.deviceName || '').trim()
		if (id && name) {
			upsertBleDeviceAddr(name, id)
		}
	} catch (e) {
		console.log('[BLE] 更新本地设备映射失败', e)
	}
	bleConnectionSucceed()
}


//蓝牙连接成功后的操作
const bleConnectionSucceedHandle = () => {
	const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ""
	const notifyId = (blueConfig.notifyId || blueConfig.bleConnectDevInfo?.[2] || "").toUpperCase()
	const writeId = (blueConfig.writeId || blueConfig.bleConnectDevInfo?.[3] || "").toUpperCase()
	const serviceId = (blueConfig.bleStaticWorkId || blueConfig.serviceId || "").toUpperCase()
	const isBindingMode = blueConfig.bleStartBinding === true

	// 规范化并回写实际工作服务ID，确保后续写入、通知均使用同一服务
	blueConfig.serviceId = serviceId

	if (!deviceId || !notifyId || !writeId || !serviceId) {
		console.log("缺少特征值信息，无法继续蓝牙连接流程", {
			deviceId,
			notifyId,
			writeId,
			serviceId
		})
		if (deviceId) {
			closeInWorkFail(deviceId)
		}
		return
	}

	const normalizedServiceId = serviceId || ''

	if (!Array.isArray(blueConfig.bleConnectDevInfo)) {
		blueConfig.bleConnectDevInfo = []
	}
	// 【P0 修复】必须设置 bleConnectDevInfo[0] (设备名称)，否则连接状态处理器会使用 deviceId 而非 deviceName
	// 这会导致 UI 无法正确匹配设备，绿灯不亮
	const name = String(blueConfig.deviceName || '').trim()
	blueConfig.bleConnectDevInfo[0] = name
	blueConfig.bleConnectDevInfo[1] = deviceId
	blueConfig.bleConnectDevInfo[2] = notifyId
	blueConfig.bleConnectDevInfo[3] = writeId

	try {
		if (deviceId && name) {
			upsertBleDeviceAddr(name, deviceId)
		}
	} catch (persistErr) {
		console.log('[BLE][LOCAL] persist device addr map failed', persistErr)
	}

	console.log("已经有的设备数量是多少" + blueConfig.bleConnectList.length)

	//延时启动
	setTimeout(() => {
		// blue.notifyBLECharacteristicValueChange(blueConfig.connectDeviceAddress, blueConfig.serviceId, blueConfig.notifyId).then((rep : any) => {
		//启用监听功能
		console.log("延时启动监听功能")
		blue.notifyBLECharacteristicValueChange(deviceId, serviceId, notifyId).then((rep : any) => {
			if (rep.errMsg == "notifyBLECharacteristicValueChange:ok") {


				characteristicValueChangeHandler = (ret) => {
					// 记录最近一次收到数据的时间戳
					try {
						blueConfig.lastNotifyTs = Date.now()
					} catch (e) { }

					// 尝试解析文本内容，用于识别关键 ACK（例如 cont_ack）
					const val : any = (ret as any)?.value
					let text = ''
					try {
						if (val instanceof ArrayBuffer) {
							const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null
							if (decoder) {
								text = decoder.decode(val)
							} else {
								text = Array.from(new Uint8Array(val)).map((c) => String.fromCharCode(c)).join('')
							}
							text = (text || '').replace(/\0+$/, '').trim()
						}
						} catch (_) { }
						try {
							if (text) {
								const merged = `${String(blueConfig.rxJsonBuffer || '')}${text}`
								const { payloads, tail } = extractJsonPayloadsFromText(merged)
								blueConfig.rxJsonBuffer = String(tail || '').slice(-2048)
								payloads.forEach((payload: any) => {
									const otp = String(payload?.otp || '').toLowerCase()
									if (otp === 'cont_ack') {
										console.log('[BLE] cont_ack received, clear watchdog')
										blueConfig.contAckReceived = true
										blueConfig.contAwaitAck = false
										if (blueConfig.contWatchdogTimer) {
											try { clearTimeout(blueConfig.contWatchdogTimer) } catch (e) { }
											blueConfig.contWatchdogTimer = 0
										}
										blueConfig.contRetryCount = 0
									} else if (otp === 'times_set_ack') {
										console.log('[BLE] times_set_ack received')
										blueConfig.timesSetAckReceived = true
										blueConfig.timesSetAwaitAck = false
										if (blueConfig.timesSetWatchdogTimer) {
											try { clearTimeout(blueConfig.timesSetWatchdogTimer) } catch (e) { }
											blueConfig.timesSetWatchdogTimer = 0
										}
										try {
											if (typeof blueConfig.timeSetAckCallback === 'function') {
												blueConfig.timeSetAckCallback()
											}
										} catch (_) { }
									} else if (otp === 'ota_data_ack') {
										const ackDeviceId = String(
											(ret as any)?.deviceId ||
											payload?.deviceId ||
											blueConfig.connectDeviceAddress ||
											blueConfig.bleConnectDevInfo?.[1] ||
											''
										).trim()
										console.log('[BLE] ota_data_ack received', { deviceId: ackDeviceId, payload })
										const otaState = getOtaDeviceState(ackDeviceId)
										if (!otaState) {
											return
										}
										otaState.ackAwait = false
										clearOtaAckTimerForState(otaState)
										const cb = otaState.ackCallback
										otaState.ackCallback = null
										if (typeof cb === 'function') {
											try { cb(payload) } catch (_) { }
										} else {
											otaState.ackPending = payload
										}
										syncLegacyOtaStateForDevice(ackDeviceId)
									} else if (otp === 'ota_verify') {
										const verifyDeviceId = String(
											(ret as any)?.deviceId ||
											payload?.deviceId ||
											blueConfig.connectDeviceAddress ||
											blueConfig.bleConnectDevInfo?.[1] ||
											''
										).trim()
										console.log('[BLE] ota_verify received', { deviceId: verifyDeviceId, payload })
									}
								})
							}
						} catch (_) { }

					// 调试日志（只打印前64个十六进制字符），兼容 ArrayBuffer/Uint8Array/普通数组
					let rxHex = ''
					try { rxHex = arrayBufferToHex(val) } catch (e) { }
					const len = typeof val?.byteLength === 'number'
						? val.byteLength
						: Array.isArray(val)
							? val.length
							: (val instanceof Uint8Array ? val.length : 0)
					console.log('[BLE] RX data', {
						val,
						len,
						hexPreview: typeof rxHex === 'string' ? rxHex.slice(0, 64) : ''
					})
					uni.$emit("blue", {
						type: "callback",
						curd: "receive",
						msg: "收到设备传输信息",
						data: ret.value,
						time: tools.timestampToDates(new Date().getTime())
					})
				}

				//这里的问题是这个监听端口默认只认第一次初始化的，所以值绑定一次
				if (blueConfig.isListenCharacteristic == false) {
					blueConfig.isListenCharacteristic = true;
					uni.onBLECharacteristicValueChange(characteristicValueChangeHandler)
				}


				// 在配置完毕监听之后，向页面层广播一次"notify 就绪"事件，触发页面内的握手/显示逻辑
				uni.$emit("blue", {
					type: "characteristics",
					curd: "notify",
					msg: "监听蓝牙特征值变化",
					data: rep,
					time: tools.timestampToDates(new Date().getTime())
				})
				console.log(`[BLE] Notify 已开启，serviceId=${serviceId}, notifyId=${notifyId}`)

				// 【P0 修复】连接成功后发出 ble:deviceConnected 事件
				// 确保前端能够更新设备列表中的 connected 状态，绿灯亮起
				// 【关键】使用 bleConnectDevInfo[0] 而不是 blueConfig.deviceName
				// 因为 blueConfig.deviceName 可能被 bleConnectionStateChangeHandler 设置为 deviceId
				const deviceNameForEvent = String(blueConfig.bleConnectDevInfo?.[0] || '').trim()
				const deviceIdForEvent = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ''
				const isAutoConnecting = blueConfig.isAutoConnecting || false

				if (deviceNameForEvent && deviceIdForEvent && deviceNameForEvent !== deviceIdForEvent) {
					// 只有当 deviceName 看起来像设备名称（不是 deviceId）时才发出事件
					console.log('[BLE] ✅ 发出 ble:deviceConnected 事件', { deviceName: deviceNameForEvent, deviceId: deviceIdForEvent, isAutoConnecting })
					uni.$emit('ble:deviceConnected', {
						deviceName: deviceNameForEvent,
						deviceId: deviceIdForEvent,
						isAutoConnecting
					})
					// 自动连接成功时显示提示
					if (isAutoConnecting) {
						uni.showToast({ title: '连接成功', icon: 'success' })
					}
				} else {
					console.warn('[BLE] ⚠️ 无法发出 ble:deviceConnected 事件，设备名称无效', { deviceNameForEvent, deviceIdForEvent, blueConfigDeviceName: blueConfig.deviceName })
				}

				//设置MTU值为500
				// console.log("设置MTU值为500")
				setTimeout(() => {
					// 【P0 修复】添加 deviceId 兜底检查
					const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ''
					if (!deviceId) {
						console.error('[BLE][MTU] deviceId 为空，无法设置 MTU')
						return
					}

					const requestedMtu = Math.max(20, Number(blueConfig.MTU) || 500)
					uni.setBLEMTU({
						deviceId: deviceId,
						mtu: requestedMtu, // 常见的MTU值为500
						success: (res) => {
							const negotiatedMtu = Number((res as any)?.mtu ?? (res as any)?.MTU ?? 0)
							if (Number.isFinite(negotiatedMtu) && negotiatedMtu >= 20) {
								blueConfig.MTU = negotiatedMtu
							}
							console.log("MTU设置成功", {
								requested: requestedMtu,
								negotiated: negotiatedMtu || Number(blueConfig.MTU) || 0
							})
							//判断是不是需要绑定
							if (isBindingMode) {
								//首先发送获取鉴权信息
								bleSenGetBidingInfo(deviceId)
							} else {
								//不用绑定的话就发送获取设备信息
								bleSenGetHistoryInfo(deviceId)
							}
							startBleHeartbeat(isBindingMode ? 'binding_mode_ready' : 'history_mode_ready')
							blueConfig.isAdapter = true
						},
						fail: (err) => {
							closeInWorkFail(deviceId);
							console.log("MTU设置失败")
							return
						}
					})
					//
				}, 300)

			}
			else {
				// 【P0 修复】添加 deviceId 兜底检查
				const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ''
				if (deviceId) {
					closeInWorkFail(deviceId);
				}
				// blueConfig.isListenCharacteristic = false;

			}
		}).catch((err : any) => {
			// 【P0 修复】添加 deviceId 兜底检查
			const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress || ''
			if (deviceId) {
				closeInWorkFail(deviceId);
			}
			// blueConfig.isListenCharacteristic = false;
		})

		blueConfig.bleStartBinding = false//蓝牙开始绑定标志
		blueConfig.bleStartConnect = false//蓝牙开始连接标志
	}, 1000)



}



//获取蓝牙服务
const getBLEDeviceServices = (deviceId : string) => {
	console.log("我来获取服务,兄弟 " + deviceId)
	setTimeout(() => {
		//获取蓝牙设备的所有服务
		blue.getBLEDeviceServices(deviceId).then((res : any) => {
			console.log("获取蓝牙服务成功", res)
			//这个货好像没啥用
			// uni.$emit("blue", {
			// 	type: "services",
			// 	curd: "get",
			// 	msg: "获取蓝牙服务",
			// 	data: res,
			// 	time: tools.timestampToDates(new Date().getTime())
			// })

			let listLen = blueConfig.bleConnectList.length//获取已有的设备数量
			console.log("已经有的设备数量是多少" + listLen)

			//获取蓝牙指定服务里面的所有特征值
			blue.getBLEDeviceCharacteristics(deviceId, blueConfig.bleStaticWorkId).then((res3 : any) => {
				console.log("判断是不是可以正常连接?")
				const characteristics = Array.isArray(res3?.characteristics) ? res3.characteristics : []
				let notifyId = ''
				let writeId = ''
				let writePrefer : WriteType | null = null
				let readId = ''
				let indicateId = ''
				characteristics.forEach((item : any) => {
					const uuid = String(item?.uuid || '').toUpperCase()
					const props = item?.properties || {}
					console.log("发现特征值：" + uuid, props)
					if (!notifyId && props.notify === true) {
						notifyId = uuid
					}
					if (!writeId && (props.write === true || props.writeNoResponse === true)) {
						writeId = uuid
						// 优先使用 writeNoResponse（若存在），以避免部分平台/设备对长数据的限制
						if (props.writeNoResponse === true) {
							writePrefer = "writeNoResponse"
						} else if (props.write === true) {
							writePrefer = "write"
						}
					}
					if (!readId && props.read === true) {
						readId = uuid
					}
					if (!indicateId && props.indicate === true) {
						indicateId = uuid
						if (!notifyId) {
							notifyId = uuid
						}
					}
				})
				if (notifyId) {
					blueConfig.notifyId = notifyId
				}
				if (writeId) {
					blueConfig.writeId = writeId
					const nextWriteType : WriteType = writePrefer === "writeNoResponse" ? "writeNoResponse" : "write"
					blueConfig.writeTypePrefer = nextWriteType
				}
				// 将 serviceId 统一切换到实际工作服务（bleStaticWorkId），避免后续写入因服务ID不匹配而失败
				if (blueConfig.bleStaticWorkId) {
					blueConfig.serviceId = String(blueConfig.bleStaticWorkId).toUpperCase()
				}
				if (readId) {
					blueConfig.readId = readId
				}
				if (indicateId) {
					blueConfig.indicateId = indicateId
				}
				if (notifyId && writeId) {
					console.log("BLE 连接成功")
					bleConnectionSucceedHandle()
				} else {
					console.log("未找到完整的通知/写入特征值，断开连接", { notifyId, writeId })
					upsertBleConnectList(blueConfig.bleConnectDevInfo)
					closeInBindingFail(deviceId)
					return
				}

			}).catch(err => {//获取蓝牙服务特征值失败就关闭设备
				console.log("获取蓝牙服务特征值失败就关闭设备")
				//失败就断开此设备连接?
				closeInBindingFail(deviceId)

				// uni.$emit("blue", {
				// 	type: "error",
				// 	code: "10008",
				// 	curd: "10008",
				// 	err: err,
				// 	msg: "获取蓝牙特征值出错",
				// 	time: tools.timestampToDates(new Date().getTime())
				// })
			})
		}).catch(err => {// 获取蓝牙设备的所有服务失败
			console.log("获取蓝牙设备的所有服务失败")
			closeInBindingFail(deviceId)
			// blue.closeBLEConnection(deviceId).then(_res => {
			// 	console.log("关闭设备"+deviceId+ "成功")
			// 	// closeBluetoothAdapter()
			// 	// setTimeout(() => {
			// 	// 	uni.openBluetoothAdapter({
			// 	// 		success(_result) {
			// 	// 			// createBLEConnection(deviceId)
			// 	// 		},
			// 	// 	})
			// 	// }, 500)
			// })

			// if (err.errCode == 10007) {
			// 	console.log("这里断连1")
			// 	//在这里只关掉不能连接的设备
			// 	closeInBindingFail(deviceId)
			// }
			// uni.$emit("blue", {
			// 	type: "error",
			// 	code: "10007",
			// 	err: err,
			// 	msg: "获取蓝牙服务出错",
			// 	time: tools.timestampToDates(new Date().getTime())
			// })
		})
	}, 1000)
}


const ecbEncrypt = (str : string, key : WordArray) => {
	let encrypted = crypto.AES.encrypt(str, key, {
		mode: crypto.mode.ECB,
		padding: crypto.pad.ZeroPadding,
		format: crypto.format.Hex
	});

	// base64位码字符串
	let encryptedStr : string = crypto.enc.Hex.stringify(encrypted.ciphertext)

	return {
		encrypted,
		encryptedStr: encryptedStr
	}
}


const hexStringToArrayBuffer = (hexString : string) => {
	if (!hexString.match(/^[0-9a-fA-F]{2}(([0-9a-fA-F]{2})+)$/)) {
		throw new Error('Invalid hex string');
	}
	var view = new Uint8Array(hexString.length / 2);
	for (var i = 0; i < hexString.length; i += 2) {
		view[i / 2] = parseInt(hexString.substring(i, i + 2), 16);
	}
	return view.buffer;
}


const writeBLECharacteristicValue = (value : any) => {
	if (!blueConfig.connectDeviceAddress || !blueConfig.serviceId || !blueConfig.writeId) {
		console.log("写入失败，缺少特征值信息", blueConfig.connectDeviceAddress, blueConfig.serviceId, blueConfig.writeId)
		// 保持返回一个已拒绝的 Promise，便于上层在需要时按写入结果做后续动作（例如 send_end_ack 后断开）
		return Promise.reject(new Error('missing characteristic info'))
	}
	const valueArray = value instanceof ArrayBuffer ? Array.from(new Uint8Array(value)) : value
	return writeCharWithFallback({
		deviceId: blueConfig.connectDeviceAddress,
		serviceId: blueConfig.serviceId,
		characteristicId: blueConfig.writeId,
		value: valueArray,
		preferType: blueConfig.writeTypePrefer as WriteType
	}).then(() => {
		uni.$emit("blue", {
			type: "characteristics",
			curd: "write",
			msg: "写入设备信息",
			data: valueArray,
			time: tools.timestampToDates(new Date().getTime())
		})
	}).catch((err) => {
		console.log("写入失败的问题", {
			error: err,
			deviceId: blueConfig.connectDeviceAddress,
			serviceId: blueConfig.serviceId,
			writeId: blueConfig.writeId,
			writeType: blueConfig.writeTypePrefer,
			payloadPreview: valueArray?.slice ? valueArray.slice(0, 32) : valueArray
		})
		// 继续抛出错误，方便上层按需感知写入是否成功
		throw err
	})
}

// 通用写入封装：在遇到 "property not support" 错误时自动切换写入类型重试一次
const writeCharWithFallback = (options : {
	deviceId : string
	serviceId : string
	characteristicId : string
	value : any[]
	preferType ?: "write" | "writeNoResponse"
	allowDuringOta ?: boolean
}) : Promise<void> => {
	const { deviceId, serviceId, characteristicId, value, preferType, allowDuringOta } = options
	if (!allowDuringOta && hasAnyOtaSending()) {
		return Promise.reject(new Error('[BLE] OTA sending in progress, write blocked'))
	}
	// 优先使用记录的写入类型
	const primaryType : WriteType = preferType ?? blueConfig.writeTypePrefer
	const altType : WriteType = primaryType === "write" ? "writeNoResponse" : "write"
	const doWrite = (type : "write" | "writeNoResponse") : Promise<void> => {
		return new Promise((resolve, reject) => {
			try {
				// @ts-ignore 写入类型在不同端存在
				const ab = (value instanceof ArrayBuffer) ? value : new Uint8Array(value).buffer
				// 兼容类型定义差异：部分端的类型定义要求 value 为 any[]，而实际运行环境支持 ArrayBuffer
				// 这里将 options 转为 any，避免 TS 类型报错，同时在运行时仍传递 ArrayBuffer
				const opts : any = {
					deviceId,
					serviceId,
					characteristicId,
					writeType: type,
					// @ts-ignore 兼容不同端对 value 的类型定义（ArrayBuffer vs number[]）
					value: ab as any,
					success: () => resolve(),
					fail: (err : any) => reject(err)
				}
				// @ts-ignore 不同小程序端的 d.ts 对入参定义不一致，使用 any 规避编译类型报错
				uni.writeBLECharacteristicValue(opts)
			} catch (e) {
				reject(e)
			}
		})
	}
	return enqueueBleWrite(() => {
		return doWrite(primaryType).catch((err) => {
			const msg = String(err?.errMsg || err || "")
			const code = String(err?.errCode ?? err?.code ?? "")
			if (
				msg.includes("property not support") ||
				msg.includes("not support") ||
				code === "10008" ||
				code === "10007"
			) {
				console.warn(`[BLE] 写入类型 ${primaryType} 不支持，尝试 ${altType}`)
				return doWrite(altType).then(() => {
					blueConfig.writeTypePrefer = altType
				})
			}
			return Promise.reject(err)
		})
	})
}

const arrayBufferToHex = (buffer) => {
	var hexArr = Array.prototype.map.call(
		new Uint8Array(buffer),
		function (byte) {
			return ('00' + byte.toString(16)).slice(-2);
		}
	);
	return hexArr.join('');
}

// ===== OTA 辅助函数 =====
// 固件协议要求按 400 字节步进发送 ota_data（最后一包可不足 400）
const OTA_CHUNK_LEN = 400
// Base64 -> ArrayBuffer
const base64ToArrayBuffer = (base64 : string) : ArrayBuffer => {
	try {
		return uni.base64ToArrayBuffer(base64)
	} catch (error) {
		console.error('[OTA] Base64 to ArrayBuffer conversion failed:', error)
		return new ArrayBuffer(0)
	}
}

// 将 FileReader 读取结果转换为二进制 ArrayBuffer
const normalizeFirmwareResult = (result: any): ArrayBuffer => {
	if (result instanceof ArrayBuffer) {
		return result
	}
	if (result && typeof result === 'object' && typeof result.byteLength === 'number' && result.buffer instanceof ArrayBuffer) {
		const view = result as ArrayBufferView
		return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer
	}
	if (typeof result === 'string') {
    console.log('走了 base64')
    // console.log(result);
    
		const trimmed = result.trim()
		const base64Marker = 'base64,'
		const base64Index = trimmed.indexOf(base64Marker)
		const base64PayloadRaw = base64Index >= 0 ? trimmed.slice(base64Index + base64Marker.length) : trimmed
		const base64Payload = base64PayloadRaw.replace(/\s+/g, '')
		if (!base64Payload) return new ArrayBuffer(0)
		if (!/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
			console.error('[OTA] 文件读取结果不是二进制或 Base64')
			return new ArrayBuffer(0)
		}
		return base64ToArrayBuffer(base64Payload)
	}
	console.error('[OTA] 文件读取结果类型不支持')
	return new ArrayBuffer(0)
}

// 从源 ArrayBuffer 复制指定范围的数据到目标 ArrayBuffer
const copyArrayBufferRange = (
	source : ArrayBuffer,
	target : ArrayBuffer,
	sourceStart : number = 0,
	targetStart : number = 0,
	length ?: number
) : boolean => {
	try {
		const sourceView = new Uint8Array(source)
		const targetView = new Uint8Array(target)
		const copyLength = length ?? (source.byteLength - sourceStart)
		if (sourceStart + copyLength > source.byteLength) {
			console.error('[OTA] 源 ArrayBuffer 范围超出边界')
			return false
		}
		if (targetStart + copyLength > target.byteLength) {
			console.error('[OTA] 目标 ArrayBuffer 范围超出边界')
			return false
		}
		targetView.set(sourceView.subarray(sourceStart, sourceStart + copyLength), targetStart)
		return true
	} catch (error) {
		console.error('[OTA] 范围复制 ArrayBuffer 失败:', error)
		return false
	}
}

// 统计 ArrayBuffer 中非零字节的数量
const countNonZeroBytes = (buffer : ArrayBuffer) : number => {
	const uint8Array = new Uint8Array(buffer)
	let count = 0
	for (let i = 0; i < uint8Array.length; i++) {
		if (uint8Array[i] !== 0) {
			count++
		}
	}
	return count
}

// 等待 ota_data_ack，作为 OTA 分包的节流信号（按 deviceId 隔离）
const waitOtaDataAck = (deviceId: string, timeoutMs: number) => {
	const resolvedDeviceId = String(deviceId || '').trim()
	const timeout = Math.max(500, Number(timeoutMs) || 15000)
	return new Promise<any>((resolve, reject) => {
		try {
			if (!resolvedDeviceId) {
				reject(new Error('ota_data_ack wait failed: missing deviceId'))
				return
			}
			const otaState = getOtaDeviceState(resolvedDeviceId)
			if (!otaState) {
				reject(new Error('ota_data_ack wait failed: ota state unavailable'))
				return
			}
			if (otaState.ackPending) {
				const payload = otaState.ackPending
				otaState.ackPending = null
				syncLegacyOtaStateForDevice(resolvedDeviceId)
				resolve(payload)
				return
			}
			clearOtaAckTimerForState(otaState)
			otaState.ackAwait = true
			otaState.ackCallback = (payload: any) => {
				otaState.ackAwait = false
				clearOtaAckTimerForState(otaState)
				syncLegacyOtaStateForDevice(resolvedDeviceId)
				resolve(payload)
			}
			otaState.ackTimer = setTimeout(() => {
				otaState.ackAwait = false
				otaState.ackCallback = null
				syncLegacyOtaStateForDevice(resolvedDeviceId)
				reject(new Error('ota_data_ack timeout'))
			}, timeout)
			syncLegacyOtaStateForDevice(resolvedDeviceId)
		} catch (err) {
			reject(err)
		}
		})
	}

const isTargetBleConnected = (deviceId?: string) => {
	// 【P0-3】使用状态机检查连接状态
	const activeConnected = bleUnifiedState.isConnected()
	if (!activeConnected) return false
	const targetKey = normalizeDeviceIdKey(deviceId)
	if (!targetKey) return activeConnected
	const activeKey = normalizeDeviceIdKey(getActiveDeviceId())
	if (!activeKey) return activeConnected
	return activeKey === targetKey
}

// 针对最后一包：优先等待 ack，若设备先断开（通常是升级后重启）则按成功返回
const waitOtaDataAckOrDisconnect = (
	deviceId: string,
	ackTimeoutMs: number,
	disconnectTimeoutMs: number = 8000
) => {
	const resolvedDeviceId = String(deviceId || '').trim()
	const disconnectTimeout = Math.max(500, Number(disconnectTimeoutMs) || 8000)
	return new Promise<{ payload: any, via: 'ack' | 'disconnect' }>((resolve, reject) => {
		let settled = false
		let disconnectPollTimer: any = 0
		let disconnectTimeoutTimer: any = 0
		const cleanup = () => {
			if (disconnectPollTimer) {
				try { clearInterval(disconnectPollTimer) } catch (_) { }
				disconnectPollTimer = 0
			}
			if (disconnectTimeoutTimer) {
				try { clearTimeout(disconnectTimeoutTimer) } catch (_) { }
				disconnectTimeoutTimer = 0
			}
		}
		const finishResolve = (result: { payload: any, via: 'ack' | 'disconnect' }) => {
			if (settled) return
			settled = true
			cleanup()
			resolve(result)
		}
		const finishReject = (err: any) => {
			if (settled) return
			settled = true
			cleanup()
			reject(err)
		}

		waitOtaDataAck(resolvedDeviceId, ackTimeoutMs)
			.then((payload) => {
				finishResolve({ payload, via: 'ack' })
			})
			.catch((err) => {
				finishReject(err)
			})

		disconnectPollTimer = setInterval(() => {
			if (!isTargetBleConnected(resolvedDeviceId)) {
				finishResolve({
					payload: { otp: 'ota_data_ack', state: 'succeed', via: 'disconnect_reboot' },
					via: 'disconnect'
				})
			}
		}, 120)

		disconnectTimeoutTimer = setTimeout(() => {
			if (!isTargetBleConnected(resolvedDeviceId)) {
				finishResolve({
					payload: { otp: 'ota_data_ack', state: 'succeed', via: 'disconnect_reboot' },
					via: 'disconnect'
				})
			}
		}, disconnectTimeout)
	})
}

// 调试：将 ArrayBuffer 以 HEX 格式打印（分组显示）
const arrayBufferToHex2 = (buffer : ArrayBuffer) => {
	const bytes = new Uint8Array(buffer)
	let hexString = ''
	for (let i = 0; i < bytes.length; i++) {
		hexString += bytes[i].toString(16).padStart(2, '0').toUpperCase() + ' '
		if ((i + 1) % 64 === 0) {
			hexString += '\n'
		}
	}
	console.log(hexString)
}

// OTA 调试：将字节转为十六进制字符串，保证日志格式稳定
const bytesToHexString = (bytes: Uint8Array) => {
	let out = ''
	for (let i = 0; i < bytes.length; i++) {
		out += bytes[i].toString(16).padStart(2, '0')
	}
	return out
}

// 发送字符串（ASCII）到设备（内部转换为 ArrayBuffer）
const bleSendAscii = (text : string, deviceId ?: string, options : { allowDuringOta?: boolean } = {}) : Promise<void> => {
	const encoded = new Uint8Array(encodeBleText(text))
	return bleSendData(encoded.buffer, deviceId, undefined, undefined, options)
}

// 发送数据（支持截断到指定长度），封装 Promise 以便串行发送
const bleSendData = (
	buffer : ArrayBuffer,
	deviceId ?: string,
	sendLen ?: number,
	reportLen ?: number,
	options : { allowDuringOta?: boolean } = {}
) : Promise<void> => {
	const devId = deviceId || blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress
	const serviceId = (blueConfig.bleStaticWorkId || blueConfig.serviceId || '').toUpperCase()
	const characteristicId = (blueConfig.writeId || blueConfig.bleConnectDevInfo?.[3] || '').toUpperCase()
	if (!devId || !serviceId || !characteristicId) {
		return Promise.reject(new Error('[OTA] 缺少设备/服务/特征值，无法发送数据'))
	}
	let payload = buffer
	if (typeof sendLen === 'number' && sendLen > 0 && sendLen <= buffer.byteLength) {
		payload = buffer.slice(0, sendLen)
	}
	return new Promise((resolve, reject) => {
		const payloadLen = (typeof reportLen === 'number' && reportLen > 0)
			? reportLen
			: (typeof sendLen === 'number' && sendLen > 0 ? sendLen : buffer.byteLength)
		// 统一使用 number[] 以兼容当前平台的类型定义
		const arr = Array.from(new Uint8Array(payload))
		writeCharWithFallback({
			deviceId: devId, // 保持原始 deviceId，不改变大小写
			serviceId,
			characteristicId,
			value: arr,
			preferType: blueConfig.writeTypePrefer,
			allowDuringOta: options.allowDuringOta
		}).then(() => {
			try { uni.$emit('otaProgress', { step: 'frame_sent', percent: 0, desc: `分片写入成功(${payloadLen}B)`, module: 'firmware' }) } catch (e) { }
			resolve()
		}).catch((err) => {
			console.error('[OTA] 写入特征值失败', err)
			try { uni.$emit('otaProgress', { step: 'failed', percent: 0, desc: '特征值写入失败', module: 'firmware' }) } catch (e) { }
			reject(err)
		})
	})
}

// ArrayBuffer -> crypto-es WordArray
const arrayBufferToWordArray = (ab : ArrayBuffer) : any => {
	const u8 = new Uint8Array(ab)
	const words = [] as number[]
	const len = u8.length
	for (let i = 0; i < len; i += 4) {
		words.push(
			(u8[i] << 24) |
			((u8[i + 1] || 0) << 16) |
			((u8[i + 2] || 0) << 8) |
			((u8[i + 3] || 0))
		)
	}
	return (crypto as any).lib.WordArray.create(words, len)
}

// 计算 MD5 中间16位（8~24）
const calcMD5_16 = (buffer : ArrayBuffer) : string => {
	try {
		const wa = arrayBufferToWordArray(buffer)
		const md5Hex = (crypto as any).MD5(wa).toString((crypto as any).enc.Hex)
		return md5Hex.substring(8, 24)
	} catch (error) {
		console.error('[OTA] 计算 MD5_16 失败', error)
		return ''
	}
}

// 下载 BIN 并读取到内存，随后触发发送
const getBin = (binUrl : string, deviceId: string) => {
	if (!binUrl) {
		console.error('[OTA] bin_url 为空，无法开始下载')
		markDeviceOtaSending(deviceId, false)
		return
	}
	uni.downloadFile({
		url: binUrl,
		success: (res) => {
			if (res.statusCode === 200) {
				console.log('[OTA] 下载成功', res.tempFilePath)
				blueConfig.bin = res.tempFilePath
				try { uni.$emit('otaProgress', { step: 'downloaded', percent: 20, desc: '固件下载完成', module: 'firmware' }) } catch (e) { }
				setTimeout(() => {
					if (blueConfig.bin) {
						readDownloadedFirmwareAndStartOta(blueConfig.bin, deviceId)
					}
				}, 500)
			} else {
				console.error('[OTA] 下载失败，状态码: ' + res.statusCode)
				markDeviceOtaSending(deviceId, false)
				try { uni.$emit('otaProgress', { step: 'download_fail', percent: 0, desc: `下载失败 code=${res.statusCode}`, module: 'firmware' }) } catch (e) { }
			}
		},
		fail: (err) => {
			console.error('[OTA] 下载失败', err)
			markDeviceOtaSending(deviceId, false)
			try { uni.$emit('otaProgress', { step: 'download_fail', percent: 0, desc: '下载失败', module: 'firmware' }) } catch (e) { }
		}
	})
}

// 读取下载后的临时文件（参考老项目实现），并触发分包发送
const readDownloadedFirmwareAndStartOta = (filePath : string, deviceId: string) => {
	const emitDecodeFail = (desc: string, err?: any) => {
		if (err) {
			console.error('[OTA] 读取失败', err)
		}
		markDeviceOtaSending(deviceId, false)
		try { uni.$emit('otaProgress', { step: 'decode_fail', percent: 0, desc, module: 'firmware' }) } catch (e) { }
	}
	const handleFirmwareResult = (result: any) => {
		const bin = normalizeFirmwareResult(result)
		if (!bin || bin.byteLength <= 0) {
			console.error('[OTA] 固件读取失败，结果为空')
			emitDecodeFail('固件读取失败')
			return
		}
		blueConfig.binData = new ArrayBuffer(bin.byteLength)
		copyArrayBufferRange(bin, blueConfig.binData, 0, 0, bin.byteLength)
		blueConfig.binDataLen = bin.byteLength
		blueConfig.ota.pack_size = bin.byteLength
		// 若未配置 md5_16，则现算一个
		if (!blueConfig.ota.md5_16) {
			blueConfig.ota.md5_16 = calcMD5_16(bin)
		}
		console.log('[OTA] 解码后文件大小：', blueConfig.binDataLen)
		try { uni.$emit('otaProgress', { step: 'decoded', percent: 40, desc: '固件解码完成', module: 'firmware' }) } catch (e) { }
		bleOtaUpgrade(deviceId)
	}

	console.log('[OTA] 开始读取固件文件：', filePath)
	let resolved = false
	let docFallbackTriggered = false
	const handleResultOnce = (result: any, source: string) => {
		if (resolved) return
		resolved = true
		console.log('[OTA] 固件读取成功，来源：', source)
		handleFirmwareResult(result)
	}
	const finishFailOnce = (desc: string, err?: any) => {
		if (resolved) return
		resolved = true
		emitDecodeFail(desc, err)
	}
	const readViaFileReader = (file: any, source: string) => {
		const reader = new plus.io.FileReader()
		let finished = false
		const readTimer = setTimeout(() => {
			if (finished || resolved) return
			finished = true
			console.warn('[OTA] FileReader 超时')
			finishFailOnce('读取临时文件失败')
		}, 8000)
		reader.onloadend = (e : any) => {
			if (finished) return
			finished = true
			clearTimeout(readTimer)
			const result = e?.target?.result
			handleResultOnce(result, source)
		}
		reader.onerror = (err: any) => {
			if (finished) return
			finished = true
			clearTimeout(readTimer)
			finishFailOnce('读取临时文件失败', err)
		}
		if (typeof (reader as any).readAsDataURL === 'function') {
			console.log('[OTA] FileReader 使用 dataURL 读取')
			;(reader as any).readAsDataURL(file)
		} else if (typeof (reader as any).readAsArrayBuffer === 'function') {
			console.log('[OTA] FileReader 使用 ArrayBuffer 读取')
			;(reader as any).readAsArrayBuffer(file)
		} else {
			console.log('[OTA] FileReader 使用 Text 读取')
			reader.readAsText(file, 'utf-8')
		}
	}
	const tryDocRootRead = (reason: string) => {
		if (resolved || docFallbackTriggered) return
		docFallbackTriggered = true
		if (typeof plus === 'undefined' || !plus?.io?.requestFileSystem) {
			console.error('[OTA] plus.io.requestFileSystem 不可用')
			finishFailOnce('文件系统不可用')
			return
		}
		console.log('[OTA] 使用 requestFileSystem 读取：', reason)
		const requestTimer = setTimeout(() => {
			if (resolved) return
			console.warn('[OTA] requestFileSystem 超时')
			finishFailOnce('读取临时文件失败')
		}, 1500)
		try {
			plus.io.requestFileSystem(
				plus.io.PRIVATE_DOC,
				(fs) => {
					clearTimeout(requestTimer)
					let relativePath = filePath
					if (typeof (plus.io as any).convertAbsoluteFileSystemURL === 'function' && relativePath.startsWith('file://')) {
						const converted = (plus.io as any).convertAbsoluteFileSystemURL(relativePath)
						if (converted) relativePath = converted
					}
					relativePath = relativePath.replace(/^\/+/, '')
					if (relativePath.startsWith('_doc/')) {
						relativePath = relativePath.slice('_doc/'.length)
					}
					console.log('[OTA] requestFileSystem 相对路径：', relativePath)
					const getFileTimer = setTimeout(() => {
						if (resolved) return
						console.warn('[OTA] requestFileSystem getFile 超时')
						finishFailOnce('读取临时文件失败')
					}, 1500)
					try {
						fs.root.getFile(
							relativePath,
							{ create: false },
							(entry) => {
								clearTimeout(getFileTimer)
								;(entry as any).file(
									(file: any) => readViaFileReader(file, 'requestFileSystem'),
									(err: any) => {
										console.error('[OTA] requestFileSystem file 失败', err)
										finishFailOnce('读取临时文件失败', err)
									}
								)
							},
							(err) => {
								clearTimeout(getFileTimer)
								console.error('[OTA] requestFileSystem getFile 失败', err)
								finishFailOnce('读取临时文件失败', err)
							}
						)
					} catch (err) {
						clearTimeout(getFileTimer)
						console.error('[OTA] requestFileSystem getFile 异常', err)
						finishFailOnce('读取临时文件失败', err)
					}
				},
				(err) => {
					clearTimeout(requestTimer)
					console.error('[OTA] requestFileSystem 失败', err)
					finishFailOnce('读取临时文件失败', err)
				}
			)
		} catch (err) {
			clearTimeout(requestTimer)
			console.error('[OTA] requestFileSystem 异常', err)
			finishFailOnce('读取临时文件失败', err)
		}
	}
	const buildResolveCandidates = (path: string) => {
		const candidates: string[] = []
		const pushCandidate = (value: string) => {
			const val = String(value || '').trim()
			if (!val) return
			if (!candidates.includes(val)) candidates.push(val)
		}
		const raw = String(path || '').trim()
		if (!raw) return candidates
		pushCandidate(raw)
		if (raw.startsWith('/_doc/')) {
			pushCandidate(raw.slice(1))
		}
		if (raw.startsWith('/')) {
			pushCandidate(`file://${raw}`)
		}
		if (raw.startsWith('file://')) {
			const withoutSchema = raw.replace(/^file:\/\//, '')
			if (withoutSchema.startsWith('/')) {
				pushCandidate(withoutSchema)
			}
		}
		if (typeof plus !== 'undefined' && (plus.io as any)?.convertLocalFileSystemURL) {
			const converted = (plus.io as any).convertLocalFileSystemURL(raw)
			if (converted) {
				pushCandidate(converted)
				if (converted.startsWith('/')) {
					pushCandidate(`file://${converted}`)
				}
			}
		}
		return candidates
	}
	const tryPlusReader = (reason: string) => {
		if (resolved) return
		if (typeof plus === 'undefined' || !plus?.io) {
			console.error('[OTA] plus.io 不可用，无法读取固件')
			finishFailOnce('文件系统不可用')
			return
		}
		console.log('[OTA] 使用 plus.io 读取：', reason)
		const candidates = buildResolveCandidates(filePath)
		if (!candidates.length) {
			finishFailOnce('读取临时文件失败')
			return
		}
		let index = 0
		const tryNext = () => {
			if (resolved) return
			if (index >= candidates.length) {
				if (!docFallbackTriggered) {
					tryDocRootRead('resolve all failed')
				} else {
					finishFailOnce('读取临时文件失败')
				}
				return
			}
			const candidate = candidates[index++]
			console.log('[OTA] resolveLocalFileSystemURL 尝试路径：', candidate)
			let done = false
			const resolveTimer = setTimeout(() => {
				if (resolved || done) return
				done = true
				console.warn('[OTA] resolveLocalFileSystemURL 超时确认，继续尝试')
				tryNext()
			}, 1500)
			plus.io.resolveLocalFileSystemURL(
				candidate,
				(entry) => {
					if (resolved || done) return
					done = true
					clearTimeout(resolveTimer)
					try {
						const isFile = (entry as any)?.isFile === true
						const isDirectory = (entry as any)?.isDirectory === true
						const fullPath = (entry as any)?.fullPath || (entry as any)?.toURL?.() || ''
						console.log('[OTA] resolveLocalFileSystemURL 成功', { isFile, isDirectory, fullPath })
						if (!isFile && isDirectory) {
							console.warn('[OTA] resolveLocalFileSystemURL 返回目录，继续尝试其他路径')
							tryNext()
							return
						}
						let fileDone = false
						const fileTimer = setTimeout(() => {
							if (fileDone || resolved) return
							fileDone = true
							console.warn('[OTA] fileEntry.file 超时，继续尝试其他路径')
							tryNext()
						}, 1500)
						;(entry as any).file(
							(file: any) => {
								if (fileDone) return
								fileDone = true
								clearTimeout(fileTimer)
								readViaFileReader(file, 'plus.io')
							},
							(err: any) => {
								if (fileDone) return
								fileDone = true
								clearTimeout(fileTimer)
								console.error('[OTA] fileEntry.file 失败', err)
								tryNext()
							}
						)
					} catch (err) {
						console.error('[OTA] resolveLocalFileSystemURL 回调异常', err)
						tryNext()
					}
				},
				(err) => {
					if (resolved || done) return
					done = true
					clearTimeout(resolveTimer)
					console.error('[OTA] resolveLocalFileSystemURL 失败', err, candidate)
					tryNext()
				}
			)
		}
		tryNext()
	}
	const fsManager = (uni as any).getFileSystemManager?.()
	if (fsManager && typeof fsManager.readFile === 'function') {
		console.log('[OTA] 使用文件系统 readFile 读取')
		const timeout = setTimeout(() => {
			if (resolved) return
			console.warn('[OTA] readFile 超时，尝试使用 plus.io 读取')
			tryPlusReader('readFile timeout')
		}, 1500)
		fsManager.readFile({
			filePath,
			success: (res: any) => {
				clearTimeout(timeout)
				handleResultOnce(res?.data ?? res, 'readFile')
			},
			fail: (err: any) => {
				clearTimeout(timeout)
				console.error('[OTA] readFile 失败', err)
				tryPlusReader('readFile fail')
			}
		})
		return
	}

	const normalizedPath = String(filePath || '').trim()
	if (normalizedPath.startsWith('_doc/') || normalizedPath.startsWith('/_doc/')) {
		tryPlusReader('doc path')
		return
	}

	tryPlusReader('no fsManager')
}

// 执行分包发送
const bleOtaUpgrade = async (deviceId : string) => {
	if (!deviceId) {
		console.error('[OTA] 未指定 deviceId，无法发送')
		markDeviceOtaSending(deviceId, false)
		return
	}
	if (!blueConfig.binData || blueConfig.binDataLen <= 0) {
		console.error('[OTA] binData 为空或长度为 0，无法发送')
		markDeviceOtaSending(deviceId, false)
		return
	}
	markDeviceOtaSending(deviceId, true)
	console.log('[OTA] 开始升级，binLen=', blueConfig.binDataLen)
	// 与固件写入地址规则对齐：按固定 400 字节步进（最后一包可不足 400）
	// 头部示例：`ota_data:PACK_NUM:INDEX:LEN:`
	const onceSize = Math.max(1, OTA_CHUNK_LEN)
	const totalBytes = blueConfig.binDataLen
	const onceNum = Math.ceil(totalBytes / onceSize)
	try {
		uni.$emit('otaProgress', {
			step: 'start_send',
			percent: 50,
			desc: '开始分包发送',
			module: 'firmware',
			packTotal: onceNum
		})
	} catch (e) { }
	const otaAckTimeout = Math.max(500, Number(blueConfig.otaAckTimeoutMs) || 15000)
	let allPacketsSucceeded = true
	let sentPackets = 0
	let failDesc = ''
	try {
		for (let i = 0; i < onceNum; i++) {
			const packIndex = i + 1
			const remaining = totalBytes - i * onceSize
			const chunkLen = Math.min(onceSize, remaining)
			let head = 'ota_data:'
			head += String(onceNum) + ':' // 总包数
			head += String(i) + ':' // 当前包号
			head += String(chunkLen) + ':' // 当前包长度
			const headBytes = new Uint8Array(encodeBleText(head))
			const frame = new ArrayBuffer(headBytes.length + chunkLen)
			const frameView = new Uint8Array(frame)
			frameView.set(headBytes, 0)
			const copied = copyArrayBufferRange(blueConfig.binData, frame, i * onceSize, headBytes.length, chunkLen)
			if (!copied) {
				console.error('[OTA] 拷贝分片失败，index=', i)
				allPacketsSucceeded = false
				failDesc = '拷贝分片失败'
				break
			}
				const sendLen = headBytes.length + chunkLen
				const dataBytes = frameView.subarray(headBytes.length, headBytes.length + chunkLen)
				const payloadHex = bytesToHexString(dataBytes)
				console.log(`[OTA] 发送 ota_data ${head}${payloadHex}`)
				try {
						await bleSendData(frame, deviceId, sendLen, chunkLen, { allowDuringOta: true })
						console.log(`[OTA] 第 ${packIndex}/${onceNum} 个数据包发送成功, len=${sendLen}, payload 长度:${chunkLen}`)
						try {
							const isLastPacket = packIndex === onceNum
							const ackTimeoutForPacket = isLastPacket
								? Math.max(500, Math.min(otaAckTimeout, 8000))
								: otaAckTimeout
							const ackResult = isLastPacket
								? await waitOtaDataAckOrDisconnect(deviceId, ackTimeoutForPacket, ackTimeoutForPacket)
								: { payload: await waitOtaDataAck(deviceId, ackTimeoutForPacket), via: 'ack' as const }
							const ackPayload = ackResult?.payload || {}
							if (ackPayload?.state && String(ackPayload.state).toLowerCase() !== 'succeed') {
							console.error('[OTA] ota_data_ack 返回失败', ackPayload)
							try { uni.$emit('otaProgress', { step: 'failed', percent: 0, desc: '设备返回 OTA 失败', module: 'firmware' }) } catch (e) { }
							allPacketsSucceeded = false
							failDesc = '设备返回 OTA 失败'
							break
						}
							if (isLastPacket && ackResult?.via === 'disconnect') {
								console.warn('[OTA] 最后一包通过断连判定成功（设备可能已重启）')
							}
					} catch (ackErr) {
						console.error('[OTA] 等待 ota_data_ack 超时', ackErr)
						try { uni.$emit('otaProgress', { step: 'failed', percent: 0, desc: '等待 OTA ACK 超时', module: 'firmware' }) } catch (e) { }
						allPacketsSucceeded = false
					failDesc = '等待 OTA ACK 超时'
					break
				}
				sentPackets = packIndex
				try {
					const percent = Math.min(99, Math.round((packIndex / onceNum) * 100))
					uni.$emit('otaProgress', {
						step: 'sending',
						percent,
						desc: `第 ${packIndex}/${onceNum} 个分包发送成功`,
						module: 'firmware',
						packIndex,
						packTotal: onceNum
					})
				} catch (e) { }
			} catch (error) {
				console.error('[OTA] 发送数据失败:', error)
				try { uni.$emit('otaProgress', { step: 'failed', percent: 0, desc: '发送分包失败', module: 'firmware' }) } catch (e) { }
				allPacketsSucceeded = false
				failDesc = '发送分包失败'
				break
			}
		}
			if (allPacketsSucceeded && sentPackets === onceNum) {
				// 仅全量成功后才上报 completed，避免失败场景误报 100%
				try {
					uni.$emit('otaProgress', {
						step: 'completed',
					percent: 100,
					desc: '分包发送完成，等待设备校验回包',
					module: 'firmware',
					packIndex: onceNum,
						packTotal: onceNum
					})
				} catch (e) { }
				const verifyGraceMs = 2000
				try {
					uni.$emit('otaProgress', {
						step: 'verify_wait',
						percent: 99,
						desc: `等待设备校验回包(${Math.round(verifyGraceMs / 1000)}s)`,
						module: 'firmware',
						packIndex: onceNum,
						packTotal: onceNum
					})
				} catch (e) { }
				try { await sleep(verifyGraceMs) } catch (_) { }
				const activeOtaDeviceId = blueConfig.bleConnectDevInfo?.[1] || deviceId
				if (isTargetBleConnected(activeOtaDeviceId)) {
					closeInWorkFail(activeOtaDeviceId)
				} else {
					console.log('[OTA] 设备已断开（可能重启），跳过主动断连')
				}
			} else {
			const percent = onceNum > 0 ? Math.min(99, Math.round((sentPackets / onceNum) * 100)) : 0
			try {
				uni.$emit('otaProgress', {
					step: 'failed',
					percent,
					desc: failDesc || 'OTA 发送中断',
					module: 'firmware',
					packIndex: sentPackets,
					packTotal: onceNum
				})
			} catch (e) { }
		}
		} finally {
			markDeviceOtaSending(deviceId, false)
		}
	}

// 从文本流中提取完整 JSON 对象/数组，并返回未完成尾巴
const extractJsonPayloadsFromText = (input: string) => {
	const text = String(input || '')
	const payloads: any[] = []
	let start = -1
	let depth = 0
	let inString = false
	let escaped = false
	for (let i = 0; i < text.length; i++) {
		const ch = text.charAt(i)
		if (start < 0) {
			if (ch === '{' || ch === '[') {
				start = i
				depth = 1
				inString = false
				escaped = false
			}
			continue
		}
		if (inString) {
			if (escaped) {
				escaped = false
			} else if (ch === '\\') {
				escaped = true
			} else if (ch === '"') {
				inString = false
			}
			continue
		}
		if (ch === '"') {
			inString = true
			continue
		}
		if (ch === '{' || ch === '[') {
			depth += 1
		} else if (ch === '}' || ch === ']') {
			depth -= 1
			if (depth === 0) {
				const raw = text.slice(start, i + 1)
				try {
					payloads.push(JSON.parse(raw))
				} catch (_) { }
				start = -1
			}
		}
	}
	const tail = start >= 0 ? text.slice(start) : ''
	return { payloads, tail }
}

// 开始 OTA 升级（组装包信息并触发下载与发送），参考老项目
const bleStartOtaUpgrade = (options : {
	bin_url : string
	versions : string
	md5_16 ?: string
	pack_size ?: number
}) => {
	// 额外防护：只有用户确认后才允许启动 OTA
	if (!blueConfig.ota?.userConfirmed) {
		console.warn('[OTA] 未经用户确认，不启动升级')
		try { uni.$emit('otaProgress', { step: 'blocked', percent: 0, desc: '未确认，取消升级', module: 'firmware' }) } catch (e) { }
		return
	}
	const deviceId = blueConfig.bleConnectDevInfo?.[1] || blueConfig.connectDeviceAddress
	if (!deviceId) {
		console.error('[OTA] 当前无已连接设备，无法发起升级')
		return
	}
	if (hasAnyOtaSending()) {
		if (isDeviceOtaSending(deviceId)) {
			console.warn('[OTA] 当前设备已有升级任务在进行，忽略本次请求', deviceId)
		} else {
			console.warn('[OTA] 已有其他设备升级任务在进行，当前请求已忽略', deviceId)
		}
		return
	}
	markDeviceOtaSending(deviceId, true)
	const { bin_url, versions, md5_16 = '', pack_size = 0 } = options || ({} as any)
	blueConfig.ota.bin_url = ensureFirmwareUrl(bin_url || blueConfig.ota.bin_url)
	blueConfig.ota.versions = versions || blueConfig.ota.versions
	blueConfig.ota.md5_16 = md5_16 || blueConfig.ota.md5_16
	if (pack_size > 0) {
		blueConfig.ota.pack_size = pack_size
	}
	// 组包信息（发送到设备端）
	// pack_num 将在读取文件后根据实际分片大小计算，这里先占位 0
	const info = {
		otp: 'ota',
		len: blueConfig.ota.pack_size || 0,
		md5_16: blueConfig.ota.md5_16 || '',
		versions: blueConfig.ota.versions || '',
		pack_num: (() => {
			const total = blueConfig.ota.pack_size || 0
			const onceSize = Math.max(1, OTA_CHUNK_LEN)
			if (total > 0) {
				return Math.ceil(total / onceSize)
			}
			return 0
		})()
	}
	const infoText = JSON.stringify(info)
	console.log('[OTA] 发送 OTA 包信息', infoText)
	bleSendAscii(infoText, deviceId, { allowDuringOta: true })
			.then(() => {
				console.log('[OTA] 包信息已写入，开始下载固件')
				try { uni.$emit('otaProgress', { step: 'start', percent: 10, desc: `OTA信息已写入，版本 ${blueConfig.ota.versions}`, module: 'firmware' }) } catch (e) { }
				try { uni.$emit('otaProgress', { step: 'downloading', percent: 10, desc: '开始下载固件', module: 'firmware' }) } catch (e) { }
				getBin(blueConfig.ota.bin_url, deviceId)
			})
			.catch((err) => {
				console.error('[OTA] 写入包信息失败', err)
				markDeviceOtaSending(deviceId, false)
				try { uni.$emit('otaProgress', { step: 'failed', percent: 0, desc: '写入OTA信息失败', module: 'firmware' }) } catch (e) { }
			})
}


const readLocalFile = async (filePath : string) => {
	const requestOnce = () => new Promise<UniApp.RequestSuccessCallbackResult>((resolve, reject) => {
		uni.request({
			url: filePath, // 例如: '/static/update.bin'
			method: 'GET',
			responseType: 'arraybuffer',
			success: resolve,
			fail: reject
		})
	})
	try {
		// 方法1: 读取项目内的静态资源文件
		const res = await requestOnce()
		console.log('文件读取成功:' + res.data);
		return res.data as ArrayBuffer;
	} catch (error : any) {
		console.error('读取文件失败:' + error?.cause + "  " + error?.message + "  " + error?.name + "  " + error?.stack);
		throw error;
	}
}



const bleGetUpdateBinData = async () => {
	let filePath = "./static/v0.0.1.bin"
	console.log(filePath)
	// readLocalFile( filePath )
	// return new Promise((resolve, reject) => {
	const fileManager = uni.getFileSystemManager();
	console.log('文件管理器获取成功: ' + !!fileManager);

	const testFileName = 'test_file.txt';
	const testContent = '这是一个测试文件内容';


}

/**
 * 重置蓝牙连接相关的状态变量
 * 在重新连接前调用，避免上一次连接的状态残留导致异常
 */
const resetBleConnectionState = () => {
	console.log('[BLE] resetBleConnectionState: 重置连接状态变量')
	stopBleHeartbeat('reset_ble_connection_state')
	
	// 清除 cont 相关定时器和状态
	if (blueConfig.contWatchdogTimer) {
		try { clearTimeout(blueConfig.contWatchdogTimer) } catch (_) {}
		blueConfig.contWatchdogTimer = 0
	}
	blueConfig.contRetryCount = 0
	blueConfig.contAwaitAck = false
	blueConfig.contAckReceived = false
	blueConfig.lastNotifyTs = 0
	
	// 清除 times_set 相关定时器和状态
	if (blueConfig.timesSetWatchdogTimer) {
		try { clearTimeout(blueConfig.timesSetWatchdogTimer) } catch (_) {}
		blueConfig.timesSetWatchdogTimer = 0
	}
	blueConfig.timesSetAwaitAck = false
	blueConfig.timesSetAckReceived = false
	blueConfig.timeSetAckCallback = null

	// 清除 OTA 相关定时器和状态
	resetAllOtaDeviceStates()
	blueConfig.rxJsonBuffer = ''
	
	// 重置连接重试控制
	clearConnectRetryTimer()
	blueConfig.connectRetryCount = 0
	blueConfig.connectRetryWindowStart = 0
	blueConfig.connectRetryTargetId = ''
	
	// 重置繁忙恢复节流
	blueConfig.busyRecovering = false
	blueConfig.lastBusyRecoverAt = 0

	// 【P0-3】从状态机同步连接状态
	syncIsConnectFromStateMachine()

	blueConfig.isListenCharacteristic = false
	blueConfig.isAbnormalDisconnect = false
	blueConfig.drivingCloseConnect = false
	
	// 重置特征值 ID（重连后会重新获取）
	blueConfig.notifyId = ""
	blueConfig.writeId = ""
	blueConfig.readId = ""
	blueConfig.indicateId = ""
	blueConfig.bleKey = ""
	
	// 重置写入类型偏好为默认值
	blueConfig.writeTypePrefer = "write"
	
	console.log('[BLE] resetBleConnectionState: 完成')
}







export default {
	checkBlueAuth,///检测蓝牙权限是否授权(蓝牙和地理位置权限)
	openBluetoothAdapter,// 打开蓝牙适配器
	closeBluetoothAdapter,// 关闭蓝牙适配器
	openBluetoothAdapterStateChange,// 打开监听蓝牙适配器状态变化
	offBluetoothAdapterStateChange,//关闭监听蓝牙适配器状态变化
	setScanDevicesConfigs,//设置蓝牙扫描规则
	startBluetoothDevicesDiscovery,// 打开蓝牙扫描
	stopBluetoothDevicesDiscovery,// 关闭蓝牙扫描
	getBlueDevices,// 获取蓝牙设备列表
	blueConfig,//蓝牙全局参数
	createBLEConnection,// 连接蓝牙设备
	closeBLEConnection,//关闭蓝牙连接
	openBLEConnectionStateChange,//开启监听蓝牙连接状态变化
	closeBluetoothAdapterStateChange,//关闭监听蓝牙连接状态变化
	getBLEDeviceServices,//获取服务并开启监听
	writeBLECharacteristicValue,//写入数据
	arrayBufferToHex,
	searchBlueAndConnect,//搜索蓝牙设备并连接
	reStartBlueConnection,//关闭旧连接，重新连接
	getBLEDeviceRSSI, //获取设备的RSSI信号
	bleBidingSucceed,//蓝牙绑定成功后的操作
	bleGetUpdateBinData,//获取升级BIN数据
	resetBleConnectionState,//重置蓝牙连接状态变量（重连前调用）
	// Loading 管理（由状态机控制，特殊情况可手动调用）
	showBleLoading: showBleLoadingFromStateMachine,
	hideBleLoading: hideBleLoadingFromStateMachine,
	// OTA 相关导出
	resetOtaStateForDevice,// 重置指定设备的 OTA 状态（删除设备时调用）
	bleStartOtaUpgrade,
	bleSendData
}
