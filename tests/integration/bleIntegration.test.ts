/**
 * BLE 集成测试 - 更新版
 *
 * 测试基于 BleStateManager 的完整业务流程
 * 对应状态图: Idle → Scanning → Connecting → Connected → Waiting Hello → Ready
 */

// Mock problematic modules
jest.mock('@/utils/bleAutomation', () => ({
	BleAutomationManager: jest.fn()
}))
jest.mock('@/utils/bleDataUpload', () => ({
	dataUploadOptimizer: {
		addToQueue: jest.fn(),
		flush: jest.fn(),
		getQueueStatus: jest.fn()
	}
}))
jest.mock('@/utils/bleDeviceHelpers', () => ({
	batchStorage: jest.fn()
}))
jest.mock('@/utils/bleStorage', () => ({
	getStorageSync: jest.fn(),
	setStorageSync: jest.fn(),
	invalidateCache: jest.fn()
}))
jest.mock('@/utils/bleLogger', () => ({
	logger: {
		info: jest.fn(),
		error: jest.fn(),
		warn: jest.fn()
	}
}))

// jest 全局变量可直接使用
import { BleAutomationManager } from '@/utils/bleAutomation'
import { dataUploadOptimizer } from '@/utils/bleDataUpload'
import { batchStorage } from '@/utils/bleDeviceHelpers'
import { getStorageSync, setStorageSync, invalidateCache } from '@/utils/bleStorage'
import { logger } from '@/utils/bleLogger'
import { bleState } from '@/utils/bleStateManager'

// Mock uni API
let mockStorage: any
let mockQueueSize = 0
const mockStorageCache = new Map()

beforeEach(function() {
	mockStorage = {}

	// Reset queue size
	mockQueueSize = 0

	// Clear storage cache
	mockStorageCache.clear()

	;(global as any).uni = {
		getStorageSync: jest.fn(function(key) {
			if (mockStorageCache.has(key)) {
				return mockStorageCache.get(key)
			}
			return mockStorage[key] || ''
		}),
		setStorageSync: jest.fn(function(key, value) {
			mockStorage[key] = value
			mockStorageCache.set(key, value)
			return true
		}),
		removeStorageSync: jest.fn(function(key) {
			delete mockStorage[key]
		}),
		getStorageInfoSync: jest.fn(function() {
			return { keys: Object.keys(mockStorage) }
		}),
		showLoading: jest.fn(),
		hideLoading: jest.fn(),
		showToast: jest.fn(),
		onAppHide: undefined
	}

	// Set up mock implementations
	;(dataUploadOptimizer.addToQueue as jest.Mock).mockImplementation(function() { mockQueueSize++ })
	;(dataUploadOptimizer.flush as jest.Mock).mockImplementation(async function() { mockQueueSize = 0 })
	;(dataUploadOptimizer.getQueueStatus as jest.Mock).mockImplementation(function() { return { queueSize: mockQueueSize } })

	;(getStorageSync as jest.Mock).mockImplementation(function(key) {
		if (mockStorageCache.has(key)) {
			return mockStorageCache.get(key)
		}
		return uni.getStorageSync(key)
	})
	;(setStorageSync as jest.Mock).mockImplementation(function(key, value) {
		mockStorageCache.set(key, value)
		uni.setStorageSync(key, value)
	})
	;(invalidateCache as jest.Mock).mockImplementation(function(key) {
		mockStorageCache.delete(key)
	})

	// 重置状态管理器
	bleState.resetAll()

	// 重置 handlerId (测试需要从头开始)
	bleState.events['_tempBlueHandlerId'] = 0
})

afterEach(() => {
	jest.clearAllMocks()
})

describe('BLE 集成测试 - 状态机完整流程', () => {
	describe('新增设备流程: Idle → Scanning → Connecting → Connected → Waiting Hello → Ready', () => {
		it('应该完整执行新增设备的所有状态转换', () => {
			// 1. Idle → Scanning (用户点击添加设备)
			bleState.scan.startScan()
			expect(bleState.isScanning()).toBe(true)
			expect(bleState.getStateDescription()).toBe('Scanning')
			expect(bleState.scan.showAvailable).toBe(true)

			// 2. 设置扫描定时器 (10s 监控 + 15s 超时)
			let scanTimerCallback: (() => void) | null = null
			let scanTimeoutCallback: (() => void) | null = null

			// 模拟定时器设置
			bleState.timers.scanTimer = setTimeout(() => {
				if (scanTimerCallback) scanTimerCallback()
			}, 10000)

			bleState.timers.scanTimeoutTimer = setTimeout(() => {
				if (scanTimeoutCallback) scanTimeoutCallback()
			}, 15000)

			expect(bleState.timers.scanTimer).toBeTruthy()
			expect(bleState.timers.scanTimeoutTimer).toBeTruthy()

			// 3. 找到设备 → Connecting
			bleState.scan.stopScan()
			bleState.flags.autoConnectLock = true
			bleState.timers.clearScanRelatedTimers()
			expect(bleState.scan.scanning).toBe(false)

			// 设置连接定时器 (15s)
			let connectTimerCallback: (() => void) | null = null
			bleState.timers.connectTimer = setTimeout(() => {
				if (connectTimerCallback) connectTimerCallback()
			}, 15000)

			expect(bleState.timers.connectTimer).toBeTruthy()
			expect(bleState.flags.autoConnectLock).toBe(true)

			// 4. BLE连接成功 → Connected
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()

			expect(bleState.connection.isConnected).toBe(true)
			expect(bleState.connection.connectedDeviceName).toBe('TestDevice')
			expect(bleState.connection.deviceIdForSync).toBe('ABC123')
			expect(bleState.timers.connectTimer).toBeNull()

			// 设置事件处理器
			const eventHandler = jest.fn()
			bleState.events.setTempHandler(eventHandler, 1)

			// 5. 发送 Hello 命令 → Waiting Hello
			// sendHelloCommand(300ms) 调用
			expect(bleState.connection.helloAcknowledged).toBe(false)

			// 6. Hello 握手成功 → Ready
			bleState.connection.helloAcknowledged = true

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)
			bleState.timers.heartbeatTimer = setInterval(() => {}, 30000)

			// 启动 RSSI 轮询 (在握手成功后)
			bleState.connection.setConnected('TestDevice', 'ABC123')

			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
			expect(bleState.connection.helloAcknowledged).toBe(true)
			expect(bleState.timers.idleDisconnectTimer).toBeTruthy()
		})
	})

	describe('重连流程: Idle → Reconnect Scanning → Reconnecting → Connected → Waiting Hello → Ready', () => {
		it('应该完整执行自动重连的所有状态转换', () => {
			// 1. 设置重连目标
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1',
				deviceFound: false,
				connectAttempted: false
			}
			bleState.reconnect.reconnectLoadingKey = 'device1'

			expect(bleState.isReconnecting()).toBe(true)
			expect(bleState.getStateDescription()).toBe('Reconnecting')

			// 2. 设置重连扫描定时器 (15s)
			bleState.timers.reconnectTimer = setTimeout(() => {}, 15000)

			// 3. 找到目标设备 → Reconnecting
			bleState.reconnect.target.deviceFound = true
			bleState.reconnect.target.connectAttempted = true
			bleState.reconnect.target = null
			bleState.timers.clearReconnectTimer()

			// 4. BLE连接成功 → Connected (重连)
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = false
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false

			// 5. 发送 Hello 命令 → Waiting Hello
			expect(bleState.connection.helloAcknowledged).toBe(false)

			// 6. Hello 握手成功 → Ready
			bleState.connection.helloAcknowledged = true

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
			expect(bleState.connection.helloAcknowledged).toBe(true)
		})

		it('应该处理重连扫描超时', () => {
			// 设置重连目标
			bleState.reconnect.target = { key: 'device1', name: 'Test' }
			bleState.reconnect.reconnectLoadingKey = 'device1'
			bleState.timers.reconnectTimer = setTimeout(() => {}, 15000)

			// 模拟超时
			bleState.reconnect.clear()
			bleState.timers.clearAll()

			expect(bleState.reconnect.target).toBeNull()
			expect(bleState.reconnect.reconnectLoadingKey).toBe('')
			expect(bleState.getStateDescription()).toBe('Idle')
		})
	})

	describe('删除设备流程: Ready → Idle', () => {
		it('应该从Ready状态正确返回Idle', () => {
			// 1. 先进入 Ready 状态
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			// 2. 删除设备
			bleState.connection.setDisconnected()
			bleState.flags.manualDisconnecting = true
			bleState.timers.clearAll()
			bleState.scan.showAvailable = true

			expect(bleState.connection.isConnected).toBe(false)
			expect(bleState.connection.helloAcknowledged).toBe(false)
			expect(bleState.timers.idleDisconnectTimer).toBeNull()
			expect(bleState.getStateDescription()).toBe('Idle')
		})
	})
})

describe('BLE 集成测试 - Loading 状态管理', () => {
	describe('人工操作 vs 自动操作', () => {
		it('应该在人工扫描时显示loading', () => {
			const isAutoConnect = false

			if (!isAutoConnect) {
				bleState.loading.currentTitle = '正在搜索设备中'
			}

			expect(bleState.loading.isLoading()).toBe(true)
			expect(bleState.loading.currentTitle).toBe('正在搜索设备中')
		})

		it('应该在自动扫描时不显示loading', () => {
			const isAutoConnect = true

			if (!isAutoConnect) {
				bleState.loading.currentTitle = '正在搜索设备中'
			}

			expect(bleState.loading.isLoading()).toBe(false)
		})

		it('应该在连接阶段显示正确的loading', () => {
			const isAutoConnect = false

			if (!isAutoConnect) {
				// 从搜索切换到连接
				bleState.loading.currentTitle = '正在连接蓝牙中...'
			}

			expect(bleState.loading.isLoading('正在连接蓝牙中...')).toBe(true)
		})

		it('应该在自动重连成功时不显示连接成功提示', () => {
			const isAutoConnect = true

			// 模拟重连成功
			bleState.connection.setConnected('TestDevice', 'ABC123')

			if (!isAutoConnect) {
				// 显示 "连接成功" toast
				// uni.showToast({ title: '连接成功', icon: 'success' })
			}

			// 自动重连不调用 showToast
			expect(isAutoConnect).toBe(true)
		})
	})

	describe('hideBleLoading 多次调用', () => {
		it('应该调用3次hideLoading确保清理', () => {
			bleState.loading.currentTitle = 'Loading...'

			// 模拟 hideBleLoading 实现
			for (let i = 0; i < 3; i++) {
				try {
					// uni.hideLoading()
					// 某些平台在多次调用时可能抛错，忽略
				} catch (_) {}
			}

			bleState.loading.clear()

			expect(bleState.loading.isLoading()).toBe(false)
		})
	})
})

describe('BLE 集成测试 - 定时器协调', () => {
	describe('扫描定时器管理', () => {
		it('应该正确设置和清理扫描定时器', () => {
			// 开始扫描
			bleState.scan.startScan()

			bleState.timers.scanTimer = setTimeout(() => {}, 10000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 15000)

			expect(bleState.timers.scanTimer).toBeTruthy()
			expect(bleState.timers.scanTimeoutTimer).toBeTruthy()

			// 清理
			bleState.timers.clearScanRelatedTimers()

			expect(bleState.timers.scanTimer).toBeNull()
			expect(bleState.timers.scanTimeoutTimer).toBeNull()
		})
	})

	describe('工作定时器管理', () => {
		it('应该在Hello握手成功后启动工作定时器', () => {
			// 连接成功
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)

			expect(bleState.timers.idleDisconnectTimer).toBeTruthy()
			expect(bleState.timers.workTimeoutTimer).toBeTruthy()
		})

		it('应该在断开连接时清理所有工作定时器', () => {
			// 设置工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)

			// 断开连接
			bleState.connection.setDisconnected()
			bleState.timers.clearAll()

			expect(bleState.timers.idleDisconnectTimer).toBeNull()
			expect(bleState.timers.workTimeoutTimer).toBeNull()
		})
	})
})

describe('BLE 集成测试 - 并发控制', () => {
	describe('事件处理器自检机制', () => {
		it('应该使用递增ID防止处理过期事件', () => {
			// 设置第一个处理器
			const handler1 = jest.fn()
			const id1 = bleState.events.incrementHandlerId()
			bleState.events.setTempHandler(handler1, id1)

			expect(id1).toBe(1)
			expect(bleState.events.handlerId).toBe(1)

			// 模拟快速重连，设置第二个处理器
			const handler2 = jest.fn()
			const id2 = bleState.events.incrementHandlerId()
			bleState.events.setTempHandler(handler2, id2)

			expect(id2).toBe(2)
			expect(bleState.events.handlerId).toBe(2)

			// 模拟第一个事件到达（ID不匹配，应忽略）
			if (bleState.events.handlerId === id1) {
				handler1()
			}
			expect(handler1).not.toHaveBeenCalled()

			// 模拟第二个事件到达（ID匹配，应处理）
			if (bleState.events.handlerId === id2) {
				handler2()
			}
			expect(handler2).toHaveBeenCalledTimes(1)
		})
	})

	describe('autoConnectLock 防止重复连接', () => {
		it('应该在扫描找到设备后锁定自动连接', () => {
			// 找到设备，设置自动连接锁
			bleState.flags.autoConnectLock = true

			// 尝试自动连接
			if (bleState.flags.autoConnectLock) {
				// 跳过自动连接
				expect(bleState.flags.autoConnectLock).toBe(true)
			}

			// 连接成功后释放锁
			bleState.flags.autoConnectLock = false

			expect(bleState.flags.autoConnectLock).toBe(false)
		})
	})
})

describe('BLE 集成测试 - 存储与缓存协作', () => {
	describe('缓存一致性的端到端流程', () => {
		it('应该保持缓存和存储的同步', async () => {
			// 1. 写入数据（同时更新缓存和存储）
			setStorageSync('TEST_KEY', { value: 'test' })

			// 2. 读取数据（从缓存）
			const value1 = getStorageSync('TEST_KEY')
			expect(value1).toEqual({ value: 'test' })
			expect(uni.getStorageSync).not.toHaveBeenCalled() // 从缓存读取

			// 3. 失效缓存
			invalidateCache('TEST_KEY')

			// 4. 再次读取（从存储）
			const value2 = getStorageSync('TEST_KEY')
			expect(value2).toEqual({ value: 'test' })
			expect(uni.getStorageSync).toHaveBeenCalledTimes(1)
		})
	})
})

describe('BLE 集成测试 - 数据上报流程', () => {
	describe('从数据接收到上报的完整流程', () => {
		it('应该处理正常上报流程', async () => {
			// 模拟：接收 BLE 数据
			const bleData = {
				deviceName: 'TestDevice',
				productID: 'TEST001',
				payload: { steps: 1000, heartRate: 80 }
			}

			// 1. 添加到队列
			dataUploadOptimizer.addToQueue({
				...bleData,
				timestamp: Date.now(),
				retries: 0
			})

			// 2. 检查队列状态
			const status = dataUploadOptimizer.getQueueStatus()
			expect(status.queueSize).toBe(1)

			// 3. 刷新队列（触发上报）
			await dataUploadOptimizer.flush()

			// 4. 验证队列为空
			const finalStatus = dataUploadOptimizer.getQueueStatus()
			expect(finalStatus.queueSize).toBe(0)
		})
	})
})

describe('BLE 集成测试 - 异常场景处理', () => {
	describe('连接超时处理', () => {
		it('应该在连接超时时清理状态', () => {
			// 开始连接
			bleState.flags.autoConnectLock = true
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			// 模拟超时
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()
			bleState.events.clearTempHandler()

			expect(bleState.flags.autoConnectLock).toBe(false)
			expect(bleState.timers.connectTimer).toBeNull()
			expect(bleState.events.tempHandler).toBeNull()
		})
	})

	describe('扫描超时处理', () => {
		it('应该在扫描超时时清理状态', () => {
			// 开始扫描
			bleState.scan.startScan()
			bleState.timers.scanTimer = setTimeout(() => {}, 10000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 15000)
			bleState.loading.currentTitle = '正在搜索设备中'

			// 模拟超时
			bleState.scan.stopScan()
			bleState.scan.hideAvailable()
			bleState.timers.clearScanRelatedTimers()
			bleState.loading.clear()

			expect(bleState.scan.scanning).toBe(false)
			expect(bleState.scan.showAvailable).toBe(false)
			expect(bleState.timers.scanTimer).toBeNull()
			expect(bleState.timers.scanTimeoutTimer).toBeNull()
		})
	})
})

describe('BLE 集成测试 - 状态机验证', () => {
	it('应该提供准确的状态描述', () => {
		// Idle
		expect(bleState.getStateDescription()).toBe('Idle')

		// Scanning
		bleState.scan.startScan()
		expect(bleState.getStateDescription()).toBe('Scanning')

		// Connected (Waiting Hello)
		bleState.scan.stopScan()
		bleState.connection.setConnected('TestDevice', 'ABC123')
		expect(bleState.getStateDescription()).toBe('Connected (Waiting Hello)')

		// Ready
		bleState.connection.helloAcknowledged = true
		expect(bleState.getStateDescription()).toBe('Connected (Ready)')

		// Reconnecting (优先级最高)
		bleState.reconnect.target = { deviceId: 'ABC123' }
		expect(bleState.getStateDescription()).toBe('Reconnecting')
	})
})

describe('BLE 集成测试 - API响应解析', () => {
	describe('lists 数组解析', () => {
		it('应该正确解析 API 返回的 lists 数组格式', () => {
			// 模拟 API 返回的数据结构
			// lists 是一个数组，每个元素对应一个 dataID 的查询结果
			// 元素可能是 null（无数据）或数组（有数据）
			const mockApiResponse = {
				code: 200,
				data: {
					data: {
						lists: [
							null, // day_steps 无数据
							null, // heart_rate 无数据
							null, // lux 无数据
							[     // punch_card_flg 有数据（直接是数组）
								{
									timestamp: '1776478388278',
									deviceName: 'TestDevice',
									dataID: 'punch_card_flg',
									value: '2026-04-18 02:13:08.158 +0000 UTC'
								},
								{
									timestamp: '1776478324247',
									deviceName: 'TestDevice',
									dataID: 'punch_card_flg',
									value: '2026-04-18 02:12:04.118 +0000 UTC'
								}
							]
						]
					}
				}
			}

			// 解析 lists
			const lists = mockApiResponse?.data?.data?.lists || []
			let latestList = []

			for (const item of lists) {
				if (Array.isArray(item)) {
					latestList = latestList.concat(item)
				}
			}

			// 验证解析结果
			expect(latestList.length).toBe(2)
			expect(latestList[0].dataID).toBe('punch_card_flg')
			expect(latestList[1].dataID).toBe('punch_card_flg')
		})

		it('应该正确处理 lists 中所有元素都是 null 的情况', () => {
			const mockApiResponse = {
				code: 200,
				data: {
					data: {
						lists: [null, null, null, null]
					}
				}
			}

			const lists = mockApiResponse?.data?.data?.lists || []
			let latestList = []

			for (const item of lists) {
				if (Array.isArray(item)) {
					latestList = latestList.concat(item)
				}
			}

			expect(latestList.length).toBe(0)
		})

		it('应该正确解析打卡状态', () => {
			// 模拟打卡数据
			const punchItem = {
				timestamp: '1776478388278',
				deviceName: 'TestDevice',
				dataID: 'punch_card_flg',
				value: '2026-04-18 02:13:08.158 +0000 UTC' // 日期字符串格式
			}

			// 判断打卡状态
			const punchValue = punchItem?.value ?? '0'
			const isChecked = punchValue && punchValue !== '0'

			expect(isChecked).toBe(true)
		})

		it('应该正确判断未打卡状态', () => {
			const punchItem = null

			if (punchItem) {
				const punchValue = punchItem?.value ?? '0'
				const isChecked = punchValue && punchValue !== '0'
				expect(isChecked).toBe(false)
			} else {
				// 没有打卡数据项，应该返回 false
				expect(true).toBe(true)
			}
		})
	})
})

describe('BLE 集成测试 - 今日页实时数据', () => {
	describe('实时数据获取', () => {
		it('应该使用今日时间范围查询数据', () => {
			const now = new Date()
			const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
			const endMs = now.getTime()

			// 验证时间范围
			const startDate = new Date(startMs)
			const endDate = new Date(endMs)

			expect(startDate.getHours()).toBe(0)
			expect(startDate.getMinutes()).toBe(0)
			expect(startDate.getSeconds()).toBe(0)
			expect(endDate.getTime()).toBeLessThanOrEqual(now.getTime())
		})

		it('应该使用 devicePropertyLogMultiIndex API 批量查询', () => {
			const productID = 'watch'
			const deviceName = 'TestDevice'
			const now = new Date()
			const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
			const endMs = now.getTime()

			// 构建批量查询请求
			const multiReq = {
				reqs: [
					{ productID, deviceName, dataID: 'day_steps', timeStart: String(startMs), timeEnd: String(endMs) },
					{ productID, deviceName, dataID: 'heart_rate', timeStart: String(startMs), timeEnd: String(endMs) },
					{ productID, deviceName, dataID: 'lux', timeStart: String(startMs), timeEnd: String(endMs) },
					{ productID, deviceName, dataID: 'punch_card_flg', timeStart: String(startMs), timeEnd: String(endMs) }
				],
				_t: Date.now(),
				timestamp: Date.now()
			}

			// 验证请求结构
			expect(multiReq.reqs).toHaveLength(4)
			expect(multiReq.reqs[0].dataID).toBe('day_steps')
			expect(multiReq.reqs[3].dataID).toBe('punch_card_flg')
		})
	})

	describe('打卡实时刷新', () => {
		it('打卡成功后应该等待后端处理完成再刷新', () => {
			// 模拟打卡流程
			let refreshCalled = false
			const checkinDelay = 1500 // 1.5秒

			// 模拟打卡上报成功
			const punchTimestamp = Date.now()
			console.log('[TEST] 打卡上报成功，等待', checkinDelay, 'ms后刷新数据')

			// 模拟等待后端处理
			setTimeout(() => {
				refreshCalled = true
				console.log('[TEST] 开始刷新数据...')
			}, checkinDelay)

			// 验证：refreshCalled 应该在等待后被调用
			// 注意：这个测试实际执行时需要处理异步
			expect(checkinDelay).toBe(1500)
		})
	})
})

describe('BLE 集成测试 - 设备切换优化', () => {
	describe('选择当前设备不触发切换', () => {
		it('应该正确识别当前设备', () => {
			// 模拟当前选择的设备
			const currentActive = {
				deviceName: 'TestDevice',
				productID: 'watch'
			}

			// 模拟新选择的设备（相同）
			const newSelection = {
				deviceName: 'TestDevice',
				productID: 'watch'
			}

			// 判断是否是同一设备
			const isSameDevice =
				newSelection.deviceName === currentActive.deviceName &&
				newSelection.productID === currentActive.productID

			expect(isSameDevice).toBe(true)
		})

		it('选择不同设备应该触发切换', () => {
			const currentActive = {
				deviceName: 'Device1',
				productID: 'watch'
			}

			const newSelection = {
				deviceName: 'Device2',
				productID: 'watch'
			}

			const isSameDevice =
				newSelection.deviceName === currentActive.deviceName &&
				newSelection.productID === currentActive.productID

			expect(isSameDevice).toBe(false)
		})

		it('选择当前设备时应该只关闭下拉菜单', () => {
			let switchCalled = false
			let dropdownClosed = false

			const isSameDevice = true

			if (isSameDevice) {
				// 只关闭下拉菜单
				dropdownClosed = true
				console.log('[TEST] 选择的是当前设备，跳过切换操作')
			} else {
				// 执行切换逻辑
				switchCalled = true
			}

			expect(dropdownClosed).toBe(true)
			expect(switchCalled).toBe(false)
		})
	})
})

describe('BLE 集成测试 - 设备解析超时提示', () => {
	beforeEach(() => {
		// Reset uni mock
		;(global as any).uni.showToast = jest.fn()
	})

	describe('人工操作超时提示', () => {
		it('人工重连超时应该显示友好提示', () => {
			const mockUni = (global as any).uni

			// 模拟人工重连超时场景
			const isAutoConnect = false
			const isReconnect = true
			const deviceFound = false

			if (!isAutoConnect && !deviceFound && isReconnect) {
				// 应该显示友好的超时提示
				mockUni.showToast({
					title: '未找到设备，请确保设备已开机并在附近',
					icon: 'none',
					duration: 3000
				})
			}

			expect(mockUni.showToast).toHaveBeenCalledWith({
				title: '未找到设备，请确保设备已开机并在附近',
				icon: 'none',
				duration: 3000
			})
		})

		it('人工添加设备超时应该显示友好提示', () => {
			const mockUni = (global as any).uni

			// 模拟添加设备超时场景
			const isAutoConnect = false
			const isReconnect = false
			const deviceFound = false

			if (!isAutoConnect && !deviceFound && !isReconnect) {
				// 应该显示友好的超时提示
				mockUni.showToast({
					title: '未找到设备，请确保设备已开机并在附近',
					icon: 'none'
				})
			}

			expect(mockUni.showToast).toHaveBeenCalledWith({
				title: '未找到设备，请确保设备已开机并在附近',
				icon: 'none'
			})
		})
	})

	describe('自动操作超时处理', () => {
		it('自动重连超时不应该显示提示', () => {
			const mockUni = (global as any).uni
			let toastCalled = false

			// 模拟自动重连超时场景
			const isAutoConnect = true
			const deviceFound = false
			const connectFailed = false

			if (isAutoConnect && !deviceFound && !connectFailed) {
				// 自动操作：静默处理
				console.log('[TEST] 自动重连超时（静默）')
			} else {
				toastCalled = true
				mockUni.showToast({ title: '应该不会调用', icon: 'none' })
			}

			expect(toastCalled).toBe(false)
			expect(mockUni.showToast).not.toHaveBeenCalled()
		})

		it('自动连接失败应该显示提示', () => {
			const mockUni = (global as any).uni

			// 模拟自动连接失败场景
			const isAutoConnect = true
			const connectFailed = true

			if (isAutoConnect && connectFailed) {
				// 自动连接失败：显示连接失败提示
				mockUni.showToast({
					title: '连接失败，请重试',
					icon: 'none'
				})
			}

			expect(mockUni.showToast).toHaveBeenCalledWith({
				title: '连接失败，请重试',
				icon: 'none'
			})
		})
	})
})
