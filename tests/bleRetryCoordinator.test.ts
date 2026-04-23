/**
 * BLE 重试协调器测试
 *
 * 验证重试风暴问题修复
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
const vi = jest
import {
	RetryCoordinator,
	retryCoordinator,
	RetryPriority,
	addRetry,
	cancelRetry,
	getRetryStats,
	clearRetryQueue
} from '@/utils/bleRetryCoordinator'

describe('RetryCoordinator', () => {
	let coordinator: RetryCoordinator

	beforeEach(() => {
		coordinator = new RetryCoordinator({
			maxConcurrent: 2,
			baseDelay: 100,
			maxDelay: 1000,
			backoffMultiplier: 2,
			jitterEnabled: false,  // 禁用抖动以便测试
			cleanupInterval: 1000
		})
	})

	afterEach(() => {
		coordinator.destroy()
	})

	describe('基本操作', () => {
		it('应该正确添加重试项', () => {
			const callback = vi.fn().mockResolvedValue(true)
			const id = coordinator.addRetry(callback)

			expect(id).toBeTruthy()
			const stats = coordinator.getStats()
			expect(stats.totalRetries).toBe(1)
		})

		it('应该正确取消重试', () => {
			const callback = vi.fn().mockResolvedValue(true)
			const id = coordinator.addRetry(callback)

			const cancelled = coordinator.cancelRetry(id!)

			expect(cancelled).toBe(true)
			expect(coordinator.getStats().currentQueueSize).toBe(0)
		})

		it('应该正确执行重试', async () => {
			const callback = vi.fn().mockResolvedValue(true)

			coordinator.addRetry(callback, { priority: RetryPriority.CRITICAL })

			// 等待执行
			await new Promise(resolve => setTimeout(resolve, 200))

			expect(callback).toHaveBeenCalled()
		})
	})

	describe('优先级管理', () => {
		it('应该按优先级排序队列', async () => {
			const executionOrder: string[] = []

			const lowCallback = vi.fn().mockImplementation(async () => {
				executionOrder.push('low')
				return true
			})

			const highCallback = vi.fn().mockImplementation(async () => {
				executionOrder.push('high')
				return true
			})

			const criticalCallback = vi.fn().mockImplementation(async () => {
				executionOrder.push('critical')
				return true
			})

			// 按相反顺序添加
			coordinator.addRetry(lowCallback, { priority: RetryPriority.LOW })
			coordinator.addRetry(highCallback, { priority: RetryPriority.HIGH })
			coordinator.addRetry(criticalCallback, { priority: RetryPriority.CRITICAL })

			// 等待执行
			await new Promise(resolve => setTimeout(resolve, 300))

			// 应该按优先级执行：critical -> high -> low
			expect(executionOrder[0]).toBe('critical')
			expect(executionOrder[1]).toBe('high')
			expect(executionOrder[2]).toBe('low')
		})
	})

	describe('指数退避', () => {
		it('应该正确计算重试延迟', async () => {
			const callback = vi.fn()
				.mockRejectedValueOnce(new Error('Fail 1'))
				.mockRejectedValueOnce(new Error('Fail 2'))
				.mockResolvedValue(true)

			coordinator.addRetry(callback, {
				maxAttempts: 3,
				baseDelay: 100
			})

			// 等待所有重试完成
			await new Promise(resolve => setTimeout(resolve, 1000))

			// 应该调用3次（初始1次 + 重试2次）
			expect(callback).toHaveBeenCalledTimes(3)

			const stats = coordinator.getStats()
			expect(stats.successfulRetries).toBe(1)
		})

		it('应该在达到最大重试次数后停止', async () => {
			const callback = vi.fn().mockRejectedValue(new Error('Always fails'))

			coordinator.addRetry(callback, {
				maxAttempts: 3,
				baseDelay: 50
			})

			// 等待所有重试完成
			await new Promise(resolve => setTimeout(resolve, 500))

			expect(callback).toHaveBeenCalledTimes(3)

			const stats = coordinator.getStats()
			expect(stats.failedRetries).toBe(1)
		})
	})

	describe('并发控制', () => {
		it('应该限制并发重试数', async () => {
			const executing = new Set<string>()
			let maxConcurrent = 0

			const createCallback = (id: string) => {
				return vi.fn().mockImplementation(async () => {
					executing.add(id)
					maxConcurrent = Math.max(maxConcurrent, executing.size)

					// 模拟异步操作
					await new Promise(resolve => setTimeout(resolve, 100))

					executing.delete(id)
					return true
				})
			}

			// 添加5个重试项
			for (let i = 0; i < 5; i++) {
				coordinator.addRetry(createCallback(`task${i}`), {
					priority: RetryPriority.CRITICAL
				})
			}

			// 等待完成
			await new Promise(resolve => setTimeout(resolve, 500))

			// 最大并发数应该不超过配置
			expect(maxConcurrent).toBeLessThanOrEqual(2)
		})
	})

	describe('队列管理', () => {
		it('应该在队列满时移除低优先级项', () => {
			coordinator = new RetryCoordinator({
				queueMaxSize: 3,
				cleanupInterval: 1000
			})

			// 填满队列
			coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.HIGH
			})
			coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.NORMAL
			})
			coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.LOW
			})

			// 添加第4个项（应该移除低优先级项）
			const id = coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.CRITICAL
			})

			expect(id).toBeTruthy()

			const stats = coordinator.getStats()
			expect(stats.currentQueueSize).toBeLessThanOrEqual(3)
		})

		it('应该正确返回队列状态', () => {
			coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.HIGH
			})
			coordinator.addRetry(vi.fn().mockResolvedValue(true), {
				priority: RetryPriority.LOW
			})

			const status = coordinator.getQueueStatus()

			expect(status).toHaveLength(2)
			expect(status[0].priority).toBe(RetryPriority.HIGH)
			expect(status[1].priority).toBe(RetryPriority.LOW)
		})
	})

	describe('统计信息', () => {
		it('应该正确追踪统计信息', async () => {
			const successCallback = vi.fn().mockResolvedValue(true)
			const failCallback = vi.fn().mockRejectedValue(new Error('Fail'))

			coordinator.addRetry(successCallback, { priority: RetryPriority.CRITICAL })
			coordinator.addRetry(failCallback, {
				priority: RetryPriority.CRITICAL,
				maxAttempts: 2
			})

			// 等待完成
			await new Promise(resolve => setTimeout(resolve, 500))

			const stats = coordinator.getStats()

			expect(stats.totalRetries).toBe(2)
			expect(stats.successfulRetries).toBe(1)
			expect(stats.failedRetries).toBe(1)
		})
	})

	describe('暂停和恢复', () => {
		it('应该正确暂停和恢复处理', async () => {
			const callback = vi.fn().mockResolvedValue(true)

			coordinator.pause()

			coordinator.addRetry(callback, { priority: RetryPriority.CRITICAL })

			// 等待一段时间
			await new Promise(resolve => setTimeout(resolve, 200))

			// 暂停状态下不应该执行
			expect(callback).not.toHaveBeenCalled()

			// 恢复处理
			coordinator.resume()

			// 等待执行
			await new Promise(resolve => setTimeout(resolve, 200))

			expect(callback).toHaveBeenCalled()
		})
	})

	describe('清空队列', () => {
		it('应该正确清空队列', () => {
			coordinator.addRetry(vi.fn().mockResolvedValue(true))
			coordinator.addRetry(vi.fn().mockResolvedValue(true))
			coordinator.addRetry(vi.fn().mockResolvedValue(true))

			expect(coordinator.getStats().currentQueueSize).toBe(3)

			coordinator.clearQueue()

			expect(coordinator.getStats().currentQueueSize).toBe(0)
		})
	})
})

describe('全局便捷函数', () => {
	beforeEach(() => {
		clearRetryQueue()
	})

	afterEach(() => {
		clearRetryQueue()
		retryCoordinator.destroy()
	})

	it('应该正确使用便捷函数', async () => {
		const callback = vi.fn().mockResolvedValue(true)
		const id = addRetry(callback, { priority: RetryPriority.CRITICAL })

		expect(id).toBeTruthy()

		await new Promise(resolve => setTimeout(resolve, 200))

		expect(callback).toHaveBeenCalled()
	})

	it('应该正确取消重试', () => {
		const id = addRetry(vi.fn().mockResolvedValue(true))

		const cancelled = cancelRetry(id!)

		expect(cancelled).toBe(true)
	})

	it('应该正确获取统计信息', () => {
		addRetry(vi.fn().mockResolvedValue(true))
		addRetry(vi.fn().mockResolvedValue(true))

		const stats = getRetryStats()

		expect(stats.totalRetries).toBe(2)
	})
})

describe('场景测试：重试风暴防护', () => {
	let coordinator: RetryCoordinator

	beforeEach(() => {
		coordinator = new RetryCoordinator({
			maxConcurrent: 2,
			baseDelay: 100,
			backoffMultiplier: 2,
			jitterEnabled: false
		})
	})

	afterEach(() => {
		coordinator.destroy()
	})

	it('应该防止同时发起大量重试', async () => {
		const executingCount = { max: 0 }
		const currentExecuting = { value: 0 }

		const createCallback = () => {
			return vi.fn().mockImplementation(async () => {
				currentExecuting.value++
				executingCount.max = Math.max(executingCount.max, currentExecuting.value)

				// 模拟网络延迟
				await new Promise(resolve => setTimeout(resolve, 100))

				currentExecuting.value--
				return true
			})
		}

		// 同时发起10个重试
		for (let i = 0; i < 10; i++) {
			coordinator.addRetry(createCallback(), {
				priority: RetryPriority.CRITICAL
			})
		}

		// 等待完成
		await new Promise(resolve => setTimeout(resolve, 1000))

		// 最大并发数应该不超过配置
		expect(executingCount.max).toBeLessThanOrEqual(2)
	})

	it('应该使用指数退避延迟重试', async () => {
		const attemptTimes: number[] = []

		const callback = vi.fn()
			.mockImplementation(async () => {
				attemptTimes.push(Date.now())
				throw new Error('Fail')
			})

		coordinator.addRetry(callback, {
			maxAttempts: 3,
			baseDelay: 100
		})

		// 等待所有重试完成
		await new Promise(resolve => setTimeout(resolve, 500))

		// 验证重试次数
		expect(callback).toHaveBeenCalledTimes(3)

		// 验证指数退避（第二次重试应该在第一次之后约200ms）
		if (attemptTimes.length >= 2) {
			const delay1 = attemptTimes[1] - attemptTimes[0]
			// 第一次重试延迟约为100ms
			expect(delay1).toBeGreaterThanOrEqual(80)
		}

		if (attemptTimes.length >= 3) {
			const delay2 = attemptTimes[2] - attemptTimes[1]
			// 第二次重试延迟约为200ms（指数退避）
			expect(delay2).toBeGreaterThanOrEqual(150)
		}
	})

	it('应该按优先级处理重试', async () => {
		const executionOrder: string[] = []

		const createCallback = (priority: string) => {
			return vi.fn().mockImplementation(async () => {
				executionOrder.push(priority)
				await new Promise(resolve => setTimeout(resolve, 50))
				return true
			})
		}

		// 混合添加不同优先级的重试
		for (let i = 0; i < 3; i++) {
			coordinator.addRetry(createCallback('low'), { priority: RetryPriority.LOW })
		}
		for (let i = 0; i < 2; i++) {
			coordinator.addRetry(createCallback('high'), { priority: RetryPriority.HIGH })
		}
		coordinator.addRetry(createCallback('critical'), { priority: RetryPriority.CRITICAL })

		// 等待完成
		await new Promise(resolve => setTimeout(resolve, 500))

		// 高优先级应该先执行
		expect(executionOrder[0]).toBe('critical')
	})
})

describe('性能测试', () => {
	it('应该高效处理大量重试项', async () => {
		const coordinator = new RetryCoordinator({
			maxConcurrent: 5,
			baseDelay: 10,
			jitterEnabled: false
		})

		const callback = vi.fn().mockResolvedValue(true)

		const start = performance.now()

		// 添加100个重试项
		for (let i = 0; i < 100; i++) {
			coordinator.addRetry(callback, { priority: RetryPriority.CRITICAL })
		}

		// 等待完成
		await new Promise(resolve => setTimeout(resolve, 1000))

		const duration = performance.now() - start

		// 应该在合理时间内完成
		expect(duration).toBeLessThan(2000)

		coordinator.destroy()
	})
})
