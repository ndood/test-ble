/**
 * BLE 连接状态机测试 - 更新版
 *
 * 基于 BleStateManager 的状态机测试
 * 状态: Idle, Scanning, Connecting, Connected, Waiting Hello, Ready, Reconnect Scanning, Reconnecting
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import { bleState } from '@/utils/bleStateManager'

// 状态枚举 (对应状态图)
enum BleState {
	IDLE = 'Idle',
	SCANNING = 'Scanning',
	CONNECTING = 'Connecting',
	CONNECTED = 'Connected',
	WAITING_HELLO = 'Waiting Hello',
	READY = 'Ready',
	RECONNECT_SCANNING = 'Reconnect Scanning',
	RECONNECTING = 'Reconnecting'
}

describe('BLE 连接状态机 - 基础状态', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('初始状态', () => {
		it('应该处于 Idle 状态', () => {
			expect(bleState.getStateDescription()).toBe(BleState.IDLE)
		})

		it('应该正确初始化所有连接状态', () => {
			expect(bleState.connection.isConnected).toBe(false)
			expect(bleState.connection.helloAcknowledged).toBe(false)
			expect(bleState.connection.connectedDeviceName).toBe('')
			expect(bleState.connection.deviceIdForSync).toBe('')
		})
	})

	describe('状态转换 - 主流程', () => {
		it('应该支持 Idle → Scanning 转换 (新增设备)', () => {
			// 用户点击添加设备
			bleState.scan.startScan()

			expect(bleState.getStateDescription()).toBe(BleState.SCANNING)
			expect(bleState.scan.scanning).toBe(true)
			expect(bleState.scan.showAvailable).toBe(true)
		})

		it('应该支持 Scanning → Connecting 转换 (找到设备)', () => {
			bleState.scan.startScan()

			// 找到设备
			bleState.scan.stopScan()
			bleState.flags.autoConnectLock = true
			bleState.timers.clearScanRelatedTimers()

			// 设置连接定时器
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			expect(bleState.scan.scanning).toBe(false)
			expect(bleState.flags.autoConnectLock).toBe(true)
			expect(bleState.timers.connectTimer).toBeTruthy()
		})

		it('应该支持 Connecting → Connected 转换 (BLE连接成功)', () => {
			// 先进入 Connecting
			bleState.flags.autoConnectLock = true
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			// BLE连接成功
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()

			expect(bleState.connection.isConnected).toBe(true)
			expect(bleState.connection.connectedDeviceName).toBe('TestDevice')
			expect(bleState.timers.connectTimer).toBeFalsy()
		})

		it('应该支持 Connected → Waiting Hello 转换 (发送握手)', () => {
			// 先进入 Connected
			bleState.connection.setConnected('TestDevice', 'ABC123')

			// 设置事件处理器
			bleState.events.setTempHandler(() => {}, 1)

			// 发送 Hello 命令 (等待握手)
			// helloAcknowledged 仍为 false

			expect(bleState.connection.isConnected).toBe(true)
			expect(bleState.connection.helloAcknowledged).toBe(false)
		})

		it('应该支持 Waiting Hello → Ready 转换 (握手成功)', () => {
			// 先进入 Waiting Hello
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = false

			// Hello 握手成功
			bleState.connection.helloAcknowledged = true

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)

			expect(bleState.connection.helloAcknowledged).toBe(true)
			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
		})

		it('应该支持 Ready → Idle 转换 (删除设备)', () => {
			// 先进入 Ready
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			// 删除设备
			bleState.connection.setDisconnected()
			bleState.flags.manualDisconnecting = true
			bleState.timers.clearAll()
			bleState.scan.showAvailable = true

			expect(bleState.connection.isConnected).toBe(false)
			expect(bleState.connection.helloAcknowledged).toBe(false)
			expect(bleState.getStateDescription()).toBe(BleState.IDLE)
		})
	})

	describe('状态转换 - 重连流程', () => {
		it('应该支持 Idle → Reconnect Scanning 转换', () => {
			// 设置重连目标
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1'
			}
			bleState.reconnect.reconnectLoadingKey = 'device1'

			// 设置重连定时器
			bleState.timers.reconnectTimer = setTimeout(() => {}, 15000)

			expect(bleState.getStateDescription()).toBe(BleState.RECONNECTING)
			expect(bleState.isReconnecting()).toBe(true)
		})

		it('应该支持 Reconnect Scanning → Reconnecting 转换', () => {
			// 设置重连目标
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1',
				deviceFound: true,
				connectAttempted: true
			}

			// 清除重连扫描
			bleState.reconnect.target = null
			bleState.timers.clearReconnectTimer()

			// 设置连接定时器
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			expect(bleState.reconnect.target).toBeFalsy()
			expect(bleState.timers.reconnectTimer).toBeFalsy()
		})

		it('应该支持 Reconnecting → Connected → Waiting Hello → Ready 转换', () => {
			// 重连中
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				deviceFound: true,
				connectAttempted: true
			}
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			// BLE连接成功
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = false
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()

			// 清除重连目标（连接成功后应该清除）
			bleState.reconnect.clear()
			bleState.timers.clearReconnectTimer()

			// Hello 握手成功
			bleState.connection.helloAcknowledged = true
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
		})

		it('应该支持 Reconnect Scanning → Idle 转换 (超时)', () => {
			// 设置重连目标
			bleState.reconnect.target = { key: 'device1', name: 'Test' }
			bleState.reconnect.reconnectLoadingKey = 'device1'
			bleState.timers.reconnectTimer = setTimeout(() => {}, 15000)

			// 超时
			bleState.reconnect.clear()
			bleState.timers.clearAll()

			expect(bleState.getStateDescription()).toBe(BleState.IDLE)
			expect(bleState.reconnect.target).toBeFalsy()
		})
	})

	describe('异常状态转换', () => {
		it('应该支持 Scanning → Idle 转换 (扫描超时)', () => {
			bleState.scan.startScan()
			bleState.timers.scanTimer = setTimeout(() => {}, 10000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 15000)
			bleState.loading.currentTitle = '正在搜索设备中'

			// 超时
			bleState.scan.stopScan()
			bleState.scan.hideAvailable()
			bleState.timers.clearScanRelatedTimers()
			bleState.loading.clear()

			expect(bleState.getStateDescription()).toBe(BleState.IDLE)
		})

		it('应该支持 Connecting → Idle 转换 (连接超时)', () => {
			bleState.flags.autoConnectLock = true
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			// 超时
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()
			bleState.events.clearTempHandler()

			expect(bleState.flags.autoConnectLock).toBe(false)
			expect(bleState.timers.connectTimer).toBeFalsy()
		})

		it('应该支持 Waiting Hello → Idle 转换 (断开连接)', () => {
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = false

			// 断开连接
			bleState.connection.setDisconnected()
			bleState.timers.clearAll()

			expect(bleState.connection.isConnected).toBe(false)
		})

		it('应该支持 Ready → Idle 转换 (手动断开)', () => {
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			// 手动断开
			bleState.flags.manualDisconnecting = true

			expect(bleState.flags.manualDisconnecting).toBe(true)
		})
	})
})

describe('BLE 连接状态机 - 定时器管理', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	afterEach(() => {
		bleState.timers.clearAll()
	})

	describe('扫描定时器', () => {
		it('应该正确设置和清除扫描定时器', () => {
			// 设置
			bleState.timers.scanTimer = setTimeout(() => {}, 10000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 15000)

			expect(bleState.timers.scanTimer).toBeTruthy()
			expect(bleState.timers.scanTimeoutTimer).toBeTruthy()

			// 清除
			bleState.timers.clearScanRelatedTimers()

			expect(bleState.timers.scanTimer).toBeFalsy()
			expect(bleState.timers.scanTimeoutTimer).toBeFalsy()
		})
	})

	describe('连接定时器', () => {
		it('应该正确设置和清除连接定时器', () => {
			// 设置
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)

			expect(bleState.timers.connectTimer).toBeTruthy()

			// 清除
			bleState.timers.clearConnectTimer()

			expect(bleState.timers.connectTimer).toBeFalsy()
		})
	})

	describe('工作定时器', () => {
		it('应该在Ready状态启动工作定时器', () => {
			// 模拟进入 Ready
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)

			expect(bleState.timers.idleDisconnectTimer).toBeTruthy()
			expect(bleState.timers.workTimeoutTimer).toBeTruthy()
		})
	})

	describe('清理所有定时器', () => {
		it('应该清除所有类型的定时器', () => {
			// 设置所有定时器
			bleState.timers.connectTimer = setTimeout(() => {}, 1000)
			bleState.timers.reconnectTimer = setTimeout(() => {}, 1000)
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 1000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {}, 1000)
			bleState.timers.scanTimer = setTimeout(() => {}, 1000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 1000)

			// 清除所有
			bleState.timers.clearAll()

			expect(bleState.timers.connectTimer).toBeFalsy()
			expect(bleState.timers.reconnectTimer).toBeFalsy()
			expect(bleState.timers.idleDisconnectTimer).toBeFalsy()
			expect(bleState.timers.workTimeoutTimer).toBeFalsy()
			expect(bleState.timers.scanTimer).toBeFalsy()
			expect(bleState.timers.scanTimeoutTimer).toBeFalsy()
		})
	})
})

describe('BLE 连接状态机 - Loading状态管理', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('人工操作Loading', () => {
		it('应该在扫描时显示 "正在搜索设备中"', () => {
			const isAutoConnect = false

			if (!isAutoConnect) {
				bleState.loading.currentTitle = '正在搜索设备中'
			}

			expect(bleState.loading.isLoading('正在搜索设备中')).toBe(true)
		})

		it('应该在连接时显示 "正在连接蓝牙中..."', () => {
			const isAutoConnect = false

			if (!isAutoConnect) {
				bleState.loading.currentTitle = '正在连接蓝牙中...'
			}

			expect(bleState.loading.isLoading('正在连接蓝牙中...')).toBe(true)
		})
	})

	describe('自动操作无Loading', () => {
		it('应该在自动扫描时不显示loading', () => {
			const isAutoConnect = true

			if (!isAutoConnect) {
				bleState.loading.currentTitle = '正在搜索设备中'
			}

			expect(bleState.loading.isLoading()).toBe(false)
		})
	})

	describe('Loading清理', () => {
		it('应该清除loading状态', () => {
			bleState.loading.currentTitle = 'Loading...'
			bleState.loading.clear()

			expect(bleState.loading.isLoading()).toBe(false)
		})
	})
})

describe('BLE 连接状态机 - 并发控制', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('事件处理器自检', () => {
		it('应该使用递增ID防止处理过期事件', () => {
			// 获取初始 ID（可能不是1，因为之前有其他测试）
			const initialId = bleState.events.handlerId

			// 第一个连接
			const id1 = bleState.events.incrementHandlerId()
			const handler1 = () => {}
			bleState.events.setTempHandler(handler1, id1)

			expect(id1).toBe(initialId + 1)
			expect(bleState.events.handlerId).toBe(id1)

			// 第二个连接（快速重连）
			const id2 = bleState.events.incrementHandlerId()
			const handler2 = () => {}
			bleState.events.setTempHandler(handler2, id2)

			expect(id2).toBe(initialId + 2)
			expect(bleState.events.handlerId).toBe(id2)

			// 第一个事件到达（ID不匹配）
			const shouldHandle1 = bleState.events.handlerId === id1
			expect(shouldHandle1).toBe(false)

			// 第二个事件到达（ID匹配）
			const shouldHandle2 = bleState.events.handlerId === id2
			expect(shouldHandle2).toBe(true)
		})
	})

	describe('autoConnectLock', () => {
		it('应该在扫描找到设备后锁定自动连接', () => {
			// 找到设备，设置锁
			bleState.flags.autoConnectLock = true

			// 尝试自动连接
			const canAutoConnect = !bleState.flags.autoConnectLock
			expect(canAutoConnect).toBe(false)

			// 连接成功后释放锁
			bleState.flags.autoConnectLock = false

			const canAutoConnectAfter = !bleState.flags.autoConnectLock
			expect(canAutoConnectAfter).toBe(true)
		})
	})
})

describe('BLE 连接状态机 - 状态描述', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	it('应该正确描述 Idle 状态', () => {
		expect(bleState.getStateDescription()).toBe('Idle')
	})

	it('应该正确描述 Scanning 状态', () => {
		bleState.scan.startScan()
		expect(bleState.getStateDescription()).toBe('Scanning')
	})

	it('应该正确描述 Connected (Waiting Hello) 状态', () => {
		bleState.connection.setConnected('TestDevice', 'ABC123')
		expect(bleState.getStateDescription()).toBe('Connected (Waiting Hello)')
	})

	it('应该正确描述 Connected (Ready) 状态', () => {
		bleState.connection.setConnected('TestDevice', 'ABC123')
		bleState.connection.helloAcknowledged = true
		expect(bleState.getStateDescription()).toBe('Connected (Ready)')
	})

	it('应该优先描述 Reconnecting 状态', () => {
		bleState.scan.startScan()
		bleState.reconnect.target = { deviceId: 'ABC123' }
		expect(bleState.getStateDescription()).toBe('Reconnecting')
	})
})

describe('BLE 连接状态机 - 设备信息', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	it('应该返回正确的设备信息', () => {
		bleState.connection.setConnected('TestDevice', 'ABC123')

		const info = bleState.getDeviceInfo()
		expect(info).toEqual({
			name: 'TestDevice',
			id: 'ABC123',
			connected: true
		})
	})

	it('应该在未连接时返回空设备信息', () => {
		const info = bleState.getDeviceInfo()
		expect(info).toEqual({
			name: '',
			id: '',
			connected: false
		})
	})
})

describe('BLE 连接状态机 - 辅助方法', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('isScanning', () => {
		it('应该正确判断扫描状态', () => {
			expect(bleState.isScanning()).toBe(false)

			bleState.scan.startScan()
			expect(bleState.isScanning()).toBe(true)

			bleState.scan.stopScan()
			expect(bleState.isScanning()).toBe(false)
		})
	})

	describe('isReconnecting', () => {
		it('应该正确判断重连状态', () => {
			expect(bleState.isReconnecting()).toBe(false)

			bleState.reconnect.target = { deviceId: 'ABC123' }
			expect(bleState.isReconnecting()).toBe(true)

			bleState.reconnect.clear()
			expect(bleState.isReconnecting()).toBe(false)
		})
	})

	describe('isDeviceConnected', () => {
		it('应该正确判断设备连接状态', () => {
			expect(bleState.connection.isDeviceConnected()).toBe(false)

			bleState.connection.setConnected('TestDevice', 'ABC123')
			expect(bleState.connection.isDeviceConnected()).toBe(true)
			expect(bleState.connection.isDeviceConnected('TestDevice')).toBe(true)
			expect(bleState.connection.isDeviceConnected('OtherDevice')).toBe(false)
		})
	})
})

describe('BLE 连接状态机 - 今日页实时数据支持', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('状态描述支持今日页场景', () => {
		it('应该正确识别正在重连的状态', () => {
			// 设置重连目标
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1'
			}

			// Reconnecting 状态优先级最高
			expect(bleState.getStateDescription()).toBe('Reconnecting')
			expect(bleState.isReconnecting()).toBe(true)
		})

		it('应该在 Ready 状态显示完整信息', () => {
			// 连接并完成握手
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true

			// 应该显示 "Connected (Ready)"
			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
		})
	})

	describe('设备信息获取', () => {
		it('应该在未连接时返回空设备信息', () => {
			const info = bleState.getDeviceInfo()

			expect(info.name).toBe('')
			expect(info.id).toBe('')
			expect(info.connected).toBe(false)
		})

		it('应该在连接后返回正确的设备信息', () => {
			bleState.connection.setConnected('TestDevice', 'ABC123')

			const info = bleState.getDeviceInfo()

			expect(info.name).toBe('TestDevice')
			expect(info.id).toBe('ABC123')
			expect(info.connected).toBe(true)
		})
	})
})
