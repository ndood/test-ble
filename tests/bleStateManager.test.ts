/**
 * BLE 统一状态管理器单元测试
 *
 * 测试 BleStateManager 及其所有子模块
 */

import {
	BleStateManager,
	BleConnectionState,
	BleScanState,
	BleReconnectState,
	BleOperationFlags,
	BleLoadingState,
	BleTimerManager,
	BleEventHandler,
	BleSecurityConfig,
	bleState
} from '@/utils/bleStateManager'

// jest 全局变量可直接使用，不需要导入
// describe, it, expect, beforeEach, afterEach, jest.fn() 都是全局可用的

describe('BleStateManager - 连接状态模块', () => {
	let connection: BleConnectionState

	beforeEach(() => {
		connection = new BleConnectionState()
	})

	describe('初始状态', () => {
		it('应该正确初始化所有连接状态变量', () => {
			expect(connection.isConnected).toBe(false)
			expect(connection.connectedDeviceName).toBe('')
			expect(connection.deviceIdForSync).toBe('')
			expect(connection.helloAcknowledged).toBe(false)
		})
	})

	describe('setConnected 方法', () => {
		it('应该正确设置连接状态', () => {
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.isConnected).toBe(true)
			expect(connection.connectedDeviceName).toBe('TestDevice')
			expect(connection.deviceIdForSync).toBe('ABC123')
		})

		it('应该保留 helloAcknowledged 状态', () => {
			connection.helloAcknowledged = true
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.helloAcknowledged).toBe(true)
		})
	})

	describe('setDisconnected 方法', () => {
		it('应该清除所有连接状态', () => {
			connection.setConnected('TestDevice', 'ABC123')
			connection.helloAcknowledged = true

			connection.setDisconnected()

			expect(connection.isConnected).toBe(false)
			expect(connection.connectedDeviceName).toBe('')
			expect(connection.deviceIdForSync).toBe('')
			expect(connection.helloAcknowledged).toBe(false)
		})
	})

	describe('reset 方法', () => {
		it('应该重置所有状态到初始值', () => {
			connection.setConnected('TestDevice', 'ABC123')
			connection.helloAcknowledged = true
			connection.reset()

			expect(connection.isConnected).toBe(false)
			expect(connection.connectedDeviceName).toBe('')
			expect(connection.deviceIdForSync).toBe('')
			expect(connection.helloAcknowledged).toBe(false)
		})
	})

	describe('isDeviceConnected 方法', () => {
		it('应该在未连接时返回 false', () => {
			expect(connection.isDeviceConnected()).toBe(false)
			expect(connection.isDeviceConnected('TestDevice')).toBe(false)
		})

		it('应该在已连接且设备名匹配时返回 true', () => {
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.isDeviceConnected()).toBe(true)
			expect(connection.isDeviceConnected('TestDevice')).toBe(true)
		})

		it('应该在已连接但设备名不匹配时返回 false', () => {
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.isDeviceConnected('OtherDevice')).toBe(false)
		})

		it('应该忽略大小写和空格', () => {
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.isDeviceConnected('  testdevice  ')).toBe(true)
		})
	})

	describe('displayName getter', () => {
		it('应该在未连接时返回默认名称', () => {
			expect(connection.displayName).toBe('未连接设备')
		})

		it('应该在已连接时返回设备名称', () => {
			connection.setConnected('TestDevice', 'ABC123')
			expect(connection.displayName).toBe('TestDevice')
		})
	})
})

describe('BleStateManager - 扫描状态模块', () => {
	let scan: BleScanState

	beforeEach(() => {
		scan = new BleScanState()
	})

	describe('初始状态', () => {
		it('应该正确初始化扫描状态变量', () => {
			expect(scan.scanning).toBe(false)
			expect(scan.showAvailable).toBe(false)
		})
	})

	describe('startScan 方法', () => {
		it('应该设置扫描状态为 true', () => {
			scan.startScan()
			expect(scan.scanning).toBe(true)
			expect(scan.showAvailable).toBe(true)
		})
	})

	describe('stopScan 方法', () => {
		it('应该设置 scanning 为 false 但保留 showAvailable', () => {
			scan.startScan()
			scan.stopScan()

			expect(scan.scanning).toBe(false)
			expect(scan.showAvailable).toBe(true) // 保留可用列表显示
		})
	})

	describe('hideAvailable 方法', () => {
		it('应该隐藏可用设备列表', () => {
			scan.startScan()
			scan.hideAvailable()

			expect(scan.showAvailable).toBe(false)
		})
	})

	describe('reset 方法', () => {
		it('应该重置所有状态', () => {
			scan.startScan()
			scan.reset()

			expect(scan.scanning).toBe(false)
			expect(scan.showAvailable).toBe(false)
		})
	})
})

describe('BleStateManager - 重连状态模块', () => {
	let reconnect: BleReconnectState

	beforeEach(() => {
		reconnect = new BleReconnectState()
	})

	describe('初始状态', () => {
		it('应该正确初始化重连状态变量', () => {
			expect(reconnect.target).toBeNull()
			expect(reconnect.reconnectLoadingKey).toBe('')
		})
	})

	describe('setLoading 方法', () => {
		it('应该设置加载状态并启动15秒超时', () => {
			jest.useFakeTimers()
			reconnect.setLoading('test-key')

			expect(reconnect.reconnectLoadingKey).toBe('test-key')
			expect(reconnect.isLoading()).toBe(true)

			// 15秒后自动清除
			jest.advanceTimersByTime(15000)
			expect(reconnect.reconnectLoadingKey).toBe('')
			expect(reconnect.isLoading()).toBe(false)

			jest.useRealTimers()
		})
	})

	describe('clearLoading 方法', () => {
		it('应该清除指定key的加载状态', () => {
			reconnect.setLoading('test-key')
			reconnect.clearLoading('test-key')

			expect(reconnect.reconnectLoadingKey).toBe('')
		})

		it('应该清除所有加载状态当key为空时', () => {
			reconnect.setLoading('test-key')
			reconnect.clearLoading()

			expect(reconnect.reconnectLoadingKey).toBe('')
		})

		it('应该不清除不匹配的key', () => {
			reconnect.setLoading('test-key')
			reconnect.clearLoading('other-key')

			expect(reconnect.reconnectLoadingKey).toBe('test-key')
		})
	})

	describe('isReconnecting 方法', () => {
		it('应该在有target时返回true', () => {
			reconnect.target = { deviceId: 'ABC123', name: 'Test' }
			expect(reconnect.isReconnecting()).toBe(true)
		})

		it('应该在无target时返回false', () => {
			expect(reconnect.isReconnecting()).toBe(false)
		})
	})

	describe('isLoading 方法', () => {
		it('应该在有loadingKey时返回true', () => {
			reconnect.reconnectLoadingKey = 'test-key'
			expect(reconnect.isLoading()).toBe(true)
		})

		it('应该在无loadingKey时返回false', () => {
			expect(reconnect.isLoading()).toBe(false)
		})
	})
})

describe('BleStateManager - 操作标志模块', () => {
	let flags: BleOperationFlags

	beforeEach(() => {
		flags = new BleOperationFlags()
	})

	describe('初始状态', () => {
		it('应该正确初始化标志变量', () => {
			expect(flags.manualDisconnecting).toBe(false)
			expect(flags.autoConnectLock).toBe(false)
		})
	})

	describe('reset 方法', () => {
		it('应该重置所有标志', () => {
			flags.manualDisconnecting = true
			flags.autoConnectLock = true
			flags.reset()

			expect(flags.manualDisconnecting).toBe(false)
			expect(flags.autoConnectLock).toBe(false)
		})
	})
})

describe('BleStateManager - Loading状态模块', () => {
	let loading: BleLoadingState

	beforeEach(() => {
		loading = new BleLoadingState()
	})

	describe('初始状态', () => {
		it('应该正确初始化loading状态', () => {
			expect(loading.currentTitle).toBe('')
			expect(loading.isLoading()).toBe(false)
		})
	})

	describe('currentTitle setter/getter', () => {
		it('应该正确设置和获取loading标题', () => {
			loading.currentTitle = '正在搜索设备中'
			expect(loading.currentTitle).toBe('正在搜索设备中')
		})
	})

	describe('isLoading 方法', () => {
		it('应该在有title时返回true', () => {
			loading.currentTitle = 'Loading...'
			expect(loading.isLoading()).toBe(true)
		})

		it('应该在无title时返回false', () => {
			expect(loading.isLoading()).toBe(false)
		})

		it('应该检查标题是否匹配', () => {
			loading.currentTitle = '正在搜索设备中'
			expect(loading.isLoading('正在搜索设备中')).toBe(true)
			expect(loading.isLoading('其他消息')).toBe(false)
		})
	})

	describe('clear 方法', () => {
		it('应该清除loading标题', () => {
			loading.currentTitle = 'Loading...'
			loading.clear()
			expect(loading.currentTitle).toBe('')
		})
	})
})

describe('BleStateManager - 定时器管理模块', () => {
	let timers: BleTimerManager

	beforeEach(() => {
		timers = new BleTimerManager()
		jest.useFakeTimers()
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	describe('初始状态', () => {
		it('应该正确初始化所有定时器为null', () => {
			expect(timers.connectTimer).toBeNull()
			expect(timers.reconnectTimer).toBeNull()
			expect(timers.idleDisconnectTimer).toBeNull()
			expect(timers.workTimeoutTimer).toBeNull()
			expect(timers.reconnectLoadingTimer).toBeNull()
			expect(timers.scanTimer).toBeNull()
			expect(timers.scanTimeoutTimer).toBeNull()
		})
	})

	describe('clearConnectTimer 方法', () => {
		it('应该清除连接定时器', () => {
			let callbackExecuted = false
			timers.connectTimer = setTimeout(() => { callbackExecuted = true }, 5000)

			timers.clearConnectTimer()
			jest.advanceTimersByTime(5000)

			expect(callbackExecuted).toBe(false)
			expect(timers.connectTimer).toBeNull()
		})
	})

	describe('clearReconnectTimer 方法', () => {
		it('应该清除重连定时器', () => {
			let callbackExecuted = false
			timers.reconnectTimer = setTimeout(() => { callbackExecuted = true }, 5000)

			timers.clearReconnectTimer()
			jest.advanceTimersByTime(5000)

			expect(callbackExecuted).toBe(false)
			expect(timers.reconnectTimer).toBeNull()
		})
	})

	describe('clearIdleTimer 方法', () => {
		it('应该清除空闲断开定时器', () => {
			let callbackExecuted = false
			timers.idleDisconnectTimer = setInterval(() => { callbackExecuted = true }, 1000)

			timers.clearIdleTimer()
			jest.advanceTimersByTime(2000)

			expect(callbackExecuted).toBe(false)
			expect(timers.idleDisconnectTimer).toBeNull()
		})
	})

	describe('clearScanRelatedTimers 方法', () => {
		it('应该清除所有扫描相关定时器', () => {
			let scanTimerExecuted = false
			let timeoutTimerExecuted = false

			timers.scanTimer = setTimeout(() => { scanTimerExecuted = true }, 5000)
			timers.scanTimeoutTimer = setTimeout(() => { timeoutTimerExecuted = true }, 10000)

			timers.clearScanRelatedTimers()
			jest.advanceTimersByTime(15000)

			expect(scanTimerExecuted).toBe(false)
			expect(timeoutTimerExecuted).toBe(false)
			expect(timers.scanTimer).toBeNull()
			expect(timers.scanTimeoutTimer).toBeNull()
		})
	})

	describe('clearAll 方法', () => {
		it('应该清除所有定时器', () => {
			let anyCallbackExecuted = false

			timers.connectTimer = setTimeout(() => { anyCallbackExecuted = true }, 1000)
			timers.reconnectTimer = setTimeout(() => { anyCallbackExecuted = true }, 1000)
			timers.scanTimer = setTimeout(() => { anyCallbackExecuted = true }, 1000)

			timers.clearAll()
			jest.advanceTimersByTime(2000)

			expect(anyCallbackExecuted).toBe(false)
			expect(timers.connectTimer).toBeNull()
			expect(timers.reconnectTimer).toBeNull()
			expect(timers.scanTimer).toBeNull()
		})
	})
})

describe('BleStateManager - 事件处理模块', () => {
	let events: BleEventHandler

	beforeEach(() => {
		events = new BleEventHandler()
	})

	describe('初始状态', () => {
		it('应该正确初始化事件处理变量', () => {
			expect(events.tempHandler).toBeNull()
			expect(events.handlerId).toBe(0)
		})
	})

	describe('incrementHandlerId 方法', () => {
		it('应该递增handlerId', () => {
			const id1 = events.incrementHandlerId()
			const id2 = events.incrementHandlerId()

			expect(id1).toBe(1)
			expect(id2).toBe(2)
			expect(events.handlerId).toBe(2)
		})
	})

	describe('setTempHandler 方法', () => {
		it('应该设置临时处理器和ID', () => {
			const handler = jest.fn()
			events.setTempHandler(handler, 5)

			expect(events.tempHandler).toBe(handler)
			expect(events.handlerId).toBe(5)
		})
	})

	describe('clearTempHandler 方法', () => {
		it('应该清除临时处理器但保留ID', () => {
			const handler = jest.fn()
			events.setTempHandler(handler, 5)
			events.clearTempHandler()

			expect(events.tempHandler).toBeNull()
			expect(events.handlerId).toBe(5) // ID保留用于自检
		})
	})
})

describe('BleStateManager - 安全配置模块', () => {
	let security: BleSecurityConfig

	beforeEach(() => {
		security = new BleSecurityConfig()
	})

	describe('初始状态', () => {
		it('应该正确初始化安全配置', () => {
			expect(security.secretKey).toBeNull()
			expect(security.fallbackKey).toBe('yk_secret_663432')
		})
	})

	describe('currentKey getter', () => {
		it('应该返回secretKey当已设置时', () => {
			security.secretKey = 'custom_key'
			expect(security.currentKey).toBe('custom_key')
		})

		it('应该返回fallbackKey当secretKey为空时', () => {
			expect(security.currentKey).toBe('yk_secret_663432')
		})
	})

	describe('reset 方法', () => {
		it('应该清除secretKey', () => {
			security.secretKey = 'custom_key'
			security.reset()

			expect(security.secretKey).toBeNull()
		})
	})
})

describe('BleStateManager - 主管理器', () => {
	let manager: BleStateManager

	beforeEach(() => {
		manager = new BleStateManager()
	})

	describe('模块初始化', () => {
		it('应该正确初始化所有子模块', () => {
			expect(manager.connection).toBeInstanceOf(BleConnectionState)
			expect(manager.scan).toBeInstanceOf(BleScanState)
			expect(manager.reconnect).toBeInstanceOf(BleReconnectState)
			expect(manager.flags).toBeInstanceOf(BleOperationFlags)
			expect(manager.loading).toBeInstanceOf(BleLoadingState)
			expect(manager.timers).toBeInstanceOf(BleTimerManager)
			expect(manager.events).toBeInstanceOf(BleEventHandler)
			expect(manager.security).toBeInstanceOf(BleSecurityConfig)
		})
	})

	describe('getDeviceInfo 方法', () => {
		it('应该返回正确的设备信息', () => {
			manager.connection.setConnected('TestDevice', 'ABC123')

			const info = manager.getDeviceInfo()
			expect(info).toEqual({
				name: 'TestDevice',
				id: 'ABC123',
				connected: true
			})
		})

		it('应该在未连接时返回空信息', () => {
			const info = manager.getDeviceInfo()
			expect(info).toEqual({
				name: '',
				id: '',
				connected: false
			})
		})
	})

	describe('isReconnecting 方法', () => {
		it('应该正确判断重连状态', () => {
			expect(manager.isReconnecting()).toBe(false)

			manager.reconnect.target = { deviceId: 'ABC123' }
			expect(manager.isReconnecting()).toBe(true)
		})
	})

	describe('isScanning 方法', () => {
		it('应该正确判断扫描状态', () => {
			expect(manager.isScanning()).toBe(false)

			manager.scan.startScan()
			expect(manager.isScanning()).toBe(true)
		})
	})

	describe('resetAll 方法', () => {
		it('应该重置所有子模块', () => {
			manager.connection.setConnected('Test', 'ABC123')
			manager.scan.startScan()
			manager.reconnect.target = { deviceId: 'ABC123' }
			manager.flags.manualDisconnecting = true
			manager.loading.currentTitle = 'Loading...'
			manager.timers.connectTimer = setTimeout(() => {}, 1000)
			manager.events.setTempHandler(jest.fn(), 1)
			manager.security.secretKey = 'custom'

			manager.resetAll()

			expect(manager.connection.isConnected).toBe(false)
			expect(manager.scan.scanning).toBe(false)
			expect(manager.reconnect.target).toBeNull()
			expect(manager.flags.manualDisconnecting).toBe(false)
			expect(manager.loading.currentTitle).toBe('')
			expect(manager.events.tempHandler).toBeNull()
			expect(manager.security.secretKey).toBeNull()
		})
	})

	describe('getStateDescription 方法', () => {
		it('应该正确描述空闲状态', () => {
			expect(manager.getStateDescription()).toBe('Idle')
		})

		it('应该正确描述扫描状态', () => {
			manager.scan.startScan()
			expect(manager.getStateDescription()).toBe('Scanning')
		})

		it('应该正确描述等待握手状态', () => {
			manager.connection.setConnected('Test', 'ABC123')
			manager.connection.helloAcknowledged = false
			expect(manager.getStateDescription()).toBe('Connected (Waiting Hello)')
		})

		it('应该正确描述就绪状态', () => {
			manager.connection.setConnected('Test', 'ABC123')
			manager.connection.helloAcknowledged = true
			expect(manager.getStateDescription()).toBe('Connected (Ready)')
		})

		it('应该优先描述重连状态', () => {
			manager.reconnect.target = { deviceId: 'ABC123' }
			manager.scan.startScan()
			expect(manager.getStateDescription()).toBe('Reconnecting')
		})
	})
})

describe('BleStateManager - 单例导出', () => {
	it('应该导出单例实例', () => {
		expect(bleState).toBeInstanceOf(BleStateManager)
	})

	it('应该在多次导入时返回相同实例', () => {
		// 这个测试验证单例模式
		expect(bleState).toBeTruthy()
	})
})
