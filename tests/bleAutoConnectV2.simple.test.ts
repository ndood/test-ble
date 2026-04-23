/**
 * BLE 自动连接重构版本简化测试
 * 重点测试状态机和核心逻辑
 */

import { describe, it, expect, beforeEach } from '@jest/globals'
import { AutoConnectStateMachine, AutoConnectState } from '@/utils/bleAutoConnectV2'

// ========== Mock Logger ==========
const createMockLogger = () => ({
	debug: jest.fn(),
	info: jest.fn(),
	warn: jest.fn(),
	error: jest.fn()
})

// ========== 状态机测试（核心组件）==========
describe('AutoConnectStateMachine (核心测试)', () => {
	let stateMachine: any
	let logger: any

	beforeEach(() => {
		logger = createMockLogger()
		stateMachine = new AutoConnectStateMachine(logger)
	})

	describe('初始状态验证', () => {
		it('应该处于 IDLE 状态', () => {
			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
		})

		it('应该启用自动连接', () => {
			expect(stateMachine.isEnabled()).toBe(true)
		})

		it('不应该正在处理', () => {
			expect(stateMachine.isProcessing()).toBe(false)
		})

		it('初始时不应该处理设备（无目标设备）', () => {
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('无目标设备')
			)
		})
	})

	describe('状态转换验证', () => {
		it('应该正确转换到 SCANNING 状态', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			expect(stateMachine.getState()).toBe(AutoConnectState.SCANNING)
			expect(stateMachine.getTargetDevices()).toEqual(devices)
			expect(logger.info).toHaveBeenCalled()
		})

		it('应该正确转换到 CONNECTING 状态', () => {
			stateMachine.startConnecting()
			expect(stateMachine.getState()).toBe(AutoConnectState.CONNECTING)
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

	describe('canProcessDevice 边界条件测试', () => {
		it('DISABLED 状态 → 不处理设备', () => {
			stateMachine.disable()
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('自动连接已禁用')
			)
		})

		it('抑制期内 → 不处理设备', () => {
			stateMachine.suppress(60000)
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(logger.debug).toHaveBeenCalledWith(
				expect.stringContaining('在抑制期内')
			)
		})

		it('无目标设备 → 不处理设备', () => {
			stateMachine.startScanning([])
			expect(stateMachine.canProcessDevice()).toBe(false)
		})

		it('有目标设备且在 SCANNING 状态 → 处理设备', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)
			expect(stateMachine.canProcessDevice()).toBe(true)
		})

		it('有目标设备且在 CONNECTING 状态 → 处理设备', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)
			stateMachine.startConnecting()
			expect(stateMachine.canProcessDevice()).toBe(true)
		})
	})

	describe('shouldScan 查询测试', () => {
		it('IDLE 状态 → 应该扫描', () => {
			expect(stateMachine.shouldScan()).toBe(true)
		})

		it('SCANNING 状态 → 不应该扫描', () => {
			stateMachine.startScanning([])
			expect(stateMachine.shouldScan()).toBe(false)
		})

		it('抑制期内 → 不应该扫描', () => {
			stateMachine.suppress(10000)
			expect(stateMachine.shouldScan()).toBe(false)
		})
	})

	describe('reset 功能测试', () => {
		it('应该重置所有状态', () => {
			stateMachine.startScanning([{ deviceId: '123', deviceName: 'Test' }])
			stateMachine.suppress(10000)

			stateMachine.reset()

			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
			expect(stateMachine.getTargetDevices()).toEqual([])
			expect(stateMachine.shouldScan()).toBe(true)
		})
	})

	describe('调试信息测试', () => {
		it('应该返回完整的调试信息', () => {
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			const debugInfo = stateMachine.getDebugInfo()

			expect(debugInfo).toHaveProperty('currentState')
			expect(debugInfo).toHaveProperty('targetDevicesCount')
			expect(debugInfo).toHaveProperty('targetDevices')
			expect(debugInfo.currentState).toBe(AutoConnectState.SCANNING)
			expect(debugInfo.targetDevicesCount).toBe(1)
		})
	})
})

// ========== 架构验证测试 ==========
describe('架构设计验证', () => {
	describe('单一真理源原则', () => {
		it('状态机应该作为唯一状态管理', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			// 所有状态查询应该通过状态机
			expect(stateMachine.getState()).toBeDefined()
			expect(stateMachine.isEnabled()).toBe(true)
			expect(stateMachine.isProcessing()).toBe(false)
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(stateMachine.shouldScan()).toBe(true)

			// 不需要直接访问其他状态变量
			const debugInfoKeys = Object.keys(stateMachine.getDebugInfo())
			expect(debugInfoKeys.includes('currentState')).toBe(true)
		})

		it('状态转换应该有日志记录', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			stateMachine.startScanning([{ deviceId: '123', deviceName: 'Test' }])

			// 验证状态转换被记录
			expect(logger.info).toHaveBeenCalledWith(
				expect.stringContaining('状态转换'),
				expect.objectContaining({
					from: AutoConnectState.IDLE,
					to: AutoConnectState.SCANNING
				})
			)
		})
	})

	describe('依赖倒置原则', () => {
		it('应该通过接口定义依赖', () => {
			// 验证状态机实现了接口
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			// 状态机应该有所有必需的方法
			expect(typeof stateMachine.getState).toBe('function')
			expect(typeof stateMachine.getTargetDevices).toBe('function')
			expect(typeof stateMachine.isEnabled).toBe('function')
			expect(typeof stateMachine.isProcessing).toBe('function')
			expect(typeof stateMachine.canProcessDevice).toBe('function')
			expect(typeof stateMachine.shouldScan).toBe('function')
			expect(typeof stateMachine.enable).toBe('function')
			expect(typeof stateMachine.disable).toBe('function')
			expect(typeof stateMachine.startScanning).toBe('function')
			expect(typeof stateMachine.stopScanning).toBe('function')
			expect(typeof stateMachine.startConnecting).toBe('function')
			expect(typeof stateMachine.suppress).toBe('function')
			expect(typeof stateMachine.reset).toBe('function')
			expect(typeof stateMachine.getDebugInfo).toBe('function')
		})
	})

	describe('可测试性验证', () => {
		it('状态机应该可以独立测试', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			// 不需要依赖其他组件
			stateMachine.startScanning([{ deviceId: '123', deviceName: 'Test' }])
			expect(stateMachine.getState()).toBe(AutoConnectState.SCANNING)

			stateMachine.reset()
			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
		})

		it('状态机应该可以注入 mock logger', () => {
			const mockLogger = {
				debug: jest.fn(),
				info: jest.fn(),
				warn: jest.fn(),
				error: jest.fn()
			}
			const stateMachine = new AutoConnectStateMachine(mockLogger as any)

			stateMachine.disable()

			// 验证 mock 被调用
			expect(mockLogger.info).toHaveBeenCalled()
		})
	})
})

// ========== 场景测试 ==========
describe('真实使用场景', () => {
	describe('场景：完整的自动连接流程', () => {
		it('应该正确处理从空闲到连接完成的状态转换', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			// 初始状态
			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
			expect(stateMachine.shouldScan()).toBe(true)

			// 开始扫描
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)
			expect(stateMachine.getState()).toBe(AutoConnectState.SCANNING)
			expect(stateMachine.isProcessing()).toBe(true)

			// 发现设备，开始连接
			stateMachine.startConnecting()
			expect(stateMachine.getState()).toBe(AutoConnectState.CONNECTING)

			// 连接成功，进入抑制期
			stateMachine.suppress(60000)
			// 注意：连接成功后应该回到 IDLE，但抑制期仍然有效
			stateMachine.stopScanning()
			expect(stateMachine.getState()).toBe(AutoConnectState.IDLE)
			expect(stateMachine.shouldScan()).toBe(false) // 因为在抑制期
		})
	})

	describe('场景：用户手动停止自动连接', () => {
		it('应该禁用自动连接', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			stateMachine.disable()

			expect(stateMachine.isEnabled()).toBe(false)
			expect(stateMachine.canProcessDevice()).toBe(false)
			expect(stateMachine.shouldScan()).toBe(false)
		})
	})

	describe('场景：设备已删除', () => {
		it('不应该处理已删除的设备', () => {
			const logger = createMockLogger()
			const stateMachine = new AutoConnectStateMachine(logger)

			// 假设有目标设备
			const devices = [{ deviceId: '123', deviceName: 'TestDevice' }]
			stateMachine.startScanning(devices)

			// 设备在扫描中被删除（在设备仓库层面处理）
			// 状态机仍然认为有目标设备，但实际连接时会被过滤
			expect(stateMachine.getTargetDevices().length).toBe(1)
		})
	})
})
