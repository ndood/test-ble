<template>
	<view class="settings-page">
		<view class="settings-card">
            <view class="settings-row">
                <text class="settings-text">打卡提醒</text>
                <view class="settings-right">
                    <switch :checked="reminderEnabled" color="#34C759" @change="onToggleReminder" />
                </view>
            </view>
            <view class="divider"></view>
			<view class="settings-row" @tap="handleBatteryOptimization">
				<text class="settings-text">电池优化设置</text>
				<image class="arrow-icon" src="/static/ui/common/icon-symbol.png" mode="aspectFit"></image>
			</view>
            <view class="divider"></view>
			<view class="settings-row" @tap="handleLogout">
				<text class="settings-text">退出登录</text>
				<image class="arrow-icon" src="/static/ui/common/icon-symbol.png" mode="aspectFit"></image>
			</view>
		</view>
	</view>

    <!-- 时间选择器（上午/下午 + 时 + 分） -->
    <view v-if="pickerVisible" class="picker-mask">
        <view class="picker-modal">
            <view class="picker-header">
                <text class="picker-title">选择提醒时间</text>
                <view class="picker-actions">
                    <text class="btn-cancel" @tap="closePicker">取消</text>
                    <text class="btn-confirm" @tap="confirmPicker">确定</text>
                </view>
            </view>

            <picker-view
                class="picker-view"
                :value="pickerIndex"
                indicator-style="height: 80rpx;"
                @change="onPickerChange"
            >
                <picker-view-column>
                    <view class="picker-item" v-for="item in ampmOptions" :key="item">{{ item }}</view>
                </picker-view-column>
                <picker-view-column>
                    <view class="picker-item" v-for="h in hoursOptions" :key="h">{{ h }}</view>
                </picker-view-column>
                <picker-view-column>
                    <view class="picker-item" v-for="m in minutesOptions" :key="m">{{ m }}</view>
                </picker-view-column>
            </picker-view>
        </view>
    </view>
</template>

<script>
	import store from '../../../store/index.ts'
	import { loginOut } from '@/utils/request'
	import { loadSettings, setReminderEnabled, setReminderTime } from '../../../utils/reminder'
	import { ensureIgnoreBatteryOptimizations } from '@/utils/androidKeepAlive'
	export default {
		data() {
			return {
                reminderEnabled: true,
                reminderTime: '08:00',
				pickerVisible: false,
				ampmOptions: ['上午', '下午'],
				hoursOptions: Array.from({ length: 12 }, (_, i) => i + 1),
				minutesOptions: Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')),
				pickerIndex: [0, 7, 0] // 上午 8 点 00 分
			}
		},
        computed: {
            displayReminderTime() {
                const [hh, mm] = this.reminderTime.split(':')
                const h = parseInt(hh)
                const ampm = h >= 12 ? '下午' : '上午'
                const h12 = h % 12 === 0 ? 12 : h % 12
                return `${ampm} ${String(h12).padStart(2, '0')}:${mm}`
            }
        },
        created() {
            const s = loadSettings()
            this.reminderEnabled = s.enabled
            this.reminderTime = s.time
            // 初始化 pickerIndex
            const h = parseInt(s.time.split(':')[0])
            const m = s.time.split(':')[1]
            const ampmIdx = h >= 12 ? 1 : 0
            const hour12 = h % 12 === 0 ? 12 : h % 12
            const hourIdx = this.hoursOptions.indexOf(hour12)
            const minuteIdx = this.minutesOptions.indexOf(m)
            this.pickerIndex = [ampmIdx, hourIdx >= 0 ? hourIdx : 7, minuteIdx >= 0 ? minuteIdx : 0]
        },
		methods: {
            onToggleReminder(e) {
                const enabled = !!e.detail.value
                this.reminderEnabled = enabled
                setReminderEnabled(enabled)
                if (enabled) {
                    // 开启后立即弹出时间选择器
                    this.pickerVisible = true
                } else {
                    this.pickerVisible = false
                }
                uni.showToast({ title: enabled ? '已开启打卡提醒' : '已关闭打卡提醒', icon: 'none' })
            },
			showReminder() {
                if (!this.reminderEnabled) {
                    uni.showToast({ title: '请先开启打卡提醒', icon: 'none' })
                    return
                }
				this.pickerVisible = true
			},
			onPickerChange(e) {
				this.pickerIndex = e.detail.value
			},
			closePicker() {
				this.pickerVisible = false
			},
			confirmPicker() {
				const [ampmIdx, hourIdx, minuteIdx] = this.pickerIndex
				const ampm = this.ampmOptions[ampmIdx]
				const hour12 = this.hoursOptions[hourIdx]
				const minute = this.minutesOptions[minuteIdx]
				const hour24 = ampm === '下午' ? (hour12 % 12) + 12 : (hour12 % 12)
				const timeStr = `${String(hour24).padStart(2, '0')}:${minute}`

                this.reminderTime = timeStr
                setReminderTime(timeStr)
				this.pickerVisible = false
				uni.showToast({
					title: `提醒时间：${ampm} ${hour12}:${minute}`,
					icon: 'none'
				})
			},
			handleBatteryOptimization() {
				// 检查是否是 Android
				const isAndroid = typeof plus !== 'undefined' && plus.os && plus.os.name === 'Android'

				if (!isAndroid) {
					uni.showModal({
						title: '电池优化设置',
						content: 'iOS 系统：请前往 设置 > 电池 > 电池优化，关闭本应用的电池优化选项。',
						showCancel: false,
						confirmText: '我知道了'
					})
					return
				}

				uni.showModal({
					title: '电池优化设置',
					content: '建议允许应用忽略电池优化，以确保蓝牙连接稳定和数据正常采集。是否前往设置？',
					success: (res) => {
						if (res.confirm) {
							console.log('[SETTINGS] 用户确认前往电池优化设置')
							// 使用 force 参数强制弹出系统设置
							const result = ensureIgnoreBatteryOptimizations({ force: true })
							console.log('[SETTINGS] ensureIgnoreBatteryOptimizations result:', result)

							// 给用户反馈
							if (result === true) {
								uni.showToast({ title: '已忽略电池优化', icon: 'success' })
							} else if (result === false) {
								// 可能是在冷却期内
								uni.showToast({ title: '24小时内已提示过', icon: 'none' })
							} else {
								// 已经打开了系统设置
								uni.showToast({ title: '请在设置中允许', icon: 'none' })
							}
						}
					}
				})
			},
			handleLogout() {
				uni.showModal({
					title: '退出登录',
					content: '确定退出当前账号吗？',
					success: (res) => {
						if (res.confirm) {
							store.commit('$clearAll')
							loginOut()
						}
					}
				})
			}
		}
	}
</script>

<style>
	.settings-page {
		padding: 40rpx 32rpx 120rpx;
		background-color: #F5F7FB;
		min-height: 100vh;
	}

	.settings-card {
		border-radius: 28rpx;
		background-color: #FFFFFF;
		box-shadow: 0 12rpx 34rpx rgba(18, 57, 112, 0.08);
		margin-top: 48rpx;
	}

	.settings-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 32rpx;
	}

	.settings-text {
		font-size: 30rpx;
		color: #1A1F36;
	}

	.arrow-icon {
		width: 28rpx;
		height: 28rpx;
		opacity: 0.4;
	}

	.divider {
		height: 2rpx;
		background: rgba(15, 35, 64, 0.06);
		margin-left: 32rpx;
		margin-right: 32rpx;
	}

    .settings-right {
        display: flex;
        align-items: center;
        gap: 16rpx;
    }
    .settings-value {
        font-size: 28rpx;
        color: #6F7D92;
    }

    .picker-mask {
        position: fixed;
        left: 0; right: 0; top: 0; bottom: 0;
        background: rgba(0, 0, 0, 0.35);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        z-index: 999;
    }
    .picker-modal {
        width: 100%;
        background: #FFFFFF;
        border-top-left-radius: 24rpx;
        border-top-right-radius: 24rpx;
        padding: 24rpx 24rpx 40rpx;
        box-sizing: border-box;
    }
    .picker-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12rpx;
    }
    .picker-title {
        font-size: 30rpx;
        color: #1A1F36;
        font-weight: 600;
    }
    .picker-actions { display: flex; gap: 24rpx; }
    .btn-cancel { color: #6F7D92; }
    .btn-confirm { color: #1554FF; }
    .picker-view { height: 380rpx; }
    .picker-item {
        height: 80rpx;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 32rpx;
        color: #1A1F36;
    }
</style>
