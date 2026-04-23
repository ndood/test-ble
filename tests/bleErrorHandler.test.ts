/**
 * BLE 错误处理器测试
 */

import { describe, it, expect, beforeEach } from './bleTestFramework'
import {
	bleErrorHandler,
	BleError,
	BleConnectionError,
	BleTimeoutError,
	BlePermissionError,
	BleDataError,
	BleErrorCode,
	BleErrorSeverity,
	withRetry,
	handleBleError
} from '@/utils/bleErrorHandler'

describe('BLE 错误处理器', () => {
	beforeEach(() => {
		// 每个测试前清空错误统计
		bleErrorHandler.clearStats()
	})

	describe('BleError 基类', () => {
		it('应该创建带有基本信息的错误', () => {
			const error = new BleError('Test error', BleErrorCode.UNKNOWN_ERROR, BleErrorSeverity.ERROR)

			expect(error.message).toBe('Test error')
			expect(error.code).toBe(BleErrorCode.UNKNOWN_ERROR)
			expect(error.severity).toBe(BleErrorSeverity.ERROR)
			expect(error.name).toBe('BleError')
		})

		it('应该包含时间戳', () => {
			const beforeTime = Date.now()
			const error = new BleError('Test error')
			const afterTime = Date.now()

			expect(error.timestamp).toBeGreaterThanOrEqual(beforeTime)
			expect(error.timestamp).toBeLessThanOrEqual(afterTime)
		})

		it('应该能够转换为 JSON', () => {
			const error = new BleError(
				'Test error',
				BleErrorCode.CONNECTION_FAILED,
				BleErrorSeverity.ERROR,
				{ context: 'test' }
			)

			const json = error.toJSON()

			expect(json.message).toBe('Test error')
			expect(json.code).toBe(BleErrorCode.CONNECTION_FAILED)
			expect(json.severity).toBe(BleErrorSeverity.ERROR)
			expect(json.context).toEqual({ context: 'test' })
		})

		it('应该返回用户友好的错误消息', () => {
			const error = new BleError(
				'Technical error',
				BleErrorCode.UNKNOWN_ERROR,
				BleErrorSeverity.ERROR,
				{},
				false,
				'用户友好的消息'
			)

			expect(error.getUserMessage()).toBe('用户友好的消息')
		})

		it('应该回退到技术消息如果没有用户友好消息', () => {
			const error = new BleError('Technical error')

			expect(error.getUserMessage()).toBe('Technical error')
		})
	})

	describe('专用错误类型', () => {
		it('BleConnectionError 应该有正确的默认值', () => {
			const error = new BleConnectionError('Connection failed')

			expect(error.code).toBe(BleErrorCode.CONNECTION_FAILED)
			expect(error.severity).toBe(BleErrorSeverity.ERROR)
			expect(error.retryable).toBe(true)
			expect(error.getUserMessage()).toBe('连接失败，请重试')
		})

		it('BleTimeoutError 应该有正确的默认值', () => {
			const error = new BleTimeoutError('Operation timeout')

			expect(error.code).toBe(BleErrorCode.OPERATION_TIMEOUT)
			expect(error.severity).toBe(BleErrorSeverity.WARNING)
			expect(error.retryable).toBe(true)
		})

		it('BlePermissionError 应该有正确的默认值', () => {
			const error = new BlePermissionError('Permission denied')

			expect(error.code).toBe(BleErrorCode.LOCATION_PERMISSION_DENIED)
			expect(error.severity).toBe(BleErrorSeverity.CRITICAL)
			expect(error.retryable).toBe(false)
		})

		it('BleDataError 应该有正确的默认值', () => {
			const error = new BleDataError('Data corrupted')

			expect(error.code).toBe(BleErrorCode.DATA_CORRUPTED)
			expect(error.severity).toBe(BleErrorSeverity.ERROR)
			expect(error.retryable).toBe(false)
		})
	})

	describe('错误处理器', () => {
		it('应该能够处理标准 Error', () => {
			const error = new Error('Standard error')
			const handled = bleErrorHandler.handle(error)

			expect(handled).toBeInstanceOf(BleError)
			expect(handled.message).toBe('Standard error')
		})

		it('应该能够处理字符串', () => {
			const handled = bleErrorHandler.handle('String error')

			expect(handled).toBeInstanceOf(BleError)
			expect(handled.message).toBe('String error')
		})

		it('应该能够处理 BleError', () => {
			const error = new BleConnectionError('Connection failed')
			const handled = bleErrorHandler.handle(error)

			expect(handled).toBe(error)
		})

		it('应该更新错误统计', () => {
			const error = new BleConnectionError('Test error')
			bleErrorHandler.handle(error)

			const stats = bleErrorHandler.getStats()

			expect(stats.total).toBe(1)
			expect(stats.byCode[BleErrorCode.CONNECTION_FAILED]).toBe(1)
			expect(stats.bySeverity[BleErrorSeverity.ERROR]).toBe(1)
		})

		it('应该记录最近的错误', () => {
			const error1 = new BleConnectionError('Error 1')
			const error2 = new BleTimeoutError('Error 2')

			bleErrorHandler.handle(error1)
			bleErrorHandler.handle(error2)

			const stats = bleErrorHandler.getStats()

			expect(stats.recentErrors.length).toBe(2)
			expect(stats.recentErrors[0].error).toBe(error1)
			expect(stats.recentErrors[1].error).toBe(error2)
		})
	})

	describe('错误监听器', () => {
		it('应该能够添加和移除错误监听器', () => {
			let callCount = 0
			const listener = () => {
				callCount++
			}

			const remove = bleErrorHandler.addErrorListener(listener)

			bleErrorHandler.handle(new Error('Test error'))

			remove()

			bleErrorHandler.handle(new Error('Test error 2'))

			expect(callCount).toBe(1)
		})

		it('应该在错误发生时调用监听器', () => {
			let receivedError: BleError | null = null
			const listener = (error: BleError) => {
				receivedError = error
			}

			bleErrorHandler.addErrorListener(listener)

			const error = new BleConnectionError('Test error')
			bleErrorHandler.handle(error)

			expect(receivedError).toBe(error)
		})
	})

	describe('重试机制', () => {
		it('应该在第 3 次尝试时成功', async () => {
			let attempts = 0
			const operation = async () => {
				attempts++
				if (attempts < 3) {
					throw new BleConnectionError('Connection failed')
				}
				return 'success'
			}

			const result = await withRetry(operation, {
				maxRetries: 3,
				initialDelay: 10,
				shouldRetry: (error) => error.retryable
			})

			expect(result).toBe('success')
			expect(attempts).toBe(3)
		})

		it('应该在达到最大重试次数后抛出错误', async () => {
			const operation = async () => {
				throw new BleConnectionError('Connection failed')
			}

			let errorThrown = false
			try {
				await withRetry(operation, {
					maxRetries: 2,
					initialDelay: 10
				})
			} catch (error) {
				errorThrown = true
			}

			expect(errorThrown).toBe(true)
		})

		it('不应该重试不可重试的错误', async () => {
			let attempts = 0
			const operation = async () => {
				attempts++
				throw new BlePermissionError('Permission denied')
			}

			try {
				await withRetry(operation, {
					maxRetries: 3,
					initialDelay: 10
				})
			} catch (_) {}

			expect(attempts).toBe(1)
		})

		it('应该调用 onRetry 回调', async () => {
			let retryCount = 0
			const operation = async () => {
				throw new BleConnectionError('Connection failed')
			}

			try {
				await withRetry(operation, {
					maxRetries: 2,
					initialDelay: 10,
					onRetry: (error, attempt) => {
						retryCount = attempt
					}
				})
			} catch (_) {}

			expect(retryCount).toBe(1)
		})

		it('应该使用指数退避计算延迟', async () => {
			const delays: number[] = []
			const operation = async () => {
				throw new BleConnectionError('Connection failed')
			}

			try {
				await withRetry(operation, {
					maxRetries: 3,
					initialDelay: 100,
					backoffMultiplier: 2,
					jitterFactor: 0, // 禁用抖动以获得确定的结果
					onRetry: () => {
						delays.push(Date.now())
					}
				})
			} catch (_) {}

			// 验证延迟大致符合指数增长（允许一些误差）
			if (delays.length >= 2) {
				const firstDelay = delays[1] - delays[0]
				const secondDelay = delays[2] - delays[1]
				// 第二次延迟应该是第一次的约 2 倍
				expect(secondDelay).toBeGreaterThan(firstDelay * 1.5)
				expect(secondDelay).toBeLessThan(firstDelay * 2.5)
			}
		})
	})

	describe('便捷函数', () => {
		it('handleBleError 应该处理错误', () => {
			const error = new Error('Test')
			const handled = handleBleError(error)

			expect(handled).toBeInstanceOf(BleError)
		})

		it('应该能够创建不同类型的错误', () => {
			const connError = bleErrorHandler.createConnectionError('Failed')
			expect(connError).toBeInstanceOf(BleConnectionError)

			const timeoutError = bleErrorHandler.createTimeoutError('Timeout')
			expect(timeoutError).toBeInstanceOf(BleTimeoutError)

			const permError = bleErrorHandler.createPermissionError('No permission')
			expect(permError).toBeInstanceOf(BlePermissionError)

			const dataError = bleErrorHandler.createDataError('Corrupted')
			expect(dataError).toBeInstanceOf(BleDataError)
		})
	})
})
