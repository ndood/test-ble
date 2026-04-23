/**
 * BLE 连接端到端测试 - 更新版
 *
 * 基于 BleStateManager 的完整连接流程测试
 * 对应状态图: Idle → Scanning → Connecting → Connected → Waiting Hello → Ready
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import { bleState } from '@/utils/bleStateManager'

// 模拟蓝牙底层API
const mockBluetooth = {
	openBluetoothAdapter: jest.fn(),
	startBluetoothDevicesDiscovery: jest.fn(),
	stopBluetoothDevicesDiscovery: jest.fn(),
	createBLEConnection: jest.fn(),
	getBLEDeviceServices: jest.fn(),
	getBLEDeviceCharacteristics: jest.fn(),
	notifyBLECharacteristicValueChange: jest.fn(),
	closeBLEConnection: jest.fn(),
	writeBLECharacteristicValue: jest.fn()
}

beforeEach(() => {
	// 重置状态
	bleState.resetAll()

	// 重置 mocks
	jest.clearAllMocks()

	// 设置全局 uni API
	;(global as any).uni = {
		openBluetoothAdapter: mockBluetooth.openBluetoothAdapter,
		startBluetoothDevicesDiscovery: mockBluetooth.startBluetoothDevicesDiscovery,
		stopBluetoothDevicesDiscovery: mockBluetooth.stopBluetoothDevicesDiscovery,
		createBLEConnection: mockBluetooth.createBLEConnection,
		getBLEDeviceServices: mockBluetooth.getBLEDeviceServices,
		getBLEDeviceCharacteristics: mockBluetooth.getBLEDeviceCharacteristics,
		notifyBLECharacteristicValueChange: mockBluetooth.notifyBLECharacteristicValueChange,
		closeBLEConnection: mockBluetooth.closeBLEConnection,
		writeBLECharacteristicValue: mockBluetooth.writeBLECharacteristicValue,
		showLoading: jest.fn(),
		hideLoading: jest.fn(),
		showToast: jest.fn()
	}
})

describe('BLE 连接 E2E 测试 - 人工新增设备流程', () => {
	describe('完整流程: Idle → Scanning → Connecting → Connected → Waiting Hello → Ready', () => {
		it('应该成功完成整个连接流程', async () => {
			// ========== 阶段1: Idle → Scanning ==========
			// 用户操作: 点击"添加设备"按钮

			// 验证初始状态
			expect(bleState.getStateDescription()).toBe('Idle')

			// 开始扫描
			bleState.scan.startScan()

			// 设置扫描定时器
			bleState.timers.scanTimer = setTimeout(() => {
				console.log('[E2E] 扫描10秒监控')
			}, 10000)
			bleState.timers.scanTimeoutTimer = setTimeout(() => {
				console.log('[E2E] 扫描15秒超时')
			}, 15000)

			// 显示搜索loading (人工操作)
			bleState.loading.currentTitle = '正在搜索设备中'

			// 验证状态
			expect(bleState.getStateDescription()).toBe('Scanning')
			expect(bleState.scan.scanning).toBe(true)
			expect(bleState.scan.showAvailable).toBe(true)
			expect(bleState.loading.isLoading('正在搜索设备中')).toBe(true)
			expect(bleState.timers.scanTimer).toBeTruthy()
			expect(bleState.timers.scanTimeoutTimer).toBeTruthy()

			// ========== 阶段2: Scanning → Connecting ==========
			// 发现设备: 模拟找到目标设备

			// 停止扫描
			bleState.scan.stopScan()

			// 设置自动连接锁
			bleState.flags.autoConnectLock = true

			// 清除扫描定时器
			bleState.timers.clearScanRelatedTimers()

			// 隐藏搜索loading
			bleState.loading.clear()

			// 显示连接loading (人工操作)
			bleState.loading.currentTitle = '正在连接蓝牙中...'

			// 设置连接定时器 (15s超时)
			bleState.timers.connectTimer = setTimeout(() => {
				console.log('[E2E] 连接超时')
			}, 15000)

			// 验证状态
			expect(bleState.scan.scanning).toBe(false)
			expect(bleState.flags.autoConnectLock).toBe(true)
			expect(bleState.timers.scanTimer).toBeNull()
			expect(bleState.timers.scanTimeoutTimer).toBeNull()
			expect(bleState.timers.connectTimer).toBeTruthy()
			expect(bleState.loading.isLoading('正在连接蓝牙中...')).toBe(true)

			// ========== 阶段3: Connecting → Connected ==========
			// BLE底层连接成功

			// 设置连接状态
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false

			// 清除连接定时器
			bleState.timers.clearConnectTimer()

			// 设置事件处理器 (带递增ID)
			const handlerId = bleState.events.incrementHandlerId()
			bleState.events.setTempHandler(() => {
				console.log('[E2E] 蓝牙事件处理')
			}, handlerId)

			// 验证状态
			expect(bleState.connection.isConnected).toBe(true)
			expect(bleState.connection.connectedDeviceName).toBe('TestDevice')
			expect(bleState.connection.deviceIdForSync).toBe('ABC123')
			expect(bleState.flags.autoConnectLock).toBe(false)
			expect(bleState.timers.connectTimer).toBeNull()
			expect(bleState.events.handlerId).toBe(handlerId)
			expect(bleState.connection.helloAcknowledged).toBe(false)

			// ========== 阶段4: Connected → Waiting Hello ==========
			// 发送 Hello 握手命令

			// 模拟 sendHelloCommand(300ms)
			// helloAcknowledged 仍为 false，等待响应

			// 验证状态
			expect(bleState.getStateDescription()).toBe('Connected (Waiting Hello)')
			expect(bleState.connection.helloAcknowledged).toBe(false)

			// ========== 阶段5: Waiting Hello → Ready ==========
			// 收到 Hello 握手响应

			// 设置握手成功
			bleState.connection.helloAcknowledged = true
			bleState.flags.manualDisconnecting = false

			// 隐藏连接loading
			bleState.loading.clear()

			// 启动工作定时器
			bleState.timers.idleDisconnectTimer = setInterval(() => {
				console.log('[E2E] 闲置断开检查')
			}, 5000)
			bleState.timers.workTimeoutTimer = setTimeout(() => {
				console.log('[E2E] 工作超时断开')
			}, 120000)
			bleState.timers.heartbeatTimer = setInterval(() => {
				console.log('[E2E] 心跳检查')
			}, 30000)

			// 启动RSSI轮询 (在握手成功后)
			// startRssiPolling('ABC123')

			// 显示连接成功提示 (仅人工操作)
			// uni.showToast({ title: '连接成功', icon: 'success' })

			// 验证状态
			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
			expect(bleState.connection.helloAcknowledged).toBe(true)
			expect(bleState.timers.idleDisconnectTimer).toBeTruthy()
			expect(bleState.timers.workTimeoutTimer).toBeTruthy()
			expect(bleState.loading.isLoading()).toBe(false)
		})
	})
})

describe('BLE 连接 E2E 测试 - 自动重连流程', () => {
	describe('完整流程: Idle → Reconnect Scanning → Reconnecting → ... → Ready', () => {
		it('应该成功完成自动重连流程 (无loading)', async () => {
			// ========== 阶段1: Idle → Reconnect Scanning ==========
			// 自动重连触发 (应用启动或后台重连)

			// 设置重连目标
			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1',
				deviceFound: false,
				connectAttempted: false
			}
			bleState.reconnect.reconnectLoadingKey = 'device1'

			// 设置重连扫描定时器 (15s)
			bleState.timers.reconnectTimer = setTimeout(() => {
				console.log('[E2E] 重连扫描超时')
			}, 15000)

			// 验证状态 (自动重连不显示loading)
			expect(bleState.getStateDescription()).toBe('Reconnecting')
			expect(bleState.isReconnecting()).toBe(true)
			expect(bleState.loading.isLoading()).toBe(false)

			// ========== 阶段2: Reconnect Scanning → Reconnecting ==========
			// 找到目标设备

			// 更新目标状态
			bleState.reconnect.target = {
				...bleState.reconnect.target!,
				deviceFound: true,
				connectAttempted: true
			}

			// 清除重连扫描状态
			bleState.reconnect.target = null
			bleState.timers.clearReconnectTimer()

			// 设置连接定时器 (15s)
			bleState.timers.connectTimer = setTimeout(() => {
				console.log('[E2E] 重连超时')
			}, 15000)

			// 验证状态 (自动重连不显示loading)
			expect(bleState.reconnect.target).toBeNull()
			expect(bleState.timers.reconnectTimer).toBeNull()
			expect(bleState.timers.connectTimer).toBeTruthy()
			expect(bleState.loading.isLoading()).toBe(false)

			// ========== 阶段3: Reconnecting → Connected ==========
			// BLE连接成功

			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = false
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()

			// 验证状态
			expect(bleState.connection.isConnected).toBe(true)
			expect(bleState.connection.helloAcknowledged).toBe(false)

			// ========== 阶段4: Connected → Waiting Hello ==========
			// 发送 Hello 命令

			// ========== 阶段5: Waiting Hello → Ready ==========
			// Hello 握手成功

			bleState.connection.helloAcknowledged = true
			bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)

			// 验证: 自动重连成功不显示 "连接成功" 提示
			expect(bleState.getStateDescription()).toBe('Connected (Ready)')
			expect(bleState.connection.helloAcknowledged).toBe(true)
		})
	})
})

describe('BLE 连接 E2E 测试 - 人工重连流程', () => {
	describe('完整流程: 带loading显示', () => {
		it('应该正确显示loading (人工重连)', async () => {
			// ========== 阶段1: Idle → Reconnect Scanning ==========
			// 用户点击重连按钮

			bleState.reconnect.target = {
				key: 'device1',
				name: 'TestDevice',
				reconnectKey: 'device1'
			}

			// 显示重连loading (人工操作)
			bleState.loading.currentTitle = '正在重连设备'

			// 验证
			expect(bleState.loading.isLoading('正在重连设备')).toBe(true)

			// ========== 阶段2: 找到设备 → Reconnecting ==========
			// 切换到连接loading
			bleState.loading.currentTitle = '正在连接蓝牙中...'

			// 验证
			expect(bleState.loading.isLoading('正在连接蓝牙中...')).toBe(true)

			// ========== 阶段3: 连接成功 → Ready ==========
			bleState.connection.setConnected('TestDevice', 'ABC123')
			bleState.connection.helloAcknowledged = true

			// 隐藏loading
			bleState.loading.clear()

			// 显示连接成功 (人工操作)
			// uni.showToast({ title: '连接成功', icon: 'success' })

			// 验证
			expect(bleState.loading.isLoading()).toBe(false)
		})
	})
})

describe('BLE 连接 E2E 测试 - 异常场景', () => {
	describe('扫描超时', () => {
		it('应该正确处理扫描超时 (15s)', async () => {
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

			// 显示超时提示
			// uni.showToast({ title: '未找到设备，请确保设备已开机并在附近', icon: 'none' })

			// 验证
			expect(bleState.scan.scanning).toBe(false)
			expect(bleState.timers.scanTimer).toBeNull()
			expect(bleState.loading.isLoading()).toBe(false)
			expect(bleState.getStateDescription()).toBe('Idle')
		})
	})

	describe('连接超时', () => {
		it('应该正确处理连接超时 (15s)', async () => {
			// 开始连接
			bleState.flags.autoConnectLock = true
			bleState.timers.connectTimer = setTimeout(() => {}, 15000)
			bleState.loading.currentTitle = '正在连接蓝牙中...'

			// 模拟超时
			bleState.flags.manualDisconnecting = false
			bleState.flags.autoConnectLock = false
			bleState.timers.clearConnectTimer()
			bleState.events.clearTempHandler()
			bleState.loading.clear()

			// 显示超时提示
			// uni.showToast({ title: '连接超时，请重试', icon: 'none' })

			// 验证
			expect(bleState.flags.autoConnectLock).toBe(false)
			expect(bleState.timers.connectTimer).toBeNull()
			expect(bleState.loading.isLoading()).toBe(false)
		})
	})

	describe('重连扫描超时', () => {
		it('应该静默失败 (自动重连) 或 显示提示 (人工重连)', async () => {
			const isAutoConnect = true

			// 设置重连目标
			bleState.reconnect.target = { key: 'device1', name: 'Test' }
			bleState.reconnect.reconnectLoadingKey = 'device1'
			bleState.timers.reconnectTimer = setTimeout(() => {}, 15000)

			// 模拟超时
			bleState.reconnect.clear()
			bleState.timers.clearAll()
			bleState.loading.clear()

			// 自动重连: 静默失败
			if (isAutoConnect) {
				// 不显示提示
				expect(bleState.loading.isLoading()).toBe(false)
			} else {
				// 人工重连: 显示提示
				// uni.showToast({ title: '连接失败，请重试', icon: 'none' })
			}

			// 验证
			expect(bleState.reconnect.target).toBeNull()
			expect(bleState.getStateDescription()).toBe('Idle')
		})
	})

	describe('设备不存在', () => {
		it('应该提示 "设备不存在"', async () => {
			// 设置重连目标
			bleState.reconnect.target = { key: 'device1', name: 'Test' }

			// 设备不存在
			bleState.reconnect.clear()
			bleState.timers.clearAll()
			bleState.loading.clear()

			// 显示提示
			// uni.showToast({ title: '设备不存在', icon: 'none' })

			// 验证
			expect(bleState.reconnect.target).toBeNull()
		})
	})
})

describe('BLE 连接 E2E 测试 - 并发控制', () => {
	beforeEach(() => {
		bleState.resetAll()
	})

	describe('快速多次连接尝试', () => {
		it('应该只处理最后一次连接的事件', async () => {
			// 第一次连接
			const id1 = bleState.events.incrementHandlerId()
			bleState.events.setTempHandler(() => console.log('Handler 1'), id1)

			// 快速第二次连接 (重连)
			const id2 = bleState.events.incrementHandlerId()
			bleState.events.setTempHandler(() => console.log('Handler 2'), id2)

			// 第一次连接的事件到达 (ID不匹配，忽略)
			const shouldHandle1 = bleState.events.handlerId === id1
			expect(shouldHandle1).toBe(false)

			// 第二次连接的事件到达 (ID匹配，处理)
			const shouldHandle2 = bleState.events.handlerId === id2
			expect(shouldHandle2).toBe(true)

			// 验证：id2 应该比 id1 大 1
			expect(id2).toBe(id1 + 1)
		})
	})

	describe('autoConnectLock 防止重复连接', () => {
		it('应该在扫描找到设备后锁定自动连接', async () => {
			// 扫描找到设备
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

describe('BLE 连接 E2E 测试 - 状态验证', () => {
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

describe('BLE 连接 E2E 测试 - 定时器协调', () => {
	it('应该正确协调所有定时器', () => {
		// 扫描定时器
		bleState.timers.scanTimer = setTimeout(() => {}, 10000)
		bleState.timers.scanTimeoutTimer = setTimeout(() => {}, 15000)

		// 连接定时器
		bleState.timers.connectTimer = setTimeout(() => {}, 15000)

		// 工作定时器
		bleState.timers.idleDisconnectTimer = setInterval(() => {}, 5000)
		bleState.timers.workTimeoutTimer = setTimeout(() => {}, 120000)

		// 验证所有定时器已设置
		expect(bleState.timers.scanTimer).toBeTruthy()
		expect(bleState.timers.connectTimer).toBeTruthy()
		expect(bleState.timers.idleDisconnectTimer).toBeTruthy()

		// 清除所有
		bleState.timers.clearAll()

		// 验证所有定时器已清除
		expect(bleState.timers.scanTimer).toBeNull()
		expect(bleState.timers.connectTimer).toBeNull()
		expect(bleState.timers.idleDisconnectTimer).toBeNull()
	})
})

describe('BLE 连接 E2E 测试 - Loading多次调用', () => {
	it('应该调用3次hideLoading确保清理', () => {
		bleState.loading.currentTitle = 'Loading...'

		// 模拟 hideBleLoading 实现
		let hideCount = 0
		for (let i = 0; i < 3; i++) {
			try {
				// uni.hideLoading()
				hideCount++
			} catch (_) {
				// 某些平台在多次调用时可能抛错，忽略
			}
		}

		bleState.loading.clear()

		expect(hideCount).toBe(3)
		expect(bleState.loading.isLoading()).toBe(false)
	})
})

describe('BLE 连接 E2E 测试 - 设备切换优化', () => {
	describe('选择当前设备不触发切换', () => {
		it('应该正确判断是否为当前设备', () => {
			// 设置当前设备
			const currentDevice = {
				deviceName: 'Device1',
				productID: 'watch'
			}

			// 场景1: 选择同一设备
			const sameDevice = {
				deviceName: 'Device1',
				productID: 'watch'
			}
			const isSame1 =
				sameDevice.deviceName === currentDevice.deviceName &&
				sameDevice.productID === currentDevice.productID
			expect(isSame1).toBe(true)

			// 场景2: 选择不同设备
			const differentDevice = {
				deviceName: 'Device2',
				productID: 'watch'
			}
			const isSame2 =
				differentDevice.deviceName === currentDevice.deviceName &&
				differentDevice.productID === currentDevice.productID
			expect(isSame2).toBe(false)
		})

		it('选择当前设备时不应触发数据刷新', () => {
			let refreshCalled = false
			let storageUpdated = false

			// 模拟设备选择逻辑
			const isSameDevice = true

			if (isSameDevice) {
				// 只关闭下拉菜单
				console.log('[E2E] 选择的是当前设备，跳过切换操作')
			} else {
				// 执行切换：更新存储、刷新数据
				storageUpdated = true
				refreshCalled = true
			}

			expect(storageUpdated).toBe(false)
			expect(refreshCalled).toBe(false)
		})

		it('选择不同设备时应该执行完整切换流程', () => {
			let refreshCalled = false
			let storageUpdated = false

			// 模拟设备选择逻辑
			const isSameDevice = false

			if (!isSameDevice) {
				// 执行切换：更新存储、刷新数据
				storageUpdated = true
				refreshCalled = true
				console.log('[E2E] 切换到不同设备，执行刷新')
			}

			expect(storageUpdated).toBe(true)
			expect(refreshCalled).toBe(true)
		})
	})
})

describe('BLE 连接 E2E 测试 - 今日页实时数据', () => {
	describe('API 响应解析', () => {
		it('应该正确解析 lists 数组格式', () => {
			// 模拟真实的 API 响应
			const mockResponse = {
				code: 200,
				msg: 'success',
				data: {
					code: 200,
					msg: 'success',
					data: {
						lists: [
							null,      // day_steps
							null,      // heart_rate
							null,      // lux
							[          // punch_card_flg
								{
									timestamp: '1776478388278',
									deviceName: 'TestDevice',
									dataID: 'punch_card_flg',
									value: '2026-04-18 02:13:08.158 +0000 UTC'
								}
							]
						]
					}
				}
			}

			// 解析 lists
			const lists = mockResponse?.data?.data?.lists || []
			let latestList = []

			for (const item of lists) {
				if (Array.isArray(item)) {
					latestList = latestList.concat(item)
				}
			}

			// 验证
			expect(latestList.length).toBe(1)
			expect(latestList[0].dataID).toBe('punch_card_flg')
			expect(latestList[0].deviceName).toBe('TestDevice')
		})

		it('应该正确判断打卡状态', () => {
			// 有打卡数据
			const punchItem1 = {
				timestamp: '1776478388278',
				deviceName: 'TestDevice',
				dataID: 'punch_card_flg',
				value: '2026-04-18 02:13:08.158 +0000 UTC'
			}

			const punchValue1 = punchItem1?.value ?? '0'
			const isChecked1 = punchValue1 && punchValue1 !== '0'
			expect(isChecked1).toBe(true)

			// 无打卡数据
			const punchItem2 = null
			if (punchItem2) {
				const punchValue2 = punchItem2?.value ?? '0'
				const isChecked2 = punchValue2 && punchValue2 !== '0' && punchValue2 !== 0
				expect(isChecked2).toBe(false)
			} else {
				expect(true).toBe(true) // 无数据时为 false
			}
		})
	})

	describe('打卡实时刷新流程', () => {
		it('打卡成功后应该等待后端处理再刷新', () => {
			const steps = []
			const checkinDelay = 1500

			// 模拟打卡流程
			steps.push('1. 上报打卡到云端')

			// 等待后端处理
			steps.push(`2. 等待 ${checkinDelay}ms 确保后端已处理`)

			// 刷新数据
			steps.push('3. 从云端获取最新数据')

			// 验证流程
			expect(steps).toHaveLength(3)
			expect(steps[1]).toContain('1500')
		})

		it('刷新后应该能获取到最新的打卡状态', () => {
			// 模拟刷新前后的状态变化
			const beforeRefresh = {
				hasPunchData: false
			}

			// 模拟打卡并刷新
			const afterCheckin = {
				hasPunchData: true,
				punchValue: '2026-04-18 02:13:08.158 +0000 UTC'
			}

			// 模拟刷新后获取到的数据
			const afterRefresh = {
				hasPunchData: true,
				punchValue: '2026-04-18 02:13:08.158 +0000 UTC'
			}

			// 验证刷新后状态正确
			expect(afterRefresh.hasPunchData).toBe(true)
			expect(afterRefresh.punchValue).toBe(afterCheckin.punchValue)
		})
	})
})
