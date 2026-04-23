<script>
	import {
		startReminderService
	} from './utils/reminder'
	import {
		recordBleConnection,
		startBleConnectionReminder
	} from './utils/bleConnectReminder'
	import {
		webSocketInit,
		reconnect
	} from './utils/websocket'
	import ws from './utils/websocket'
	import store from './store'
	import {
		initBleAutoConnect,
		startBleAutoConnect,
		triggerAutoConnectIfNeeded,
		cancelAutoConnect,
		suppressAutoConnectFor,
		ensureBleDiscovery
	} from '@/utils/bleAutoConnect.ts'
	import bluetoothCurd from '@/utils/bluetoothCurd.ts'
	import {
		ingestBlePacket,
		forceSyncAll,
		clearPendingUploads,
		clearPendingUploadsMemoryOnly,
		restorePendingUploadsFromStorage,
		savePendingUploadsToStorage,
		ensureDeletedDevicesLoaded
	} from '@/services/bleData'
	import {
		appendBleLogToStorage
	} from '@/utils/bleLogs.ts'
	import {
		otaUpgrade,
		getDevice
	} from './apis/module/device'
	import {
		ensureFirmwareUrl
	} from './utils/firmware'
	import {
		safeUniOn
	} from './utils/safeUni'
	import {
		ensureProjectId,
		ensureUserInfo
	} from '@/services/session.ts'
	import {
		ensureIgnoreBatteryOptimizations,
		ensurePostNotificationsPermission,
		startBleForegroundService,
		stopBleForegroundService
	} from '@/utils/androidKeepAlive'
	import {
		ensureNotifyPermission,
		showBleConnectedNotification,
		showBleDisconnectedNotification,
		cancelBleServiceNotification
	} from '@/utils/notification'
	import {
		upsertBleDeviceAddr
	} from '@/utils/bleDeviceMap.ts'
	import {
		isLoginNavigationInProgress,
		markLoginNavigation,
		resetLoginNavigation
	} from '@/utils/request'

	// 统一产品ID（与 pages 使用保持一致）
	const PRODUCT_ID = 'watch'
  import { KeepLive } from '@/uni_modules/android-keeplive' // 放在页面导入的地方

	export default {
		data() {
			return {
				bleLoginWatcherStop: null,
				// OTA 弹窗并发保护：保证同一时间只出现一个弹窗
				otaPromptShowing: false,
				// OTA 弹窗等待队列：新请求复用当前弹窗结果
				otaPromptWaiters: [],
				// 近期提示去重：同一版本+同一URL在短时间内不重复弹窗
				lastOtaPromptKey: '',
				lastOtaPromptTs: 0,
				// 全局 send_end ACK 防重复标记
				sendEndAckGlobalReplied: false,
				// send_end 报告防重复：按设备名称记录（支持多设备）
				sendEndReportTriggeredDevices: new Set(),
				// 全局 send_end 断开保护，避免重复关闭指令
				sendEndDisconnecting: false,
				// 已订阅 OTA 上报的设备名（去重）
				otaSubscribedDeviceName: '',
				// 手动断开后自动重连恢复的定时器
				autoConnectResumeTimer: null,
				// 记录用户在当前版本下选择“稍后”的标记（用于后续自动断开）
				otaAutoPromptRejectedKey: '',
				// 用户主动断开连接标志（防止后台自动重连）
				userManuallyDisconnected: false,
				// 全局 BLE 文本去重（防止多次监听或设备重复上报导致相同报文在极短时间内被处理多次）
				lastBleCallbackText: '',
				lastBleCallbackAt: 0,
				// 后台自动重连定时器（锁屏/后台时保持数据采集）
				backgroundReconnectTimer: null,
				// 后台重连间隔（毫秒），send_end 后等待一段时间再重连
				backgroundReconnectIntervalMs: 5000,
				// OTA 完成后自动重连定时器
				otaReconnectTimer: null,
				// OTA 重连最大尝试次数（<=0 表示不限次数）
				otaReconnectMaxRetries: 0,
				// OTA 重连当前尝试次数
				otaReconnectRetryCount: 0,
				// OTA 重连间隔（毫秒），设备重启通常需要 10~30 秒
				otaReconnectIntervalMs: 3000,
				// OTA 重连延迟启动（毫秒），等设备重启
				otaReconnectDelayMs: 2000,
				// 后台心跳定时器（用于观察计时器是否被冻结）
				backgroundHeartbeatTimer: null,
				// 后台心跳间隔（毫秒）
				backgroundHeartbeatIntervalMs: 10000,
				// 标记当前是否处于后台/锁屏状态
				isInBackground: false,
				// 项目初始化防重复（避免 onLaunch/onShow 连续触发）
				projectBootstrapPending: null,
				projectBootstrapAt: 0
			}
		},
		onLaunch() {
			console.log('App Launch')
			if (!this.redirectToLoginIfNeeded()) {
				return
			}
      this.initKeepLive()
			// 启动打卡提醒服务（根据本地配置决定是否启用）
			startReminderService()
			startBleConnectionReminder({
				isConnected: () => Boolean(bluetoothCurd.blueConfig?.isConnect)
			})
			initBleAutoConnect()
			startBleAutoConnect()  // 启动自动重连定时器
			// 接管蓝牙事件总线（全局解析 callback）
			safeUniOn('blue', this.handleBlueGlobalEvent)
			safeUniOn('ble:device_deleted', this.handleDeletedDevice)
			// 监听用户主动断开连接事件，防止后台自动重连
			safeUniOn('user_manual_disconnect', () => {
				console.log('[App] User manually disconnected, stop auto reconnect')
				this.userManuallyDisconnected = true
			})
			// 监听 OTA 进度，完成后自动重连设备
			safeUniOn('otaProgress', this.handleOtaProgressForReconnect)
			this.setupBleLoginWatcher()
			this.ensureBleBootstrap(true)
			this.ensureProjectBootstrap()

			// 加载已删除设备列表（必须在恢复待上报数据之前）
			try {
				ensureDeletedDevicesLoaded()
			} catch (e) {
				console.warn('[App] 加载已删除设备列表失败', e)
			}

			// 恢复本地缓存的待上报数据（如果有）
			restorePendingUploadsFromStorage()
				.then((restoredCount) => {
					if (restoredCount > 0) {
						console.log(`[App] 已恢复 ${restoredCount} 条待上报数据，将在1秒后自动上报`)
					}
				})
				.catch((e) => {
					console.warn('[App] 恢复待上报数据失败', e)
				})
		},
			onShow() {
				console.log('App Show')
				// 回到前台，停止后台重连定时器，标记为前台状态
				this.isInBackground = false
				this.stopBackgroundAutoReconnect()
				this.stopBackgroundHeartbeat()
				this.stopAndroidBleKeepAlive()
				// 亮屏后强制检查并恢复蓝牙连接（解决小米等手机熄屏后蓝牙状态丢失问题）
				this.checkAndRecoverBleConnection()
			if (!this.redirectToLoginIfNeeded()) {
				return
			}
			// 回到前台时确保提醒服务正常（会自动续期）
			startReminderService()
			startBleConnectionReminder({
				isConnected: () => Boolean(bluetoothCurd.blueConfig?.isConnect)
			})
			this.ensureAndroidKeepAlive()
			// 接管蓝牙事件总线（幂等）
			safeUniOn('blue', this.handleBlueGlobalEvent)
			this.setupBleLoginWatcher()
			this.ensureBleBootstrap()
			this.ensureProjectBootstrap()
			// 订阅设备上下线事件（项目级订阅由 websocket 内部完成，这里只绑定监听器）
			safeUniOn('deviceConn', this.handleDeviceConn)
			safeUniOn('ble:device_deleted', this.handleDeletedDevice)
			// 全局订阅 OTA 弹窗事件：任何地方检测到新版本都走统一弹窗
			safeUniOn('otaPrompt', this.handleOtaPrompt)
			// 监听 OTA 进度，完成后自动重连设备
			safeUniOn('otaProgress', this.handleOtaProgressForReconnect)
			// // 统一监听 OTA 进度并上报到云端
			// safeUniOn('otaProgress', this.handleOtaProgress)
			// // 监听设备 OTA 云端上报（由 websocket.ts 统一转发）
			// safeUniOn('deviceOtaReport', this.handleDeviceOtaReport)
			// 启动/续订设备上下线 WebSocket
			try {
				const token = store.state['ithingsToken']
				if (token) {
					const lastPong = Number(store.state['pong'] || 0)
					const now = Date.now()
					if (lastPong && now - lastPong > 10000) {
						reconnect()
					} else {
						webSocketInit()
					}
				}
			} catch (e) {
				console.log('[WS] init failed', e)
			}
			// 若当前已有设备名，尝试订阅其 OTA 上报
			try {
				const dn = this.getDeviceNameForRequest()
				if (dn) this.subscribeDeviceOta('up.sub', PRODUCT_ID, dn)
			} catch (_) {}
		},
			onHide() {
				console.log('App Hide')
			// 注意：锁屏也会触发 onHide，但我们希望保持蓝牙自动重连能力
			// 因此不再取消核心的蓝牙事件监听，只取消非必要的 UI 相关监听
			try {
				uni.$off('deviceConn', this.handleDeviceConn)
			} catch (e) {}
			// 保留 otaPrompt 监听，避免后台 OTA 流程中断
			// try {
			// 	uni.$off('otaPrompt', this.handleOtaPrompt)
			// } catch (e) {}
			try {
				uni.$off('otaProgress', this.handleOtaProgress)
			} catch (e) {}
			try {
				uni.$off('deviceOtaReport', this.handleDeviceOtaReport)
			} catch (e) {}
			// 全局取消订阅当前设备的 OTA 上报
			try {
				const dn = this.getDeviceNameForRequest()
				if (dn) this.subscribeDeviceOta('up.unsub', PRODUCT_ID, dn)
			} catch (_) {}
				// 锁屏/后台时启动后台自动重连调度器，确保数据采集不中断
				this.startAndroidBleKeepAlive()
				this.startBackgroundAutoReconnect()
				this.startBackgroundHeartbeat()

				// App 切到后台时保存待上报缓存到本地存储（防止数据丢失）
				savePendingUploadsToStorage()
					.catch((e) => {
						console.warn('[App] 保存待上报数据失败', e)
					})
			},
		methods: {
      initKeepLive() {
        // #ifdef APP  
        try {
          var keep = new KeepLive();
          keep.setTitle("安睡童瞳");
          keep.setContent("安睡童瞳正在后台守护设备连接，记录不中断");
          // keep.setLargeIcon("icon");
          keep.setSmallIcon("icon"); //图标名字  图标放在 插件下面的 res/drawable 文件夹下
          keep.onAddBackgroundCallback(function (res) {
            console.log("后台运行 " + res)

          })
          keep.setBackgroundMusicEnabled(true);

          keep.onAddScrrenListenerCallback(function (res) {
            console.log("屏幕开启状态 " + res)

          })
          keep.onAddNotificationClickListener(function (d) {
            // d 为点击通知栏信息 的json字符
            console.log(d);
          })
          keep.setWakeLock(1, "keeptag");// 设置唤醒类型

          keep.setAutoStartEnable(true)
          if (!keep.checkAppNotification()) {
            keep.onOpenNotificationSetting(function (res) {
              keep.register();
              var ignoring = keep.isIgnoringBatteryOptimizations();
              if (!ignoring) {
                keep.requestIgnoreBatteryOptimizations();
              }
            })
          } else {
            keep.register();
            var ignoring = keep.isIgnoringBatteryOptimizations();
            if (!ignoring) {
              keep.requestIgnoreBatteryOptimizations();
            }
          }

          // keep.onStartCSystemTimer(60, function () {
          //   console.log("onStartCSystemTimer ");
          //   keep.acquire(1000);// 唤醒一秒钟
          // });
          // 需要插件增加程序后台运行能力的可以加下面代码 想程序始终保持活性（即稳定推送 scocket等）（体验好） 还是建议用户打开系统设置 启动项 后台运行
          keep.wifilock();//部分手机可能会断
          // 定时器时间改成3秒 去掉上方的
          keep.onStartCSystemTimer(3,function(){
           console.log("onStartCSystemTimer ");
           keep.acquire(1000);// 唤醒一秒钟
          });
          // #endif
        } catch (e) {

        }
      },
			// 简易 ASCII 文本转 ArrayBuffer（避免平台差异）
			asciiToArrayBuffer(text) {
				if (!text || typeof text !== 'string') return null
				const buf = new ArrayBuffer(text.length)
				const view = new Uint8Array(buf)
				for (let i = 0; i < text.length; i++) {
					view[i] = text.charCodeAt(i)
				}
				return buf
			},
			// 全局处理蓝牙事件：聚焦 callback 解析与转发
			async handleBlueGlobalEvent(event) {
				try {
					if (!event || typeof event !== 'object') return
					const {
						type,
						curd,
						data
					} = event
					if (type === 'connect' && (curd === 'connect' || curd === 'connected')) {
						recordBleConnection()
						// 连接建立后清除用户主动断开标志，允许后台重连
						this.userManuallyDisconnected = false
						// 获取当前连接的设备名称
						const deviceName = bluetoothCurd?.blueConfig?.deviceName ||
							bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || ''
						if (deviceName) {
							// 连接建立时重置该设备的 send_end 标志
							this.sendEndReportTriggeredDevices.delete(deviceName)
							console.log('[BLE][GLOBAL] 连接建立，重置设备上报标志:', deviceName)
						}
						this.sendEndAckGlobalReplied = false
						// 连接建立后停止 OTA 重连轮询（如果正在进行）
						if (this.otaReconnectTimer) {
							console.log('[OTA][RECONNECT] 连接已建立，停止重连轮询')
							this.stopOtaReconnect()
							uni.showToast({ title: '设备已重新连接', icon: 'success', duration: 2000 })
						}
						// 新连接建立时清空内存缓存，避免残留数据混入（保留 SQLite 数据继续上报）
						try {
							clearPendingUploadsMemoryOnly()
						} catch (_) {}
					}
					if (type === 'callback' || type === 'send') {
						this.handleBleCallbackGlobal(data)
					}
				} catch (e) {
					console.log('[BLE][GLOBAL] handleBlueGlobalEvent error', e)
				}
			},
			// 统一解析 BLE 回调并进行全局处理 + 转发到页面
			async handleBleCallbackGlobal(raw) {
				try {
					let text = ''
					let buffer = null
					if (typeof raw === 'string') {
						text = raw
					} else if (raw instanceof ArrayBuffer) {
						buffer = raw
					} else if (Array.isArray(raw)) {
						buffer = Uint8Array.from(raw).buffer
					} else if (raw?.value instanceof ArrayBuffer) {
						buffer = raw.value
					}
					if (!text && buffer) {
						try {
							const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null
							if (decoder) {
								text = decoder.decode(buffer)
							} else {
								text = Array.from(new Uint8Array(buffer)).map((c) => String.fromCharCode(c)).join('')
							}
						} catch (_) {}
					}
					text = (text || '').replace(/\0+$/, '').trim()
					if (!text) return
					const now = Date.now()
					// 50ms 内如果收到完全相同的文本，认为是重复回调（多监听或设备抖动），直接丢弃
					if (text === this.lastBleCallbackText && now - (this.lastBleCallbackAt || 0) < 50) {
						return
					}
					this.lastBleCallbackText = text
					this.lastBleCallbackAt = now
					const lowerText = text.toLowerCase()
					const logRecord = appendBleLogToStorage(text)
					// 统一日志
					try {
						console.log('[BLE][GLOBAL] 接收到设备返回的数据:', text)
					} catch (_) {}

						let payload = null
						try {
							payload = JSON.parse(text)
						} catch (parseErr) {
							console.log('[BLE][GLOBAL] callback parse failed', parseErr, text)
							// 兼容粘包：例如 {"otp":"ota_data_ack"...}{"otp":"ota_verify"...}
							const payloadTexts = []
							try {
								let depth = 0
								let start = -1
								let inString = false
								let escaped = false
								for (let i = 0; i < text.length; i++) {
									const ch = text[i]
									if (inString) {
										if (escaped) {
											escaped = false
										} else if (ch === '\\') {
											escaped = true
										} else if (ch === '"') {
											inString = false
										}
										continue
									}
									if (ch === '"') {
										inString = true
										continue
									}
									if (ch === '{') {
										if (depth === 0) start = i
										depth++
										continue
									}
									if (ch === '}') {
										if (depth > 0) depth--
										if (depth === 0 && start >= 0) {
											payloadTexts.push(text.slice(start, i + 1))
											start = -1
										}
									}
								}
							} catch (_) {}
							const splitCandidates = payloadTexts.filter((item) => item && item !== text)
							if (splitCandidates.length > 0) {
								console.log('[BLE][GLOBAL] callback split payloads', splitCandidates)
								for (const item of splitCandidates) {
									try {
										await this.handleBleCallbackGlobal(item)
									} catch (_) {}
								}
							}
							return
						}
					// 先进行全局数据摄取，确保”今日/图表”页面无需进入设备页也能实时更新
					try {
						const deviceKey = bluetoothCurd.blueConfig?.connectDeviceAddress ||
							bluetoothCurd.blueConfig?.bleConnectDevInfo?.[1] ||
							'ble-live-device'
						await ingestBlePacket(payload, deviceKey)
					} catch (ingestErr) {
						console.log('[BLE][GLOBAL] ingest runtime packet failed', ingestErr)
					} 
					// 将标准化后的 payload 广播给页面进行业务处理（采集、ACK 转发、UI 更新等）
					uni.$emit('ble:payload', {
						text,
						payload,
						logRecord
					})

					// 部分全局动作在此处理：
					const otp = String(payload?.otp || '').toLowerCase()
					if (otp === 'power') {
						this.updateBatteryFromPayload(payload)
					}
					if (otp === 'get_keys_ack') {
						console.log('[BLE][GLOBAL] get_keys_ack received')
						// 额外写入一条带标签的日志，方便在“打印蓝牙数据”中直接搜索到 get_keys_ack
						try {
							appendBleLogToStorage(`[BLE][GLOBAL] get_keys_ack ${JSON.stringify(payload || {})}`)
						} catch (_) {}
						try {
							if (typeof bluetoothCurd.bleBidingSucceed === 'function') bluetoothCurd.bleBidingSucceed()
						} catch (_) {}
						// 同时转发到页面（便于登录/绑定等业务处理）
						uni.$emit('ble:keys_ack', payload)
					} else if (otp === 'ota_ack') {
						try {
							uni.$emit('otaProgress', {
								step: 'ack',
								percent: 0,
								desc: '设备已收到OTA信息',
								module: 'firmware'
							})
						} catch (e) {}
						} else if (otp === 'ota_data_ack') {
							const totalCandidate = Number(payload?.pack_num ?? payload?.total ?? payload?.packTotal ?? 0)
							const receivedCandidate = Number(payload?.received ?? 0)
							const indexCandidate = Number(payload?.index ?? (receivedCandidate > 0 ? (receivedCandidate - 1) : NaN))
							const hasPackInfo = Number.isFinite(totalCandidate) && totalCandidate > 0 &&
								Number.isFinite(indexCandidate) && indexCandidate >= 0
						if (hasPackInfo) {
							const total = totalCandidate
							const index = indexCandidate
							const percent = Math.min(99, Math.round(((index + 1) / total) * 100))
							try {
								uni.$emit('otaProgress', {
									step: 'ack_data',
									percent,
									desc: `设备已确认第 ${index + 1}/${total} 个分片`,
									module: 'firmware',
									packIndex: index + 1,
									packTotal: total
									})
								} catch (e) {}
							} else {
								const hasVerifyInfo =
									Object.prototype.hasOwnProperty.call(payload || {}, 'upgrade_ok') ||
									Object.prototype.hasOwnProperty.call(payload || {}, 'will_reboot') ||
									Object.prototype.hasOwnProperty.call(payload || {}, 'ok') ||
									Object.prototype.hasOwnProperty.call(payload || {}, 'rb')
								if (hasVerifyInfo) {
									const upgradeOk = Number(payload?.upgrade_ok ?? payload?.ok ?? 0) > 0
									const willReboot = Number(payload?.will_reboot ?? payload?.rb ?? 0) > 0
									const ackState = String(payload?.state || '').toLowerCase()
									const passed = upgradeOk || ackState === 'succeed' || ackState === 'ok' || ackState === 'success'
									const desc = passed
										? `设备校验通过(ota_data_ack)，更新成功:${upgradeOk ? '是' : '否'}，将重启:${willReboot ? '是' : '否'}`
										: `设备校验失败(ota_data_ack)，更新成功:${upgradeOk ? '是' : '否'}，将重启:${willReboot ? '是' : '否'}`
									console.log('[OTA][GLOBAL] ota_verify via ota_data_ack', payload)
									try {
										appendBleLogToStorage(`[OTA][VERIFY][ACK] ${JSON.stringify(payload || {})}`)
									} catch (_) {}
									try {
										uni.$emit('otaProgress', {
											step: passed ? 'verify_ok' : 'verify_fail',
											percent: passed ? 100 : 0,
											desc,
											module: 'firmware'
										})
									} catch (e) {}
								} else {
									// 设备若仅返回 state，不带分片索引/总数，避免发出固定 0% 误导 UI
									console.log('[OTA][GLOBAL] ota_data_ack missing pack info, skip ack_data progress emit', payload)
								}
							}
						} else if (otp === 'ota_verify') {
							const verifyState = String(payload?.state || '').toLowerCase()
							const statePassed = verifyState === 'succeed' || verifyState === 'success' || verifyState === 'ok'
							const hasState = Boolean(verifyState)
							const upgradeOk = Number(payload?.upgrade_ok ?? payload?.ok ?? 0) > 0
							// 兼容设备只上报 upgrade_ok/will_reboot 而不带 state 的场景
							const passed = hasState ? statePassed : upgradeOk
							const willReboot = Number(payload?.will_reboot ?? payload?.rb ?? 0) > 0
							const rxLen = Number(payload?.rx_len ?? 0)
							const allLen = Number(payload?.all_len ?? 0)
							const checkRaw = String(payload?.check || '').trim()
							const reasonRaw = String(payload?.reason || '').trim()
							const check = checkRaw || (hasState ? 'state' : 'result')
							const failReason = reasonRaw ? `${check}:${reasonRaw}` : check
							const lenInfo = (rxLen > 0 || allLen > 0) ? `，${rxLen}/${allLen}` : ''
							const desc = passed
								? `设备校验通过(${check})，更新成功:${upgradeOk ? '是' : '否'}，将重启:${willReboot ? '是' : '否'}${lenInfo}`
								: `设备校验失败(${failReason})，更新成功:${upgradeOk ? '是' : '否'}，将重启:${willReboot ? '是' : '否'}${lenInfo}`
							console.log('[OTA][GLOBAL] ota_verify', payload)
							try {
								appendBleLogToStorage(`[OTA][VERIFY] ${JSON.stringify(payload || {})}`)
							} catch (_) {}
							try {
								uni.$emit('otaProgress', {
									step: passed ? 'verify_ok' : 'verify_fail',
									percent: passed ? 100 : 0,
									desc,
									module: 'firmware'
								})
							} catch (e) {}
						} else if (otp === 'cont_ack') {
							// 全局处理 cont_ack：更新版本信息并自动检查 OTA，确保任何页面都能弹出更新提示
							try {
							if (bluetoothCurd.blueConfig && Array.isArray(bluetoothCurd.blueConfig.bleConnectDevInfo) && payload.versions) {
								bluetoothCurd.blueConfig.bleConnectDevInfo[4] = payload.versions
								console.log('[BLE][GLOBAL] cont_ack 版本信息已更新:', payload.versions)
								// 版本信息就绪后，执行云端版本比对，触发全局 OTA 弹窗
								const dn = this.getDeviceNameForRequest()
								if (dn) {
									const detail = await this.fetchLatestFirmwareDetail(PRODUCT_ID)
									if (detail && detail.versions) {
										const localVer = payload.versions
										const cmp = this.compareVersionStrings(localVer, detail.versions)
										if (cmp < 0) {
											console.log(`[OTA][GLOBAL] cont_ack 检测到新版本: ${localVer} -> ${detail.versions}`)
											try {
												if (bluetoothCurd.blueConfig?.ota) {
													bluetoothCurd.blueConfig.ota.versions = detail.versions
													bluetoothCurd.blueConfig.ota.bin_url = detail.fileUrl
													if (detail.md5_16) bluetoothCurd.blueConfig.ota.md5_16 = detail.md5_16
													if (detail.pack_size) bluetoothCurd.blueConfig.ota.pack_size = detail.pack_size
												}
											} catch (_) {}
											uni.$emit('otaPrompt', {
												source: 'cloud_version_check',
												localVer,
												versions: detail.versions,
												fileUrl: detail.fileUrl,
												md5_16: detail.md5_16,
												pack_size: detail.pack_size
											})
										}
									}
								}
							}
						} catch (e) {
							console.log('[BLE][GLOBAL] cont_ack OTA check failed', e)
						}
					} else if (otp === 'send_end') {
						// 获取当前设备名称（用于设备级别的去重）
						const deviceName = bluetoothCurd?.blueConfig?.deviceName ||
							bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || ''
						console.log('[BLE][GLOBAL] send_end received, reply ack globally', {
							deviceName,
							triggeredDevices: Array.from(this.sendEndReportTriggeredDevices)
						})
						// 全局回发 ACK，避免设备端等待；防重复
						if (!this.sendEndAckGlobalReplied) {
							const ack = JSON.stringify({
								otp: 'send_end_ack'
							})
							const buf = this.asciiToArrayBuffer(ack)
							if (buf) {
								this.sendEndAckGlobalReplied = true
								try {
									// 等待 send_end_ack 实际写入完成，再继续后续流程
									await Promise.resolve(bluetoothCurd.writeBLECharacteristicValue(buf))
									console.log('[BLE][GLOBAL] send_end_ack written')
								} catch (e) {
									console.log('[BLE][GLOBAL] send_end_ack failed', e)
								} finally {
									// 释放防重复标记（短延时，避免短期重复触发）
									try {
										setTimeout(() => {
											this.sendEndAckGlobalReplied = false
										}, 2000)
									} catch (_) {
										this.sendEndAckGlobalReplied = false
									}
								}
							}
						}
						// 全局触发一次”立即上报到云端”的动作，避免仅设备页打开时才上报
						if (deviceName && !this.sendEndReportTriggeredDevices.has(deviceName)) {
							this.sendEndReportTriggeredDevices.add(deviceName)
							console.log('[BLE][GLOBAL] send_end: 准备调用 forceSyncAll', { deviceName })
							try {
								// forceSyncAll 内部会立即构造当日汇总并调用云端 propertySend
								await forceSyncAll()
								console.log('[BLE][GLOBAL] send_end: forceSyncAll 完成', { deviceName })
							} catch (e) {
								console.log('[BLE][GLOBAL] forceSyncAll after send_end failed', e)
							} finally {
								// 2秒后重置该设备的标志（允许下次 send_end 再次触发）
								try {
									setTimeout(() => {
										this.sendEndReportTriggeredDevices.delete(deviceName)
										console.log('[BLE][GLOBAL] send_end: 重置设备上报标志', { deviceName })
									}, 2000)
								} catch (_) {}
							}
						} else {
							console.log('[BLE][GLOBAL] send_end: 跳过重复上报', {
								deviceName,
								reason: deviceName ? '设备已触发过上报' : '无法获取设备名称'
							})
						}
						// 自动检测 OTA 并触发全局弹窗
						let autoOtaResult = {
							upgradeStarted: false,
							handled: false
						}
						try {
							autoOtaResult = await this.tryAutoOtaAfterSendEnd()
						} catch (_) {}
						const {
							upgradeStarted,
							handled: otaHandled
						} = autoOtaResult
						// 订阅 OTA 上报（去重）
						try {
							const dn = this.getDeviceNameForRequest()
							if (dn && this.otaSubscribedDeviceName !== dn) {
								this.subscribeDeviceOta('up.sub', PRODUCT_ID, dn)
								this.otaSubscribedDeviceName = dn
							}
						} catch (_) {}
						// 转发给页面完成数据同步/版本比对/是否断开等业务
						uni.$emit('ble:send_end', {
							payload,
							upgradeStarted,
							otaHandled
						})
						// 若未进入 OTA，且 send_end_ack 已处理完，再主动断开蓝牙，避免连接长时间占用
						if (!upgradeStarted) {
							await this.disconnectBleAfterSendEnd()
						} else {
							console.log('[BLE][GLOBAL] keep connection after send_end for OTA flow')
						}
					}
				} catch (error) {
					console.log('[BLE][GLOBAL] handleBleCallbackGlobal error', error)
				}
			},
			handleDeviceConn(data) {
				try {
					console.log('[WS] deviceConn', data)
					store.commit('$uStore', {
						name: 'deviceConnStatus',
						value: data
					})
				} catch (e) {}
			},
			handleDeletedDevice(payload) {
				try {
					const normalize = (val) => String(val || '').trim().toLowerCase()
					const targetName = String(payload?.name || payload?.deviceName || '').trim()
					const targetId = String(payload?.deviceId || payload?.id || '').trim()
					const targetNameKey = normalize(targetName)
					const targetIdKey = normalize(targetId)
					const matchesTarget = (rawName, rawId) => {
						const nameKey = normalize(rawName)
						const idKey = normalize(rawId)
						if (targetNameKey && nameKey && targetNameKey === nameKey) return true
						if (targetIdKey && idKey && targetIdKey === idKey) return true
						return false
					}
					const last = uni.getStorageSync('LAST_BLE_DEVICE') || {}
					const lastName = String(last?.name || '').trim()
					const lastId = String(last?.id || last?.deviceId || '').trim()
					if (lastName && targetNameKey && normalize(lastName) === targetNameKey) {
						try { this.subscribeDeviceOta('up.unsub', PRODUCT_ID, lastName) } catch (_) {}
					}
					if (last && matchesTarget(lastName, lastId)) {
						try { uni.removeStorageSync('LAST_BLE_DEVICE') } catch (_) {}
					}
					const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
					if (active && matchesTarget(active?.deviceName || active?.name, active?.deviceId || active?.id)) {
						try { uni.removeStorageSync('ACTIVE_DEVICE_FOR_TODAY') } catch (_) {}
					}
					const cfg = bluetoothCurd?.blueConfig || {}
					const cfgName = String(cfg.deviceName || '').trim()
					const cfgId = String(cfg.connectDeviceAddress || '').trim()
					const infoName = String(cfg.bleConnectDevInfo?.[0] || '').trim()
					const infoId = String(cfg.bleConnectDevInfo?.[1] || '').trim()
					const cfgMatched = matchesTarget(cfgName, cfgId) || matchesTarget(infoName, infoId)
					if (cfgMatched) {
						cfg.deviceName = ''
						cfg.connectDeviceAddress = ''
						cfg.isConnect = false
						cfg.bleStartBinding = false
						cfg.bleStartConnect = false
						if (Array.isArray(cfg.bleConnectDevInfo)) {
							cfg.bleConnectDevInfo = []
						}
						if (cfg.ota) {
							cfg.ota.md5_16 = ''
							cfg.ota.versions = ''
							cfg.ota.pack_size = 0
							cfg.ota.pack_num = 0
							cfg.ota.bin_url = ''
							cfg.ota.userConfirmed = false
							cfg.ota.suppressPromptInSession = false
						}
						cfg.otaSending = false
						cfg.otaAckAwait = false
						cfg.otaAckCallback = null
						cfg.otaAckPending = null
						if (cfg.otaAckTimer) {
							try { clearTimeout(cfg.otaAckTimer) } catch (_) {}
							cfg.otaAckTimer = 0
						}
					}
					const subscribedKey = normalize(this.otaSubscribedDeviceName)
					if (
						subscribedKey &&
						(
							(targetNameKey && subscribedKey === targetNameKey) ||
							(targetIdKey && subscribedKey === targetIdKey)
						)
					) {
						try { this.subscribeDeviceOta('up.unsub', PRODUCT_ID, this.otaSubscribedDeviceName) } catch (_) {}
						this.otaSubscribedDeviceName = ''
					}
					if (targetName) {
						try { this.subscribeDeviceOta('up.unsub', PRODUCT_ID, targetName) } catch (_) {}
					}
					// 清除自动重连恢复定时器（删除设备后不应再自动重连）
					this.clearAutoConnectResumeTimer()
					try { cancelAutoConnect() } catch (_) {}
				} catch (error) {
					console.log('[BLE][DELETE][APP] handleDeletedDevice failed', error)
				}
			},
			// 统一订阅/取消订阅设备 OTA 云端上报
			subscribeDeviceOta(type = 'up.sub', productID, deviceName) {
				const pid = productID || PRODUCT_ID
				const dn = deviceName || this.getDeviceNameForRequest()
				if (!pid || !dn) return
				try {
					ws.sendWs({
						type,
						body: {
							code: 'deviceOtaReport',
							params: {
								productID: pid,
								deviceName: dn
							}
						}
					})
				} catch (e) {
					console.log('[WS] subscribe deviceOtaReport failed', e)
				}
			},
			// 云端 OTA 上报处理：统一映射为 otaProgress 事件
			handleDeviceOtaReport(message) {
				try {
					if (!message || message.code !== 200) return
					if (message.path !== 'deviceOtaReport') return
					if (message.type && message.type !== 'down.pub') return
					const pid = PRODUCT_ID
					const dn = this.getDeviceNameForRequest()
					if (!pid || !dn) return
					const body = message.body || {}
					const deviceInfo = body.device || {}
					if (String(deviceInfo.productID || '') !== String(pid)) return
					if (String(deviceInfo.deviceName || '') !== String(dn)) return
					const status = Number(body.status ?? body.state ?? Number.NaN)
					const rawPercent = body.progress ?? body.percent ?? body.rate ?? body.stepPercent
					const resolvedPercent = Number(rawPercent)
					const meta = this.mapCloudOtaStatus(status)
					const desc = String(body.msg || body.message || body.desc || meta.text || '设备 OTA 状态')
					const percent = Number.isFinite(resolvedPercent) ? resolvedPercent : meta.percent
					uni.$emit('otaProgress', {
						step: meta.step,
						percent: Number.isFinite(percent) ? percent : 0,
						desc,
						module: 'firmware',
						source: 'ws'
					})
					if (status === 5) {
						console.log('[OTA][CLOUD] 设备上报升级成功')
					} else if (status === 6) {
						console.log('[OTA][CLOUD] 设备上报升级失败')
					}
				} catch (e) {
					console.log('[OTA] handleDeviceOtaReport failed', e)
				}
			},
			mapCloudOtaStatus(status) {
				const mapping = {
					0: {
						step: 'cloud_task_created',
						text: 'OTA 任务已创建',
						percent: 0
					},
					1: {
						step: 'cloud_downloading',
						text: '设备正在下载固件',
						percent: 10
					},
					2: {
						step: 'cloud_downloaded',
						text: '固件下载完成',
						percent: 40
					},
					3: {
						step: 'cloud_installing',
						text: '设备正在写入固件',
						percent: 70
					},
					4: {
						step: 'cloud_rebooting',
						text: '设备即将重启',
						percent: 90
					},
					5: {
						step: 'cloud_success',
						text: '设备升级成功',
						percent: 100
					},
					6: {
						step: 'cloud_failed',
						text: '设备升级失败',
						percent: 0
					}
				}
				return Object.prototype.hasOwnProperty.call(mapping, status) ?
					mapping[status] :
					{
						step: 'cloud_report',
						text: '设备上报 OTA 状态',
						percent: 0
					}
			},
			// BLE OTA 进度事件处理：转发到云端并写入日志
			handleOtaProgress(evt) {
				try {
					const dn = this.getDeviceNameForRequest()
					const pid = PRODUCT_ID
					if (!dn || !pid) return
					const step = String(evt?.step || '')
					const desc = String(evt?.desc || '')
					const percent = Number(evt?.percent || 0)
					const module = String(evt?.module || 'firmware')
					const source = String(evt?.source || '')
					const prefix = source === 'ws' ? '[OTA][CLOUD]' : '[OTA][PROGRESS]'
					console.log(`${prefix} step=${step} ${percent}% ${desc}`)
					if (source === 'ws') {
						return
					}
					this.otaProgressUp(pid, dn, step, percent, desc, module)
				} catch (e) {
					console.log('[OTA] handleOtaProgress failed', e)
				}
			},
			// 统一上报 OTA 进度到云端属性
			async otaProgressUp(productID, deviceName, step, percent, desc, module = 'firmware') {
				if (!productID || !deviceName) return
			},
			// 统一获取用于请求的设备名称，尽量避免为空
			getDeviceNameForRequest() {
				try {
					const fromBlueCfgName = (bluetoothCurd?.blueConfig?.deviceName || '')
					const fromDevInfo0 = (bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] || '')
					const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
					const fromActive = active?.deviceName || active?.name || ''
					const directCandidate = [fromBlueCfgName, fromDevInfo0, fromActive]
						.find((v) => typeof v === 'string' && v.trim()) || ''
					if (directCandidate) {
						return String(directCandidate).trim()
					}
					const isConnected = Boolean(bluetoothCurd?.blueConfig?.isConnect)
					if (!isConnected) {
						return ''
					}
					const fromLast = ((uni.getStorageSync('LAST_BLE_DEVICE') || {})?.name || '')
					return String(fromLast || '').trim()
				} catch (_) {
					return ''
				}
			},
			// 统一获取用于请求的当前设备版本，尽量避免为空
			getVersionForRequest(deviceName) {
				try {
					// 优先使用本次会话的版本信息
					let ver = String(bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[4] || '')
					if (ver && ver.trim()) return ver.trim()
					return ''
				} catch (_) {
					return ''
				}
			},
			normalizeBatteryPercent(value) {
				if (value === undefined || value === null) {
					return null
				}
				let num
				if (typeof value === 'string') {
					const match = value.trim().match(/-?\d+(?:\.\d+)?/)
					num = match ? Number(match[0]) : NaN
				} else {
					num = Number(value)
				}
				if (!Number.isFinite(num)) {
					return null
				}
				if (num > 100 && num <= 1000) {
					num = num / 10
				} else if (num > 1000) {
					num = num / 100
				}
				num = Math.round(num)
				if (num < 0) num = 0
				if (num > 100) num = 100
				return num
			},
			extractBatteryValueFromPayload(payload) {
				if (!payload || typeof payload !== 'object') return null
				const data = payload.data
				if (Array.isArray(data) && data.length) {
					return data[0]
				}
				if (data !== undefined && data !== null) {
					if (typeof data === 'object') {
						const objVal = data.power ?? data.percent ?? data.battery ?? data.value
						if (objVal !== undefined) return objVal
					} else {
						return data
					}
				}
				const fallback = payload.percent ?? payload.power ?? payload.battery ?? payload.value
				return fallback !== undefined ? fallback : null
			},
			updateBatteryFromPayload(payload) {
				const percent = this.normalizeBatteryPercent(this.extractBatteryValueFromPayload(payload))
				if (percent === null) return
				const deviceId = String(
					bluetoothCurd?.blueConfig?.connectDeviceAddress ||
					bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] ||
					payload?.deviceId ||
					payload?.id ||
					''
				).trim()
				const deviceName = String(
					bluetoothCurd?.blueConfig?.deviceName ||
					bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[0] ||
					payload?.deviceName ||
					payload?.name ||
					''
				).trim()
				if (!deviceId && !deviceName) return
				if (deviceId && deviceName && deviceName !== '未知设备') {
					const idKey = String(deviceId).trim().toLowerCase()
					const nameKey = String(deviceName).trim().toLowerCase()
					if (idKey && nameKey && idKey !== nameKey) {
						try { upsertBleDeviceAddr(deviceName, deviceId) } catch (_) {}
					}
				}
				try {
					uni.$emit('ble:battery', { deviceId, deviceName, percent })
				} catch (_) {}
			},
			// 语义化版本比较：返回 1 表示 a>b；-1 表示 a<b；0 表示相等
			compareVersionStrings(a, b) {
				const toParts = (s) => {
					if (!s) return [0, 0, 0]
					const cleaned = String(s).trim().replace(/^v/i, '')
					// 兼容形如 "1.2.3-beta"，只取数字部分
					const main = cleaned.split(/[-_+]/)[0]
					const parts = main.split('.')
					const nums = parts.map((p) => {
						const m = String(p).match(/\d+/)
						return m ? Number(m[0]) : 0
					})
					while (nums.length < 3) nums.push(0)
					return nums.slice(0, 3)
				}
				const [a1, a2, a3] = toParts(a)
				const [b1, b2, b3] = toParts(b)
				if (a1 !== b1) return a1 > b1 ? 1 : -1
				if (a2 !== b2) return a2 > b2 ? 1 : -1
				if (a3 !== b3) return a3 > b3 ? 1 : -1
				return 0
			},
			async fetchCloudLatestVersion(productID) {
				try {
					const dn = this.getDeviceNameForRequest()
					const localVer = this.getVersionForRequest(dn)
					if (!productID || !dn || !localVer) return ''
					const resp = await otaUpgrade({
						productID,
						deviceName: dn,
						version: localVer,
						startUpdate: false,
						hideLoading: true
					})
					const root = resp?.data?.data || resp?.data || resp || {}
					const fw = root?.firmware || {}
					const ver = String(fw?.version || fw?.versions || fw?.name || '')
					return ver || ''
				} catch (e) {
					console.log('[OTA] 获取云端版本失败', e)
					return ''
				}
			},
			// 查询最新固件详情（URL、MD5、包大小等）
			async fetchLatestFirmwareDetail(productID) {
				try {
					const dn = this.getDeviceNameForRequest()
					const localVer = this.getVersionForRequest(dn)
					if (!productID || !dn || !localVer) {
						console.log('[OTA] 获取固件详情失败：productID/deviceName/version 不完整', {
							productID,
							deviceName: dn,
							version: localVer
						})
						return null
					}
					const reqBody = {
						productID,
						deviceName: dn,
						version: localVer,
						startUpdate: false
					}
					console.log('[OTA] 请求 info/ota/upgrade', reqBody)
					const resp = await otaUpgrade({
						...reqBody,
						hideLoading: true
					})
					const root = resp?.data?.data || resp?.data || resp || {}
					const fw = root?.firmware || {}
					if (!fw || (!fw.files || fw.files.length === 0)) {
						console.log('[OTA] 云端未返回 firmware 或 files 为空', root)
						return null
					}
					const versions = String(fw?.version || fw?.versions || fw?.name || '')
					const f0 = Array.isArray(fw?.files) ? fw.files[0] : null
					const rawUrl = f0?.fileUrl || f0?.filePath
          const fileUrl = ensureFirmwareUrl(String(rawUrl || ''))
					const rawMd5OrSig = f0?.fileMd5 || f0?.signature || ''
					const md5_16 = rawMd5OrSig ? String(rawMd5OrSig).slice(8, 24) : ''
					const packSizeCandidate = (f0?.size ?? f0?.len ?? 0)
					const pack_size = Number.isFinite(Number(packSizeCandidate)) ? Number(packSizeCandidate) : 0
					console.log('[OTA] 响应解析', {
						versions,
						rawUrl: String(rawUrl || ''),
						fileUrl,
						md5_16,
						pack_size
					})
					if (!fileUrl) {
						console.log('[OTA] 云端返回但未找到 fileUrl/filePath，有效下载地址为空', rawUrl)
						return null
					}
					return {
						versions,
						fileUrl,
						rawMd5: rawMd5OrSig ? String(rawMd5OrSig) : '',
						md5_16: md5_16 ? String(md5_16) : '',
						pack_size
					}
				} catch (e) {
					console.log('[OTA] 获取固件详情失败', e)
					return null
				}
			},
			// send_end 后自动检查并提示 OTA
			async tryAutoOtaAfterSendEnd() {
				const result = {
					upgradeStarted: false,
					handled: false
				}
				const pid = PRODUCT_ID
				const dn = this.getDeviceNameForRequest()
				const localVer = this.getVersionForRequest(dn)
				if (!pid || !dn || !localVer) {
					return result
				}
				result.handled = true
				// 若当前会话已选择“稍后”，则不再弹窗提醒
				try {
					if (bluetoothCurd?.blueConfig?.ota?.suppressPromptInSession) {
						console.log('[OTA] 用户此前选择稍后，本次会话不再弹窗提示')
						return result
					}
				} catch (_) {}
				const detail = await this.fetchLatestFirmwareDetail(pid)
				if (!detail || !detail.versions || !detail.fileUrl) {
					return result
				}
				const packageKey = this.getOtaPackageKey(detail.versions, detail.fileUrl)
				if (packageKey && this.otaAutoPromptRejectedKey === packageKey) {
					console.log('[OTA] 用户已选择稍后（auto prompt），本次保持断开', packageKey)
					return result
				}
				const cmp = this.compareVersionStrings(localVer, detail.versions)
				if (cmp >= 0) {
					console.log(`[OTA] 无需自动升级，本地 ${localVer} >= 云端 ${detail.versions}`)
					return result
				}
				console.log(`[OTA] 自动检测到新版本：${localVer} -> ${detail.versions}`)
				try {
					if (bluetoothCurd && bluetoothCurd.blueConfig && bluetoothCurd.blueConfig.ota) {
						bluetoothCurd.blueConfig.ota.versions = detail.versions
						bluetoothCurd.blueConfig.ota.bin_url = detail.fileUrl
						if (detail.md5_16) bluetoothCurd.blueConfig.ota.md5_16 = detail.md5_16
						if (detail.pack_size) bluetoothCurd.blueConfig.ota.pack_size = detail.pack_size
					}
				} catch (error) {
					console.log('[OTA] 写入 OTA 配置失败', error)
				}
				// 改为全局弹窗：由 App.vue 统一处理用户交互与启动升级
				const confirmed = await this.emitOtaPromptAndWait({
					source: 'device_send_end',
					localVer,
					versions: detail.versions,
					fileUrl: detail.fileUrl,
					md5_16: detail.md5_16,
					pack_size: detail.pack_size
				})
				if (confirmed) {
					this.otaProgressUp(pid, dn, 'prepare', 0, `准备升级到 ${detail.versions}`, 'firmware')
					result.upgradeStarted = true
				}
				return result
			},
			// send_end 结束后安全断开当前 BLE 连接
			async disconnectBleAfterSendEnd() {
				try {
					if (this.sendEndDisconnecting) {
						console.log('[BLE][GLOBAL] closeBLEConnection already in progress, skip')
						return
					}
					const deviceId = bluetoothCurd?.blueConfig?.connectDeviceAddress ||
						bluetoothCurd?.blueConfig?.bleConnectDevInfo?.[1] ||
						''
					if (!deviceId) {
						console.log('[BLE][GLOBAL] missing deviceId, skip close after send_end')
						return
					}
					this.sendEndDisconnecting = true
					this.pauseAutoConnectAfterSendEnd()
					console.log('[BLE][GLOBAL] closeBLEConnection after send_end', deviceId)
					let closeOk = false
					try {
						await bluetoothCurd.closeBLEConnection(deviceId)
						closeOk = true
					} catch (closeErr) {
						console.log('[BLE][GLOBAL] closeBLEConnection after send_end failed', closeErr)
					}
					// 无论连接关闭是否成功，都主动重置一次适配器，确保彻底释放占用
					// try {
					// 	const closed = await Promise.resolve(bluetoothCurd.closeBluetoothAdapter())
					// 	if (closed) {
					// 		setTimeout(() => {
					// 			try {
					// 				bluetoothCurd.openBluetoothAdapter()
					// 			} catch (e) {
					// 				console.log('[BLE][GLOBAL] reopen adapter after send_end failed', e)
					// 			}
					// 		}, 400)
					// 	} else if (!closeOk) {
					// 		console.log('[BLE][GLOBAL] adapter close skipped (already reset elsewhere)')
					// 	}
					// } catch (adapterErr) {
					// 	console.log('[BLE][GLOBAL] adapter reset after send_end failed', adapterErr)
					// }
				} catch (error) {
					console.log('[BLE][GLOBAL] close connection after send_end failed', error)
				} finally {
					try {
						setTimeout(() => {
							this.sendEndDisconnecting = false
						}, 2000)
					} catch (_) {
						this.sendEndDisconnecting = false
					}
				}
			},
				pauseAutoConnectAfterSendEnd() {
					try {
						suppressAutoConnectFor(5000)
					} catch (_) {}
					// 注意：不再调用 cancelAutoConnect()，因为那会停止5秒定时器
					// 现在的简化设计中，抑制期只阻止连接尝试，不影响定时器运行
					// 不再需要 resume timer，因为定时器会自动在抑制期结束后恢复连接
				},
				scheduleAutoConnectResume(delayMs = 5000) {
					this.clearAutoConnectResumeTimer()
					try {
						this.autoConnectResumeTimer = setTimeout(() => {
						this.autoConnectResumeTimer = null
						try {
							this.tryAutoConnectBle()
						} catch (error) {
							console.log('[BLE][AUTO] resume connect failed', error)
						}
					}, delayMs)
				} catch (_) {
					this.autoConnectResumeTimer = null
				}
			},
			clearAutoConnectResumeTimer() {
				try {
					if (this.autoConnectResumeTimer) {
						clearTimeout(this.autoConnectResumeTimer)
						this.autoConnectResumeTimer = null
					}
				} catch (_) {
					this.autoConnectResumeTimer = null
				}
			},
			emitOtaPromptAndWait(payload) {
				return new Promise((resolve) => {
					let settled = false
					const settle = (confirmed) => {
						if (settled) return
						settled = true
						resolve(Boolean(confirmed))
					}
					try {
						uni.$emit('otaPrompt', {
							...(payload || {}),
							decisionResolver: settle
						})
					} catch (error) {
						console.log('[OTA][GLOBAL] emit otaPrompt failed', error)
						settle(false)
					}
				})
			},
			// 全局 OTA 弹窗处理
				async handleOtaPrompt(payload) {
					try {
						const decisionResolver = typeof payload?.decisionResolver === 'function'
							? payload.decisionResolver
							: null
						let decisionSettled = false
						let promptShown = false
						const resolvePromptWaiters = (confirmed) => {
							const waiters = Array.isArray(this.otaPromptWaiters) ? this.otaPromptWaiters.slice() : []
							this.otaPromptWaiters = []
							waiters.forEach((resolver) => {
								try {
									resolver(Boolean(confirmed))
								} catch (_) {}
							})
						}
						const settleDecision = (confirmed) => {
							if (decisionSettled) return
							decisionSettled = true
							try {
								decisionResolver && decisionResolver(Boolean(confirmed))
							} catch (_) {}
							if (promptShown) {
								resolvePromptWaiters(confirmed)
							}
						}
						const enqueuePromptWaiter = (resolver) => {
							if (typeof resolver === 'function') {
								this.otaPromptWaiters.push(resolver)
							}
						}
						const source = String(payload?.source || '')
						const triggeredBySendEnd = source === 'device_send_end'
						const forcePrompt = payload?.force === true || source === 'manual_compare'
					const disconnectAfterSendEndIfNeeded = () => {
						if (!triggeredBySendEnd) return
						try {
							this.disconnectBleAfterSendEnd()
						} catch (e) {
							console.log('[OTA][GLOBAL] disconnect after send_end prompt dismissed failed', e)
						}
					}
					const ota = (bluetoothCurd && bluetoothCurd.blueConfig && bluetoothCurd.blueConfig.ota) ?
						bluetoothCurd.blueConfig.ota : {}
					// 若已有弹窗展示，复用结果，避免 send_end 期间被提前断开
					if (this.otaPromptShowing) {
						console.log('[OTA][GLOBAL] prompt already showing, wait for decision')
						enqueuePromptWaiter(decisionResolver)
						return
					}
					// 会话内“稍后”抑制：若已选择稍后，则不再弹窗
						if (ota && ota.suppressPromptInSession && !forcePrompt) {
							console.log('[OTA][GLOBAL] suppress in session, skip prompt')
							settleDecision(false)
							return
						}
					const localVer = String(payload?.localVer || '')
					const cloudVer = String(payload?.versions || ota.versions || '')
					const fileUrl = String(payload?.fileUrl || ota.bin_url || '')
					const md5_16 = String(payload?.md5_16 || ota.md5_16 || '')
					const pack_size = Number(payload?.pack_size || ota.pack_size || 0)
					const packageKey = this.getOtaPackageKey(cloudVer, fileUrl)
					if (!cloudVer || !fileUrl) {
						console.log('[OTA][GLOBAL] missing versions or fileUrl, skip prompt', {
							cloudVer,
							fileUrl
						})
						settleDecision(false)
						return
					}
					// 记录提示事件到云端，便于观测用户交互
					try {
						const dn = this.getDeviceNameForRequest()
						const pid = PRODUCT_ID
						const desc = `提示用户升级：${localVer || '未知'} → ${cloudVer}`
						this.otaProgressUp(pid, dn, 'prompt', 0, desc, 'firmware')
					} catch (_) {}
					// 去重：同一版本+同一地址在60秒内不重复弹窗
						if (!forcePrompt) {
							try {
								const now = Date.now()
								const key = `${cloudVer}#${fileUrl}`
								if (this.lastOtaPromptKey === key && now - (this.lastOtaPromptTs || 0) < 60000) {
									console.log('[OTA][GLOBAL] duplicate prompt within 60s, skip')
									settleDecision(false)
									return
								}
								this.lastOtaPromptKey = key
								this.lastOtaPromptTs = now
							} catch (e) {}
						}
					// 统一弹窗
					this.otaPromptShowing = true
					promptShown = true
					let res
					try {
						const formatSize = (n) => {
							const num = Number(n || 0)
							if (!Number.isFinite(num) || num <= 0) return '未知大小'
							if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
							if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`
							return `${num} B`
						}
						const sizeTip = pack_size > 0 ? `更新包大小：${formatSize(pack_size)}\n` : ''
						const caution = [
							'升级前请确认：',
							'1) 手机与设备保持近距离，并保持蓝牙与网络连接稳定；',
							'2) 升级过程中请不要退出应用或断开蓝牙；',
							'3) 设备可能会自动重启，这是正常现象。'
						].join('\n')
						res = await new Promise((resolve) => {
							try {
								uni.showModal({
									title: '版本更新',
									content: `发现新版本：${localVer || '当前未知'} → ${cloudVer}\n${sizeTip}${caution}\n\n是否现在开始升级？`,
									confirmText: '立即升级',
									cancelText: '稍后',
									success: (r) => resolve(r),
									fail: () => resolve({
										confirm: false,
										cancel: true
									})
								})
							} catch (e) {
								resolve({
									confirm: false,
									cancel: true
								})
							}
						})
					} finally {
						// 无论结果如何，都释放并发锁
						this.otaPromptShowing = false
					}
					const confirm = !!(res && res.confirm)
					if (!confirm) {
						try {
							bluetoothCurd.blueConfig.ota.suppressPromptInSession = true
						} catch (_) {}
						try {
							bluetoothCurd.blueConfig.ota.userConfirmed = false
						} catch (_) {}
						console.log('[OTA][GLOBAL] user chose later, suppress in current session')
						if (triggeredBySendEnd && packageKey) {
							this.otaAutoPromptRejectedKey = packageKey
						}
						settleDecision(false)
						disconnectAfterSendEndIfNeeded()
						return
					}
					// 二次确认：提醒注意事项，确保用户已准备好
					try {
						const res2 = await new Promise((resolve) => {
							try {
								uni.showModal({
									title: '开始升级',
									content: '请再次确认您已满足以上条件：电量充足、连接稳定、保持应用在前台。\n\n点击“我已准备好”开始升级。',
									confirmText: '我已准备好',
									cancelText: '稍后',
									success: (r) => resolve(r),
									fail: () => resolve({
										confirm: false,
										cancel: true
									})
								})
							} catch (e) {
								resolve({
									confirm: true
								})
							}
						})
						if (!res2 || !res2.confirm) {
							try {
								bluetoothCurd.blueConfig.ota.suppressPromptInSession = true
							} catch (_) {}
							if (triggeredBySendEnd && packageKey) {
								this.otaAutoPromptRejectedKey = packageKey
							}
							settleDecision(false)
							disconnectAfterSendEndIfNeeded()
							return
						}
					} catch (_) {}
					// 用户确认：写入 OTA 信息并启动升级
					try {
						bluetoothCurd.blueConfig.ota.versions = cloudVer
						bluetoothCurd.blueConfig.ota.bin_url = fileUrl
						if (md5_16) bluetoothCurd.blueConfig.ota.md5_16 = md5_16
						if (pack_size > 0) bluetoothCurd.blueConfig.ota.pack_size = pack_size
					} catch (e) {
						console.log('[OTA][GLOBAL] write ota config failed', e)
					}
					try {
						bluetoothCurd.blueConfig.ota.userConfirmed = true
						if (this.otaAutoPromptRejectedKey && packageKey && this.otaAutoPromptRejectedKey ===
							packageKey) {
							this.otaAutoPromptRejectedKey = ''
						}
						uni.showToast({
							title: '正在准备升级…',
							icon: 'none',
							duration: 2000
						})
						try {
							const pid = PRODUCT_ID
							const dn = this.getDeviceNameForRequest()
							const localVer = this.getVersionForRequest(dn)
							if (pid && dn && localVer) {
								try {
									console.log('[OTA][GLOBAL] confirm start via api', {
										productID: pid,
										deviceName: dn,
										version: localVer
									})
								} catch (_) {}
								await otaUpgrade({
									productID: pid,
									deviceName: dn,
									version: localVer,
									startUpdate: true,
									hideLoading: true
								})
							}
						} catch (apiErr) {
							console.log('[OTA][GLOBAL] startUpdate api failed (continue BLE)', apiErr)
						}
						// 跳转到设备页展示 OTA 进度（如果当前不在设备页）
						try {
							const pages = getCurrentPages()
							const currentRoute = pages.length > 0 ? pages[pages.length - 1].route : ''
							if (currentRoute !== 'pages/device/index') {
								uni.switchTab({
									url: '/pages/device/index'
								})
							}
						} catch (e) {
							console.log('[OTA][GLOBAL] switchTab to device page failed', e)
						}
						bluetoothCurd.bleStartOtaUpgrade({
							bin_url: fileUrl,
							versions: cloudVer,
							md5_16,
							pack_size
						})
						settleDecision(true)
						// 复位确认标记，避免后续误触发（当前调用已进入）
						try {
							setTimeout(() => {
								bluetoothCurd.blueConfig.ota.userConfirmed = false
							}, 0)
						} catch (e) {}
					} catch (err) {
						console.log('[OTA][GLOBAL] start upgrade failed', err)
						settleDecision(false)
						uni.showToast({
							title: '升级启动失败，请稍后重试',
							icon: 'none'
						})
					}
				} catch (error) {
					console.log('[OTA][GLOBAL] prompt handler error', error)
					settleDecision(false)
				}
			},
			getOtaPackageKey(versions, fileUrl) {
				if (!versions || !fileUrl) return ''
				return `${versions}#${fileUrl}`
			},
			ensureBleBootstrap(force = false) {
				const token = store.state['ithingsToken']
				if (!token) {
					return
				}
				this.tryAutoConnectBle(force)
			},
			async ensureProjectBootstrap() {
				const token = store.state['ithingsToken']
				if (!token) {
					return
				}
				if (this.projectBootstrapPending) {
					return this.projectBootstrapPending
				}
				const now = Date.now()
				if (this.projectBootstrapAt && now - this.projectBootstrapAt < 1500) {
					return
				}
				this.projectBootstrapAt = now
				this.projectBootstrapPending = (async () => {
					try {
						await ensureUserInfo({ force: false })
					} catch (_) {}
					try {
						await ensureProjectId({ force: true })
					} catch (_) {}
					try {
						await this.syncProjectDevices()
					} catch (_) {}
				})().finally(() => {
					this.projectBootstrapPending = null
				})
				return this.projectBootstrapPending
			},
			async syncProjectDevices() {
				const token = store.state['ithingsToken']
				const projectId = store.state['ithingsProjectId']
				if (!token || !projectId) {
					return
				}
				const unwrap = (raw) => {
					let current = raw
					while (current && typeof current === 'object' && current.data && typeof current.data === 'object') {
						current = current.data
					}
					return (current && typeof current === 'object') ? current : {}
				}
				const resp = await getDevice({})
				const payload = unwrap(resp)
				const list = Array.isArray(payload.list)
					? payload.list
					: Array.isArray(payload.items)
						? payload.items
						: Array.isArray(payload)
							? payload
							: []
				return list
			},
			redirectToLoginIfNeeded() {
				try {
					// 如果已有登录跳转在进行中，直接返回 false 避免重复跳转
					if (isLoginNavigationInProgress()) {
						console.log('[APP] redirectToLoginIfNeeded skipped: navigation in progress')
						return false
					}
					const tokenState = store.state['ithingsToken']
					const normalizedToken = (() => {
						if (!tokenState) return ''
						if (typeof tokenState === 'string') return tokenState
						if (typeof tokenState === 'object' && tokenState !== null) {
							return tokenState.accessToken || tokenState.token || ''
						}
						return ''
					})()
					if (normalizedToken) {
						return true
					}
					const whitelist = ['pages/login/login', 'pages/login/sms', 'pages/register/index',
						'pages/verify/index']
					let currentRoute = ''
					try {
						const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
						if (Array.isArray(pages) && pages.length) {
							const page = pages[pages.length - 1]
							currentRoute = page?.route || page?.$page?.route || page?.$page?.fullPath || ''
						}
					} catch (e) {
						currentRoute = ''
					}
					const normalizedRoute = String(currentRoute || '').replace(/^\//, '').split('?')[0]
					const isAllowed = !normalizedRoute || whitelist.some((path) => path.replace(/^\//, '') === normalizedRoute)
					if (!isAllowed) {
						console.log('[APP] redirectToLoginIfNeeded: token expired, redirecting to login')
						markLoginNavigation('app_redirect')
						uni.reLaunch({
							url: '/pages/login/login',
							complete: () => {
								resetLoginNavigation(300)
							}
						})
					}
				} catch (err) {
					console.log('[APP] redirectToLoginIfNeeded error', err)
				}
				return false
			},
			setupBleLoginWatcher() {
				if (this.bleLoginWatcherStop) {
					return
				}
				this.bleLoginWatcherStop = store.subscribe((mutation, state) => {
					try {
						if (mutation.type === '$uStore' && mutation.payload && mutation.payload.name ===
							'ithingsToken' && state['ithingsToken']) {
							console.log('[BLE][AUTO] login token ready, start scan/connect')
							this.ensureBleBootstrap(true)
							this.ensureProjectBootstrap()
						}
					} catch (err) {
						console.log('[BLE][AUTO] login watcher error', err)
					}
				})
			},
			tryAutoConnectBle(force = false) {
				try {
					// App 启动/登录后启动5秒自动连接定时任务
					// 延迟几百毫秒再触发，避免在适配器/权限刚就绪的瞬间发起连接导致失败率偏高
					const delayMs = force ? 600 : 0
					if (delayMs > 0) {
						setTimeout(() => {
							try {
								ensureBleDiscovery()
							} catch (error) {
								console.log('[BLE][AUTO] ensureBleDiscovery failed (delayed)', error)
							}
						}, delayMs)
					} else {
						ensureBleDiscovery()
					}
				} catch (error) {
					console.log('[BLE][AUTO] ensureBleDiscovery failed', error)
				}
			},
			ensureAndroidKeepAlive() {
				// 注释掉通知权限申请，用户可以忽略并正常使用蓝牙
				// try {
				// 	ensurePostNotificationsPermission()
				// } catch (error) {
				// 	console.log('[KEEPALIVE][ANDROID] ensure notifications permission failed', error)
				// }
				// 禁用电池优化弹窗（荣耀手机等设备不兼容，会导致死循环弹窗）
				// try {
				// 	ensureIgnoreBatteryOptimizations()
				// } catch (error) {
				// 	console.log('[KEEPALIVE][ANDROID] ensure ignore battery failed', error)
				// }
				// 使用 Ba-Notify 显示常驻通知（仅在设备已连接时显示"已连接"通知）
				try {
					// 注释掉通知权限弹窗，用户可以忽略并正常使用蓝牙
					// ensureNotifyPermission().then((enabled) => {
					// 	if (enabled) {
					// 		const isConnected = Boolean(bluetoothCurd.blueConfig?.isConnect)
					// 		if (isConnected) {
					// 			showBleConnectedNotification()
					// 		}
					// 		// 未连接时不显示通知，避免误导用户
					// 	}
					// })
				} catch (error) {
					console.log('[KEEPALIVE][ANDROID] show notification failed', error)
				}
			},
			startAndroidBleKeepAlive() {
        console.log('startAndroidBleKeepAlive');
        
				let started = false
				try {
					const deviceName = this.getDeviceNameForRequest()
					const isConnected = Boolean(bluetoothCurd.blueConfig?.isConnect)
					const text = isConnected
						? `已连接 ${deviceName || '设备'}，后台保持连接`
						: '后台保持连接并自动重连'
					started = startBleForegroundService({
						title: '蓝牙后台服务',
						text
					})
				} catch (error) {
					console.log('[KEEPALIVE][ANDROID] start foreground service failed', error)
				}
				// 若前台服务未能启动，回退到常驻通知（仅在设备已连接时显示）
				if (!started) {
          console.log('前台服务未能启动，回退到常驻通知');
          
					try {
						const isConnectedForNotify = Boolean(bluetoothCurd.blueConfig?.isConnect)
						if (isConnectedForNotify) {
							showBleConnectedNotification()
						}
					} catch (error) {
						console.log('[KEEPALIVE][ANDROID] show notification failed', error)
					}
				} else {
					try {
						cancelBleServiceNotification()
					} catch (error) {
						console.log('[KEEPALIVE][ANDROID] cancel fallback notification failed', error)
					}
				}
			},
			stopAndroidBleKeepAlive() {
				try {
					stopBleForegroundService()
				} catch (error) {
					console.log('[KEEPALIVE][ANDROID] stop foreground service failed', error)
				}
				try {
					cancelBleServiceNotification()
				} catch (error) {
					console.log('[KEEPALIVE][ANDROID] cancel notification failed', error)
				}
			},
			// 启动后台自动重连调度器（锁屏/后台时保持数据采集能力）
			startBackgroundAutoReconnect() {
				this.isInBackground = true
				// 如果已有定时器在运行，不重复启动
				if (this.backgroundReconnectTimer) {
					console.log('[BLE][BG] background reconnect timer already running')
					return
				}
				const token = store.state['ithingsToken']
				if (!token) {
					console.log('[BLE][BG] no token, skip background reconnect')
					return
				}
				console.log('[BLE][BG] start background auto reconnect scheduler')
				// 立即尝试一次连接（如果当前未连接）
				this.tryBackgroundReconnect()
				// 启动定时器，定期检查并重连
				this.backgroundReconnectTimer = setInterval(() => {
					this.tryBackgroundReconnect()
				}, this.backgroundReconnectIntervalMs)
			},
			// 停止后台自动重连调度器
			stopBackgroundAutoReconnect() {
				if (this.backgroundReconnectTimer) {
					console.log('[BLE][BG] stop background auto reconnect scheduler')
					clearInterval(this.backgroundReconnectTimer)
					this.backgroundReconnectTimer = null
				}
			},
			// 启动后台心跳日志（用于观察定时器是否被冻结）
			startBackgroundHeartbeat() {
				if (this.backgroundHeartbeatTimer) {
					console.log('[APP][BG] heartbeat already running')
					return
				}
				console.log('[APP][BG] start heartbeat logger')
				let count = 0
				this.backgroundHeartbeatTimer = setInterval(() => {
					count += 1
					console.log('[APP][BG] heartbeat', { count, ts: Date.now() })
				}, this.backgroundHeartbeatIntervalMs)
			},
			// 停止后台心跳日志
			stopBackgroundHeartbeat() {
				if (this.backgroundHeartbeatTimer) {
					console.log('[APP][BG] stop heartbeat logger')
					clearInterval(this.backgroundHeartbeatTimer)
					this.backgroundHeartbeatTimer = null
				}
			},
			// 后台尝试重连（仅在未连接时触发）
			tryBackgroundReconnect() {
				try {
					// 检查是否仍在后台
					if (!this.isInBackground) {
						console.log('[BLE][BG] not in background, skip reconnect')
						return
					}
					// 检查用户是否主动断开连接（如果是则不自动重连）
					if (this.userManuallyDisconnected) {
						console.log('[BLE][BG] user manually disconnected, skip auto reconnect')
						return
					}
					// 检查是否已连接
					if (bluetoothCurd.blueConfig?.isConnect) {
						console.log('[BLE][BG] already connected, skip reconnect')
						return
					}
					// 检查是否有 token
					const token = store.state['ithingsToken']
					if (!token) {
						console.log('[BLE][BG] no token, skip reconnect')
						return
					}
					console.log('[BLE][BG] attempting background reconnect...')
					// 使用 ignoreSuppressed 选项，忽略 send_end 后的抑制期
					// 因为在后台模式下我们希望持续保持数据采集
					try { ensureBleDiscovery() } catch (_) {}
					triggerAutoConnectIfNeeded({
						force: false,
						ignoreSuppressed: true
					})
				} catch (error) {
					console.log('[BLE][BG] background reconnect failed', error)
				}
				},
				// OTA 重连前确保存在可用的自动连接目标（ACTIVE_DEVICE_FOR_TODAY）
				ensureOtaReconnectTarget() {
					try {
						const active = uni.getStorageSync('ACTIVE_DEVICE_FOR_TODAY') || {}
						const activeName = String(active.deviceName || active.name || '').trim()
						const activeId = String(active.deviceId || active.id || '').trim()
						if (activeName || activeId) {
							return true
						}
						const cfg = bluetoothCurd?.blueConfig || {}
						const last = uni.getStorageSync('LAST_BLE_DEVICE') || {}
						const fallbackName = String(
							cfg.deviceName ||
							cfg.bleConnectDevInfo?.[0] ||
							last.name ||
							this.getDeviceNameForRequest() ||
							''
						).trim()
						const fallbackId = String(
							cfg.connectDeviceAddress ||
							cfg.bleConnectDevInfo?.[1] ||
							last.id ||
							last.deviceId ||
							''
						).trim()
						if (!fallbackName && !fallbackId) {
							console.log('[OTA][RECONNECT] 缺少重连目标，无法补齐 ACTIVE_DEVICE_FOR_TODAY')
							return false
						}
						const normalizedName = fallbackName || fallbackId
						const nextActive = {
							deviceName: normalizedName,
							deviceId: fallbackId,
							profileName: String(last.profileName || '').trim()
						}
						uni.setStorageSync('ACTIVE_DEVICE_FOR_TODAY', nextActive)
						console.log('[OTA][RECONNECT] 已补齐 ACTIVE_DEVICE_FOR_TODAY', nextActive)
						return true
					} catch (error) {
						console.log('[OTA][RECONNECT] ensure target failed', error)
						return false
					}
				},
				// OTA 完成后启动自动重连轮询
				startOtaReconnect() {
					this.stopOtaReconnect()
					this.otaReconnectRetryCount = 0
					this.ensureOtaReconnectTarget()
					console.log(`[OTA][RECONNECT] 将在 ${this.otaReconnectDelayMs / 1000}s 后开始尝试重连`)
					uni.showToast({ title: '升级完成，等待设备重启后自动重连…', icon: 'none', duration: 3000 })
					this.otaReconnectTimer = setTimeout(() => {
						this.otaReconnectTimer = null
						this.doOtaReconnectLoop()
				}, this.otaReconnectDelayMs)
			},
			// OTA 重连轮询
			doOtaReconnectLoop() {
				if (bluetoothCurd.blueConfig?.isConnect) {
					console.log('[OTA][RECONNECT] 已连接，停止重连轮询')
					this.stopOtaReconnect()
					uni.showToast({ title: '设备已重新连接', icon: 'success', duration: 2000 })
					return
				}
				this.otaReconnectRetryCount++
				const maxRetries = Number(this.otaReconnectMaxRetries) || 0
				if (maxRetries > 0 && this.otaReconnectRetryCount > maxRetries) {
					console.log('[OTA][RECONNECT] 达到最大重试次数，停止重连')
					this.stopOtaReconnect()
					uni.showToast({ title: '自动重连超时，请手动连接设备', icon: 'none', duration: 3000 })
					return
				}
				const retryLabel = maxRetries > 0
					? `${this.otaReconnectRetryCount}/${maxRetries}`
					: `${this.otaReconnectRetryCount}/unlimited`
				console.log(`[OTA][RECONNECT] 第 ${retryLabel} 次尝试重连`)
					try {
						// 清除 send_end 的自动连接抑制，允许立即重连
						cancelAutoConnect()
						this.ensureOtaReconnectTarget()
						try { ensureBleDiscovery() } catch (_) {}
						triggerAutoConnectIfNeeded({ force: true, ignoreSuppressed: true })
					} catch (error) {
					console.log('[OTA][RECONNECT] triggerAutoConnect failed', error)
				}
				this.otaReconnectTimer = setTimeout(() => {
					this.otaReconnectTimer = null
					this.doOtaReconnectLoop()
				}, this.otaReconnectIntervalMs)
			},
			// 停止 OTA 重连轮询
			stopOtaReconnect() {
				if (this.otaReconnectTimer) {
					clearTimeout(this.otaReconnectTimer)
					this.otaReconnectTimer = null
				}
				this.otaReconnectRetryCount = 0
			},
			// 监听 OTA 进度，在发送完成或云端上报成功时启动重连
			handleOtaProgressForReconnect(evt) {
				try {
					const step = String(evt?.step || '')
					// completed = BLE 分包发送完成（设备即将重启）
					// cloud_success = 云端上报设备升级成功
					if (step === 'completed' || step === 'cloud_success') {
						console.log(`[OTA][RECONNECT] 检测到 OTA ${step}，启动自动重连`)
						this.startOtaReconnect()
					}
					// 如果升级失败，停止可能已启动的重连
					if (step === 'failed' || step === 'cloud_failed') {
						console.log(`[OTA][RECONNECT] 检测到 OTA ${step}，停止重连`)
						this.stopOtaReconnect()
					}
				} catch (e) {
					console.log('[OTA][RECONNECT] handleOtaProgressForReconnect error', e)
				}
			},
			// 亮屏后检查并恢复蓝牙连接（解决熄屏后蓝牙状态丢失问题）
			async checkAndRecoverBleConnection() {
				try {
					const token = store.state['ithingsToken']
					if (!token) {
						console.log('[BLE][RESUME] no token, skip recovery')
						return
					}
					const wasConnected = bluetoothCurd.blueConfig?.isConnect
					const deviceId = bluetoothCurd.blueConfig?.connectDeviceAddress
					console.log('[BLE][RESUME] check connection state', { wasConnected, deviceId })
					// 通过系统 API 验证蓝牙适配器和连接状态是否真实有效
					let adapterAvailable = false
					let reallyConnected = false
					try {
						const adapterState = await new Promise((resolve) => {
							uni.getBluetoothAdapterState({
								success: (res) => resolve(res),
								fail: () => resolve(null)
							})
						})
						adapterAvailable = !!(adapterState && adapterState.available)
						console.log('[BLE][RESUME] adapter state', adapterState)
					} catch (_) {}
					// 如果适配器不可用，不要立即重置状态（可能是暂时性的）
					// 只在多次检测都失败后才重置，避免误判
					if (!adapterAvailable) {
						console.log('[BLE][RESUME] adapter temporarily unavailable, skip recovery this time')
						// 不重置状态，让自动重连机制自己处理
						return
					} else if (wasConnected && deviceId) {
						// 适配器可用但之前有连接，验证连接是否仍然有效
						try {
							const connResult = await new Promise((resolve) => {
								uni.getConnectedBluetoothDevices({
									services: [],
									success: (res) => resolve(res),
									fail: () => resolve(null)
								})
							})
							const devices = connResult?.devices || []
							reallyConnected = devices.some(d => 
								String(d.deviceId || '').toLowerCase() === String(deviceId).toLowerCase()
							)
							console.log('[BLE][RESUME] connected devices check', { 
								found: devices.length, 
								reallyConnected,
								targetId: deviceId
							})
						} catch (_) {}
						// 如果实际已断开但状态还是已连接，重置状态
						if (!reallyConnected) {
							console.log('[BLE][RESUME] connection lost during screen off, reset state')
							bluetoothCurd.blueConfig.isConnect = false
							bluetoothCurd.blueConfig.isListenCharacteristic = false
						}
					}
					// 延迟后重新初始化蓝牙并尝试连接
					setTimeout(() => {
						try {
							// 如果当前未连接，强制触发自动连接
							if (!bluetoothCurd.blueConfig?.isConnect) {
								console.log('[BLE][RESUME] trigger auto connect after screen on')
								this.ensureBleBootstrap(true)
							}
						} catch (error) {
							console.log('[BLE][RESUME] ensureBleBootstrap failed', error)
						}
					}, 800)
				} catch (error) {
					console.log('[BLE][RESUME] checkAndRecoverBleConnection failed', error)
				}
			}
		}
	}
</script>

<style>
	/* 应用全局样式 */
	page {
		font-family: 'PingFang SC', 'Helvetica Neue', Arial, sans-serif;
		background-color: #F5F7FB;
		color: #1A1F36;
	}

	view,
	scroll-view {
		box-sizing: border-box;
	}

	text {
		box-sizing: border-box;
	}
</style>
