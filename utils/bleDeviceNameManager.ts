/**
 * BLE 设备名称管理器 - 单一数据源
 *
 * 解决问题：
 * - deviceName 在多处设置导致竞态条件
 * - 无法追踪 deviceName 的变化来源
 * - 连接匹配失败导致绿灯不亮
 *
 * 设计原则：
 * - 单一数据源 (Single Source of Truth)
 * - 优先级机制防止低优先级覆盖高优先级
 * - 完整的日志追踪便于调试
 * - 线程安全（通过优先级机制避免并发问题）
 */

/**
 * 设备名称来源类型
 */
export enum DeviceNameSource {
	MANUAL = 'manual',     // 用户手动连接（最高优先级）
	AUTO = 'auto',         // 自动连接（中等优先级）
	RESOLVE = 'resolve',   // 名称解析（中等优先级）
	SYSTEM = 'system'      // 系统回调（最低优先级）
}

/**
 * 设备名称记录
 */
interface DeviceNameRecord {
	name: string
	source: DeviceNameSource
	timestamp: number
	caller?: string  // 调用者信息，便于调试
}

/**
 * 设备名称管理器
 */
class BleDeviceNameManager {
	private _record: DeviceNameRecord | null = null
	private _history: DeviceNameRecord[] = []
	private readonly MAX_HISTORY = 10

	/**
	 * 优先级权重（数值越大优先级越高）
	 */
	private readonly SOURCE_PRIORITY: Record<DeviceNameSource, number> = {
		[DeviceNameSource.MANUAL]: 100,
		[DeviceNameSource.AUTO]: 50,
		[DeviceNameSource.RESOLVE]: 50,
		[DeviceNameSource.SYSTEM]: 10
	}

	/**
	 * 设置设备名称
	 * @param name 设备名称
	 * @param source 来源类型
	 * @param caller 调用者信息（可选）
	 * @returns 是否设置成功
	 */
	setDeviceName(name: string, source: DeviceNameSource, caller?: string): boolean {
		const trimmedName = String(name || '').trim()

		if (!trimmedName) {
			console.warn('[DeviceNameManager] 忽略空名称', { source, caller })
			return false
		}

		const now = Date.now()
		const newRecord: DeviceNameRecord = {
			name: trimmedName,
			source,
			timestamp: now,
			caller
		}

		// 检查是否应该更新
		if (this._record) {
			const currentPriority = this.SOURCE_PRIORITY[this._record.source]
			const newPriority = this.SOURCE_PRIORITY[source]

			// 同名同来源，跳过
			if (this._record.name === trimmedName && this._record.source === source) {
				console.log('[DeviceNameManager] 名称未变化', {
					name: trimmedName,
					source,
					caller
				})
				return false
			}

			// 低优先级尝试覆盖高优先级，拒绝
			if (newPriority < currentPriority) {
				console.warn('[DeviceNameManager] 拒绝低优先级覆盖', {
					current: { name: this._record.name, source: this._record.source, priority: currentPriority },
					new: { name: trimmedName, source, priority: newPriority, caller }
				})
				return false
			}

			// 同优先级，检查时间差（避免短时间内重复设置）
			if (newPriority === currentPriority && (now - this._record.timestamp) < 1000) {
				console.log('[DeviceNameManager] 同优先级短时间内跳过', {
					name: trimmedName,
					source,
					timeDiff: now - this._record.timestamp
				})
				return false
			}
		}

		// 更新记录
		this._record = newRecord
		this._addToHistory(newRecord)

		console.log('[DeviceNameManager] ✅ 设备名称已更新', {
			name: trimmedName,
			source,
			priority: this.SOURCE_PRIORITY[source],
			caller,
			previous: this._record ? this._record.name : '(无)'
		})

		return true
	}

	/**
	 * 获取当前设备名称
	 */
	get deviceName(): string {
		return this._record?.name || ''
	}

	/**
	 * 获取当前来源
	 */
	get source(): DeviceNameSource | null {
		return this._record?.source || null
	}

	/**
	 * 获取完整记录
	 */
	get record(): DeviceNameRecord | null {
		return this._record
	}

	/**
	 * 清除设备名称
	 */
	clear(caller?: string): void {
		if (this._record) {
			console.log('[DeviceNameManager] 清除设备名称', {
				previous: { name: this._record.name, source: this._record.source },
				caller
			})
			this._record = null
		}
	}

	/**
	 * 重置管理器
	 */
	reset(caller?: string): void {
		console.log('[DeviceNameManager] 重置管理器', { caller })
		this._record = null
		this._history = []
	}

	/**
	 * 获取历史记录
	 */
	getHistory(): DeviceNameRecord[] {
		return [...this._history]
	}

	/**
	 * 获取调试信息
	 */
	getDebugInfo(): {
		current: DeviceNameRecord | null
		history: DeviceNameRecord[]
		priorityMap: Record<string, number>
	} {
		return {
			current: this._record,
			history: [...this._history],
			priorityMap: this.SOURCE_PRIORITY
		}
	}

	/**
	 * 添加到历史记录
	 */
	private _addToHistory(record: DeviceNameRecord): void {
		this._history.push(record)
		// 只保留最近 N 条记录
		if (this._history.length > this.MAX_HISTORY) {
			this._history.shift()
		}
	}

	/**
	 * 检查是否匹配（用于设备连接后的验证）
	 */
	matches(targetName: string): boolean {
		if (!this._record) return false

		const normalize = (s: string) => String(s || '').trim().toLowerCase()
		return normalize(this._record.name) === normalize(targetName)
	}

	/**
	 * 获取标准化的设备名称（用于匹配）
	 */
	getNormalized(): string {
		return this.deviceName.trim().toLowerCase()
	}
}

// ========== 导出单例 ==========
export const deviceNameManager = new BleDeviceNameManager()

// ========== 导出便捷函数 ==========
/**
 * 设置设备名称（手动连接）
 */
export function setManualDeviceName(name: string, caller?: string): boolean {
	return deviceNameManager.setDeviceName(name, DeviceNameSource.MANUAL, caller || 'manual')
}

/**
 * 设置设备名称（自动连接）
 */
export function setAutoDeviceName(name: string, caller?: string): boolean {
	return deviceNameManager.setDeviceName(name, DeviceNameSource.AUTO, caller || 'auto')
}

/**
 * 设置设备名称（名称解析）
 */
export function setResolveDeviceName(name: string, caller?: string): boolean {
	return deviceNameManager.setDeviceName(name, DeviceNameSource.RESOLVE, caller || 'resolve')
}

/**
 * 设置设备名称（系统回调）
 */
export function setSystemDeviceName(name: string, caller?: string): boolean {
	return deviceNameManager.setDeviceName(name, DeviceNameSource.SYSTEM, caller || 'system')
}

/**
 * 获取当前设备名称
 */
export function getDeviceName(): string {
	return deviceNameManager.deviceName
}

/**
 * 清除设备名称
 */
export function clearDeviceName(caller?: string): void {
	deviceNameManager.clear(caller)
}

/**
 * 获取设备名称管理器调试信息
 */
export function getDeviceNameDebugInfo() {
	return deviceNameManager.getDebugInfo()
}
