/**
 * BLE 自动化管理器
 *
 * 自动处理所有优化带来的复杂性，无需用户手动操作
 */

import { invalidateCache, warmupCache } from '@/utils/bleStorage'
import { batchStorage } from '@/utils/bleDeviceHelpers'
import { dataUploadOptimizer } from '@/utils/bleDataUpload'
import { logger } from '@/utils/bleLogger'

/**
 * 页面生命周期钩子类型
 */
type LifecycleHook = () => void | Promise<void>

/**
 * 自动化管理器配置
 */
export interface AutomationConfig {
	// 是否启用自动缓存管理
	enableAutoCache?: boolean
	// 是否启用自动批量存储刷新
	enableAutoBatchFlush?: boolean
	// 是否启用自动队列溢出处理
	enableAutoOverflow?: boolean
	// 需要自动失效缓存的存储键
	watchedKeys?: string[]
	// 缓存预热键
	warmupKeys?: string[]
}

/**
 * BLE 自动化管理器
 */
export class BleAutomationManager {
	private config: Required<AutomationConfig>
	private listeners: Array<() => void> = []
	private initialized = false

	constructor(config: AutomationConfig = {}) {
		this.config = {
			enableAutoCache: true,
			enableAutoBatchFlush: true,
			enableAutoOverflow: true,
			watchedKeys: [
				'MY_DEVICES_CACHED',
				'LAST_BLE_DEVICE',
				'ACTIVE_DEVICE_FOR_TODAY',
				'BLE_DELETED_DEVICES',
				'BLE_DEVICE_REGISTRATION_DATES'
			],
			warmupKeys: [
				'MY_DEVICES_CACHED',
				'LAST_BLE_DEVICE',
				'ACTIVE_DEVICE_FOR_TODAY'
			],
			...config
		}
	}

	/**
	 * 初始化自动管理
	 */
	bootstrap(): void {
		if (this.initialized) {
			logger.storage.warn('自动化管理器已初始化')
			return
		}

		logger.storage.info('初始化 BLE 自动化管理')

		// 1. 预热缓存
		if (this.config.enableAutoCache && this.config.warmupKeys.length > 0) {
			try {
				warmupCache(this.config.warmupKeys)
				logger.storage.info('缓存预热完成', { count: this.config.warmupKeys.length })
			} catch (error) {
				logger.storage.error('缓存预热失败', error)
			}
		}

		// 2. 监听页面生命周期
		this.setupLifecycleHooks()

		// 3. 拦截存储操作
		if (this.config.enableAutoCache) {
			this.setupStorageInterceptors()
		}

		// 4. 处理队列溢出
		if (this.config.enableAutoOverflow) {
			this.setupOverflowHandling()
		}

		this.initialized = true
		logger.storage.info('BLE 自动化管理已启动')
	}

	/**
	 * 设置生命周期钩子
	 */
	private setupLifecycleHooks(): void {
		// uni-app 页面生命周期
		if (typeof uni !== 'undefined') {
			// 监听页面隐藏
			const originalOnHide = (getCurrentPages as any)?.()?.onHide
			// 这里需要由页面调用 registerOnHide
		}
	}

	/**
	 * 注册页面隐藏钩子（供页面调用）
	 */
	registerOnHide(hook: LifecycleHook): void {
		if (!this.config.enableAutoBatchFlush) return

		const wrappedHook = () => {
			try {
				hook()
				// 自动刷新批量存储
				batchStorage.flush()
				logger.storage.debug('页面隐藏，已刷新批量存储')
			} catch (error) {
				logger.storage.error('页面隐藏钩子执行失败', error)
			}
		}

		this.listeners.push(wrappedHook)
	}

	/**
	 * 注册页面卸载钩子（供页面调用）
	 */
	registerOnUnload(hook: LifecycleHook): void {
		if (!this.config.enableAutoBatchFlush) return

		const wrappedHook = () => {
			try {
				hook()
				// 自动刷新批量存储
				batchStorage.flush()
				// 自动刷新数据上报队列
				dataUploadOptimizer.flush()
				logger.storage.debug('页面卸载，已刷新所有缓存')
			} catch (error) {
				logger.storage.error('页面卸载钩子执行失败', error)
			}
		}

		this.listeners.push(wrappedHook)
	}

	/**
	 * 设置存储拦截器
	 */
	private setupStorageInterceptors(): void {
		// 拦截 uni.setStorageSync，自动失效缓存
		if (typeof uni !== 'undefined') {
			const originalSetStorage = uni.setStorageSync
			const watchedKeys = new Set(this.config.watchedKeys)

			uni.setStorageSync = (key: string, data: any) => {
				// 先执行原始操作
				const result = originalSetStorage.call(uni, key, data)

				// 如果是监听的键，自动失效缓存
				if (watchedKeys.has(key)) {
					invalidateCache(key)
					logger.storage.debug('自动失效缓存', { key })
				}

				return result
			}
		}
	}

	/**
	 * 设置队列溢出处理
	 */
	private setupOverflowHandling(): void {
		// 数据上报优化器已经内置了溢出处理
		// 这里只需要确保在应用后台时刷新
		if (typeof uni !== 'undefined') {
			uni.onAppHide?.(() => {
				try {
					dataUploadOptimizer.flush()
					logger.storage.info('应用后台，已刷新数据上报队列')
				} catch (error) {
					logger.storage.error('刷新数据上报队列失败', error)
				}
			})
		}
	}

	/**
	 * 销毁自动管理器
	 */
	destroy(): void {
		logger.storage.info('销毁 BLE 自动化管理器')

		// 执行所有清理钩子
		for (const listener of this.listeners) {
			try {
				listener()
			} catch (error) {
				logger.storage.error('清理钩子执行失败', error)
			}
		}

		this.listeners = []
		this.initialized = false

		// 刷新所有缓存
		try {
			batchStorage.flush()
			dataUploadOptimizer.flush()
		} catch (error) {
			logger.storage.error('刷新缓存失败', error)
		}
	}

	/**
	 * 手动触发缓存失效（外部调用）
	 */
	invalidate(key?: string): void {
		invalidateCache(key)
	}

	/**
	 * 手动触发批量存储刷新（外部调用）
	 */
	flush(): void {
		batchStorage.flush()
		dataUploadOptimizer.flush()
	}

	/**
	 * 获取自动化状态
	 */
	getStatus(): {
		initialized: boolean
		config: AutomationConfig
		cacheSize: number
		batchStoragePending: number
		uploadQueueSize: number
	} {
		return {
			initialized: this.initialized,
			config: this.config,
			cacheSize: 0, // TODO: 实现缓存大小统计
			batchStoragePending: 0, // TODO: 实现批量存储统计
			uploadQueueSize: dataUploadOptimizer.getQueueStatus().queueSize
		}
	}
}

/**
 * 全局自动化管理器实例
 */
export const bleAutomation = new BleAutomationManager()

/**
 * 页面混入：自动处理生命周期
 */
export const pageLifecycleMixin = {
	onHide() {
		bleAutomation.registerOnHide(() => {
			// 用户原始的 onHide 逻辑在这里执行
		})
	},

	onUnload() {
		bleAutomation.registerOnUnload(() => {
			// 用户原始的 onUnload 逻辑在这里执行
		})
	}
}

/**
 * 自动化初始化函数（在 App.vue 中调用）
 */
export function initBleAutomation(config?: AutomationConfig): void {
	const manager = config ? new BleAutomationManager(config) : bleAutomation
	manager.bootstrap()
}

/**
 * Vue 混入（Vue 2 / Vue 3 兼容）
 */
export function createBleAutomationMixin() {
	return {
		onHide() {
			if (bleAutomation) {
				batchStorage.flush()
				logger.storage.debug('Vue onHide: 批量存储已刷新')
			}
		},

		onUnmounted() {
			if (bleAutomation) {
				batchStorage.flush()
				dataUploadOptimizer.flush()
				logger.storage.debug('Vue onUnmounted: 所有缓存已刷新')
			}
		}
	}
}

/**
 * Compose API 钩子（Vue 3）
 */
export function useBleAutomation() {
	const onUnmounted = (hook: () => void) => {
		bleAutomation.registerOnUnload(hook)
	}

	const getStatus = () => bleAutomation.getStatus()

	const invalidate = (key?: string) => bleAutomation.invalidate(key)

	const flush = () => bleAutomation.flush()

	return {
		onUnmounted,
		getStatus,
		invalidate,
		flush
	}
}
