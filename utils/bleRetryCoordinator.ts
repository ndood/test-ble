/**
 * BLE 重试协调器
 *
 * 解决重试风暴问题，统一管理重试时机
 * 使用指数退避算法和优先级队列避免网络拥堵
 */

import { logger } from './bleLogger'

/**
 * 重试项优先级
 */
export enum RetryPriority {
	CRITICAL = 0,    // 关键重试（立即执行）
	HIGH = 1,        // 高优先级
	NORMAL = 2,      // 普通优先级
	LOW = 3          // 低优先级
}

/**
 * 重试项
 */
export interface RetryItem {
	id: string
	priority: RetryPriority
	attempt: number
	maxAttempts: number
	baseDelay: number
	callback: () => Promise<boolean>
	lastAttemptTime: number
	nextAttemptTime: number
	error?: Error
	metadata?: Record<string, any>
}

/**
 * 重试配置
 */
export interface RetryCoordinatorConfig {
	maxConcurrent: number           // 最大并发重试数
	baseDelay: number               // 基础延迟（ms）
	maxDelay: number                // 最大延迟（ms）
	backoffMultiplier: number       // 退避乘数
	jitterEnabled: boolean          // 是否启用抖动
	jitterFactor: number            // 抖动因子
	queueMaxSize: number            // 队列最大大小
	cleanupInterval: number         // 清理间隔
}

/**
 * 重试统计
 */
export interface RetryStats {
	totalRetries: number
	successfulRetries: number
	failedRetries: number
	averageAttempts: number
	currentQueueSize: number
	processingCount: number
	pendingByPriority: Record<RetryPriority, number>
}

/**
 * 重试协调器
 *
 * 统一管理所有重试操作，避免重试风暴
 */
export class RetryCoordinator {
	private queue: RetryItem[] = []
	private processing = new Set<string>()
	private retryTimer: any = null
	private cleanupTimer: any = null
	private config: RetryCoordinatorConfig
	private stats = {
		totalRetries: 0,
		successfulRetries: 0,
		failedRetries: 0,
		totalAttempts: 0
	}

	constructor(config?: Partial<RetryCoordinatorConfig>) {
		this.config = {
			maxConcurrent: 3,
			baseDelay: 1000,
			maxDelay: 60000,
			backoffMultiplier: 2,
			jitterEnabled: true,
			jitterFactor: 0.1,
			queueMaxSize: 100,
			cleanupInterval: 30000,
			...config
		}

		this.startCleanupTimer()
	}

	/**
	 * 计算下次重试延迟（指数退避）
	 */
	private calculateDelay(item: RetryItem): number {
		// 指数退避：baseDelay * (backoffMultiplier ^ attempt)
		let delay = this.config.baseDelay * Math.pow(this.config.backoffMultiplier, item.attempt)

		// 限制最大延迟
		delay = Math.min(delay, this.config.maxDelay)

		// 添加抖动（避免同时重试）
		if (this.config.jitterEnabled) {
			const jitter = delay * this.config.jitterFactor
			delay = delay + (Math.random() - 0.5) * 2 * jitter
		}

		return Math.max(0, delay)
	}

	/**
	 * 生成唯一ID
	 */
	private generateId(): string {
		return `retry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
	}

	/**
	 * 添加重试项
	 */
	addRetry(
		callback: () => Promise<boolean>,
		options?: {
			priority?: RetryPriority
			maxAttempts?: number
			baseDelay?: number
			metadata?: Record<string, any>
		}
	): string | null {
		// 检查队列是否已满
		if (this.queue.length >= this.config.queueMaxSize) {
			// 移除低优先级项
			const lowPriorityIndex = this.queue.findIndex(
				item => item.priority === RetryPriority.LOW
			)
			if (lowPriorityIndex >= 0) {
				this.queue.splice(lowPriorityIndex, 1)
			} else {
				logger.retry.warn('重试队列已满，拒绝添加新重试', {
					queueSize: this.queue.length
				})
				return null
			}
		}

		const id = this.generateId()
		const now = Date.now()

		const item: RetryItem = {
			id,
			priority: options?.priority ?? RetryPriority.NORMAL,
			attempt: 0,
			maxAttempts: options?.maxAttempts ?? 3,
			baseDelay: options?.baseDelay ?? this.config.baseDelay,
			callback,
			lastAttemptTime: 0,
			nextAttemptTime: now + this.calculateDelay({
				id,
				priority: options?.priority ?? RetryPriority.NORMAL,
				attempt: 0,
				maxAttempts: options?.maxAttempts ?? 3,
				baseDelay: options?.baseDelay ?? this.config.baseDelay,
				callback,
				lastAttemptTime: 0,
				nextAttemptTime: 0
			}),
			metadata: options?.metadata
		}

		// 按优先级和下次尝试时间插入队列
		this.insertSorted(item)

		this.stats.totalRetries++

		logger.retry.debug('添加重试项', {
			id,
			priority: item.priority,
			queueSize: this.queue.length
		})

		// 调度重试
		this.scheduleRetry()

		return id
	}

	/**
	 * 按优先级和时间插入队列
	 */
	private insertSorted(item: RetryItem): void {
		// 找到插入位置（按优先级和下次尝试时间排序）
		let insertIndex = this.queue.length

		for (let i = 0; i < this.queue.length; i++) {
			const existing = this.queue[i]

			// 优先级高的排在前面
			if (item.priority < existing.priority) {
				insertIndex = i
				break
			}

			// 同优先级按时间排序
			if (item.priority === existing.priority) {
				if (item.nextAttemptTime < existing.nextAttemptTime) {
					insertIndex = i
					break
				}
			}
		}

		this.queue.splice(insertIndex, 0, item)
	}

	/**
	 * 取消重试
	 */
	cancelRetry(id: string): boolean {
		const index = this.queue.findIndex(item => item.id === id)

		if (index >= 0) {
			this.queue.splice(index, 1)
			logger.retry.debug('取消重试', { id })
			return true
		}

		return false
	}

	/**
	 * 调度重试
	 */
	private scheduleRetry(): void {
		if (this.retryTimer) {
			return
		}

		// 检查是否有待处理的重试项
		if (this.queue.length === 0) {
			return
		}

		// 检查是否达到最大并发数
		if (this.processing.size >= this.config.maxConcurrent) {
			return
		}

		// 找到可以执行的重试项
		const now = Date.now()
		const readyIndex = this.queue.findIndex(
			item => item.nextAttemptTime <= now && !this.processing.has(item.id)
		)

		if (readyIndex < 0) {
			// 没有准备好的项，设置定时器等待最近的项
			const nextItem = this.queue[0]
			if (nextItem) {
				const delay = Math.max(0, nextItem.nextAttemptTime - now)
				this.retryTimer = setTimeout(() => {
					this.retryTimer = null
					this.processRetries()
				}, delay)
			}
			return
		}

		// 立即处理准备好的项
		this.retryTimer = setTimeout(() => {
			this.retryTimer = null
			this.processRetries()
		}, 0)
	}

	/**
	 * 处理重试
	 */
	private async processRetries(): Promise<void> {
		const now = Date.now()
		const itemsToProcess: RetryItem[] = []

		// 找出可以处理的重试项
		for (let i = this.queue.length - 1; i >= 0; i--) {
			const item = this.queue[i]

			if (item.nextAttemptTime <= now && itemsToProcess.length < this.config.maxConcurrent) {
				itemsToProcess.push(item)
				this.queue.splice(i, 1)
				this.processing.add(item.id)
			}
		}

		// 并发处理
		const promises = itemsToProcess.map(item => this.processItem(item))
		await Promise.all(promises)

		// 继续调度
		this.scheduleRetry()
	}

	/**
	 * 处理单个重试项
	 */
	private async processItem(item: RetryItem): Promise<void> {
		logger.retry.debug('处理重试项', {
			id: item.id,
			attempt: item.attempt + 1,
			priority: item.priority
		})

		item.lastAttemptTime = Date.now()
		this.stats.totalAttempts++

		try {
			const success = await item.callback()

			this.processing.delete(item.id)

			if (success) {
				this.stats.successfulRetries++
				logger.retry.info('重试成功', {
					id: item.id,
					attempt: item.attempt + 1
				})
			} else {
				this.handleRetryFailure(item, new Error('Callback returned false'))
			}
		} catch (error) {
			this.processing.delete(item.id)
			this.handleRetryFailure(item, error as Error)
		}
	}

	/**
	 * 处理重试失败
	 */
	private handleRetryFailure(item: RetryItem, error: Error): void {
		item.error = error
		item.attempt++

		if (item.attempt >= item.maxAttempts) {
			this.stats.failedRetries++
			logger.retry.error('重试失败，达到最大尝试次数', {
				id: item.id,
				attempt: item.attempt,
				error: error.message
			})
			return
		}

		// 重新计算下次尝试时间
		item.nextAttemptTime = Date.now() + this.calculateDelay(item)

		// 重新加入队列
		this.insertSorted(item)

		logger.retry.warn('重试失败，将稍后重试', {
			id: item.id,
			attempt: item.attempt,
			nextAttemptIn: item.nextAttemptTime - Date.now()
		})

		// 重新调度
		this.scheduleRetry()
	}

	/**
	 * 获取统计信息
	 */
	getStats(): RetryStats {
		const pendingByPriority: Record<RetryPriority, number> = {
			[RetryPriority.CRITICAL]: 0,
			[RetryPriority.HIGH]: 0,
			[RetryPriority.NORMAL]: 0,
			[RetryPriority.LOW]: 0
		}

		for (const item of this.queue) {
			pendingByPriority[item.priority]++
		}

		const averageAttempts = this.stats.totalRetries > 0
			? this.stats.totalAttempts / this.stats.totalRetries
			: 0

		return {
			totalRetries: this.stats.totalRetries,
			successfulRetries: this.stats.successfulRetries,
			failedRetries: this.stats.failedRetries,
			averageAttempts,
			currentQueueSize: this.queue.length,
			processingCount: this.processing.size,
			pendingByPriority
		}
	}

	/**
	 * 获取队列状态
	 */
	getQueueStatus(): Array<{
		id: string
		priority: RetryPriority
		attempt: number
		maxAttempts: number
		nextAttemptIn: number
		metadata?: Record<string, any>
	}> {
		const now = Date.now()

		return this.queue.map(item => ({
			id: item.id,
			priority: item.priority,
			attempt: item.attempt,
			maxAttempts: item.maxAttempts,
			nextAttemptIn: Math.max(0, item.nextAttemptTime - now),
			metadata: item.metadata
		}))
	}

	/**
	 * 清理过期的重试项
	 */
	private cleanupExpiredItems(): void {
		const now = Date.now()
		const expiredItems: RetryItem[] = []

		for (let i = this.queue.length - 1; i >= 0; i--) {
			const item = this.queue[i]

			// 清理超过最大延迟时间的项
			if (now - item.lastAttemptTime > this.config.maxDelay * 2) {
				expiredItems.push(item)
				this.queue.splice(i, 1)
			}
		}

		if (expiredItems.length > 0) {
			logger.retry.info('清理过期重试项', { count: expiredItems.length })
		}
	}

	/**
	 * 启动清理定时器
	 */
	private startCleanupTimer(): void {
		this.cleanupTimer = setInterval(() => {
			this.cleanupExpiredItems()
		}, this.config.cleanupInterval)
	}

	/**
	 * 停止清理定时器
	 */
	private stopCleanupTimer(): void {
		if (this.cleanupTimer) {
			clearInterval(this.cleanupTimer)
			this.cleanupTimer = null
		}
	}

	/**
	 * 清空队列
	 */
	clearQueue(): void {
		const count = this.queue.length
		this.queue = []
		this.processing.clear()

		logger.retry.info('清空重试队列', { count })
	}

	/**
	 * 暂停处理
	 */
	pause(): void {
		if (this.retryTimer) {
			clearTimeout(this.retryTimer)
			this.retryTimer = null
		}
		logger.retry.info('暂停重试处理')
	}

	/**
	 * 恢复处理
	 */
	resume(): void {
		logger.retry.info('恢复重试处理')
		this.scheduleRetry()
	}

	/**
	 * 销毁协调器
	 */
	destroy(): void {
		this.pause()
		this.stopCleanupTimer()
		this.clearQueue()
		logger.retry.info('销毁重试协调器')
	}
}

/**
 * 全局重试协调器实例
 */
export const retryCoordinator = new RetryCoordinator()

/**
 * 便捷函数：添加重试
 */
export function addRetry(
	callback: () => Promise<boolean>,
	options?: {
		priority?: RetryPriority
		maxAttempts?: number
		baseDelay?: number
		metadata?: Record<string, any>
	}
): string | null {
	return retryCoordinator.addRetry(callback, options)
}

/**
 * 便捷函数：取消重试
 */
export function cancelRetry(id: string): boolean {
	return retryCoordinator.cancelRetry(id)
}

/**
 * 便捷函数：获取重试统计
 */
export function getRetryStats(): RetryStats {
	return retryCoordinator.getStats()
}

/**
 * 便捷函数：清空重试队列
 */
export function clearRetryQueue(): void {
	retryCoordinator.clearQueue()
}
