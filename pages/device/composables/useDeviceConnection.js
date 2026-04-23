/**
 * 设备连接 Composable
 *
 * 封装设备连接相关的逻辑，降低主组件的复杂度
 * 负责处理：
 * - 设备连接/断开
 * - 连接状态管理
 * - 连接错误处理
 * - 重连逻辑
 */

import { ref, computed } from 'vue'
import { bleState } from '@/utils/bleUnifiedState'
import { logger, LogModule } from '@/utils/bleLogger'

const logModule = LogModule.CONNECTION

/**
 * 设备连接 Composable
 */
export function useDeviceConnection() {
	// ========== 本地状态 ==========
	const isConnecting = ref(false)
	const connectionError = ref(null)
	const lastConnectionAttempt = ref(null)

	// ========== 计算属性 ==========
	const isConnected = computed(() => bleState.isConnected())
	const connectedDeviceName = computed(() => bleState.getConnectedDevice() || '')
	const connectedDeviceId = computed(() => {
		const deviceName = bleState.getConnectedDevice()
		if (deviceName) {
			const deviceState = bleState.getDeviceState(deviceName)
			return deviceState?.deviceId || ''
		}
		return ''
	})

	// ========== 连接方法 ==========

	/**
	 * 连接到设备
	 * @param {Object} device - 设备信息
	 * @param {string} device.deviceId - 设备ID
	 * @param {string} device.name - 设备名称
	 * @param {boolean} isAuto - 是否自动连接
	 * @returns {Promise<boolean>} 连接是否成功
	 */
	async function connect(device, isAuto = false) {
		if (!device || !device.deviceId) {
			const error = new Error('设备信息无效')
			connectionError.value = error
			logger.connection.error('连接失败：设备信息无效', error)
			throw error
		}

		logger.connection.info('开始连接设备', {
			deviceId: device.deviceId,
			deviceName: device.name,
			isAuto
		})

		isConnecting.value = true
		lastConnectionAttempt.value = {
			deviceId: device.deviceId,
			deviceName: device.name,
			timestamp: Date.now()
		}
		connectionError.value = null

		try {
			// 触发连接（由父组件处理实际连接逻辑）
			// 这里只负责状态管理和错误处理
			const success = await performConnection(device, isAuto)

			if (success) {
				logger.connection.info('设备连接成功', {
					deviceId: device.deviceId,
					deviceName: device.name
				})
			}

			return success
		} catch (error) {
			logger.connection.error('设备连接失败', {
				deviceId: device.deviceId,
				error: error.message
			})
			connectionError.value = error
			throw error
		} finally {
			isConnecting.value = false
		}
	}

	/**
	 * 执行实际连接逻辑
	 * @private
	 */
	async function performConnection(device, isAuto) {
		// 这个方法需要访问 bluetoothCurd 和其他底层服务
		// 作为第一阶段，我们先返回一个 Promise，由父组件处理
		// 后续可以注入依赖来解耦
		return new Promise((resolve, reject) => {
			// 触发全局连接事件
			uni.$emit('ble:connect:request', {
				device,
				isAuto,
				resolve,
				reject
			})
		})
	}

	/**
	 * 断开设备连接
	 */
	function disconnect() {
		logger.connection.info('断开设备连接', {
			deviceId: connectedDeviceId.value,
			deviceName: connectedDeviceName.value
		})

		try {
			// 触发全局断开事件
			uni.$emit('ble:disconnect:request', {
				deviceId: connectedDeviceId.value
			})
		} catch (error) {
			logger.connection.error('断开连接失败', error)
		}
	}

	/**
	 * 重置连接状态
	 */
	function resetConnectionState() {
		isConnecting.value = false
		connectionError.value = null
		lastConnectionAttempt.value = null
	}

	// ========== 状态查询 ==========

	/**
	 * 检查是否正在连接指定设备
	 */
	function isConnectingToDevice(deviceId) {
		return isConnecting.value &&
			lastConnectionAttempt.value?.deviceId === deviceId
	}

	/**
	 * 检查是否已连接到指定设备
	 */
	function isConnectedToDevice(deviceId) {
		return isConnected.value &&
			connectedDeviceId.value === deviceId
	}

	/**
	 * 获取连接状态摘要
	 */
	function getConnectionSummary() {
		return {
			isConnected: isConnected.value,
			isConnecting: isConnecting.value,
			connectedDevice: connectedDeviceName.value,
			connectedDeviceId: connectedDeviceId.value,
			lastAttempt: lastConnectionAttempt.value,
			error: connectionError.value
		}
	}

	return {
		// 状态
		isConnecting,
		connectionError,
		lastConnectionAttempt,

		// 计算属性
		isConnected,
		connectedDeviceName,
		connectedDeviceId,

		// 方法
		connect,
		disconnect,
		resetConnectionState,
		isConnectingToDevice,
		isConnectedToDevice,
		getConnectionSummary
	}
}

// ========== 事件监听器 ==========

/**
 * 监听连接请求事件
 * 由主组件调用此方法来处理实际的连接逻辑
 */
export function onConnectionRequest(callback) {
	uni.$on('ble:connect:request', callback)
	return () => {
		uni.$off('ble:connect:request', callback)
	}
}

/**
 * 监听断开请求事件
 */
export function onDisconnectRequest(callback) {
	uni.$on('ble:disconnect:request', callback)
	return () => {
		uni.$off('ble:disconnect:request', callback)
	}
}

export default useDeviceConnection
