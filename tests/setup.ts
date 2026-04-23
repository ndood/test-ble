/**
 * Jest 测试环境设置
 */

// Mock uni API
;(global as any).uni = {
	getStorageSync: jest.fn(),
	setStorageSync: jest.fn(),
	removeStorageSync: jest.fn(),
	getStorageInfoSync: jest.fn(() => ({
		keys: [],
		limitSize: 10 * 1024 * 1024,
		currentSize: 0
	})),
	$request: jest.fn(),
	$on: jest.fn(),
	$off: jest.fn(),
	$emit: jest.fn(),
	getSystemInfoSync: jest.fn(() => ({
		platform: 'ios',
		system: 'iOS 15.0'
	})),
	onBLEConnectionStateChange: jest.fn(),
	getBLEDeviceServices: jest.fn(),
	getConnectedBluetoothDevices: jest.fn()
}

// Mock console methods to reduce noise
global.console = {
	...console,
	log: jest.fn(),
	debug: jest.fn(),
	info: jest.fn(),
	warn: jest.fn(),
	error: jest.fn()
}

// Mock performance API if not available
if (!global.performance) {
	global.performance = {
		now: jest.fn(() => Date.now())
	} as any
}

// Setup localStorage mock
global.localStorage = {
	getItem: jest.fn(),
	setItem: jest.fn(),
	removeItem: jest.fn(),
	clear: jest.fn(),
	get length() { return 0 },
	key: jest.fn()
}

// 测试文件不再在这里导入，由 Jest 自动发现
