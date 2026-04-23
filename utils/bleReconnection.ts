/**
 * BLE 重新连接辅助工具
 *
 * 用于拆分 reconnectSpecific 等函数，提取重连逻辑
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { normalizeDeviceIdentifier, isDeviceMatch } from '@/utils/bleDeviceHelpers'
import { getDeviceName, getDeviceId } from '@/types/bleTypes'

/**
 * 重连状态
 */
export interface ReconnectState {
	loadingKey?: string
	loadingKeys: Set<string>
	lastAttempt: Map<string, number>
}

/**
 * 重连目标
 */
export interface ReconnectTarget {
	deviceId: string
	name: string
	reconnectKey?: string
	isAuto?: boolean
}

/**
 * 重连选项
 */
export interface ReconnectOptions {
	suppressAutoConnectMs?: number
	resetAdapter?: boolean
	timeoutMs?: number
	showLoading?: boolean
}

/**
 * 重连结果
 */
export interface ReconnectResult {
	started: boolean
	action: 'immediate' | 'resolve_by_name' | 'failed'
	error?: string
}

/**
 * 重连器上下文
 */
export interface ReconnectorContext {
	// 状态管理
	getReconnectState: () => ReconnectState
	setReconnectState: (state: Partial<ReconnectState>) => void
	// 设备地址映射
	getBleDeviceAddrByName: (name: string) => string
	// Loading 控制
	showBleLoading: (title: string) => void
	hideBleLoading: () => void
	setReconnectLoading: (key: string) => void
	clearReconnectLoading: (key: string) => void
	isReconnectLoading: (device: any) => boolean
	// 蓝牙配置
	getBlueConfig: () => any
	// 操作
	cancelAutoConnect: () => void
	suppressAutoConnectFor: (duration: number) => void
	handleReconnect: (device: ReconnectTarget) => void
	startResolveDeviceByName: (target: any, options?: any) => boolean
	removeDeviceFromAvailable: (deviceId: string) => void
}

/**
 * 生成重连键
 */
export function generateReconnectKey(device: any): string {
	const name = getDeviceName(device)
	const id = getDeviceId(device)
	const normalized = normalizeDeviceIdentifier(name, id)
	return normalized.nameKey || normalized.idKey || ''
}

/**
 * 检查是否正在重连
 */
export function isReconnecting(
	key: string,
	context: ReconnectorContext
): boolean {
	const state = context.getReconnectState()

	// 检查是否有其他设备正在重连
	if (state.loadingKey && state.loadingKey !== key) {
		return true
	}

	// 检查该设备是否正在重连
	return state.loadingKeys.has(key)
}

/**
 * 准备重连
 */
export function prepareReconnect(
	key: string,
	context: ReconnectorContext
): boolean {
	if (isReconnecting(key, context)) {
		logger.connection.warn('设备正在重连中', { key })
		return false
	}

	// 抑制自动连接
	try {
		context.cancelAutoConnect()
		context.suppressAutoConnectFor(30000)
	} catch (error) {
		logger.connection.error('抑制自动连接失败', error)
	}

	// 设置重连状态
	context.setReconnectLoading(key)
	context.setReconnectState({ loadingKey: key })

	logger.connection.info('准备重连', { key })

	return true
}

/**
 * 标准化重连目标
 */
export function normalizeReconnectTarget(
	device: any,
	context: ReconnectorContext
): ReconnectTarget | null {
	const name = getDeviceName(device)
	let deviceId = getDeviceId(device)

	if (!name && !deviceId) {
		logger.connection.warn('无效的重连目标', { device })
		return null
	}

	// 如果没有 deviceId，尝试通过名称获取
	if (!deviceId && name) {
		deviceId = context.getBleDeviceAddrByName(name)
	}

	// 如果 deviceId 和 nameKey 相同，清除 deviceId（可能是名称重复）
	if (deviceId) {
		const idKey = String(deviceId).toLowerCase()
		const nameKey = String(name).toLowerCase()
		if (idKey === nameKey) {
			deviceId = ''
		}
	}

	return {
		deviceId: String(deviceId || '').trim(),
		name: String(name || '').trim()
	}
}

/**
 * 执行立即重连
 */
export function executeImmediateReconnect(
	target: ReconnectTarget,
	context: ReconnectorContext
): ReconnectResult {
	if (!target.deviceId) {
		logger.connection.warn('重连目标缺少 deviceId', { target })
		return {
			started: false,
			action: 'failed',
			error: '设备ID缺失'
		}
	}

	logger.connection.info('执行立即重连', { deviceId: target.deviceId, deviceName: target.name })

	// 使用统一的重连流程
	context.handleReconnect(target)

	return {
		started: true,
		action: 'immediate'
	}
}

/**
 * 执行按名称解析重连
 */
export function executeResolveByNameReconnect(
	target: ReconnectTarget,
	reconnectKey: string,
	context: ReconnectorContext
): ReconnectResult {
	if (!target.name) {
		logger.connection.warn('重连目标缺少 name', { target })
		return {
			started: false,
			action: 'failed',
			error: '设备名称缺失'
		}
	}

	logger.connection.info('执行按名称解析重连', { deviceName: target.name })

	const ok = context.startResolveDeviceByName(target, { reconnectKey })
	if (!ok && reconnectKey) {
		context.clearReconnectLoading(reconnectKey)
	}

	return {
		started: ok,
		action: ok ? 'resolve_by_name' : 'failed'
	}
}

/**
 * 开始重连
 */
export function startReconnect(
	device: any,
	options: ReconnectOptions = {},
	context: ReconnectorContext
): ReconnectResult {
	// 生成重连键
	const reconnectKey = generateReconnectKey(device)
	if (!reconnectKey) {
		return {
			started: false,
			action: 'failed',
			error: '无效的设备信息'
		}
	}

	// 检查是否正在重连
	if (context.isReconnectLoading(device)) {
		logger.connection.info('设备已在重连中')
		return {
			started: false,
			action: 'failed',
			error: '设备正在重连中'
		}
	}

	// 准备重连
	if (!prepareReconnect(reconnectKey, context)) {
		// 有其他设备正在重连
		uni.showToast({ title: '正在连接中，请稍后', icon: 'none' })
		return {
			started: false,
			action: 'failed',
			error: '其他设备正在连接中'
		}
	}

	// 显示 loading
	if (options.showLoading !== false) {
		context.showBleLoading('正在连接蓝牙中...')
	}

	// 标准化重连目标
	const target = normalizeReconnectTarget(device, context)
	if (!target) {
		context.clearReconnectLoading(reconnectKey)
		return {
			started: false,
			action: 'failed',
			error: '无效的重连目标'
		}
	}

	// 添加 reconnectKey
	target.reconnectKey = reconnectKey

	// 如果有 deviceId，立即重连
	if (target.deviceId) {
		return executeImmediateReconnect(target, context)
	}

	// 否则按名称解析
	return executeResolveByNameReconnect(target, reconnectKey, context)
}

/**
 * 完成重连
 */
export function completeReconnect(
	key: string,
	success: boolean,
	context: ReconnectorContext
): void {
	const state = context.getReconnectState()

	// 清除重连状态
	if (state.loadingKey === key) {
		context.setReconnectState({ loadingKey: undefined })
	}

	state.loadingKeys.delete(key)

	// 隐藏 loading
	try {
		context.hideBleLoading()
	} catch (_) {}

	if (success) {
		logger.connection.info('重连成功', { key })
	} else {
		logger.connection.warn('重连失败', { key })
	}
}

/**
 * 取消所有重连
 */
export function cancelAllReconnects(context: ReconnectorContext): void {
	const state = context.getReconnectState()

	logger.connection.info('取消所有重连', { count: state.loadingKeys.size })

	for (const key of state.loadingKeys) {
		try {
			context.clearReconnectLoading(key)
		} catch (_) {}
	}

	state.loadingKeys.clear()
	context.setReconnectState({ loadingKey: undefined })

	try {
		context.hideBleLoading()
	} catch (_) {}
}

/**
 * 创建重连器（用于 Vue 组件）
 */
export function createReconnector(context: ReconnectorContext) {
	return {
		/**
		 * 开始重连
		 */
		reconnect: (device: any, options?: ReconnectOptions) => {
			return startReconnect(device, options, context)
		},

		/**
		 * 完成重连
		 */
		complete: (key: string, success: boolean) => {
			completeReconnect(key, success, context)
		},

		/**
		 * 取消所有重连
		 */
		cancelAll: () => {
			cancelAllReconnects(context)
		},

		/**
		 * 检查是否正在重连
		 */
		isReconnecting: (key: string) => {
			return isReconnecting(key, context)
		},

		/**
		 * 获取重连状态
		 */
		getState: () => {
			return context.getReconnectState()
		}
	}
}

/**
 * 重连节流器
 */
export class ReconnectThrottler {
	private lastAttempt = new Map<string, number>()
	private minInterval = 1000 // 最小重连间隔

	/**
	 * 检查是否可以重连
	 */
	canAttempt(key: string): boolean {
		const now = Date.now()
		const last = this.lastAttempt.get(key) || 0
		return now - last >= this.minInterval
	}

	/**
	 * 记录重连尝试
	 */
	recordAttempt(key: string): void {
		this.lastAttempt.set(key, Date.now())
	}

	/**
	 * 设置最小间隔
	 */
	setMinInterval(ms: number): void {
		this.minInterval = Math.max(0, ms)
	}

	/**
	 * 清除记录
	 */
	clear(): void {
		this.lastAttempt.clear()
	}

	/**
	 * 清除特定设备的记录
	 */
	clearKey(key: string): void {
		this.lastAttempt.delete(key)
	}
}

/**
 * 全局重连节流器
 */
export const reconnectThrottler = new ReconnectThrottler()
