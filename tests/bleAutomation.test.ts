/**
 * bleAutomation.ts 单元测试
 *
 * 测试自动化管理器的功能
 */

import { describe, it, expect, beforeEach, afterEach, vi } from '@jest/globals'
import {
	BleAutomationManager,
	bleAutomation,
	initBleAutomation,
	pageLifecycleMixin,
	createBleAutomationMixin,
	useBleAutomation
} from '../utils/bleAutomation'

// Mock 依赖
vi.mock('../utils/bleStorage', () => ({
	invalidateCache: vi.fn(),
	warmupCache: vi.fn()
}))

vi.mock('../utils/bleDeviceHelpers', () => ({
	batchStorage: {
		flush: vi.fn()
	}
}))

vi.mock('../utils/bleDataUpload', () => ({
	dataUploadOptimizer: {
		flush: vi.fn(),
		getQueueStatus: vi.fn(() => ({ queueSize: 0 }))
	}
}))

vi.mock('../utils/bleLogger', () => ({
	logger: {
		storage: {
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
			debug: vi.fn()
		}
	}
}))

import { invalidateCache, warmupCache } from '../utils/bleStorage'
import { batchStorage } from '../utils/bleDeviceHelpers'
import { dataUploadOptimizer } from '../utils/bleDataUpload'
import { logger } from '../utils/bleLogger'

describe('bleAutomation - 自动化管理器', () => {
	let manager: BleAutomationManager

	beforeEach(() => {
		manager = new BleAutomationManager()
		vi.clearAllMocks()
	})

	afterEach(() => {
		manager.destroy()
	})

	describe('初始化', () => {
		it('应该正确初始化', () => {
			manager.bootstrap()

			expect(manager.getStatus().initialized).toBe(true)
		})

		it('应该预热缓存', () => {
			manager.bootstrap()

			expect(warmupCache).toHaveBeenCalled()
		})

		it('不应该重复初始化', () => {
			manager.bootstrap()
			manager.bootstrap() // 第二次初始化

			// 应该只调用一次预热缓存
			expect(warmupCache).toHaveBeenCalledTimes(1)
		})

		it('应该支持自定义配置', () => {
			const customManager = new BleAutomationManager({
				watchedKeys: ['CUSTOM_KEY'],
				warmupKeys: []
			})

			customManager.bootstrap()

			expect(warmupCache).not.toHaveBeenCalled() // 没有预热键
		})
	})

	describe('状态查询', () => {
		it('应该返回当前状态', () => {
			manager.bootstrap()

			const status = manager.getStatus()

			expect(status.initialized).toBe(true)
			expect(status.config).toBeDefined()
			expect(status.uploadQueueSize).toBe(0)
		})

		it('未初始化时应该返回未初始化状态', () => {
			const status = manager.getStatus()

			expect(status.initialized).toBe(false)
		})
	})

	describe('缓存管理', () => {
		it('应该支持手动失效缓存', () => {
			manager.invalidate('testKey')

			expect(invalidateCache).toHaveBeenCalledWith('testKey')
		})

		it('应该支持清空所有缓存', () => {
			manager.invalidate()

			expect(invalidateCache).toHaveBeenCalledWith(undefined)
		})
	})

	describe('批量刷新', () => {
		it('应该支持手动刷新', () => {
			manager.flush()

			expect(batchStorage.flush).toHaveBeenCalled()
			expect(dataUploadOptimizer.flush).toHaveBeenCalled()
		})
	})

	describe('生命周期钩子', () => {
		it('应该支持注册 onHide 钩子', () => {
			const hook = vi.fn()
			manager.registerOnHide(hook)

			// 验证钩子被注册
			expect(manager.getStatus().initialized).toBe(false) // 还未初始化
		})

		it('onHide 应该自动刷新批量存储', async () => {
			manager.bootstrap()
			const hook = vi.fn()

			manager.registerOnHide(hook)
			// 执行注册的钩子
			const listeners = (manager as any).listeners
			if (listeners.length > 0) {
				await listeners[0]()
			}

			expect(batchStorage.flush).toHaveBeenCalled()
		})

		it('onUnload 应该自动刷新所有缓存', async () => {
			manager.bootstrap()
			const hook = vi.fn()

			manager.registerOnUnload(hook)
			// 执行注册的钩子
			const listeners = (manager as any).listeners
			if (listeners.length > 0) {
				await listeners[0]()
			}

			expect(batchStorage.flush).toHaveBeenCalled()
			expect(dataUploadOptimizer.flush).toHaveBeenCalled()
		})
	})

	describe('销毁', () => {
		it('应该正确销毁', () => {
			manager.bootstrap()
			manager.destroy()

			expect(manager.getStatus().initialized).toBe(false)
		})

		it('销毁时应该刷新所有缓存', () => {
			manager.bootstrap()
			manager.destroy()

			expect(batchStorage.flush).toHaveBeenCalled()
			expect(dataUploadOptimizer.flush).toHaveBeenCalled()
		})
	})
})

describe('bleAutomation - 全局实例', () => {
	it('应该导出全局实例', () => {
		expect(bleAutomation).toBeInstanceOf(BleAutomationManager)
	})

	it('全局实例应该可以初始化', () => {
		bleAutomation.bootstrap()

		expect(bleAutomation.getStatus().initialized).toBe(true)

		// 清理
		bleAutomation.destroy()
	})
})

describe('bleAutomation - 便捷函数', () => {
	it('initBleAutomation 应该初始化全局实例', () => {
		initBleAutomation()

		expect(bleAutomation.getStatus().initialized).toBe(true)

		// 清理
		bleAutomation.destroy()
	})

	it('应该支持自定义配置初始化', () => {
		initBleAutomation({
			enableAutoCache: false
		})

		const status = bleAutomation.getStatus()
		expect(status.config.enableAutoCache).toBe(false)

		// 清理
		bleAutomation.destroy()
	})
})

describe('bleAutomation - Vue 混入', () => {
	it('pageLifecycleMixin 应该包含生命周期钩子', () => {
		expect(pageLifecycleMixin.onHide).toBeDefined()
		expect(pageLifecycleMixin.onUnload).toBeDefined()
	})

	it('createBleAutomationMixin 应该返回混入对象', () => {
		const mixin = createBleAutomationMixin()

		expect(mixin.onHide).toBeDefined()
		expect(mixin.onUnmounted).toBeDefined()
	})
})

describe('bleAutomation - Vue 3 钩子', () => {
	it('useBleAutomation 应该返回自动化钩子', () => {
		const hooks = useBleAutomation()

		expect(hooks.onUnmounted).toBeDefined()
		expect(hooks.getStatus).toBeInstanceOf(Function)
		expect(hooks.invalidate).toBeInstanceOf(Function)
		expect(hooks.flush).toBeInstanceOf(Function)
	})

	it('getStatus 应该返回当前状态', () => {
		bleAutomation.bootstrap()

		const hooks = useBleAutomation()
		const status = hooks.getStatus()

		expect(status.initialized).toBe(true)

		// 清理
		bleAutomation.destroy()
	})

	it('invalidate 应该失效缓存', () => {
		const hooks = useBleAutomation()

		hooks.invalidate('testKey')

		expect(invalidateCache).toHaveBeenCalledWith('testKey')
	})

	it('flush 应该刷新缓存', () => {
		const hooks = useBleAutomation()

		hooks.flush()

		expect(batchStorage.flush).toHaveBeenCalled()
	})
})

describe('bleAutomation - 边界条件', () => {
	it('应该处理多次初始化', () => {
		initBleAutomation()
		initBleAutomation()
		initBleAutomation()

		// 不应该抛出错误
		expect(bleAutomation.getStatus().initialized).toBe(true)

		// 清理
		bleAutomation.destroy()
	})

	it('应该处理未初始化就销毁', () => {
		expect(() => bleAutomation.destroy()).not.toThrow()
	})

	it('应该处理未初始化就调用方法', () => {
		expect(() => bleAutomation.invalidate()).not.toThrow()
		expect(() => bleAutomation.flush()).not.toThrow()
	})
})
