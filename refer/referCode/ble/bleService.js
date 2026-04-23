// BLE 协议通信模块
// 兼容跨平台的系统蓝牙设置打开方法（App-Plus 原生端支持）
function openSystemBluetoothSettingCompat() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof uni.openSystemBluetoothSetting === 'function') {
        uni.openSystemBluetoothSetting({ success: resolve, fail: reject })
        return
      }
      if (typeof plus !== 'undefined' && plus.os && plus.os.name) {
        const os = plus.os.name
        if (os === 'Android') {
          try {
            const main = plus.android.runtimeMainActivity()
            const Intent = plus.android.importClass('android.content.Intent')
            const Settings = plus.android.importClass('android.provider.Settings')
            const intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            main.startActivity(intent)
            resolve({ platform: 'Android', opened: true })
            return
          } catch (e) { reject(e); return }
        }
        if (os === 'iOS') {
          try {
            try { plus.runtime.openURL('App-Prefs:root=Bluetooth') } catch (_) {}
            try { plus.runtime.openURL('app-settings:') } catch (_) {}
            resolve({ platform: 'iOS', opened: true })
            return
          } catch (e) { reject(e); return }
        }
      }
      reject(new Error('openSystemBluetoothSetting not available on this platform'))
    } catch (err) {
      reject(err)
    }
  })
}

export default {
    bleDeviceName: 'HP_RDTS_P',
    suuid: '2760',
    ruuid: '2761',
    wuuid: '2762',
  
    connectedDeviceId: null,
  
    // 移除重复的 openSystemBluetoothSettingCompat（已移动至文件顶部）
  
    async startScan() {
      return new Promise((resolve, reject) => {
        console.log('[BLE][SCAN] service.startScan: invoked')
        uni.openBluetoothAdapter({
          success: () => {
            console.log('[BLE][SCAN] service.openBluetoothAdapter: success')
            uni.startBluetoothDevicesDiscovery({
              allowDuplicatesKey: false,
              success: res => {
                console.log('[BLE][SCAN] service.startBluetoothDevicesDiscovery: success', res)
                resolve(res)
              },
              fail: err => {
                console.log('[BLE][SCAN] service.startBluetoothDevicesDiscovery: fail', err)
                reject(err)
              }
            })
          },
          fail: err => {
            console.log('[BLE][SCAN] service.openBluetoothAdapter: fail', err)
            const notAvailable = err && (err.code === 10001 || err.errCode === 10001 || /not available/i.test(err.errMsg || ''))
            if (notAvailable) {
              uni.showModal({
                title: '提示',
                content: '系统蓝牙未开启，是否前往开启？',
                confirmText: '去开启',
                cancelText: '取消',
                success: ({ confirm }) => {
                  if (confirm) {
                    openSystemBluetoothSettingCompat()
                      .then(() => {
                        console.log('[BLE][SCAN] system bluetooth settings opened, retrying openBluetoothAdapter')
                        // 用户可能已开启蓝牙，延迟后重试
                        setTimeout(() => {
                          uni.openBluetoothAdapter({
                            success: () => {
                              console.log('[BLE][SCAN] openBluetoothAdapter: retry success')
                              uni.startBluetoothDevicesDiscovery({
                                allowDuplicatesKey: false,
                                success: res => {
                                  console.log('[BLE][SCAN] discovery: success after retry', res)
                                  resolve(res)
                                },
                                fail: err2 => {
                                  console.log('[BLE][SCAN] discovery: fail after retry', err2)
                                  reject(err2)
                                }
                              })
                            },
                            fail: err2 => {
                              console.log('[BLE][SCAN] openBluetoothAdapter: retry fail', err2)
                              reject(err2)
                            }
                          })
                        }, 600)
                      })
                      .catch(e => {
                        console.log('[BLE][SCAN] openSystemBluetoothSettingCompat: fail', e)
                        reject(err)
                      })
                  } else {
                    reject(err)
                  }
                }
              })
            } else {
              reject(err)
            }
          }
        })
      })
    },
  
    async connect(deviceId) {
      return new Promise((resolve, reject) => {
        uni.createBLEConnection({
          deviceId,
          success: () => {
            this.connectedDeviceId = deviceId
            resolve(deviceId)
          },
          fail: err => reject(err)
        })
      })
    },

    async disconnect() {
      return new Promise((resolve, reject) => {
        const id = this.connectedDeviceId
        if (!id) {
          resolve()
          return
        }
        uni.closeBLEConnection({
          deviceId: id,
          success: () => {
            this.connectedDeviceId = null
            resolve()
          },
          fail: err => reject(err)
        })
      })
    },
    async sendCommand(command) {
      const buffer = new TextEncoder().encode(JSON.stringify(command))
      return new Promise((resolve, reject) => {
        uni.writeBLECharacteristicValue({
          deviceId: this.connectedDeviceId,
          serviceId: this.suuid,
          characteristicId: this.wuuid,
          value: buffer,
          success: res => resolve(res),
          fail: err => reject(err)
        })
      })
    },
  
    async onNotify(callback) {
      uni.notifyBLECharacteristicValueChange({
        deviceId: this.connectedDeviceId,
        serviceId: this.suuid,
        characteristicId: this.ruuid,
        state: true,
        success() {
          uni.onBLECharacteristicValueChange(res => {
            const json = JSON.parse(new TextDecoder().decode(res.value))
            callback(json)
          })
        }
      })
    }
  }