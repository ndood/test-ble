/**
 * bleDeviceHelpers.ts 单元测试
 *
 * 测试设备操作辅助工具
 */

import { describe, it, expect, beforeEach } from '@jest/globals'
const vi = jest
import {
	normalizeDeviceIdentifier,
	isDeviceMatch,
	createDeviceMatcher,
	filterDevices,
	safeExecute,
	safeExecuteAll,
	withRetryOperation,
	withTimeout,
	createDeviceOperation,
	batchStorage,
	getStorage,
	setStorage,
	removeStorage,
	flushStorage
} from '../utils/bleDeviceHelpers'

// Mock uni API
const mockStorage = new Map<string, any>()

beforeEach(() => {
	mockStorage.clear()
	global.uni = {
		getStorageSync: vi.fn((key: string) => mockStorage.get(key)),
		setStorageSync: vi.fn((key: string, value: any) => mockStorage.set(key, value)),
		removeStorageSync: vi.fn((key: string) => mockStorage.delete(key))
	} as any
})

describe('bleDeviceHelpers - 设备标识标准化', () => {
	describe('normalizeDeviceIdentifier', () => {
		it('应该标准化设备名称和 ID', () => {
			const result = normalizeDeviceIdentifier('Test Device', 'ABC123')

			expect(result.name).toBe('Test Device')
			expect(result.id).toBe('ABC123')
			expect(result.nameKey).toBe('test device')
			expect(result.idKey).toBe('abc123')
		})

		it('应该处理空值', () => {
			const result = normalizeDeviceIdentifier('', '')

			expect(result.name).toBe('')
			expect(result.id).toBe('')
			expect(result.nameKey).toBe('')
			expect(result.idKey).toBe('')
		})

		it('应该使用映射 ID', () => {
			const result = normalizeDeviceIdentifier('Test', undefined, 'MAPPED123')

			expect(result.name).toBe('Test')
			expect(result.id).toBe('MAPPED123')
			expect(result.mappedId).toBe('MAPPED123')
		})

		it('应该去除前后空格', () => {
			const result = normalizeDeviceIdentifier('  Test  ', '  ABC  ')

			expect(result.name).toBe('Test')
			expect(result.id).toBe('ABC')
		})
	})

	describe('isDeviceMatch', () => {
		it('应该通过名称匹配', () => {
			const target = normalizeDeviceIdentifier('Test Device', 'ABC123')
			const candidate = normalizeDeviceIdentifier('test device', 'xyz')

			expect(isDeviceMatch(target, candidate)).toBe(true)
		})

		it('应该通过 ID 匹配', () => {
			const target = normalizeDeviceIdentifier('Device1', 'ABC123')
			const candidate = normalizeDeviceIdentifier('Device2', 'abc123')

			expect(isDeviceMatch(target, candidate)).toBe(true)
		})

		it('应该不匹配不相关的设备', () => {
			const target = normalizeDeviceIdentifier('Device1', 'ABC123')
			const candidate = normalizeDeviceIdentifier('Device2', 'XYZ789')

			expect(isDeviceMatch(target, candidate)).toBe(false)
		})

		it('应该处理空值', () => {
			const target = normalizeDeviceIdentifier('', '')
			const candidate = normalizeDeviceIdentifier('Test', 'ABC')

			expect(isDeviceMatch(target, candidate)).toBe(false)
		})
	})

	describe('createDeviceMatcher', () => {
		it('应该创建可复用的匹配器', () => {
			const matcher = createDeviceMatcher('Target Device', 'ABC123')

			expect(matcher('target device', 'xyz')).toBe(true)
			expect(matcher('other device', 'abc123')).toBe(true)
			expect(matcher('other device', 'xyz')).toBe(false)
		})

		it('应该支持使用映射 ID', () => {
			const matcher = createDeviceMatcher('Target', undefined, 'MAPPED123')

			expect(matcher('target', '')).toBe(true)
			expect(matcher('target', 'MAPPED123')).toBe(true)
		})
	})

	describe('filterDevices', () => {
		it('应该过滤设备列表', () => {
			const devices = [
				{ name: 'Device1', id: 'ABC' },
				{ name: 'Device2', id: 'DEF' },
				{ name: 'Device3', id: 'GHI' }
			] as any[]

			const matcher = createDeviceMatcher('Device1', 'ABC')
			const filtered = filterDevices(devices, (d) => !matcher(d.name, d.id))

			expect(filtered).toHaveLength(2)
			expect(filtered[0].name).toBe('Device2')
		})

		it('应该处理空数组', () => {
			const filtered = filterDevices([], () => true)
			expect(filtered).toEqual([])
		})

		it('应该处理非数组输入', () => {
			const filtered = filterDevices(null as any, () => true)
			expect(filtered).toEqual([])
		})
	})
})

describe('bleDeviceHelpers - 安全执行', () => {
	describe('safeExecute', () => {
		it('应该成功执行操作', async () => {
			const result = await safeExecute('test', () => 'success')
			expect(result).toBe('success')
		})

		it('操作失败时应该返回默认值', async () => {
			const result = await safeExecute('test', () => {
				throw new Error('Error')
			}, 'default')

			expect(result).toBe('default')
		})

		it('应该支持异步操作', async () => {
			const result = await safeExecute('async', async () => {
				return await Promise.resolve('async result')
			})

			expect(result).toBe('async result')
		})
	})

	describe('safeExecuteAll', () => {
		it('应该执行所有操作', async () => {
			const operations = [
				{ name: 'op1', fn: () => {} },
				{ name: 'op2', fn: () => {} },
				{ name: 'op3', fn: () => {} }
			]

			const result = await safeExecuteAll(operations)

			expect(result.success).toBe(3)
			expect(result.failed).toBe(0)
		})

		it('应该统计失败的操作', async () => {
			const operations = [
				{ name: 'op1', fn: () => {} },
				{ name: 'op2', fn: () => { throw new Error('Error') } },
				{ name: 'op3', fn: () => {} }
			]

			const result = await safeExecuteAll(operations)

			expect(result.success).toBe(2)
			expect(result.failed).toBe(1)
		})

		it('skipError 为 true 时应该继续执行', async () => {
			const operations = [
				{ name: 'op1', fn: () => {}, skipError: true },
				{ name: 'op2', fn: () => { throw new Error('Error') }, skipError: true },
				{ name: 'op3', fn: () => {}, skipError: true }
			]

			const result = await safeExecuteAll(operations)

			expect(result.success).toBe(2)
			expect(result.failed).toBe(1)
		})

		it('skipError 为 false 时应该抛出错误', async () => {
			const operations = [
				{ name: 'op1', fn: () => {} },
				{ name: 'op2', fn: () => { throw new Error('Error') } },
				{ name: 'op3', fn: () => {} }
			]

			await expect(safeExecuteAll(operations)).rejects.toThrow()
		})
	})

	describe('withRetryOperation', () => {
		it('成功时不应该重试', async () => {
			let attempts = 0
			const result = await withRetryOperation(
				() => {
					attempts++
					return 'success'
				},
				{ maxRetries: 3 }
			)

			expect(result).toBe('success')
			expect(attempts).toBe(1)
		})

		it('失败时应该重试', async () => {
			let attempts = 0
			const result = await withRetryOperation(
				() => {
					attempts++
					if (attempts < 3) {
						throw new Error('Not yet')
					}
					return 'success'
				},
				{ maxRetries: 5, delay: 10 }
			)

			expect(result).toBe('success')
			expect(attempts).toBe(3)
		})

		it('超过最大重试次数应该抛出错误', async () => {
			let attempts = 0
			const operation = () => {
				attempts++
				throw new Error('Always fails')
			}

			await expect(
				withRetryOperation(operation, { maxRetries: 2, delay: 1 })
			).rejects.toThrow('Always fails')

			expect(attempts).toBe(3) // 初始 + 2次重试
		})

		it('应该支持自定义重试条件', async () => {
			let attempts = 0
			const shouldRetry = (error: any) => error.message === 'Retry me'

			await expect(
				withRetryOperation(
					() => {
						attempts++
						if (attempts === 1) {
							throw new Error('Retry me')
						}
						throw new Error('Dont retry')
					},
					{ maxRetries: 3, shouldRetry }
				)
			).rejects.toThrow('Dont retry')

			expect(attempts).toBe(2)
		})

		it('应该支持重试回调', async () => {
			const onRetry = vi.fn()
			const operation = () => {
				throw new Error('Error')
			}

			try {
				await withRetryOperation(operation, {
					maxRetries: 2,
					delay: 1,
					onRetry
				})
			} catch (_) {}

			expect(onRetry).toHaveBeenCalledTimes(2)
		})
	})

	describe('withTimeout', () => {
		it('应该在超时前完成', async () => {
			const fastOperation = Promise.resolve('success')

			const result = await withTimeout(fastOperation, 1000)

			expect(result).toBe('success')
		})

		it('应该超时', async () => {
			const slowOperation = new Promise((resolve) => {
				setTimeout(() => resolve('success'), 200)
			})

			await expect(
				withTimeout(slowOperation, 50)
			).rejects.toThrow('timeout after 50ms')
		})

		it('超时时不应该影响已完成的操作', async () => {
			const immediate = Promise.resolve('done')

			const result = await withTimeout(immediate, 0)

			expect(result).toBe('done')
		})
	})
})

describe('bleDeviceHelpers - 批量存储', () => {
	describe('batchStorage', () => {
		beforeEach(() => {
			// 清空批量存储
			batchStorage.clear()
		})

		it('应该延迟写入存储', async () => {
			batchStorage.set('key1', 'value1')

			// 立即检查，不应该写入
			expect(uni.setStorageSync).not.toHaveBeenCalled()

			// 等待批量延迟
			await new Promise(resolve => setTimeout(resolve, 60))

			expect(uni.setStorageSync).toHaveBeenCalledWith('key1', 'value1')
		})

		it('应该支持立即读取', () => {
			batchStorage.set('key1', 'value1')

			const value = batchStorage.get('key1')

			expect(value).toBe('value1')
			// 还没有写入真实存储
			expect(uni.getStorageSync).not.toHaveBeenCalled()
		})

		it('应该支持删除操作', () => {
			batchStorage.set('key1', 'value1')
			batchStorage.delete('key1')

			expect(batchStorage.get('key1')).toBeUndefined()
		})

		it('应该支持检查键是否存在', () => {
			batchStorage.set('key1', 'value1')

			expect(batchStorage.has('key1')).toBe(true)
			expect(batchStorage.has('key2')).toBe(false)
		})

		it('应该支持手动刷新', async () => {
			batchStorage.set('key1', 'value1')
			batchStorage.set('key2', 'value2')

			// 立即刷新
			batchStorage.flush()

			expect(uni.setStorageSync).toHaveBeenCalledTimes(2)
		})

		it('应该合并多次操作', async () => {
			batchStorage.set('key', 'value1')
			batchStorage.set('key', 'value2')
			batchStorage.set('key', 'value3')

			// 等待批量写入
			await new Promise(resolve => setTimeout(resolve, 60))

			// 应该只写入最后一次的值
			expect(uni.setStorageSync).toHaveBeenCalledTimes(1)
			expect(uni.setStorageSync).toHaveBeenCalledWith('key', 'value3')
		})
	})
})

describe('bleDeviceHelpers - 操作步骤执行器', () => {
	describe('createDeviceOperation', () => {
		it('应该按顺序执行所有步骤', async () => {
			const steps = []
			const operation = createDeviceOperation()

			operation
				.addStep('step1', async () => {
					steps.push('step1')
				})
				.addStep('step2', async () => {
					steps.push('step2')
				})
				.addStep('step3', async () => {
					steps.push('step3')
				})

			await operation.execute()

			expect(steps).toEqual(['step1', 'step2', 'step3'])
		})

		it('应该支持步骤回调', async () => {
			const events: any[] = []
			const operation = createDeviceOperation()

			operation.addStep('step1', async () => {}, true)

			await operation.execute({
				onStepStart: (step, index) => {
					events.push({ type: 'start', step, index })
				},
				onStepComplete: (step, index) => {
					events.push({ type: 'complete', step, index })
				}
			})

			expect(events).toHaveLength(2)
			expect(events[0].type).toBe('start')
			expect(events[1].type).toBe('complete')
		})

		it('步骤失败时应该调用错误回调', async () => {
			let errorCalled = false
			const operation = createDeviceOperation()

			operation
				.addStep('step1', async () => {}, true)
				.addStep('step2', async () => {
					throw new Error('Step error')
				}, false) // 非必需步骤

			await operation.execute({
				onStepError: (step, index, error) => {
					errorCalled = true
				}
			})

			expect(errorCalled).toBe(true)
		})

		it('必需步骤失败时应该抛出错误', async () => {
			const operation = createDeviceOperation()

			operation.addStep('step1', async () => {}, true)
			operation.addStep('step2', async () => {
				throw new Error('Required step failed')
			}, true) // 必需步骤

			await expect(operation.execute()).rejects.toThrow('Required step failed')
		})

		it('非必需步骤失败时应该继续执行', async () => {
			const steps: string[] = []
			const operation = createDeviceOperation()

			operation
				.addStep('step1', async () => {
					steps.push('step1')
				})
				.addStep('step2', async () => {
					throw new Error('Optional step failed')
				}, false)
				.addStep('step3', async () => {
					steps.push('step3')
				})

			await operation.execute()

			expect(steps).toEqual(['step1', 'step3'])
		})

		it('应该能够获取步骤数量', () => {
			const operation = createDeviceOperation()

			operation.addStep('step1', async () => {})
			operation.addStep('step2', async () => {})

			expect(operation.count).toBe(2)
		})
	})
})
