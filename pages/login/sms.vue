<template>
	<view class="sms-page">
		<view class="gradient"></view>
		<view class="sms-container">
			<text class="sms-title">验证码登录</text>
			<view class="input-group">
				<view class="input-row">
					<image class="input-icon" src="/static/ui/login/icon-phone.png" mode="aspectFit"></image>
					<input class="input-control" type="number" maxlength="11" placeholder="请输入手机号码" placeholder-style="color:#B0B6C6" v-model="form.phone" @blur="handlePhoneBlur" />
				</view>
				<view class="divider"></view>
				<view class="input-row code-row">
					<image class="input-icon" src="/static/ui/login/icon-password.png" mode="aspectFit"></image>
					<input class="input-control" type="number" maxlength="6" placeholder="请输入图形验证码" placeholder-style="color:#B0B6C6" v-model="form.imageCode" />
					<image v-if="captchaUrl" class="captcha" :src="captchaUrl" mode="aspectFit" @tap="loadCaptcha" />
					<view v-else class="captcha captcha-placeholder" @tap="loadCaptcha">刷新</view>
				</view>
				<view class="divider"></view>
				<view class="input-row code-row">
					<image class="input-icon" src="/static/ui/login/icon-phone.png" mode="aspectFit"></image>
					<input class="input-control" type="text" maxlength="6" placeholder="请输入短信验证码" placeholder-style="color:#B0B6C6" v-model="form.smsCode" />
					<text class="send-code" :class="{ disabled: countdown > 0 || sending }" @tap="handleSendCode">
						{{ countdown > 0 ? `${countdown}s后重发` : '获取验证码' }}
					</text>
				</view>
			</view>

			<view class="agreement-row" @tap="toggleAgree">
				<view :class="agree ? 'check-icon checked' : 'check-icon'">
					<view v-if="agree" class="check-icon-inner"></view>
				</view>
				<text class="agreement-text">我已阅读并同意《服务协议》与《隐私政策》</text>
			</view>

			<button class="login-btn" :class="{ disabled: !canSubmit || loading }" :disabled="!canSubmit || loading" @tap="handleLogin">
				{{ loading ? '登录中...' : '登录' }}
			</button>

			<view class="link-row">
				<text class="link-text" @tap="goPasswordLogin">密码登录</text>
				<text class="separator">|</text>
				<text class="link-text" @tap="goRegister">用户注册</text>
			</view>
		</view>
	</view>
</template>

<script>
		import { captcha, userLogin } from '../../apis/module/login.ts'
		import store from '../../store/index.ts'
        import { ensureUserInfo, ensureProjectId, getStoredUserInfo, hasBasicProfile, normalizeUserInfo, saveUserInfo } from '@/services/session.ts'

	export default {
		data() {
			return {
				form: {
					phone: '',
					imageCode: '',
					smsCode: ''
				},
				captchaUrl: '',
				captchaId: '',
				countdown: 0,
				timer: null,
				sending: false,
				loading: false,
				agree: true
			}
		},
		computed: {
			canSubmit() {
				return (
					this.validatePhone(this.form.phone) &&
					this.form.imageCode &&
					this.form.smsCode &&
					this.captchaId &&
					this.agree
				)
			}
		},
		onShow() {
			this.loadCaptcha()
		},
		onUnload() {
			this.clearTimer()
		},
		methods: {
			validatePhone(value) {
				return /^1\d{10}$/.test(String(value || '').trim())
			},
			handlePhoneBlur() {
				if (this.form.phone && !this.validatePhone(this.form.phone)) {
					uni.showToast({
						title: '请输入正确的手机号',
						icon: 'none'
					})
				}
			},
			loadCaptcha() {
				const account = this.form.phone ? this.form.phone.trim() : undefined
				captcha(Object.assign({ type: 'image', use: 'login' }, account ? { account } : {}))
					.then((res) => {
						if (res?.data) {
							const raw = res.data.url || ''
							this.captchaUrl = raw && raw.startsWith('data:') ? raw : (raw ? `data:image/png;base64,${raw}` : '')
							this.captchaId = res.data.codeID || ''
						}
					})
					.catch(() => {
						this.captchaUrl = ''
						this.captchaId = ''
						uni.showToast({ title: '验证码获取失败，请稍后重试', icon: 'none' })
					})
			},
			handleSendCode() {
				if (this.countdown > 0 || this.sending) {
					return
				}
				if (!this.validatePhone(this.form.phone)) {
					return uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
				}
				if (!this.form.imageCode) {
					return uni.showToast({ title: '请输入图形验证码', icon: 'none' })
				}
				if (!this.captchaId) {
					this.loadCaptcha()
					return uni.showToast({ title: '验证码已刷新，请重新输入', icon: 'none' })
				}
				this.sending = true
				captcha({
					type: 'phone',
					use: 'login',
					account: this.form.phone.trim(),
					code: this.form.imageCode.trim(),
					codeID: this.captchaId
				})
					.then((res) => {
						if (res?.data?.codeID) {
							this.captchaId = res.data.codeID
						}
						this.startCountdown()
						uni.showToast({ title: '验证码已发送', icon: 'none' })
					})
					.catch((error) => {
						const message = error?.msg || error?.message || '验证码发送失败，请稍后重试'
						uni.showToast({ title: message, icon: 'none' })
						this.loadCaptcha()
					})
					.finally(() => { this.sending = false })
			},
			handleLogin() {
				if (this.loading) {
					return
				}
				if (!this.validatePhone(this.form.phone)) {
					return uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
				}
				if (!this.form.imageCode) {
					return uni.showToast({ title: '请输入图形验证码', icon: 'none' })
				}
				if (!this.form.smsCode) {
					return uni.showToast({ title: '请输入短信验证码', icon: 'none' })
				}
				if (!this.captchaId) {
					return uni.showToast({ title: '验证码已过期，请重新获取', icon: 'none' })
				}
				if (!this.agree) {
					return uni.showToast({ title: '请阅读并同意相关协议', icon: 'none' })
				}

				this.loading = true
				userLogin({
					account: this.form.phone.trim(),
					code: this.form.smsCode.trim(),
					codeID: this.captchaId,
					loginType: 'phone'
				})
                    .then(async () => {
						const phone = this.form.phone ? this.form.phone.trim() : ''
						const existing = getStoredUserInfo()
						if (phone && (!hasBasicProfile(existing) || !existing?.phone || existing.phone !== phone)) {
							const fallback = normalizeUserInfo(existing || {}, {
								phone,
								nickName: phone
							})
							saveUserInfo(fallback)
						}
                        await ensureUserInfo({
							force: true,
							fallbackPhone: phone,
							fallbackNickname: phone
						})
                        // 确保设置默认项目ID（参考老项目逻辑）
                        await ensureProjectId({ force: true })
						uni.showToast({ title: '登录成功', icon: 'success', duration: 800 })
						setTimeout(() => { uni.switchTab({ url: '/pages/today/index' }) }, 600)
					})
					.catch((error) => {
						const message = error?.msg || error?.message || '登录失败，请重试'
						uni.showToast({ title: message, icon: 'none' })
						this.loadCaptcha()
					})
					.finally(() => { this.loading = false })
			},
			startCountdown() {
				this.clearTimer()
				this.countdown = 60
				this.timer = setInterval(() => {
					if (this.countdown <= 1) {
						this.clearTimer()
						this.countdown = 0
					} else {
						this.countdown -= 1
					}
				}, 1000)
			},
			clearTimer() {
				if (this.timer) {
					clearInterval(this.timer)
					this.timer = null
				}
				if (this.countdown > 0) {
					this.countdown = 0
				}
			},
			toggleAgree() {
				this.agree = !this.agree
			},
			goPasswordLogin() {
				uni.navigateBack({
					delta: 1
				})
			},
			goRegister() {
				uni.navigateTo({
					url: '/pages/register/index'
				})
			}
		}
	}
</script>

<style>
	.sms-page {
		position: relative;
		min-height: 100vh;
		background-color: #F3F6FC;
		overflow: hidden;
	}

	.gradient {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
		background: linear-gradient(180deg, #FFFFFF 0%, #E7F0FF 40%, #DCE9FF 100%);
	}

	.sms-container {
		position: relative;
		padding: 220rpx 60rpx 120rpx;
		display: flex;
		flex-direction: column;
		gap: 48rpx;
		min-height: 100vh;
	}

	.sms-title {
		font-size: 44rpx;
		color: #192146;
		font-weight: 600;
	}

	.input-group {
		padding: 12rpx 0;
		border-radius: 28rpx;
		background-color: rgba(255, 255, 255, 0.9);
		box-shadow: 0 20rpx 40rpx rgba(25, 33, 70, 0.08);
		display: grid;
		grid-template-rows: repeat(3, auto);
	}

	.input-row {
		display: flex;
		align-items: center;
		padding: 24rpx 40rpx;
		gap: 26rpx;
	}

	.input-icon {
		width: 44rpx;
		height: 44rpx;
	}

	.input-control {
		flex: 1;
		font-size: 30rpx;
		color: #1B2744;
	}

	.input-control::placeholder {
		color: #B0B6C6;
	}

	.divider {
		height: 2rpx;
		background: rgba(22, 36, 64, 0.08);
		margin-left: 40rpx;
		margin-right: 40rpx;
	}

	.code-row {
		position: relative;
	}

	.captcha {
		width: 160rpx;
		height: 72rpx;
		border-radius: 12rpx;
		margin-left: 24rpx;
		background-color: #F4F6FC;
		border: 2rpx solid rgba(25, 33, 70, 0.12);
	}

	.captcha-placeholder {
		color: #287BFF;
		font-size: 26rpx;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.send-code {
		color: #287BFF;
		font-size: 26rpx;
		margin-left: 24rpx;
	}

	.send-code.disabled {
		color: #B0B6C6;
	}

	.agreement-row {
		display: flex;
		align-items: center;
		gap: 16rpx;
		color: #7784A0;
		font-size: 26rpx;
		margin-top: -12rpx;
	}

	.check-icon {
		width: 36rpx;
		height: 36rpx;
		border-radius: 8rpx;
		border: 2rpx solid #B0B6C6;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.check-icon.checked {
		background: linear-gradient(90deg, #287BFF 0%, #1554FF 100%);
		border-color: transparent;
	}

	.check-icon-inner {
		width: 60%;
		height: 60%;
		border-radius: 4rpx;
		border: 2rpx solid #FFFFFF;
		border-top: none;
		border-right: none;
		transform: rotate(-45deg);
		margin-top: 4rpx;
	}

	.agreement-text {
		line-height: 36rpx;
	}

	.login-btn {
		height: 100rpx;
		border-radius: 50rpx;
		background: linear-gradient(90deg, #287BFF 0%, #1554FF 100%);
		color: #FFFFFF;
		font-size: 34rpx;
		font-weight: 600;
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 24rpx 40rpx 0;
	}

	.login-btn.disabled {
		opacity: 0.6;
	}

	.link-row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 24rpx;
		color: #7784A0;
		font-size: 26rpx;
		margin-top: auto;
	}

	.link-text {
		color: #287BFF;
	}

	.separator {
		color: rgba(17, 28, 56, 0.4);
	}
</style>
