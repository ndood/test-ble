/**
 * Jest 配置文件
 */

module.exports = {
	// 使用 ts-jest preset
	preset: 'ts-jest',

	// 测试环境
	testEnvironment: 'node',

	// 扩展环境以支持 @jest/globals
	// @jest/globals 自动提供 describe, it, expect, jest, vi 等全局变量

	// 测试文件匹配模式
	testMatch: [
		'**/tests/**/*.test.ts',
		'**/tests/**/*.spec.ts'
	],

	// 转译配置
	transform: {
		'^\\.tsx?$': ['ts-jest', {
			tsconfig: 'tsconfig.test.json'
		}]
	},

	// 模块路径映射
	moduleNameMapper: {
		'^@/(.*)$': '<rootDir>/$1'
	},

	// 覆盖率配置
	collectCoverageFrom: [
		'utils/**/*.ts',
		'!utils/**/*.d.ts',
		'!utils/**/*.test.ts'
	],

	// 覆盖率阈值
	coverageThreshold: {
		global: {
			branches: 60,
			functions: 60,
			lines: 60,
			statements: 60
		}
	},

	// 超时时间
	testTimeout: 10000,

	// 清除模拟
	clearMocks: true,
	resetMocks: true,
	restoreMocks: true,

	// 详细输出
	verbose: true,

	// 全局设置
	setupFiles: ['<rootDir>/tests/setup.ts'],

	// 忽略模式
	testPathIgnorePatterns: [
		'/node_modules/',
		'/dist/'
	],

	// 转换忽略模式（处理 ES 模块）
	transformIgnorePatterns: [
		'node_modules/(?!(crypto-es|@dcloudio)/)'
	],

	// 模块目录
	moduleDirectories: [
		'node_modules',
		'utils'
	]
}
