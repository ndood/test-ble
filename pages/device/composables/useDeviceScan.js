/**
 * 设备扫描 Composable
 *
 * 封装设备扫描相关的逻辑
 * 负责处理：
 * - 启动/停止扫描
 * - 扫描结果管理
 * - 设备过滤
 * - 扫描超时处理
 */

import { ref, computed } from 'vue'
import { bleState } from '@/utils/bleUnifiedState'
import { logger, LogModule } from '@/utils/bleLogger'
import { bleService, BleEvent } from '@/services/BleService'

const logModule = LogModule.SCAN

/**
 * 设备扫描 Composable
 */
export function useDeviceScan() {
	// ========== 本地状态 ==========
	const isScanning = ref(false)
	const scannedDevices = ref([])
	const scanError = ref(null)
	const scanDuration = ref(10000) // 默认扫描 10 秒
	const lastScanTime = ref(null)

	// 扫描定时器
	let scanTimer = null

	// ========== 计算属性 ==========
	const deviceCount = computed(() => scannedDevices.value.length)
	const hasDevices = computed(() => deviceCount.value > 0)
	const scanProgress = computed(() => {
		if (!isScanning.value || !lastScanTime.value) return 0
		const elapsed = Date.now() - lastScanTime.value
		return Math.min(100, (elapsed / scanDuration.value) * 100)
	})

	// ========== 扫描方法 ==========

	/**
	 * 开始扫描设备
	 * @param {Object} options - 扫描选项
	 * @param {number} options.duration - 扫描时长（毫秒）
	 * @param {Array<string>} options.serviceUUIDs - 服务UUID列表
	 * @param {boolean} options.allowDuplicates - 是否允许重复设备
	 */
	async function startScan(options = {}) {
		if (isScanning.value) {
			logger.scan.warn('扫描已在进行中')
			return
		}

		const {
			duration = 10000,
			serviceUUIDs = [],
			allowDuplicates = false
		} = options

		scanDuration.value = duration
		isScanning.value = true
		scannedDevices.value = []
		scanError.value = null
		lastScanTime.value = Date.now()

		logger.scan.info('开始设备扫描', { duration, serviceUUIDs })

		try {
			// 清除之前的定时器
			clearScanTimer()

			// 启动扫描
			await bleService.startScan({
				duration,
				serviceUUIDs,
				allowDuplicates
			})

			// 设置扫描超时
			scanTimer = setTimeout(() => {
				stopScan('timeout')
			}, duration)

			// 监听扫描事件
			setupScanListeners()

		} catch (error) {
			logger.scan.error('启动扫描失败', error)
			scanError.value = error
			isScanning.value = false
			clearScanTimer()
			throw error
		}
	}

	/**
	 * 停止扫描
	 * @param {string} reason - 停止原因
	 */
	function stopScan(reason = 'manual') {
		if (!isScanning.value) {
			return
		}

		logger.scan.info('停止设备扫描', {
			reason,
			deviceCount: deviceCount.value
		})

		isScanning.value = false
		clearScanTimer()

		try {
			bleService.stopScan()
			cleanupScanListeners()
		} catch (error) {
			logger.scan.error('停止扫描失败', error)
		}
	}

	/**
	 * 添加扫描到的设备
	 * @param {Object} device - 设备信息
	 */
	function addDevice(device) {
		if (!device || !device.deviceId) {
			return
		}

		// 检查是否已存在
		const existingIndex = scannedDevices.value.findIndex(
			d => d.deviceId === device.deviceId
		)

		if (existingIndex >= 0) {
			// 更新现有设备信息
			scannedDevices.value[existingIndex] = {
				...scannedDevices.value[existingIndex],
				...device,
				lastSeen: Date.now()
			}
		} else {
			// 添加新设备
			scannedDevices.value.push({
				...device,
				firstSeen: Date.now(),
				lastSeen: Date.now()
			})
		}

		logger.scan.debug('添加扫描到的设备', {
			deviceId: device.deviceId,
			name: device.name || device.deviceName,
			rssi: device.rssi
		})
	}

	/**
	 * 过滤设备列表
	 * @param {Function} predicate - 过滤函数
	 */
	function filterDevices(predicate) {
		if (typeof predicate !== 'function') {
			return scannedDevices.value
		}
		return scannedDevices.value.filter(predicate)
	}

	/**
	 * 根据名称查找设备
	 * @param {string} name - 设备名称
	 */
	function findDeviceByName(name) {
		const normalizedName = String(name || '').toLowerCase().trim()
		return scannedDevices.value.find(device => {
			const deviceName = device.name || device.deviceName || ''
			return deviceName.toLowerCase().includes(normalizedName)
		})
	}

	/**
	 * 根据信号强度排序设备
	 * @param {string} order - 排序顺序 ('asc' | 'desc')
	 */
	function sortByRssi(order = 'desc') {
		const sorted = [...scannedDevices.value].sort((a, b) => {
			const rssiA = a.rssi || -100
			const rssiB = b.rssi || -100
			return order === 'desc' ? rssiB - rssiA : rssiA - rssiB
		})
		return sorted
	}

	/**
	 * 移除过期设备
	 * @param {number} maxAge - 最大年龄（毫秒）
	 */
	function removeStaleDevices(maxAge = 30000) {
		const now = Date.now()
		const before = scannedDevices.value.length

		scannedDevices.value = scannedDevices.value.filter(
			device => (now - device.lastSeen) <= maxAge
		)

		const removed = before - scannedDevices.value.length
		if (removed > 0) {
			logger.scan.debug('移除过期设备', { removed, remaining: scannedDevices.value.length })
		}

		return removed
	}

	/**
	 * 清除扫描结果
	 */
	function clearDevices() {
		scannedDevices.value = []
		logger.scan.debug('清除扫描结果')
	}

	// ========== 内部方法 ==========

	/**
	 * 清除扫描定时器
	 */
	function clearScanTimer() {
		if (scanTimer) {
			clearTimeout(scanTimer)
			scanTimer = null
		}
	}

	/**
	 * 设置扫描事件监听器
	 */
	function setupScanListeners() {
		// 监听设备发现事件
		bleService.on(BleEvent.DEVICE_FOUND, handleDeviceFound)
		// 监听扫描停止事件
		bleService.on(BleEvent.SCAN_STOPPED, handleScanStopped)
	}

	/**
	 * 清理扫描事件监听器
	 */
	function cleanupScanListeners() {
		bleService.off(BleEvent.DEVICE_FOUND, handleDeviceFound)
		bleService.off(BleEvent.SCAN_STOPPED, handleScanStopped)
	}

	/**
	 * 处理设备发现事件
	 */
	function handleDeviceFound(device) {
		addDevice(device)
	}

	/**
	 * 处理扫描停止事件
	 */
	function handleScanStopped() {
		isScanning.value = false
		clearScanTimer()
	}

	return {
		// 状态
		isScanning,
		scannedDevices,
		scanError,
		scanDuration,
		lastScanTime,

		// 计算属性
		deviceCount,
		hasDevices,
		scanProgress,

		// 方法
		startScan,
		stopScan,
		addDevice,
		filterDevices,
		findDeviceByName,
		sortByRssi,
		removeStaleDevices,
		clearDevices
	}
}

export default useDeviceScan
