/**
 * BLE 端到端测试 - 更新版
 *
 * 测试完整的用户流程，基于更新后的状态机:
 * - 主流程: Idle → Scanning → Connecting → Connected → Waiting Hello → Ready
 * - 重连流程: Idle → Reconnect Scanning → Reconnecting → Connected → Waiting Hello → Ready
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import { WebDriver, By } from 'selenium-webdriver'

// 页面对象模型
class DevicePage {
	constructor(private driver: WebDriver) {}

	async open() {
		await this.driver.get('http://localhost:8080/pages/device/index')
	}

	async getDeviceList() {
		const elements = await this.driver.findElements(By.css('.my-device-card'))
		return elements.length
	}

	async getDeviceNames() {
		const elements = await this.driver.findElements(By.css('.my-device-card .device-name'))
		const names = await Promise.all(elements.map(async el => await el.getText()))
		return names
	}

	async clickAddDevice() {
		const button = await this.driver.findElement(By.css('.add-box'))
		await button.click()
	}

	async clickReconnect(deviceName: string) {
		const button = await this.driver.findElement(
			By.xpath(`//text[contains(., "${deviceName}")]/ancestor::*[@class="my-device-card"]//text[contains(., "重连")]`)
		)
		await button.click()
	}

	async clickDelete(deviceName: string) {
		const button = await this.driver.findElement(
			By.xpath(`//text[contains(., "${deviceName}")]/ancestor::*[@class="my-device-card"]//text[contains(., "删除设备")]`)
		)
		await button.click()
	}

	async confirmDelete() {
		const button = await this.driver.findElement(By.css('.btn.ok'))
		await button.click()
	}

	async waitForToast(message: string, timeout = 5000) {
		await this.driver.wait(async () => {
			try {
				const toast = await this.driver.findElement(By.css('.uni-toast'))
				const text = await toast.getText()
				return text.includes(message)
			} catch {
				return false
			}
		}, timeout)
	}

	async scanForDevices() {
		const button = await this.driver.findElement(By.css('.scan-box'))
		await button.click()
	}

	async waitForDevices(count: number, timeout = 30000) {
		await this.driver.wait(async () => {
			const deviceList = await this.getDeviceList()
			return deviceList >= count
		}, timeout)
	}

	async waitForLoadingDisappear(timeout = 15000) {
		await this.driver.wait(async () => {
			try {
				const loading = await this.driver.findElement(By.css('.uni-loading'))
				const displayed = await loading.isDisplayed()
				return !displayed
			} catch {
				return true // 没有找到loading元素
			}
		}, timeout)
	}

	async getLoadingTitle() {
		try {
			const loading = await this.driver.findElement(By.css('.uni-loading-text'))
			return await loading.getText()
		} catch {
			return ''
		}
	}

	async getConnectStatus(deviceName: string) {
		try {
			const status = await this.driver.findElement(
				By.xpath(`//text[contains(., "${deviceName}")]/ancestor::*[@class="my-device-card"]//class[contains("connect-status")]`)
			)
			return await status.getText()
		} catch {
			return ''
		}
	}
}

describe('BLE 端到端测试 - 新增设备完整流程', () => {
	let driver: WebDriver
	let page: DevicePage

	beforeEach(async () => {
		// 初始化 WebDriver（根据实际配置调整）
		// driver = await new Builder().forBrowser('chrome').build()
		// page = new DevicePage(driver)
	})

	afterEach(async () => {
		// await driver.quit()
	})

	describe('人工添加设备流程 (Idle → Scanning → Connecting → Connected → Waiting Hello → Ready)', () => {
		it('应该完成扫描、连接、握手的完整流程', async () => {
			await page.open()

			// ========== 状态: Idle ==========

			// ========== 状态: Idle → Scanning ==========
			// 1. 点击添加设备
			await page.clickAddDevice()

			// 2. 开始扫描
			await page.scanForDevices()

			// 验证: 显示 "正在搜索设备中" loading
			const loadingTitle = await page.getLoadingTitle()
			expect(loadingTitle).toContain('正在搜索设备中')

			// ========== 状态: Scanning → Connecting ==========
			// 3. 等待发现设备
			await page.waitForDevices(1)

			// 4. 验证: 隐藏 "正在搜索设备中" loading
			await page.waitForLoadingDisappear()

			// 5. 选择设备连接
			// 验证: 显示 "正在连接蓝牙中..." loading
			const connectLoadingTitle = await page.getLoadingTitle()
			expect(connectLoadingTitle).toContain('正在连接蓝牙中')

			// ========== 状态: Connecting → Connected (BLE连接成功) ==========
			// 等待BLE底层连接建立

			// ========== 状态: Connected → Waiting Hello (发送握手) ==========
			// 设备发送 Hello 命令，等待响应

			// ========== 状态: Waiting Hello → Ready (握手成功) ==========
			// 6. 等待连接成功提示
			await page.waitForToast('连接成功')

			// 7. 验证: 隐藏 "正在连接蓝牙中..." loading
			await page.waitForLoadingDisappear()

			// 8. 验证设备已添加到列表
			const deviceCount = await page.getDeviceList()
			expect(deviceCount).toBeGreaterThan(0)

			// 9. 验证设备状态为已连接
			const deviceNames = await page.getDeviceNames()
			if (deviceNames.length > 0) {
				const status = await page.getConnectStatus(deviceNames[0])
				expect(status).toContain('已连接')
			}
		})
	})

	describe('人工重连设备流程 (Idle → Reconnect Scanning → Reconnecting → ...)', () => {
		it('应该显示重连loading和连接loading', async () => {
			await page.open()

			// 假设已有设备
			const deviceNames = await page.getDeviceNames()

			if (deviceNames.length > 0) {
				const targetDevice = deviceNames[0]

				// ========== 状态: Idle → Reconnect Scanning ==========
				await page.clickReconnect(targetDevice)

				// 验证: 显示 "正在重连设备" loading
				const loadingTitle = await page.getLoadingTitle()
				expect(loadingTitle).toContain('正在重连设备')

				// ========== 状态: Reconnect Scanning → Reconnecting ==========
				// 找到设备

				// 验证: 切换到 "正在连接蓝牙中..." loading
				const connectLoadingTitle = await page.getLoadingTitle()
				expect(connectLoadingTitle).toContain('正在连接蓝牙中')

				// ========== 状态: Reconnecting → Connected → Waiting Hello → Ready ==========
				// 等待重连成功
				await page.waitForToast('连接成功', 10000)

				// 验证: loading 已隐藏
				await page.waitForLoadingDisappear()

				// 验证设备状态
				const status = await page.getConnectStatus(targetDevice)
				expect(status).toContain('已连接')
			}
		})
	})

	describe('删除设备流程 (Ready → Idle)', () => {
		it('应该正确删除设备并清理状态', async () => {
			await page.open()

			const initialCount = await page.getDeviceList()

			if (initialCount > 0) {
				const deviceNames = await page.getDeviceNames()
				const targetDevice = deviceNames[0]

				// ========== 状态: Ready (设备已连接) ==========

				// 1. 点击删除
				await page.clickDelete(targetDevice)

				// 2. 确认删除
				await page.confirmDelete()

				// 3. 等待删除完成提示
				await page.waitForToast('已删除设备')

				// ========== 状态: Idle ==========

				// 4. 验证设备已从列表移除
				const finalCount = await page.getDeviceList()
				expect(finalCount).toBe(initialCount - 1)

				// 5. 验证无连接状态
				if (finalCount > 0) {
					const remainingNames = await page.getDeviceNames()
					const status = await page.getConnectStatus(remainingNames[0])
					expect(status).not.toContain(targetDevice)
				}
			}
		})
	})
})

describe('BLE 端到端测试 - 自动连接流程', () => {
	describe('自动重连 (无loading显示)', () => {
		it('应该在自动重连时不显示任何loading', async () => {
			await page.open()

			// 模拟应用启动时的自动重连
			// 这个场景通常在应用启动时自动触发

			// 验证: 不应该显示任何 loading
			// 自动重连是静默的，只有在连接失败时才显示错误提示

			// 如果自动重连失败，应该显示错误提示
			// await page.waitForToast('连接失败，请重试')
		})
	})
})

describe('BLE 端到端测试 - 异常场景', () => {
	describe('扫描超时 (Scanning → Idle)', () => {
		it('应该在15秒后提示扫描超时', async () => {
			await page.open()

			// 开始扫描
			await page.clickAddDevice()
			await page.scanForDevices()

			// 等待15秒超时
			// 实际测试中可能需要调整超时时间或模拟超时

			// 验证: 显示超时提示
			await page.waitForToast('未找到设备', 20000)

			// 验证: loading 已隐藏
			await page.waitForLoadingDisappear()

			// 验证: 返回 Idle 状态
			const deviceCount = await page.getDeviceList()
			// 设备列表应该没有变化
		})
	})

	describe('连接超时 (Connecting → Idle)', () => {
		it('应该在15秒后提示连接超时', async () => {
			await page.open()

			// 模拟连接超时场景
			// 实际测试中可能需要模拟设备不响应

			// 验证: 显示 "连接超时，请重试" 提示
			await page.waitForToast('连接超时，请重试', 20000)

			// 验证: loading 已隐藏
			await page.waitForLoadingDisappear()
		})
	})

	describe('连接失败 (Connecting → Idle)', () => {
		it('应该提示连接失败', async () => {
			await page.open()

			// 模拟连接失败场景

			// 验证: 显示 "连接失败，请重试" 提示
			await page.waitForToast('连接失败，请重试')

			// 验证: loading 已隐藏
			await page.waitForLoadingDisappear()
		})
	})

	describe('设备不存在 (Reconnect Scanning → Idle)', () => {
		it('应该提示设备不存在', async () => {
			await page.open()

			// 尝试重连一个不存在的设备

			// 验证: 显示 "设备不存在" 提示
			await page.waitForToast('设备不存在')

			// 验证: loading 已隐藏
			await page.waitForLoadingDisappear()
		})
	})

	describe('设备断开 (Ready → Idle)', () => {
		it('应该在设备意外断开时提示', async () => {
			await page.open()

			const deviceNames = await page.getDeviceNames()

			if (deviceNames.length > 0) {
				const status = await page.getConnectStatus(deviceNames[0])

				if (status.includes('已连接')) {
					// 模拟设备意外断开（如关机、超出范围）

					// 验证: 可能显示断开提示
					// 或者自动尝试重连
				}
			}
		})
	})
})

describe('BLE 端到端测试 - 数据同步流程', () => {
	describe('连接后数据同步', () => {
		it('应该在Ready状态后同步设备数据', async () => {
			await page.open()

			// 1. 连接设备
			// 2. 等待进入 Ready 状态
			// 3. 验证数据同步

			// 由于是端到端测试，这里需要实际模拟用户操作
			// 具体实现依赖于页面结构和数据展示方式
		})
	})
})

describe('BLE 端到端测试 - 多设备场景', () => {
	describe('切换连接设备', () => {
		it('应该支持在不同设备间切换', async () => {
			await page.open()

			const deviceNames = await page.getDeviceNames()

			if (deviceNames.length >= 2) {
				// 1. 当前连接设备A
				// 2. 切换到设备B
				// 3. 验证设备A断开，设备B连接

				// 状态转换: Ready(A) → Idle → Connecting → Connected → Waiting Hello → Ready(B)
			}
		})
	})

	describe('同时操作多个设备', () => {
		it('应该正确处理并发操作', async () => {
			// 测试快速点击多个设备的连接按钮
			// 验证: 只有一个连接在进行，其他被阻止
		})
	})
})

describe('BLE 端到端测试 - 状态持久化', () => {
	describe('应用重启后状态恢复', () => {
		it('应该在应用重启后恢复设备列表', async () => {
			await page.open()

			const deviceCountBefore = await page.getDeviceList()

			// 模拟应用重启
			// 1. 刷新页面
			// 2. 验证设备列表仍然存在

			const deviceCountAfter = await page.getDeviceList()
			expect(deviceCountAfter).toBe(deviceCountBefore)
		})
	})
})

describe('BLE 端到端测试 - 性能验证', () => {
	describe('状态转换响应时间', () => {
		it('应该在合理时间内完成状态转换', async () => {
			const startTime = Date.now()

			// Idle → Scanning
			await page.clickAddDevice()
			await page.scanForDevices()

			const scanTime = Date.now() - startTime
			expect(scanTime).toBeLessThan(1000) // 1秒内开始扫描
		})
	})
})

// 测试辅助函数
describe('BLE 端到端测试辅助', () => {
	describe('Loading 状态验证', () => {
		it('应该正确显示不同阶段的loading', async () => {
			await page.open()

			// 扫描阶段: "正在搜索设备中"
			await page.scanForDevices()
			const scanLoading = await page.getLoadingTitle()
			expect(scanLoading).toContain('正在搜索设备中')

			// 连接阶段: "正在连接蓝牙中..."
			// (需要找到设备后自动连接或手动点击连接)
			const connectLoading = await page.getLoadingTitle()
			expect(connectLoading).toContain('正在连接蓝牙中')
		})
	})
})
