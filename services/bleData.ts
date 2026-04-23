import { devicePropertyLog, devicePropertyLogMultiIndex, propertySend } from '@/apis/module/device'
import extConfig from '@/config/extConfig'
import bluetoothCurd from '@/utils/bluetoothCurd'
// 导入错误处理器、性能监控器和状态机
import {
	bleErrorHandler,
	BleErrorCode,
	BleConnectionError,
	BleTimeoutError,
	BleDataError,
	withRetry,
	DEFAULT_RETRY_CONFIG
} from '@/utils/bleErrorHandler'
import {
	blePerformanceMonitor,
	trackAsyncPerformance,
	setupDefaultPerformanceAlerts
} from '@/utils/blePerformanceMonitor'
import {
	bleState,
	GlobalState,
	DeviceState,
	StateTransitionReason
} from '@/utils/bleUnifiedState'

// Compatibility aliases
const BleConnectionState = GlobalState

// 已删除设备名称集合（用于阻止已删除设备的数据上报）
const DELETED_DEVICES_KEY = 'BLE_DELETED_DEVICES'
const deletedDeviceNames = new Set<string>()

// 加载已删除设备列表
function loadDeletedDevices() {
	try {
		if (typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
			const stored = uni.getStorageSync(DELETED_DEVICES_KEY)
			if (Array.isArray(stored)) {
				stored.forEach((name) => deletedDeviceNames.add(String(name)))
			}
		}
	} catch (e) {
		console.warn('[BLE] 加载已删除设备列表失败', e)
	}
}

// 保存已删除设备列表
function saveDeletedDevices() {
	try {
		if (typeof uni !== 'undefined' && typeof uni.setStorageSync === 'function') {
			uni.setStorageSync(DELETED_DEVICES_KEY, Array.from(deletedDeviceNames))
		}
	} catch (e) {
		console.warn('[BLE] 保存已删除设备列表失败', e)
	}
}

// 标记设备为已删除
export function markDeviceAsDeleted(deviceName: string) {
	const name = String(deviceName || '').trim()
	if (name) {
		deletedDeviceNames.add(name)
		saveDeletedDevices()
		console.log('[BLE] 设备已标记为删除:', name)
	}
}

// 检查设备是否已删除
export function isDeviceDeleted(deviceName: string): boolean {
	const name = String(deviceName || '').trim()
	return deletedDeviceNames.has(name)
}

// 清除已删除设备标记（设备重新添加时调用）
export function clearDeviceDeletedMark(deviceName: string) {
	const name = String(deviceName || '').trim()
	if (name) {
		deletedDeviceNames.delete(name)
		saveDeletedDevices()
	}
}

// 初始化时加载已删除设备列表（延迟调用，确保 uni 已就绪）
let deletedDevicesLoaded = false
export function ensureDeletedDevicesLoaded() {
	if (deletedDevicesLoaded) return
	deletedDevicesLoaded = true
	loadDeletedDevices()
}

export type BlePacket = {
	otp?: string
	timestamp?: number
	data?: any
}

export type DailyMetrics = {
	step_total: number
	sleep_total: number
	lux_avg_day: number
	hr_avg_day: number
	lux_latest_day?: number
	hr_latest_day?: number
}

const HOURS_PER_DAY = 24
const HOUR_LABELS = Array.from({ length: HOURS_PER_DAY }, (_, idx) => `${String(idx).padStart(2, '0')}:00`)
const MS_PER_HOUR = 60 * 60 * 1000
const DEFAULT_SAMPLE_INTERVAL_SEC = 60
const LUX_SAMPLE_INTERVAL_SEC = 30
const DEFAULT_SLEEP_DAY_START_HOUR = 18

// ========== 工具函数 ==========

function resolveTimestampSeconds(raw?: number | null | string): number {
	const numeric = Number(raw)
	if (!Number.isFinite(numeric) || numeric <= 0) {
		return Math.floor(Date.now() / 1000)
	}
	return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric)
}

function toUnixMsFromSeconds(sec: number): number {
	if (!Number.isFinite(sec)) return Date.now()
	return Math.max(0, Math.floor(sec * 1000))
}

function toUnixMs(ts?: number | string | null): number | null {
	if (ts === null || ts === undefined) return null
	// 处理 ISO 字符串格式（如 "2026-01-23T01:00:00Z"）
	if (typeof ts === 'string') {
		const trimmed = ts.trim()
		if (!trimmed) return null
		// 尝试解析 ISO 日期字符串
		const parsed = Date.parse(trimmed)
		if (Number.isFinite(parsed)) return parsed
		// 尝试作为数字字符串处理
		const numeric = Number(trimmed)
		if (Number.isFinite(numeric)) {
			return numeric > 1e12 ? Math.floor(numeric) : Math.floor(numeric * 1000)
		}
		return null
	}
	if (!Number.isFinite(ts as number)) return null
	const value = ts as number
	return value > 1e12 ? Math.floor(value) : Math.floor(value * 1000)
}

function toFiniteNumber(value: any): number | null {
	if (value === null || typeof value === 'undefined') return null
	const num = Number(value)
	return Number.isFinite(num) ? num : null
}

function extractScalarSampleFromPacket(packet: BlePacket): number | null {
	if (!packet) return null
	const data = (packet as any).data
	const direct = toFiniteNumber(data)
	if (direct !== null) return direct
	if (!data || typeof data !== 'object') {
		const fallback = toFiniteNumber((packet as any)?.value ?? (packet as any)?.power ?? (packet as any)?.percent ?? (packet as any)?.battery)
		return fallback !== null ? fallback : null
	}
	const candidate = (data as any).value ?? (data as any).power ?? (data as any).percent ?? (data as any).battery
	if (Array.isArray(candidate)) return null
	const resolved = toFiniteNumber(candidate)
	return resolved !== null ? resolved : null
}

function extractNumericSamplesFromPacket(packet: BlePacket): number[] {
	const result: number[] = []
	if (!packet) return result
	const data = packet.data as any
	const candidateArrays: any[] = []
	if (Array.isArray(data)) {
		candidateArrays.push(data)
	}
	if (data && typeof data === 'object') {
		const keys = ['data', 'value', 'values', 'samples']
		keys.forEach((key) => {
			const arr = data[key]
			if (Array.isArray(arr)) candidateArrays.push(arr)
		})
	}
	candidateArrays.forEach((arr) => {
		arr.forEach((item: any) => {
			const num = Number(item)
			if (Number.isFinite(num)) result.push(num)
		})
	})
	if (!result.length) {
		const single = extractScalarSampleFromPacket(packet)
		if (single !== null) result.push(single)
	}
	return result
}

function toDayStartMs(dateKey: string): number {
	const parts = dateKey.split('-').map((segment) => Number(segment))
	if (parts.length !== 3) return Date.now()
	const [year, month, day] = parts
	const date = new Date(year, month - 1, day, 0, 0, 0, 0)
	return date.getTime()
}

function toDayRangeBounds(dateKey: string): { startMs: number; endExclusiveMs: number; apiEndMs: number } {
	const startMs = toDayStartMs(dateKey)
	const endExclusiveMs = startMs + HOURS_PER_DAY * MS_PER_HOUR
	const apiEndMs = endExclusiveMs + HOURS_PER_DAY * MS_PER_HOUR - 1
	return { startMs, endExclusiveMs, apiEndMs }
}

function formatDateKey(date: Date): string {
	const y = date.getFullYear()
	const m = String(date.getMonth() + 1).padStart(2, '0')
	const d = String(date.getDate()).padStart(2, '0')
	return `${y}-${m}-${d}`
}

function toSleepDayEndMs(dateKey: string): number {
	const dayStart = toDayStartMs(dateKey)
	return dayStart + getSleepDayStartHour() * MS_PER_HOUR
}

/**
 * 获取单日睡眠的范围
 * 例如 sleepDayStartHour=18，则 2026-01-30 的睡眠日范围是：
 * - startMs: 2026-01-29 18:00（逻辑开始，用于数据归属筛选）
 * - endMs: 2026-01-30 18:00（逻辑结束，用于数据归属筛选）
 * - apiEndMs: 2026-01-31 23:59:59.999（扩大 API 请求范围，确保不遗漏跨天数据）
 */
export function getSleepDayRange(dateKey: string): { startMs: number; endMs: number; apiEndMs: number } {
	const endMs = toSleepDayEndMs(dateKey)
	const startMs = endMs - HOURS_PER_DAY * MS_PER_HOUR

	// API 请求范围扩大到次日 23:59:59.999，确保能获取到跨天的睡眠数据
	const apiEndDate = new Date(toDayStartMs(dateKey))
	apiEndDate.setDate(apiEndDate.getDate() + 2)
	const apiEndMs = apiEndDate.getTime() - 1

	return { startMs, endMs, apiEndMs }
}

/**
 * 获取多日睡眠的 API 请求范围（扩大范围以确保不遗漏数据）
 *
 * 为了确保能获取到跨天的睡眠数据（如昨天 18:00 睡到今天 9:00），
 * API 请求范围需要扩大：
 * - startMs: 起始日期前一天的 00:00（确保能获取到前一天晚上开始的睡眠）
 * - endMs: 结束日期当天的 sleepDayStartHour（逻辑结束时间）
 * - apiEndMs: 结束日期次日的 23:59:59.999（扩大 API 请求范围）
 *
 * 例如查询 2026-01-27 到 2026-01-30 的睡眠：
 * - API 请求：2026-01-26 00:00 到 2026-01-31 23:59:59.999
 * - 逻辑筛选：2026-01-26 18:00 到 2026-01-30 18:00
 */
export function getSleepRangeForDays(startKey: string, endKey: string): { startMs: number; endMs: number; apiEndMs: number } {
	// 逻辑范围：用于数据归属筛选
	const startMs = getSleepDayRange(startKey).startMs
	const endMs = toSleepDayEndMs(endKey)

	// API 请求范围：扩大以确保不遗漏跨天数据
	// 从起始日期前一天的 00:00 开始请求
	const apiStartDate = new Date(toDayStartMs(startKey))
	apiStartDate.setDate(apiStartDate.getDate() - 1)
	const apiStartMs = apiStartDate.getTime()

	// 到结束日期次日的 23:59:59.999 结束请求
	const apiEndDate = new Date(toDayStartMs(endKey))
	apiEndDate.setDate(apiEndDate.getDate() + 2)
	const apiEndMs = apiEndDate.getTime() - 1

	return { startMs, endMs, apiEndMs }
}

export function getSleepDayKey(tsMs?: number): string {
	const base = Number.isFinite(tsMs as number) ? Number(tsMs) : Date.now()
	const date = new Date(base)
	if (date.getHours() >= getSleepDayStartHour()) {
		date.setDate(date.getDate() + 1)
	}
	return formatDateKey(date)
}

function clampTimestampToRange(ts: number, startMs: number, endExclusiveMs: number): number {
	if (ts < startMs) return startMs
	if (ts >= endExclusiveMs) return endExclusiveMs - 1
	return ts
}

function clampHourIndex(ts: number, startMs: number): number {
	const offset = Math.floor((ts - startMs) / MS_PER_HOUR)
	if (offset < 0) return 0
	if (offset >= HOURS_PER_DAY) return HOURS_PER_DAY - 1
	return offset
}

// ========== 云端身份解析 ==========

type CloudIdentity = {
	productID: string
	deviceName: string
}

function resolveCloudIdentity(): CloudIdentity | null {
	try {
		let productID = ''
		let deviceName = ''

		// 优先使用今日页面选择的设备（ACTIVE_DEVICE_FOR_TODAY）
		if (typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
			try {
				const activeDevice = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY')
				console.log('[BLE] resolveCloudIdentity: ACTIVE_DEVICE_FOR_TODAY =', activeDevice)
				if (activeDevice && activeDevice.deviceName) {
					deviceName = String(activeDevice.deviceName || '').trim()
					productID = String(activeDevice.productID || 'watch').trim()
					console.log('[BLE] resolveCloudIdentity: 使用今日页面选择的设备', { deviceName, productID })
				} else {
					console.log('[BLE] resolveCloudIdentity: ACTIVE_DEVICE_FOR_TODAY 为空或没有 deviceName')
				}
			} catch (e) {
				console.log('[BLE] 读取 ACTIVE_DEVICE_FOR_TODAY 失败', e)
			}
		}

		// 如果今日页面没有选择设备，则使用当前连接的设备
		if (!deviceName) {
			console.log('[BLE] resolveCloudIdentity: 今日页面没有选择设备，使用当前连接的设备')
			const config: any = bluetoothCurd?.blueConfig || {}
			productID = config?.productID || ''
			deviceName = config?.deviceName || ''

			// 清理和验证 deviceName
			deviceName = String(deviceName || '').trim()
			productID = String(productID || 'watch').trim()

			// 过滤无效值
			if (deviceName === 'null' || deviceName === 'undefined' || deviceName === '未知设备') {
				deviceName = ''
			}

			try {
				const nameFromDevInfo = String(config?.bleConnectDevInfo?.[0] || '').trim()
				if (!deviceName && nameFromDevInfo && nameFromDevInfo !== 'null' && nameFromDevInfo !== 'undefined') {
					deviceName = nameFromDevInfo
				}
			} catch (_) {}

			if (!deviceName && typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
				try {
					const last = uni.getStorageSync('LAST_BLE_DEVICE')
					if (last && last.name) {
						const lastName = String(last.name).trim()
						if (lastName !== 'null' && lastName !== 'undefined') {
							deviceName = lastName
						}
					}
				} catch (_) {}
			}

			console.log('[BLE] resolveCloudIdentity: 使用当前连接的设备', { deviceName, productID })
		}

		// 最终验证
		if (!deviceName) {
			console.warn('[BLE] resolveCloudIdentity: 设备名为空，无法获取设备标识', { productID, deviceName })
			return null
		}

		const result = { productID, deviceName }
		console.log('[BLE] resolveCloudIdentity: 返回设备标识', result)
		return result
	} catch (error) {
		console.warn('[BLE] resolveCloudIdentity failed', error)
		return null
	}
}

// ========== 蓝牙数据上报配置 ==========

type SeriesUploadConfig = {
	otps: string[]
	intervalSec: number
	propertyKey: 'heart_rate' | 'day_steps' | 'lux' | 'sleep_time' | 'power'
	valueFilter: (value: number) => boolean
	normalizeValue?: (value: number) => number
	buildPayload: (timestampMs: number, value: number) => Record<string, any> | null
}

const SERIES_UPLOAD_CONFIGS: SeriesUploadConfig[] = [
	{
		otps: ['hrrest2'],
		intervalSec: DEFAULT_SAMPLE_INTERVAL_SEC,
		propertyKey: 'heart_rate',
		valueFilter: (value) => Number.isFinite(value) && value >= 0 && value <= 300,
		normalizeValue: (value) => Math.round(value),
		buildPayload: (timestamp, value) => ({ heart_rate: { value, timestamp } })
	},
	{
		otps: ['day_steps', 'step_num'],
		intervalSec: DEFAULT_SAMPLE_INTERVAL_SEC,
		propertyKey: 'day_steps',
		valueFilter: (value) => Number.isFinite(value) && value >= 0,
		normalizeValue: (value) => Math.round(value),
		buildPayload: (timestamp, value) => ({ day_steps: { value, day: timestamp } })
	},
	{
		otps: ['lx', 'lux'],
		intervalSec: LUX_SAMPLE_INTERVAL_SEC,
		propertyKey: 'lux',
		valueFilter: (value) => Number.isFinite(value) && value >= 0 && value !== 65535,
		normalizeValue: (value) => Math.round(value),
		buildPayload: (timestamp, value) => ({ lux: { value, timestamp } })
	},
	{
		otps: ['sleep_time'],
		intervalSec: DEFAULT_SAMPLE_INTERVAL_SEC,
		propertyKey: 'sleep_time',
		valueFilter: (value) => Number.isFinite(value) && value >= 0,
		normalizeValue: (value) => Math.round(value),
		buildPayload: (timestamp, value) => ({
			sleep_time: { sleep_time: value, start_time: timestamp, stop_time: timestamp + value * 60 * 1000 }
		})
	},
	{
		otps: ['power'],
		intervalSec: DEFAULT_SAMPLE_INTERVAL_SEC,
		propertyKey: 'power',
		valueFilter: (value) => Number.isFinite(value) && value >= 0,
		normalizeValue: (value) => Math.round(value),
		buildPayload: (timestamp, value) => ({ power: { value, timestamp } })
	}
]

const SERIES_UPLOAD_CONFIG_MAP = new Map<string, SeriesUploadConfig>()
SERIES_UPLOAD_CONFIGS.forEach((config) => {
	config.otps.forEach((otp) => SERIES_UPLOAD_CONFIG_MAP.set(otp.toLowerCase(), config))
})

// ========== 蓝牙数据上报（收到 send_end 后统一上报） ==========

let seriesUploadQueue: Promise<void> = Promise.resolve()

// 待上报数据缓存：收到数据时先缓存，收到 send_end 后再统一上报
// 按设备隔离，避免跨设备数据污染：Map<deviceName, payloads[]>
let pendingUploadPayloadsMap = new Map<string, Record<string, any>[]>()

// 获取指定设备的待上报数据（如果未指定设备则返回所有设备的合并数据）
function getPendingUploads(deviceName?: string): Record<string, any>[] {
	if (deviceName) {
		return pendingUploadPayloadsMap.get(deviceName) || []
	}
	// 如果未指定设备，返回所有设备的合并数据（兼容旧逻辑）
	const all: Record<string, any>[] = []
	for (const payloads of pendingUploadPayloadsMap.values()) {
		all.push(...payloads)
	}
	return all
}

// 设置指定设备的待上报数据
function setPendingUploads(deviceName: string, payloads: Record<string, any>[]): void {
	pendingUploadPayloadsMap.set(deviceName, payloads)
}

// 向指定设备的待上报数据添加条目
function pushPendingUpload(deviceName: string, payload: Record<string, any>): void {
	const payloads = pendingUploadPayloadsMap.get(deviceName) || []
	payloads.push(payload)
	pendingUploadPayloadsMap.set(deviceName, payloads)
}

// 清空指定设备的待上报数据（内部函数）
function clearPendingUploadsInternal(deviceName?: string): void {
	if (deviceName) {
		pendingUploadPayloadsMap.delete(deviceName)
	} else {
		pendingUploadPayloadsMap.clear()
	}
}

// 获取待上报数据总数（所有设备）
async function getTotalPendingCount(): Promise<number> {
	// 优先从 SQLite 查询
	try {
		await ensureSqliteReady()
		return await sqliteGetCount()
	} catch (e) {
		console.warn('[BLE] 查询 SQLite 总数失败', e)
	}
	// 备用：从内存缓存统计
	let total = 0
	for (const payloads of pendingUploadPayloadsMap.values()) {
		total += payloads.length
	}
	return total
}

// 最大缓存条数
const MAX_CACHE_SIZE = 50000

import {
	initBleSqlite,
	sqliteInsertPendingUploads,
	sqliteSelectAllPendingUploads,
	sqliteDeleteByIds,
	sqliteDeleteByDevice,
	sqliteDeleteAllPendingUploads,
	sqliteCleanupOldData,
	sqliteGetCount
} from './bleSqlite'

let sqliteInitialized = false
let sqliteInitializing = false  // 添加初始化中标志

// 初始化 SQLite（延迟执行，避免阻塞启动）
async function ensureSqliteReady() {
	if (sqliteInitialized) return
	// 如果正在初始化，等待完成（防止并发初始化导致锁死）
	if (sqliteInitializing) {
		console.log('[BLE] SQLite 正在初始化中，等待...')
		// 等待最多 5 秒
		for (let i = 0; i < 50; i++) {
			await new Promise(r => setTimeout(r, 100))
			if (sqliteInitialized) return
		}
		console.warn('[BLE] SQLite 初始化等待超时')
		sqliteInitializing = false
		return
	}
	try {
		sqliteInitializing = true
		console.log('[BLE] SQLite 开始初始化')
		await initBleSqlite()
		sqliteInitialized = true
		sqliteInitializing = false
		console.log('[BLE] SQLite 初始化完成')
	} catch (e) {
		sqliteInitializing = false
		console.error('[BLE] SQLite 初始化失败:', e)
		throw e
	}
}

/**
 * 保存待上报缓存到 SQLite
 */
async function savePendingToStorage() {
	// 获取所有设备的待上报数据
	const allPayloads = getPendingUploads()
	const totalCount = await getTotalPendingCount()
	if (allPayloads.length === 0) {
		try {
			await ensureSqliteReady()
			await sqliteDeleteAllPendingUploads()
		} catch (e) {
			console.warn('[BLE] 清空 SQLite 失败', e)
		}
		return
	}

	const toSave = allPayloads.slice(-MAX_CACHE_SIZE)

	try {
		await ensureSqliteReady()
		// 清理旧数据（如果超过 50000 条）
		await sqliteCleanupOldData()

		// 获取当前设备标识
		const identity = resolveCloudIdentity()

		// 转换为 SQLite 格式并插入（使用payload中嵌入的设备信息）
		const insertItems = toSave.map(item => ({
			deviceName: String(item._deviceName || identity?.deviceName || ''),
			productId: String(item._productID || identity?.productID || ''),
			payload: item
		}))

		await sqliteInsertPendingUploads(insertItems)
		console.log(`[BLE] 已保存 ${insertItems.length} 条待上报数据到 SQLite 📄 [${identity.deviceName}]`)
	} catch (e) {
		console.warn('[BLE] SQLite 保存失败', e)
	}
}

/**
 * 从 SQLite 检查并清理已删除设备的数据
 * 现在数据直接存储在 SQLite，不需要恢复到内存
 */
async function restorePendingFromStorage(): Promise<number> {
	try {
		await ensureSqliteReady()
		const data = await sqliteSelectAllPendingUploads()

		// 检查并删除已删除设备的数据
		const deletedDevices = new Set<string>()
		for (const item of data) {
			const deviceName = String(item.deviceName || '').trim()
			const payloadDeviceName = String(item.payload._deviceName || deviceName || '').trim()
			if (payloadDeviceName && isDeviceDeleted(payloadDeviceName)) {
				deletedDevices.add(payloadDeviceName)
			}
		}

		// 删除已删除设备的数据
		for (const deviceName of deletedDevices) {
			console.log(`[BLE] 清理已删除设备的数据: ${deviceName}`)
			try {
				await sqliteDeleteByDevice(deviceName)
			} catch (e) {
				console.warn(`[BLE] 清理设备 ${deviceName} 数据失败`, e)
			}
		}

		const totalCount = await sqliteGetCount()
		console.log(`[BLE] SQLite 中当前有 ${totalCount} 条待上报数据`)
		return totalCount
	} catch (e) {
		console.warn('[BLE] 检查 SQLite 失败', e)
		return 0
	}
}

function enqueueSeriesPayloads(payloads: Record<string, any>[]): Promise<void> {
	if (!payloads.length) return Promise.resolve()
	seriesUploadQueue = seriesUploadQueue
		.then(() => uploadSeriesPayloads(payloads))
		.catch((error) => console.warn('[BLE] series upload queue failed', error))
	return seriesUploadQueue
}

async function uploadSeriesPayloads(payloads: Record<string, any>[]) {
	// 性能监控：开始追踪
	const perfEnd = blePerformanceMonitor.start('data_upload', { payloadCount: payloads.length })

	console.log(`[BLE] 📤 [UPLOAD] 准备上报...`)

	try {
		const identity = resolveCloudIdentity()
		if (!identity) {
			console.warn('[BLE] ⚠️  跳过属性上报：缺少设备标识')
			blePerformanceMonitor.end('data_upload', Date.now(), true)
			return
		}
		// 检查设备是否已删除，如果已删除则不上报
		if (isDeviceDeleted(identity.deviceName)) {
			console.log(`[BLE] ⚠️  设备已删除，跳过上报: ${identity.deviceName}`)
			blePerformanceMonitor.end('data_upload', Date.now(), true)
			return
		}
		console.log(`[BLE] 📤 [UPLOAD] 设备: ${identity.deviceName}, 共 ${payloads.length} 条数据`)

		const CONCURRENT_BATCH_SIZE = 10  // 每批并发10条
		let successCount = 0
		let failCount = 0

		// 分批处理，每批最多10条并发上报
		for (let batchStart = 0; batchStart < payloads.length; batchStart += CONCURRENT_BATCH_SIZE) {
			const batchEnd = Math.min(batchStart + CONCURRENT_BATCH_SIZE, payloads.length)
			const batch = payloads.slice(batchStart, batchEnd)

			console.log(`[BLE] 📤 [UPLOAD] 批次 ${batchStart + 1}-${batchEnd}/${payloads.length} 条，并发 ${batch.length} 条`)

			// 并发上报当前批次
			const results = await Promise.allSettled(batch.map(async (payload, idx) => {
			const globalIndex = batchStart + idx + 1
			// 清理内部字段（用于删除设备时过滤），避免发送到后端
			const cleanPayload = { ...payload }
			delete (cleanPayload as any)._deviceName
			delete (cleanPayload as any)._productID
			const dataTypes = Object.keys(cleanPayload).join(', ')
			const payloadJson = JSON.stringify(cleanPayload)
			console.log(`[BLE] 📤 [UPLOAD] 第 ${globalIndex}/${payloads.length} 条 (${dataTypes})`)
			console.log(`[BLE] 📤 [UPLOAD] 报文: ${payloadJson}`)

			// 使用重试机制包装数据上报
			try {
				await withRetry(async () => {
					return await propertySend({
						productID: identity.productID,
						deviceName: identity.deviceName,
						data: payloadJson,
						shadowControl: 4,
						hideLoading: true,
						hideToast: true,
						self: true
					} as any)
				}, {
					...DEFAULT_RETRY_CONFIG,
					maxRetries: 2, // 单条数据最多重试2次
					onRetry: (error, attempt) => {
						console.log(`[BLE] 🔄 [UPLOAD] 第 ${globalIndex} 条重试 ${attempt}/2`)
					}
				})
				console.log(`[BLE] ✅ [UPLOAD] 第 ${globalIndex} 条成功`)
				return { success: true, index: globalIndex }
			} catch (error) {
				// 使用统一错误处理器处理错误
				const bleError = bleErrorHandler.handle(error)
				console.warn(`[BLE] ❌ [UPLOAD] 第 ${globalIndex} 条失败 (${dataTypes}):`, bleError.getUserMessage())
				return { success: false, index: globalIndex, error: bleError }
			}
		}))

		// 统计本批次结果
		for (const result of results) {
			if (result.status === 'fulfilled' && result.value.success) {
				successCount++
			} else {
				failCount++
			}
		}
	}

	console.log(`[BLE] 📊 [UPLOAD] 完成: 总计 ${payloads.length} 条, 成功 ${successCount} 条, 失败 ${failCount} 条`)

	// 至少有一次上报成功时，通知前端刷新今日数据（后台也能收到）
	if (successCount > 0 && typeof uni !== 'undefined' && typeof uni.$emit === 'function') {
		try {
			const todayKey = formatDateKey(new Date())
			uni.$emit('bleDailyMetricsUpdated', { source: 'cloud', date: todayKey, trigger: 'silent' })
		} catch (emitErr) {
			console.log('[BLE] emit bleDailyMetricsUpdated failed', emitErr)
		}
	}

	// 性能监控：结束追踪
	blePerformanceMonitor.end('data_upload', Date.now(), failCount === 0)
	} catch (error) {
	// 错误处理：使用统一错误处理器
	bleErrorHandler.handle(error)
	// 性能监控：记录失败
	blePerformanceMonitor.end('data_upload', Date.now(), false, String(error))
	throw error
	}
}

// 将数据包转换为上报 payload 并缓存（不立即上报）
async function cacheSeriesPayload(packet: BlePacket, otp: string, sourceDeviceId?: string) {
	const config = SERIES_UPLOAD_CONFIG_MAP.get(otp)
	if (!config) return
	const samples = extractNumericSamplesFromPacket(packet)
	if (!samples.length) return

	// 优先使用数据源设备ID获取设备标识，否则使用当前连接设备
	let identity = resolveCloudIdentity()
	if (sourceDeviceId) {
		try {
			const myDevices = uni.getStorageSync('MY_DEVICES_CACHED') || []
			const sourceDevice = Array.isArray(myDevices) && myDevices.find((d: any) => {
				const dId = String(d?.deviceId || d?.id || '').trim()
				return dId === String(sourceDeviceId).trim()
			})
			if (sourceDevice) {
				const srcName = String(sourceDevice?.name || sourceDevice?.deviceName || '').trim()
				const srcId = String(sourceDevice?.deviceId || sourceDevice?.id || '').trim()
				const srcProductId = String(sourceDevice?.productID || 'watch').trim()
				if (srcName && srcName !== 'null' && srcName !== 'undefined' && srcName !== '未知设备') {
					identity = { deviceName: srcName, productID: srcProductId }
					console.log(`[BLE] 📌 使用数据源设备标识: ${srcName} (${srcProductId})`)
				}
			}
		} catch (e) {
			console.warn('[BLE] ⚠️  获取数据源设备标识失败，使用当前连接设备:', e)
		}
	}

	// 检查设备是否已删除，如果已删除则不缓存数据
	if (identity && isDeviceDeleted(identity.deviceName)) {
		console.log(`[BLE] ⚠️  设备已删除，跳过数据缓存: ${identity.deviceName}`)
		return
	}

	// 检查设备标识是否有效
	if (!identity) {
		console.warn('[BLE] ⚠️  设备标识为空，跳过数据缓存', {
			otp,
			deviceName: bluetoothCurd?.blueConfig?.deviceName,
			productID: bluetoothCurd?.blueConfig?.productID
		})
		return
	}

	// 优先使用设备时间戳，但如果设备时间不合法（如10年前），则使用手机当前时间
	let baseSeconds = resolveTimestampSeconds(packet.timestamp as number)
	const nowSec = Math.floor(Date.now() / 1000)
	const deviceTimeIsTooOld = (nowSec - baseSeconds) > 365 * 24 * 60 * 60  // 超过1年认为不合法
	if (deviceTimeIsTooOld || baseSeconds > nowSec + 300) {  // 时间错误或未来时间
		console.log(`[BLE] ⚠️  设备时间不合法 (timestamp=${packet.timestamp})，使用手机当前时间`)
		baseSeconds = nowSec
	}

	// 收集本包数据，批量插入 SQLite
	const batchPayloads: Array<Record<string, any>> = []
	samples.forEach((rawValue, idx) => {
		const normalized = config.normalizeValue ? config.normalizeValue(rawValue) : rawValue
		if (!config.valueFilter(normalized)) return
		const tsMs = toUnixMsFromSeconds(baseSeconds + config.intervalSec * idx)
		const payload = config.buildPayload(tsMs, normalized)
		if (payload) {
			// 在 payload 中添加设备标识，用于删除设备时过滤
			(payload as any)._deviceName = identity.deviceName
			;(payload as any)._productID = identity.productID
			batchPayloads.push(payload)
		}
	})

	// 批量插入本包数据到 SQLite
	if (batchPayloads.length > 0) {
		try {
			await ensureSqliteReady()
			const insertItems = batchPayloads.map(payload => ({
				deviceName: identity.deviceName,
				productId: identity.productID,
				payload
			}))
			await sqliteInsertPendingUploads(insertItems)
			console.log(`[BLE] ✅ 已插入 ${insertItems.length} 条数据到 SQLite 📄 [${identity.deviceName}]`)
		} catch (e) {
			// 插入失败，保留到内存缓存作为备份
			for (const payload of batchPayloads) {
				pushPendingUpload(identity.deviceName, payload)
			}
			console.log(`[BLE] ⚠️ SQLite 插入失败，已保存到内存缓存: ${batchPayloads.length} 条 📄 [${identity.deviceName}]`)
		}
	}
}

// ========== 蓝牙数据入口（缓存数据，等待 send_end 后上报） ==========

export async function ingestBlePacket(packet: BlePacket, deviceId?: string): Promise<void> {
	if (!packet) return
	const otpRaw = String(packet.otp || '')
	const otp = otpRaw.toLowerCase()
	console.log(`[BLE] 🔌 接收数据: otp=${otpRaw}, timestamp=${packet.timestamp}, deviceId=${deviceId}`)
	console.log(`[BLE] 🔌 原始数据包: ${JSON.stringify(packet)}`)
	// 缓存数据，等待 send_end 后统一上报（传递数据源设备ID）
	await cacheSeriesPayload(packet, otp, deviceId)
}

// 打印上报汇总
function printUploadSummary(payloads: Record<string, any>[]) {
	console.log(`[BLE] 📊 ========== 上报汇总开始 ==========`)
	const summary: Record<string, { count: number; samples: any[] }> = {}
	for (const payload of payloads) {
		for (const [key, value] of Object.entries(payload)) {
			if (!summary[key]) {
				summary[key] = { count: 0, samples: [] }
			}
			summary[key].count++
			// 只保存前3个和最后1个样本作为示例
			if (summary[key].samples.length < 3) {
				summary[key].samples.push(value)
			} else if (summary[key].samples.length === 3) {
				// 保持最后一个位置，稍后更新
			}
		}
	}

	// 更新每个类型的最后一个样本
	const lastPayloads = payloads.slice(-3)
	for (const payload of lastPayloads) {
		for (const [key, value] of Object.entries(payload)) {
			if (summary[key] && summary[key].samples.length > 0) {
				if (summary[key].samples.length === 3 && summary[key].samples[2] === undefined) {
					summary[key].samples[2] = value
				}
			}
		}
	}

	const sortedKeys = Object.keys(summary).sort((a, b) => summary[b].count - summary[a].count)
	console.log(`[BLE] 📦 本批次数据: 总计 ${payloads.length} 条`)
	for (const key of sortedKeys) {
		const { count, samples } = summary[key]
		console.log(`[BLE]   ├─ ${key}: ${count} 条`)
		// 显示前3个示例
		for (let i = 0; i < samples.length && i < 4; i++) {
			if (samples[i]) {
				const sampleJson = JSON.stringify(samples[i])
				if (i === 3) {
					console.log(`[BLE]   │  最后1个示例: ${sampleJson}`)
				} else {
					console.log(`[BLE]   │  示例${i + 1}: ${sampleJson}`)
				}
			}
		}
	}
	console.log(`[BLE] 📊 ========== 上报汇总结束 ==========`)
}

// 收到 send_end 后调用此方法，统一上报当前设备缓存的数据
export async function flushPendingUploads() {
	console.log(`[BLE] 🚀 [FLOW] ========== 开始上报流程 ==========`)

	// 获取当前设备标识
	const identity = resolveCloudIdentity()
	if (!identity) {
		console.warn('[BLE] ⚠️  跳过上报：缺少设备标识')
		return
	}

	// 检查设备是否已删除
	if (isDeviceDeleted(identity.deviceName)) {
		console.log(`[BLE] ⚠️  设备已删除，清空该设备待上报数据: ${identity.deviceName}`)
		try {
			await ensureSqliteReady()
			await sqliteDeleteByDevice(identity.deviceName)
			console.log(`[BLE] 已清空已删除设备 ${identity.deviceName} 的数据`)
		} catch (e) {
			console.error(`[BLE] 清空已删除设备数据失败:`, e)
		}
		return
	}

	// 从 SQLite 获取当前设备的待上报数据（包含 id），最多 600 条
	const MAX_UPLOAD_BATCH = 600
	let dataToUpload: Array<{ id: number; payload: Record<string, any> }> = []
	try {
		await ensureSqliteReady()
		const sqliteData = await sqliteSelectAllPendingUploads()
		// 只获取当前设备的数据（通过 payload._deviceName 过滤），最多 600 条
		const deviceData = sqliteData
			.filter(item => {
				const payloadDeviceName = String(item.payload._deviceName || '').trim()
				return payloadDeviceName === identity.deviceName
			})
			.slice(0, MAX_UPLOAD_BATCH)
		console.log(`[BLE] 🚀 [FLOW] 从 SQLite 读取到设备 ${identity.deviceName} 的 ${deviceData.length} 条数据`)
		dataToUpload = deviceData.map(item => ({ id: item.id, payload: item.payload }))
	} catch (e) {
		console.warn('[BLE] 获取 SQLite 数据失败', e)
	}

	// 如果没有数据，直接返回
	if (dataToUpload.length === 0) {
		console.log('[BLE] ⚠️  send_end 触发上报，但无缓存数据')
		return
	}

	// 提取 payload 和待删除的 ID
	const allPayloads = dataToUpload.map(d => d.payload)
	const idsToDelete = dataToUpload.map(d => d.id)

	console.log(`[BLE] 🚀 [FLOW] 收到 send_end, 准备上报 ${allPayloads.length} 条数据`)
	printUploadSummary(allPayloads)
	console.log(`[BLE] 🚀 [FLOW] 开始执行上报...`)
	await enqueueSeriesPayloads(allPayloads)
	console.log(`[BLE] ✅ [FLOW] ========== 上报流程完成 ==========`)

	// 上报成功后，直接删除本批次的数据
	try {
		await ensureSqliteReady()
		await sqliteDeleteByIds(idsToDelete)
		console.log(`[BLE] 🧹 [FLOW] 已删除本批次 ${idsToDelete.length} 条已上报数据`)
	} catch (e) {
		console.warn('[BLE] 删除已上报数据失败', e)
	}

	// 通知前端刷新今日数据
	if (typeof uni !== 'undefined' && typeof uni.$emit === 'function') {
		try {
			const todayKey = formatDateKey(new Date())
			console.log('[BLE] 📢 [FLOW] 触发 bleDailyMetricsUpdated 事件', { date: todayKey })
			uni.$emit('bleDailyMetricsUpdated', { source: 'cloud', date: todayKey, trigger: 'silent' })
		} catch (emitErr) {
			console.log('[BLE] emit bleDailyMetricsUpdated failed', emitErr)
		}
	}
}

// 清空缓存（用于断开连接或异常情况）
export async function clearPendingUploads() {
	const totalCount = await getTotalPendingCount()
	pendingUploadPayloadsMap.clear()  // 直接清空所有设备的内存缓存
	if (totalCount > 0) {
		console.log(`[BLE] 清空待上报缓存，共 ${totalCount} 条数据`)
	}

	// 从 SQLite 清空
	try {
		await ensureSqliteReady()
		const deleted = await sqliteDeleteAllPendingUploads()
		console.log(`[BLE] 已从 SQLite 清空 ${deleted} 条待上报数据`)
	} catch (e) {
		console.warn('[BLE] SQLite 清空失败', e)
	}
}

/**
 * 只清空内存缓存，不清空 SQLite
 * 用于新连接建立时，避免旧连接的内存数据混入，但保留 SQLite 中的数据继续上报
 */
export function clearPendingUploadsMemoryOnly() {
	pendingUploadPayloadsMap.clear()
	console.log(`[BLE] 清空内存待上报缓存（保留 SQLite 数据）`)
}

/**
 * 删除指定设备的待上报数据（用于删除设备时清理）
 * @param deviceName 要删除的设备名称
 */
export async function deleteDevicePendingUploads(deviceName: string): Promise<number> {
	if (!deviceName) return 0
	const targetName = String(deviceName).trim()
	if (!targetName) return 0

	// 删除内存中该设备的数据
	const beforeCount = await getTotalPendingCount()
	clearPendingUploadsInternal(targetName)
	const afterCount = await getTotalPendingCount()
	const filteredCount = beforeCount - afterCount

	// 从 SQLite 删除
	try {
		await ensureSqliteReady()
		const deleted = await sqliteDeleteByDevice(targetName)
		console.log(`[BLE] 已从 SQLite 删除设备 ${targetName} 的 ${deleted} 条待上报数据`)
	} catch (e) {
		console.warn('[BLE] SQLite 删除失败', e)
	}

	return filteredCount
}

/**
 * 保存待上报缓存到本地存储
 * 用于 app 切到后台时保存数据
 */
export async function savePendingUploadsToStorage() {
	try {
		await savePendingToStorage()
	} catch (e) {
		console.warn('[BLE] 保存失败', e)
	}
}

/**
 * 从本地存储恢复待上报缓存并上报
 * 用于 app 启动时恢复数据
 * @returns 恢复的数据条数
 */
export async function restorePendingUploadsFromStorage(): Promise<number> {
	try {
		const count = await restorePendingFromStorage()
		if (count > 0) {
			// 延迟上报，避免阻塞启动
			setTimeout(async () => {
				try {
					await flushPendingUploads()
				} catch (e) {
					console.error('[BLE] 恢复数据后上报失败', e)
				}
			}, 1000)
		}
		return count
	} catch (e) {
		console.warn('[BLE] 恢复失败', e)
		return 0
	}
}

export async function forceSyncAll(deviceId?: string) {
	void deviceId
	console.log('[BLE] forceSyncAll 被调用')
	console.log('[BLE] forceSyncAll: 当前缓存:', await getTotalPendingCount(), '条')

	// 检查设备标识
	const identity = resolveCloudIdentity()
	if (!identity) {
		console.warn('[BLE] forceSyncAll: 设备标识为空，跳过上报', {
			deviceName: bluetoothCurd?.blueConfig?.deviceName,
			productID: bluetoothCurd?.blueConfig?.productID
		})
		return
	}
	console.log('[BLE] forceSyncAll: 设备标识', identity)

	try {
		// 收到 send_end 后统一上报缓存的数据
		console.log('[BLE] forceSyncAll: 准备调用 flushPendingUploads')
		await flushPendingUploads()
		console.log('[BLE] forceSyncAll 完成')
	} catch (e) {
		console.error('[BLE] forceSyncAll 失败', e)
		throw e
	}
}

// ========== 图表数据类型 ==========

type ChartSeries = {
	categories: string[]
	values: number[]
}

export type ChartPayload = {
	exercise: ChartSeries
	sleep: ChartSeries
	light: ChartSeries
	heart: ChartSeries
}

type ChartKind = keyof ChartPayload
const ALL_CHART_KINDS: ChartKind[] = ['exercise', 'sleep', 'light', 'heart']

function createEmptyChartSeries(): ChartSeries {
	return { categories: [...HOUR_LABELS], values: new Array(HOURS_PER_DAY).fill(0) }
}

function createEmptyChartPayload(): ChartPayload {
	return {
		exercise: createEmptyChartSeries(),
		sleep: createEmptyChartSeries(),
		light: createEmptyChartSeries(),
		heart: createEmptyChartSeries()
	}
}

// ========== 云端数据解析 ==========

type PropertyLogEntry = {
	timestamp?: string | number
	value?: any
	[key: string]: any
}

function parsePropertyLogValue(raw: any): Record<string, any> {
	if (raw && typeof raw === 'object') return raw as Record<string, any>
	if (typeof raw === 'string') {
		const trimmed = raw.trim()
		if (!trimmed) return {}
		try {
			const parsed = JSON.parse(trimmed)
			return parsePropertyLogValue(parsed)
		} catch (_) {
			const num = Number(trimmed)
			return Number.isFinite(num) ? { value: num } : {}
		}
	}
	if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw } : {}
	return {}
}

function findTimestampCandidate(source: any, depth = 0): any {
	if (!source || typeof source !== 'object' || depth > 4) return null
	const primaryKeys = ['timestamp', 'ts', 'time']
	for (const key of primaryKeys) {
		if (Object.prototype.hasOwnProperty.call(source, key)) {
			return (source as any)[key]
		}
	}
	const fallbackKeys = ['start_time', 'startTime', 'begin_time', 'beginTime', 'stop_time', 'stopTime', 'end_time', 'endTime', 'day']
	for (const key of fallbackKeys) {
		if (Object.prototype.hasOwnProperty.call(source, key)) {
			return (source as any)[key]
		}
	}
	const nestedValue = (source as any).value
	if (nestedValue && typeof nestedValue === 'object') {
		const nested = findTimestampCandidate(nestedValue, depth + 1)
		if (nested !== null && nested !== undefined) return nested
	}
	const nestedKeys = ['heart_rate', 'lux', 'sleep_time', 'day_steps', 'power']
	for (const key of nestedKeys) {
		const child = (source as any)[key]
		if (child && typeof child === 'object') {
			const nested = findTimestampCandidate(child, depth + 1)
			if (nested !== null && nested !== undefined) return nested
		}
	}
	return null
}

function extractNumberField(source: any, keys: string[]): number | null {
	const direct = toFiniteNumber(source)
	if (direct !== null) return direct
	if (!source || typeof source !== 'object') return null
	for (const key of keys) {
		if (Object.prototype.hasOwnProperty.call(source, key)) {
			const candidate = toFiniteNumber(source[key])
			if (candidate !== null) return candidate
		}
	}
	if (Object.prototype.hasOwnProperty.call(source, 'value')) {
		return extractNumberField(source.value, keys)
	}
	return null
}

function resolveDeviceTimestampMs(entry: PropertyLogEntry): number | null {
	const parsed = parsePropertyLogValue(entry?.value)
	const nestedRaw = findTimestampCandidate(parsed)
	const nestedMs = toUnixMs(nestedRaw)
	if (nestedMs !== null) return nestedMs
	const directCandidates = [entry?.timestamp, (entry as any)?.ts, (entry as any)?.time]
	for (const candidate of directCandidates) {
		const ms = toUnixMs(candidate as any)
		if (ms !== null) return ms
	}
	return null
}

function collectSleepValueCandidates(parsed: any): any[] {
	if (!parsed || typeof parsed !== 'object') return [parsed]
	const candidates: any[] = []
	if (parsed.sleep_time && typeof parsed.sleep_time === 'object') {
		candidates.push(parsed.sleep_time)
	}
	candidates.push(parsed)
	if (parsed.value && typeof parsed.value === 'object') {
		candidates.push(parsed.value)
	}
	return candidates
}

function extractSleepField(parsed: any, keys: string[]): number | null {
	const candidates = collectSleepValueCandidates(parsed)
	for (const candidate of candidates) {
		const value = extractNumberField(candidate, keys)
		if (value !== null) return value
	}
	return null
}

function getEntryTimestampMs(entry: PropertyLogEntry, fallbackMs: number | null, startMs: number, endExclusiveMs: number): number | null {
	const parsed = parsePropertyLogValue(entry?.value)
	const nestedRaw = findTimestampCandidate(parsed)
	const nestedMs = toUnixMs(nestedRaw)
	if (nestedMs !== null) return clampTimestampToRange(nestedMs, startMs, endExclusiveMs)
	const directCandidates = [entry?.timestamp, (entry as any)?.ts, (entry as any)?.time]
	for (const candidate of directCandidates) {
		const ms = toUnixMs(candidate as any)
		if (ms !== null) return clampTimestampToRange(ms, startMs, endExclusiveMs)
	}
	if (fallbackMs !== null && Number.isFinite(fallbackMs)) {
		return clampTimestampToRange(fallbackMs, startMs, endExclusiveMs)
	}
	return null
}

// 最大合理睡眠时长：24小时（1440分钟）
const MAX_SLEEP_MINUTES = 24 * 60

function resolveSleepSegment(entry: PropertyLogEntry, rangeStartMs: number, rangeEndMs: number): { startMs: number; endMs: number } | null {
	const parsed = parsePropertyLogValue(entry?.value)
	const startRaw = extractSleepField(parsed, ['start_time', 'startTime', 'start', 'begin_time', 'beginTime', 'begin'])
	const stopRaw = extractSleepField(parsed, ['stop_time', 'stopTime', 'stop', 'end_time', 'endTime', 'end'])
	const minutesRaw = extractSleepField(parsed, ['sleep_time', 'sleepTime', 'duration', 'value', 'minutes'])

	// 过滤异常睡眠时长（超过24小时的数据明显是错误的）
	const minutes = minutesRaw !== null ? Number(minutesRaw) : null
	if (minutes !== null && (minutes < 0 || minutes > MAX_SLEEP_MINUTES)) {
		return null
	}

	let start = startRaw !== null ? toUnixMs(startRaw) : null
	let stop = stopRaw !== null ? toUnixMs(stopRaw) : null
	const fallbackTs = getEntryTimestampMs(entry, null, rangeStartMs, rangeEndMs)
	if (start === null && stop === null && fallbackTs !== null) stop = fallbackTs
	if (start === null && stop !== null && minutes !== null) start = stop - minutes * 60 * 1000
	if (stop === null && start !== null && minutes !== null) stop = start + minutes * 60 * 1000
	if (start === null || stop === null) return null
	const segmentStart = clampTimestampToRange(start, rangeStartMs, rangeEndMs)
	const segmentEnd = clampTimestampToRange(stop, rangeStartMs, rangeEndMs)
	if (!Number.isFinite(segmentStart) || !Number.isFinite(segmentEnd) || segmentEnd <= segmentStart) {
		return null
	}
	return { startMs: segmentStart, endMs: segmentEnd }
}

function extractPropertyLogList(resp: any): PropertyLogEntry[] {
	if (!resp) return []
	const list = Array.isArray(resp?.data?.list) ? resp.data.list : Array.isArray(resp?.list) ? resp.list : []
	return Array.isArray(list) ? (list as PropertyLogEntry[]) : []
}

function filterLogsByDeviceTime(logs: PropertyLogEntry[], startMs: number, endExclusiveMs: number): PropertyLogEntry[] {
	if (!Array.isArray(logs) || !logs.length) return []
	const endMs = endExclusiveMs - 1
	const filtered: PropertyLogEntry[] = []
	for (const entry of logs) {
		const ts = resolveDeviceTimestampMs(entry)
		if (ts === null) continue
		if (ts >= startMs && ts <= endMs) {
			if (entry && typeof entry === 'object') {
				;(entry as any).timestamp = ts
			}
			filtered.push(entry)
		}
	}
	return filtered
}

// ========== 云端图表数据构建 ==========

function buildCloudExerciseSeries(logs: PropertyLogEntry[], startMs: number, endExclusiveMs: number): ChartSeries {
	const categories = [...HOUR_LABELS]
	const values = new Array(HOURS_PER_DAY).fill(0)
	if (!Array.isArray(logs) || !logs.length) return { categories, values }
	const sorted = [...logs].sort((a, b) => {
		const tsA = getEntryTimestampMs(a, startMs, startMs, endExclusiveMs) ?? startMs
		const tsB = getEntryTimestampMs(b, startMs, startMs, endExclusiveMs) ?? startMs
		return tsA - tsB
	})
	let prevValue = 0
	let prevTs = startMs
	for (const entry of sorted) {
		const parsed = parsePropertyLogValue(entry?.value)
		const ts = getEntryTimestampMs(entry, prevTs, startMs, endExclusiveMs)
		if (ts === null) continue
		const currentRaw = extractNumberField(parsed, ['value', 'day_steps', 'daySteps', 'steps', 'step_count', 'stepCount'])
		if (currentRaw === null) { prevTs = ts; continue }
		const current = Number(currentRaw)
		if (!Number.isFinite(current)) { prevTs = ts; continue }
		let diff = current - prevValue
		if (current < prevValue) diff = current
		if (diff > 0) {
			const hourIdx = clampHourIndex(ts, startMs)
			values[hourIdx] += diff
		}
		prevValue = Math.max(current, 0)
		prevTs = ts
	}
	return { categories, values: values.map((v) => Math.max(0, Math.round(v))) }
}

function buildCloudSleepSeries(logs: PropertyLogEntry[], startMs: number, endExclusiveMs: number): ChartSeries {
	const categories = [...HOUR_LABELS]
	const values = new Array(HOURS_PER_DAY).fill(0)
	if (!Array.isArray(logs) || !logs.length) return { categories, values }
	for (const entry of logs) {
		const segment = resolveSleepSegment(entry, startMs, endExclusiveMs)
		if (!segment) continue
		let segmentStart = segment.startMs
		let segmentEnd = segment.endMs
		let cursor = segmentStart
		while (cursor < segmentEnd) {
			const hourIdx = clampHourIndex(cursor, startMs)
			const hourEnd = Math.min(segmentEnd, startMs + (hourIdx + 1) * MS_PER_HOUR)
			const overlapMinutes = (hourEnd - cursor) / 60000
			if (overlapMinutes > 0) values[hourIdx] += overlapMinutes
			cursor = hourEnd
		}
	}
	return { categories, values: values.map((v) => Number(v.toFixed(2))) }
}

export function sumSleepMinutesByDay(logs: any[], rangeStartMs: number, rangeEndMs: number): Record<string, number> {
	const totals: Record<string, number> = {}
	if (!Array.isArray(logs) || !logs.length) return totals
	const startMs = Number.isFinite(rangeStartMs) ? rangeStartMs : Date.now()
	const endMs = Number.isFinite(rangeEndMs) ? rangeEndMs : startMs
	if (endMs <= startMs) return totals
	for (const entry of logs) {
		const segment = resolveSleepSegment(entry as PropertyLogEntry, startMs, endMs)
		if (!segment) continue
		let cursor = segment.startMs
		const segmentEnd = segment.endMs
		while (cursor < segmentEnd) {
			const dayKey = getSleepDayKey(cursor)
			const dayEndMs = toSleepDayEndMs(dayKey)
			const sliceEnd = Math.min(segmentEnd, dayEndMs)
			const minutes = (sliceEnd - cursor) / 60000
			if (minutes > 0) {
				totals[dayKey] = (totals[dayKey] || 0) + minutes
			}
			cursor = sliceEnd
		}
	}
	return totals
}

function buildCloudHeartSeries(logs: PropertyLogEntry[], startMs: number, endExclusiveMs: number): ChartSeries {
	const categories = [...HOUR_LABELS]
	const firstValues = new Array(HOURS_PER_DAY).fill(null)
	if (!Array.isArray(logs) || !logs.length) return { categories, values: firstValues.map(() => 0) }

	console.log(`[BLE][CHART] buildCloudHeartSeries: 处理 ${logs.length} 条心率数据`)

	// 按时间排序，确保每小时的第一个数据是第一分钟的
	const sorted = [...logs].sort((a, b) => {
		const tsA = getEntryTimestampMs(a, startMs, startMs, endExclusiveMs) ?? startMs
		const tsB = getEntryTimestampMs(b, startMs, startMs, endExclusiveMs) ?? startMs
		return tsA - tsB
	})

	let processedCount = 0
	for (const entry of sorted) {
		const parsed = parsePropertyLogValue(entry?.value)
		const ts = getEntryTimestampMs(entry, null, startMs, endExclusiveMs)
		if (ts === null) continue
		const raw = extractNumberField(parsed, ['value', 'heart_rate', 'heartRate', 'hr', 'bpm'])
		if (raw === null) continue
		const val = Number(raw)
		// 心率上报中的 0 代表无效采样
		if (!Number.isFinite(val) || val <= 0 || val >= 300) continue
		const idx = clampHourIndex(ts, startMs)
		// 只取每小时的第一条数据（第一分钟的数据）
		if (firstValues[idx] === null) {
			firstValues[idx] = val
			processedCount++
		}
	}

	const values = firstValues.map(v => v !== null ? v : 0)

	console.log(`[BLE][CHART] buildCloudHeartSeries: 处理完成 ${processedCount} 个小时的数据`)

	return { categories, values }
}

function buildCloudLightSeries(logs: PropertyLogEntry[], startMs: number, endExclusiveMs: number): ChartSeries {
	const categories = [...HOUR_LABELS]
	const firstValues = new Array(HOURS_PER_DAY).fill(null)
	if (!Array.isArray(logs) || !logs.length) return { categories, values: firstValues.map(() => 0) }

	console.log(`[BLE][CHART] buildCloudLightSeries: 处理 ${logs.length} 条光照数据`)

	// 按时间排序，确保每小时的第一个数据是第一分钟的
	const sorted = [...logs].sort((a, b) => {
		const tsA = getEntryTimestampMs(a, startMs, startMs, endExclusiveMs) ?? startMs
		const tsB = getEntryTimestampMs(b, startMs, startMs, endExclusiveMs) ?? startMs
		return tsA - tsB
	})

	let processedCount = 0
	for (const entry of sorted) {
		const parsed = parsePropertyLogValue(entry?.value)
		const ts = getEntryTimestampMs(entry, null, startMs, endExclusiveMs)
		if (ts === null) continue
		const raw = extractNumberField(parsed, ['value', 'lux', 'lux_value', 'luxValue'])
		if (raw === null) continue
		const val = Number(raw)
		if (!Number.isFinite(val) || val === 65535 || val < 0) continue
		const idx = clampHourIndex(ts, startMs)
		// 只取每小时的第一条数据（第一分钟的数据）
		if (firstValues[idx] === null) {
			firstValues[idx] = val
			processedCount++
		}
	}

	const values = firstValues.map(v => v !== null ? v : 0)

	console.log(`[BLE][CHART] buildCloudLightSeries: 处理完成 ${processedCount} 个小时的数据`)

	return { categories, values }
}

// ========== 按小时分批查询图表数据 ==========

/**
 * 按小时分批查询数据，单次查询全天数据后按小时分组
 * @param identity 设备标识
 * @param dataID 数据ID（如 'heart_rate', 'lux'）
 * @param startMs 起始时间戳
 * @param endExclusiveMs 结束时间戳
 */
async function fetchHourlyData(
	identity: CloudIdentity,
	dataID: string,
	startMs: number,
	endExclusiveMs: number
): Promise<ChartSeries> {
	const categories = [...HOUR_LABELS]
	const values = new Array(HOURS_PER_DAY).fill(0)

	// 计算需要查询的小时数
	const now = Date.now()
	const isToday = Math.abs(now - startMs) < 24 * 60 * 60 * 1000
	const currentHour = isToday ? new Date().getHours() : 23

	console.log(`[BLE][CHART] fetchHourlyData: 并行查询 ${currentHour + 1} 个小时，limit=100，取最大值`)

	try {
		// 创建所有查询任务
		const tasks = []
		for (let hour = 0; hour <= currentHour; hour++) {
			const hourStartMs = startMs + hour * 60 * 60 * 1000
			const hourEndMs = hourStartMs + 60 * 60 * 1000 // 查询整个小时

			tasks.push(
				(async () => {
					try {
						const resp = await devicePropertyLog({
							productID: identity.productID,
							deviceName: identity.deviceName,
							dataID: dataID,
							timeStart: String(hourStartMs),
							timeEnd: String(hourEndMs),
							page: { page: 1, size: 100 },
							self: true,
							hideLoading: true
						})

						const list = extractPropertyLogList(resp)
						console.log(`[BLE][CHART] fetchHourlyData: 第 ${hour} 小时返回 ${list.length} 条数据`)

						// 找有效值的最大值（允许 0，因为光照 0 是有效的）
						let maxVal = 0
						let hasData = false
						for (const entry of list) {
							const parsed = parsePropertyLogValue(entry.value)
							let val = 0
							if (dataID === 'heart_rate') {
								const raw = extractNumberField(parsed, ['value', 'heart_rate', 'heartRate', 'hr', 'bpm'])
								val = Number(raw ?? 0)
								// 心率 > 0 才有效
								if (!Number.isFinite(val) || val <= 0 || val >= 300) continue
							} else if (dataID === 'lux') {
								const raw = extractNumberField(parsed, ['value', 'lux', 'lux_value', 'luxValue'])
								val = Number(raw ?? 0)
								// 光照允许 0（夜间或室内），过滤异常值 65535
								if (!Number.isFinite(val) || val === 65535 || val < 0) continue
							}
							hasData = true
							if (val > maxVal) {
								maxVal = val
							}
						}
						// 如果没有有效数据，保持 0
						if (!hasData) {
							maxVal = 0
						}

						console.log(`[BLE][CHART] fetchHourlyData: 第 ${hour} 小时最大值: ${maxVal}`)
						return { hour, value: maxVal }
					} catch (e) {
						console.log(`[BLE][CHART] fetchHourlyData: 第 ${hour} 小时查询失败`, e)
						return null
					}
				})()
			)
		}

		// 并行执行所有查询，等待所有完成
		const results = await Promise.all(tasks)

		// 填充结果
		for (const result of results) {
			if (result && result.value !== undefined) {
				values[result.hour] = result.value
			}
		}

		console.log(`[BLE][CHART] fetchHourlyData: 查询完成，数据:`, values)
	} catch (e) {
		console.log(`[BLE][CHART] fetchHourlyData: 查询失败`, e)
	}

	return { categories, values }
}

// ========== 从云端获取图表数据 ==========

async function fetchChartsFromCloud(dateKey: string, kinds: ChartKind[]): Promise<Partial<ChartPayload> | null> {
	const identity = resolveCloudIdentity()
	if (!identity) {
		console.warn(`[BLE][CHART] skip cloud fetch for ${dateKey}: missing product/device identity`)
		return null
	}
	// 检查设备是否已删除，如果已删除则不获取图表数据
	if (isDeviceDeleted(identity.deviceName)) {
		console.log(`[BLE][CHART] 设备已删除，跳过图表数据获取: ${identity.deviceName}`)
		return null
	}
	const requested = Array.from(new Set(kinds.filter((k): k is ChartKind => ALL_CHART_KINDS.includes(k))))
	if (!requested.length) return {}
	const { startMs, endExclusiveMs, apiEndMs } = toDayRangeBounds(dateKey)
	try {
		const baseReq = {
			productID: identity.productID,
			deviceName: identity.deviceName,
			timeStart: String(startMs),
			timeEnd: String(apiEndMs),
			self: true,
			hideLoading: true
		}
		const result: Partial<ChartPayload> = {}
		for (const kind of requested) {
			let series: ChartSeries | null = null
			switch (kind) {
				case 'exercise': {
					const resp = await devicePropertyLog({ ...baseReq, dataID: 'day_steps' })
					const list = filterLogsByDeviceTime(extractPropertyLogList(resp), startMs, endExclusiveMs)
					series = buildCloudExerciseSeries(list, startMs, endExclusiveMs)
					break
				}
				case 'sleep': {
					const resp = await devicePropertyLog({ ...baseReq, dataID: 'sleep_time' })
					const list = filterLogsByDeviceTime(extractPropertyLogList(resp), startMs, endExclusiveMs)
					series = buildCloudSleepSeries(list, startMs, endExclusiveMs)
					break
				}
				case 'heart': {
					// 改为按小时分批查询，每小时只查询第一分钟的数据
					series = await fetchHourlyData(identity, 'heart_rate', startMs, endExclusiveMs)
					break
				}
				case 'light': {
					// 改为按小时分批查询，每小时只查询第一分钟的数据
					series = await fetchHourlyData(identity, 'lux', startMs, endExclusiveMs)
					break
				}
			}
			if (series) result[kind] = series
		}
		return result
	} catch (error) {
		throw error
	}
}

// ========== 导出的图表加载函数 ==========

const chartCache = new Map<string, ChartPayload>()

export async function loadChartPayload(date: string, kinds: ChartKind[] = ALL_CHART_KINDS): Promise<ChartPayload | null> {
	const key = date || ''
	if (!key) return null
	const working = createEmptyChartPayload()
	try {
		const partial = await fetchChartsFromCloud(key, kinds)
		if (partial) {
			for (const kind of kinds) {
				const series = partial[kind]
				if (series) working[kind] = series
			}
		}
		return working
	} catch (error) {
		console.warn(`[BLE][CHART] cloud fetch failed for ${key}`, error)
		return createEmptyChartPayload()
	}
}

export async function fetchCharts(params: { date: string }): Promise<ChartPayload | null> {
	return loadChartPayload(params?.date || '')
}

export function clearChartCache(date?: string) {
	if (!date) {
		chartCache.clear()
		return
	}
	chartCache.delete(date)
}

// ========== 兼容旧接口（不再使用本地缓存） ==========

export function createEmptyMetrics(): DailyMetrics {
	return { step_total: 0, sleep_total: 0, lux_avg_day: 0, hr_avg_day: 0 }
}

export function getCalendarData(): any[] {
	return []
}

export function getMetrics(date: string): DailyMetrics | null {
	return null
}

export type RawDaySamples = {
	date: string
	metrics: DailyMetrics
	accelerometer: { x: number[]; y: number[]; z: number[] }
	lux: number[]
	heart: number[]
}

export function getRawDaySamples(dateKey?: string): RawDaySamples | null {
	return null
}

export function replaceFromStorage(days: any[]) {
	// 不再使用本地存储
}

export async function fetchDailySummary(params: { startDate: string; endDate: string }) {
	return []
}

export function exportSerializedDays(): any[] {
	return []
}

// ========== 兼容 buildDailyReportPayload（不再使用本地数据） ==========

export type DailyReportPayload = {
	heart_rate?: { timestamp: number; value: number }
	day_steps?: { day: number; value: number }
	sleep_time?: { sleep_time: number; start_time: number; stop_time: number }
	lux?: { timestamp: number; value: number }
}

export async function buildDailyReportPayload(dateKey?: string): Promise<DailyReportPayload | null> {
	// 不再从本地缓存构建，返回 null
	// 数据已通过 ingestBlePacket 缓存，收到 send_end 后统一上报云端
	return null
}
function resolveSleepDayStartHour(): number {
	const raw: any = (extConfig as any)?.sleepDayStartHour
	const numeric = Number(typeof raw === 'string' && raw.includes(':') ? raw.split(':')[0] : raw)
	if (!Number.isFinite(numeric)) return DEFAULT_SLEEP_DAY_START_HOUR
	const hour = Math.round(numeric)
	if (hour < 0 || hour > 23) return DEFAULT_SLEEP_DAY_START_HOUR
	return hour
}

export function getSleepDayStartHour(): number {
	return resolveSleepDayStartHour()
}

// ========== 监控和错误处理初始化 ==========

/**
 * 初始化 BLE 监控和错误处理系统
 * 应在应用启动时调用一次
 */
export function initBleMonitoring(): void {
	try {
		// 初始化性能监控和默认告警
		setupDefaultPerformanceAlerts()
		console.log('[BLE][Monitoring] 性能监控已初始化')
	} catch (error) {
		console.error('[BLE][Monitoring] 初始化失败', error)
	}
}

/**
 * 获取系统诊断信息
 * 用于调试和问题排查
 */
export function getBleSystemDiagnostics(): {
	stateMachine: ReturnType<typeof bleState.getDiagnostics>
	performance: ReturnType<typeof blePerformanceMonitor.getDiagnostics>
	errorStats: ReturnType<typeof bleErrorHandler.getStats>
} {
	return {
		stateMachine: bleState.getDiagnostics(),
		performance: blePerformanceMonitor.getDiagnostics(),
		errorStats: bleErrorHandler.getStats()
	}
}

/**
 * 手动触发图表刷新（带 loading 提示）
 * 用于用户主动刷新时显示 loading
 * @param date 可选日期，默认为今天
 */
export function triggerManualChartRefresh(date?: string) {
	if (typeof uni !== 'undefined' && typeof uni.$emit === 'function') {
		try {
			const todayKey = formatDateKey(new Date())
			uni.$emit('bleDailyMetricsUpdated', {
				source: 'cloud',
				date: date || todayKey,
				trigger: 'manual'
			})
			console.log('[BLE] triggerManualChartRefresh: 手动刷新图表，date=', date || todayKey)
		} catch (emitErr) {
			console.log('[BLE] triggerManualChartRefresh failed', emitErr)
		}
	}
}
