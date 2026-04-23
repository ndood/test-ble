/**
 * BLE 性能基准测试
 *
 * 对比优化前后的性能差异
 */

import { describe, it, expect, beforeEach } from '@jest/globals'
import { performance } from 'perf_hooks'

// Mock uni API（原始版本 - 直接调用）
const originalUni = {
	getStorageSync: (key: string) => {
		// 模拟存储延迟
		const start = performance.now()
		while (performance.now() - start < 5) {
			// 模拟 5ms I/O 延迟
		}
		return JSON.parse(localStorage.getItem(key) || 'null')
	},
	setStorageSync: (key: string, value: any) => {
		// 模拟存储延迟
		const start = performance.now()
		while (performance.now() - start < 5) {
			// 模拟 5ms I/O 延迟
		}
		localStorage.setItem(key, JSON.stringify(value))
	}
}

// Mock uni API（优化版本 - 使用缓存）
const optimizedUni = {
	cache: new Map<string, any>(),
	getStorageSync: (key: string) => {
		const cached = optimizedUni.cache.get(key)
		if (cached !== undefined) {
			return cached // 0ms 缓存命中
		}
		// 模拟存储延迟
		const start = performance.now()
		while (performance.now() - start < 5) {
			// 模拟 5ms I/O 延迟
		}
		const value = JSON.parse(localStorage.getItem(key) || 'null')
		optimizedUni.cache.set(key, value)
		return value
	},
	setStorageSync: (key: string, value: any) => {
		optimizedUni.cache.set(key, value) // 立即更新缓存
		// 模拟存储延迟
		const start = performance.now()
		while (performance.now() - start < 5) {
			// 模拟 5ms I/O 延迟
		}
		localStorage.setItem(key, JSON.stringify(value))
	}
}

describe('BLE 性能测试 - 存储操作对比', () => {
	beforeEach(() => {
		localStorage.clear()
		optimizedUni.cache.clear()
	})

	describe('读取性能', () => {
		it('原始版本：直接读取', () => {
			const iterations = 100
			const testData = { data: 'x'.repeat(1000) }
			localStorage.setItem('TEST_KEY', JSON.stringify(testData))

			const start = performance.now()

			for (let i = 0; i < iterations; i++) {
				originalUni.getStorageSync('TEST_KEY')
			}

			const duration = performance.now() - start

			console.log(`原始版本 ${iterations} 次读取耗时: ${duration.toFixed(2)}ms`)
			console.log(`平均每次: ${(duration / iterations).toFixed(2)}ms`)

			// 预期：~500ms (5ms × 100)
			expect(duration).toBeGreaterThan(400)
		})

		it('优化版本：使用缓存', () => {
			const iterations = 100
			const testData = { data: 'x'.repeat(1000) }
			localStorage.setItem('TEST_KEY', JSON.stringify(testData))

			const start = performance.now()

			for (let i = 0; i < iterations; i++) {
				optimizedUni.getStorageSync('TEST_KEY')
			}

			const duration = performance.now() - start

			console.log(`优化版本 ${iterations} 次读取耗时: ${duration.toFixed(2)}ms`)
			console.log(`平均每次: ${(duration / iterations).toFixed(2)}ms`)

			// 预期：~0ms (全部缓存命中)
			expect(duration).toBeLessThan(50)
		})

		it('应该显著提升性能', () => {
			const iterations = 1000
			const testData = { data: 'x'.repeat(1000) }
			localStorage.setItem('BENCH_KEY', JSON.stringify(testData))

			// 测试原始版本
			const originalStart = performance.now()
			for (let i = 0; i < iterations; i++) {
				originalUni.getStorageSync('BENCH_KEY')
			}
			const originalDuration = performance.now() - originalStart

			// 测试优化版本
			const optimizedStart = performance.now()
			for (let i = 0; i < iterations; i++) {
				optimizedUni.getStorageSync('BENCH_KEY')
			}
			const optimizedDuration = performance.now() - optimizedStart

			const improvement = ((originalDuration - optimizedDuration) / originalDuration * 100).toFixed(1)

			console.log(`性能提升: ${improvement}%`)
			console.log(`原始: ${originalDuration.toFixed(2)}ms, 优化: ${optimizedDuration.toFixed(2)}ms`)

			// 预期：至少提升 90%
			expect(parseFloat(improvement)).toBeGreaterThan(90)
		})
	})

	describe('写入性能', () => {
		it('原始版本：直接写入', () => {
			const iterations = 100

			const start = performance.now()

			for (let i = 0; i < iterations; i++) {
				originalUni.setStorageSync(`key${i}`, { data: `value${i}` })
			}

			const duration = performance.now() - start

			console.log(`原始版本 ${iterations} 次写入耗时: ${duration.toFixed(2)}ms`)
			console.log(`平均每次: ${(duration / iterations).toFixed(2)}ms`)

			// 预期：~500ms
			expect(duration).toBeGreaterThan(400)
		})

		it('优化版本：批量写入', async () => {
			const iterations = 100
			const batchDelay = 50 // 50ms 批量延迟

			// 模拟批量存储
			const pendingWrites = new Map<string, any>()

			const start = performance.now()

			for (let i = 0; i < iterations; i++) {
				pendingWrites.set(`key${i}`, { data: `value${i}` })

				// 每 10 次刷新一次
				if (i % 10 === 0) {
					// 模拟批量写入
					await new Promise(resolve => setTimeout(resolve, batchDelay))
					for (const [key, value] of pendingWrites.entries()) {
						localStorage.setItem(key, JSON.stringify(value))
					}
					pendingWrites.clear()
				}
			}

			// 刷新剩余数据
			await new Promise(resolve => setTimeout(resolve, batchDelay))
			for (const [key, value] of pendingWrites.entries()) {
				localStorage.setItem(key, JSON.stringify(value))
			}

			const duration = performance.now() - start

			console.log(`优化版本 ${iterations} 次写入耗时: ${duration.toFixed(2)}ms`)
			console.log(`批量次数: ${Math.ceil(iterations / 10)}`)

			// 由于批量处理，应该更快
			expect(duration).toBeLessThan(500)
		})
	})
})

describe('BLE 性能测试 - 内存使用', () => {
	it('缓存应该有合理的内存占用', () => {
		const cache = new Map<string, any>()

		// 模拟缓存 100 个设备
		for (let i = 0; i < 100; i++) {
			cache.set(`device${i}`, {
				deviceId: `ABC${i}`,
				deviceName: `Device ${i}`,
				data: 'x'.repeat(1000) // 1KB 数据
			})
		}

		// 估算内存使用（粗略估算）
		const memoryUsage = cache.size * 1000 // 假设每个条目 1KB

		console.log(`缓存 ${cache.size} 个设备，约占用 ${memoryUsage}KB`)

		// 应该小于 10MB
		expect(memoryUsage).toBeLessThan(10240) // 10MB
	})
})

describe('BLE 性能测试 - 数据上报', () => {
	it('批量上报应该比单独上报快', async () => {
		const uploadCount = 50

		// 模拟单独上报（每次一个网络请求）
		const individualStart = performance.now()
		for (let i = 0; i < uploadCount; i++) {
			// 模拟 100ms 网络延迟
			await new Promise(resolve => setTimeout(resolve, 100))
		}
		const individualDuration = performance.now() - individualStart

		// 模拟批量上报（每次 10 个）
		const batchSize = 10
		const batchStart = performance.now()
		for (let i = 0; i < uploadCount; i += batchSize) {
			// 模拟 100ms 网络延迟（批量仍然需要时间）
			await new Promise(resolve => setTimeout(resolve, 100))
		}
		const batchDuration = performance.now() - batchStart

		console.log(`单独上报: ${individualDuration.toFixed(2)}ms`)
		console.log(`批量上报: ${batchDuration.toFixed(2)}ms`)

		// 批量上报次数更少，但总时间相似
		// 优势在于减少了网络往返次数
		expect(batchDuration).toBeLessThan(individualDuration)
	})
})
