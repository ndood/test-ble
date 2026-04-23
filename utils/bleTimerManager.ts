/**
 * BLE 定时器统一管理器
 *
 * 解决问题：
 * 1. 定时器分散在各处，难以统一清理
 * 2. 卡死重置时只清理部分定时器，导致状态不一致
 * 3. 无法追踪当前有哪些定时器在运行
 *
 * 使用方式：
 * ```typescript
 * timerManager.set('scan-timeout', callback, 20000)
 * timerManager.set('auto-connect-main', callback, 5000)
 * timerManager.clear('scan-timeout')
 * timerManager.clearAll()  // 重置时一键清除
 * ```
 */

type TimerCallback = () => void
type TimerKey = string

interface TimerInfo {
	key: TimerKey
	callback: TimerCallback
	delay: number
	createdAt: number
	timerId: any
	interval: boolean  // true=setInterval, false=setTimeout
}

export class BleTimerManager {
	private timers = new Map<TimerKey, TimerInfo>()

	/**
	 * 设置一次性定时器（setTimeout）
	 */
	set(key: TimerKey, callback: TimerCallback, delay: number): void {
		// 先清除同名定时器
		this.clear(key)

		const timerId = setTimeout(() => {
			// 回调执行后自动删除
			this.timers.delete(key)
			try {
				callback()
			} catch (e) {
				console.error(`[TimerManager] 定时器回调异常 [${key}]:`, e)
			}
		}, delay)

		this.timers.set(key, {
			key,
			callback,
			delay,
			createdAt: Date.now(),
			timerId,
			interval: false
		})

		console.log(`[TimerManager] ✅ 设置定时器 [${key}], ${delay}ms`)
	}

	/**
	 * 设置周期性定时器（setInterval）
	 */
	setInterval(key: TimerKey, callback: TimerCallback, interval: number): void {
		// 先清除同名定时器
		this.clear(key)

		const timerId = setInterval(() => {
			try {
				callback()
			} catch (e) {
				console.error(`[TimerManager] 定时器回调异常 [${key}]:`, e)
			}
		}, interval)

		this.timers.set(key, {
			key,
			callback,
			delay: interval,
			createdAt: Date.now(),
			timerId,
			interval: true
		})

		console.log(`[TimerManager] ✅ 设置周期定时器 [${key}], ${interval}ms`)
	}

	/**
	 * 清除指定定时器
	 */
	clear(key: TimerKey): void {
		const info = this.timers.get(key)
		if (info) {
			if (info.interval) {
				clearInterval(info.timerId)
			} else {
				clearTimeout(info.timerId)
			}
			this.timers.delete(key)
			console.log(`[TimerManager] 🗑️ 清除定时器 [${key}]`)
		}
	}

	/**
	 * 清除所有定时器（用于重置）
	 */
	clearAll(): void {
		const count = this.timers.size
		this.timers.forEach((info) => {
			if (info.interval) {
				clearInterval(info.timerId)
			} else {
				clearTimeout(info.timerId)
			}
		})
		this.timers.clear()
		console.log(`[TimerManager] 🗑️ 清除所有定时器，共 ${count} 个`)
	}

	/**
	 * 检查指定定时器是否存在
	 */
	has(key: TimerKey): boolean {
		return this.timers.has(key)
	}

	/**
	 * 获取定时器信息（调试用）
	 getInfo(key: TimerKey): TimerInfo | undefined {
		return this.timers.get(key)
	}

	/**
	 * 获取所有定时器信息（调试用）
	 */
	getAllInfo(): TimerInfo[] {
		return Array.from(this.timers.values())
	}

	/**
	 * 获取定时器数量
	 */
	get size(): number {
		return this.timers.size
	}

	/**
	 * 清除超时的定时器（超过指定时间未清理的）
	 * 用于异常恢复
	 */
	clearStale(maxAge: number = 60000): number {
		const now = Date.now()
		let cleared = 0

		this.timers.forEach((info, key) => {
			if (now - info.createdAt > maxAge) {
				if (info.interval) {
					clearInterval(info.timerId)
				} else {
					clearTimeout(info.timerId)
				}
				this.timers.delete(key)
				cleared++
				console.warn(`[TimerManager] ⚠️ 清除过期定时器 [${key}], 存在时间: ${now - info.createdAt}ms`)
			}
		})

		if (cleared > 0) {
			console.log(`[TimerManager] 🗑️ 清除了 ${cleared} 个过期定时器`)
		}

		return cleared
	}
}

// 单例导出
export const timerManager = new BleTimerManager()

export default timerManager
