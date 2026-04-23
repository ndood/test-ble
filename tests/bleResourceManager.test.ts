/**
 * BLE 资源管理器测试
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import {
	bleResourceManager,
	setManagedTimeout,
	setManagedInterval,
	clearManagedTimer,
	addManagedListener,
	removeManagedListener,
	getResourceStats
} from '@/utils/bleResourceManager'

describe('BLE 资源管理器', () => {
	beforeEach(() => {
		// 创建新的资源管理器实例用于测试
		// 注意：这里使用全局实例，实际应用中可能需要隔离
	})

	afterEach(() => {
		// 清理所有资源
		bleResourceManager.clearAllTimers()
		bleResourceManager.offAllListeners()
	})

	describe('定时器管理', () => {
		it('应该能够创建和清除定时器', async () => {
			let executed = false
			const timerId = bleResourceManager.setTimeout(() => {
				executed = true
			}, 5000) // 使用更长的延迟，避免测试期间自动执行

			expect(bleResourceManager.getStats().timers.active).toBe(1)

			// 立即清除定时器
			const cleared = bleResourceManager.clearTimeout(timerId)

			expect(cleared).toBe(true)
			expect(bleResourceManager.getStats().timers.active).toBe(0)
			expect(executed).toBe(false) // 定时器被清除，不应该执行
		})

		it('应该能够创建周期性定时器', async () => {
			let count = 0
			const intervalId = bleResourceManager.setInterval(() => {
				count++
			}, 50)

			expect(bleResourceManager.getStats().timers.active).toBe(1)

			// 等待几次执行
			await new Promise(resolve => setTimeout(resolve, 120))

			expect(count).toBeGreaterThan(1)

			// 清除定时器
			bleResourceManager.clearInterval(intervalId)

			const finalCount = count
			await new Promise(resolve => setTimeout(resolve, 50))

			expect(count).toBe(finalCount) // 不再增加
		})

		it('应该能够清除所有定时器', () => {
			bleResourceManager.setTimeout(() => {}, 1000)
			bleResourceManager.setTimeout(() => {}, 2000)
			bleResourceManager.setInterval(() => {}, 1000)

			expect(bleResourceManager.getStats().timers.active).toBe(3)

			const count = bleResourceManager.clearAllTimers()

			expect(count).toBe(3)
			expect(bleResourceManager.getStats().timers.active).toBe(0)
		})

		it('应该在定时器回调中捕获错误', async () => {
			let errorLogged = false
			const originalError = console.error
			console.error = (...args) => {
				if (args[0]?.includes?.('[BLE][ResourceManager]')) {
					errorLogged = true
				}
				originalError(...args)
			}

			try {
				bleResourceManager.setTimeout(() => {
					throw new Error('Test error in timer')
				}, 10)

				// 等待定时器执行
				await new Promise(resolve => setTimeout(resolve, 50))

				expect(errorLogged).toBe(true)
			} finally {
				console.error = originalError
			}
		})

		it('应该检测泄漏的定时器', async () => {
			// 创建一个定时器但不清除
			bleResourceManager.setTimeout(() => {}, 10000)

			const leaks = bleResourceManager.detectLeaks({ maxTimerAge: 100 }) // 100ms 阈值

			// 由于定时器还没超时，不应该检测到泄漏
			expect(leaks.timerLeaks.length).toBe(0)
		})
	})

	describe('监听器管理', () => {
		it('应该能够添加和移除事件监听器', () => {
			let callCount = 0
			const handler = () => {
				callCount++
			}

			// 注意：这里使用 uni.$on/$off，在测试环境中可能需要模拟
			const listenerId = bleResourceManager.on('testEvent', handler)

			expect(bleResourceManager.getStats().listeners.active).toBe(1)

			// 移除监听器
			const removed = bleResourceManager.off(listenerId)

			expect(removed).toBe(true)
			expect(bleResourceManager.getStats().listeners.active).toBe(0)
		})

		it('应该能够批量移除监听器', () => {
			const handler1 = () => {}
			const handler2 = () => {}

			bleResourceManager.on('testEvent', handler1)
			bleResourceManager.on('testEvent', handler2)
			bleResourceManager.on('otherEvent', handler1)

			expect(bleResourceManager.getStats().listeners.active).toBe(3)

			// 移除特定事件的所有监听器
			const count = bleResourceManager.offAllListeners('testEvent')

			expect(count).toBe(2)
			expect(bleResourceManager.getStats().listeners.active).toBe(1)
		})

		it('应该能够移除所有监听器', () => {
			bleResourceManager.on('event1', () => {})
			bleResourceManager.on('event2', () => {})

			expect(bleResourceManager.getStats().listeners.active).toBe(2)

			const count = bleResourceManager.offAllListeners()

			expect(count).toBe(2)
			expect(bleResourceManager.getStats().listeners.active).toBe(0)
		})
	})

	describe('withCleanup 模式', () => {
		it('应该在操作完成后清理资源', async () => {
			let cleaned = false
			const resourceId = bleResourceManager.setTimeout(() => {
				cleaned = true
			}, 100)

			await bleResourceManager.withCleanup(
				() => resourceId,
				async () => {
					// 执行操作
					return 'result'
				}
			)

			// 验证资源已清理
			expect(bleResourceManager.getStats().timers.active).toBe(0)
		})

		it('应该在操作失败时也清理资源', async () => {
			let cleaned = false
			const resourceId = bleResourceManager.setTimeout(() => {
				cleaned = true
			}, 100)

			try {
				await bleResourceManager.withCleanup(
					() => resourceId,
					async () => {
						throw new Error('Operation failed')
					}
				)
			} catch (_) {
				// 预期的错误
			}

			// 验证资源已清理
			expect(bleResourceManager.getStats().timers.active).toBe(0)
		})
	})

	describe('统计和诊断', () => {
		it('应该返回正确的资源统计', () => {
			bleResourceManager.setTimeout(() => {}, 1000)
			bleResourceManager.setInterval(() => {}, 1000)

			const stats = bleResourceManager.getStats()

			expect(stats.timers.active).toBe(2)
			expect(stats.timers.total).toBe(2)
		})

		it('应该能够获取诊断信息', () => {
			const diagnostics = bleResourceManager.getDiagnostics()

			expect(diagnostics).toHaveProperty('stats')
			expect(diagnostics).toHaveProperty('isDestroyed')
			expect(diagnostics).toHaveProperty('cleanupHandlersCount')
		})
	})

	describe('便捷函数', () => {
		it('setManagedTimeout 应该创建定时器', async () => {
			let executed = false
			const id = setManagedTimeout(() => {
				executed = true
			}, 10)

			await new Promise(resolve => setTimeout(resolve, 50))

			expect(executed).toBe(true)
		})

		it('setManagedInterval 应该创建周期性定时器', async () => {
			let count = 0
			const id = setManagedInterval(() => {
				count++
			}, 10)

			await new Promise(resolve => setTimeout(resolve, 35))

			expect(count).toBeGreaterThan(2)

			clearManagedTimer(id)
		})

		it('clearManagedTimer 应该清除定时器', () => {
			const id1 = setManagedTimeout(() => {}, 1000)
			const id2 = setManagedInterval(() => {}, 1000)

			clearManagedTimer(id1)
			clearManagedTimer(id2)

			const stats = getResourceStats()
			expect(stats.timers.active).toBe(0)
		})
	})
})
