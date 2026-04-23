<template>
	<view class="info-page">
		<view class="info-card">
			<view class="info-row avatar-row" @tap="handleAvatarChange">
				<text class="info-label">头像</text>
				<view class="row-right">
					<view class="avatar-small">
						<image class="avatar-icon" :src="profile.avatar || defaultAvatar" mode="aspectFill"></image>
					</view>
					<image class="arrow-icon" src="/static/ui/common/icon-symbol.png" mode="aspectFit"></image>
				</view>
			</view>
			<view class="divider"></view>
			<view class="info-row" v-for="field in displayList" :key="field.key" :class="{ 'info-row-disabled': !field.editable }" @tap="handleEdit(field)">
				<text class="info-label">{{ field.label }}</text>
				<view class="row-right">
					<text class="info-value">{{ field.displayValue }}</text>
					<image v-if="field.editable" class="arrow-icon" src="/static/ui/common/icon-symbol.png" mode="aspectFit"></image>
				</view>
			</view>
		</view>

		<view v-if="editVisible" class="edit-mask">
			<view class="edit-modal">
				<text class="edit-title">编辑{{ editField.label }}</text>
				<view class="edit-content">
					<input
						v-if="editField.type === 'text'"
						class="edit-input"
						type="text"
						:placeholder="editField.placeholder"
						placeholder-style="color:#B0B6C6"
						v-model="editValue"
						confirm-type="done"
						@confirm="confirmEdit"
					/>
					<input
						v-else-if="editField.type === 'phone'"
						class="edit-input"
						type="number"
						maxlength="15"
						:placeholder="editField.placeholder"
						placeholder-style="color:#B0B6C6"
						v-model="editValue"
						confirm-type="done"
						@confirm="confirmEdit"
					/>
					<picker
						v-else-if="editField.type === 'selector'"
						mode="selector"
						:range="editField.options"
						:value="selectorIndex"
						@change="onSelectorChange"
					>
						<view class="picker-display">{{ editValue || '请选择' }}</view>
					</picker>
					<picker
						v-else-if="editField.type === 'date'"
						mode="date"
						:value="editValue"
						@change="onDateChange"
					>
						<view class="picker-display">{{ editValue || '请选择日期' }}</view>
					</picker>
				</view>
				<view class="edit-actions">
					<button class="edit-btn cancel" @tap="closeEdit">取消</button>
					<button class="edit-btn confirm" @tap="confirmEdit">保存</button>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
	import { ensureUserInfo, getStoredUserInfo, normalizeUserInfo, saveUserInfo } from '@/services/session.ts'
	import { ensureFullUrl as ensureFullUrlUtil } from '@/utils/image.ts'
	export default {
		data() {
			return {
				defaultAvatar: '/static/ui/common/md-account.png',
				profile: {
					avatar: '',
					username: '',
					gender: '',
					birthday: '',
					realname: '',
					nation: '',
					phone: ''
				},
				fields: [
					{ key: 'username', label: '用户名', type: 'text', placeholder: '请输入用户名', editable: false },
					{ key: 'gender', label: '性别', type: 'selector', options: ['男', '女'] },
					{ key: 'birthday', label: '出生日期', type: 'date', placeholder: '请选择出生日期' },
					{ key: 'realname', label: '姓名', type: 'text', placeholder: '请输入姓名' },
					{ key: 'nation', label: '民族', type: 'selector', placeholder: '未选择', options: ['汉族','壮族','满族','回族','苗族','维吾尔族','土家族','蒙古族','藏族','布依族','侗族','瑶族','白族','朝鲜族','哈尼族','黎族','哈萨克族','傣族','畲族','傈僳族','仡佬族','东乡族','高山族','拉祜族','水族','佤族','纳西族','羌族','土族','锡伯族','柯尔克孜族','景颇族','达斡尔族','撒拉族','布朗族','塔吉克族','阿昌族','普米族','怒族','鄂温克族','京族','基诺族','德昂族','保安族','俄罗斯族','裕固族','乌孜别克族','门巴族','鄂伦春族','独龙族','赫哲族','珞巴族','塔塔尔族'] },
					{ key: 'phone', label: '手机号码', type: 'phone', placeholder: '请输入手机号码' }
				],
				editVisible: false,
				editField: {},
				editValue: '',
				selectorIndex: 0
			}
		},
		computed: {
			displayList() {
				return this.fields.map(field => {
					const value = this.profile[field.key]
					const displayValue = value ? value : (field.placeholder || '未填写')
					return {
						...field,
						displayValue,
						editable: field.editable !== false
					}
				})
			}
		},
		created() {
			this.bootstrapProfile()
		},
		methods: {
			ensureFullUrl(path) {
				return ensureFullUrlUtil(path)
			},
			async bootstrapProfile() {
				let user = null
				try {
					user = await ensureUserInfo({ force: true })
				} catch (e) {}
				if (!user) {
					user = getStoredUserInfo()
				}
				if (!user && this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getVuexData === 'function') {
					user = this.$mixin.methods.getVuexData('userInfo')
				}
				if (user && typeof user === 'object') {
					if (user.headImg) this.profile.avatar = this.ensureFullUrl(user.headImg)
					const nickName = user.nickName || user.nickname || ''
					const loginName = user.userName || user.username || ''
					const realname = user.realname || user.realName || user.name || ''
					if (loginName) {
						this.profile.username = loginName
					} else if (nickName) {
						this.profile.username = nickName
					}
					if (user.phone) this.profile.phone = user.phone
					if (!this.profile.realname || this.profile.realname === '姓名') {
						if (realname) {
							this.profile.realname = realname
						} else if (nickName && nickName !== loginName) {
							this.profile.realname = nickName
						}
					}
					// 映射性别: 接口字段 sex(1男,2女,0未知) -> 本地 gender("男"/"女")
					const pubTags = user && typeof user.pubTags === 'object' ? user.pubTags : null
					const sexFromUser = typeof user.sex !== 'undefined' ? Number(user.sex) : undefined
					const sex = Number.isFinite(sexFromUser) ? sexFromUser : (pubTags && typeof pubTags.sex !== 'undefined' ? Number(pubTags.sex) : undefined)
					if (sex === 1) {
						this.profile.gender = '男'
					} else if (sex === 2) {
						this.profile.gender = '女'
					}
					// 资料读取改为 info 顶层字段，不再依赖 tags
					// 优先读取顶层字段，其次回退到 pubTags，再回退到 tags
					if (user.birthday) {
						this.profile.birthday = user.birthday
					} else if (pubTags && pubTags.birthday) {
						this.profile.birthday = pubTags.birthday
					} else if (user.tags && user.tags.birthday) {
						this.profile.birthday = user.tags.birthday
					}
					if (user.nation) {
						this.profile.nation = user.nation
					} else if (pubTags && pubTags.nation) {
						this.profile.nation = pubTags.nation
					} else if (user.tags && user.tags.nation) {
						this.profile.nation = user.tags.nation
					}
				}
			},
			handleAvatarChange() {
				const api = (this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getApis === 'function')
					? this.$mixin.methods.getApis()
					: null
				uni.chooseImage({
					count: 1,
					sizeType: ['compressed'],
					sourceType: ['camera', 'album'],
					success: (chooseImageRes) => {
						const tempFilePaths = chooseImageRes.tempFilePaths || []
						if (!tempFilePaths.length) return
						const ext = String(tempFilePaths[0]).split('.').pop().toLowerCase()
						if (!['png','jpg','jpeg'].includes(ext)) {
							return uni.showToast({ title: '请上传正确图片', icon: 'none' })
						}
						// 若 API 不可用，回退为仅本地展示
						if (!api || !api.uploadFile || !api.userUpdate) {
							this.$set(this.profile, 'avatar', tempFilePaths[0])
							this.persistProfile()
							return uni.showToast({ title: '头像已更新', icon: 'success', duration: 600 })
						}
						api.uploadFile({ file: tempFilePaths[0] })
							.then((res) => {
								if (res && res.code === 200) {
									const { filePath, fileUri } = res.data || {}
									return api.userUpdate({ headImg: filePath, isUpdateHeadImg: true })
										.then((ret) => {
											if (ret && ret.code === 200) {
												this.$set(this.profile, 'avatar', this.ensureFullUrl(fileUri || filePath || tempFilePaths[0]))
												this.persistProfile()
												uni.showToast({ title: '上传成功', icon: 'success', duration: 1000 })
											} else {
												throw ret || new Error('更新头像失败')
											}
										})
								} else {
									throw res || new Error('上传失败')
								}
							})
							.catch((error) => {
								console.log('头像上传失败', error)
								this.$set(this.profile, 'avatar', tempFilePaths[0])
								this.persistProfile()
								uni.showToast({ title: '上传失败，已使用本地头像', icon: 'none' })
							})
						},
						fail: (err) => {
							console.log('选择图片失败', err)
						}
					})
			},
			handleEdit(field) {
				if (!field.editable) {
					return
				}
				this.editField = { ...field }
				this.editValue = this.profile[field.key] || ''
				if (field.type === 'selector') {
					const currentIndex = field.options.indexOf(this.editValue)
					this.selectorIndex = currentIndex >= 0 ? currentIndex : 0
					this.editValue = field.options[this.selectorIndex]
				}
				this.editVisible = true
			},
			closeEdit() {
				this.editVisible = false
				this.editField = {}
				this.editValue = ''
				this.selectorIndex = 0
			},
			onSelectorChange(event) {
				const index = Number(event.detail.value)
				this.selectorIndex = index
				this.editValue = this.editField.options[index]
			},
			onDateChange(event) {
				this.editValue = event.detail.value
			},
			confirmEdit() {
					const key = this.editField.key
					if (!key) {
						return
					}
					let value = this.editValue
					if (typeof value === 'string') {
						value = value.trim()
					}

					if (!value) {
						return uni.showToast({
							title: '请输入内容',
							icon: 'none'
						})
					}

					if (this.editField.type === 'phone' && !/^\d{6,15}$/.test(value)) {
						return uni.showToast({
							title: '请输入正确的号码',
							icon: 'none'
						})
					}

					this.$set(this.profile, key, value)
					this.persistProfile()
					this.closeEdit()
					uni.showToast({
						title: '保存成功',
						icon: 'success',
						duration: 600
					})

					// 同步到后端
					const api = (this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getApis === 'function')
						? this.$mixin.methods.getApis()
						: null
					if (api && api.userUpdate) {
						const current =
							getStoredUserInfo() ||
							(this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getVuexData === 'function'
								? this.$mixin.methods.getVuexData('userInfo')
								: {}) ||
							{}
						let body = {}
						switch (key) {
							case 'username':
								body = { userName: value }
								break
							case 'gender':
								body = { sex: value === '男' ? 1 : value === '女' ? 2 : 0 }
								break
							case 'birthday':
								{
									const pubTags = (current && typeof current.pubTags === 'object') ? { ...current.pubTags } : {}
									pubTags.birthday = value
									body = { pubTags }
								}
								break
							case 'realname':
								body = { nickName: value }
								break
							case 'nation':
								{
									const pubTags = (current && typeof current.pubTags === 'object') ? { ...current.pubTags } : {}
									pubTags.nation = value
									body = { pubTags }
								}
								break
							case 'phone':
								body = { phone: value }
								break
							default:
								body = {}
						}
						if (Object.keys(body).length) {
							api.userUpdate(body)
								.then((ret) => {
									if (ret && ret.code === 200) {
										uni.showToast({ title: '已更新', icon: 'success', duration: 800 })
									} else {
										throw ret || new Error('更新资料失败')
									}
								})
								.catch((err) => {
									console.log('字段更新失败', err)
									uni.showToast({ title: '本地已保存，服务器同步失败', icon: 'none' })
								})
						}
					}
				},
			persistProfile() {
				try {
					const currentField = (this.editField && this.editField.key) || ''
					const current =
						getStoredUserInfo() ||
						(this.$mixin && this.$mixin.methods && typeof this.$mixin.methods.getVuexData === 'function'
							? this.$mixin.methods.getVuexData('userInfo')
							: {}) ||
						{}
					const merged = normalizeUserInfo(
						{ ...current },
						{
							phone: this.profile.phone || current.phone,
							nickName: current.nickName
						}
					)
					if (this.profile.avatar) merged.headImg = this.profile.avatar
					if (this.profile.phone) merged.phone = this.profile.phone
					if (this.profile.username) {
						merged.userName = this.profile.username
						merged.username = this.profile.username
					}
					// 性别映射到后端字段 sex
					let sexNum
					if (this.profile.gender) {
						sexNum = this.profile.gender === '男' ? 1 : this.profile.gender === '女' ? 2 : 0
						merged.sex = sexNum
					}
					// 资料改为 info 顶层字段，民族与生日从 tags 迁移到 pubTags
					if (this.profile.birthday) merged.birthday = this.profile.birthday
					if (this.profile.nation) merged.nation = this.profile.nation
					// 保留除民族、生日以外的 tags
					const tags = (current && typeof current.tags === 'object') ? { ...current.tags } : {}
					if ('birthday' in tags) delete tags.birthday
					if ('nation' in tags) delete tags.nation
					if (Object.keys(tags).length) merged.tags = tags
					// 民族、生日写入 pubTags，供后端使用
					const pubTags = (current && typeof current.pubTags === 'object') ? { ...current.pubTags } : {}
					if (typeof sexNum === 'number' && !Number.isNaN(sexNum)) pubTags.sex = sexNum
					if (this.profile.gender) pubTags.gender = this.profile.gender
					if (this.profile.birthday) pubTags.birthday = this.profile.birthday
					if (this.profile.nation) pubTags.nation = this.profile.nation
					if (Object.keys(pubTags).length) merged.pubTags = pubTags
					if (this.profile.realname) {
						merged.realname = this.profile.realname
						if (!merged.nickName || currentField === 'realname') {
							merged.nickName = this.profile.realname
						}
					} else if (
						!merged.realname &&
						merged.nickName &&
						merged.nickName !== merged.userName
					) {
						merged.realname = merged.nickName
					}
					saveUserInfo(merged)
				} catch (error) {
					uni.showToast({
						title: '数据保存失败',
						icon: 'none'
					})
				}
			}
		}
	}
</script>

<style>
	.info-page {
		padding: 40rpx 32rpx 120rpx;
		background-color: #F5F7FB;
		min-height: 100vh;
	}

	.info-card {
		border-radius: 28rpx;
		background-color: #FFFFFF;
		box-shadow: 0 12rpx 34rpx rgba(18, 57, 112, 0.08);
		margin-top: 48rpx;
	}

	.info-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 30rpx 32rpx;
	}

	.info-row-disabled {
		opacity: 0.7;
	}

	.avatar-row {
		padding-top: 36rpx;
		padding-bottom: 36rpx;
	}

	.info-label {
		font-size: 30rpx;
		color: #676F8A;
	}

	.row-right {
		display: flex;
		align-items: center;
		gap: 20rpx;
	}

	.info-value {
		font-size: 30rpx;
		color: #1A1F36;
	}

	.avatar-small {
	
	}

	.avatar-icon {
		width: 80rpx;
		height: 80rpx;
    border-radius: 50%;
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

	.edit-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		background: rgba(10, 30, 60, 0.46);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 1000;
		padding: 0 48rpx;
		box-sizing: border-box;
	}

	.edit-modal {
		width: 100%;
		background: #FFFFFF;
		border-radius: 24rpx;
		padding: 48rpx 40rpx;
		box-sizing: border-box;
	}

	.edit-title {
		font-size: 32rpx;
		color: #1A1F36;
		font-weight: 600;
	}

	.edit-content {
		margin-top: 36rpx;
		margin-bottom: 48rpx;
	}

	.edit-input {
		width: 100%;
		height: 96rpx;
		border-radius: 16rpx;
		border: 2rpx solid rgba(18, 57, 112, 0.12);
		padding: 0 24rpx;
		box-sizing: border-box;
		font-size: 30rpx;
		color: #1A1F36;
	}

	.picker-display {
		height: 96rpx;
		border-radius: 16rpx;
		border: 2rpx solid rgba(18, 57, 112, 0.12);
		display: flex;
		align-items: center;
		justify-content: flex-start;
		padding: 0 24rpx;
		box-sizing: border-box;
		font-size: 30rpx;
		color: #1A1F36;
	}

	.edit-actions {
		display: flex;
		justify-content: flex-end;
		gap: 24rpx;
	}

	.edit-btn {
		min-width: 160rpx;
		height: 88rpx;
		border-radius: 44rpx;
		font-size: 30rpx;
		line-height: 88rpx;
	}

	.edit-btn.cancel {
		background: #F2F4F8;
		color: #4A5162;
	}

	.edit-btn.confirm {
		background: linear-gradient(90deg, #287BFF 0%, #1554FF 100%);
		color: #FFFFFF;
	}

	.edit-btn::after {
		border: none;
	}
</style>
