/**
 * BLE 连接锁管理器
 *
 * 解决并发连接冲突问题
 * 实现设备连接互斥锁和请求队列
 */

import { logger } from './bleLogger'

/**
 * 连接锁状态
 */
export enum LockState {
	AVAILABLE = 'available',
	LOCKED = 'locked',
	WAITING = 'waiting',
	TIMEOUT = 'timeout'
}

/**
 * 连接请求
 */
export interface ConnectionRequest {
	id: string
	deviceId: string
	deviceName: string
	priority: number
	requestedAt: number
	timeout: number
	callback: () => Promise<boolean>
	resolve?: (result: boolean) => void
	reject?: (error: Error) => void
}

/**
 * 连接锁
 */
export interface ConnectionLock {
	deviceId: string
	deviceName: string
	holder: string | null
	lockedAt: number
	state: LockState
	requestQueue: ConnectionRequest[]
}

/**
 * 连接锁管理器配置
 */
export interface ConnectionLockConfig {
	lockTimeout: number           // 锁超时时间
	requestTimeout: number        // 请求超时时间
	maxQueueSize: number          // 最大队列长度
	enablePriority: boolean       // 是否启用优先级
}

/**
 * 连接锁管理器
 *
 * 为每个设备维护独立的连接锁
 */
export class ConnectionLockManager {
	private locks = new Map<string, ConnectionLock>()
	private config: ConnectionLockConfig
	private cleanupTimer: any = null

	constructor(config?: Partial<ConnectionLockConfig>) {
		this.config = {
			lockTimeout: 30000,      // 30秒
			requestTimeout: 10000,   // 10秒
			maxQueueSize: 10,
			enablePriority: true,
			...config
		}

		this.startCleanupTimer()
	}

	/**
	 * 生成唯一请求ID
	 */
	private generateRequestId(): string {
		return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
	}

	/**
	 * 获取或创建设备锁
	 */
	private getOrCreateLock(deviceId: string, deviceName: string): ConnectionLock {
		if (!this.locks.has(deviceId)) {
			this.locks.set(deviceId, {
				deviceId,
				deviceName,
				holder: null,
				lockedAt: 0,
				state: LockState.AVAILABLE,
				requestQueue: []
			})

			logger.state.debug('创建连接锁', { deviceId, deviceName })
		}

		return this.locks.get(deviceId)!
	}

	/**
	 * 请求设备连接
	 */
	async requestConnection(
		deviceId: string,
		deviceName: string,
		callback: () => Promise<boolean>,
		options?: {
			priority?: number
			timeout?: number
		}
	): Promise<boolean> {
		const lock = this.getOrCreateLock(deviceId, deviceName)

		// 检查锁是否可用
		if (lock.state === LockState.AVAILABLE) {
			// 直接获取锁
			return this.acquireLock(lock, callback)
		}

		// 检查队列是否已满
		if (lock.requestQueue.length >= this.config.maxQueueSize) {
			logger.state.warn('连接请求队列已满', {
				deviceId,
				queueSize: lock.requestQueue.length
			})
			throw new Error('Connection request queue is full')
		}

		// 添加到队列
		const requestId = this.generateRequestId()
		const request: ConnectionRequest = {
			id: requestId,
			deviceId,
			deviceName,
			priority: options?.priority ?? 0,
			requestedAt: Date.now(),
			timeout: options?.timeout ?? this.config.requestTimeout,
			callback
		}

		// 按优先级插入队列
		this.insertRequestByPriority(lock, request)

		logger.state.debug('连接请求已加入队列', {
			requestId,
			deviceId,
			priority: request.priority,
			queuePosition: lock.requestQueue.indexOf(request)
		})

		// 返回Promise，等待锁释放
		return new Promise((resolve, reject) => {
			request.resolve = resolve
			request.reject = reject

			// 设置超时
			setTimeout(() => {
				if (lock.requestQueue.includes(request)) {
					const index = lock.requestQueue.indexOf(request)
					lock.requestQueue.splice(index, 1)

					logger.state.warn('连接请求超时', {
						requestId,
						deviceId
					})

					reject(new Error('Connection request timeout'))
				}
			}, request.timeout)
		})
	}

	/**
	 * 按优先级插入请求
	 */
	private insertRequestByPriority(lock: ConnectionLock, request: ConnectionRequest): void {
		if (!this.config.enablePriority) {
			lock.requestQueue.push(request)
			return
		}

		// 找到插入位置
		let insertIndex = lock.requestQueue.length
		for (let i = 0; i < lock.requestQueue.length; i++) {
			if (request.priority > lock.requestQueue[i].priority) {
				insertIndex = i
				break
			}
		}

		lock.requestQueue.splice(insertIndex, 0, request)
	}

	/**
	 * 获取锁
	 */
	private async acquireLock(lock: ConnectionLock, callback: () => Promise<boolean>): Promise<boolean> {
		lock.state = LockState.LOCKED
		lock.lockedAt = Date.now()
		lock.holder = this.generateRequestId()

		logger.state.info('获取连接锁', {
			deviceId: lock.deviceId,
			holder: lock.holder
		})

		try {
			const result = await callback()
			return result
		} finally {
			this.releaseLock(lock)
		}
	}

	/**
	 * 释放锁
	 */
	private releaseLock(lock: ConnectionLock): void {
		logger.state.info('释放连接锁', {
			deviceId: lock.deviceId,
			holder: lock.holder
		})

		lock.state = LockState.AVAILABLE
		lock.holder = null
		lock.lockedAt = 0

		// 处理队列中的下一个请求
		this.processNextRequest(lock)
	}

	/**
	 * 处理队列中的下一个请求
	 */
	private processNextRequest(lock: ConnectionLock): void {
		if (lock.requestQueue.length === 0) {
			return
		}

		const request = lock.requestQueue.shift()!

		logger.state.debug('处理队列中的连接请求', {
			requestId: request.id,
			deviceId: lock.deviceId
		})

		// 获取锁并执行回调
		this.acquireLock(lock, request.callback)
			.then(result => {
				if (request.resolve) {
					request.resolve(result)
				}
			})
			.catch(error => {
				if (request.reject) {
					request.reject(error)
				}
			})
	}

	/**
	 * 取消连接请求
	 */
	cancelRequest(deviceId: string, requestId: string): boolean {
		const lock = this.locks.get(deviceId)

		if (!lock) {
			return false
		}

		const index = lock.requestQueue.findIndex(r => r.id === requestId)

		if (index >= 0) {
			lock.requestQueue.splice(index, 1)
			logger.state.debug('取消连接请求', { requestId, deviceId })
			return true
		}

		return false
	}

	/**
	 * 强制释放设备锁
	 */
	forceRelease(deviceId: string): boolean {
		const lock = this.locks.get(deviceId)

		if (!lock || lock.state !== LockState.LOCKED) {
			return false
		}

		logger.state.warn('强制释放连接锁', { deviceId })

		this.releaseLock(lock)
		return true
	}

	/**
	 * 获取设备锁状态
	 */
	getLockStatus(deviceId: string): {
		state: LockState
		holder: string | null
		queueSize: number
		lockedDuration: number
	} | null {
		const lock = this.locks.get(deviceId)

		if (!lock) {
			return null
		}

		return {
			state: lock.state,
			holder: lock.holder,
			queueSize: lock.requestQueue.length,
			lockedDuration: lock.lockedAt > 0 ? Date.now() - lock.lockedAt : 0
		}
	}

	/**
	 * 获取所有锁状态
	 */
	getAllLockStatus(): Record<string, any> {
		const status: Record<string, any> = {}

		for (const [deviceId, lock] of this.locks.entries()) {
			status[deviceId] = {
				deviceName: lock.deviceName,
				state: lock.state,
				holder: lock.holder,
				queueSize: lock.requestQueue.length,
				lockedDuration: lock.lockedAt > 0 ? Date.now() - lock.lockedAt : 0
			}
		}

		return status
	}

	/**
	 * 清理超时的锁
	 */
	private cleanupTimeoutLocks(): void {
		const now = Date.now()

		for (const [deviceId, lock] of this.locks.entries()) {
			// 清理超时的锁定状态
			if (lock.state === LockState.LOCKED && lock.lockedAt > 0) {
				const lockedDuration = now - lock.lockedAt

				if (lockedDuration > this.config.lockTimeout) {
					logger.state.warn('连接锁超时，强制释放', {
						deviceId,
						lockedDuration
					})

					this.releaseLock(lock)
				}
			}

			// 清理空锁（没有队列且未锁定）
			if (lock.state === LockState.AVAILABLE && lock.requestQueue.length === 0) {
				this.locks.delete(deviceId)
			}
		}
	}

	/**
	 * 启动清理定时器
	 */
	private startCleanupTimer(): void {
		this.cleanupTimer = setInterval(() => {
			this.cleanupTimeoutLocks()
		}, 5000)  // 每5秒检查一次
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
	 * 销毁管理器
	 */
	destroy(): void {
		this.stopCleanupTimer()
		this.locks.clear()
		logger.state.info('销毁连接锁管理器')
	}
}

/**
 * 全局连接锁管理器实例
 */
export const connectionLockManager = new ConnectionLockManager()

/**
 * 便捷函数：请求连接
 */
export async function requestConnection(
	deviceId: string,
	deviceName: string,
	callback: () => Promise<boolean>,
	options?: {
		priority?: number
		timeout?: number
	}
): Promise<boolean> {
	return connectionLockManager.requestConnection(deviceId, deviceName, callback, options)
}

/**
 * 便捷函数：取消连接请求
 */
export function cancelConnectionRequest(deviceId: string, requestId: string): boolean {
	return connectionLockManager.cancelRequest(deviceId, requestId)
}

/**
 * 便捷函数：强制释放锁
 */
export function forceReleaseConnection(deviceId: string): boolean {
	return connectionLockManager.forceRelease(deviceId)
}
