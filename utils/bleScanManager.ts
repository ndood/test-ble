/**
 * BLE 扫描管理器
 *
 * @deprecated 此文件已废弃，请使用 bleUnifiedStateMachine.ts
 *
 * 解决问题：
 * 1. 多个布尔标志表示扫描状态，导致状态不一致
 * 2. isSearch 标志异步更新（Promise.then），导致卡死检测后状态错误
 * 3. 无法区分"手动扫描"和"自动扫描"
 *
 * 设计原则：
 * - 状态同步更新，不依赖异步回调
 * - 单一数据源，所有扫描状态从这里获取
 * - 强制停止：异常时可以强制清理状态
 *
 * 迁移说明：
 * - 使用 bleUnifiedState.scan 替代 scanManager.state
 * - 使用 bleUnifiedState.updateScanState() 更新扫描状态
 * - 使用 bleUnifiedState.isScanning() 查询扫描状态
 */

import bluetoothCurd from '@/utils/bluetoothCurd'

export enum ScanMode {
	MANUAL = 'manual',
	AUTO = 'auto'
}

export enum ScanStatus {
	IDLE = 'idle',
	SCANNING = 'scanning',
	STOPPING = 'stopping',
	ERROR = 'error'
}

interface ScanState {
	status: ScanStatus
	mode: ScanMode | null
	startTime: number | null
	timeout: number | null
	targetDevices: string[]  // 目标设备名称列表
}

export class BleScanManager {
	private state: ScanState = {
		status: ScanStatus.IDLE,
		mode: null,
		startTime: null,
		timeout: null,
		targetDevices: []
	}

	/**
	 * 开始扫描
	 */
	start(options: {
		mode: ScanMode
		timeout: number
		deviceNames: string[]
	}): boolean {
		// 检查是否已在扫描
		if (this.state.status === ScanStatus.SCANNING) {
			console.warn('[ScanManager] ⚠️ 已在扫描中，跳过重复启动', {
				currentMode: this.state.mode,
				requestedMode: options.mode
			})
			return false
		}

		// 立即更新状态（同步，不依赖异步回调）
		this.state = {
			status: ScanStatus.SCANNING,
			mode: options.mode,
			startTime: Date.now(),
			timeout: options.timeout,
			targetDevices: options.deviceNames
		}

		// 同步更新 blueConfig.isSearch（保持兼容）
		if (bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isSearch = true
		}

		// 同步更新自动连接扫描保护标志
		if (options.mode === ScanMode.AUTO && bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnectScanning = true
		}

		console.log('[ScanManager] 🚀 开始扫描', {
			mode: options.mode,
			timeout: options.timeout,
			deviceNames: options.deviceNames
		})

		return true
	}

	/**
	 * 停止扫描（正常停止）
	 */
	stop(reason: string = 'user_request'): void {
		if (this.state.status === ScanStatus.IDLE) {
			console.log('[ScanManager] 扫描未在运行，无需停止')
			return
		}

		console.log('[ScanManager] 🛑 停止扫描', { reason, status: this.state.status })

		// 立即更新状态（同步）
		this.state.status = ScanStatus.IDLE
		const previousMode = this.state.mode
		this.state.mode = null
		this.state.startTime = null

		// 同步更新 blueConfig.isSearch（修复 bug：不再依赖异步 Promise.then）
		if (bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isSearch = false
		}

		// 同步更新自动连接扫描保护标志
		if (previousMode === ScanMode.AUTO && bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isAutoConnectScanning = false
		}

		// 调用底层停止扫描（异步，但不影响状态）
		bluetoothCurd.stopBluetoothDevicesDiscovery()
	}

	/**
	 * 强制停止（异常恢复用）
	 * 与 stop() 的区别：无论当前状态如何，都强制清理
	 */
	forceStop(): void {
		console.warn('[ScanManager] ⚠️ 强制停止扫描', {
			currentStatus: this.state.status
		})

		// 强制清理状态
		this.state = {
			status: ScanStatus.IDLE,
			mode: null,
			startTime: null,
			timeout: null,
			targetDevices: []
		}

		// 强制清理标志
		if (bluetoothCurd.blueConfig) {
			bluetoothCurd.blueConfig.isSearch = false
			bluetoothCurd.blueConfig.isAutoConnectScanning = false
		}

		// 强制停止底层扫描
		try {
			bluetoothCurd.stopBluetoothDevicesDiscovery()
		} catch (e) {
			console.error('[ScanManager] 强制停止底层扫描失败', e)
		}
	}

	/**
	 * 检查是否正在扫描
	 */
	get isScanning(): boolean {
		return this.state.status === ScanStatus.SCANNING
	}

	/**
	 * 检查是否超时
	 */
	get isExpired(): boolean {
		if (!this.state.startTime || !this.state.timeout) {
			return false
		}
		const elapsed = Date.now() - this.state.startTime
		return elapsed > this.state.timeout
	}

	/**
	 * 获取扫描状态
	 */
	getStatus(): ScanState {
		return { ...this.state }
	}

	/**
	 * 获取扫描模式
	 */
	getMode(): ScanMode | null {
		return this.state.mode
	}

	/**
	 * 检查是否是自动扫描
	 */
	get isAutoScanning(): boolean {
		return this.state.status === ScanStatus.SCANNING && this.state.mode === ScanMode.AUTO
	}

	/**
	 * 检查是否是手动扫描
	 */
	get isManualScanning(): boolean {
		return this.state.status === ScanStatus.SCANNING && this.state.mode === ScanMode.MANUAL
	}

	/**
	 * 获取已运行时间（毫秒）
	 */
	getElapsedTime(): number {
		if (!this.state.startTime) {
			return 0
		}
		return Date.now() - this.state.startTime
	}

	/**
	 * 检查是否可以开始新的扫描
	 */
	canStart(mode: ScanMode): boolean {
		if (this.state.status !== ScanStatus.IDLE) {
			return false
		}
		// 如果是手动扫描，检查是否已有自动扫描（自动扫描优先）
		if (mode === ScanMode.MANUAL && this.isAutoScanning) {
			return false
		}
		return true
	}
}

// 单例导出
export const scanManager = new BleScanManager()

export default scanManager
