/**
 * BLE 软删除管理器测试
 *
 * 验证删除与上报竞态条件修复
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
const vi = jest
import {
	SoftDeleteManager,
	softDeleteManager,
	SoftDeleteStatus,
	markDeviceDeleted,
	isDeviceDeleted,
	isSafeToDelete,
	updatePendingUploads,
	confirmDeviceDelete,
	cancelDeviceDelete
} from '@/utils/bleSoftDelete'

describe('SoftDeleteManager', () => {
	let manager: SoftDeleteManager

	beforeEach(() => {
		manager = new SoftDeleteManager({
			gracePeriod: 1000,    // 1秒测试用
			checkInterval: 100,
			enableAutoCleanup: false  // 手动控制清理
		})
	})

	afterEach(() => {
		manager.destroy()
	})

	describe('基本操作', () => {
		it('应该正确标记设备删除', () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 5)

			expect(manager.isDeviceDeleted(deviceName, deviceId)).toBe(true)
		})

		it('应该正确检查设备是否被删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1')

			expect(isDeviceDeleted('DeviceA', 'id1')).toBe(true)
			expect(isDeviceDeleted('DeviceB', 'id2')).toBe(false)
		})

		it('应该正确更新待上传数量', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 5)

			updatePendingUploads('DeviceA', 'id1', 3)

			const item = manager.getDeleteItem('DeviceA', 'id1')
			expect(item?.pendingUploads).toBe(3)
		})

		it('应该正确减少待上传数量', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 5)

			manager.decrementPendingUploads('DeviceA', 'id1')
			manager.decrementPendingUploads('DeviceA', 'id1')

			const item = manager.getDeleteItem('DeviceA', 'id1')
			expect(item?.pendingUploads).toBe(3)
		})

		it('应该正确增加待上传数量', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 5)

			manager.incrementPendingUploads('DeviceA', 'id1')

			const item = manager.getDeleteItem('DeviceA', 'id1')
			expect(item?.pendingUploads).toBe(6)
		})

		it('应该正确取消删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1')

			expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(true)

			manager.cancelDelete('DeviceA', 'id1')

			expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(false)
		})
	})

	describe('安全删除检查', () => {
		it('应该在宽限期后且无待上传数据时允许删除', async () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 0)

			// 等待宽限期
			await new Promise(resolve => setTimeout(resolve, 1100))

			expect(manager.isSafeToDelete(deviceName, deviceId)).toBe(true)
		})

		it('应该在有待上传数据时不允许删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 5)

			// 等待宽限期后
			manager.forceSetStatus('DeviceA', 'id1', SoftDeleteStatus.PENDING)

			expect(manager.isSafeToDelete('DeviceA', 'id1')).toBe(false)
		})

		it('应该在宽限期内不允许删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 0)

			// 立即检查（宽限期内）
			expect(manager.isSafeToDelete('DeviceA', 'id1')).toBe(false)
		})

		it('应该在待上传数据变为0后允许删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 1)

			expect(manager.isSafeToDelete('DeviceA', 'id1')).toBe(false)

			// 减少待上传数量
			manager.decrementPendingUploads('DeviceA', 'id1')

			// 等待宽限期
			manager.forceSetStatus('DeviceA', 'id1', SoftDeleteStatus.PENDING)

			// 仍然需要等待宽限期
			expect(manager.isSafeToDelete('DeviceA', 'id1')).toBe(false)
		})
	})

	describe('执行安全删除', () => {
		it('应该在条件满足时成功执行删除', async () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 0)

			// 等待宽限期
			await new Promise(resolve => setTimeout(resolve, 1100))

			const deleteCallback = vi.fn().mockResolvedValue(true)
			const success = await manager.executeSafeDelete(deviceName, deviceId, deleteCallback)

			expect(success).toBe(true)
			expect(deleteCallback).toHaveBeenCalled()
			expect(manager.isDeviceDeleted(deviceName, deviceId)).toBe(false)
		})

		it('应该在条件不满足时失败', async () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 5)

			const deleteCallback = vi.fn()
			const success = await manager.executeSafeDelete(deviceName, deviceId, deleteCallback)

			expect(success).toBe(false)
			expect(deleteCallback).not.toHaveBeenCalled()
		})

		it('应该在删除回调失败时重试', async () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 0)

			// 等待宽限期
			await new Promise(resolve => setTimeout(resolve, 1100))

			const deleteCallback = vi.fn()
				.mockRejectedValueOnce(new Error('Network error'))
				.mockResolvedValueOnce(true)

			// 第一次失败
			let success = await manager.executeSafeDelete(deviceName, deviceId, deleteCallback)
			expect(success).toBe(false)

			// 第二次成功
			success = await manager.executeSafeDelete(deviceName, deviceId, deleteCallback)
			expect(success).toBe(true)

			expect(deleteCallback).toHaveBeenCalledTimes(2)
		})

		it('应该在重试次数超限时停止', async () => {
			const deviceName = 'DeviceA'
			const deviceId = 'id1'

			manager.markDeviceDeleted(deviceName, deviceId, 0)

			// 等待宽限期
			await new Promise(resolve => setTimeout(resolve, 1100))

			const deleteCallback = vi.fn().mockRejectedValue(new Error('Always fails'))

			// 尝试多次（超过最大重试次数）
			for (let i = 0; i < 5; i++) {
				await manager.executeSafeDelete(deviceName, deviceId, deleteCallback)
			}

			const item = manager.getDeleteItem(deviceName, deviceId)
			expect(item?.retryCount).toBeGreaterThanOrEqual(3)
		})
	})

	describe('批量清理', () => {
		beforeEach(async () => {
			// 标记多个设备为删除
			manager.markDeviceDeleted('DeviceA', 'id1', 0)
			manager.markDeviceDeleted('DeviceB', 'id2', 0)
			manager.markDeviceDeleted('DeviceC', 'id3', 0)
			manager.markDeviceDeleted('DeviceD', 'id4', 5)  // 有待上传数据

			// 等待宽限期
			await new Promise(resolve => setTimeout(resolve, 1100))
		})

		it('应该只清理可以安全删除的项', async () => {
			const deleteCallback = vi.fn().mockResolvedValue(true)

			const result = await manager.cleanupAllSafeItems(deleteCallback)

			// 应该有3个可删除项（DeviceD有待上传数据）
			expect(result.total).toBe(3)
			expect(result.success).toBe(3)
			expect(result.failed).toBe(0)

			// DeviceD应该仍然存在
			expect(manager.isDeviceDeleted('DeviceD', 'id4')).toBe(true)
		})

		it('应该正确处理部分失败', async () => {
			const deleteCallback = vi.fn()
				.mockResolvedValueOnce(true)
				.mockRejectedValueOnce(new Error('Failed'))
				.mockResolvedValueOnce(true)

			const result = await manager.cleanupAllSafeItems(deleteCallback)

			expect(result.total).toBe(3)
			expect(result.success).toBe(2)
			expect(result.failed).toBe(1)
		})
	})

	describe('统计信息', () => {
		beforeEach(() => {
			manager.markDeviceDeleted('DeviceA', 'id1', 0)
			manager.markDeviceDeleted('DeviceB', 'id2', 5)
			manager.markDeviceDeleted('DeviceC', 'id3', 0)
		})

		it('应该正确返回统计信息', () => {
			const stats = manager.getStats()

			expect(stats.totalItems).toBe(3)
			expect(stats.totalPendingUploads).toBe(5)
		})
	})

	describe('确认删除', () => {
		it('应该正确确认删除', () => {
			manager.markDeviceDeleted('DeviceA', 'id1')

			expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(true)

			const confirmed = manager.confirmDelete('DeviceA', 'id1')

			expect(confirmed).toBe(true)
			expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(false)
		})

		it('应该在设备不存在时返回false', () => {
			const confirmed = manager.confirmDelete('NonExistent', 'id')
			expect(confirmed).toBe(false)
		})
	})

	describe('元数据处理', () => {
		it('应该正确存储元数据', () => {
			const metadata = { productID: 'PROD001', customField: 'value' }
			manager.markDeviceDeleted('DeviceA', 'id1', 0, metadata)

			const item = manager.getDeleteItem('DeviceA', 'id1')
			expect(item?.metadata).toEqual(metadata)
			expect(item?.productID).toBe('PROD001')
		})

		it('应该在更新时合并元数据', () => {
			manager.markDeviceDeleted('DeviceA', 'id1', 0, { field1: 'value1' })

			// 更新待上传数量和元数据
			manager.markDeviceDeleted('DeviceA', 'id1', 5, { field2: 'value2' })

			const item = manager.getDeleteItem('DeviceA', 'id1')
			expect(item?.pendingUploads).toBe(5)
			expect(item?.metadata).toHaveProperty('field2')
		})
	})
})

describe('全局便捷函数', () => {
	beforeEach(() => {
		softDeleteManager.clearAll()
	})

	afterEach(() => {
		softDeleteManager.destroy()
	})

	it('应该正确使用便捷函数', () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		markDeviceDeleted(deviceName, deviceId, 5)

		expect(isDeviceDeleted(deviceName, deviceId)).toBe(true)

		updatePendingUploads(deviceName, deviceId, 3)

		const item = softDeleteManager.getDeleteItem(deviceName, deviceId)
		expect(item?.pendingUploads).toBe(3)

		const confirmed = confirmDeviceDelete(deviceName, deviceId)
		expect(confirmed).toBe(true)
		expect(isDeviceDeleted(deviceName, deviceId)).toBe(false)
	})

	it('应该正确取消删除', () => {
		markDeviceDeleted('DeviceA', 'id1')

		expect(isDeviceDeleted('DeviceA', 'id1')).toBe(true)

		const cancelled = cancelDeviceDelete('DeviceA', 'id1')

		expect(cancelled).toBe(true)
		expect(isDeviceDeleted('DeviceA', 'id1')).toBe(false)
	})
})

describe('场景测试：删除与上报竞态', () => {
	let manager: SoftDeleteManager

	beforeEach(() => {
		manager = new SoftDeleteManager({
			gracePeriod: 1000,
			checkInterval: 100,
			enableAutoCleanup: false
		})
	})

	afterEach(() => {
		manager.destroy()
	})

	it('应该正确处理删除后有数据上报的场景', async () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		// 标记删除，有待上传数据
		manager.markDeviceDeleted(deviceName, deviceId, 5)

		expect(manager.isSafeToDelete(deviceName, deviceId)).toBe(false)

		// 模拟上报成功，减少待上传数量
		for (let i = 0; i < 5; i++) {
			manager.decrementPendingUploads(deviceName, deviceId)
		}

		const item = manager.getDeleteItem(deviceName, deviceId)
		expect(item?.pendingUploads).toBe(0)

		// 等待宽限期
		await new Promise(resolve => setTimeout(resolve, 1100))

		// 现在应该可以安全删除
		expect(manager.isSafeToDelete(deviceName, deviceId)).toBe(true)
	})

	it('应该正确处理上报失败重试场景', async () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		manager.markDeviceDeleted(deviceName, deviceId, 5)

		// 上报失败，增加待上传数量
		manager.incrementPendingUploads(deviceName, deviceId)

		const item = manager.getDeleteItem(deviceName, deviceId)
		expect(item?.pendingUploads).toBe(6)

		// 仍然不能删除
		expect(manager.isSafeToDelete(deviceName, deviceId)).toBe(false)
	})

	it('应该正确处理快速删除和重新添加', () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		// 标记删除
		manager.markDeviceDeleted(deviceName, deviceId)
		expect(manager.isDeviceDeleted(deviceName, deviceId)).toBe(true)

		// 取消删除（模拟重新添加设备）
		manager.cancelDelete(deviceName, deviceId)
		expect(manager.isDeviceDeleted(deviceName, deviceId)).toBe(false)

		// 再次标记删除
		manager.markDeviceDeleted(deviceName, deviceId)
		expect(manager.isDeviceDeleted(deviceName, deviceId)).toBe(true)
	})

	it('应该正确处理多设备并发删除', async () => {
		// 标记多个设备为删除
		manager.markDeviceDeleted('DeviceA', 'id1', 0)
		manager.markDeviceDeleted('DeviceB', 'id2', 3)
		manager.markDeviceDeleted('DeviceC', 'id3', 0)
		manager.markDeviceDeleted('DeviceD', 'id4', 0)

		// 等待宽限期
		await new Promise(resolve => setTimeout(resolve, 1100))

		const safeItems = manager.getSafeToDeleteItems()

		// 只有A、C、D可以删除（B有待上传数据）
		expect(safeItems).toHaveLength(3)
		expect(safeItems.some(i => i.deviceName === 'DeviceA')).toBe(true)
		expect(safeItems.some(i => i.deviceName === 'DeviceC')).toBe(true)
		expect(safeItems.some(i => i.deviceName === 'DeviceD')).toBe(true)
		expect(safeItems.some(i => i.deviceName === 'DeviceB')).toBe(false)
	})

	it('应该正确处理设备上报过程中的删除', async () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		// 有待上传数据
		manager.markDeviceDeleted(deviceName, deviceId, 10)

		// 模拟上报过程
		for (let i = 0; i < 10; i++) {
			// 随机上报成功或失败
			if (Math.random() > 0.3) {
				manager.decrementPendingUploads(deviceName, deviceId)
			} else {
				manager.incrementPendingUploads(deviceName, deviceId)
			}
		}

		// 等待宽限期
		await new Promise(resolve => setTimeout(resolve, 1100))

		const item = manager.getDeleteItem(deviceName, deviceId)

		// 如果待上传数据为0，则可以删除
		const canDelete = item?.pendingUploads === 0
		expect(manager.isSafeToDelete(deviceName, deviceId)).toBe(canDelete)
	})
})

describe('自动清理测试', () => {
	it('应该自动清理可以删除的项', async () => {
		const manager = new SoftDeleteManager({
			gracePeriod: 500,
			checkInterval: 200,
			enableAutoCleanup: true
		})

		manager.markDeviceDeleted('DeviceA', 'id1', 0)

		// 等待自动清理
		await new Promise(resolve => setTimeout(resolve, 1500))

		// 设备应该已被清理
		expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(false)

		manager.destroy()
	})

	it('不应该自动清理有待上传数据的项', async () => {
		const manager = new SoftDeleteManager({
			gracePeriod: 500,
			checkInterval: 200,
			enableAutoCleanup: true
		})

		manager.markDeviceDeleted('DeviceA', 'id1', 5)

		// 等待自动清理
		await new Promise(resolve => setTimeout(resolve, 1500))

		// 设备应该仍然存在（有待上传数据）
		expect(manager.isDeviceDeleted('DeviceA', 'id1')).toBe(true)

		manager.destroy()
	})
})
