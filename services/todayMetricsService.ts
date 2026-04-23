/**
 * 今日指标统一服务
 *
 * 架构原则：
 * 1. 单一数据源：所有页面使用相同的数据获取逻辑
 * 2. 缓存一致性：确保主页和图表页数据同步
 * 3. 实时更新：通过事件机制及时刷新数据
 */

import { devicePropertyLog, devicePropertyLogMultiIndex } from '@/api/index'
import { formatDateKey } from '@/services/bleData'

// ========== 类型定义 ==========

export interface TodayMetrics {
	stepCount: number
	heartRate: number
	lux: number
	sleepMinutes?: number
	checkedToday: boolean
	lastUpdate: number
	dataSource: 'cache' | 'cloud'
}

export interface DeviceIdentity {
	productID: string
	deviceName: string
}

// ========== 缓存管理 ==========

const CACHE_TTL = 30 * 1000 // 30秒缓存
let cachedMetrics: TodayMetrics | null = null
let cacheTime: number = 0
let pendingRequest: Promise<TodayMetrics> | null = null

function isCacheValid(): boolean {
	return cachedMetrics !== null && (Date.now() - cacheTime) < CACHE_TTL
}

function setCache(metrics: TodayMetrics): void {
	cachedMetrics = metrics
	cacheTime = Date.now()
}

function clearCache(): void {
	cachedMetrics = null
	cacheTime = 0
}

// ========== 数据获取函数 ==========

/**
 * 获取今日指标（统一接口）
 *
 * 数据策略：
 * 1. 优先返回缓存（30秒内有效）
 * 2. 查询完整时间范围（00:00:00 → 当前时间+1小时）
 * 3. 对于光照/心率：返回今日最大值（而非最新值）
 * 4. 对于步数：返回累计值
 */
export async function getTodayMetrics(
	identity: DeviceIdentity,
	options: { forceRefresh?: boolean; showLoading?: boolean } = {}
): Promise<TodayMetrics> {
	// 检查缓存
	if (!options.forceRefresh && isCacheValid()) {
		console.log('[TodayMetrics] 使用缓存数据')
		return { ...cachedMetrics!, dataSource: 'cache' }
	}

	// 防止并发请求
	if (pendingRequest) {
		console.log('[TodayMetrics] 等待已有请求')
		return pendingRequest
	}

	pendingRequest = fetchTodayMetrics(identity, options)
		.finally(() => {
			pendingRequest = null
		})

	return pendingRequest
}

/**
 * 从云端获取今日指标
 */
async function fetchTodayMetrics(
	identity: DeviceIdentity,
	options: { showLoading?: boolean } = {}
): Promise<TodayMetrics> {
	const { productID, deviceName } = identity
	const todayKey = formatDateKey(new Date())

	// 计算时间范围：从00:00:00到当前时间+1小时（确保获取最新数据）
	const now = new Date()
	const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
	const endMs = now.getTime() + 60 * 60 * 1000 // +1小时缓冲

	console.log('[TodayMetrics] 查询时间范围:', {
		start: new Date(startMs).toLocaleString(),
		end: new Date(endMs).toLocaleString()
	})

	try {
		// 第一步：批量查询基础指标（步数、最新心率、最新光照）
		const baseReq = {
			reqs: [
				// 步数：获取累计值
				{ productID, deviceName, dataID: 'day_steps', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 100 } },
				// 心率：获取最新值
				{ productID, deviceName, dataID: 'heart_rate', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } },
				// 光照：获取今日最大值（需要增大size）
				{ productID, deviceName, dataID: 'lux', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 100 } },
				// 打卡状态
				{ productID, deviceName, dataID: 'punch_card_flg', timeStart: String(startMs), timeEnd: String(endMs), page: { page: 1, size: 1 } }
			],
			_t: Date.now(),
			timestamp: Date.now()
		}

		const baseResp = await devicePropertyLogMultiIndex({
			...baseReq,
			self: true,
			hideLoading: !options.showLoading
		})

		// 解析基础指标
		const lists = baseResp?.data?.data?.lists || baseResp?.data?.lists || []
		const allData: any[] = []
		for (const item of lists) {
			if (Array.isArray(item)) allData.push(...item)
			else if (item?.list) allData.push(...item.list)
		}

		// 步数：取最新累计值
		const stepsData = allData.filter((d) => d.dataID === 'day_steps')
		const stepCount = extractLatestValue(stepsData, 'value')

		// 心率：取最新值
		const heartData = allData.filter((d) => d.dataID === 'heart_rate')
		const heartRate = extractLatestValue(heartData, 'value')

		// 光照：取今日最大值（关键修复点）
		const luxData = allData.filter((d) => d.dataID === 'lux')
		const lux = extractMaximumValue(luxData, 'value')

		// 打卡状态
		const punchData = allData.filter((d) => d.dataID === 'punch_card_flg')
		const punchValue = extractLatestValue(punchData, 'value')
		const checkedToday = punchValue && punchValue !== '0' && punchValue !== 0

		// 第二步：单独查询睡眠数据（需要特殊时间范围）
		let sleepMinutes = 0
		try {
			// 睡眠使用跨日时间范围（前一日下午5点到今日下午5点）
			const sleepStartMs = startMs - 7 * 60 * 60 * 1000 // 前1日17:00
			const sleepEndMs = endMs + 7 * 60 * 60 * 1000 // 今日17:00
			const sleepResp = await devicePropertyLog({
				productID,
				deviceName,
				dataID: 'sleep_time',
				timeStart: String(sleepStartMs),
				timeEnd: String(sleepEndMs),
				self: true,
				hideLoading: true
			})
			const sleepList = sleepResp?.data?.list || []
			// 计算总睡眠分钟数
			sleepMinutes = sleepList.reduce((sum: number, item: any) => {
				const value = parseSleepValue(item.value)
				return sum + value
			}, 0)
		} catch (e) {
			console.warn('[TodayMetrics] 睡眠数据查询失败', e)
		}

		// 构建结果
		const metrics: TodayMetrics = {
			stepCount: Math.round(stepCount || 0),
			heartRate: Math.round(heartRate || 0),
			lux: Number((lux || 0).toFixed(1)),
			sleepMinutes: Math.round(sleepMinutes),
			checkedToday: Boolean(checkedToday),
			lastUpdate: Date.now(),
			dataSource: 'cloud'
		}

		console.log('[TodayMetrics] 查询结果:', metrics)

		// 更新缓存
		setCache(metrics)

		return metrics
	} catch (error) {
		console.error('[TodayMetrics] 查询失败', error)
		throw error
	}
}

/**
 * 提取最新值
 */
function extractLatestValue(data: any[], valueField: string = 'value'): number {
	if (!data.length) return 0
	// 按时间戳降序排序，取第一条
	const sorted = data.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
	const first = sorted[0]
	return parseNumberField(first, [valueField, 'data'])
}

/**
 * 提取最大值（用于光照）
 */
function extractMaximumValue(data: any[], valueField: string = 'value'): number {
	if (!data.length) return 0
	let maxVal = 0
	for (const item of data) {
		const val = parseNumberField(item, [valueField, 'data'])
		if (val > maxVal) maxVal = val
	}
	return maxVal
}

/**
 * 解析数字字段
 */
function parseNumberField(item: any, fields: string[]): number {
	if (!item) return 0
	for (const field of fields) {
		let value = item[field]
		if (value === undefined || value === null) continue

		// 处理字符串JSON
		if (typeof value === 'string') {
			try {
				const parsed = JSON.parse(value)
				value = parsed.value || parsed.lux || parsed.lux_value || parsed
			} catch {
				value = Number(value)
			}
		} else if (typeof value === 'object') {
			value = value.value || value.lux || value.lux_value
		}

		const num = Number(value)
		if (Number.isFinite(num)) return num
	}
	return 0
}

/**
 * 解析睡眠值
 */
function parseSleepValue(rawValue: any): number {
	if (!rawValue) return 0
	let value = rawValue
	if (typeof value === 'string') {
		try {
			const parsed = JSON.parse(value)
			value = parsed.sleep_time || parsed.value || parsed
		} catch {
			value = Number(value)
		}
	} else if (typeof value === 'object') {
		value = value.sleep_time || value.value
	}
	return Math.abs(Number(value) || 0)
}

// ========== 导出工具函数 ==========

/**
 * 清除缓存（用于强制刷新）
 */
export function invalidateMetricsCache(): void {
	clearCache()
	console.log('[TodayMetrics] 缓存已清除')
}

/**
 * 获取缓存的指标（如果有效）
 */
export function getCachedMetrics(): TodayMetrics | null {
	if (isCacheValid()) {
		return { ...cachedMetrics! }
	}
	return null
}

/**
 * 导出服务实例
 */
export const todayMetricsService = {
	getTodayMetrics,
	invalidateMetricsCache,
	getCachedMetrics
}
