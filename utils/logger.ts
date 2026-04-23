/**
 * 日志工具 - 生产环境自动移除
 * 使用 DCE（死代码消除），打包时 if (__DEV__) 内的代码会被移除
 */
import { __DEV__ } from '@/config/env.config'

type LogPrefix = string | number | boolean

/**
 * 开发环境日志 - 生产环境完全移除
 * @example log('[BLE]', '数据包', packet)
 */
export function log(...args: any[]): void {
	if (__DEV__) {
		console.log(...args)
	}
}

/**
 * 带前缀的日志
 * @example logPrefix('[BLE]', '接收数据', packet)
 */
export function logPrefix(prefix: LogPrefix, ...args: any[]): void {
	if (__DEV__) {
		console.log(prefix, ...args)
	}
}

/**
 * 错误日志 - 保留所有级别（包括生产环境）
 * 用于关键错误，生产环境仍需记录
 * @example logError('[BLE]', '连接失败', error)
 */
export function logError(...args: any[]): void {
	// 错误日志始终输出（生产环境也需要）
	console.error(...args)
}

/**
 * 警告日志 - 开发环境输出
 * @example logWarn('[BLE]', '设备未响应')
 */
export function logWarn(...args: any[]): void {
	if (__DEV__) {
		console.warn(...args)
	}
}

/**
 * 分组日志 - 开发环境输出
 * @example
 * logGroup('[HTTP]', '请求详情', () => {
 *   log('URL:', url)
 *   log('Headers:', headers)
 *   log('Body:', body)
 * })
 */
export function logGroup(label: LogPrefix, title: string, fn: () => void): void {
	if (__DEV__) {
		console.group(label + ' ' + title)
		fn()
		console.groupEnd()
	}
}

/**
 * 表格日志 - 开发环境输出
 * @example logTable(data, '数据列表')
 */
export function logTable(data: any, title?: string): void {
	if (__DEV__) {
		if (title) console.log(title)
		console.table(data)
	}
}

/**
 * 性能测量 - 开发环境输出
 * @example
 * const perf = logPerf('数据上报')
 * await uploadData()
 * perf()  // 输出耗时
 */
export function logPerf(label: LogPrefix): () => void {
	if (!__DEV__) {
		return () => {}
	}
	const start = Date.now()
	console.time(String(label))
	return () => {
		const duration = Date.now() - start
		console.timeEnd(String(label))
		console.log(`${label} 耗时: ${duration}ms`)
	}
}

/**
 * 断言 - 开发环境检查
 * @example assert(condition !== null, 'condition 不能为 null')
 */
export function assert(condition: any, message?: string): void {
	if (__DEV__ && !condition) {
		throw new Error(message || 'Assertion failed')
	}
}

// 导出类型
export type { LogPrefix }
