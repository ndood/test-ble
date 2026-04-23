<template>
	<view class="user-page">
		<view class="avatar-block">
			<view class="avatar-circle">
				<image class="avatar-icon" :src="avatarSrc"></image>
			</view>
			<text class="user-name">{{ displayName }}</text>
		</view>

		<view class="info-card">
			<view class="info-row" @tap="goProfileInfo">
				<text class="info-label">手机号码</text>
				<view class="info-right">
					<text class="info-value">{{ displayPhone }}</text>
					<image class="arrow-icon" src="/static/ui/common/icon-symbol.png" mode="aspectFit"></image>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { ensureUserInfo, getStoredUserInfo } from '@/services/session.ts'
import { ensureFullUrl } from '@/utils/image.ts'
export default {
		data() {
			return {
				user: {
					userName: '',
					nickName: '',
					phone: ''
				}
			}
		},
		computed: {
			displayName() {
				const u = this.user || {}
				return u.nickName || u.nickname || u.realname || '未登录'
			},
			displayPhone() {
				const u = this.user || {}
				return u.phone || '未绑定手机号'
			},
			avatarSrc() {
				const u = this.user || {}
				const src = String(u.headImg || '').trim()
				if (!src) return '/static/ui/common/md-account.png'
				return ensureFullUrl(src)
			}
		},
		created() {
			this.loadUser()
		},
		onShow() {
			this.loadUser()
		},
		methods: {
			async loadUser() {
				let info = null
				try {
					info = await ensureUserInfo({ force: true })
				} catch (e) {}
				if (!info) {
					info = getStoredUserInfo()
				}
				if (!info && this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getVuexData === 'function') {
					info = this.$mixin.methods.getVuexData('userInfo')
				}
				this.user = Object.assign({}, this.user, info || {})
			},
			goProfileInfo() {
				uni.navigateTo({ url: '/pages/profile/info/index' })
			}
		}
	}
</script>

<style>
	.user-page {
		padding: 40rpx 32rpx 120rpx;
		background-color: #F5F7FB;
		min-height: 100vh;
	}

	.avatar-block {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 20rpx;
		margin-bottom: 60rpx;
		margin-top: 48rpx;
	}

	.avatar-circle {
	}

	.avatar-icon {
		width:140rpx;
		height:140rpx;
    border-radius: 50%;
    flex-shrink: 0;
    flex-grow: 0;
	}

	.user-name {
		font-size: 34rpx;
		color: #1A1F36;
		font-weight: 600;
	}

	.info-card {
		border-radius: 28rpx;
		background-color: #FFFFFF;
		box-shadow: 0 12rpx 34rpx rgba(18, 57, 112, 0.08);
	}

	.info-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 32rpx;
	}

	.info-label {
		font-size: 30rpx;
		color: #676F8A;
	}

	.info-right {
		display: flex;
		align-items: center;
		gap: 16rpx;
	}

	.info-value {
		font-size: 30rpx;
		color: #1A1F36;
	}

	.arrow-icon {
		width: 28rpx;
		height: 28rpx;
		opacity: 0.4;
	}
</style>
