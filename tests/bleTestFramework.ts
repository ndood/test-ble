/**
 * BLE 单元测试框架
 *
 * 设计原则：
 * 1. 简单易用，不依赖外部测试框架
 * 2. 支持 uni-app 环境
 * 3. 提供清晰的断言和报告
 * 4. 支持 beforeEach/afterEach 钩子
 */

// ========== 类型定义 ==========

/**
 * 测试用例
 */
interface TestCase {
	name: string
	fn: (context: TestContext) => Promise<void> | void
	timeout?: number
	skip?: boolean
	only?: boolean
}

/**
 * 测试套件
 */
interface TestSuite {
	name: string
	tests: TestCase[]
	beforeAll?: () => Promise<void> | void
	afterAll?: () => Promise<void> | void
	beforeEach?: () => Promise<void> | void
	afterEach?: () => Promise<void> | void
}

/**
 * 测试上下文
 */
interface TestContext {
	suite: string
	test: string
	skip: () => void
	done: (error?: any) => void
}

/**
 * 测试结果
 */
interface TestResult {
	suite: string
	test: string
	status: 'passed' | 'failed' | 'skipped'
	error?: any
	duration: number
}

/**
 * 测试统计
 */
export interface TestStats {
	total: number
	passed: number
	failed: number
	skipped: number
	duration: number
	suites: {
		name: string
		total: number
		passed: number
		failed: number
		skipped: number
	}[]
}

// ========== 断言工具 ==========

/**
 * 断言错误
 */
export class AssertionError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'AssertionError'
	}
}

/**
 * 断言工具类
 */
export const expect = (actual: any) => ({
	toBe: (expected: any) => {
		if (actual !== expected) {
			throw new AssertionError(`Expected ${JSON.stringify(actual)} to be ${JSON.stringify(expected)}`)
		}
	},
	toEqual: (expected: any) => {
		if (JSON.stringify(actual) !== JSON.stringify(expected)) {
			throw new AssertionError(`Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`)
		}
	},
	toBeTruthy: () => {
			if (!actual) {
				throw new AssertionError(`Expected ${JSON.stringify(actual)} to be truthy`)
			}
	},
	toBeFalsy: () => {
			if (actual) {
				throw new AssertionError(`Expected ${JSON.stringify(actual)} to be falsy`)
			}
		},
	toBeNull: () => {
			if (actual !== null) {
				throw new AssertionError(`Expected ${JSON.stringify(actual)} to be null`)
			}
		},
	toBeUndefined: () => {
			if (actual !== undefined) {
				throw new AssertionError(`Expected ${JSON.stringify(actual)} to be undefined`)
			}
		},
	toBeGreaterThan: (expected: number) => {
			if (typeof actual !== 'number' || actual <= expected) {
				throw new AssertionError(`Expected ${actual} to be greater than ${expected}`)
			}
		},
	toBeLessThan: (expected: number) => {
			if (typeof actual !== 'number' || actual >= expected) {
				throw new AssertionError(`Expected ${actual} to be less than ${expected}`)
			}
		},
	toContain: (expected: any) => {
			const contains = Array.isArray(actual)
				? actual.includes(expected)
				: typeof actual === 'string' && actual.includes(expected)
			if (!contains) {
				throw new AssertionError(`Expected ${JSON.stringify(actual)} to contain ${JSON.stringify(expected)}`)
			}
		},
	toThrow: (expectedError?: string | RegExp) => {
			let didThrow = false
			let error: any = null

			try {
				if (typeof actual === 'function') {
					actual()
				}
			} catch (e) {
				didThrow = true
				error = e
			}

			if (!didThrow) {
				throw new AssertionError(`Expected function to throw`)
			}

			if (expectedError) {
				const errorMessage = String(error?.message || error)
				if (typeof expectedError === 'string') {
					if (!errorMessage.includes(expectedError)) {
						throw new AssertionError(`Expected error message to include "${expectedError}", got "${errorMessage}"`)
					}
				} else if (expectedError instanceof RegExp) {
					if (!expectedError.test(errorMessage)) {
						throw new AssertionError(`Expected error message to match ${expectedError}, got "${errorMessage}"`)
					}
				}
			}
		},
	// 数组长度断言
	toHaveLength: (expected: number) => {
			if (!Array.isArray(actual) || actual.length !== expected) {
				throw new AssertionError(`Expected array to have length ${expected}, got ${actual?.length}`)
			}
		},
	// 对象属性断言
	toHaveProperty: (property: string, value?: any) => {
		if (typeof actual !== 'object' || actual === null) {
			throw new AssertionError(`Expected ${JSON.stringify(actual)} to be an object`)
		}
		if (!(property in actual)) {
			throw new AssertionError(`Expected object to have property "${property}"`)
		}
		if (value !== undefined && actual[property] !== value) {
			throw new AssertionError(`Expected property "${property}" to be ${JSON.stringify(value)}, got ${JSON.stringify(actual[property])}`)
		}
	}
})

// ========== 测试框架 ==========

class BleTestFramework {
	private suites: TestSuite[] = []
	private currentSuite: TestSuite | null = null
	private results: TestResult[] = []

	/**
	 * 创建测试套件
	 */
	describe(name: string, fn: () => void): void {
		const suite: TestSuite = {
			name,
			tests: []
		}

		this.suites.push(suite)
		this.currentSuite = suite

		try {
			fn()
		} finally {
			this.currentSuite = null
		}
	}

	/**
	 * 创建测试用例
	 */
	it(name: string, fn: (context: TestContext) => Promise<void> | void, options?: { timeout?: number; skip?: boolean; only?: boolean }): void {
		if (!this.currentSuite) {
			throw new Error('Test must be inside a describe block')
		}

		this.currentSuite.tests.push({
			name,
			fn,
			timeout: options?.timeout || 5000,
			skip: options?.skip || false,
			only: options?.only || false
		})
	}

	/**
	 * 跳过测试
	 */
	skip(name: string, fn: (context: TestContext) => Promise<void> | void): void {
		this.it(name, fn, { skip: true })
	}

	/**
	 * 只运行此测试
	 */
	only(name: string, fn: (context: TestContext) => Promise<void> | void): void {
		this.it(name, fn, { only: true })
	}

	/**
	 * 设置所有测试前的钩子
	 */
	beforeAll(fn: () => Promise<void> | void): void {
		if (!this.currentSuite) {
			throw new Error('beforeAll must be inside a describe block')
		}
		this.currentSuite.beforeAll = fn
	}

	/**
	 * 设置所有测试后的钩子
	 */
	afterAll(fn: () => Promise<void> | void): void {
		if (!this.currentSuite) {
			throw new Error('afterAll must be inside a describe block')
		}
		this.currentSuite.afterAll = fn
	}

	/**
	 * 设置每个测试前的钩子
	 */
	beforeEach(fn: () => Promise<void> | void): void {
		if (!this.currentSuite) {
			throw new Error('beforeEach must be inside a describe block')
		}
		this.currentSuite.beforeEach = fn
	}

	/**
	 * 设置每个测试后的钩子
	 */
	afterEach(fn: () => Promise<void> | void): void {
		if (!this.currentSuite) {
			throw new Error('afterEach must be inside a describe block')
		}
		this.currentSuite.afterEach = fn
	}

	/**
	 * 运行所有测试
	 */
	async runAll(): Promise<TestStats> {
		const startTime = Date.now()
		this.results = []

		// 检查是否有 only 标记的测试
		const hasOnlyTests = this.suites.some(suite =>
			suite.tests.some(test => test.only)
		)

		for (const suite of this.suites) {
			const suiteResult = await this.runSuite(suite, hasOnlyTests)
			this.results.push(...suiteResult)
		}

		const duration = Date.now() - startTime
		return this.calculateStats(duration)
	}

	/**
	 * 运行单个测试套件
	 */
	private async runSuite(suite: TestSuite, runOnlyIfHasOnly: boolean): Promise<TestResult[]> {
		const suiteResults: TestResult[] = []

		// 运行 beforeAll 钩子
		if (suite.beforeAll) {
			try {
				await suite.beforeAll()
			} catch (error) {
				console.error(`[BleTest] ${suite.name} beforeAll failed`, error)
				return suiteResults
			}
		}

		// 运行每个测试
		for (const test of suite.tests) {
			// 跳过测试
			if (test.skip || (runOnlyIfHasOnly && !test.only)) {
				suiteResults.push({
					suite: suite.name,
					test: test.name,
					status: 'skipped',
					duration: 0
				})
				continue
			}

			// 运行测试
			const result = await this.runTest(suite, test)
			suiteResults.push(result)
		}

		// 运行 afterAll 钩子
		if (suite.afterAll) {
			try {
				await suite.afterAll()
			} catch (error) {
				console.error(`[BleTest] ${suite.name} afterAll failed`, error)
			}
		}

		return suiteResults
	}

	/**
	 * 运行单个测试
	 */
	private async runTest(suite: TestSuite, test: TestCase): Promise<TestResult> {
		const startTime = Date.now()

		// 运行 beforeEach 钩子
		if (suite.beforeEach) {
			try {
				await suite.beforeEach()
			} catch (error) {
				console.error(`[BleTest] ${suite.name} ${test.name} beforeEach failed`, error)
				return {
					suite: suite.name,
					test: test.name,
					status: 'failed',
					error,
					duration: Date.now() - startTime
				}
			}
		}

		// 运行测试函数
		let result: TestResult
		try {
			const context: TestContext = {
				suite: suite.name,
				test: test.name,
				skip: () => {
					throw new Error('skip() not supported in async tests')
				},
				done: (error?: any) => {
					if (error) throw error
				}
			}

			await this.runWithTimeout(test.fn(context), test.timeout || 5000)

			result = {
				suite: suite.name,
				test: test.name,
				status: 'passed',
				duration: Date.now() - startTime
			}
		} catch (error) {
			result = {
				suite: suite.name,
				test: test.name,
				status: error instanceof AssertionError ? 'failed' : 'failed',
				error,
				duration: Date.now() - startTime
			}
		}

		// 运行 afterEach 钩子
		if (suite.afterEach) {
			try {
				await suite.afterEach()
			} catch (afterEachError) {
				console.error(`[BleTest] ${suite.name} ${test.name} afterEach failed`, afterEachError)
				// 如果测试原本通过，现在标记为失败
				if (result.status === 'passed') {
					result.status = 'failed'
					result.error = afterEachError
				}
			}
		}

		return result
	}

	/**
	 * 带超时的运行
	 */
	private async runWithTimeout(fn: Promise<void> | void, timeout: number): Promise<void> {
		return Promise.race([
			Promise.resolve(fn),
			new Promise<void>((_, reject) => {
				setTimeout(() => reject(new Error(`Test timeout after ${timeout}ms`)), timeout)
			})
		])
	}

	/**
	 * 计算测试统计
	 */
	private calculateStats(duration: number): TestStats {
		const stats: TestStats = {
			total: this.results.length,
			passed: 0,
			failed: 0,
			skipped: 0,
			duration,
			suites: []
		}

		// 计算总体统计
		for (const result of this.results) {
			if (result.status === 'passed') stats.passed++
			else if (result.status === 'failed') stats.failed++
			else if (result.status === 'skipped') stats.skipped++
		}

		// 计算每个套件的统计
		for (const suite of this.suites) {
			const suiteResults = this.results.filter(r => r.suite === suite.name)
			stats.suites.push({
				name: suite.name,
				total: suiteResults.length,
				passed: suiteResults.filter(r => r.status === 'passed').length,
				failed: suiteResults.filter(r => r.status === 'failed').length,
				skipped: suiteResults.filter(r => r.status === 'skipped').length
			})
		}

		return stats
	}

	/**
	 * 打印测试结果
	 */
	printResults(stats: TestStats): void {
		console.log('\n========================================')
		console.log('BLE 测试结果')
		console.log('========================================')
		console.log(`总计: ${stats.total} | 通过: ${stats.passed} | 失败: ${stats.failed} | 跳过: ${stats.skipped}`)
		console.log(`耗时: ${stats.duration}ms`)
		console.log('----------------------------------------')

		// 打印每个套件的结果
		for (const suiteStats of stats.suites) {
			const status = suiteStats.failed > 0 ? '❌' : suiteStats.skipped > 0 ? '⚠️ ' : '✅'
			console.log(`${status} ${suiteStats.name}: ${suiteStats.passed}/${suiteStats.total} 通过`)
		}

		console.log('========================================\n')

		// 打印失败的测试详情
		const failedResults = this.results.filter(r => r.status === 'failed')
		if (failedResults.length > 0) {
			console.log('失败的测试:')
			console.log('----------------------------------------')
			for (const result of failedResults) {
				console.log(`❌ ${result.suite} > ${result.test}`)
				console.log(`   ${result.error?.message || result.error}`)
				if (result.error?.stack) {
					console.log(result.error.stack.split('\n').slice(1, 3).join('\n'))
				}
			}
			console.log('----------------------------------------\n')
		}
	}
}

// ========== 导出全局实例 ==========

const testFramework = new BleTestFramework()

// ========== 导出便捷函数 ==========

export const describe = testFramework.describe.bind(testFramework)
export const it = testFramework.it.bind(testFramework)
export const skip = testFramework.skip.bind(testFramework)
export const only = testFramework.only.bind(testFramework)
export const beforeAll = testFramework.beforeAll.bind(testFramework)
export const afterAll = testFramework.afterAll.bind(testFramework)
export const beforeEach = testFramework.beforeEach.bind(testFramework)
export const afterEach = testFramework.afterEach.bind(testFramework)

/**
 * 运行所有测试并打印结果
 */
export async function runBleTests(): Promise<TestStats> {
	const stats = await testFramework.runAll()
	testFramework.printResults(stats)
	return stats
}
