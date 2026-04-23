<template>
  <scroll-view class="register-page" scroll-y>
    <!--
		<view class="switch-row">
			<view class="switch-btn" :class="{ active: regMode === 'phone' }" @tap="regMode = 'phone'">手机注册</view>
			<view class="switch-btn" :class="{ active: regMode === 'email' }" @tap="regMode = 'email'">邮箱注册</view>
		</view>
		-->
    <view class="form-card">
      <view class="form-row" v-for="item in fields" :key="item.key">
        <text class="label">{{ item.label }}</text>
        <template v-if="item.key === 'code'">
          <view class="code-input-group">
            <input
              class="input code-input"
              :type="item.type"
              :placeholder="item.placeholder"
              placeholder-style="color:#B0B6C6"
              v-model="form[item.key]"
            />
            <text
              class="code-button"
              :class="{ disabled: countdown > 0 || sending }"
              @tap="handleSendCode"
            >
              {{ countdown > 0 ? `${countdown}s后重试` : '获取验证码' }}
            </text>
          </view>
        </template>
        <!-- 图形验证码输入与图片展示 -->
        <template v-else-if="item.key === 'imageCode'">
          <view class="code-input-group">
            <input
              class="input code-input"
              type="text"
              :placeholder="item.placeholder"
              placeholder-style="color:#B0B6C6"
              v-model="form[item.key]"
            />
            <image
              v-if="captchaUrl"
              class="captcha"
              :src="captchaUrl"
              mode="aspectFit"
              @tap="loadCaptcha"
            />
            <view v-else class="captcha captcha-placeholder" @tap="loadCaptcha"
              >刷新</view
            >
          </view>
        </template>
        <template v-else-if="item.key === 'gender'">
          <picker
            mode="selector"
            :range="genderOptions"
            @change="onGenderChange"
          >
            <view class="picker-display">
              <text class="picker-value">{{
                form.gender || item.placeholder
              }}</text>
              <text class="picker-arrow">›</text>
            </view>
          </picker>
        </template>
        <template v-else-if="item.key === 'birthday'">
          <picker
            mode="date"
            :start="birthdayStart"
            :end="birthdayEnd"
            @change="onBirthdayChange"
          >
            <view class="picker-display">
              <text class="picker-value">{{
                form.birthday || item.placeholder
              }}</text>
              <text class="picker-arrow">›</text>
            </view>
          </picker>
        </template>
        <template v-else-if="item.key === 'nation'">
          <picker
            mode="selector"
            :range="nationOptions"
            @change="onNationChange"
          >
            <view class="picker-display">
              <text class="picker-value">{{
                form.nation || item.placeholder
              }}</text>
              <text class="picker-arrow">›</text>
            </view>
          </picker>
        </template>
        <template v-else-if="item.key === 'avatar'">
          <view class="avatar-small" @tap="handleChooseAvatar">
            <image
              class="avatar-icon"
              :src="avatarLocal || defaultAvatar"
              mode="aspectFill"
            ></image>
          </view>
        </template>
        <template v-else>
          <input
            class="input"
            :type="item.type"
            :password="!!item.password"
            :placeholder="item.placeholder"
            placeholder-style="color:#B0B6C6"
            v-model="form[item.key]"
          />
        </template>
      </view>
    </view>

    <view class="agreement-row" @tap="handleAgreementTap">
      <view :class="agree ? 'check-icon checked' : 'check-icon'">
        <view v-if="agree" class="check-icon-inner"></view>
      </view>
      <text class="agreement-text">我已阅读并同意《用户告知与同意书》</text>
    </view>

    <button
      class="submit-btn"
      :class="{ disabled: !canSubmit || loading }"
      :disabled="!canSubmit || loading"
      @tap="handleRegister"
    >
      {{ loading ? '提交中...' : '立即注册' }}
    </button>

    <view
      class="agreement-mask"
      v-if="showAgreementModal"
      @tap="closeAgreementModal"
    ></view>
    <view class="agreement-modal" v-if="showAgreementModal" @tap.stop>
      <view class="top-box">
        <view class="agreement-title">用户告知与同意书</view>
        <image
          class="agreement-bg"
          src="/static/ui/common/register-agreement.svg"
          mode="scaleToFill"
        ></image>
      </view>
      <scroll-view class="agreement-body" scroll-y>
        <view class="agreement-doc-title">儿童健康手环APP用户告知与同意书</view>
        <view class="agreement-paragraph">尊敬的家长/监护人：</view>
        <view class="agreement-paragraph">
          欢迎使用本儿童健康手环APP。为保障您与儿童的合法权益，请在注册前仔细阅读以下内容。本APP（以下简称“我们”）将遵循合法、正当、必要的原则，收集、使用相关信息。请特别注意：本产品主要面向未成年人使用，所有操作需由监护人全程参与并同意。
        </view>

        <view class="agreement-section-title">一、信息收集内容</view>
        <view class="agreement-paragraph"
          >在注册及使用过程中，我们将收集以下信息：</view
        >
        <view class="agreement-item">儿童个人信息</view>
        <view class="agreement-sub-item"
          >身份信息：姓名、出生日期、年龄、性别、民族</view
        >
        <view class="agreement-item">手环监测数据</view>
        <view class="agreement-sub-item">实时光照强度、日照时长</view>
        <view class="agreement-sub-item"
          >心率、睡眠时长与质量、每日运动步数</view
        >
        <view class="agreement-item">监护人信息</view>
        <view class="agreement-sub-item">监护人姓名、联系电话、与儿童关系</view>

        <view class="agreement-section-title">二、数据保护承诺</view>
        <view class="agreement-paragraph"
          >加密存储：所有数据采用加密技术存储于安全服务器</view
        >
        <view class="agreement-paragraph"
          >访问限制：仅监护人有权限查看完整数据</view
        >

        <view class="agreement-section-title">三、监护人特别须知</view>
        <view class="agreement-paragraph"
          >真实性保证：请确保填报信息真实准确，错误信息可能导致健康建议偏差</view
        >
        <view class="agreement-paragraph"
          >设备佩戴：建议在儿童知情并舒适的前提下佩戴手环</view
        >
        <view class="agreement-paragraph"
          >数据解读：监测数据仅供参考，不作为医疗诊断依据</view
        >
        <view class="agreement-paragraph"
          >沟通义务：建议根据儿童理解能力，适当解释数据收集目的</view
        >

        <view class="agreement-section-title">四、您的权利</view>
        <view class="agreement-paragraph">您始终拥有以下权利：</view>
        <view class="agreement-sub-item">随时查看、修正儿童个人信息</view>
        <view class="agreement-sub-item">随时注销账号</view>

        <view class="agreement-section-title">五、同意声明</view>
        <view class="agreement-paragraph">请务必确认：</view>
        <view class="agreement-sub-item"
          >我已完整阅读并理解本告知书全部内容</view
        >
        <view class="agreement-sub-item"
          >我确认本人为所注册儿童的法定监护人</view
        >
        <view class="agreement-sub-item"
          >我同意按上述条款收集和使用儿童个人信息及健康数据</view
        >
        <view class="agreement-sub-item"
          >我将承担因提供信息不实所产生的责任</view
        >
        <view class="agreement-sub-item"
          >我已向儿童解释数据收集目的（适龄儿童）</view
        >
      </scroll-view>
      <button class="agreement-ack-btn" @tap="confirmAgreement">
        我已悉知
      </button>
    </view>
  </scroll-view>
</template>

<script>
import { userRegister, captcha, userProjects } from '../../apis/module/login.ts'
import { uploadFile, createFamily } from '../../apis/module/common.ts'
import store from '../../store/index.ts'

export default {
  data() {
    return {
      regMode: 'phone',
      defaultAvatar: '/static/ui/common/md-account.png',
      avatarLocal: '',
      avatarStoragePath: '',

      form: {
        realname: '',
        gender: '',
        birthday: '',
        nation: '',
        phone: '',
        email: '',
        password: '',
        confirm: '',
        code: '',
        imageCode: ''
      },
      fieldsPhone: [
        // { key: 'avatar', label: '头像', placeholder: '', type: 'avatar' },
        {
          key: 'realname',
          label: '姓名',
          placeholder: '请输入姓名',
          type: 'text'
        },
        {
          key: 'gender',
          label: '性别',
          placeholder: '请选择性别',
          type: 'text'
        },
        {
          key: 'birthday',
          label: '出生日期（选填）',
          placeholder: '可不填',
          type: 'text'
        },
        {
          key: 'nation',
          label: '民族（选填）',
          placeholder: '未选择',
          type: 'text'
        },
        {
          key: 'phone',
          label: '手机号',
          placeholder: '请输入手机号',
          type: 'number'
        },
        {
          key: 'imageCode',
          label: '图形验证码',
          placeholder: '请输入图形验证码',
          type: 'text'
        },
        {
          key: 'code',
          label: '短信验证码',
          placeholder: '请输入验证码',
          type: 'number'
        },
        {
          key: 'password',
          label: '设置密码',
          placeholder: '请输入密码',
          type: 'text',
          password: true
        },
        {
          key: 'confirm',
          label: '确认密码',
          placeholder: '请再次输入密码',
          type: 'text',
          password: true
        }
      ],
      fieldsEmail: [
        // { key: 'avatar', label: '头像', placeholder: '', type: 'avatar' },
        {
          key: 'realname',
          label: '姓名',
          placeholder: '请输入姓名',
          type: 'text'
        },
        {
          key: 'gender',
          label: '性别',
          placeholder: '请选择性别',
          type: 'text'
        },
        {
          key: 'birthday',
          label: '出生日期（选填）',
          placeholder: '可不填',
          type: 'text'
        },
        {
          key: 'nation',
          label: '民族（选填）',
          placeholder: '未选择',
          type: 'text'
        },
        {
          key: 'email',
          label: '邮箱',
          placeholder: '请输入邮箱',
          type: 'text'
        },
        {
          key: 'imageCode',
          label: '图形验证码',
          placeholder: '请输入图形验证码',
          type: 'text'
        },
        {
          key: 'code',
          label: '邮箱验证码',
          placeholder: '请输入验证码',
          type: 'text'
        },
        {
          key: 'password',
          label: '设置密码',
          placeholder: '请输入密码',
          type: 'text',
          password: true
        },
        {
          key: 'confirm',
          label: '确认密码',
          placeholder: '请再次输入密码',
          type: 'text',
          password: true
        }
      ],
      codeId: '',
      countdown: 0,
      timer: null,
      sending: false,
      loading: false,
      agree: false,
      agreementConfirmed: false,
      showAgreementModal: false,
      genderOptions: ['男', '女'],
      nationOptions: [
        '汉族',
        '壮族',
        '满族',
        '回族',
        '苗族',
        '维吾尔族',
        '土家族',
        '蒙古族',
        '藏族',
        '布依族',
        '侗族',
        '瑶族',
        '白族',
        '朝鲜族',
        '哈尼族',
        '黎族',
        '哈萨克族',
        '傣族',
        '畲族',
        '傈僳族',
        '仡佬族',
        '东乡族',
        '高山族',
        '拉祜族',
        '水族',
        '佤族',
        '纳西族',
        '羌族',
        '土族',
        '锡伯族',
        '柯尔克孜族',
        '景颇族',
        '达斡尔族',
        '撒拉族',
        '布朗族',
        '塔吉克族',
        '阿昌族',
        '普米族',
        '怒族',
        '鄂温克族',
        '京族',
        '基诺族',
        '德昂族',
        '保安族',
        '俄罗斯族',
        '裕固族',
        '乌孜别克族',
        '门巴族',
        '鄂伦春族',
        '独龙族',
        '赫哲族',
        '珞巴族',
        '塔塔尔族'
      ],
      birthdayStart: '1900-01-01',
      birthdayEnd: '',
      captchaUrl: '',
      captchaId: ''
    }
  },
  computed: {
    fields() {
      return this.regMode === 'phone' ? this.fieldsPhone : this.fieldsEmail
    },
    canSubmit() {
      const baseOk =
        String(this.form.realname || '').trim() &&
        this.form.code &&
        this.codeId &&
        this.validatePassword(this.form.password) &&
        this.form.password === this.form.confirm &&
        this.normalizeGender(this.form.gender) !== undefined
      if (this.regMode === 'phone') {
        return baseOk && this.validatePhone(this.form.phone) && this.agree
      }
      return baseOk && this.validateEmail(this.form.email) && this.agree
    }
  },
  created() {
    this.birthdayEnd = this.formatDate(new Date())
  },
  onShow() {
    this.loadCaptcha()
  },
  onUnload() {
    this.clearTimer()
  },
  methods: {
    formatDate(date) {
      const y = date.getFullYear()
      const m = String(date.getMonth() + 1).padStart(2, '0')
      const d = String(date.getDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    },
    onGenderChange(e) {
      const idx = e?.detail?.value
      if (idx === undefined || idx === null) return
      this.form.gender = this.genderOptions[idx]
    },
    onBirthdayChange(e) {
      const value = e?.detail?.value
      if (!value) return
      this.form.birthday = value
    },
    onNationChange(e) {
      const idx = e?.detail?.value
      if (idx === undefined || idx === null) return
      this.form.nation = this.nationOptions[idx]
    },
    validatePhone(value) {
      return /^1\d{10}$/.test(String(value || '').trim())
    },
    validateEmail(value) {
      const v = String(value || '').trim()
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
    },
    validatePassword(value) {
      return String(value || '').length >= 6
    },
    normalizeGender(value) {
      const text = String(value || '').trim()
      if (!text) {
        return undefined
      }
      if (['男', 'male', '1'].includes(text.toLowerCase())) {
        return 1
      }
      if (['女', 'female', '2'].includes(text.toLowerCase())) {
        return 2
      }
      return text
    },

    handleChooseAvatar() {
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['camera', 'album'],
        success: (chooseImageRes) => {
          const tempFilePaths = chooseImageRes.tempFilePaths || []
          if (!tempFilePaths.length) return
          const ext = String(tempFilePaths[0]).split('.').pop().toLowerCase()
          if (!['png', 'jpg', 'jpeg'].includes(ext)) {
            return uni.showToast({ title: '请上传正确图片', icon: 'none' })
          }
          uploadFile({ file: tempFilePaths[0] })
            .then((res) => {
              if (res.code === 200) {
                const { filePath, fileUri } = res.data || {}
                this.avatarLocal = fileUri || tempFilePaths[0]
                this.avatarStoragePath = filePath || ''
                uni.showToast({
                  title: '头像已选择',
                  icon: 'success',
                  duration: 600
                })
              } else {
                const msg = res?.msg || '上传失败，请重试'
                uni.showToast({ title: msg, icon: 'none' })
              }
            })
            .catch(() => {
              uni.showToast({ title: '上传失败，请重试', icon: 'none' })
            })
        }
      })
    },
    previewAvatar() {
      if (this.avatarLocal) {
        uni.previewImage({ urls: [this.avatarLocal] })
      }
    },

    loadCaptcha() {
      const account =
        this.regMode === 'phone'
          ? this.form.phone
            ? this.form.phone.trim()
            : undefined
          : this.form.email
          ? this.form.email.trim()
          : undefined
      captcha(
        Object.assign(
          { type: 'image', use: 'register' },
          account ? { account } : {}
        )
      )
        .then((res) => {
          if (res?.data) {
            const raw = res.data.url || ''
            this.captchaUrl =
              raw && raw.startsWith('data:')
                ? raw
                : raw
                ? `data:image/png;base64,${raw}`
                : ''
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
      if (this.regMode === 'phone') {
        if (!this.validatePhone(this.form.phone)) {
          return uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
        }
      } else {
        if (!this.validateEmail(this.form.email)) {
          return uni.showToast({ title: '请输入正确的邮箱', icon: 'none' })
        }
      }
      // 图形验证码前置校验
      if (!this.form.imageCode) {
        return uni.showToast({ title: '请输入图形验证码', icon: 'none' })
      }
      if (!this.captchaId) {
        this.loadCaptcha()
        return uni.showToast({
          title: '验证码已刷新，请重新输入',
          icon: 'none'
        })
      }
      this.sending = true
      const account =
        this.regMode === 'phone'
          ? this.form.phone.trim()
          : this.form.email.trim()
      const action = captcha({
        type: this.regMode === 'phone' ? 'phone' : 'email',
        use: 'register',
        account,
        code: this.form.imageCode.trim(),
        codeID: this.captchaId
      })
      action
        .then((res) => {
          if (res?.data?.codeID) {
            this.codeId = res.data.codeID
            this.startCountdown()
            uni.showToast({ title: '验证码已发送', icon: 'none' })
          } else {
            throw new Error('验证码发送失败，请稍后重试')
          }
        })
        .catch((error) => {
          const message =
            error?.msg || error?.message || '验证码发送失败，请稍后重试'
          uni.showToast({ title: message, icon: 'none' })
          this.loadCaptcha()
        })
        .finally(() => {
          this.sending = false
        })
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
    handleAgreementTap() {
      if (this.agree) {
        this.agree = false
        return
      }
      if (this.agreementConfirmed) {
        this.agree = true
        return
      }
      this.showAgreementModal = true
    },
    closeAgreementModal() {
      this.showAgreementModal = false
    },
    confirmAgreement() {
      this.agree = true
      this.agreementConfirmed = true
      this.showAgreementModal = false
    },
    handleRegister() {
      if (this.loading) {
        return
      }
      if (!this.agree) {
        return uni.showToast({
          title: '请先阅读并同意用户告知与同意书',
          icon: 'none'
        })
      }
      if (!this.form.realname.trim()) {
        return uni.showToast({
          title: '请填写姓名',
          icon: 'none'
        })
      }
      if (this.normalizeGender(this.form.gender) === undefined) {
        return uni.showToast({
          title: '请选择性别',
          icon: 'none'
        })
      }
      if (this.regMode === 'phone') {
        if (!this.validatePhone(this.form.phone)) {
          return uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
        }
      } else {
        if (!this.validateEmail(this.form.email)) {
          return uni.showToast({ title: '请输入正确的邮箱', icon: 'none' })
        }
      }
      if (!this.form.code) {
        return uni.showToast({
          title: '请输入验证码',
          icon: 'none'
        })
      }
      if (!this.codeId) {
        return uni.showToast({
          title: '请先获取验证码',
          icon: 'none'
        })
      }
      if (!this.validatePassword(this.form.password)) {
        return uni.showToast({
          title: '密码至少需要6位',
          icon: 'none'
        })
      }
      if (this.form.password !== this.form.confirm) {
        return uni.showToast({
          title: '两次密码不一致',
          icon: 'none'
        })
      }
      this.loading = true
      const sexRaw = this.normalizeGender(this.form.gender)
      const sex = typeof sexRaw === 'number' ? sexRaw : undefined
      const genderText =
        typeof sexRaw === 'number'
          ? sexRaw === 1
            ? '男'
            : sexRaw === 2
            ? '女'
            : ''
          : String(sexRaw || '').trim()
      const nation = this.form.nation.trim()
      const birthday = String(this.form.birthday || '').trim()
      const pubTags = {}
      if (typeof sex !== 'undefined') pubTags.sex = sex
      if (genderText) pubTags.gender = genderText
      if (nation) pubTags.nation = nation
      if (birthday) pubTags.birthday = birthday
      const rawPassword = String(this.form.password || '')
      // 与老项目保持一致：注册接口要求明文密码，服务端自行加密
      const passwordForRegister = rawPassword
      // 资料
      const profile = {
        realName: this.form.realname.trim(),
        nickName: this.form.realname.trim(),
        ...(this.avatarStoragePath
          ? { headImg: this.avatarStoragePath, isUpdateHeadImg: 1 }
          : {}),
        // 性别、民族、生日统一放到 info 里，同时兼容 pubTags
        ...(typeof sex !== 'undefined' ? { sex } : {}),
        ...(nation ? { nation } : {}),
        ...(birthday ? { birthday } : {}),
        ...(Object.keys(pubTags).length ? { pubTags } : {}),
        // 联系方式也写入 info，便于后端统一接收
        ...(this.regMode === 'phone'
          ? { phone: String(this.form.phone).trim() }
          : { email: String(this.form.email).trim() }),
        // 把密码也放到 info 里
        password: passwordForRegister
      }

      const account =
        this.regMode === 'phone'
          ? String(this.form.phone).trim()
          : String(this.form.email).trim()
      const action = userRegister({
        account,
        regType: this.regMode === 'phone' ? 'phone' : 'email',
        code: String(this.form.code || '').trim(),
        codeID: this.codeId,
        tenantCode: 'default',
        password: passwordForRegister,
        info: profile
      })

      action
        .then(async () => {
          try {
            await this.createProjectAfterRegister(account)
          } catch (_) {}
          this.resetAuthStateAfterRegister()
          uni.showToast({ title: '注册成功', icon: 'success', duration: 1000 })
          setTimeout(() => {
            uni.reLaunch({ url: '/pages/login/login' })
          }, 800)
        })
        .catch((error) => {
          const message = error?.msg || error?.message || '注册失败，请稍后重试'
          uni.showToast({ title: message, icon: 'none' })
        })
        .finally(() => {
          this.loading = false
        })
    },
    resetAuthStateAfterRegister() {
      try {
        const keys = [
          'ithingsToken',
          'ithingsUserRole',
          'userInfo',
          'ithingsProjectId',
          'ithingsProject',
          'isCheckBleAuth',
          'projects',
          'userProfileInfo',
          'aggregate',
          'itControl'
        ]
        keys.forEach((key) => {
          try {
            store.commit('$delete', key)
          } catch (_) {}
        })
      } catch (error) {
        console.log('[register] resetAuthStateAfterRegister failed', error)
      }
    },
    async createProjectAfterRegister(projectName) {
      const name = String(projectName || '').trim()
      if (!name) return
      let shouldCreate = true
      try {
        const resp = await userProjects({})
        const payload = (() => {
          let current = resp
          while (current && typeof current === 'object' && current.data && typeof current.data === 'object') {
            current = current.data
          }
          return (current && typeof current === 'object') ? current : {}
        })()
        const list = Array.isArray(payload.list)
          ? payload.list
          : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload)
              ? payload
              : []
        const exists = list.some((item) => String(item?.projectName || '').trim() === name)
        if (exists) {
          shouldCreate = false
        }
      } catch (error) {
        console.log('[register] query projects failed', error)
      }
      if (!shouldCreate) return
      try {
        const res = await createFamily({ projectName: name })
        if (!res || res.code !== 200) {
          throw res || new Error('create project failed')
        }
      } catch (error) {
        console.log('[register] create project failed', error)
      }
    }
  }
}
</script>

<style lang="scss">
.register-page {
  padding: 0rpx 32rpx 160rpx;
  background: linear-gradient(180deg, #ffffff 0%, #eef3ff 100%);
  min-height: 100vh;
  box-sizing: border-box;
}

/*
	.switch-row {
		display: flex;
		gap: 20rpx;
	}
	.switch-btn {
		padding: 16rpx 24rpx;
		border-radius: 42rpx;
		background: #F2F4F8;
		color: #4A5162;
		font-size: 28rpx;
	}
	.switch-btn.active {
		background: linear-gradient(90deg, #287BFF 0%, #1554FF 100%);
		color: #FFFFFF;
	}
	*/
.form-card {
  border-radius: 28rpx;
  background: #ffffff;
  box-shadow: 0 16rpx 32rpx rgba(25, 33, 70, 0.08);
  padding: 12rpx 0;
  margin-top: 40rpx;
}
.code-input-group {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 24rpx;
}
.code-input {
  flex: 1;
  text-align: right;
}
.code-button {
  color: #287bff;
  font-size: 28rpx;
}
.code-button.disabled {
  color: #b0b6c6;
}

.form-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 36rpx;
  border-bottom: 1rpx solid rgba(18, 34, 64, 0.06);
}

.form-row:last-child {
  border-bottom: none;
}

.label {
  font-size: 30rpx;
  color: #4a5162;
}

.input {
  flex: 1;
  text-align: right;
  font-size: 30rpx;
  color: #1a1f36;
  margin-left: 40rpx;
}

.picker-display {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 16rpx;
}
.picker-value {
  font-size: 30rpx;
  color: #1a1f36;
}
.picker-arrow {
  color: rgba(17, 28, 56, 0.4);
  font-size: 32rpx;
}

/*
	.avatar-small {
		width: 96rpx;
		height: 96rpx;
		border-radius: 48rpx;
		background-color: #F0F2F9;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
	}
	.avatar-icon {
		width: 96rpx;
		height: 96rpx;
	}
	*/

/* 图形验证码样式 */
.captcha {
  width: 160rpx;
  height: 72rpx;
  border-radius: 12rpx;
  margin-left: 24rpx;
  background-color: #f4f6fc;
  border: 2rpx solid rgba(25, 33, 70, 0.12);
}
.captcha-placeholder {
  color: #287bff;
  font-size: 26rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.submit-btn {
  margin-top: 60rpx;
  height: 96rpx;
  border-radius: 48rpx;
  background: linear-gradient(90deg, #287bff 0%, #1554ff 100%);
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.submit-btn.disabled {
  opacity: 0.6;
}

.agreement-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  color: #7784a0;
  font-size: 26rpx;
  margin-top: 24rpx;
  padding: 0 12rpx;
}

.check-icon {
  width: 36rpx;
  height: 36rpx;
  border-radius: 8rpx;
  border: 2rpx solid #b0b6c6;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: visible;
  box-sizing: border-box;
}

.check-icon.checked {
  background: linear-gradient(90deg, #287bff 0%, #1554ff 100%);
  border-color: transparent;
}

.check-icon-inner {
  width: 60%;
  height: 60%;
  border-radius: 4rpx;
  border: 2rpx solid #ffffff;
  border-top: none;
  border-right: none;
  transform: rotate(-45deg);
  margin-top: 0;
  box-sizing: border-box;
}

.agreement-text {
  line-height: 36rpx;
}

.agreement-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(19, 27, 55, 0.45);
  z-index: 2000;
}

.agreement-modal {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 84%;
  height: 90vh;
  max-height: 90vh;
  background: transparent;
  border-radius: 28rpx;
  padding: 0rpx 32rpx 32rpx;
  box-shadow: 0 24rpx 56rpx rgba(37, 45, 92, 0.22);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  z-index: 2100;
  background-color: white;

}
.top-box {
  position: relative;
  width: 100%;
  height: 150rpx;
  flex-shrink: 0;
  .agreement-bg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 150rpx;
    z-index: 0;
  }

  .agreement-title {
    position: absolute;
    top: 44rpx;
    left: 0;
    right: 0;
    text-align: center;
    font-size: 30rpx;
    color: #6c52d9;
    font-weight: 600;
    letter-spacing: 2rpx;
    z-index: 1;
  }
}

.agreement-body {
  position: relative;
  flex: 1;
  width: 100%;
  min-height: 0;
  color: #3d445b;
  z-index: 1;
}

.agreement-doc-title {
  font-size: 28rpx;
  color: #1a1f36;
  font-weight: 600;
  margin-bottom: 12rpx;
  margin-top: 16rpx;
}

.agreement-paragraph {
  font-size: 26rpx;
  line-height: 40rpx;
  margin-bottom: 12rpx;
}

.agreement-section-title {
  margin-top: 18rpx;
  font-size: 27rpx;
  font-weight: 600;
  color: #2e2f4a;
}

.agreement-item {
  margin-top: 10rpx;
  font-size: 26rpx;
  font-weight: 600;
  color: #2e2f4a;
}

.agreement-sub-item {
  margin-top: 6rpx;
  padding-left: 16rpx;
  font-size: 26rpx;
  line-height: 38rpx;
  color: #4a5162;
}

.agreement-ack-btn {
  position: relative;
  margin-top: 24rpx;
  width: 70%;
  height: 88rpx;
  border-radius: 44rpx;
  background: linear-gradient(90deg, #9c8bff 0%, #7e73ff 100%);
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
}
</style>
