/**
 * BLE 设备解析辅助工具
 *
 * 用于拆分 startResolveDeviceByName 超长函数，提取设备解析逻辑
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { normalizeDeviceIdentifier, isDeviceMatch } from '@/utils/bleDeviceHelpers'
import { getDeviceName, getDeviceId } from '@/types/bleTypes'

/**
 * 解析目标
 */
export interface ResolveTarget {
	name: string
	key: string
	reconnectKey?: string
	connectOnFound: boolean
	startedScan: boolean
	timeoutMs?: number
	startedAt?: number
}

/**
 * 解析选项
 */
export interface ResolveOptions {
	forceScan?: boolean
	connectOnFound?: boolean
	reconnectKey?: string
	timeoutMs?: number
}

/**
 * 解析结果
 */
export interface ResolveResult {
	success: boolean
	device?: {
		deviceId: string
		name: string
	}
	action: 'cached' | 'scanned' | 'pending' | 'failed'
	error?: string
}

/**
 * 解析器上下文
 */
export interface ResolverContext {
	// 设备列表
	getMyDevices: () => any[]
	getDevices: () => any[]
	// 设备地址映射
	getBleDeviceAddrByName: (name: string) => string
	// 状态管理
	getResolveByNameTarget: () => ResolveTarget | null
	setResolveByNameTarget: (target: ResolveTarget | null) => void
	getResolveByNameTimer: () => any
	setResolveByNameTimer: (timer: any) => void
	clearResolveByNameTimer: () => void
	// 蓝牙配置
	getBlueConfig: () => any
	// 操作
	showBleLoading: (title: string) => void
	hideBleLoading: () => void
	setReconnectLoading: (key: string) => void
	clearReconnectLoading: (key: string) => void
	stopAvailableScan: (reason: string) => void
	getShowAvailable: () => boolean
	// 连接操作
	handleReconnect: (device: { deviceId: string; name: string }) => void
	connectUsingSavedProfile: (device: { deviceId: string; name: string }, isAuto: boolean) => void
	ensureBleDiscovery: () => void
	getBlueDevices: () => void
}

/**
 * 标准化设备名称
 */
export function normalizeTargetName(name: string | any): string {
	if (typeof name === 'string') {
		return name.trim()
	}
	if (name && typeof name === 'object') {
		return String(name.name || name.deviceName || '').trim()
	}
	return ''
}

/**
 * 创建设备匹配器
 */
export function createDeviceMatcherForResolver(targetKey: string) {
	return (device: any): boolean => {
		const deviceName = getDeviceName(device)
		const deviceKey = String(deviceName || '').toLowerCase()
		return deviceKey === targetKey
	}
}

/**
 * 从 myDevices 查找设备
 */
export function findDeviceInMyDevices(
	targetName: string,
	context: ResolverContext
): { deviceId: string; name: string } | null {
	const targetKey = String(targetName || '').toLowerCase()
	const myDevices = context.getMyDevices() || []

	const existing = myDevices.find((d) => {
		const deviceName = getDeviceName(d)
		const deviceKey = String(deviceName || '').toLowerCase()
		return deviceKey === targetKey
	})

	if (existing) {
		const deviceId = existing.deviceId || context.getBleDeviceAddrByName(existing.name || targetName)
		if (deviceId) {
			return {
				deviceId,
				name: existing.name || targetName
			}
		}
	}

	return null
}

/**
 * 从扫描列表查找设备
 */
export function findDeviceInScannedDevices(
	targetName: string,
	context: ResolverContext
): { deviceId: string; name: string } | null {
	const targetKey = String(targetName || '').toLowerCase()
	const devices = context.getDevices() || []

	const cached = devices.find((d) => {
		const deviceName = getDeviceName(d)
		const deviceKey = String(deviceName || '').toLowerCase()
		return deviceKey === targetKey && (d?.deviceId || d?.id)
	})

	if (cached) {
		return {
			deviceId: cached.deviceId || cached.id || '',
			name: cached.name || cached.deviceName || cached.localName || targetName
		}
	}

	return null
}

/**
 * 开始扫描解析
 */
export function startScanForTarget(
	target: ResolveTarget,
	context: ResolverContext
): void {
	const cfg = context.getBlueConfig()
	const isSearching = Boolean(cfg?.isSearch)

	target.startedScan = target.startedScan || !isSearching

	if (target.startedScan) {
		try {
			context.ensureBleDiscovery()
		} catch (e) {
			logger.scan.error('ensureBleDiscovery 失败', e)
		}
		try {
			context.getBlueDevices()
		} catch (_) {}
	} else if (!isSearching) {
		try {
			context.ensureBleDiscovery()
		} catch (e) {
			logger.scan.error('ensureBleDiscovery 失败', e)
		}
	} else {
		try {
			context.getBlueDevices()
		} catch (_) {}
	}

	logger.scan.info('开始扫描解析设备', { targetName: target.name })
}

/**
 * 设置解析超时
 */
export function setResolveTimeout(
	target: ResolveTarget,
	context: ResolverContext,
	onTimeout: () => void
): void {
	const timeoutMs = Number(target.timeoutMs || 12000)

	context.clearResolveByNameTimer()

	const timer = setTimeout(() => {
		const current = context.getResolveByNameTarget()
		if (!current || current.key !== target.key) {
			return
		}

		logger.scan.warn('解析设备超时', { targetName: target.name, timeoutMs })

		context.setResolveByNameTarget(null)
		context.clearResolveByNameTimer()

		onTimeout()
	}, timeoutMs)

	context.setResolveByNameTimer(timer)
}

/**
 * 解析设备（核心逻辑）
 */
export function resolveDevice(
	targetName: string,
	options: ResolveOptions,
	context: ResolverContext
): ResolveResult {
	const trimmed = normalizeTargetName(targetName)

	if (!trimmed) {
		return {
			success: false,
			action: 'failed',
			error: '设备信息异常'
		}
	}

	const key = String(trimmed).toLowerCase()
	const reconnectKey = options.reconnectKey || key

	// 检查是否已在解析中
	const currentTarget = context.getResolveByNameTarget()
	if (currentTarget && currentTarget.key === key) {
		logger.scan.info('设备已在解析中', { targetName: trimmed })
		return {
			success: false,
			action: 'pending'
		}
	}

	// 步骤1：尝试从 myDevices 查找
	if (!options.forceScan) {
		const myDevice = findDeviceInMyDevices(trimmed, context)
		if (myDevice) {
			logger.scan.info('从 myDevices 找到设备', { deviceName: myDevice.name })
			context.handleReconnect(myDevice)
			return {
				success: true,
				device: myDevice,
				action: 'cached'
			}
		}
	}

	// 步骤2：尝试从扫描列表查找
	if (!options.forceScan) {
		const scannedDevice = findDeviceInScannedDevices(trimmed, context)
		if (scannedDevice) {
			logger.scan.info('从扫描列表找到设备', { deviceName: scannedDevice.name })
			// 通知设备已解析
			// context.handleBleDeviceResolved(scannedDevice)
			return {
				success: true,
				device: scannedDevice,
				action: 'scanned'
			}
		}
	}

	// 步骤3：需要扫描获取设备
	logger.scan.info('需要扫描查找设备', { targetName: trimmed })

	const target: ResolveTarget = {
		name: trimmed,
		key,
		reconnectKey,
		connectOnFound: options.connectOnFound !== false,
		startedScan: false,
		timeoutMs: options.timeoutMs || 12000,
		startedAt: Date.now()
	}

	context.setResolveByNameTarget(target)
	context.showBleLoading('正在连接蓝牙中...')

	// 设置超时
	setResolveTimeout(target, context, () => {
		context.hideBleLoading()
		context.clearReconnectLoading(reconnectKey || key)

		if (target.startedScan && !context.getShowAvailable()) {
			context.stopAvailableScan('resolve_by_name_timeout')
		}

		// 显示更友好的超时提示
		uni.showToast({
			title: '未找到设备，请确保设备已开机并在附近',
			icon: 'none',
			duration: 3000
		})
	})

	// 开始扫描
	startScanForTarget(target, context)

	return {
		success: false,
		action: 'pending'
	}
}

/**
 * 处理扫描到的设备（用于匹配解析目标）
 */
export function handleScannedDeviceForResolve(
	device: any,
	context: ResolverContext
): boolean {
	const target = context.getResolveByNameTarget()
	if (!target) {
		return false
	}

	const deviceName = getDeviceName(device)
	const deviceKey = String(deviceName || '').toLowerCase()

	if (deviceKey !== target.key) {
		return false
	}

	logger.scan.info('解析目标设备已找到', { targetName: target.name, deviceName })

	// 清除超时定时器
	context.clearResolveByNameTimer()

	// 清除解析目标
	context.setResolveByNameTarget(null)

	// 隐藏 loading
	context.hideBleLoading()

	// 清除重连状态
	context.clearReconnectLoading(target.reconnectKey || target.key)

	// 处理找到的设备
	const deviceId = getDeviceId(device)
	if (deviceId && target.connectOnFound) {
		context.handleReconnect({ deviceId, name: deviceName })
	}

	return true
}

/**
 * 取消解析
 */
export function cancelResolve(context: ResolverContext): void {
	const target = context.getResolveByNameTarget()
	if (!target) {
		return
	}

	logger.scan.info('取消设备解析', { targetName: target.name })

	context.clearResolveByNameTimer()
	context.setResolveByNameTarget(null)
	context.hideBleLoading()

	if (target.reconnectKey) {
		context.clearReconnectLoading(target.reconnectKey)
	}

	if (target.startedScan && !context.getShowAvailable()) {
		context.stopAvailableScan('resolve_cancelled')
	}
}

/**
 * 创建设备解析器（用于 Vue 组件）
 */
export function createDeviceResolver(context: ResolverContext) {
	return {
		/**
		 * 开始解析设备
		 */
		resolve: (targetName: string, options?: ResolveOptions) => {
			return resolveDevice(targetName, options || {}, context)
		},

		/**
		 * 处理扫描到的设备
		 */
		handleScannedDevice: (device: any) => {
			return handleScannedDeviceForResolve(device, context)
		},

		/**
		 * 取消解析
		 */
		cancel: () => {
			cancelResolve(context)
		},

		/**
		 * 获取当前解析目标
		 */
		getCurrentTarget: () => {
			return context.getResolveByNameTarget()
		}
	}
}
