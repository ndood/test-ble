/**
 * BLE 测试运行器
 *
 * 用于在开发环境中运行单元测试
 */

import { runBleTests } from './bleTestFramework'

// 导入所有测试文件
import './bleStateMachine.test'
import './bleErrorHandler.test'
import './bleResourceManager.test'

/**
 * 运行所有 BLE 测试
 * 在调试页面或开发工具中调用此函数
 */
export async function runAllBleTests(): Promise<{
	success: boolean
	stats: ReturnType<typeof runBleTests> | null
	error?: any
}> {
	try {
		console.log('\n========================================')
		console.log('开始运行 BLE 单元测试')
		console.log('========================================\n')

		const stats = await runBleTests()

		const success = stats.failed === 0

		console.log('\n========================================')
		if (success) {
			console.log('✅ 所有测试通过！')
		} else {
			console.log('❌ 部分测试失败，请查看详情')
		}
		console.log('========================================\n')

		return { success, stats }
	} catch (error) {
		console.error('运行测试时出错:', error)
		return { success: false, stats: null, error }
	}
}

/**
 * 在浏览器控制台中运行测试的便捷函数
 * 将此函数暴露到全局 window 对象
 */
export function setupBleTestRunner() {
	if (typeof window !== 'undefined') {
		(window as any).runBleTests = runAllBleTests
		console.log('BLE 测试运行器已就绪')
		console.log('使用 runBleTests() 运行测试')
	}
}

// 自动设置测试运行器（仅在开发环境）
if (process.env.NODE_ENV === 'development') {
	try {
		setupBleTestRunner()
	} catch (_) {
		// 忽略错误（可能不在浏览器环境）
	}
}
