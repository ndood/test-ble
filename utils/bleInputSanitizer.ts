/**
 * BLE 输入安全验证器
 *
 * 防止XSS、注入攻击等安全问题
 * 对设备名称等用户输入进行验证和清理
 */

import { logger } from './bleLogger'

/**
 * 验证规则
 */
export interface ValidationRule {
	allowEmpty: boolean
	minLength: number
	maxLength: number
	allowedChars?: RegExp
	forbiddenChars?: RegExp
	forbiddenPatterns?: RegExp[]
}

/**
 * 验证结果
 */
export interface ValidationResult {
	valid: boolean
	sanitized: string
	errors: string[]
	warnings: string[]
}

/**
 * 输入清理器配置
 */
export interface InputSanitizerConfig {
	enableXSSProtection: boolean
	enableSQLInjectionProtection: boolean
	enablePathTraversalProtection: boolean
	maxLength: number
	trimWhitespace: boolean
	normalizeUnicode: boolean
}

/**
 * 默认设备名称验证规则
 */
const DEFAULT_DEVICE_NAME_RULE: ValidationRule = {
	allowEmpty: false,
	minLength: 1,
	maxLength: 100,
	forbiddenChars: /[\x00-\x1F\x7F]/,  // 控制字符
	forbiddenPatterns: [
		/<[^>]*>/,           // HTML标签
		/javascript:/i,      // JavaScript协议
		/on\w+\s*=/i,        // 事件处理器
		/<script/i,          // Script标签
	]
}

/**
 * 输入安全验证器
 */
export class InputSanitizer {
	private config: InputSanitizerConfig

	constructor(config?: Partial<InputSanitizerConfig>) {
		this.config = {
			enableXSSProtection: true,
			enableSQLInjectionProtection: true,
			enablePathTraversalProtection: true,
			maxLength: 1000,
			trimWhitespace: true,
			normalizeUnicode: true,
			...config
		}
	}

	/**
	 * 清理HTML特殊字符
	 */
	private escapeHtml(text: string): string {
		const htmlEscapes: Record<string, string> = {
			'&': '&amp;',
			'<': '&lt;',
			'>': '&gt;',
			'"': '&quot;',
			"'": '&#x27;',
			'/': '&#x2F;'
		}

		return text.replace(/[&<>"'/]/g, char => htmlEscapes[char] || char)
	}

	/**
	 * 清理SQL注入字符
	 */
	private escapeSql(text: string): string {
		// 移除常见的SQL注入模式
		const sqlPatterns = [
			/--/g,           // SQL注释
			/;/g,            // 语句分隔符
			/\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|EXEC)\b/gi,  // SQL关键字
			/'/g,            // 单引号
			/"/g,            // 双引号
		]

		let sanitized = text
		for (const pattern of sqlPatterns) {
			sanitized = sanitized.replace(pattern, '')
		}

		return sanitized
	}

	/**
	 * 清理路径遍历字符
	 */
	private escapePathTraversal(text: string): string {
		return text.replace(/\.\./g, '').replace(/[\/\\]/g, '')
	}

	/**
	 * 移除控制字符
	 */
	private removeControlChars(text: string): string {
		return text.replace(/[\x00-\x1F\x7F]/g, '')
	}

	/**
	 * 规范化Unicode字符
	 */
	private normalizeUnicode(text: string): string {
		// 移除零宽字符
		return text
			.replace(/[\u200B-\u200D\uFEFF]/g, '')  // 零宽字符
			.replace(/\uFFF0/g, '')                 // 其他不可见字符
	}

	/**
	 * 验证输入
	 */
	validate(input: string, rule: ValidationRule): ValidationResult {
		const errors: string[] = []
		const warnings: string[] = []

		// 检查空值
		if (!rule.allowEmpty && !input) {
			errors.push('输入不能为空')
			return { valid: false, sanitized: input, errors, warnings }
		}

		// 检查长度
		if (input.length < rule.minLength) {
			errors.push(`输入长度不能少于${rule.minLength}个字符`)
		}

		if (input.length > rule.maxLength) {
			errors.push(`输入长度不能超过${rule.maxLength}个字符`)
		}

		// 检查禁止字符
		if (rule.forbiddenChars && rule.forbiddenChars.test(input)) {
			errors.push('输入包含非法字符')
		}

		// 检查禁止模式
		if (rule.forbiddenPatterns) {
			for (const pattern of rule.forbiddenPatterns) {
				if (pattern.test(input)) {
					errors.push(`输入包含非法格式: ${pattern.source}`)
				}
			}
		}

		// 检查允许字符
		if (rule.allowedChars && !rule.allowedChars.test(input)) {
			warnings.push('输入包含非常规字符')
		}

		return {
			valid: errors.length === 0,
			sanitized: input,
			errors,
			warnings
		}
	}

	/**
	 * 清理输入
	 */
	sanitize(input: string): string {
		let sanitized = input

		// 去除首尾空白
		if (this.config.trimWhitespace) {
			sanitized = sanitized.trim()
		}

		// 规范化Unicode
		if (this.config.normalizeUnicode) {
			sanitized = this.normalizeUnicode(sanitized)
		}

		// 移除控制字符
		sanitized = this.removeControlChars(sanitized)

		// XSS防护
		if (this.config.enableXSSProtection) {
			sanitized = this.escapeHtml(sanitized)
		}

		// SQL注入防护
		if (this.config.enableSQLInjectionProtection) {
			sanitized = this.escapeSql(sanitized)
		}

		// 路径遍历防护
		if (this.config.enablePathTraversalProtection) {
			sanitized = this.escapePathTraversal(sanitized)
		}

		// 限制长度
		if (sanitized.length > this.config.maxLength) {
			sanitized = sanitized.substring(0, this.config.maxLength)
			logger.security.warn('输入长度被截断', {
				originalLength: input.length,
				maxLength: this.config.maxLength
			})
		}

		return sanitized
	}

	/**
	 * 验证并清理设备名称
	 */
	validateAndSanitizeDeviceName(deviceName: string): ValidationResult {
		// 先清理
		const sanitized = this.sanitize(deviceName)

		// 再验证
		const result = this.validate(sanitized, DEFAULT_DEVICE_NAME_RULE)

		return {
			...result,
			sanitized: result.sanitized
		}
	}

	/**
	 * 验证并清理设备ID
	 */
	validateAndSanitizeDeviceId(deviceId: string): ValidationResult {
		const rule: ValidationRule = {
			allowEmpty: false,
			minLength: 1,
			maxLength: 100,
			allowedChars: /^[A-Za-z0-9:-]+$/,
			forbiddenChars: /[\x00-\x1F\x7F]/
		}

		const sanitized = this.sanitize(deviceId)
		const result = this.validate(sanitized, rule)

		return {
			...result,
			sanitized: result.sanitized
		}
	}

	/**
	 * 验证并清理产品ID
	 */
	validateAndSanitizeProductId(productId: string): ValidationResult {
		const rule: ValidationRule = {
			allowEmpty: false,
			minLength: 1,
			maxLength: 50,
			allowedChars: /^[A-Za-z0-9_-]+$/,
			forbiddenChars: /[\x00-\x1F\x7F]/
		}

		const sanitized = this.sanitize(productId)
		const result = this.validate(sanitized, rule)

		return {
			...result,
			sanitized: result.sanitized
		}
	}

	/**
	 * 批量验证和清理
	 */
	batchSanitize(items: Record<string, string>): Record<string, ValidationResult> {
		const results: Record<string, ValidationResult> = {}

		for (const [key, value] of Object.entries(items)) {
			results[key] = {
				valid: true,
				sanitized: this.sanitize(value),
				errors: [],
				warnings: []
			}
		}

		return results
	}

	/**
	 * 检测潜在的安全威胁
 */
	detectSecurityThreats(input: string): {
		hasXSS: boolean
		hasSQLInjection: boolean
		hasPathTraversal: boolean
		hasScriptInjection: boolean
		threatLevel: 'none' | 'low' | 'medium' | 'high'
	} {
		const threats = {
			hasXSS: false,
			hasSQLInjection: false,
			hasPathTraversal: false,
			hasScriptInjection: false,
			threatLevel: 'none' as 'none' | 'low' | 'medium' | 'high'
		}

		// XSS检测
		const xssPatterns = [/<script/i, /javascript:/i, /on\w+\s*=/i]
		for (const pattern of xssPatterns) {
			if (pattern.test(input)) {
				threats.hasXSS = true
				break
			}
		}

		// SQL注入检测
		const sqlPatterns = [/--/, /;\s*(SELECT|INSERT|UPDATE|DELETE)/i, /' OR '/i]
		for (const pattern of sqlPatterns) {
			if (pattern.test(input)) {
				threats.hasSQLInjection = true
				break
			}
		}

		// 路径遍历检测
		if (/\.\./.test(input) || /[\/\\]\.\.[\/\\]/.test(input)) {
			threats.hasPathTraversal = true
		}

		// 脚本注入检测
		if (/<[^>]*\bon\w+\s*=/.test(input)) {
			threats.hasScriptInjection = true
		}

		// 计算威胁等级
		const threatCount = [
			threats.hasXSS,
			threats.hasSQLInjection,
			threats.hasPathTraversal,
			threats.hasScriptInjection
		].filter(Boolean).length

		if (threatCount === 0) {
			threats.threatLevel = 'none'
		} else if (threatCount === 1) {
			threats.threatLevel = 'low'
		} else if (threatCount === 2) {
			threats.threatLevel = 'medium'
		} else {
			threats.threatLevel = 'high'
		}

		return threats
	}
}

/**
 * 全局输入清理器实例
 */
export const inputSanitizer = new InputSanitizer()

/**
 * 便捷函数：验证并清理设备名称
 */
export function validateDeviceName(deviceName: string): ValidationResult {
	return inputSanitizer.validateAndSanitizeDeviceName(deviceName)
}

/**
 * 便捷函数：验证并清理设备ID
 */
export function validateDeviceId(deviceId: string): ValidationResult {
	return inputSanitizer.validateAndSanitizeDeviceId(deviceId)
}

/**
 * 便捷函数：验证并清理产品ID
 */
export function validateProductId(productId: string): ValidationResult {
	return inputSanitizer.validateAndSanitizeProductId(productId)
}

/**
 * 便捷函数：清理输入
 */
export function sanitizeInput(input: string): string {
	return inputSanitizer.sanitize(input)
}

/**
 * 便捷函数：检测安全威胁
 */
export function detectSecurityThreats(input: string) {
	return inputSanitizer.detectSecurityThreats(input)
}
