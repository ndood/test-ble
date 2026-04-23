<template>
	<view class="login-page">
		<view class="gradient"></view>
		<view class="login-container">
			<text class="login-title">手机号登陆</text>
			<view class="input-group">
				<view class="input-row">
					<image class="input-icon" src="/static/ui/login/icon-phone.png" mode="aspectFit"></image>
					<input class="input-control" type="text" placeholder="请输入账号或手机号" placeholder-style="color:#B0B6C6" v-model="form.phone" />
				</view>
				<view class="divider"></view>
				<view class="input-row">
					<image class="input-icon" src="/static/ui/login/icon-password.png" mode="aspectFit"></image>
					<input class="input-control" :password="!showPassword" placeholder="请输入登录密码" placeholder-style="color:#B0B6C6" v-model="form.password" />
					<text class="toggle-password" @tap="togglePassword">{{ showPassword ? '隐藏' : '显示' }}</text>
				</view>
				<view class="divider"></view>
				<view class="input-row code-row">
					<image class="input-icon" src="/static/ui/login/icon-password.png" mode="aspectFit"></image>
					<input class="input-control" type="number" maxlength="6" placeholder="请输入图形验证码" placeholder-style="color:#B0B6C6" v-model="form.code" />
					<image v-if="captchaUrl" class="captcha" :src="captchaUrl" mode="aspectFit" @tap="loadCaptcha" />
					<view v-else class="captcha captcha-placeholder" @tap="loadCaptcha">刷新</view>
				</view>
			</view>
			<button class="login-btn" :class="{ disabled: !canSubmit || loading }" :disabled="!canSubmit || loading" @tap="handleLogin">
				{{ loading ? '登录中...' : '登录' }}
			</button>
			<view class="link-row">
				<text class="link-text" @tap="handleForgot">找回密码</text>
				<text class="separator">|</text>
				<text class="link-text" @tap="goRegister">用户注册</text>
			</view>
			<view class="link-row">
				<text class="link-text" @tap="goSmsLogin">验证码登录</text>
			</view>
		</view>
	</view>
</template>

<script>
		import { captcha, userLogin } from '../../apis/module/login.ts'
		import store from '../../store/index.ts'
		import { Md5 } from '../../utils/md5.ts'
        import { ensureUserInfo, ensureProjectId, getStoredUserInfo, hasBasicProfile, normalizeUserInfo, saveUserInfo } from '@/services/session.ts'

	export default {
		data() {
			return {
				form: {
					phone: '',
					password: '',
					code: '',
					codeId: ''
				},
				captchaUrl: '',
				loading: false,
				showPassword: false
			}
		},
		computed: {
			canSubmit() {
				return String(this.form.phone || '').trim() && this.form.password && this.form.code && this.form.codeId
			}
		},
		onShow() {
			const token = store.state['ithingsToken']
			if (token) {
				uni.switchTab({
					url: '/pages/today/index'
				})
				return
			}
			this.loadCaptcha()
		},
		methods: {
			validatePhone(value) {
				// 放宽登录账号规则：只要求非空
				return String(value || '').trim().length > 0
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
				this.form.code = ''
				const account = this.form.phone ? this.form.phone.trim() : undefined
				captcha(Object.assign({ type: 'image', use: 'account' }, account ? { account } : {}))
					.then((res) => {
						if (res?.data) {
							const raw = res.data.url || ''
							this.captchaUrl = raw && raw.startsWith('data:') ? raw : (raw ? `data:image/png;base64,${raw}` : '')
							this.form.codeId = res.data.codeID || ''
						}
					})
					.catch(() => {
						this.captchaUrl = ''
						this.form.codeId = ''
						uni.showToast({
							title: '验证码获取失败，请稍后重试',
							icon: 'none'
						})
					})
			},
			handleLogin() {
				if (this.loading) {
					return
				}
				const account = String(this.form.phone || '').trim()
				if (!account) {
					return uni.showToast({ title: '请输入账号或手机号', icon: 'none' })
				}
				if (!this.form.password) {
					return uni.showToast({ title: '请输入登录密码', icon: 'none' })
				}
				if (!this.form.code) {
					return uni.showToast({ title: '请输入图形验证码', icon: 'none' })
				}

				this.loading = true
				const rawPassword = String(this.form.password || '')
				const passwordForRequest = Md5.hashStr(rawPassword)
				userLogin({
					account,
					password: passwordForRequest,
					pwdType: 2,
					loginType: 'pwd',
					tenantCode: 'default',
					code: this.form.code.trim(),
					codeID: this.form.codeId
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
						setTimeout(() => {
							uni.switchTab({ url: '/pages/today/index' })
						}, 600)
					})
					.catch((error) => {
						const message = error?.msg || error?.message || '登录失败，请重试'
						uni.showToast({ title: message, icon: 'none' })
						this.loadCaptcha()
					})
					.finally(() => { this.loading = false })
			},
			handleForgot() {
				uni.showToast({
					title: '请联系管理员重置密码',
					icon: 'none'
				})
			},
				goRegister() {
					uni.navigateTo({
						url: '/pages/register/index'
					})
				},
				goSmsLogin() {
					uni.navigateTo({
						url: '/pages/login/sms'
					})
				},
				loadCaptcha() {
					this.form.code = ''
					const account = this.form.phone ? this.form.phone.trim() : undefined
					captcha(Object.assign({ type: 'image', use: 'login' }, account ? { account } : {}))
						.then((res) => {
							if (res?.data) {
								const raw = res.data.url || ''
								this.captchaUrl = raw && raw.startsWith('data:') ? raw : (raw ? `data:image/png;base64,${raw}` : '')
								this.form.codeId = res.data.codeID || ''
							}
						})
						.catch(() => {
							this.captchaUrl = ''
							this.form.codeId = ''
							uni.showToast({
								title: '验证码获取失败，请稍后重试',
								icon: 'none'
							})
						})
				},
			togglePassword() {
				this.showPassword = !this.showPassword
			}
		}
	}
</script>

<style>
	.login-page {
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

	.login-container {
		position: relative;
		padding: 220rpx 60rpx 120rpx;
		display: flex;
		flex-direction: column;
		gap: 48rpx;
		min-height: 100vh;
	}

	.login-title {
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
	.toggle-password {
		font-size: 26rpx;
		color: #287BFF;
		margin-left: 16rpx;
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
		margin: 0 40rpx;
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
	.link-row + .link-row {
		margin-top: 16rpx;
	}

	.link-text {
		color: #287BFF;
	}

	.separator {
		color: rgba(17, 28, 56, 0.4);
	}
</style>
