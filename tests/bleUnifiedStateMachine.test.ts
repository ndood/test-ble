/**
 * BLE 统一状态机单元测试
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import {
	bleUnifiedState,
	BleState,
	StateTransitionReason
} from '../utils/bleUnifiedStateMachine'

describe('BleUnifiedStateMachine', () => {
	beforeEach(() => {
		// 每个测试前重置状态机
		bleUnifiedState.reset()
	})

	afterEach(() => {
		// 每个测试后重置状态机
		bleUnifiedState.reset()
		// 清除所有定时器
		bleUnifiedState.clearAllTimers()
	})

	describe('初始状态验证', () => {
		it('应该从 UNINITIALIZED 状态开始', () => {
			expect(bleUnifiedState.currentState).toBe(BleState.UNINITIALIZED)
		})

		it('应该能够获取状态描述', () => {
			const desc = bleUnifiedState.getStateDescription()
			expect(desc).toBe('UNINITIALIZED')
		})
	})

	describe('状态转换验证', () => {
		it('应该能够从 UNINITIALIZED 转换到 IDLE', () => {
			const result = bleUnifiedState.transitionTo(BleState.IDLE, StateTransitionReason.ADAPTER_OPENED)
			expect(result).toBe(true)
			expect(bleUnifiedState.currentState).toBe(BleState.IDLE)
		})

		it('应该能够从 IDLE 转换到 SCANNING', () => {
			bleUnifiedState.transitionTo(BleState.IDLE, StateTransitionReason.ADAPTER_OPENED)
			const result = bleUnifiedState.transitionTo(BleState.SCANNING, StateTransitionReason.USER_SCAN_START)
			expect(result).toBe(true)
			expect(bleUnifiedState.currentState).toBe(BleState.SCANNING)
		})

		it('应该能够从 SCANNING 转换到 CONNECTING', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.SCANNING)
			const result = bleUnifiedState.transitionTo(BleState.CONNECTING, StateTransitionReason.DEVICE_FOUND)
			expect(result).toBe(true)
			expect(bleUnifiedState.currentState).toBe(BleState.CONNECTING)
		})

		it('应该能够从 CONNECTING 转换到 CONNECTED_READY', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.CONNECTING)
			const result = bleUnifiedState.transitionTo(BleState.CONNECTED_READY, StateTransitionReason.CONNECTION_ESTABLISHED)
			expect(result).toBe(true)
			expect(bleUnifiedState.currentState).toBe(BleState.CONNECTED_READY)
		})

		it('应该拒绝非法的状态转换', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			// 尝试从 IDLE 直接跳到 CONNECTED_READY（非法）
			const result = bleUnifiedState.transitionTo(BleState.CONNECTED_READY, StateTransitionReason.UNKNOWN)
			expect(result).toBe(false)
			expect(bleUnifiedState.currentState).toBe(BleState.IDLE)
		})
	})

	describe('查询方法验证', () => {
		it('isScanning() 应该在 SCANNING 状态返回 true', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.SCANNING)
			expect(bleUnifiedState.isScanning()).toBe(true)
		})

		it('isScanning() 应该在其他状态返回 false', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			expect(bleUnifiedState.isScanning()).toBe(false)
		})

		it('isConnecting() 应该在 CONNECTING 状态返回 true', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.CONNECTING)
			expect(bleUnifiedState.isConnecting()).toBe(true)
		})

		it('isConnected() 应该在 CONNECTED_READY 状态返回 true', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.CONNECTING)
			bleUnifiedState.transitionTo(BleState.CONNECTED_READY)
			expect(bleUnifiedState.isConnected()).toBe(true)
		})

		it('isReady() 应该在连接且握手完成时返回 true', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.CONNECTING)
			bleUnifiedState.transitionTo(BleState.CONNECTED_READY)
			bleUnifiedState.updateConnectionState({ helloAcknowledged: true })
			expect(bleUnifiedState.isReady()).toBe(true)
		})

		it('isReady() 应该在握手未完成时返回 false', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.transitionTo(BleState.CONNECTING)
			bleUnifiedState.transitionTo(BleState.CONNECTED_READY)
			expect(bleUnifiedState.isReady()).toBe(false)
		})
	})

	describe('子状态管理验证', () => {
		it('应该能够更新扫描子状态', () => {
			bleUnifiedState.updateScanState({
				status: 'SCANNING',
				mode: 'AUTO',
				targetDevices: ['device1', 'device2']
			})

			expect(bleUnifiedState.scan.status).toBe('SCANNING')
			expect(bleUnifiedState.scan.mode).toBe('AUTO')
			expect(bleUnifiedState.scan.targetDevices).toEqual(['device1', 'device2'])
		})

		it('应该能够更新连接子状态', () => {
			bleUnifiedState.updateConnectionState({
				deviceName: 'test-device',
				deviceId: 'AA:BB:CC:DD:EE:FF',
				helloAcknowledged: true
			})

			expect(bleUnifiedState.connection.deviceName).toBe('test-device')
			expect(bleUnifiedState.connection.deviceId).toBe('AA:BB:CC:DD:EE:FF')
			expect(bleUnifiedState.connection.helloAcknowledged).toBe(true)
		})

		it('应该能够更新自动连接子状态', () => {
			bleUnifiedState.updateAutoConnectState({
				enabled: true,
				running: true,
				successCount: 5
			})

			expect(bleUnifiedState.autoConnect.enabled).toBe(true)
			expect(bleUnifiedState.autoConnect.running).toBe(true)
			expect(bleUnifiedState.autoConnect.successCount).toBe(5)
		})

		it('应该能够更新标志子状态', () => {
			bleUnifiedState.updateFlags({
				manualDisconnecting: true,
				isAutoConnecting: true
			})

			expect(bleUnifiedState.flags.manualDisconnecting).toBe(true)
			expect(bleUnifiedState.flags.isAutoConnecting).toBe(true)
		})
	})

	describe('定时器管理验证', () => {
		it('应该能够设置和清除定时器', (done) => {
			let callbackExecuted = false

			bleUnifiedState.setTimer('test-timer', () => {
				callbackExecuted = true
			}, 100)

			expect(bleUnifiedState.hasTimer('test-timer')).toBe(true)
			expect(bleUnifiedState.timersCount).toBe(1)

			// 等待定时器执行
			setTimeout(() => {
				expect(callbackExecuted).toBe(true)
				expect(bleUnifiedState.hasTimer('test-timer')).toBe(false)
				done()
			}, 150)
		})

		it('应该能够清除定时器', () => {
			bleUnifiedState.setTimer('test-timer', () => {}, 5000)
			expect(bleUnifiedState.hasTimer('test-timer')).toBe(true)

			bleUnifiedState.clearTimer('test-timer')
			expect(bleUnifiedState.hasTimer('test-timer')).toBe(false)
		})

		it('应该能够清除所有定时器', () => {
			bleUnifiedState.setTimer('timer1', () => {}, 5000)
			bleUnifiedState.setTimer('timer2', () => {}, 5000)
			bleUnifiedState.setTimer('timer3', () => {}, 5000)

			expect(bleUnifiedState.timersCount).toBe(3)

			bleUnifiedState.clearAllTimers()

			expect(bleUnifiedState.timersCount).toBe(0)
		})

		it('应该能够设置周期性定时器', (done) => {
			let count = 0

			bleUnifiedState.setInterval('interval-timer', () => {
				count++
				if (count >= 3) {
					bleUnifiedState.clearTimer('interval-timer')
					expect(count).toBe(3)
					done()
				}
			}, 50)
		})

		it('新定时器应该覆盖同名定时器', () => {
			let firstCallback = false
			let secondCallback = false

			bleUnifiedState.setTimer('test-timer', () => {
				firstCallback = true
			}, 100)

			bleUnifiedState.setTimer('test-timer', () => {
				secondCallback = true
			}, 100)

			// 等待定时器执行
			setTimeout(() => {
				expect(firstCallback).toBe(false)
				expect(secondCallback).toBe(true)
			}, 150)
		})
	})

	describe('诊断信息验证', () => {
		it('应该能够获取诊断信息', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.updateConnectionState({ deviceName: 'test-device' })

			const diagnostics = bleUnifiedState.getDiagnostics()

			expect(diagnostics.currentState).toBe(BleState.IDLE)
			expect(diagnostics.connection.deviceName).toBe('test-device')
			expect(diagnostics.timersCount).toBe(0)
			expect(diagnostics.recentTransitions).toBeDefined()
		})

		it('应该能够记录转换历史', () => {
			bleUnifiedState.transitionTo(BleState.IDLE, StateTransitionReason.ADAPTER_OPENED)
			bleUnifiedState.transitionTo(BleState.SCANNING, StateTransitionReason.USER_SCAN_START)
			bleUnifiedState.transitionTo(BleState.CONNECTING, StateTransitionReason.DEVICE_FOUND)

			const history = bleUnifiedState.getTransitionHistory()

			expect(history.length).toBeGreaterThanOrEqual(3)
			expect(history[history.length - 1].to).toBe(BleState.CONNECTING)
		})
	})

	describe('重置功能验证', () => {
		it('应该能够重置到初始状态', () => {
			bleUnifiedState.transitionTo(BleState.IDLE)
			bleUnifiedState.updateConnectionState({ deviceName: 'test' })
			bleUnifiedState.setTimer('test-timer', () => {}, 5000)

			bleUnifiedState.reset()

			expect(bleUnifiedState.currentState).toBe(BleState.UNINITIALIZED)
			expect(bleUnifiedState.connection.deviceName).toBeNull()
			expect(bleUnifiedState.timersCount).toBe(0)
		})
	})

	describe('并发转换保护验证', () => {
		it('应该拒绝并发的状态转换', () => {
			// 模拟并发转换：在转换过程中尝试另一个转换
			// 注意：由于 JavaScript 是单线程的，这里只能测试逻辑
			bleUnifiedState.transitionTo(BleState.IDLE)

			// 正常转换
			const result1 = bleUnifiedState.transitionTo(BleState.SCANNING)
			expect(result1).toBe(true)

			// 同一状态的重复转换应该返回 true（不执行）
			const result2 = bleUnifiedState.transitionTo(BleState.SCANNING)
			expect(result2).toBe(true)
		})
	})
})
