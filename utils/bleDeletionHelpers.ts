/**
 * BLE 设备删除操作辅助工具
 *
 * 用于拆分 confirmDelete 超长函数，提取删除逻辑
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { normalizeDeviceIdentifier, isDeviceMatch, createDeviceMatcher } from '@/utils/bleDeviceHelpers'

/**
 * 删除目标信息
 */
export interface DeletionTarget {
	name: string
	deviceId: string
	rawDeviceId: string
	mappedId: string
	nameKey: string
	idKeys: string[]
}

/**
 * 删除步骤状态
 */
export interface DeletionStatus {
	success: boolean
	errorMsg?: string
	currentStep: number
	totalSteps: number
}

/**
 * 删除配置
 */
export interface DeletionConfig {
	maxRetries?: number
	retryDelay?: number
	onStepStart?: (step: string, index: number) => void
	onStepComplete?: (step: string, index: number) => void
	onStepError?: (step: string, index: number, error: any) => void
}

/**
 * 删除操作回调
 */
export interface DeletionCallbacks {
	onUnbindDevice?: (deviceName: string) => Promise<void>
	onCleanupBleSession?: (name: string, deviceId: string) => Promise<void>
	onMarkDeviceDeleted?: (deviceName: string) => void
	onClearDeviceDeletedMark?: (deviceName: string) => void
	onRemoveDeviceAddr?: (deviceName: string) => void
	onCancelAutoConnect?: () => void
	onDeletePendingUploads?: (deviceName: string) => void
	onPersistMyDevices?: () => void
}

/**
 * 本地存储清理回调
 */
export interface StorageCleanupCallbacks {
	getActiveDeviceForToday: () => any
	setActiveDeviceForToday: (value: any) => void
	getLastBleDevice: () => any
	setLastBleDevice: (value: any) => void
	getBlueConfig: () => any
	setMyDevices: (devices: any[]) => void
	setDevices: (devices: any[]) => void
	getBindingStatusCache: () => Record<string, any>
	setBindingStatusCache: (cache: Record<string, any>) => void
	getBindingStatusPending: () => Record<string, any>
	setBindingStatusPending: (pending: Record<string, any>) => void
	getRecentlyUnbound: () => Record<string, number>
	setRecentlyUnbound: (unbound: Record<string, number>) => void
	getBindingStatusVersion: () => number
	setBindingStatusVersion: (version: number) => void
	setIsConnected: (value: boolean) => void
	setHelloAcknowledged: (value: boolean) => void
	setSendEndAckWeJustReplied: (value: boolean) => void
	setConnectedDeviceName: (value: string) => void
	setDeviceIdForSync: (value: string) => void
	setLastDevice: (value: any) => void
}

/**
 * 标准化删除目标
 */
export function normalizeDeletionTarget(target: any): DeletionTarget | null {
	if (!target) {
		return null
	}

	const rawName = target.name || target.deviceName || ''
	const rawId = target.id || target.deviceId || ''
	const name = String(rawName || '').trim()
	const rawDeviceId = String(target.deviceId || '').trim()

	if (!name) {
		logger.storage.warn('设备名称为空，无法创建删除目标')
		return null
	}

	// 获取映射的设备ID
	let mappedId = ''
	try {
		// 这个函数应该从外部传入或从全局获取
		// 这里使用占位符，实际使用时需要注入
	} catch (_) {}

	// 生成匹配键
	const nameKey = name.toLowerCase()
	const idKeys = [rawId, rawDeviceId, mappedId]
		.map((val) => String(val || '').trim().toLowerCase())
		.filter(Boolean)

	return {
		name,
		deviceId: rawDeviceId || mappedId,
		rawDeviceId: String(rawId || '').trim(),
		mappedId,
		nameKey,
		idKeys
	}
}

/**
 * 创建设备匹配函数
 */
export function createDeviceMatcherForDeletion(target: DeletionTarget) {
	return (rawName: string, rawId: string): boolean => {
		const candidate = normalizeDeviceIdentifier(rawName, rawId)
		const targetIdentifier = normalizeDeviceIdentifier(target.name, target.deviceId, target.mappedId)
		return isDeviceMatch(targetIdentifier, candidate)
	}
}

/**
 * 过滤设备列表
 */
export function filterDeviceList<T extends Record<string, any>>(
	devices: T[],
	matcher: (rawName: string, rawId: string) => boolean
): T[] {
	if (!Array.isArray(devices)) return []
	return devices.filter((device) => {
		const itemName = String(device?.name || device?.deviceName || device?.localName || '').trim()
		const itemId = String(device?.deviceId || device?.id || '').trim()
		return !matcher(itemName, itemId)
	})
}

/**
 * 带重试的解绑操作
 */
export async function unbindDeviceWithRetry(
	deviceName: string,
	unbindFn: (deviceName: string) => Promise<void>,
	config?: DeletionConfig
): Promise<{ success: boolean; errorMsg?: string }> {
	const maxRetries = config?.maxRetries || 3
	const retryDelay = config?.retryDelay || 500
	let retryCount = 0
	let errorMsg = ''

	logger.storage.info('开始解绑云端设备', { deviceName, maxRetries })

	while (retryCount <= maxRetries) {
		try {
			if (config?.onStepStart) {
				config.onStepStart('解绑云端设备', retryCount)
			}

			await unbindFn(deviceName)

			if (config?.onStepComplete) {
				config.onStepComplete('解绑云端设备', retryCount)
			}

			logger.storage.info('云端解绑成功', { deviceName })
			return { success: true }
		} catch (error) {
			retryCount++
			logger.storage.warn('云端解绑失败', { error, retryCount, maxRetries })

			if (retryCount <= maxRetries) {
				await new Promise((resolve) => setTimeout(resolve, retryDelay))
			} else {
				errorMsg = '云端解绑失败，请检查网络后重试'
			}

			if (config?.onStepError) {
				config.onStepError('解绑云端设备', retryCount, error)
			}
		}
	}

	return { success: false, errorMsg }
}

/**
 * 清理绑定状态缓存
 */
export function cleanupBindingStatusCache(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks
): void {
	const keysToClear = [target.name, target.rawDeviceId, target.deviceId, target.mappedId]
		.map((k) => String(k || '').trim().toLowerCase())
		.filter(Boolean)

	const cache = callbacks.getBindingStatusCache()
	const pending = callbacks.getBindingStatusPending()
	const recentlyUnbound = callbacks.getRecentlyUnbound()
	const now = Date.now()

	keysToClear.forEach((k) => {
		delete cache[k]
		delete pending[k]
		recentlyUnbound[k] = now + 5 * 60 * 1000 // 5 分钟内允许重新绑定
	})

	callbacks.setBindingStatusCache(cache)
	callbacks.setBindingStatusPending(pending)
	callbacks.setRecentlyUnbound(recentlyUnbound)
	callbacks.setBindingStatusVersion(callbacks.getBindingStatusVersion() + 1)

	logger.storage.info('清理绑定状态缓存', { keysCleared: keysToClear.length })
}

/**
 * 清理活动设备存储
 */
export function cleanupActiveDeviceStorage(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks
): void {
	try {
		const active = callbacks.getActiveDeviceForToday()
		if (!active) return

		const activeName = String(active.deviceName || active.name || '').trim()
		const activeId = String(active.deviceId || active.id || '').trim()

		if (target.idKeys.includes(activeName.toLowerCase()) || target.idKeys.includes(activeId.toLowerCase())) {
			logger.storage.info('清理 ACTIVE_DEVICE_FOR_TODAY')
			callbacks.setActiveDeviceForToday(null)
			uni.removeStorageSync('ACTIVE_DEVICE_FOR_TODAY')
		}
	} catch (error) {
		logger.storage.error('清理活动设备存储失败', error)
	}
}

/**
 * 清理最后连接设备存储
 */
export function cleanupLastDeviceStorage(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks
): void {
	try {
		const last = callbacks.getLastBleDevice()
		if (!last) return

		const lastName = String(last.name || last.deviceName || '').trim()
		const lastId = String(last.id || last.deviceId || '').trim()

		if (target.idKeys.includes(lastName.toLowerCase()) || target.idKeys.includes(lastId.toLowerCase())) {
			logger.storage.info('清理 LAST_BLE_DEVICE')
			callbacks.setLastDevice(null)
			uni.removeStorageSync('LAST_BLE_DEVICE')
		}
	} catch (error) {
		logger.storage.error('清理最后连接设备存储失败', error)
	}
}

/**
 * 检查是否匹配当前连接
 */
export function isMatchCurrentConnection(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks
): boolean {
	const cfg = callbacks.getBlueConfig()
	if (!cfg) return false

	const currentId = String(callbacks.getDeviceIdForSync?.() || cfg.connectDeviceAddress || '').trim()
	const currentName = String(callbacks.getConnectedDeviceName?.() || cfg.deviceName || '').trim()

	const idMatches = target.idKeys.includes(currentId.toLowerCase())
	const nameMatches = target.nameKey === currentName.toLowerCase()

	return idMatches || nameMatches
}

/**
 * 清理蓝牙配置
 */
export function cleanupBlueConfig(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks
): void {
	const cfg = callbacks.getBlueConfig()
	if (!cfg) return

	const currentId = String(cfg.connectDeviceAddress || '').trim()
	const currentName = String(cfg.deviceName || '').trim()
	const targetIdKey = target.deviceId.toLowerCase()
	const targetNameKey = target.nameKey

	const idMatches = targetIdKey === currentId.toLowerCase()
	const nameMatches = targetNameKey === currentName.toLowerCase()

	if (!nameMatches && !idMatches) {
		return
	}

	logger.storage.info('清理 blueConfig')

	// 清理状态
	callbacks.setIsConnected(false)
	callbacks.setHelloAcknowledged(false)
	callbacks.setSendEndAckWeJustReplied(false)
	callbacks.setConnectedDeviceName('')
	callbacks.setDeviceIdForSync('')

	// 清理配置对象
	if (nameMatches) cfg.deviceName = ''
	if (idMatches || nameMatches) cfg.connectDeviceAddress = ''

	if (Array.isArray(cfg.bleConnectDevInfo)) {
		if (nameMatches) cfg.bleConnectDevInfo[0] = ''
		if (idMatches || nameMatches) cfg.bleConnectDevInfo[1] = ''
	}

	cfg.isConnect = false
	cfg.bleStartBinding = false
	cfg.bleStartConnect = false

	if (Array.isArray(cfg.bleConnectList)) {
		cfg.bleConnectList = cfg.bleConnectList.filter((item) => {
			if (!Array.isArray(item)) return true
			const itemName = String(item[0] || '').trim().toLowerCase()
			const itemId = String(item[1] || '').trim().toLowerCase()
			return itemName !== targetNameKey && itemId !== targetIdKey
		})
	}

	cfg.serviceId = ''
	cfg.notifyId = ''
	cfg.writeId = ''
	cfg.readId = ''
	cfg.indicateId = ''
	cfg.rxJsonBuffer = ''
}

/**
 * 清理设备注册时间
 */
export function cleanupDeviceRegistrationDates(target: DeletionTarget): void {
	try {
		const regDatesKey = 'BLE_DEVICE_REGISTRATION_DATES'
		const storedDates = uni.getStorageSync(regDatesKey) || {}
		if (storedDates[target.name]) {
			delete storedDates[target.name]
			uni.setStorageSync(regDatesKey, storedDates)
			logger.storage.info('已清理设备注册时间', { deviceName: target.name })
		}
	} catch (error) {
		logger.storage.error('清理设备注册时间失败', error)
	}
}

/**
 * 执行完整的本地数据清理
 */
export async function performLocalDataCleanup(
	target: DeletionTarget,
	callbacks: StorageCleanupCallbacks,
	deletionCallbacks: DeletionCallbacks,
	config?: DeletionConfig
): Promise<void> {
	const step = (name: string, fn: () => void | Promise<void>) => async (index: number) => {
		if (config?.onStepStart) config.onStepStart(name, index)
		logger.storage.info(`执行清理步骤: ${name}`)
		try {
			await fn()
			if (config?.onStepComplete) config.onStepComplete(name, index)
		} catch (error) {
			if (config?.onStepError) config.onStepError(name, index, error)
			logger.storage.error(`清理步骤失败: ${name}`, error)
		}
	}

	const matcher = createDeviceMatcherForDeletion(target)

	const steps = [
		step('过滤 myDevices', async () => {
			const myDevices = callbacks.getMyDevices?.() || []
			const filtered = filterDeviceList(myDevices, matcher)
			callbacks.setMyDevices(filtered)
		}),
		step('过滤 devices', async () => {
			const devices = callbacks.getDevices?.() || []
			const filtered = filterDeviceList(devices, matcher)
			callbacks.setDevices(filtered)
		}),
		step('清理绑定状态缓存', async () => {
			cleanupBindingStatusCache(target, callbacks)
		}),
		step('清除设备地址映射', async () => {
			deletionCallbacks.onRemoveDeviceAddr?.(target.name)
		}),
		step('取消自动连接', async () => {
			deletionCallbacks.onCancelAutoConnect?.()
		}),
		step('清理 ACTIVE_DEVICE_FOR_TODAY', async () => {
			cleanupActiveDeviceStorage(target, callbacks)
		}),
		step('清理 LAST_BLE_DEVICE', async () => {
			cleanupLastDeviceStorage(target, callbacks)
		}),
		step('清理 blueConfig', async () => {
			cleanupBlueConfig(target, callbacks)
		}),
		step('清理设备注册时间', async () => {
			cleanupDeviceRegistrationDates(target)
		}),
		step('清理待上报数据', async () => {
			deletionCallbacks.onDeletePendingUploads?.(target.name)
		}),
		step('持久化 myDevices', async () => {
			deletionCallbacks.onPersistMyDevices?.()
		}),
		step('清除删除标记', async () => {
			deletionCallbacks.onClearDeviceDeletedMark?.(target.name)
		})
	]

	for (let i = 0; i < steps.length; i++) {
		await steps[i](i)
	}

	logger.storage.info('本地数据清理完成', { totalSteps: steps.length })
}

/**
 * 执行完整的删除操作
 */
export async function performDeviceDeletion(
	target: any,
	callbacks: DeletionCallbacks & {
		getMyDevices: () => any[]
		setMyDevices: (devices: any[]) => void
		getDevices: () => any[]
		setDevices: (devices: any[]) => void
		// ... other storage callbacks
	},
	config?: DeletionConfig
): Promise<DeletionStatus> {
	const status: DeletionStatus = {
		success: false,
		currentStep: 0,
		totalSteps: 5
	}

	// 步骤 0: 标准化并验证目标
	status.currentStep = 0
	const normalizedTarget = normalizeDeletionTarget(target)
	if (!normalizedTarget) {
		status.errorMsg = '设备信息异常'
		return status
	}

	// 步骤 1: 标记设备为已删除
	status.currentStep = 1
	if (config?.onStepStart) config.onStepStart('标记设备为已删除', 1)
	try {
		callbacks.onMarkDeviceDeleted?.(normalizedTarget.name)
		if (config?.onStepComplete) config.onStepComplete('标记设备为已删除', 1)
	} catch (error) {
		logger.storage.error('标记设备删除失败', error)
	}

	// 步骤 2: 断开 BLE 连接
	status.currentStep = 2
	if (config?.onStepStart) config.onStepStart('断开 BLE 连接', 2)
	try {
		await callbacks.onCleanupBleSession?.(normalizedTarget.name, normalizedTarget.deviceId)
		if (config?.onStepComplete) config.onStepComplete('断开 BLE 连接', 2)
	} catch (error) {
		logger.storage.error('断开 BLE 连接失败', error)
		// 继续执行
	}

	// 步骤 3: 解绑云端设备
	status.currentStep = 3
	if (config?.onStepStart) config.onStepStart('解绑云端设备', 3)
	const unbindResult = await unbindDeviceWithRetry(
		normalizedTarget.name,
		async (deviceName) => {
			await callbacks.onUnbindDevice?.(deviceName)
		},
		config
	)

	if (!unbindResult.success) {
		status.errorMsg = unbindResult.errorMsg || '云端解绑失败'
		return status
	}

	if (config?.onStepComplete) config.onStepComplete('解绑云端设备', 3)

	// 步骤 4: 清理本地数据
	status.currentStep = 4
	if (config?.onStepStart) config.onStepStart('清理本地数据', 4)
	try {
		await performLocalDataCleanup(normalizedTarget, callbacks, callbacks, config)
		if (config?.onStepComplete) config.onStepComplete('清理本地数据', 4)
	} catch (error) {
		logger.storage.error('清理本地数据失败', error)
		status.errorMsg = '清理本地数据失败'
		return status
	}

	// 步骤 5: 完成
	status.currentStep = 5
	status.success = true

	logger.storage.info('设备删除完成', { deviceName: normalizedTarget.name })
	return status
}

/**
 * 创建简化的删除执行器（用于 Vue 组件）
 */
export function createDeletionExecutor(
	unbindFn: (deviceName: string) => Promise<void>,
	cleanupBleFn: (name: string, deviceId: string) => Promise<void>,
	storageCallbacks: StorageCleanupCallbacks
) {
	return async (
		target: any,
		additionalCallbacks: Partial<DeletionCallbacks> = {}
	): Promise<DeletionStatus> => {
		const callbacks: DeletionCallbacks & StorageCleanupCallbacks = {
			...storageCallbacks,
			onUnbindDevice: unbindFn,
			onCleanupBleSession: cleanupBleFn,
			...additionalCallbacks
		}

		return performDeviceDeletion(target, callbacks, {
			maxRetries: 3,
			retryDelay: 500
		})
	}
}
