/**
 * BLE 自动连接重构版本测试
 *
 * 测试策略：
 * 1. 单元测试：测试各个组件（状态机、扫描器、连接器）
 * 2. 集成测试：测试组件之间的交互
 * 3. 端到端测试：测试完整的自动连接流程
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals'
import {
	AutoConnectStateMachine,
	DeviceScanner,
	DeviceConnector,
	AutoConnectController,
	AutoConnectFactory
} from '@/utils/bleAutoConnectV2'
import { AutoConnectState, BindableDevice } from '@/utils/bleAutoConnectV2'

// ========== Mock 工具 ==========

const createMockLogger = () => ({
	debug: jest.fn(),
	info: jest.fn(),
	warn: jest.fn(),
	error: jest.fn()
})

const createMockBluetooth = () => ({
	startScan: jest.fn().mockResolvedValue(undefined as any),
	stopScan: jest.fn().mockResolvedValue(undefined as any),
	connect: jest.fn().mockResolvedValue(undefined as any),
	isScanning: jest.fn().mockReturnValue(false),
	getConnectedDevice: jest.fn().mockReturnValue(null)
})

const createMockMetrics = () => ({
	recordScan: jest.fn(),
	recordConnect: jest.fn(),
	recordSuccess: jest.fn(),
	recordFailure: jest.fn(),
	recordTimeout: jest.fn(),
	getStats: jest.fn().mockReturnValue({})
})

const createMockEventBus = () => ({
	on: jest.fn(),
	off: jest.fn(),
	emit: jest.fn()
})

const createMockDeviceRepo = () => ({
	getMyDevices: jest.fn().mockReturnValue([]),
	isDeviceDeleted: jest.fn().mockReturnValue(false)
})

// ========== 状态机测试 ==========

describe('AutoConnectStateMachine', () => {
	let stateMachine: any
	let logger: any

	beforeEach(() => {
		logger = createMockLogger()
		stateMachine = new AutoConnectStateMachine(logger)
	})

	describe('初始状态', () => {
		it('应该处于 IDLE 状态', () => {
			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
		})

		it('应该启用自动连接', () => {
			expect(stateMachine.isEnabled()).toBe(true)
		})

		it('不应该正在处理', () => {
			expect(stateMachine.isProcessing()).toBe(false)
		})

		it('应该可以处理设备（在扫描状态下）', () => {
			stateMachine.startScanning([])
			expect(stateMachine.canProcessDevice()).toBe(false) // 无目标设备
		})
	})

	describe('状态转换', () => {
		it('应该正确转换到 SCANNING 状态', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			expect(stateMachine.getState()).toBe(AutoConnectState.SCANNING)
			expect(stateMachine.getTargetDevices()).toEqual(devices)
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('状态转换'),
				expect.objectContaining({
					to: AutoConnectState.SCANNING
				})
			)
		})

		it('应该正确转换到 CONNECTING 状态', () => {
			stateMachine.startConnecting()
			expect(stateMachine.getState()).toBe(AutoConnectState.CONNECTING)
		})

		it('应该正确转换到 SUPPRESSED 状态', () => {
			const suppressDuration = 60000
			stateMachine.suppress(suppressDuration)

			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('抑制期'),
				expect.objectContaining({
					duration: suppressDuration
				})
			)
		})

		it('应该正确转换到 DISABLED 状态', () => {
			stateMachine.disable()
			expect(stateMachine.getState()).toBe(AutoConnectState.DISABLED)
			expect(stateMachine.isEnabled()).toBe(false)
		})

		it('应该正确转换回 IDLE 状态', () => {
			stateMachine.startScanning([])
			stateMachine.stopScanning()

			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
			expect(stateMachine.getTargetDevices()).toEqual([])
		})
	})

	describe('canProcessDevice 查询', () => {
		it('在 DISABLED 状态下应该不处理设备', () => {
			stateMachine.disable()
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('自动连接已禁用')
			)
		})

		it('在抑制期内应该不处理设备', () => {
			stateMachine.suppress(10000) // 抑制 10 秒
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('在抑制期内')
			)
		})

		it('无目标设备时应该不处理设备', () => {
			stateMachine.startScanning([])
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('无目标设备')
			)
		})

		it('不在处理状态时应该不处理设备', () => {
			// IDLE 状态，没有启动扫描
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('未在扫描/连接中')
			)
		})

		it('在 SCANNING 状态有目标设备时应该处理设备', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			expect(stateMachine.canProcessDevice()).toBe(true)
		})

		it('在 CONNECTING 状态有目标设备时应该处理设备', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)
			stateMachine.startConnecting()

			expect(stateMachine.canProcessDevice()).toBe(true)
		})
	})

	describe('shouldScan 查询', () => {
		it('在 IDLE 状态且不在抑制期时应该扫描', () => {
			expect(stateMachine.shouldScan()).toBe(true)
		})

		it('在 SCANNING 状态时不应该扫描', () => {
			stateMachine.startScanning([])
			expect(stateMachine.shouldScan()).toBe(false)
		})

		it('在抑制期内不应该扫描', () => {
			stateMachine.suppress(10000)
			expect(stateMachine.shouldScan()).toBe(false)
		})
	})

	describe('reset 方法', () => {
		it('应该重置到初始状态', () => {
			stateMachine.startScanning([{ deviceId: '123', deviceName: 'Test' }])
			stateMachine.suppress(10000)

			stateMachine.reset()

			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
			expect(stateMachine.getTargetDevices()).toEqual([])
		})
	})

	describe('getDebugInfo', () => {
		it('应该返回完整的调试信息', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			const debugInfo = stateMachine.getDebugInfo()

			expect(debugInfo).toHaveProperty('currentState')
			expect(debugInfo).toHaveProperty('targetDevicesCount')
			expect(debugInfo).toHaveProperty('targetDevices')
			expect(debugInfo).toHaveProperty('recentHistory')
			expect(debugInfo.currentState).toBe(AutoConnectState.SCANNING)
			expect(debugInfo.targetDevicesCount).toBe(1)
		})
	})
})

// ========== 扫描器测试 ==========

describe('DeviceScanner', () => {
	let scanner: any
	let bluetooth: any
	let logger: any
	let config: any

	beforeEach(() => {
		bluetooth = createMockBluetooth()
		logger = createMockLogger()
		config = { scanTimeout: 5000 }
		scanner = new DeviceScanner(bluetooth, logger, config)
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	describe('startScan', () => {
		it('应该启动蓝牙扫描', async () => {
			await scanner.startScan()

			expect(bluetooth.startScan).toHaveBeenCalled()
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('启动扫描')
			)
		})

		it('应该设置扫描超时定时器', async () => {
			jest.useFakeTimers()

			await scanner.startScan()

			expect(setTimeout).toHaveBeenCalledWith(
				expect.any(Function),
				config.scanTimeout
			)
		})

		it('扫描超时时应该记录日志', async () => {
			jest.useFakeTimers()

			await scanner.startScan()
			jest.advanceTimersByTime(config.scanTimeout + 100)

			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('扫描超时')
			)
		})
	})

	describe('stopScan', () => {
		it('应该停止蓝牙扫描', async () => {
			jest.useFakeTimers()

			await scanner.startScan()
			await scanner.stopScan()

			expect(bluetooth.stopScan).toHaveBeenCalled()
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('停止扫描')
			)
		})

		it('应该清除超时定时器', async () => {
			jest.useFakeTimers()

			await scanner.startScan()
			await scanner.stopScan()
			jest.advanceTimersByTime(config.scanTimeout)

			// 不应该调用超时回调
			expect(logger.info).not.toHaveBeenCalledWith(
				expect.stringContaining('扫描超时')
			)
		})

		it('应该清空已发现设备列表', async () => {
			await scanner.addDiscoveredDevice({
				deviceName: 'TestDevice',
				deviceId: '123'
			})

			await scanner.stopScan()

			expect(scanner.getDiscoveredDevices()).toEqual([])
		})
	})

	describe('addDiscoveredDevice', () => {
		it('应该添加新发现的设备', () => {
			const device = { deviceName: 'TestDevice', deviceId: '123' }

			const added = scanner.addDiscoveredDevice(device)

			expect(added).toBe(true)
			expect(scanner.getDiscoveredDevices()).toEqual([device])
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('发现新设备'),
				expect.objectContaining({
					deviceName: 'TestDevice'
				})
			)
		})

		it('不应该添加重复的设备', () => {
			const device = { deviceName: 'TestDevice', deviceId: '123' }

			scanner.addDiscoveredDevice(device)
			const addedAgain = scanner.addDiscoveredDevice(device)

			expect(addedAgain).toBe(false)
			expect(scanner.getDiscoveredDevices().length).toBe(1)
		})

		it('应该通过 deviceName + deviceId 组合判断重复', () => {
			scanner.addDiscoveredDevice({ deviceName: 'Device1', deviceId: '123' })
			scanner.addDiscoveredDevice({ deviceName: 'Device1', deviceId: '456' })

			expect(scanner.getDiscoveredDevices().length).toBe(2)
		})
	})

	describe('getDebugInfo', () => {
		it('应该返回扫描器调试信息', () => {
			const debugInfo = scanner.getDebugInfo()

			expect(debugInfo).toHaveProperty('isScanning')
			expect(debugInfo).toHaveProperty('discoveredCount')
			expect(debugInfo).toHaveProperty('devices')
		})
	})
})

// ========== 连接器测试 ==========

describe('DeviceConnector', () => {
	let connector: any
	let bluetooth: any
	let stateMachine: any
	let logger: any
	let metrics: any
	let config: any

	beforeEach(() => {
		jest.useFakeTimers()

		bluetooth = createMockBluetooth()
		logger = createMockLogger()
		metrics = createMockMetrics()

		stateMachine = {
			getState: jest.fn().mockReturnValue(AutoConnectState.IDLE),
			startConnecting: jest.fn()
		}

		config = { connectTimeout: 5000 }
		connector = new DeviceConnector(bluetooth, stateMachine, logger, config, metrics)
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	describe('connect', () => {
		it('应该成功连接设备', async () => {
			bluetooth.connect.mockResolvedValue(true)

			const result = await connector.connect('TestDevice', '123')

			expect(result).toBe(true)
			expect(bluetooth.connect).toHaveBeenCalledWith('123')
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('开始连接'),
				{ deviceName: 'TestDevice', deviceId: '123' }
			)
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('连接成功')
			)
			expect(metrics.recordSuccess).toHaveBeenCalled()
			expect(stateMachine.startConnecting).toHaveBeenCalled()
		})

		it('连接失败时应该返回 false', async () => {
			bluetooth.connect.mockRejectedValue(new Error('Connection failed'))

			const result = await connector.connect('TestDevice', '123')

			expect(result).toBe(false)
			expect(logger.error).toHaveBeenCalledWith(
				expect.stringContaining('连接失败')
			)
			expect(metrics.recordFailure).toHaveBeenCalledWith('Connection failed')
		})

		it('连接超时时应该返回 false', async () => {
			bluetooth.connect.mockImplementation(
				() => new Promise(() => {}) // 永不 resolve
			)

			const connectPromise = connector.connect('TestDevice', '123')

			jest.advanceTimersByTime(config.connectTimeout)

			const result = await connectPromise

			expect(result).toBe(false)
			expect(metrics.recordFailure).toHaveBeenCalled()
		})

		it('同一设备同时连接时应该拒绝', async () => {
			bluetooth.connect.mockImplementation(
				() => new Promise(resolve => setTimeout(() => resolve(true), 1000))
			)

			// 第一个连接请求
			const promise1 = connector.connect('TestDevice', '123')

			// 第二个连接请求（同一设备）
			const result2 = await connector.connect('TestDevice', '123')

			expect(result2).toBe(false)
			expect(logger.warn).toHaveBeenCalledWith(
				expect.stringContaining('设备正在连接中')
			)

			// 清理
			await promise1
		})
	})
})

// ========== 控制器集成测试 ==========

describe('AutoConnectController 集成测试', () => {
	let controller: any
	let mockBluetooth: any
	let mockLogger: any
	let mockEventBus: any
	let mockDeviceRepo: any
	let originalSetInterval: any
	let originalClearInterval: any
	let originalSetTimeout: any
	let originalClearTimeout: any

	beforeEach(() => {
		jest.useFakeTimers()

		// Mock 所有依赖
		mockBluetooth = createMockBluetooth()
		mockLogger = createMockLogger()
		mockEventBus = createMockEventBus()
		mockDeviceRepo = createMockDeviceRepo()

		// 保存原始定时器函数
		originalSetInterval = global.setInterval
		originalClearInterval = global.clearInterval
		originalSetTimeout = global.setTimeout
		originalClearTimeout = global.clearTimeout

		// Mock 定时器
		global.setInterval = jest.fn(((callback: any, interval: any) => {
			const timerId = Math.random()
			// 立即执行一次回调，然后可以手动控制后续执行
			try { callback() } catch (_) {}
			return timerId
		}) as any)
		global.clearInterval = jest.fn()
		global.setTimeout = jest.fn(((callback: any, delay: any) => {
			const timerId = Math.random()
			return timerId
		}) as any)
		global.clearTimeout = jest.fn()
	})

	afterEach(() => {
		jest.useRealTimers()

		// 恢复原始定时器函数
		global.setInterval = originalSetInterval
		global.clearInterval = originalClearInterval
		global.setTimeout = originalSetTimeout
		global.clearTimeout = originalClearTimeout
	})

	describe('启动和停止', () => {
		it('应该正确启动自动连接', () => {
			controller = AutoConnectFactory.createController({
				interval: 5000
			})

			controller.start()

			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.stringContaining('启动自动连接')
			)
		})

		it('应该正确停止自动连接', () => {
			controller = AutoConnectFactory.createController()
			controller.start()
			controller.stop()

			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.stringContaining('停止自动连接')
			)
		})
	})

	describe('设备发现处理', () => {
		it('应该在发现目标设备时触发连接', async () => {
			// 设置设备仓库返回测试设备
			mockDeviceRepo.getMyDevices.mockReturnValue([
				{ deviceId: '123', deviceName: 'TestDevice' }
			])

			controller = AutoConnectFactory.createController()
			controller.start()

			// 模拟设备发现事件
			const findDeviceHandler = mockEventBus.on.mock.calls.find(
				call => call[0] === 'blue'
			)?.[1]

			expect(findDeviceHandler).toBeDefined()

			// 触发设备发现事件
			if (findDeviceHandler) {
				await findDeviceHandler({
					type: 'findDevice',
					curd: 'success',
					data: ['TestDevice', '123']
				})

				// 验证连接被触发
				expect(mockLogger.info).toHaveBeenCalledWith(
					expect.stringContaining('发现目标设备')
				)
			}
		})

		it('应该在禁用状态下忽略设备发现', async () => {
			controller = AutoConnectFactory.createController()
			controller.stop() // 禁用自动连接

			const findDeviceHandler = mockEventBus.on.mock.calls.find(
				call => call[0] === 'blue'
			)?.[1]

			if (findDeviceHandler) {
				await findDeviceHandler({
					type: 'findDevice',
					curd: 'success',
					data: ['TestDevice', '123']
				})

				// 不应该尝试连接
				expect(mockLogger.info).not.toHaveBeenCalledWith(
					expect.stringContaining('发现目标设备')
				)
			}
		})
	})

	describe('抑制期', () => {
		it('应该在抑制期内忽略设备发现', async () => {
			controller = AutoConnectFactory.createController()
			controller.start()
			controller.suppress(60000) // 抑制 60 秒

			const findDeviceHandler = mockEventBus.on.mock.calls.find(
				call => call[0] === 'blue'
			)?.[1]

			if (findDeviceHandler) {
				await findDeviceHandler({
					type: 'findDevice',
					curd: 'success',
					data: ['TestDevice', '123']
				})

				// 不应该尝试连接
				expect(mockLogger.info).not.toHaveBeenCalledWith(
					expect.stringContaining('发现目标设备')
				)
			}
		})
	})

	describe('getDebugInfo', () => {
		it('应该返回完整的调试信息', () => {
			controller = AutoConnectFactory.createController()
			controller.start()

			const debugInfo = controller.getDebugInfo()

			expect(debugInfo).toHaveProperty('stateMachine')
			expect(debugInfo).toHaveProperty('scanner')
			expect(debugInfo).toHaveProperty('connector')
			expect(debugInfo).toHaveProperty('executionLock')
			expect(debugInfo).toHaveProperty('timerRunning')
		})
	})
})

// ========== 工厂测试 ==========

describe('AutoConnectFactory', () => {
	describe('createController', () => {
		it('应该使用默认配置创建控制器', () => {
			const controller = AutoConnectFactory.createController()

			expect(controller).toBeDefined()
			expect(controller.getDebugInfo()).toBeDefined()
		})

		it('应该使用自定义配置创建控制器', () => {
			const controller = AutoConnectFactory.createController({
				interval: 10000,
				scanTimeout: 20000
			})

			expect(controller).toBeDefined()
		})
	})
})
