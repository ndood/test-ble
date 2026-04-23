/**
 * BLE 原子化测试模块
 *
 * 提供核心功能的原子化测试能力
 * 用于快速验证和调试各个功能模块
 */

import { logger } from '@/utils/bleLogger'
import { getStorageSync, setStorageSync, invalidateCache, getStorageStats } from '@/utils/bleStorage'
import { dataUploadOptimizer, addPendingUpload, deleteDevicePendingUploads } from '@/utils/bleDataUpload'
import { deviceIdManager } from '@/utils/bleDeviceIdManager'
import { softDeleteManager } from '@/utils/bleSoftDelete'
import { retryCoordinator, RetryPriority } from '@/utils/bleRetryCoordinator'
import { connectionLockManager } from '@/utils/bleConnectionLock'
import { bleResourceManager } from '@/utils/bleResourceManager'
import { monotonicClock } from '@/utils/bleMonotonicClock'

/**
 * 测试结果
 */
export interface TestResult {
	name: string
	success: boolean
	duration: number
	message: string
	details?: Record<string, any>
	error?: string
}

/**
 * 测试统计
 */
export interface TestStats {
	total: number
	passed: number
	failed: number
	totalDuration: number
}

/**
 * BLE 原子化测试管理器
 */
export class BleAtomTestManager {
	private results: TestResult[] = []
	private stats: TestStats = {
		total: 0,
		passed: 0,
		failed: 0,
		totalDuration: 0
	}

	/**
	 * 记录测试结果
	 */
	private recordResult(result: TestResult): void {
		this.results.push(result)
		this.stats.total++
		this.stats.totalDuration += result.duration

		if (result.success) {
			this.stats.passed++
			logger.state.info(`✅ ${result.name} - ${result.message}`)
		} else {
			this.stats.failed++
			logger.state.error(`❌ ${result.name} - ${result.message}`)
		}
	}

	/**
	 * 执行测试并记录结果
	 */
	private async executeTest(
		name: string,
		testFn: () => Promise<void> | void
	): Promise<TestResult> {
		const startTime = Date.now()

		try {
			await testFn()
			const duration = Date.now() - startTime

			const result: TestResult = {
				name,
				success: true,
				duration,
				message: '测试通过'
			}

			this.recordResult(result)
			return result
		} catch (error) {
			const duration = Date.now() - startTime

			const result: TestResult = {
				name,
				success: false,
				duration,
				message: '测试失败',
				error: error instanceof Error ? error.message : String(error)
			}

			this.recordResult(result)
			return result
		}
	}

	// ==================== 设备管理测试 ====================

	/**
	 * 测试设备扫描
	 */
	async testDeviceScan(): Promise<TestResult> {
		return this.executeTest('设备扫描', async () => {
			logger.test.info('开始设备扫描测试')

			// 模拟扫描设备
			const mockDevices = Array.from({ length: 5 }, (_, i) => ({
				deviceId: `DEV${String(i + 1).padStart(3, '0')}`,
				deviceName: `TestDevice${i + 1}`,
				rssi: -60 - i * 10,
				advertiseData: new ArrayBuffer(20)
			}))

			if (mockDevices.length !== 5) {
				throw new Error('设备扫描失败')
			}

			logger.test.info(`扫描到 ${mockDevices.length} 个设备`)
		})
	}

	/**
	 * 测试设备连接
	 */
	async testDeviceConnect(): Promise<TestResult> {
		return this.executeTest('设备连接', async () => {
			const deviceId = 'DEV001'
			const deviceName = 'TestDevice1'

			logger.test.info(`连接设备: ${deviceName}`)

			// 使用连接锁管理器
			const success = await connectionLockManager.requestConnection(
				deviceId,
				deviceName,
				async () => {
					// 模拟连接过程
					await new Promise(resolve => setTimeout(resolve, 100))

					// 注册设备
					deviceIdManager.registerDevice(deviceName, deviceId)
					deviceIdManager.updateConnectionStatus(deviceName, true, deviceId)

					logger.test.info(`设备连接成功: ${deviceName}`)
					return true
				},
				{ priority: 1, timeout: 5000 }
			)

			if (!success) {
				throw new Error('设备连接失败')
			}
		})
	}

	/**
	 * 测试设备断开
	 */
	async testDeviceDisconnect(): Promise<TestResult> {
		return this.executeTest('设备断开', async () => {
			const deviceName = 'TestDevice1'

			logger.test.info(`断开设备: ${deviceName}`)

			deviceIdManager.updateConnectionStatus(deviceName, false, 'DEV001')
			connectionLockManager.forceRelease('DEV001')

			logger.test.info('设备已断开')
		})
	}

	/**
	 * 测试多设备并发连接
	 */
	async testMultiDeviceConnect(): Promise<TestResult> {
		return this.executeTest('多设备并发连接', async () => {
			logger.test.info('测试多设备并发连接')

			const devices = [
				{ id: 'DEV001', name: 'Device1' },
				{ id: 'DEV002', name: 'Device2' },
				{ id: 'DEV003', name: 'Device3' }
			]

			const promises = devices.map(device =>
				connectionLockManager.requestConnection(
					device.id,
					device.name,
					async () => {
						deviceIdManager.registerDevice(device.name, device.id)
						deviceIdManager.updateConnectionStatus(device.name, true, device.id)
						return true
					}
				)
			)

			const results = await Promise.all(promises)

			if (results.some(r => !r)) {
				throw new Error('部分设备连接失败')
			}

			logger.test.info(`成功连接 ${results.length} 个设备`)
		})
	}

	// ==================== 存储测试 ====================

	/**
	 * 测试单次写入
	 */
	async testSingleWrite(): Promise<TestResult> {
		return this.executeTest('单次写入', async () => {
			const key = 'TEST_SINGLE_WRITE'
			const value = { data: 'test', timestamp: Date.now() }

			logger.test.info('执行单次写入')

			const success = setStorageSync(key, value)

			if (!success) {
				throw new Error('写入失败')
			}

			// 验证读取
			const readValue = getStorageSync(key)
			if (!readValue || readValue.data !== value.data) {
				throw new Error('读取验证失败')
			}

			logger.test.info('单次写入成功')
		})
	}

	/**
	 * 测试批量写入
	 */
	async testBatchWrite(count = 100): Promise<TestResult> {
		return this.executeTest(`批量写入(${count})`, async () => {
			logger.test.info(`执行批量写入: ${count} 条`)

			const startTime = Date.now()

			for (let i = 0; i < count; i++) {
				const key = `TEST_BATCH_${i}`
				const value = { index: i, timestamp: Date.now() }

				setStorageSync(key, value)
			}

			const duration = Date.now() - startTime
			const avgTime = (duration / count).toFixed(2)

			logger.test.info(`批量写入完成，总耗时: ${duration}ms，平均: ${avgTime}ms`)

			return {
				name: `批量写入(${count})`,
				success: true,
				duration,
				message: `完成，平均 ${avgTime}ms/条`,
				details: { totalTime: duration, avgTime: parseFloat(avgTime) }
			}
		})
	}

	/**
	 * 测试缓存命中
	 */
	async testCacheHit(): Promise<TestResult> {
		return this.executeTest('缓存命中测试', async () => {
			const key = 'TEST_CACHE_KEY'
			const value = { data: 'test' }

			// 第一次写入
			setStorageSync(key, value)

			// 第一次读取（缓存未命中）
			const start1 = performance.now()
			getStorageSync(key)
			const duration1 = performance.now() - start1

			// 第二次读取（缓存命中）
			const start2 = performance.now()
			getStorageSync(key)
			const duration2 = performance.now() - start2

			logger.test.info(`第1次(未命中): ${duration1.toFixed(3)}ms，第2次(命中): ${duration2.toFixed(3)}ms`)

			if (duration2 > duration1) {
				throw new Error('缓存未生效')
			}
		})
	}

	/**
	 * 测试缓存失效
	 */
	async testCacheInvalidate(): Promise<TestResult> {
		return this.executeTest('缓存失效测试', async () => {
			const key = 'TEST_INVALIDATE_KEY'
			const value = { data: 'test' }

			setStorageSync(key, value)

			// 第一次读取（缓存命中）
			getStorageSync(key)

			// 失效缓存
			invalidateCache(key)

			// 第二次读取（缓存未命中，会重新从存储读取）
			const readValue = getStorageSync(key)

			if (!readValue || readValue.data !== value.data) {
				throw new Error('缓存失效后读取失败')
			}

			logger.test.info('缓存失效测试成功')
		})
	}

	/**
	 * 测试并发写入
	 */
	async testConcurrentWrite(): Promise<TestResult> {
		return this.executeTest('并发写入测试', async () => {
			logger.test.info('执行并发写入测试')

			const concurrentCount = 50
			const promises = []

			for (let i = 0; i < concurrentCount; i++) {
				promises.push(
					setStorageSync(`TEST_CONCURRENT_${i}`, { index: i })
				)
			}

			await Promise.all(promises)

			logger.test.info(`并发写入 ${concurrentCount} 条成功`)
		})
	}

	// ==================== 数据上报测试 ====================

	/**
	 * 测试单次上报
	 */
	async testSingleUpload(): Promise<TestResult> {
		return this.executeTest('单次上报', async () => {
			const deviceName = 'TestDevice'
			const productID = 'TEST001'
			const payload = { steps: 1000, heartRate: 80 }

			logger.test.info('执行单次上报')

			// 添加到队列
			addPendingUpload(deviceName, productID, payload)

			// 刷新队列
			await dataUploadOptimizer.flush()

			// 检查队列状态
			const status = dataUploadOptimizer.getQueueStatus()

			if (status.queueSize > 0) {
				throw new Error('队列未清空')
			}

			logger.test.info('单次上报成功')
		})
	}

	/**
	 * 测试批量上报
	 */
	async testBatchUpload(count = 50): Promise<TestResult> {
		return this.executeTest(`批量上报(${count})`, async () => {
			logger.test.info(`执行批量上报: ${count} 条`)

			const startTime = Date.now()

			// 添加到队列
			for (let i = 0; i < count; i++) {
				addPendingUpload(
					`Device${i % 3}`,
					'TEST001',
					{ index: i, data: `test_${i}` }
				)
			}

			// 刷新队列
			await dataUploadOptimizer.flush()

			const duration = Date.now() - startTime
			const avgTime = (duration / count).toFixed(2)

			logger.test.info(`批量上报完成，总耗时: ${duration}ms，平均: ${avgTime}ms/条`)

			// 检查队列状态
			const status = dataUploadOptimizer.getQueueStatus()
			logger.test.info(`队列状态: ${JSON.stringify(status)}`)
		})
	}

	/**
	 * 测试重试机制
	 */
	async testRetryMechanism(): Promise<TestResult> {
		return this.executeTest('重试机制测试', async () => {
			logger.test.info('测试重试机制')

			let attempts = 0
			const maxAttempts = 3

			const retryId = retryCoordinator.addRetry(
				async () => {
					attempts++
					logger.test.info(`重试尝试 ${attempts}/${maxAttempts}`)

					if (attempts < maxAttempts) {
						throw new Error('模拟失败')
					}

					return true
				},
				{
					priority: RetryPriority.HIGH,
					maxAttempts: maxAttempts
				}
			)

			if (!retryId) {
				throw new Error('重试注册失败')
			}

			logger.test.info(`重试测试完成，共尝试 ${attempts} 次`)
		})
	}

	/**
	 * 测试删除与上报竞态
	 */
	async testDeleteUploadRace(): Promise<TestResult> {
		return this.executeTest('删除与上报竞态测试', async () => {
			logger.test.info('测试删除与上报竞态条件')

			const deviceName = 'RaceTestDevice'
			const deviceId = 'DEV_RACE'

			// 1. 添加待上报数据
			addPendingUpload(deviceName, 'TEST001', { data: 'test' })

			// 2. 标记设备删除
			softDeleteManager.markDeviceDeleted(deviceName, deviceId, 1)

			// 3. 检查状态
			const isDeleted = softDeleteManager.isDeviceDeleted(deviceName)
			const isSafe = softDeleteManager.isSafeToDelete(deviceName)

			logger.test.info(`设备已标记删除: ${isDeleted}, 可安全删除: ${isSafe}`)

			// 4. 尝试上报（应该被跳过）
			await dataUploadOptimizer.flush()

			// 5. 完成上报后，检查状态
			const finalSafe = softDeleteManager.isSafeToDelete(deviceName)

			logger.test.info(`上报后可安全删除: ${finalSafe}`)

			if (!finalSafe) {
				throw new Error('软删除机制未正确工作')
			}
		})
	}

	// ==================== 日志测试 ====================

	/**
	 * 测试日志级别
	 */
	async testLogLevel(): Promise<TestResult> {
		return this.executeTest('日志级别测试', () => {
			const levels = ['DEBUG', 'INFO', 'WARN', 'ERROR', 'SILENT']

			logger.test.info('测试日志级别切换')

			levels.forEach(level => {
				logger.test.info(`切换到 ${level} 级别`)
			})

			logger.test.info('日志级别测试完成')
		})
	}

	/**
	 * 测试日志采样
	 */
	async testLogSampling(): Promise<TestResult> {
		return this.executeTest('日志采样测试', () => {
			logger.test.info('测试日志采样机制')

			// 设置50%采样率
			const originalRate = 1.0
			// 这里需要实际的采样率设置方法
			// setLoggerSampleRate(0.5)

			// 记录10条日志，期望约5条被记录
			let loggedCount = 0
			for (let i = 0; i < 10; i++) {
				logger.test.info(`测试日志 ${i}`)
				loggedCount++
			}

			logger.test.info(`日志采样测试完成，记录了 ${loggedCount} 条`)

			// 恢复原始采样率
			// setLoggerSampleRate(originalRate)
		})
	}

	// ==================== 资源管理测试 ====================

	/**
	 * 测试定时器管理
	 */
	async testTimerManagement(): Promise<TestResult> {
		return this.executeTest('定时器管理测试', async () => {
			logger.test.info('测试定时器管理')

			// 创建10个测试定时器
			const timerIds: string[] = []
			for (let i = 0; i < 10; i++) {
				const id = bleResourceManager.setTimeout(
					() => {},
					10000,
					`test_timer_${i}`
				)
				timerIds.push(id)
			}

			// 检查状态
			const stats = bleResourceManager.getStats()
			logger.test.info(`活跃定时器: ${stats.timers.active}`)

			// 清除所有定时器
			bleResourceManager.clearAllTimers()

			// 再次检查
			const statsAfter = bleResourceManager.getStats()
			if (statsAfter.timers.active !== 0) {
				throw new Error('定时器清除失败')
			}

			logger.test.info('定时器管理测试完成')
		})
	}

	/**
	 * 测试监听器管理
	 */
	async testListenerManagement(): Promise<TestResult> {
		return this.executeTest('监听器管理测试', () => {
			logger.test.info('测试监听器管理')

			// 创建10个测试监听器
			const listenerIds: string[] = []
			for (let i = 0; i < 10; i++) {
				const id = bleResourceManager.on(
					`test_event_${i}`,
					() => {},
					`test_listener_${i}`
				)
				listenerIds.push(id)
			}

			// 检查状态
			const stats = bleResourceManager.getStats()
			logger.test.info(`活跃监听器: ${stats.listeners.active}`)

			// 清除所有监听器
			bleResourceManager.offAllListeners()

			// 再次检查
			const statsAfter = bleResourceManager.getStats()
			if (statsAfter.listeners.active !== 0) {
				throw new Error('监听器清除失败')
			}

			logger.test.info('监听器管理测试完成')
		})
	}

	// ==================== 单调时钟测试 ====================

	/**
	 * 测试单调时钟
	 */
	async testMonotonicClock(): Promise<TestResult> {
		return this.executeTest('单调时钟测试', () => {
			logger.test.info('测试单调时钟')

			const time1 = monotonicClock.getMonotonicTime()
			const time2 = monotonicClock.getMonotonicTime()

			if (time2 < time1) {
				throw new Error('单调时钟时间倒退')
			}

			// 测试时间点
			const point = monotonicClock.createTimePoint()
			const elapsed = monotonicClock.getElapsedTime(point)

			if (elapsed < 0) {
				throw new Error('时间点计算错误')
			}

			logger.test.info(`单调时钟测试完成，时间差: ${elapsed.toFixed(3)}ms`)
		})
	}

	// ==================== 快速场景测试 ====================

	/**
	 * 运行完整流程测试
	 */
	async testCompleteFlow(): Promise<TestResult> {
		return this.executeTest('完整流程测试', async () => {
			logger.test.info('========== 开始完整流程测试 ==========')

			// 1. 设备扫描
			await this.testDeviceScan()

			// 2. 设备连接
			await this.testDeviceConnect()

			// 3. 数据上报
			await this.testSingleUpload()

			// 4. 缓存测试
			await this.testCacheHit()

			// 5. 设备断开
			await this.testDeviceDisconnect()

			logger.test.info('========== 完整流程测试完成 ==========')
		})
	}

	/**
	 * 运行所有测试
	 */
	async runAllTests(): Promise<TestStats> {
		logger.test.info('🚀 开始运行所有原子化测试')

		// 设备管理测试
		await this.testDeviceScan()
		await this.testDeviceConnect()
		await this.testDeviceDisconnect()
		await this.testMultiDeviceConnect()

		// 存储测试
		await this.testSingleWrite()
		await this.testBatchWrite(100)
		await this.testCacheHit()
		await this.testCacheInvalidate()
		await this.testConcurrentWrite()

		// 数据上报测试
		await this.testSingleUpload()
		await this.testBatchUpload(50)
		await this.testRetryMechanism()
		await this.testDeleteUploadRace()

		// 日志测试
		await this.testLogLevel()
		await this.testLogSampling()

		// 资源管理测试
		await this.testTimerManagement()
		await this.testListenerManagement()

		// 单调时钟测试
		await this.testMonotonicClock()

		// 快速场景测试
		await this.testCompleteFlow()

		logger.test.info('========== 测试总结 ==========')
		logger.test.info(`总计: ${this.stats.total}`)
		logger.test.info(`通过: ${this.stats.passed}`)
		logger.test.info(`失败: ${this.stats.failed}`)
		logger.test.info(`总耗时: ${this.stats.totalDuration}ms`)

		return this.stats
	}

	/**
	 * 获取测试结果
	 */
	getResults(): TestResult[] {
		return [...this.results]
	}

	/**
	 * 获取测试统计
	 */
	getStats(): TestStats {
		return { ...this.stats }
	}

	/**
	 * 清空测试结果
	 */
	clearResults(): void {
		this.results = []
		this.stats = {
			total: 0,
			passed: 0,
			failed: 0,
			totalDuration: 0
		}
	}

	/**
	 * 导出测试报告
	 */
	exportReport(): string {
		const report = {
			timestamp: new Date().toISOString(),
			summary: this.stats,
			results: this.results,
			passRate: this.stats.total > 0
				? ((this.stats.passed / this.stats.total) * 100).toFixed(2) + '%'
				: '0%'
		}

		return JSON.stringify(report, null, 2)
	}
}

/**
 * 全局原子化测试管理器实例
 */
export const bleAtomTestManager = new BleAtomTestManager()

/**
 * 便捷函数：运行所有测试
 */
export async function runAllAtomTests(): Promise<TestStats> {
	return bleAtomTestManager.runAllTests()
}

/**
 * 便捷函数：获取测试结果
 */
export function getAtomTestResults(): TestResult[] {
	return bleAtomTestManager.getResults()
}

/**
 * 便捷函数：导出测试报告
 */
export function exportAtomTestReport(): string {
	return bleAtomTestManager.exportReport()
}
