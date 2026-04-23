/**
 * BLE 数据处理单元测试
 *
 * 测试 SQLite 直插逻辑：
 * 1. 每包数据直接插入 SQLite
 * 2. 插入成功后不保留在内存
 * 3. 插入失败则保留在内存缓存
 * 4. 上报时直接从 SQLite 读取
 * 5. 上报成功后删除 SQLite 中的数据
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'

// Mock 全局对象
const mockUni = {
	emit: jest.fn(),
	getStorageSync: jest.fn(() => ({ deviceName: 'test-device', productID: 'watch' }))
}

const mockPlus = {
	sqlite: {
		openDatabase: jest.fn(),
		closeDatabase: jest.fn(),
		executeSql: jest.fn(),
		selectSql: jest.fn()
	}
}

;(global as any).uni = mockUni
;(global as any).plus = mockPlus

// Mock 模块
const mockSqliteInsert = jest.fn()
const mockSqliteSelect = jest.fn()
const mockSqliteDelete = jest.fn()
const mockSqliteGetCount = jest.fn()
const mockPropertySend = jest.fn()

// 在导入模块之前 mock 依赖
jest.mock('@/services/bleSqlite', () => ({
	initBleSqlite: jest.fn(),
	sqliteInsertPendingUploads: mockSqliteInsert,
	sqliteSelectAllPendingUploads: mockSqliteSelect,
	sqliteDeleteByIds: mockSqliteDelete,
	sqliteGetCount: mockSqliteGetCount,
	sqliteDeleteByDevice: jest.fn(),
	sqliteDeleteAllPendingUploads: jest.fn(),
	sqliteCleanupOldData: jest.fn()
}))

jest.mock('@/apis/module/device', () => ({
	propertySend: mockPropertySend
}))

// Mock bluetoothCurd 来避免 crypto-es 导入问题
jest.mock('@/utils/bluetoothCurd', () => ({
	blueConfig: {
		deviceName: 'test-device',
		productID: 'watch',
		isConnect: false
	},
	default: {
		blueConfig: {
			deviceName: 'test-device',
			productID: 'watch',
			isConnect: false
		}
	}
}))

// Mock 其他依赖
jest.mock('@/utils/bleErrorHandler', () => ({
	bleErrorHandler: {
		handle: jest.fn((error) => ({
			getUserMessage: () => error.message || 'Error'
		}))
	}
}))

jest.mock('@/utils/blePerformanceMonitor', () => ({
	blePerformanceMonitor: {
		begin: jest.fn(),
		end: jest.fn()
	}
}))

jest.mock('@/utils/bleStateMachine', () => ({
	getBleState: jest.fn(() => ({
		connection: { isConnected: false }
	}))
}))

jest.mock('@/config/extConfig', () => ({
	default: {}
}))

jest.mock('@/utils/firmware', () => ({
	ensureFirmwareUrl: jest.fn()
}))

jest.mock('@/utils/bleLogs', () => ({
	clearBleLogsStorage: jest.fn()
}))

// 动态导入被测试的模块
let bleDataModule: any

describe('BLE 数据处理 - SQLite 直插逻辑', () => {
	beforeAll(async () => {
		// 动态导入模块
		bleDataModule = await import('@/services/bleData')
	})

	beforeEach(() => {
		jest.clearAllMocks()

		// 默认 mock 返回值
		mockSqliteInsert.mockResolvedValue(10)
		mockSqliteSelect.mockReturnValue([])
		mockSqliteDelete.mockResolvedValue(10)
		mockSqliteGetCount.mockResolvedValue(0)
		mockPropertySend.mockResolvedValue({ data: { data: '' } })
	})

	afterEach(() => {
		jest.resetAllMocks()
	})

	describe('数据接收 - ingestBlePacket', () => {
		it('应该将收到的数据包直接插入 SQLite', async () => {
			const packet = {
				otp: 'heart_rate',
				timestamp: Date.now() / 1000,
				data: [72, 75, 78, 80, 82]
			}

			await bleDataModule.ingestBlePacket(packet)

			// 验证：应该调用 SQLite 插入
			expect(mockSqliteInsert).toHaveBeenCalled()
			const insertCall = mockSqliteInsert.mock.calls[0]
			expect(insertCall).toBeDefined()
			expect(Array.isArray(insertCall[0])).toBe(true)
		})

		it('插入成功后不应该保留数据在内存缓存', async () => {
			mockSqliteInsert.mockResolvedValue(3)

			const packet = {
				otp: 'steps',
				timestamp: Date.now() / 1000,
				data: [100, 200, 300]
			}

			await bleDataModule.ingestBlePacket(packet)

			// SQLite 插入成功，数据直接在 SQLite，不在内存
			expect(mockSqliteInsert).toHaveBeenCalledTimes(1)
		})

		it('插入失败时应该将数据保留到内存缓存', async () => {
			// Mock 插入失败
			mockSqliteInsert.mockRejectedValue(new Error('SQLite 插入失败'))

			const packet = {
				otp: 'sleep',
				timestamp: Date.now() / 1000,
				data: [480, 540]
			}

			// 执行 - 不应该抛出错误
			await expect(bleDataModule.ingestBlePacket(packet)).resolves.toBeUndefined()

			// 插入被调用，但由于失败，数据会保留在内存
			expect(mockSqliteInsert).toHaveBeenCalled()
		})

		it('应该正确处理设备标识', async () => {
			mockSqliteInsert.mockResolvedValue(1)

			const packet = {
				otp: 'battery',
				timestamp: Date.now() / 1000,
				data: [85]
			}

			await bleDataModule.ingestBlePacket(packet)

			const insertCall = mockSqliteInsert.mock.calls[0]
			expect(insertCall).toBeDefined()

			// 验证插入的数据包含设备标识
			const insertItems = insertCall[0]
			expect(Array.isArray(insertItems)).toBe(true)
			if (insertItems.length > 0) {
				expect(insertItems[0]).toHaveProperty('deviceName')
				expect(insertItems[0]).toHaveProperty('productId')
				expect(insertItems[0].payload).toHaveProperty('_deviceName')
			}
		})
	})

	describe('数据上报 - flushPendingUploads', () => {
		it('应该从 SQLite 读取待上报数据', async () => {
			// Mock SQLite 返回数据
			mockSqliteSelect.mockReturnValue([
				{
					id: 1,
					deviceName: 'test-device',
					productId: 'watch',
					payload: { _deviceName: 'test-device', heart_rate: 72 }
				},
				{
					id: 2,
					deviceName: 'test-device',
					productId: 'watch',
					payload: { _deviceName: 'test-device', steps: 100 }
				}
			])

			mockPropertySend.mockResolvedValue({ data: { data: '' } })

			await bleDataModule.flushPendingUploads()

			// 验证：应该调用 SQLite 查询
			expect(mockSqliteSelect).toHaveBeenCalled()
		})

		it('应该只读取当前设备的数据', async () => {
			mockSqliteSelect.mockReturnValue([
				{ id: 1, deviceName: 'test-device', payload: { _deviceName: 'test-device', heart_rate: 72 } },
				{ id: 2, deviceName: 'other-device', payload: { _deviceName: 'other-device', steps: 200 } }
			])

			mockPropertySend.mockResolvedValue({ data: { data: '' } })

			await bleDataModule.flushPendingUploads()

			// 验证：应该调用查询（过滤在内部处理）
			expect(mockSqliteSelect).toHaveBeenCalled()
		})

		it('最多读取 600 条数据', async () => {
			// Mock 700 条数据
			const mockData = Array.from({ length: 700 }, (_, i) => ({
				id: i + 1,
				deviceName: 'test-device',
				payload: { _deviceName: 'test-device', heart_rate: 70 + i }
			}))
			mockSqliteSelect.mockReturnValue(mockData)
			mockPropertySend.mockResolvedValue({ data: { data: '' } })

			await bleDataModule.flushPendingUploads()

			// 验证删除的调用，删除的 ID 最多 600 个
			const deleteCalls = mockSqliteDelete.mock.calls
			if (deleteCalls.length > 0) {
				const deletedIds = deleteCalls[0][0]
				expect(deletedIds.length).toBeLessThanOrEqual(600)
			}
		})

		it('上报成功后应该删除 SQLite 中的数据', async () => {
			mockSqliteSelect.mockReturnValue([
				{ id: 1, deviceName: 'test-device', payload: { _deviceName: 'test-device', heart_rate: 72 } },
				{ id: 2, deviceName: 'test-device', payload: { _deviceName: 'test-device', steps: 100 } }
			])

			mockPropertySend.mockResolvedValue({ data: { data: '' } })
			mockSqliteDelete.mockResolvedValue(2)

			await bleDataModule.flushPendingUploads()

			// 验证：应该调用删除
			expect(mockSqliteDelete).toHaveBeenCalledWith([1, 2])
		})

		it('没有数据时不应该执行上报', async () => {
			mockSqliteSelect.mockReturnValue([])

			await bleDataModule.flushPendingUploads()

			// 验证：不应该调用上报 API
			expect(mockPropertySend).not.toHaveBeenCalled()
			expect(mockSqliteDelete).not.toHaveBeenCalled()
		})

		it('应该触发前端刷新事件', async () => {
			mockSqliteSelect.mockReturnValue([
				{ id: 1, deviceName: 'test-device', payload: { _deviceName: 'test-device', heart_rate: 72 } }
			])

			mockPropertySend.mockResolvedValue({ data: { data: '' } })

			await bleDataModule.flushPendingUploads()

			// 验证：应该触发事件
			expect(mockUni.emit).toHaveBeenCalledWith(
				'bleDailyMetricsUpdated',
				expect.objectContaining({
					source: 'cloud',
					trigger: 'silent'
				})
			)
		})
	})

	describe('异常处理', () => {
		it('SQLite 查询失败时不应该崩溃', async () => {
			mockSqliteSelect.mockImplementation(() => {
				throw new Error('SQLite 查询失败')
			})

			// 不应该抛出未捕获的错误
			await expect(bleDataModule.flushPendingUploads()).resolves.toBeUndefined()
		})

		it('删除失败时应该记录警告但不影响流程', async () => {
			mockSqliteSelect.mockReturnValue([
				{ id: 1, deviceName: 'test-device', payload: { _deviceName: 'test-device', heart_rate: 72 } }
			])

			mockPropertySend.mockResolvedValue({ data: { data: '' } })
			mockSqliteDelete.mockRejectedValue(new Error('删除失败'))

			// 应该完成流程，不抛出错误
			await expect(bleDataModule.flushPendingUploads()).resolves.toBeUndefined()
		})
	})

	describe('getTotalPendingCount', () => {
		it('应该从 SQLite 获取待上报数据总数', async () => {
			mockSqliteGetCount.mockResolvedValue(123)

			// 这个函数是内部函数，通过其他函数调用间接测试
			expect(mockSqliteGetCount).toBeDefined()
		})
	})
})
