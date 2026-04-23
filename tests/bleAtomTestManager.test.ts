/**
 * BLE 原子化测试管理器测试
 *
 * 验证原子化测试功能的正确性
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
const vi = jest
import { BleAtomTestManager, bleAtomTestManager } from '@/utils/bleAtomTestManager'

// Mock uni API
const mockStorage = new Map<string, any>()

beforeEach(() => {
	mockStorage.clear()
	global.uni = {
		getStorageSync: vi.fn((key: string) => mockStorage.get(key)),
		setStorageSync: vi.fn((key: string, value: any) => mockStorage.set(key, value)),
		removeStorageSync: vi.fn((key: string) => mockStorage.delete(key)),
		getStorageInfoSync: vi.fn(() => ({
			keys: Array.from(mockStorage.keys()),
			limitSize: 10 * 1024 * 1024,
			currentSize: 0
		}))
	} as any

	// Mock performance API
	global.performance = {
		now: vi.fn(() => Date.now())
	} as any

	// Mock logger
	global.logger = {
		state: {
			info: vi.fn(),
			error: vi.fn(),
			warn: vi.fn(),
			debug: vi.fn()
		},
		test: {
			info: vi.fn(),
			error: vi.fn(),
			warn: vi.fn(),
			debug: vi.fn()
		}
	}
})

afterEach(() => {
	bleAtomTestManager.clearResults()
})

describe('BleAtomTestManager', () => {
	describe('存储测试', () => {
		it('应该成功执行单次写入测试', async () => {
			const result = await bleAtomTestManager.testSingleWrite()

			expect(result.success).toBe(true)
			expect(result.name).toBe('单次写入')
			expect(result.duration).toBeGreaterThan(0)
		})

		it('应该成功执行批量写入测试', async () => {
			const result = await bleAtomTestManager.testBatchWrite(50)

			expect(result.success).toBe(true)
			expect(result.name).toBe('批量写入(50)')
		})

		it('应该成功执行缓存命中测试', async () => {
			const result = await bleAtomTestManager.testCacheHit()

			expect(result.success).toBe(true)
			expect(result.name).toBe('缓存命中测试')
		})

		it('应该成功执行缓存失效测试', async () => {
			const result = await bleAtomTestManager.testCacheInvalidate()

			expect(result.success).toBe(true)
			expect(result.name).toBe('缓存失效测试')
		})

		it('应该成功执行并发写入测试', async () => {
			const result = await bleAtomTestManager.testConcurrentWrite()

			expect(result.success).toBe(true)
			expect(result.name).toBe('并发写入测试')
		})
	})

	describe('设备管理测试', () => {
		it('应该成功执行设备扫描测试', async () => {
			const result = await bleAtomTestManager.testDeviceScan()

			expect(result.success).toBe(true)
			expect(result.name).toBe('设备扫描')
		})

		it('应该成功执行设备连接测试', async () => {
			const result = await bleAtomTestManager.testDeviceConnect()

			expect(result.success).toBe(true)
			expect(result.name).toBe('设备连接')
		})

		it('应该成功执行设备断开测试', async () => {
			const result = await bleAtomTestManager.testDeviceDisconnect()

			expect(result.success).toBe(true)
			expect(result.name).toBe('设备断开')
		})

		it('应该成功执行多设备并发连接测试', async () => {
			const result = await bleAtomTestManager.testMultiDeviceConnect()

			expect(result.success).toBe(true)
			expect(result.name).toBe('多设备并发连接')
		})
	})

	describe('数据上报测试', () => {
		it('应该成功执行单次上报测试', async () => {
			const result = await bleAtomTestManager.testSingleUpload()

			expect(result.success).toBe(true)
			expect(result.name).toBe('单次上报')
		})

		it('应该成功执行批量上报测试', async () => {
			const result = await bleAtomTestManager.testBatchUpload(50)

			expect(result.success).toBe(true)
			expect(result.name).toBe('批量上报(50)')
		})

		it('应该成功执行重试机制测试', async () => {
			const result = await bleAtomTestManager.testRetryMechanism()

			expect(result.success).toBe(true)
			expect(result.name).toBe('重试机制测试')
		})

		it('应该成功执行删除与上报竞态测试', async () => {
			const result = await bleAtomTestManager.testDeleteUploadRace()

			expect(result.success).toBe(true)
			expect(result.name).toBe('删除与上报竞态测试')
		})
	})

	describe('日志测试', () => {
		it('应该成功执行日志级别测试', async () => {
			const result = await bleAtomTestManager.testLogLevel()

			expect(result.success).toBe(true)
			expect(result.name).toBe('日志级别测试')
		})

		it('应该成功执行日志采样测试', async () => {
			const result = await bleAtomTestManager.testLogSampling()

			expect(result.success).toBe(true)
			expect(result.name).toBe('日志采样测试')
		})
	})

	describe('资源管理测试', () => {
		it('应该成功执行定时器管理测试', async () => {
			const result = await bleAtomTestManager.testTimerManagement()

			expect(result.success).toBe(true)
			expect(result.name).toBe('定时器管理测试')
		})

		it('应该成功执行监听器管理测试', async () => {
			const result = await bleAtomTestManager.testListenerManagement()

			expect(result.success).toBe(true)
			expect(result.name).toBe('监听器管理测试')
		})
	})

	describe('单调时钟测试', () => {
		it('应该成功执行单调时钟测试', async () => {
			const result = await bleAtomTestManager.testMonotonicClock()

			expect(result.success).toBe(true)
			expect(result.name).toBe('单调时钟测试')
		})
	})

	describe('快速场景测试', () => {
		it('应该成功执行完整流程测试', async () => {
			const result = await bleAtomTestManager.testCompleteFlow()

			expect(result.success).toBe(true)
			expect(result.name).toBe('完整流程测试')
		})
	})

	describe('测试管理功能', () => {
		it('应该正确获取测试结果', async () => {
			await bleAtomTestManager.testSingleWrite()
			await bleAtomTestManager.testBatchWrite(10)

			const results = bleAtomTestManager.getResults()

			expect(results).toHaveLength(2)
			expect(results[0].success).toBe(true)
			expect(results[1].success).toBe(true)
		})

		it('应该正确获取测试统计', async () => {
			await bleAtomTestManager.testSingleWrite()
			await bleAtomTestManager.testBatchWrite(10)

			const stats = bleAtomTestManager.getStats()

			expect(stats.total).toBe(2)
			expect(stats.passed).toBe(2)
			expect(stats.failed).toBe(0)
		})

		it('应该正确导出测试报告', async () => {
			await bleAtomTestManager.testSingleWrite()

			const report = bleAtomTestManager.exportReport()
			const reportObj = JSON.parse(report)

			expect(reportObj).toHaveProperty('timestamp')
			expect(reportObj).toHaveProperty('summary')
			expect(reportObj).toHaveProperty('results')
			expect(reportObj.summary.total).toBeGreaterThan(0)
		})

		it('应该正确清空测试结果', async () => {
			await bleAtomTestManager.testSingleWrite()
			await bleAtomTestManager.testBatchWrite(10)

			bleAtomTestManager.clearResults()

			const stats = bleAtomTestManager.getStats()
			const results = bleAtomTestManager.getResults()

			expect(stats.total).toBe(0)
			expect(results).toHaveLength(0)
		})
	})

	describe('运行所有测试', () => {
		it('应该成功运行所有测试', async () => {
			// 运行一个较小的测试集以加快测试速度
			await bleAtomTestManager.testSingleWrite()
			await bleAtomTestManager.testCacheHit()
			await bleAtomTestManager.testLogLevel()

			const stats = bleAtomTestManager.getStats()

			expect(stats.total).toBeGreaterThanOrEqual(3)
			expect(stats.passed).toBe(stats.total)
			expect(stats.failed).toBe(0)
		})
	})
})

describe('原子化测试场景验证', () => {
	it('应该正确处理存储性能测试', async () => {
		const manager = new BleAtomTestManager()

		// 测试不同规模的数据写入
		const sizes = [10, 50, 100]

		for (const size of sizes) {
			const result = await manager.testBatchWrite(size)
			expect(result.success).toBe(true)
			expect(result.details).toBeDefined()
			expect(result.details?.totalTime).toBeGreaterThan(0)
		}
	})

	it('应该正确追踪测试耗时', async () => {
		const manager = new BleAtomTestManager()

		const result1 = await manager.testSingleWrite()
		const result2 = await manager.testBatchWrite(100)

		// 批量写入应该更快（平均）
		const singleAvg = result1.duration
		const batchAvg = result2.details?.avgTime || 0

		expect(batchAvg).toBeLessThan(singleAvg * 2)
	})

	it('应该正确记录失败测试', async () => {
		const manager = new BleAtomTestManager()

		// 创建一个会失败的测试
		const result = await manager.executeTest('失败测试', async () => {
			throw new Error('测试失败')
		})

		expect(result.success).toBe(false)
		expect(result.error).toBe('测试失败')
	})
})
