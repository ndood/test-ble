/* eslint-disable */
/**
 * @export
 * @param {string} name 微信api的名称 ，如 uniAsyncPromise("getSystemInfo",options)
 * @param {object} options 除了success 和 fail 的其他参数
 * @returns
 */
const uniAsyncPromise = (name : string, options : any = {}) => {
	return new Promise((resolve : any, reject : any) => {
		uni[name]({
			...(options || {}),
			// ...options,
			success: (res : any) => {
				resolve(res);
			},
			fail: (err : any) => {
				reject(err);
			}
		});
	});
}

const sendToDevice = (options : any) => {
	const byteLength = options.value.byteLength ? options.value.byteLength : options.value.length
	//这里默认一次20个字节发送
	const speed = options.onceLength; //20;

	console.log("发送的值", byteLength, options)

	if (byteLength > 0) {
		uniAsyncPromise('writeBLECharacteristicValue', {
			...options,
			value: options.value.slice(0, byteLength > speed ? speed : byteLength),
		})
			.then((res) => {
				console.log("写入成功", res)
				if (byteLength > speed) {
					sendToDevice({
						...options,
						value: options.value.slice(speed, byteLength),
					});
				} else {
					options.success && options.success(res);
				}
			}).catch((e : any) => {
				console.log("写入失败", e)
				options.fail && options.fail(e);
			})
	}
}

class blueTooth {
	static openBluetoothAdapter() {
		return new Promise((resolve : any, reject : any) =>
			uni.openBluetoothAdapter({ success: resolve, fail: reject }));
	};

	static closeBluetoothAdapter() {
		return new Promise((resolve : any, reject : any) =>
			uni.closeBluetoothAdapter({ success: resolve, fail: reject }));
	};

	static getBluetoothAdapterState() {
		return new Promise((resolve : any, reject : any) =>
			uni.getBluetoothAdapterState({ success: resolve, fail: reject }));
	};

	static startBluetoothDevicesDiscovery(services:[string]) {
		return new Promise((resolve : any, reject : any) =>
			uni.startBluetoothDevicesDiscovery({
				services: services,
				success: resolve,
				fail: reject
			}));
	};

	static stopBluetoothDevicesDiscovery() {
		return new Promise((resolve : any, reject : any) =>
			uni.stopBluetoothDevicesDiscovery({ success: resolve, fail: reject }));
	};

	static getBluetoothDevices = () => {
		return new Promise((resolve : any, reject : any) =>
			uni.getBluetoothDevices({ success: resolve, fail: reject }));
	}
	static onBluetoothDeviceFound = () => {
		return new Promise((resolve : any) =>
			uni.onBluetoothDeviceFound(resolve));
	}

	// static offBluetoothDeviceFound = () => {
	// 	return new Promise((resolve : any) =>
	// 		uni.offBluetoothDeviceFound(resolve));
	// }

	static createBLEConnection(deviceId : string) {
    console.log("创建蓝牙连接", deviceId);
    
		return new Promise((resolve : any, reject : any) =>
			uni.createBLEConnection({
				deviceId: deviceId,//搜索设备获得的蓝牙设备 id
				success: resolve,
				fail: reject
			}));
	};

	static closeBLEConnection(deviceId : string) {
		return new Promise((resolve : any, reject : any) =>
			uni.closeBLEConnection({
				deviceId: deviceId,//搜索设备获得的蓝牙设备 id
				success: resolve,
				fail: reject
			}));
	};

	static getConnectedBluetoothDevices(services : string[]) {
		return new Promise((resolve : any, reject : any) =>
			uni.getConnectedBluetoothDevices({
				services: services,
				success: resolve,
				fail: reject
			}));
	}
	static getBLEDeviceServices(deviceId : string) {
		return new Promise((resolve : any, reject : any) =>
			uni.getBLEDeviceServices({
				deviceId: deviceId,//搜索设备获得的蓝牙设备 id
				success: resolve,
				fail: reject
			}));
	};

	static getBLEDeviceCharacteristics(deviceId : string, serviceId : string) {
		return new Promise((resolve : any, reject : any) =>
			uni.getBLEDeviceCharacteristics({
				deviceId: deviceId,//搜索设备获得的蓝牙设备 id
				serviceId: serviceId,//服务ID
				success: resolve,
				fail: reject
			}));
	};

	static notifyBLECharacteristicValueChange(deviceId : string, serviceId : string, characteristicId : string) {
		return new Promise((resolve : any, reject : any) =>
			uni.notifyBLECharacteristicValueChange({
				state: true, // 启用 notify 功能
				deviceId: deviceId,//搜索设备获得的蓝牙设备 id
				serviceId: serviceId,//服务ID
				characteristicId: characteristicId,//服务特征值indicate
				success: resolve,
				fail: reject
			}
			)
		);
	};

	static getBLEDeviceRSSI(deviceId : string) {
			return new Promise((resolve : any, reject : any ) =>
				uni.getBLEDeviceRSSI({
					deviceId: deviceId, 
					success: resolve,
					fail: reject,
					complete(result) {
					    console.log("执行装备额",result)
					},
				})
			);
	}


	static writeBLECharacteristicValue(options : any) {
		if (options.onceLength) {
			options.onceLength = 20
		}
		return sendToDevice(options)
	};

	static findBlueDevices(getDevices : Function) {
		//监听寻找到新设备的事件
		uni.onBluetoothDeviceFound((devices) => {
			//获取在蓝牙模块生效期间所有已发现的蓝牙设备
			uniAsyncPromise('getBluetoothDevices').then((res : any) => {
				getDevices && getDevices(res.devices);
			});
		});
	}
}

export default blueTooth;