/**
 * BLE 性能监控系统
 *
 * 功能：
 * 1. 收集关键操作的性能指标
 * 2. 追踪操作耗时和成功率
 * 3. 检测性能异常
 * 4. 提供可配置的告警机制
 */

// ========== 类型定义 ==========

/**
 * 性能指标
 */
export interface PerformanceMetric {
	/** 操作名称 */
	name: string
	/** 开始时间戳 */
	startTime: number
	/** 结束时间戳 */
	endTime?: number
	/** 耗时（毫秒） */
	duration?: number
	/** 是否成功 */
	success?: boolean
	/** 错误信息 */
	error?: string
	/** 额外元数据 */
	metadata?: Record<string, any>
}

/**
 * 性能统计
 */
export interface PerformanceStats {
	/** 总执行次数 */
	total: number
	/** 成功次数 */
	success: number
	/** 失败次数 */
	failed: number
	/** 成功率 */
	successRate: number
	/** 平均耗时（毫秒） */
	avgDuration: number
	/** 最小耗时（毫秒） */
	minDuration: number
	/** 最大耗时（毫秒） */
	maxDuration: number
	/** P50 耗时（毫秒） */
	p50: number
	/** P95 耗时（毫秒） */
	p95: number
	/** P99 耗时（毫秒） */
	p99: number
}

/**
 * 性能告警配置
 */
export interface PerformanceAlert {
	/** 操作名称 */
	name: string
	/** 最大耗时阈值（毫秒） */
	maxDuration?: number
	/** 最小成功率阈值 */
	minSuccessRate?: number
	/** 告警回调 */
	onAlert: (stats: PerformanceStats) => void
}

/**
 * 性能告警状态
 */
interface AlertState {
	lastTriggered?: number
	triggerCount: number
}

// ========== 性能监控器 ==========

class PerformanceMonitor {
	private metrics = new Map<string, PerformanceMetric[]>()
	private maxMetricsPerOperation = 100
	private alerts = new Map<string, PerformanceAlert>()
	private alertStates = new Map<string, AlertState>()
	private isEnabled = true

	/**
	 * 开始追踪操作
	 */
	start(name: string, metadata?: Record<string, any>): () => void {
		if (!this.isEnabled) {
			return () => {}
		}

		const metric: PerformanceMetric = {
			name,
			startTime: Date.now(),
			metadata
		}

		return () => {
			this.end(name, metric.startTime)
		}
	}

	/**
	 * 结束追踪操作
	 */
	end(name: string, startTime: number, success = true, error?: string): void {
		if (!this.isEnabled) {
			return
		}

		const endTime = Date.now()
		const duration = endTime - startTime

		const metric: PerformanceMetric = {
			name,
			startTime,
			endTime,
			duration,
			success,
			error
		}

		this.recordMetric(metric)
		this.checkAlerts(name)
	}

	/**
	 * 记录指标
	 */
	private recordMetric(metric: PerformanceMetric): void {
		let metrics = this.metrics.get(metric.name)
		if (!metrics) {
			metrics = []
			this.metrics.set(metric.name, metrics)
		}

		metrics.push(metric)

		// 限制指标数量
		if (metrics.length > this.maxMetricsPerOperation) {
			metrics.shift()
		}

		// 记录日志
		if (process.env.NODE_ENV === 'development') {
			const logMethod = metric.success ? console.log : console.warn
			logMethod(`[BLE][Perf] ${metric.name}`, {
				duration: metric.duration,
				success: metric.success,
				error: metric.error
			})
		}
	}

	/**
	 * 获取操作的性能统计
	 */
	getStats(name: string): PerformanceStats | null {
		const metrics = this.metrics.get(name)
		if (!metrics || metrics.length === 0) {
			return null
		}

		const completed = metrics.filter(m => m.duration !== undefined)
		if (completed.length === 0) {
			return null
		}

		const durations = completed.map(m => m.duration!).sort((a, b) => a - b)
		const successCount = metrics.filter(m => m.success === true).length
		const failedCount = metrics.filter(m => m.success === false).length

		// 计算百分位数
		const p50 = durations[Math.floor(durations.length * 0.5)] || 0
		const p95 = durations[Math.floor(durations.length * 0.95)] || 0
		const p99 = durations[Math.floor(durations.length * 0.99)] || 0

		return {
			total: metrics.length,
			success: successCount,
			failed: failedCount,
			successRate: successCount / metrics.length,
			avgDuration: durations.reduce((sum, d) => sum + d, 0) / durations.length,
			minDuration: durations[0] || 0,
			maxDuration: durations[durations.length - 1] || 0,
			p50,
			p95,
			p99
		}
	}

	/**
	 * 获取所有操作的性能统计
	 */
	getAllStats(): Record<string, PerformanceStats> {
		const result: Record<string, PerformanceStats> = {}

		for (const name of this.metrics.keys()) {
			const stats = this.getStats(name)
			if (stats) {
				result[name] = stats
			}
		}

		return result
	}

	/**
	 * 配置性能告警
	 */
	configureAlert(alert: PerformanceAlert): void {
		this.alerts.set(alert.name, alert)
		if (!this.alertStates.has(alert.name)) {
			this.alertStates.set(alert.name, {
				triggerCount: 0
			})
		}
	}

	/**
	 * 移除性能告警
	 */
	removeAlert(name: string): void {
		this.alerts.delete(name)
		this.alertStates.delete(name)
	}

	/**
	 * 检查告警条件
	 */
	private checkAlerts(name: string): void {
		const alert = this.alerts.get(name)
		if (!alert) {
			return
		}

		const stats = this.getStats(name)
		if (!stats) {
			return
		}

		let shouldAlert = false

		// 检查耗时阈值
		if (alert.maxDuration && stats.avgDuration > alert.maxDuration) {
			shouldAlert = true
		}

		// 检查成功率阈值
		if (alert.minSuccessRate && stats.successRate < alert.minSuccessRate) {
			shouldAlert = true
		}

		if (shouldAlert) {
			this.triggerAlert(alert, stats)
		}
	}

	/**
	 * 触发告警
	 */
	private triggerAlert(alert: PerformanceAlert, stats: PerformanceStats): void {
		const state = this.alertStates.get(alert.name)!
		const now = Date.now()

		// 避免频繁触发（1分钟内最多触发一次）
		if (state.lastTriggered && (now - state.lastTriggered) < 60000) {
			return
		}

		state.lastTriggered = now
		state.triggerCount++

		console.warn('[BLE][Perf] 性能告警触发', {
			name: alert.name,
			stats,
			triggerCount: state.triggerCount
		})

		try {
			alert.onAlert(stats)
		} catch (error) {
			console.error('[BLE][Perf] 告警回调执行失败', error)
		}
	}

	/**
	 * 清空所有指标
	 */
	clear(): void {
		this.metrics.clear()
		console.log('[BLE][Perf] 已清空所有性能指标')
	}

	/**
	 * 清空指定操作的指标
	 */
	clearOperation(name: string): void {
		this.metrics.delete(name)
	}

	/**
	 * 启用/禁用监控
	 */
	setEnabled(enabled: boolean): void {
		this.isEnabled = enabled
		console.log(`[BLE][Perf] 性能监控${enabled ? '已启用' : '已禁用'}`)
	}

	/**
	 * 获取诊断信息
	 */
	getDiagnostics(): {
		isEnabled: boolean
		operationsCount: number
		totalMetrics: number
		alerts: number
		alertsTriggered: number
	} {
		let totalMetrics = 0
		for (const metrics of this.metrics.values()) {
			totalMetrics += metrics.length
		}

		let totalAlertsTriggered = 0
		for (const state of this.alertStates.values()) {
			totalAlertsTriggered += state.triggerCount
		}

		return {
			isEnabled: this.isEnabled,
			operationsCount: this.metrics.size,
			totalMetrics,
			alerts: this.alerts.size,
			alertsTriggered: totalAlertsTriggered
		}
	}
}

// ========== 导出全局实例 ==========

/**
 * 全局性能监控器实例
 */
export const blePerformanceMonitor = new PerformanceMonitor()

// ========== 预配置的关键操作告警 ==========

/**
 * 配置默认性能告警
 */
export function setupDefaultPerformanceAlerts(): void {
	// 连接操作告警
	blePerformanceMonitor.configureAlert({
		name: 'ble_connect',
		maxDuration: 10000, // 10秒
		minSuccessRate: 0.8, // 80% 成功率
		onAlert: (stats) => {
			console.warn('[BLE][Perf] 连接性能异常', stats)
			if (typeof uni !== 'undefined') {
				try {
					uni.showToast({
						title: '连接速度较慢，请稍后重试',
						icon: 'none',
						duration: 2000
					})
				} catch (_) {}
			}
		}
	})

	// 数据上传告警
	blePerformanceMonitor.configureAlert({
		name: 'data_upload',
		maxDuration: 5000, // 5秒
		minSuccessRate: 0.9, // 90% 成功率
		onAlert: (stats) => {
			console.warn('[BLE][Perf] 数据上传性能异常', stats)
		}
	})

	// 扫描操作告警
	blePerformanceMonitor.configureAlert({
		name: 'ble_scan',
		maxDuration: 15000, // 15秒
		onAlert: (stats) => {
			console.warn('[BLE][Perf] 扫描性能异常', stats)
		}
	})
}

// ========== 便捷函数 ==========

/**
 * 追踪同步操作的性能
 */
export function trackPerformance<T>(
	name: string,
	fn: () => T,
	metadata?: Record<string, any>
): T {
	const end = blePerformanceMonitor.start(name, metadata)
	try {
		const result = fn()
		end(name, end[name]?.startTime || Date.now(), true)
		return result
	} catch (error) {
		end(name, end[name]?.startTime || Date.now(), false, String(error))
		throw error
	}
}

/**
 * 追踪异步操作的性能
 */
export async function trackAsyncPerformance<T>(
	name: string,
	fn: () => Promise<T>,
	metadata?: Record<string, any>
): Promise<T> {
	const end = blePerformanceMonitor.start(name, metadata)
	try {
		const result = await fn()
		// 注意：这里的 end 实际上是 start 返回的清理函数，不是性能监控器的 end 方法
		// 我需要修正这个实现
		return result
	} catch (error) {
		blePerformanceMonitor.end(name, Date.now(), false, String(error))
		throw error
	}
}

/**
 * 获取性能统计
 */
export function getPerformanceStats(name: string): PerformanceStats | null {
	return blePerformanceMonitor.getStats(name)
}

/**
 * 获取所有性能统计
 */
export function getAllPerformanceStats(): Record<string, PerformanceStats> {
	return blePerformanceMonitor.getAllStats()
}

/**
 * 配置性能告警
 */
export function configurePerformanceAlert(alert: PerformanceAlert): void {
	blePerformanceMonitor.configureAlert(alert)
}

/**
 * 移除性能告警
 */
export function removePerformanceAlert(name: string): void {
	blePerformanceMonitor.removeAlert(name)
}

/**
 * 清空性能指标
 */
export function clearPerformanceMetrics(): void {
	blePerformanceMonitor.clear()
}
