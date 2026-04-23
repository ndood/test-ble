/**
 * bleTypes.ts 单元测试
 *
 * 测试类型定义、类型守卫和工具函数
 */

import { describe, it, expect, beforeEach } from '@jest/globals'
import {
	BleDevice,
	BoundDeviceInfo,
	ConnectionRequest,
	BlePacket,
	StorageKey,
	isValidDevice,
	isValidConnectionRequest,
	isValidBlePacket,
	isError,
	isEmpty,
	assertNotEmpty,
	assertValidDevice,
	assertValidConnectionRequest,
	getDeviceName,
	getDeviceId,
	hasDeviceName,
	hasDeviceId
} from '../types/bleTypes'

// Mock uni API
global.uni = {
	getStorageSync: jest.fn(),
	setStorageSync: jest.fn(),
	removeStorageSync: jest.fn()
} as any

describe('bleTypes - 类型守卫测试', () => {
	describe('isValidDevice', () => {
		it('应该接受有效的设备对象', () => {
			const validDevice: BleDevice = {
				deviceId: 'ABC123',
				deviceName: 'Test Device'
			}
			expect(isValidDevice(validDevice)).toBe(true)
		})

		it('应该拒绝缺少 deviceId 的对象', () => {
			const invalidDevice = { deviceName: 'Test' }
			expect(isValidDevice(invalidDevice)).toBe(false)
		})

		it('应该拒绝缺少 deviceName 的对象', () => {
			const invalidDevice = { deviceId: 'ABC123' }
			expect(isValidDevice(invalidDevice)).toBe(false)
		})

		it('应该拒绝 null', () => {
			expect(isValidDevice(null)).toBe(false)
		})

		it('应该拒绝 undefined', () => {
			expect(isValidDevice(undefined)).toBe(false)
		})

		it('应该拒绝非对象类型', () => {
			expect(isValidDevice('string')).toBe(false)
			expect(isValidDevice(123)).toBe(false)
			expect(isValidDevice([])).toBe(false)
		})

		it('应该接受带有额外属性的设备对象', () => {
			const deviceWithExtra = {
				deviceId: 'ABC123',
				deviceName: 'Test',
				rssi: -50,
				localName: 'Test Local'
			} as BleDevice
			expect(isValidDevice(deviceWithExtra)).toBe(true)
		})

		it('应该处理 deviceId 和 deviceName 为空字符串的情况', () => {
			const emptyDevice = { deviceId: '', deviceName: '' }
			expect(isValidDevice(emptyDevice)).toBe(true) // 类型检查通过，但值为空
		})
	})

	describe('isValidConnectionRequest', () => {
		it('应该接受有效的连接请求', () => {
			const validRequest: ConnectionRequest = {
				deviceId: 'ABC123',
				deviceName: 'Test Device'
			}
			expect(isValidConnectionRequest(validRequest)).toBe(true)
		})

		it('应该拒绝空字符串的 deviceId', () => {
			const invalidRequest = { deviceId: '', deviceName: 'Test' }
			expect(isValidConnectionRequest(invalidRequest)).toBe(false)
		})

		it('应该拒绝空字符串的 deviceName', () => {
			const invalidRequest = { deviceId: 'ABC123', deviceName: '' }
			expect(isValidConnectionRequest(invalidRequest)).toBe(false)
		})

		it('应该接受带有额外属性的连接请求', () => {
			const requestWithExtra: ConnectionRequest = {
				deviceId: 'ABC123',
				deviceName: 'Test',
				timeout: 15000,
				serviceId: 'SERVICE001'
			}
			expect(isValidConnectionRequest(requestWithExtra)).toBe(true)
		})

		it('应该处理只有 deviceId 的情况', () => {
			const requestWithId = {
				deviceId: 'ABC123',
				deviceName: 'Test' // 必需
			}
			expect(isValidConnectionRequest(requestWithId)).toBe(true)
		})
	})

	describe('isValidBlePacket', () => {
		it('应该接受有效的数据包', () => {
			const validPacket: BlePacket = {
				otp: 'ABC123',
				timestamp: Date.now(),
				data: { test: 'data' }
			}
			expect(isValidBlePacket(validPacket)).toBe(true)
		})

		it('应该接受只有 otp 的数据包', () => {
			const packetWithOtp: BlePacket = { otp: 'ABC123' }
			expect(isValidBlePacket(packetWithOtp)).toBe(true)
		})

		it('应该接受只有 timestamp 的数据包', () => {
			const packetWithTimestamp: BlePacket = { timestamp: Date.now() }
			expect(isValidBlePacket(packetWithTimestamp)).toBe(true)
		})

		it('应该接受空的数据包', () => {
			const emptyPacket: BlePacket = {}
			expect(isValidBlePacket(emptyPacket)).toBe(true)
		})

		it('应该拒绝错误类型的 otp', () => {
			const invalidPacket = { otp: 123 } as any
			expect(isValidBlePacket(invalidPacket)).toBe(false)
		})

		it('应该拒绝错误类型的 timestamp', () => {
			const invalidPacket = { timestamp: 'not-a-number' } as any
			expect(isValidBlePacket(invalidPacket)).toBe(false)
		})
	})

	describe('isError', () => {
		it('应该识别 Error 实例', () => {
			const error = new Error('Test error')
			expect(isError(error)).toBe(true)
		})

		it('应该识别类 Error 对象', () => {
			const errorLike = { name: 'Error', message: 'Test error' }
			expect(isError(errorLike)).toBe(true)
		})

		it('应该拒绝非 Error 对象', () => {
			expect(isError('string')).toBe(false)
			expect(isError(123)).toBe(false)
			expect(isError({})).toBe(false)
			expect(isError({ name: 'Error' })).toBe(false) // 缺少 message
		})
	})

	describe('isEmpty', () => {
		it('应该识别 null', () => {
			expect(isEmpty(null)).toBe(true)
		})

		it('应该识别 undefined', () => {
			expect(isEmpty(undefined)).toBe(true)
		})

		it('应该识别空字符串', () => {
			expect(isEmpty('')).toBe(true)
			expect(isEmpty('   ')).toBe(true) // 只有空格
		})

		it('应该识别空数组', () => {
			expect(isEmpty([])).toBe(true)
		})

		it('应该识别空对象', () => {
			expect(isEmpty({})).toBe(true)
		})

		it('应该拒绝非空字符串', () => {
			expect(isEmpty('test')).toBe(false)
		})

		it('应该拒绝非空数组', () => {
			expect(isEmpty([1])).toBe(false)
		})

		it('应该拒绝非空对象', () => {
			expect(isEmpty({ key: 'value' })).toBe(false)
		})

		it('应该拒绝 0', () => {
			expect(isEmpty(0)).toBe(false)
		})

		it('应该拒绝 false', () => {
			expect(isEmpty(false)).toBe(false)
		})
	})
})

describe('bleTypes - 断言函数测试', () => {
	describe('assertNotEmpty', () => {
		it('应该接受非空值', () => {
			expect(() => assertNotEmpty('test')).not.toThrow()
			expect(() => assertNotEmpty(0)).not.toThrow()
			expect(() => assertNotEmpty(false)).not.toThrow()
		})

		it('应该拒绝空值并抛出错误', () => {
			expect(() => assertNotEmpty(null)).toThrow('值不能为空')
			expect(() => assertNotEmpty(undefined)).toThrow('值不能为空')
			expect(() => assertNotEmpty('')).toThrow('值不能为空')
			expect(() => assertNotEmpty([])).toThrow('值不能为空')
			expect(() => assertNotEmpty({})).toThrow('值不能为空')
		})

		it('应该支持自定义错误消息', () => {
			expect(() => assertNotEmpty(null, '自定义错误')).toThrow('自定义错误')
		})

		it('应该正确进行类型收窄', () => {
			const value: string | null = 'test'
			assertNotEmpty(value)
			// 这里 value 的类型应该是 string
			expect(value.toUpperCase()).toBe('TEST')
		})
	})

	describe('assertValidDevice', () => {
		it('应该接受有效的设备对象', () => {
			const validDevice: any = {
				deviceId: 'ABC123',
				deviceName: 'Test Device'
			}
			expect(() => assertValidDevice(validDevice)).not.toThrow()
		})

		it('应该拒绝无效的设备对象并抛出错误', () => {
			expect(() => assertValidDevice(null)).toThrow('无效的设备对象')
			expect(() => assertValidDevice({})).toThrow('无效的设备对象')
			expect(() => assertValidDevice({ deviceId: 'ABC' })).toThrow('无效的设备对象')
		})

		it('应该正确进行类型收窄', () => {
		 const device: any = {
				deviceId: 'ABC123',
				deviceName: 'Test'
			}
			assertValidDevice(device)
			// 这里 device 的类型应该是 BleDevice
			expect(device.deviceId.toUpperCase()).toBe('ABC123')
		})
	})

	describe('assertValidConnectionRequest', () => {
		it('应该接受有效的连接请求', () => {
			const validRequest: any = {
				deviceId: 'ABC123',
				deviceName: 'Test Device'
			}
			expect(() => assertValidConnectionRequest(validRequest)).not.toThrow()
		})

		it('应该拒绝无效的连接请求并抛出错误', () => {
			expect(() => assertValidConnectionRequest(null)).toThrow('无效的连接请求')
			expect(() => assertValidConnectionRequest({ deviceId: '', deviceName: '' })).toThrow('无效的连接请求')
		})

		it('应该正确进行类型收窄', () => {
			const request: any = {
				deviceId: 'ABC123',
				deviceName: 'Test'
			}
			assertValidConnectionRequest(request)
			// 这里 request 的类型应该是 ConnectionRequest
			expect(request.deviceId).toHaveLength(6)
		})
	})
})

describe('bleTypes - 工具函数测试', () => {
	describe('getDeviceName', () => {
		it('应该从字符串获取设备名称', () => {
			expect(getDeviceName('Test Device')).toBe('Test Device')
			expect(getDeviceName('  Test Device  ')).toBe('Test Device')
		})

		it('应该从设备对象获取 deviceName', () => {
			const device = { deviceName: 'Test' }
			expect(getDeviceName(device)).toBe('Test')
		})

		it('应该从设备对象获取 name（备用）', () => {
			const device = { name: 'Test' }
			expect(getDeviceName(device)).toBe('Test')
		})

		it('应该优先使用 deviceName 而不是 name', () => {
			const device = { deviceName: 'Primary', name: 'Secondary' }
			expect(getDeviceName(device)).toBe('Primary')
		})

		it('应该处理 null/undefined', () => {
			expect(getDeviceName(null)).toBe('')
			expect(getDeviceName(undefined)).toBe('')
		})

		it('应该处理空对象', () => {
			expect(getDeviceName({})).toBe('')
		})
	})

	describe('getDeviceId', () => {
		it('应该从字符串获取设备ID', () => {
			expect(getDeviceId('ABC123')).toBe('ABC123')
			expect(getDeviceId('  ABC123  ')).toBe('ABC123')
		})

		it('应该从设备对象获取 deviceId', () => {
			const device = { deviceId: 'ABC123' }
			expect(getDeviceId(device)).toBe('ABC123')
		})

		it('应该从设备对象获取 id（备用）', () => {
			const device = { id: 'ABC123' }
			expect(getDeviceId(device)).toBe('ABC123')
		})

		it('应该优先使用 deviceId 而不是 id', () => {
			const device = { deviceId: 'Primary', id: 'Secondary' }
			expect(getDeviceId(device)).toBe('Primary')
		})

		it('应该处理 null/undefined', () => {
			expect(getDeviceId(null)).toBe('')
			expect(getDeviceId(undefined)).toBe('')
		})

		it('应该处理空对象', () => {
			expect(getDeviceId({})).toBe('')
		})
	})

	describe('hasDeviceName', () => {
		it('应该识别有效的设备名称', () => {
			expect(hasDeviceName({ deviceName: 'Test' })).toBe(true)
			expect(hasDeviceName({ name: 'Test' })).toBe(true)
		})

		it('应该拒绝无效的设备名称', () => {
			expect(hasDeviceName(null)).toBe(false)
			expect(hasDeviceName({})).toBe(false)
			expect(hasDeviceName({ deviceName: '' })).toBe(false)
			expect(hasDeviceName({ deviceName: 'null' })).toBe(false)
			expect(hasDeviceName({ deviceName: 'undefined' })).toBe(false)
			expect(hasDeviceName({ deviceName: '未知设备' })).toBe(false)
		})
	})

	describe('hasDeviceId', () => {
		it('应该识别有效的设备ID', () => {
			expect(hasDeviceId({ deviceId: 'ABC123' })).toBe(true)
			expect(hasDeviceId({ id: 'ABC123' })).toBe(true)
		})

		it('应该拒绝无效的设备ID', () => {
			expect(hasDeviceId(null)).toBe(false)
			expect(hasDeviceId({})).toBe(false)
			expect(hasDeviceId({ deviceId: '' })).toBe(false)
			expect(hasDeviceId({ deviceId: '   ' })).toBe(false)
		})
	})
})

describe('bleTypes - StorageKey 枚举测试', () => {
	it('应该包含所有预期的存储键', () => {
		expect(StorageKey.MY_DEVICES).toBe('MY_DEVICES_CACHED')
		expect(StorageKey.DELETED_DEVICES).toBe('BLE_DELETED_DEVICES')
		expect(StorageKey.LAST_BLE_DEVICE).toBe('LAST_BLE_DEVICE')
		expect(StorageKey.ACTIVE_DEVICE_FOR_TODAY).toBe('ACTIVE_DEVICE_FOR_TODAY')
		expect(StorageKey.DEVICE_REGISTRATION_DATES).toBe('BLE_DEVICE_REGISTRATION_DATES')
		expect(StorageKey.PENDING_UPLOAD_DATA).toBe('BLE_PENDING_UPLOAD_DATA')
	})

	it('应该有 6 个存储键', () => {
		const keys = Object.values(StorageKey)
		expect(keys).toHaveLength(6)
	})
})
