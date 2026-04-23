/**
 * BLE 异步操作追踪器测试
 *
 * 验证设备快速切换时的缓存一致性修复
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import {
	AsyncOperationTracker,
	DeviceOperationTracker,
	deviceOperationTracker,
	startDeviceOperation,
	completeDeviceOperation,
	cancelDeviceOperation,
	removeDeviceTracker
} from '@/utils/bleAsyncTracker'

describe('AsyncOperationTracker', () => {
	let tracker: AsyncOperationTracker

	beforeEach(() => {
		tracker = new AsyncOperationTracker()
	})

	afterEach(() => {
		tracker.reset()
	})

	describe('基本操作', () => {
		it('应该正确追踪操作版本', () => {
			const version1 = tracker.startOperation('test1')
			const version2 = tracker.startOperation('test2')

			expect(version1).toBe(1)
			expect(version2).toBe(2)
			expect(tracker.getCurrentVersion()).toBe(0)
			expect(tracker.getPendingCount()).toBe(2)
		})

		it('应该正确完成操作', () => {
			const version = tracker.startOperation('test')

			const isValid = tracker.completeOperation(version, true, { data: 'test' })

			expect(isValid).toBe(true)
			expect(tracker.getCurrentVersion()).toBe(version)
			expect(tracker.getPendingCount()).toBe(0)
		})

		it('应该拒绝过期的操作结果', () => {
			const version1 = tracker.startOperation('old')
			const version2 = tracker.startOperation('new')

			// 先完成新操作
			tracker.completeOperation(version2, true, { data: 'new' })
			expect(tracker.getCurrentVersion()).toBe(2)

			// 尝试完成旧操作
			const isValid = tracker.completeOperation(version1, true, { data: 'old' })

			expect(isValid).toBe(false)
			expect(tracker.getCurrentVersion()).toBe(2) // 版本不应该回退
		})

		it('应该能够取消操作', () => {
			const version = tracker.startOperation('test')
			expect(tracker.getPendingCount()).toBe(1)

			tracker.cancelOperation(version)

			expect(tracker.getPendingCount()).toBe(0)
		})

		it('应该检查操作有效性', () => {
			const version = tracker.startOperation('test')

			expect(tracker.isOperationValid(version)).toBe(true)

			tracker.cancelOperation(version)

			expect(tracker.isOperationValid(version)).toBe(false)
		})
	})

	describe('回调机制', () => {
		it('应该在操作完成时调用回调', () => {
			const version = tracker.startOperation('test')
			const callback = jest.fn()

			tracker.onOperationComplete(version, callback)
			tracker.completeOperation(version, true, { result: 'success' })

			expect(callback).toHaveBeenCalledWith({
				success: true,
				data: { result: 'success' },
				version
			})
		})

		it('应该支持多个回调', () => {
			const version = tracker.startOperation('test')
			const callback1 = jest.fn()
			const callback2 = jest.fn()

			tracker.onOperationComplete(version, callback1)
			tracker.onOperationComplete(version, callback2)
			tracker.completeOperation(version, true)

			expect(callback1).toHaveBeenCalled()
			expect(callback2).toHaveBeenCalled()
		})

		it('过期操作不应该调用回调', () => {
			const version1 = tracker.startOperation('old')
			const version2 = tracker.startOperation('new')
			const callback = jest.fn()

			tracker.onOperationComplete(version1, callback)
			tracker.completeOperation(version2, true)

			expect(callback).not.toHaveBeenCalled()
		})
	})

	describe('状态查询', () => {
		it('应该正确返回状态', () => {
			const version = tracker.startOperation('test')

			const status = tracker.getStatus()

			expect(status.currentVersion).toBe(0)
			expect(status.pendingVersion).toBe(1)
			expect(status.pendingCount).toBe(1)
			expect(status.operations).toHaveLength(1)
			expect(status.operations[0].version).toBe(version)
			expect(status.operations[0].description).toBe('test')
		})
	})

	describe('清理功能', () => {
		it('应该取消所有操作', () => {
			tracker.startOperation('test1')
			tracker.startOperation('test2')

			expect(tracker.getPendingCount()).toBe(2)

			tracker.cancelAll()

			expect(tracker.getPendingCount()).toBe(0)
			expect(tracker.getCurrentVersion()).toBe(0)
		})

		it('应该重置追踪器', () => {
			tracker.startOperation('test')
			tracker.completeOperation(1, true)

			tracker.reset()

			expect(tracker.getCurrentVersion()).toBe(0)
			expect(tracker.getPendingCount()).toBe(0)
		})
	})
})

describe('DeviceOperationTracker', () => {
	let tracker: DeviceOperationTracker

	beforeEach(() => {
		tracker = new DeviceOperationTracker()
	})

	afterEach(() => {
		tracker.resetAll()
	})

	describe('设备级别追踪', () => {
		it('应该为每个设备维护独立的版本', () => {
			const device1Version = tracker.startDeviceOperation('device1', 'operation1')
			const device2Version = tracker.startDeviceOperation('device2', 'operation2')

			expect(device1Version).toBe(1)
			expect(device2Version).toBe(1) // 不同设备从1开始

			tracker.completeDeviceOperation('device1', device1Version, true)
			tracker.completeDeviceOperation('device2', device2Version, true)

			const status1 = tracker.getDeviceStatus('device1')
			const status2 = tracker.getDeviceStatus('device2')

			expect(status1?.currentVersion).toBe(1)
			expect(status2?.currentVersion).toBe(1)
		})

		it('应该拒绝设备过期的操作', () => {
			const deviceId = 'testDevice'
			const version1 = tracker.startDeviceOperation(deviceId, 'old')
			const version2 = tracker.startDeviceOperation(deviceId, 'new')

			tracker.completeDeviceOperation(deviceId, version2, true)
			const isValid = tracker.completeDeviceOperation(deviceId, version1, true)

			expect(isValid).toBe(false)
		})

		it('应该取消设备的所有操作', () => {
			const deviceId = 'testDevice'
			tracker.startDeviceOperation(deviceId, 'op1')
			tracker.startDeviceOperation(deviceId, 'op2')

			tracker.cancelAllDeviceOperations(deviceId)

			const status = tracker.getDeviceStatus(deviceId)
			expect(status?.pendingCount).toBe(0)
		})

		it('应该移除设备追踪器', () => {
			const deviceId = 'testDevice'
			tracker.startDeviceOperation(deviceId, 'op')

			tracker.removeDevice(deviceId)

			const status = tracker.getDeviceStatus(deviceId)
			expect(status).toBeNull()
		})

		it('应该获取所有设备状态', () => {
			tracker.startDeviceOperation('device1', 'op1')
			tracker.startDeviceOperation('device2', 'op2')

			const allStatus = tracker.getAllStatus()

			expect(allStatus).toHaveProperty('device1')
			expect(allStatus).toHaveProperty('device2')
			expect(allStatus.device1.pendingCount).toBe(1)
			expect(allStatus.device2.pendingCount).toBe(1)
		})
	})
})

describe('全局便捷函数', () => {
	beforeEach(() => {
		deviceOperationTracker.resetAll()
	})

	afterEach(() => {
		deviceOperationTracker.resetAll()
	})

	it('应该正确使用便捷函数', () => {
		const deviceId = 'testDevice'
		const version = startDeviceOperation(deviceId, 'test')
		const success = completeDeviceOperation(deviceId, version, true, { data: 'test' })

		expect(version).toBe(1)
		expect(success).toBe(true)
	})

	it('应该正确取消操作', () => {
		const deviceId = 'testDevice'
		const version = startDeviceOperation(deviceId, 'test')

		cancelDeviceOperation(deviceId, version)

		const status = deviceOperationTracker.getDeviceStatus(deviceId)
		expect(status?.pendingCount).toBe(0)
	})

	it('应该正确移除设备', () => {
		const deviceId = 'testDevice'
		startDeviceOperation(deviceId, 'test')

		removeDeviceTracker(deviceId)

		const status = deviceOperationTracker.getDeviceStatus(deviceId)
		expect(status).toBeNull()
	})
})

describe('场景测试：设备快速切换', () => {
	let tracker: DeviceOperationTracker

	beforeEach(() => {
		tracker = new DeviceOperationTracker()
	})

	afterEach(() => {
		tracker.resetAll()
	})

	it('应该正确处理快速切换场景', async () => {
		const deviceId1 = 'DeviceA'
		const deviceId2 = 'DeviceB'

		// 模拟设备A的异步操作
		const versionA1 = tracker.startDeviceOperation(deviceId1, 'readData')

		// 快速切换到设备B
		const versionB1 = tracker.startDeviceOperation(deviceId2, 'readData')

		// 设备B的操作先完成
		const successB = tracker.completeDeviceOperation(deviceId2, versionB1, true, { device: 'B' })
		expect(successB).toBe(true)

		// 设备A的操作后完成
		const successA = tracker.completeDeviceOperation(deviceId1, versionA1, true, { device: 'A' })
		expect(successA).toBe(true) // 不同设备，不会互相影响

		// 再次操作设备A
		const versionA2 = tracker.startDeviceOperation(deviceId1, 'writeData')
		const successA2 = tracker.completeDeviceOperation(deviceId1, versionA2, true)

		expect(successA2).toBe(true)
	})

	it('应该正确处理同一设备的快速操作', () => {
		const deviceId = 'DeviceA'

		// 发起多个操作
		const version1 = tracker.startDeviceOperation(deviceId, 'readData1')
		const version2 = tracker.startDeviceOperation(deviceId, 'readData2')
		const version3 = tracker.startDeviceOperation(deviceId, 'readData3')

		// 乱序完成
		const success2 = tracker.completeDeviceOperation(deviceId, version2, true, { data: 2 })
		expect(success2).toBe(true)

		const success3 = tracker.completeDeviceOperation(deviceId, version3, true, { data: 3 })
		expect(success3).toBe(true)

		// version1 已过期，应该被拒绝
		const success1 = tracker.completeDeviceOperation(deviceId, version1, true, { data: 1 })
		expect(success1).toBe(false)

		// 当前版本应该是3
		const status = tracker.getDeviceStatus(deviceId)
		expect(status?.currentVersion).toBe(3)
	})

	it('应该正确处理设备切换时的清理', () => {
		const deviceA = 'DeviceA'
		const deviceB = 'DeviceB'

		// 设备A有未完成的操作
		tracker.startDeviceOperation(deviceA, 'pendingOp')

		// 切换到设备B
		tracker.removeDevice(deviceA)
		tracker.startDeviceOperation(deviceB, 'newOp')

		// 设备A的追踪器应该被清理
		const statusA = tracker.getDeviceStatus(deviceA)
		expect(statusA).toBeNull()

		// 设备B应该有追踪器
		const statusB = tracker.getDeviceStatus(deviceB)
		expect(statusB?.pendingCount).toBe(1)
	})
})

describe('性能测试', () => {
	it('应该高效处理大量操作', () => {
		const tracker = new AsyncOperationTracker()
		const iterations = 1000

		const start = performance.now()

		// 发起大量操作
		const versions: number[] = []
		for (let i = 0; i < iterations; i++) {
			versions.push(tracker.startOperation(`op${i}`))
		}

		// 完成所有操作
		for (const version of versions) {
			tracker.completeOperation(version, true)
		}

		const duration = performance.now() - start

		expect(duration).toBeLessThan(300) // 应该在300ms内完成
		expect(tracker.getPendingCount()).toBe(0)
	})

	it('应该高效处理多设备场景', () => {
		const tracker = new DeviceOperationTracker()
		const deviceCount = 100
		const opsPerDevice = 10

		const start = performance.now()

		// 为多个设备发起操作
		for (let d = 0; d < deviceCount; d++) {
			const deviceId = `device${d}`
			for (let i = 0; i < opsPerDevice; i++) {
				const version = tracker.startDeviceOperation(deviceId, `op${i}`)
				tracker.completeDeviceOperation(deviceId, version, true)
			}
		}

		const duration = performance.now() - start

		expect(duration).toBeLessThan(200) // 应该在200ms内完成
	})
})
