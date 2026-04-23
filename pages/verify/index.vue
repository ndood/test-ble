<template>
	<view class="verify-page">
		<view class="verify-content">
			<input class="verify-input" type="number" maxlength="6" placeholder="请输入验证码" placeholder-style="color:#C3C7D6" v-model="code" />
			<button class="resend-btn" :disabled="countdown > 0" @tap="handleResend">
				<text>{{ countdown > 0 ? `${countdown}秒后重发` : '重新获取' }}</text>
			</button>
		</view>
	</view>
</template>

<script>
	export default {
		data() {
			return {
				code: '',
				countdown: 0,
				timer: null
			}
		},
		onUnload() {
			this.clearTimer()
		},
		methods: {
			handleResend() {
				if (this.countdown > 0) {
					return
				}
				this.countdown = 60
				this.timer = setInterval(() => {
					if (this.countdown <= 1) {
						this.clearTimer()
						this.countdown = 0
					} else {
						this.countdown -= 1
					}
				}, 1000)
				uni.showToast({
					title: '验证码已发送',
					icon: 'none'
				})
			},
			clearTimer() {
				if (this.timer) {
					clearInterval(this.timer)
					this.timer = null
				}
			}
		}
	}
</script>

<style>
	.verify-page {
		padding: 40rpx 32rpx 160rpx;
		background-color: #F7F8FB;
		min-height: 100vh;
		box-sizing: border-box;
	}

	.verify-content {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 40rpx;
		margin-top: 120rpx;
	}

	.verify-input {
		width: 100%;
		height: 96rpx;
		border-radius: 12rpx;
		text-align: center;
		font-size: 36rpx;
		color: #1A1F36;
		border: 1rpx solid rgba(18, 32, 60, 0.12);
		background-color: #FFFFFF;
		box-shadow: 0 12rpx 24rpx rgba(18, 32, 60, 0.06);
	}

	.resend-btn {
		width: 360rpx;
		height: 92rpx;
		border-radius: 46rpx;
		border: 1rpx solid rgba(22, 32, 64, 0.2);
		color: #4B5770;
		font-size: 30rpx;
		background: #FFFFFF;
		display: flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 12rpx 24rpx rgba(18, 32, 60, 0.08);
	}

	.resend-btn[disabled] {
		color: #B0B6C6;
		border-color: rgba(22, 32, 64, 0.12);
		box-shadow: none;
		background: rgba(255, 255, 255, 0.8);
	}
</style>
