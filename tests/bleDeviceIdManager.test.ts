/**
 * BLE 多设备ID管理器测试
 *
 * 验证多设备场景下的deviceId管理
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import {
	DeviceIdManager,
	deviceIdManager,
	getDeviceIdForSync,
	setCurrentDevice,
	getCurrentDeviceId,
	registerDevice,
	unregisterDevice,
	startDeviceSync,
	endDeviceSync
} from '@/utils/bleDeviceIdManager'

describe('DeviceIdManager', () => {
	let manager: DeviceIdManager

	beforeEach(() => {
		manager = new DeviceIdManager()
	})

	afterEach(() => {
		manager.clearAll()
	})

	describe('设备注册', () => {
		it('应该正确注册设备', () => {
			const deviceName = 'DeviceA'
			const deviceId = 'AA:BB:CC:DD:EE:FF'

			const deviceKey = manager.registerDevice(deviceName, deviceId)

			expect(deviceKey).toBe(`${deviceName}::${deviceId}`)
			expect(manager.getDeviceCount()).toBe(1)
		})

		it('应该正确处理重复注册', () => {
			const deviceName = 'DeviceA'
			const deviceId1 = 'AA:BB:CC:DD:EE:FF'
			const deviceId2 = '11:22:33:44:55:66'

			manager.registerDevice(deviceName, deviceId1)
			manager.registerDevice(deviceName, deviceId2)

			// 应该更新设备ID而不是创建新设备
			expect(manager.getDeviceCount()).toBe(1)
			const id = manager.getDeviceIdForSync(deviceName, deviceId2)
			expect(id).toBe(deviceId2)
		})

		it('应该支持多个设备', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')
			manager.registerDevice('DeviceC', 'id3')

			expect(manager.getDeviceCount()).toBe(3)
		})
	})

	describe('设备ID获取', () => {
		it('应该正确获取已注册设备的ID', () => {
			const deviceName = 'DeviceA'
			const deviceId = 'AA:BB:CC:DD:EE:FF'

			manager.registerDevice(deviceName, deviceId)

			const retrievedId = manager.getDeviceIdForSync(deviceName, deviceId)

			expect(retrievedId).toBe(deviceId)
		})

		it('应该为未注册设备返回null', () => {
			const id = manager.getDeviceIdForSync('NonExistent', 'id')
			expect(id).toBeNull()
		})

		it('应该只使用设备名称查找', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')

			const id = manager.getDeviceIdForSync('DeviceA')
			expect(id).toBe('id1')
		})
	})

	describe('当前设备管理', () => {
		it('应该正确设置当前设备', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')

			manager.setCurrentDevice('DeviceA', 'id1')

			const currentId = manager.getCurrentDeviceId()
			expect(currentId).toBe('id1')
		})

		it('应该正确获取当前设备信息', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.setCurrentDevice('DeviceA', 'id1')

			const current = manager.getCurrentDevice()

			expect(current.deviceKey).toBe('DeviceA::id1')
			expect(current.deviceId).toBe('id1')
			expect(current.state).toBeTruthy()
			expect(current.state?.deviceName).toBe('DeviceA')
		})

		it('应该在没有当前设备时返回null', () => {
			const current = manager.getCurrentDevice()
			expect(current.deviceKey).toBeNull()
			expect(current.deviceId).toBeNull()
			expect(current.state).toBeNull()
		})
	})

	describe('同步状态管理', () => {
		it('应该正确标记同步开始', () => {
			manager.registerDevice('DeviceA', 'id1')

			const started = manager.startSync('DeviceA', 'id1')

			expect(started).toBe(true)
			expect(manager.isSyncing('DeviceA', 'id1')).toBe(true)
		})

		it('应该防止重复启动同步', () => {
			manager.registerDevice('DeviceA', 'id1')

			manager.startSync('DeviceA', 'id1')
			const started = manager.startSync('DeviceA', 'id1')

			expect(started).toBe(false)
		})

		it('应该正确标记同步结束', () => {
			manager.registerDevice('DeviceA', 'id1')

			manager.startSync('DeviceA', 'id1')
			expect(manager.isSyncing('DeviceA', 'id1')).toBe(true)

			manager.endSync('DeviceA', 'id1', true)
			expect(manager.isSyncing('DeviceA', 'id1')).toBe(false)
		})

		it('应该获取正在同步的设备列表', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')
			manager.registerDevice('DeviceC', 'id3')

			manager.startSync('DeviceA', 'id1')
			manager.startSync('DeviceB', 'id2')

			const syncing = manager.getSyncingDevices()

			expect(syncing).toHaveLength(2)
			expect(syncing).toContain('DeviceA::id1')
			expect(syncing).toContain('DeviceB::id2')
		})
	})

	describe('连接状态管理', () => {
		it('应该正确更新连接状态', () => {
			manager.registerDevice('DeviceA', 'id1')

			manager.updateConnectionStatus('DeviceA', true, 'id1')

			const state = manager.findDevice('DeviceA', 'id1')
			expect(state?.isConnected).toBe(true)
		})

		it('应该获取已连接的设备列表', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')
			manager.registerDevice('DeviceC', 'id3')

			manager.updateConnectionStatus('DeviceA', true, 'id1')
			manager.updateConnectionStatus('DeviceB', true, 'id2')

			const connected = manager.getConnectedDevices()

			expect(connected).toHaveLength(2)
			expect(connected).toContain('DeviceA::id1')
			expect(connected).toContain('DeviceB::id2')
		})
	})

	describe('设备移除', () => {
		it('应该正确移除设备', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.setCurrentDevice('DeviceA', 'id1')

			const removed = manager.removeDevice('DeviceA', 'id1')

			expect(removed).toBe(true)
			expect(manager.getDeviceCount()).toBe(0)
			expect(manager.getCurrentDeviceId()).toBeNull() // 当前设备应被清除
		})

		it('应该处理移除不存在的设备', () => {
			const removed = manager.removeDevice('NonExistent', 'id')
			expect(removed).toBe(false)
		})
	})

	describe('设备查找', () => {
		beforeEach(() => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')
			manager.registerDevice('DeviceC', 'id3')
		})

		it('应该通过设备名称和ID查找', () => {
			const state = manager.findDevice('DeviceA', 'id1')
			expect(state).toBeTruthy()
			expect(state?.deviceId).toBe('id1')
		})

		it('应该只通过设备名称查找', () => {
			const state = manager.findDevice('DeviceA')
			expect(state).toBeTruthy()
			expect(state?.deviceName).toBe('DeviceA')
		})

		it('应该只通过设备ID查找', () => {
			const state = manager.findDevice(undefined, 'id2')
			expect(state).toBeTruthy()
			expect(state?.deviceId).toBe('id2')
		})

		it('应该在找不到设备时返回null', () => {
			const state = manager.findDevice('NonExistent', 'id')
			expect(state).toBeNull()
		})
	})

	describe('状态查询', () => {
		beforeEach(() => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')
			manager.registerDevice('DeviceC', 'id3')
		})

		it('应该正确返回状态', () => {
			manager.setCurrentDevice('DeviceA', 'id1')
			manager.updateConnectionStatus('DeviceA', true, 'id1')
			manager.startSync('DeviceB', 'id2')

			const status = manager.getStatus()

			expect(status.currentDeviceKey).toBe('DeviceA::id1')
			expect(status.deviceCount).toBe(3)
			expect(status.connectedCount).toBe(1)
			expect(status.syncingCount).toBe(1)
			expect(status.devices).toHaveLength(3)
		})

		it('应该正确获取所有设备状态', () => {
			const allStates = manager.getAllDeviceStates()

			expect(allStates.size).toBe(3)
			expect(allStates.get('DeviceA::id1')).toBeTruthy()
		})
	})

	describe('清理功能', () => {
		it('应该正确清空所有设备', () => {
			manager.registerDevice('DeviceA', 'id1')
			manager.registerDevice('DeviceB', 'id2')

			manager.clearAll()

			expect(manager.getDeviceCount()).toBe(0)
			expect(manager.getCurrentDeviceId()).toBeNull()
		})
	})
})

describe('全局便捷函数', () => {
	beforeEach(() => {
		deviceIdManager.clearAll()
	})

	afterEach(() => {
		deviceIdManager.clearAll()
	})

	it('应该正确使用便捷函数', () => {
		const deviceName = 'DeviceA'
		const deviceId = 'id1'

		registerDevice(deviceName, deviceId)
		setCurrentDevice(deviceName, deviceId)

		const currentId = getCurrentDeviceId()
		expect(currentId).toBe(deviceId)

		const retrievedId = getDeviceIdForSync(deviceName, deviceId)
		expect(retrievedId).toBe(deviceId)

		unregisterDevice(deviceName, deviceId)
		const idAfterRemove = getDeviceIdForSync(deviceName, deviceId)
		expect(idAfterRemove).toBeNull()
	})

	it('应该正确使用同步便捷函数', () => {
		registerDevice('DeviceA', 'id1')

		const started = startDeviceSync('DeviceA', 'id1')
		expect(started).toBe(true)

		endDeviceSync('DeviceA', 'id1', true)

		const isSyncing = deviceIdManager.isSyncing('DeviceA', 'id1')
		expect(isSyncing).toBe(false)
	})
})

describe('场景测试：多设备并发', () => {
	let manager: DeviceIdManager

	beforeEach(() => {
		manager = new DeviceIdManager()
	})

	afterEach(() => {
		manager.clearAll()
	})

	it('应该正确处理多设备并发同步', () => {
		// 注册多个设备
		manager.registerDevice('DeviceA', 'id1')
		manager.registerDevice('DeviceB', 'id2')
		manager.registerDevice('DeviceC', 'id3')

		// 同时启动多个设备的同步
		expect(manager.startSync('DeviceA', 'id1')).toBe(true)
		expect(manager.startSync('DeviceB', 'id2')).toBe(true)
		expect(manager.startSync('DeviceC', 'id3')).toBe(true)

		// 验证所有设备都在同步中
		expect(manager.getSyncingDevices()).toHaveLength(3)

		// 设备A同步完成
		manager.endSync('DeviceA', 'id1', true)

		// 验证只有设备B和C还在同步
		const syncing = manager.getSyncingDevices()
		expect(syncing).toHaveLength(2)
		expect(syncing).toContain('DeviceB::id2')
		expect(syncing).toContain('DeviceC::id3')
	})

	it('应该正确处理设备切换', () => {
		manager.registerDevice('DeviceA', 'id1')
		manager.registerDevice('DeviceB', 'id2')

		// 设置当前设备为A
		manager.setCurrentDevice('DeviceA', 'id1')
		expect(manager.getCurrentDeviceId()).toBe('id1')

		// 获取设备A的ID
		const idA = manager.getDeviceIdForSync('DeviceA', 'id1')
		expect(idA).toBe('id1')

		// 切换到设备B
		manager.setCurrentDevice('DeviceB', 'id2')
		expect(manager.getCurrentDeviceId()).toBe('id2')

		// 获取设备B的ID
		const idB = manager.getDeviceIdForSync('DeviceB', 'id2')
		expect(idB).toBe('id2')

		// 设备A的ID应该仍然可用
		const idAAgain = manager.getDeviceIdForSync('DeviceA', 'id1')
		expect(idAAgain).toBe('id1')
	})

	it('应该正确处理设备快速切换', () => {
		const deviceCount = 10

		// 注册多个设备
		for (let i = 0; i < deviceCount; i++) {
			const deviceName = `Device${i}`
			const deviceId = `id${i}`
			manager.registerDevice(deviceName, deviceId)
		}

		expect(manager.getDeviceCount()).toBe(deviceCount)

		// 快速切换当前设备
		for (let i = 0; i < deviceCount; i++) {
			const deviceName = `Device${i}`
			const deviceId = `id${i}`
			manager.setCurrentDevice(deviceName, deviceId)
			const currentId = manager.getCurrentDeviceId()
			expect(currentId).toBe(deviceId)
		}

		// 所有设备应该都存在
		expect(manager.getDeviceCount()).toBe(deviceCount)
	})

	it('应该正确处理设备重连', () => {
		manager.registerDevice('DeviceA', 'id1')
		manager.setCurrentDevice('DeviceA', 'id1')

		// 断开连接
		manager.updateConnectionStatus('DeviceA', false, 'id1')
		expect(manager.getConnectedDevices()).toHaveLength(0)

		// 重新连接
		manager.updateConnectionStatus('DeviceA', true, 'id1')
		expect(manager.getConnectedDevices()).toHaveLength(1)

		// 当前设备应该保持不变
		expect(manager.getCurrentDeviceId()).toBe('id1')
	})

	it('应该正确处理设备同步冲突', () => {
		manager.registerDevice('DeviceA', 'id1')

		// 启动同步
		expect(manager.startSync('DeviceA', 'id1')).toBe(true)

		// 尝试再次启动同步（应该失败）
		expect(manager.startSync('DeviceA', 'id1')).toBe(false)

		// 完成同步
		manager.endSync('DeviceA', 'id1', true)

		// 现在可以再次启动同步
		expect(manager.startSync('DeviceA', 'id1')).toBe(true)
	})
})

describe('边界情况测试', () => {
	let manager: DeviceIdManager

	beforeEach(() => {
		manager = new DeviceIdManager({ maxDevices: 3 })
	})

	afterEach(() => {
		manager.clearAll()
	})

	it('应该处理设备名称相同但ID不同的情况', () => {
		manager.registerDevice('DeviceA', 'id1')
		manager.registerDevice('DeviceA', 'id2')

		// 应该是两个不同的设备（因为ID不同）
		expect(manager.getDeviceCount()).toBe(2)

		const id1 = manager.getDeviceIdForSync('DeviceA', 'id1')
		const id2 = manager.getDeviceIdForSync('DeviceA', 'id2')

		expect(id1).toBe('id1')
		expect(id2).toBe('id2')
	})

	it('应该处理空字符串设备ID', () => {
		manager.registerDevice('DeviceA', '')
		const id = manager.getDeviceIdForSync('DeviceA', '')
		expect(id).toBe('')
	})

	it('应该处理特殊字符设备名称', () => {
		const specialName = '设备-名称::With@@Special'
		const deviceId = 'id1'

		manager.registerDevice(specialName, deviceId)
		const id = manager.getDeviceIdForSync(specialName, deviceId)

		expect(id).toBe(deviceId)
	})
})
