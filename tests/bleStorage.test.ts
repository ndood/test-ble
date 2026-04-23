/**
 * bleStorage.ts 单元测试
 *
 * 测试存储缓存、批量操作、事件系统等
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
const vi = jest

// 使用路径别名，根据项目配置调整
import {
	memoryCache,
	getStorageSync,
	setStorageSync,
	removeStorageSync,
	clearStorageSync,
	getJsonObject,
	setJsonObject,
	getArrayStorage,
	pushArrayStorage,
	removeArrayStorage,
	updateArrayStorage,
	invalidateCache,
	warmupCache,
	getStorageStats,
	cleanupStorage,
	storageEventManager,
	setStorageSyncWithEvent,
	removeStorageSyncWithEvent
} from '@/utils/bleStorage'

// Mock uni API
const mockStorage = new Map<string, any>()

beforeEach(() => {
	// 清理 mock 存储
	mockStorage.clear()
	// 重置缓存
	memoryCache.clear()

	// Mock uni API
	global.uni = {
		getStorageSync: vi.fn((key: string) => mockStorage.get(key)),
		setStorageSync: vi.fn((key: string, value: any) => mockStorage.set(key, value)),
		removeStorageSync: vi.fn((key: string) => mockStorage.delete(key)),
		getStorageInfoSync: vi.fn(() => ({
			keys: Array.from(mockStorage.keys())
		}))
	} as any
})

afterEach(() => {
	vi.clearAllMocks()
})

describe('bleStorage - 内存缓存测试', () => {
	describe('memoryCache 基本功能', () => {
		it('应该能够设置和获取值', () => {
			memoryCache.set('testKey', 'testValue')
			expect(memoryCache.get('testKey')).toBe('testValue')
		})

		it('应该能够删除值', () => {
			memoryCache.set('testKey', 'testValue')
			memoryCache.delete('testKey')
			expect(memoryCache.get('testKey')).toBeUndefined()
		})

		it('应该能够清空所有缓存', () => {
			memoryCache.set('key1', 'value1')
			memoryCache.set('key2', 'value2')
			memoryCache.clear()
			expect(memoryCache.get('key1')).toBeUndefined()
			expect(memoryCache.get('key2')).toBeUndefined()
		})

		it('应该能够检查值是否存在', () => {
			memoryCache.set('testKey', 'testValue')
			expect(memoryCache.has('testKey')).toBe(true)
			expect(memoryCache.has('nonExistent')).toBe(false)
		})

		it('禁用后不应该缓存任何值', () => {
			memoryCache.disable()
			memoryCache.set('testKey', 'testValue')
			expect(memoryCache.get('testKey')).toBeUndefined()
		})

		it('禁用后应该清空现有缓存', () => {
			memoryCache.set('key1', 'value1')
			memoryCache.set('key2', 'value2')
			memoryCache.disable()
			expect(memoryCache.get('key1')).toBeUndefined()
			expect(memoryCache.get('key2')).toBeUndefined()
		})

		it('应该能够重新启用缓存', () => {
			memoryCache.disable()
			memoryCache.enable()
			memoryCache.set('testKey', 'testValue')
			expect(memoryCache.get('testKey')).toBe('testValue')
		})
	})
})

describe('bleStorage - 存储操作封装测试', () => {
	describe('getStorageSync', () => {
		it('应该优先从缓存读取', () => {
			mockStorage.set('testKey', 'storageValue')
			memoryCache.set('testKey', 'cachedValue')

			const value = getStorageSync('testKey')
			expect(value).toBe('cachedValue') // 应该返回缓存值
			expect(uni.getStorageSync).not.toHaveBeenCalled() // 不应该调用存储
		})

		it('缓存未命中时应该从存储读取', () => {
			mockStorage.set('testKey', 'storageValue')

			const value = getStorageSync('testKey')
			expect(value).toBe('storageValue')
			expect(uni.getStorageSync).toHaveBeenCalledWith('testKey')
		})

		it('读取后应该缓存结果', () => {
			mockStorage.set('testKey', 'storageValue')

			const value1 = getStorageSync('testKey')
			const value2 = getStorageSync('testKey') // 第二次应该从缓存读取

			expect(value1).toBe('storageValue')
			expect(value2).toBe('storageValue')
			expect(uni.getStorageSync).toHaveBeenCalledTimes(1) // 只调用一次
		})

		it('应该支持禁用缓存', () => {
			mockStorage.set('testKey', 'storageValue')
			memoryCache.set('testKey', 'cachedValue')

			const value = getStorageSync('testKey', false)
			expect(value).toBe('storageValue') // 应该返回存储值
		})

		it('读取失败时应该返回 null', () => {
			uni.getStorageSync = vi.fn(() => {
				throw new Error('Storage error')
			})

			const value = getStorageSync('testKey')
			expect(value).toBeNull()
		})
	})

	describe('setStorageSync', () => {
		it('应该同时更新存储和缓存', () => {
			setStorageSync('testKey', 'testValue')

			expect(uni.setStorageSync).toHaveBeenCalledWith('testKey', 'testValue')
			expect(memoryCache.get('testKey')).toBe('testValue')
		})

		it('设置失败时不应该更新缓存', () => {
			uni.setStorageSync = vi.fn(() => {
				throw new Error('Storage error')
			})

			setStorageSync('testKey', 'testValue')
			expect(memoryCache.get('testKey')).toBeUndefined()
		})

		it('应该返回成功状态', () => {
			const result = setStorageSync('testKey', 'testValue')
			expect(result).toBe(true)
		})

		it('失败时应该返回 false', () => {
			uni.setStorageSync = vi.fn(() => {
				throw new Error('Storage error')
			})

			const result = setStorageSync('testKey', 'testValue')
			expect(result).toBe(false)
		})
	})

	describe('removeStorageSync', () => {
		it('应该同时从存储和缓存删除', () => {
			memoryCache.set('testKey', 'testValue')
			mockStorage.set('testKey', 'testValue')

			removeStorageSync('testKey')

			expect(uni.removeStorageSync).toHaveBeenCalledWith('testKey')
			expect(memoryCache.get('testKey')).toBeUndefined()
		})

		it('应该返回成功状态', () => {
			const result = removeStorageSync('testKey')
			expect(result).toBe(true)
		})

		it('失败时应该返回 false', () => {
			uni.removeStorageSync = vi.fn(() => {
				throw new Error('Storage error')
			})

			const result = removeStorageSync('testKey')
			expect(result).toBe(false)
		})
	})

	describe('clearStorageSync', () => {
		it('应该清空所有 BLE 相关存储', () => {
			mockStorage.set('MY_DEVICES_CACHED', 'devices')
			mockStorage.set('BLE_DELETED_DEVICES', 'deleted')
			mockStorage.set('OTHER_KEY', 'other')

			clearStorageSync()

			expect(uni.removeStorageSync).toHaveBeenCalledWith('MY_DEVICES_CACHED')
			expect(uni.removeStorageSync).toHaveBeenCalledWith('BLE_DELETED_DEVICES')
			expect(uni.removeStorageSync).not.toHaveBeenCalledWith('OTHER_KEY')
		})

		it('应该清空缓存', () => {
			memoryCache.set('key1', 'value1')
			memoryCache.set('key2', 'value2')

			clearStorageSync()

			expect(memoryCache.get('key1')).toBeUndefined()
			expect(memoryCache.get('key2')).toBeUndefined()
		})

		it('应该返回成功状态', () => {
			const result = clearStorageSync()
			expect(result).toBe(true)
		})
	})
})

describe('bleStorage - JSON 操作测试', () => {
	describe('getJsonObject', () => {
		it('应该解析 JSON 字符串', () => {
			const jsonString = JSON.stringify({ key: 'value' })
			mockStorage.set('testKey', jsonString)

			const result = getJsonObject('testKey', {})
			expect(result).toEqual({ key: 'value' })
		})

		it('应该返回默认值当存储为空', () => {
			const defaultValue = { default: true }
			const result = getJsonObject('nonExistent', defaultValue)
			expect(result).toEqual(defaultValue)
		})

		it('解析失败时应该返回默认值', () => {
			mockStorage.set('testKey', 'invalid json')

			const defaultValue = { default: true }
			const result = getJsonObject('testKey', defaultValue)
			expect(result).toEqual(defaultValue)
		})

		it('应该支持嵌套对象', () => {
			const nested = { level1: { level2: { value: 'deep' } } }
			mockStorage.set('testKey', JSON.stringify(nested))

			const result = getJsonObject('testKey', {})
			expect(result).toEqual(nested)
		})
	})

	describe('setJsonObject', () => {
		it('应该序列化对象为 JSON', () => {
			const obj = { key: 'value', number: 123 }

			setJsonObject('testKey', obj)

			expect(uni.setStorageSync).toHaveBeenCalledWith('testKey', JSON.stringify(obj))
		})

		it('应该支持复杂对象', () => {
			const complex = {
				arr: [1, 2, 3],
				nested: { a: 1 },
				date: new Date().toISOString()
			}

			setJsonObject('testKey', complex)

			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual(complex)
		})

		it('序列化失败时应该返回 false', () => {
			// 创建循环引用对象
			const obj: any = { a: 1 }
			obj.self = obj

			const result = setJsonObject('testKey', obj)
			expect(result).toBe(false)
		})
	})
})

describe('bleStorage - 数组操作测试', () => {
	describe('getArrayStorage', () => {
		it('应该解析数组 JSON', () => {
			const arr = [1, 2, 3]
			mockStorage.set('testKey', JSON.stringify(arr))

			const result = getArrayStorage('testKey')
			expect(result).toEqual(arr)
		})

		it('应该返回空数组当存储为空', () => {
			const result = getArrayStorage('nonExistent')
			expect(result).toEqual([])
		})

		it('解析失败时应该返回空数组', () => {
			mockStorage.set('testKey', 'invalid json')

			const result = getArrayStorage('testKey')
			expect(result).toEqual([])
		})
	})

	describe('pushArrayStorage', () => {
		it('应该向数组添加元素', () => {
			mockStorage.set('testKey', JSON.stringify([1, 2, 3]))

			pushArrayStorage('testKey', 4)

			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual([1, 2, 3, 4])
		})

		it('应该创建新数组如果不存在', () => {
			pushArrayStorage('testKey', 1)

			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual([1])
		})

		it('应该返回成功状态', () => {
			const result = pushArrayStorage('testKey', 1)
			expect(result).toBe(true)
		})
	})

	describe('removeArrayStorage', () => {
		it('应该根据条件过滤元素', () => {
			mockStorage.set('testKey', JSON.stringify([1, 2, 3, 4, 5]))

			removeArrayStorage('testKey', (item) => item > 3)

			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual([1, 2, 3])
		})

		it('应该返回成功状态', () => {
			const result = removeArrayStorage('testKey', () => true)
			expect(result).toBe(true)
		})
	})

	describe('updateArrayStorage', () => {
		it('应该根据条件更新元素', () => {
			mockStorage.set('testKey', JSON.stringify([{ id: 1, value: 'a' }]))

			updateArrayStorage('testKey',
				(item) => item.id === 1,
				(item) => ({ ...item, value: 'updated' })
			)

			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual([{ id: 1, value: 'updated' }])
		})

		it('未找到元素时不应该更新', () => {
			mockStorage.set('testKey', JSON.stringify([{ id: 2 }]))

			const result = updateArrayStorage('testKey',
				(item) => item.id === 1,
				(item) => ({ ...item, updated: true })
			)

			expect(result).toBe(true) // 仍然返回成功
			const stored = JSON.parse(mockStorage.get('testKey'))
			expect(stored).toEqual([{ id: 2 }]) // 未改变
		})

		it('应该返回成功状态', () => {
			const result = updateArrayStorage('testKey',
				() => false,
				(item) => item
			)
			expect(result).toBe(true)
		})
	})
})

describe('bleStorage - 缓存管理测试', () => {
	describe('invalidateCache', () => {
		it('应该失效指定的缓存键', () => {
			memoryCache.set('key1', 'value1')
			memoryCache.set('key2', 'value2')

			invalidateCache('key1')

			expect(memoryCache.get('key1')).toBeUndefined()
			expect(memoryCache.get('key2')).toBe('value2')
		})

		it('应该清空所有缓存', () => {
			memoryCache.set('key1', 'value1')
			memoryCache.set('key2', 'value2')

			invalidateCache() // 不传参数

			expect(memoryCache.get('key1')).toBeUndefined()
			expect(memoryCache.get('key2')).toBeUndefined()
		})
	})

	describe('warmupCache', () => {
		it('应该预热指定的缓存键', () => {
			mockStorage.set('key1', 'value1')
			mockStorage.set('key2', 'value2')

			warmupCache(['key1', 'key2'])

			expect(memoryCache.get('key1')).toBe('value1')
			expect(memoryCache.get('key2')).toBe('value2')
		})

		it('应该处理不存在的键', () => {
			warmupCache(['nonExistent'])

			// 不应该抛出错误
			expect(memoryCache.get('nonExistent')).toBeUndefined()
		})
	})
})

describe('bleStorage - 事件系统测试', () => {
	describe('storageEventManager', () => {
		it('应该能够监听存储变更', () => {
			const listener = vi.fn()
			const unsubscribe = storageEventManager.on('testKey', listener)

			storageEventManager.emit('testKey', 'newValue', 'oldValue')

			expect(listener).toHaveBeenCalledWith('testKey', 'newValue', 'oldValue')

			unsubscribe()
		})

		it('应该能够取消监听', () => {
			const listener = vi.fn()
			const unsubscribe = storageEventManager.on('testKey', listener)

			unsubscribe()
			storageEventManager.emit('testKey', 'newValue', 'oldValue')

			expect(listener).not.toHaveBeenCalled()
		})

		it('应该支持同一键的多个监听器', () => {
			const listener1 = vi.fn()
			const listener2 = vi.fn()

			storageEventManager.on('testKey', listener1)
			storageEventManager.on('testKey', listener2)

			storageEventManager.emit('testKey', 'newValue', 'oldValue')

			expect(listener1).toHaveBeenCalled()
			expect(listener2).toHaveBeenCalled()
		})

		it('监听器错误不应该影响其他监听器', () => {
			const errorListener = vi.fn(() => {
				throw new Error('Listener error')
			})
			const normalListener = vi.fn()

			storageEventManager.on('testKey', errorListener)
			storageEventManager.on('testKey', normalListener)

			storageEventManager.emit('testKey', 'newValue', 'oldValue')

			expect(errorListener).toHaveBeenCalled()
			expect(normalListener).toHaveBeenCalled() // 正常监听器仍被调用
		})
	})

	describe('setStorageSyncWithEvent', () => {
		it('应该在存储变更后触发事件', () => {
			const listener = vi.fn()
			storageEventManager.on('testKey', listener)

			setStorageSyncWithEvent('testKey', 'newValue')

			expect(listener).toHaveBeenCalledWith('testKey', 'newValue', undefined)
		})
	})

	describe('removeStorageSyncWithEvent', () => {
		it('应该在删除后触发事件', () => {
			const listener = vi.fn()
			storageEventManager.on('testKey', listener)

			removeStorageSyncWithEvent('testKey')

			expect(listener).toHaveBeenCalledWith('testKey', undefined, undefined)
		})
	})
})

describe('bleStorage - 存储统计测试', () => {
	describe('getStorageStats', () => {
		it('应该返回存储统计信息', () => {
			mockStorage.set('key1', 'value1')
			mockStorage.set('key2', 'value2longer')

			const stats = getStorageStats()

			expect(stats.totalKeys).toBe(2)
			expect(stats.totalSize).toBeGreaterThan(0)
			expect(stats.keys).toHaveLength(2)
		})

		it('应该正确计算键的大小', () => {
			mockStorage.set('short', 'x')
			mockStorage.set('long', 'very long value')

			const stats = getStorageStats()

			const shortKey = stats.keys.find(k => k.key === 'short')
			const longKey = stats.keys.find(k => k.key === 'long')

			expect(shortKey?.size).toBe(1)
			expect(longKey?.size).toBe(14)
		})

		it('存储错误时应该返回空统计', () => {
			uni.getStorageInfoSync = vi.fn(() => {
				throw new Error('Storage error')
			})

			const stats = getStorageStats()

			expect(stats.totalKeys).toBe(0)
			expect(stats.totalSize).toBe(0)
			expect(stats.keys).toEqual([])
		})
	})

	describe('cleanupStorage', () => {
		it('应该删除指定的键', () => {
			mockStorage.set('MY_DEVICES_CACHED', 'devices')
			mockStorage.set('OTHER_KEY', 'other')

			cleanupStorage({ keysToDelete: ['MY_DEVICES_CACHED'] })

			expect(uni.removeStorageSync).toHaveBeenCalledWith('MY_DEVICES_CACHED')
			expect(uni.removeStorageSync).not.toHaveBeenCalledWith('OTHER_KEY')
		})

		it('应该保留指定的键', () => {
			mockStorage.set('MY_DEVICES_CACHED', 'devices')
			mockStorage.set('OTHER_KEY', 'other')

			cleanupStorage({ keepKeys: ['OTHER_KEY'] })

			expect(uni.removeStorageSync).toHaveBeenCalledWith('MY_DEVICES_CACHED')
			expect(uni.removeStorageSync).not.toHaveBeenCalledWith('OTHER_KEY')
		})

		it('默认应该删除所有 BLE 相关键', () => {
			mockStorage.set('MY_DEVICES_CACHED', 'devices')
			mockStorage.set('BLE_DELETED_DEVICES', 'deleted')
			mockStorage.set('OTHER_KEY', 'other')

			cleanupStorage()

			expect(uni.removeStorageSync).toHaveBeenCalledWith('MY_DEVICES_CACHED')
			expect(uni.removeStorageSync).toHaveBeenCalledWith('BLE_DELETED_DEVICES')
			expect(uni.removeStorageSync).not.toHaveBeenCalledWith('OTHER_KEY')
		})

		it('应该返回删除的键数量', () => {
			mockStorage.set('MY_DEVICES_CACHED', 'devices')
			mockStorage.set('BLE_DELETED_DEVICES', 'deleted')

			const count = cleanupStorage()

			expect(count).toBe(2)
		})
	})
})
