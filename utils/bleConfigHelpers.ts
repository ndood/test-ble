/**
 * BLE 配置管理辅助工具
 *
 * 用于统一管理 blueConfig 的清理和更新操作
 */

import { logger, LogModule } from '@/utils/bleLogger'
import { getDeviceName, getDeviceId } from '@/types/bleTypes'

/**
 * 蓝牙配置接口
 */
export interface BlueConfig {
	// 连接状态
	isConnect?: boolean
	bleStartBinding?: boolean
	bleStartConnect?: boolean
	isSearch?: boolean
	isAdapter?: boolean

	// 设备信息
	deviceName?: string
	connectDeviceAddress?: string
	bleConnectDevInfo?: string[]

	// 服务 ID
	serviceId?: string
	bleStaticWorkId?: string

	// 特征 ID
	notifyId?: string
	writeId?: string
	readId?: string
	indicateId?: string

	// 连接列表
	bleConnectList?: Array<[string, string]>

	// 缓冲区
	rxJsonBuffer?: string

	// 其他
	productID?: string
}

/**
 * 配置清理选项
 */
export interface ConfigCleanupOptions {
	clearDeviceName?: boolean
	clearDeviceId?: boolean
	clearServiceIds?: boolean
	clearCharacteristicIds?: boolean
	clearConnectList?: boolean
	clearBuffer?: boolean
	resetConnectionState?: boolean
	removeFromConnectList?: string
}

/**
 * 配置更新
 */
export interface ConfigUpdate {
	deviceName?: string
	connectDeviceAddress?: string
	serviceId?: string
	productID?: string
	isConnect?: boolean
}

/**
 * 创建空配置
 */
export function createEmptyBlueConfig(): BlueConfig {
	return {
		isConnect: false,
		bleStartBinding: false,
		bleStartConnect: false,
		isSearch: false,
		isAdapter: false,
		deviceName: '',
		connectDeviceAddress: '',
		bleConnectDevInfo: ['', ''],
		serviceId: '',
		bleStaticWorkId: '',
		notifyId: '',
		writeId: '',
		readId: '',
		indicateId: '',
		bleConnectList: [],
		rxJsonBuffer: '',
		productID: ''
	}
}

/**
 * 验证配置对象
 */
export function isValidBlueConfig(config: any): config is BlueConfig {
	return (
		config &&
		typeof config === 'object'
	)
}

/**
 * 获取配置值（带默认值）
 */
export function getConfigValue<T>(config: BlueConfig | undefined, key: keyof BlueConfig, defaultValue: T): T {
	if (!config) {
		return defaultValue
	}
	const value = config[key]
	return value !== undefined ? (value as T) : defaultValue
}

/**
 * 清理配置
 */
export function cleanupBlueConfig(
	config: BlueConfig,
	options: ConfigCleanupOptions = {}
): void {
	if (!isValidBlueConfig(config)) {
		logger.storage.warn('无效的 blueConfig，跳过清理')
		return
	}

	const opts: Required<ConfigCleanupOptions> = {
		clearDeviceName: options.clearDeviceName ?? false,
		clearDeviceId: options.clearDeviceId ?? false,
		clearServiceIds: options.clearServiceIds ?? false,
		clearCharacteristicIds: options.clearCharacteristicIds ?? false,
		clearConnectList: options.clearConnectList ?? false,
		clearBuffer: options.clearBuffer ?? false,
		resetConnectionState: options.resetConnectionState ?? false,
		removeFromConnectList: options.removeFromConnectList ?? ''
	}

	// 清理设备名称
	if (opts.clearDeviceName) {
		config.deviceName = ''
		if (Array.isArray(config.bleConnectDevInfo) && config.bleConnectDevInfo.length > 0) {
			config.bleConnectDevInfo[0] = ''
		}
	}

	// 清理设备 ID
	if (opts.clearDeviceId) {
		config.connectDeviceAddress = ''
		if (Array.isArray(config.bleConnectDevInfo) && config.bleConnectDevInfo.length > 1) {
			config.bleConnectDevInfo[1] = ''
		}
	}

	// 清理服务 ID
	if (opts.clearServiceIds) {
		config.serviceId = ''
		config.bleStaticWorkId = ''
	}

	// 清理特征 ID
	if (opts.clearCharacteristicIds) {
		config.notifyId = ''
		config.writeId = ''
		config.readId = ''
		config.indicateId = ''
	}

	// 清理缓冲区
	if (opts.clearBuffer) {
		config.rxJsonBuffer = ''
	}

	// 重置连接状态
	if (opts.resetConnectionState) {
		config.isConnect = false
		config.bleStartBinding = false
		config.bleStartConnect = false
	}

	// 从连接列表中移除
	if (opts.removeFromConnectList && Array.isArray(config.bleConnectList)) {
		const targetKey = String(opts.removeFromConnectList).toLowerCase()
		config.bleConnectList = config.bleConnectList.filter((item) => {
			if (!Array.isArray(item) || item.length < 2) {
				return true
			}
			const nameKey = String(item[0] || '').toLowerCase()
			const idKey = String(item[1] || '').toLowerCase()
			return nameKey !== targetKey && idKey !== targetKey
		})
	}

	logger.storage.info('清理 blueConfig', opts)
}

/**
 * 清理配置（按设备匹配）
 */
export function cleanupBlueConfigForDevice(
	config: BlueConfig,
	target: { name?: string; deviceId?: string }
): void {
	if (!isValidBlueConfig(config)) {
		return
	}

	const targetNameKey = String(target.name || '').toLowerCase()
	const targetIdKey = String(target.deviceId || '').toLowerCase()

	const currentName = String(config.deviceName || '').toLowerCase()
	const currentId = String(config.connectDeviceAddress || '').toLowerCase()

	const nameMatches = targetNameKey && targetNameKey === currentName
	const idMatches = targetIdKey && targetIdKey === currentId

	if (!nameMatches && !idMatches) {
		return
	}

	// 匹配则清理
	cleanupBlueConfig(config, {
		clearDeviceName: nameMatches,
		clearDeviceId: idMatches || nameMatches,
		clearServiceIds: true,
		clearCharacteristicIds: true,
		clearBuffer: true,
		resetConnectionState: true,
		removeFromConnectList: targetNameKey || targetIdKey
	})
}

/**
 * 更新配置
 */
export function updateBlueConfig(
	config: BlueConfig,
	update: ConfigUpdate
): void {
	if (!isValidBlueConfig(config)) {
		logger.storage.warn('无效的 blueConfig，跳过更新')
		return
	}

	if (update.deviceName !== undefined) {
		config.deviceName = String(update.deviceName)
	}

	if (update.connectDeviceAddress !== undefined) {
		config.connectDeviceAddress = String(update.connectDeviceAddress)
	}

	if (update.serviceId !== undefined) {
		config.serviceId = String(update.serviceId)
	}

	if (update.productID !== undefined) {
		config.productID = String(update.productID)
	}

	if (update.isConnect !== undefined) {
		config.isConnect = update.isConnect
	}

	logger.storage.info('更新 blueConfig', update)
}

/**
 * 重置配置
 */
export function resetBlueConfig(config: BlueConfig): void {
	if (!isValidBlueConfig(config)) {
		return
	}

	const empty = createEmptyBlueConfig()

	for (const key of Object.keys(empty)) {
		;(config as any)[key] = (empty as any)[key]
	}

	logger.storage.info('重置 blueConfig')
}

/**
 * 检查配置是否匹配设备
 */
export function isConfigMatchDevice(
	config: BlueConfig,
	target: { name?: string; deviceId?: string }
): boolean {
	if (!isValidBlueConfig(config)) {
		return false
	}

	const targetNameKey = String(target.name || '').toLowerCase()
	const targetIdKey = String(target.deviceId || '').toLowerCase()

	const currentName = String(config.deviceName || '').toLowerCase()
	const currentId = String(config.connectDeviceAddress || '').toLowerCase()
	const infoName = String(config.bleConnectDevInfo?.[0] || '').toLowerCase()
	const infoId = String(config.bleConnectDevInfo?.[1] || '').toLowerCase()

	return (
		(targetNameKey && (targetNameKey === currentName || targetNameKey === infoName)) ||
		(targetIdKey && (targetIdKey === currentId || targetIdKey === infoId))
	)
}

/**
 * 获取配置中的设备信息
 */
export function getDeviceInfoFromConfig(config: BlueConfig): {
	deviceId: string
	deviceName: string
} | null {
	if (!isValidBlueConfig(config)) {
		return null
	}

	const deviceId = String(config.connectDeviceAddress || config.bleConnectDevInfo?.[1] || '').trim()
	const deviceName = String(config.deviceName || config.bleConnectDevInfo?.[0] || '').trim()

	if (!deviceId && !deviceName) {
		return null
	}

	return { deviceId, deviceName }
}

/**
 * 序列化配置（用于日志）
 */
export function serializeBlueConfig(config: BlueConfig): string {
	if (!isValidBlueConfig(config)) {
		return '{}'
	}

	const safe = {
		isConnect: config.isConnect,
		bleStartBinding: config.bleStartBinding,
		bleStartConnect: config.bleStartConnect,
		isSearch: config.isSearch,
		deviceName: config.deviceName || '',
		connectDeviceAddress: config.connectDeviceAddress || '',
		serviceId: config.serviceId || '',
		productID: config.productID || ''
	}

	return JSON.stringify(safe)
}

/**
 * 配置管理器
 */
export class BlueConfigManager {
	private config: BlueConfig

	constructor(initialConfig?: BlueConfig) {
		this.config = initialConfig || createEmptyBlueConfig()
	}

	/**
	 * 获取配置
	 */
	getConfig(): BlueConfig {
		return this.config
	}

	/**
	 * 设置配置
	 */
	setConfig(config: BlueConfig): void {
		if (isValidBlueConfig(config)) {
			this.config = config
		}
	}

	/**
	 * 清理配置
	 */
	cleanup(options?: ConfigCleanupOptions): void {
		cleanupBlueConfig(this.config, options)
	}

	/**
	 * 清理设备配置
	 */
	cleanupForDevice(target: { name?: string; deviceId?: string }): void {
		cleanupBlueConfigForDevice(this.config, target)
	}

	/**
	 * 更新配置
	 */
	update(update: ConfigUpdate): void {
		updateBlueConfig(this.config, update)
	}

	/**
	 * 重置配置
	 */
	reset(): void {
		resetBlueConfig(this.config)
	}

	/**
	 * 检查是否匹配设备
	 */
	isMatch(target: { name?: string; deviceId?: string }): boolean {
		return isConfigMatchDevice(this.config, target)
	}

	/**
	 * 获取设备信息
	 */
	getDeviceInfo(): ReturnType<typeof getDeviceInfoFromConfig> {
		return getDeviceInfoFromConfig(this.config)
	}

	/**
	 * 序列化
	 */
	serialize(): string {
		return serializeBlueConfig(this.config)
	}
}

/**
 * 创建配置管理器
 */
export function createBlueConfigManager(initialConfig?: BlueConfig): BlueConfigManager {
	return new BlueConfigManager(initialConfig)
}
