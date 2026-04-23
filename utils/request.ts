/* eslint-disable */
 // ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /utils/request.ts
// 作者：liukaiming
// desc:请求发起封装
// company:福建合创网络科技有限公司
// ==========================================================================
import "@/types/uni.d.ts"
import environments from '@/config/env.config' // 环境，服务配置文件
import store from "@/store"
import extConfig from '@/config/extConfig'
import { stopBleAutoConnect } from '@/utils/bleAutoConnect.ts'

const baseUrl = environments.baseUrl  //基础Url
const operating =environments.operating  //操作端

const CONTENT_TYPE = {
    JSON: 'application/json;charset=UTF-8',
    FORM_URLENCODED: 'application/x-www-form-urlencoded;charset=UTF-8',
    FORM_DATA: 'multipart/form-data;charset=UTF-8',
}

// 请求/响应调试日志开关（如需关闭日志，将其置为 false）
const HTTP_LOG_ENABLED = true

// 全局导航锁，防止登录过期时重复跳转
let isNavigatingToLogin = false
let lastNavigateToLoginTime = 0

// 导出检查函数供 App.vue 使用
export const isLoginNavigationInProgress = () => {
    const now = Date.now()
    return isNavigatingToLogin && now - lastNavigateToLoginTime < 1000
}

// 标记登录导航开始（供 App.vue / loginOut 统一调用）
export const markLoginNavigation = (reason: string = '') => {
    const now = Date.now()
    isNavigatingToLogin = true
    lastNavigateToLoginTime = now
    if (HTTP_LOG_ENABLED && reason) {
        console.log('[AUTH] login navigation start', { reason, at: now })
    }
}

// 结束登录导航标记（可延迟）
export const resetLoginNavigation = (delayMs: number = 0) => {
    if (delayMs > 0) {
        setTimeout(() => {
            isNavigatingToLogin = false
        }, delayMs)
    } else {
        isNavigatingToLogin = false
    }
}

function getCurrentRouteNormalized() {
    try {
        const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
        if (Array.isArray(pages) && pages.length) {
            const page = pages[pages.length - 1]
            const route = page?.route || page?.$page?.route || page?.$page?.fullPath || ''
            return String(route || '').replace(/^\//, '').split('?')[0]
        }
    } catch (_) {}
    return ''
}

function isLoginRoute(route: string) {
    if (!route) return false
    const whitelist = ['pages/login/login', 'pages/login/sms', 'pages/register/index', 'pages/verify/index']
    return whitelist.some((path) => path.replace(/^\//, '') === route)
}

function maskToken(token: string) {
    if (!token) return ''
    const head = token.slice(0, 6)
    const tail = token.slice(-4)
    return `${head}***${tail}`
}

export const loginOut=()=>{
    // 防止重复跳转：500ms 内不重复触发
    const now = Date.now()
    if (isNavigatingToLogin && now - lastNavigateToLoginTime < 500) {
        console.log('[AUTH] loginOut skipped: navigation in progress')
        return
    }
    markLoginNavigation('loginOut')

    // 停止蓝牙自动连接定时任务
    try {
        stopBleAutoConnect()
        console.log('[AUTH] 停止蓝牙自动连接定时任务')
    } catch (e) {
        console.log('[AUTH] 停止蓝牙自动连接失败', e)
    }

    //需要重新登录清除store
    store.commit("$delete", "ithingsToken");
    store.commit("$delete", "ithingsUserRole");
    store.commit("$delete", "userInfo");
    store.commit("$delete", "ithingsProjectId");
    store.commit("$delete", "ithingsProject");
    store.commit("$delete", "isCheckBleAuth");
    store.commit("$delete", "projects");
    store.commit("$delete", "userProfileInfo");
    store.commit("$delete", "aggregate");
    store.commit("$delete", "itControl");
    const route = getCurrentRouteNormalized()
    if (isLoginRoute(route)) {
        // 已在登录相关页面，避免重复 reLaunch 导致刷新循环
        resetLoginNavigation(0)
        return
    }
    uni.reLaunch({
        url: "/pages/login/login",
        complete: () => {
            // 延迟重置标记，确保 App.vue onShow 不会再次触发跳转
            resetLoginNavigation(300)
        }
    })
}
export interface requestType {
    code: number
    data?: any
    message: string
    status: boolean
}
type ServeType = 'AUTH' | 'PROPERTY' | 'FILE' | 'JOB' | 'BPM'
 
type HttpMethod = 'POST' | 'OPTIONS' | 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'TRACE' | 'CONNECT'
type ContentType = keyof typeof CONTENT_TYPE
const DEFAULT_SERVE: ServeType = 'AUTH'
const DEFAULT_METHOD: HttpMethod = 'GET'
const DEFAULT_CONTENT_TYPE: ContentType = 'JSON'
 
interface Request {
    serve?: ServeType
    url: string
    method: HttpMethod
    body?: any
    hideLoading?: boolean
    contentType?: ContentType
    headers?: any
    timeout?: number
    hideToast?: boolean,
    self?:boolean,
}
const request = async ({
    serve = DEFAULT_SERVE,
    url = '',
    method = DEFAULT_METHOD,
    body = {},
    hideLoading = true, //是否显示请求loading
    hideToast = true ,//是否显示请求失败toast
    self=true,
    contentType = DEFAULT_CONTENT_TYPE,
    headers = {},
    timeout = 30000,
}: Request): Promise<requestType> => {
    // if (!hideLoading) {
    //     uni.showLoading({
    //         mask: true,
    //         title:"loading..."
    //     })
    // }
    url = baseUrl + url
    const requestUrl = url
    //Ithings框架所需参数
    // 归一化 token，确保为字符串；优先 accessToken/token
    const tokenState: any = store.state['ithingsToken']
    const normalizedToken: string = typeof tokenState === 'string'
        ? tokenState
        : (tokenState?.accessToken || tokenState?.token || String(tokenState || ''))

    // 归一化角色，默认 2
    const roleState: any = store.state['ithingsUserRole']
    const normalizedRole: string = roleState ? String(roleState) : '2'

    // 项目ID（允许为空字符串）
    const projectId = store.state['ithingsProjectId']

    // 应用编码，默认 client-mini-wx（可被 store 覆盖）
    const normalizedAppCode: string = String((extConfig as any)?.ithingsAppCode || '')

    // 过滤非ASCII字符，只保留安全的字符
    function filterNonAscii(str: string): string {
        if (!str) return ''
        // 移除所有非ASCII字符（保留英文字母、数字、常用符号）
        return str.replace(/[^\x20-\x7E]/g, '').trim()
    }

    // 获取用户信息（用于上报）
    function getUserInfoHeaders(): any {
        const userInfo: any = store.state['userInfo']
        if (!userInfo) return {}

        // 只使用接口定义中确实存在的字段
        const headers: any = {}
        // 用户名 - 使用手机号（后端不支持 UTF-8，不能传中文）
        if (userInfo.phone) {
            headers['ithings-user-name'] = filterNonAscii(String(userInfo.phone))
        }
        // 手机号
        if (userInfo.phone) {
            headers['ithings-user-phone'] = filterNonAscii(String(userInfo.phone))
        }
        // 邮箱
        if (userInfo.email) {
            headers['ithings-user-email'] = filterNonAscii(String(userInfo.email))
        }
        // 省份
        if (userInfo.province) {
            headers['ithings-user-province'] = filterNonAscii(String(userInfo.province))
        }
        // 城市
        if (userInfo.city) {
            headers['ithings-user-city'] = filterNonAscii(String(userInfo.city))
        }
        return headers
    }

    const authHeaders: any = {
        'iThings-app-code': normalizedAppCode,
        'ithings-project-id': projectId ? String(projectId) : '',
        'ithings-token': normalizedToken,
        'ithings-user-role': normalizedRole,
        // 添加用户信息上报
        ...getUserInfoHeaders(),
    }

    // 已统一 app-code 为 core，此处移除平台条件编译赋值

    // 调试日志：请求入参
    const defaultHeaders: any = {
        'Content-Type': CONTENT_TYPE[contentType] || CONTENT_TYPE.JSON,
    }
    const reqId = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
    const start = Date.now()
    // 预备日志内容（用于之后合并打印）
    let headersForLog: any = {}
    let bodyForLog: any = body
    if (HTTP_LOG_ENABLED) {
        // 过滤用户传入的 headers，仅保留允许的键
        const allowedHeaderKeys = ['Content-Type','iThings-app-code','ithings-project-id','ithings-token','ithings-user-role','ithings-user-name','ithings-user-phone','ithings-user-email','ithings-user-province','ithings-user-city']
        const filteredUserHeaders = Object.keys(headers || {}).reduce((acc: any, key) => {
            if (allowedHeaderKeys.includes(key)) acc[key] = headers[key]
            return acc
        }, {})
        headersForLog = Object.assign({}, defaultHeaders, authHeaders, filteredUserHeaders)
        bodyForLog = (() => {
            try {
                // 调试期需要查看真实密码值，暂不做脱敏
                return JSON.parse(JSON.stringify(body))
            } catch (e) {
                return body
            }
        })()
    }

    try {
        // 最终请求头：仅保留允许的键
        const allowedHeaderKeys = ['Content-Type','iThings-app-code','ithings-project-id','ithings-token','ithings-user-role','ithings-user-name','ithings-user-phone','ithings-user-email','ithings-user-province','ithings-user-city']
        const filteredUserHeaders = Object.keys(headers || {}).reduce((acc: any, key) => {
            if (allowedHeaderKeys.includes(key)) acc[key] = headers[key]
            return acc
        }, {})
        const finalHeaders = Object.assign({}, defaultHeaders, authHeaders, filteredUserHeaders)
        const res: any = await uni.request({
            url: requestUrl,
            method: method,
            data: body,
            header: finalHeaders,
            timeout,
            enableCache: false, // 禁用缓存，确保实时数据
        })
        if (!hideLoading) {
            uni.hideLoading()
        }


        const { data,header,statusCode}: any = res

        // 调试日志：合并请求与响应
        if (HTTP_LOG_ENABLED) {
            const duration = Date.now() - start
            // 检查是否为 property-log，如果是则简化日志
            const isPropertyLog = requestUrl.includes('property-log/index')
            if (!isPropertyLog) {
                const logData = {
                    id: reqId,
                    serve,
                    method,
                    url: requestUrl,
                    contentType,
                    duration: `${duration}ms`,
                    request: {
                        headers: headersForLog,
                        body: bodyForLog,
                        hideLoading,
                        hideToast
                    },
                    response: {
                        statusCode,
                        code: res?.data?.code,
                        msg: res?.data?.msg,
                        data
                    }
                }
                console.log('[HTTP] ⇄ RoundTrip ' + JSON.stringify(logData))
            } else {
                console.log('[HTTP] ' + method + ' ' + requestUrl + ' - ' + duration + 'ms - [省略property-log日志]')
            }
        }

        // 统一从响应头或响应体中获取 token 并持久化
        {
            const h: any = header || {}
            const hLc: any = {}
            Object.keys(h).forEach((k) => { hLc[String(k).toLowerCase()] = h[k] })
            const tokenFromHeader = hLc['ithings-set-token'] || hLc['ithings-token'] || hLc['authorization']
            if (tokenFromHeader) {
                store.commit("$uStore",{ name: 'ithingsToken', value: tokenFromHeader })
            } else {
                const tokenFromBody = (data && (data.token || (data.data && data.data.token) || (data.result && data.result.token))) || ''
                if (tokenFromBody) {
                    store.commit("$uStore",{ name: 'ithingsToken', value: tokenFromBody })
                }
            }
        }

        if(statusCode==401){
            //需要重新登录清除store
            loginOut()
            return ;
        }
        switch (res.data.code){
            case 401:
                loginOut()
                return;
            case 200:
                return Promise.resolve(data);

            case 100001:
                loginOut()
                return;
            case 100002:
                //登录过期
                loginOut()
                return;
            case 100003:
                //登录过期
                loginOut()
                return;
            case 100004:
                //登录过期
                loginOut()
                return;
            case 100005:
                //登录过期
                loginOut()
                return;
            case 1000003:
                // 未注册返回
                return Promise.reject(res.data);
            default:
                if(!hideToast){
                    uni.showToast({
                        icon: 'none',
                        title: res?.data?.msg || '请求失败',
                        duration:2000
                    })
                }

                //异常抛出
                return Promise.reject(res.data);
        }
    } catch (error) {
        if(error.statusCode&&error.statusCode==401){
            //需要重新登录清除store
            loginOut()
            return ;
        }
        if (!hideLoading) {
            uni.hideLoading()
        }
        // 调试日志：合并请求与错误
        if (HTTP_LOG_ENABLED) {
            // 过滤掉 property-log 的日志，避免大量数据输出
            const duration = Date.now() - start
            const logData = {
                id: reqId,
                serve,
                method,
                url: requestUrl,
                contentType,
                duration: `${duration}ms`,
                request: {
                    headers: headersForLog,
                    body: bodyForLog,
                    hideLoading,
                    hideToast
                },
                error
            }
            console.log('[HTTP] ⇄ RoundTrip (ERROR) ' + JSON.stringify(logData))
        }
        return Promise.reject(error?.data || error)
    }
}
export default request
