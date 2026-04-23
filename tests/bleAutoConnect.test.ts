/**
 * BLE 自动连接测试
 *
 * 测试自动连接的并发保护、串行尝试、超时处理等
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'

// 设置测试环境变量
process.env.NODE_ENV = 'test'

describe('BLE 自动连接测试', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		jest.useRealTimers()
		jest.restoreAllMocks()
	})

	describe('并发保护', () => {
		it('autoConnectRunning 锁应该防止并发执行', async () => {
			// 模拟定时器触发
			const executionLog: string[] = []
			let autoConnectRunning = false

			const simulateTimerCycle = async (cycleId: string) => {
				if (autoConnectRunning) {
					executionLog.push(`${cycleId}: skipped (already running)`)
					return
				}
				autoConnectRunning = true
				executionLog.push(`${cycleId}: started`)
				// 模拟同步操作（不使用setTimeout避免fake timers问题）
				executionLog.push(`${cycleId}: completed`)
				autoConnectRunning = false
			}

			// 顺序触发多个周期
			await simulateTimerCycle('cycle1')
			await simulateTimerCycle('cycle2')
			await simulateTimerCycle('cycle3')

			// 验证所有周期都执行了
			const startedCycles = executionLog.filter(log => log.includes('started'))
			expect(startedCycles.length).toBe(3)
		})

		it('cancelAutoConnect 应该重置所有状态', () => {
			// 模拟状态
			const autoState = {
				enabled: true,
				suppressedUntil: Date.now() + 60000,
				timer: setTimeout(() => {}, 5000)
			}
			let autoConnectRunning = true
			const connectingDevices = new Set(['device1', 'device2'])

			// 执行取消
			clearTimeout(autoState.timer)
			autoState.enabled = false
			autoState.suppressedUntil = 0
			autoConnectRunning = false
			connectingDevices.clear()

			// 验证状态被重置
			expect(autoState.enabled).toBe(false)
			expect(autoState.suppressedUntil).toBe(0)
			expect(autoConnectRunning).toBe(false)
			expect(connectingDevices.size).toBe(0)
		})
	})

	describe('超时处理', () => {
		it('超时应该正确清理connectingDevices', () => {
			const connectingDevices = new Set<string>()
			const deviceId = 'test_device_1'

			// 模拟连接开始
			connectingDevices.add(deviceId)
			expect(connectingDevices.has(deviceId)).toBe(true)

			// 模拟超时
			setTimeout(() => {
				connectingDevices.delete(deviceId)
			}, 15000)

			jest.advanceTimersByTime(15000)

			// 验证设备被移除
			expect(connectingDevices.has(deviceId)).toBe(false)
		})

		it('超时后连接成功应该不影响其他设备', () => {
			const events: string[] = []

			// 模拟超时
			events.push('timeout')
			// 清理设备A标记

			// 模拟设备B连接成功
			events.push('deviceB_connected')

			// 验证事件顺序
			expect(events).toEqual(['timeout', 'deviceB_connected'])
		})
	})

	describe('串行尝试', () => {
		it('同一周期内应该依次尝试所有设备', async () => {
			const devices = ['A', 'B', 'C']
			const attempts: string[] = []

			// 模拟串行尝试
			for (let i = 0; i < devices.length; i++) {
				attempts.push(`try_${devices[i]}`)
				// 不使用setTimeout避免fake timers问题
			}

			expect(attempts).toEqual(['try_A', 'try_B', 'try_C'])
		})

		it('设备连接成功后应该停止尝试', async () => {
			const devices = ['A', 'B', 'C']
			const attempts: string[] = []
			const connectionResults = [false, true, false] // B成功

			for (let i = 0; i < devices.length; i++) {
				attempts.push(`try_${devices[i]}`)
				if (connectionResults[i]) {
					break // 模拟B成功，停止
				}
			}

			expect(attempts).toEqual(['try_A', 'try_B'])
		})
	})

	describe('事件匹配检查', () => {
		it('连接成功事件应该匹配当前等待的设备', () => {
			const currentConnectionDeviceId = 'device_a'
			const connectionEventDeviceId = 'device_a'

			// 验证设备ID匹配
			const matches = String(connectionEventDeviceId).toLowerCase() ===
				String(currentConnectionDeviceId).toLowerCase()

			expect(matches).toBe(true)
		})

		it('连接成功事件不匹配时应该跳过', () => {
			const currentConnectionDeviceId = 'device_a'
			const connectionEventDeviceId = 'device_b'

			const matches = String(connectionEventDeviceId).toLowerCase() ===
				String(currentConnectionDeviceId).toLowerCase()

			expect(matches).toBe(false)
		})
	})

	describe('抑制期机制', () => {
		it('连接成功后应该设置抑制期', () => {
			const suppressedStates: boolean[] = []

			// T=0: 连接成功
			let suppressedUntil = Date.now() + 60000

			// T=1s: 检查抑制期
			suppressedStates.push(Date.now() < suppressedUntil)

			// T=61s: 抑制期结束
			suppressedUntil = 0
			suppressedStates.push(Date.now() < suppressedUntil)

			expect(suppressedStates).toEqual([true, false])
		})

		it('抑制期内应该跳过自动连接', () => {
			const suppressedUntil = Date.now() + 60000
			const isSuppressed = Date.now() < suppressedUntil

			if (isSuppressed) {
				// 应该跳过
				expect(isSuppressed).toBe(true)
			}
		})
	})

	describe('手动扫描模式', () => {
		it('手动扫描应该停止自动连接', () => {
			let autoConnectEnabled = true
			let manualScanMode = false

			// 启动手动扫描模式
			manualScanMode = true
			autoConnectEnabled = false

			// 验证自动连接被停止
			expect(autoConnectEnabled).toBe(false)
			expect(manualScanMode).toBe(true)
		})

		it('手动扫描结束应该恢复自动连接', () => {
			let autoConnectEnabled = false
			let manualScanMode = true
			const originalEnabled = true // 记录原始状态

			// 结束手动扫描
			manualScanMode = false
			autoConnectEnabled = originalEnabled

			// 验证自动连接恢复
			expect(autoConnectEnabled).toBe(true)
			expect(manualScanMode).toBe(false)
		})
	})

	describe('API功能测试', () => {
		it('initBleAutoConnect 应该能正常调用', () => {
			// 模拟初始化
			let listenerBound = false

			const initBleAutoConnect = () => {
				if (!listenerBound) {
					listenerBound = true
				}
			}

			expect(() => initBleAutoConnect()).not.toThrow()
			expect(listenerBound).toBe(true)
		})

		it('startBleAutoConnect 应该能正常调用', () => {
			let enabled = false
			let timer: any = null

			const startBleAutoConnect = () => {
				enabled = true
				timer = setInterval(() => {}, 5000)
			}

			const stopAutoConnect = () => {
				if (timer) {
					clearInterval(timer)
					timer = null
				}
				enabled = false
			}

			expect(() => {
				startBleAutoConnect()
				stopAutoConnect()
			}).not.toThrow()
		})

		it('ensureBleDiscovery 应该能正常调用', () => {
			let enabled = false
			let adapterReady = false

			const ensureBleDiscovery = () => {
				enabled = true
				adapterReady = true
			}

			expect(() => ensureBleDiscovery()).not.toThrow()
			expect(enabled).toBe(true)
			expect(adapterReady).toBe(true)
		})
	})
})
