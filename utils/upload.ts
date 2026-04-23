/* eslint-disable */
// ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /utils/upload.ts
// 作者：liukaiming
// desc:上传文件封装
// company:福建合创网络科技有限公司
// ==========================================================================
import "@/types/uni.d.ts";
import environments from "@/config/env.config"; // 环境，服务配置文件
import store from "@/store";
import extConfig from "@/config/extConfig";
import { loginOut } from "@/utils/request";

const baseUrl = environments.baseUrl  //基础Url

// 调试日志开关（如需关闭日志，将其置为 false）
const HTTP_LOG_ENABLED = true
function maskToken(token: string) {
    if (!token) return ''
    const head = token.slice(0, 6)
    const tail = token.slice(-4)
    return `${head}***${tail}`
}

export interface requestType {
    code: number;
    data?: any;
    message: string;
    status: boolean;
}

type ServeType = "AUTH" | "PROPERTY" | "FILE" | "JOB" | "BPM";

type HttpMethod =
    | "POST"
    | "OPTIONS"
    | "GET"
    | "HEAD"
    | "PUT"
    | "DELETE"
    | "TRACE"
    | "CONNECT";
type ContentType = "JSON" | "FORM_URLENCODED";

interface Request {
    serve?: ServeType;
    url: string;
    method: HttpMethod;
    body?: any;
    hideLoading?: boolean;
    contentType?: ContentType;
    headers?: any;
    timeout?: number;
    hideToast?: boolean,
    self?:boolean,
}

const request = async ({
                           url = "",
                           body = {},
                           hideLoading = true, //是否显示请求loading
                           headers = {},
                           hideToast = false ,//是否显示请求失败toast
                           self=false,
                       }: Request): Promise<any> => {
    return new Promise((resolve, reject) => {
        if (!hideLoading) {
            uni.showLoading({
                mask: true,
            });
        }
        url = baseUrl + url;
        const requestUrl = url;
        //Ithings框架所需参数（统一小写 header 名，并做归一化处理）
        const tokenState: any = store.state['ithingsToken']
        const normalizedToken: string = typeof tokenState === 'string'
            ? tokenState
            : (tokenState?.accessToken || tokenState?.token || String(tokenState || ''))
        const roleState: any = store.state['ithingsUserRole']
        const normalizedRole: string = roleState ? String(roleState) : '2'
        const projectId = store.state['ithingsProjectId']
        const normalizedAppCode: string = String((extConfig as any)?.ithingsAppCode || '')

        // 过滤非ASCII字符，只保留安全的字符
        function filterNonAscii(str: string): string {
            if (!str) return ''
            return str.replace(/[^\x20-\x7E]/g, '').trim()
        }

        // 获取用户信息（用于上报）
        function getUserInfoHeaders(): any {
            const userInfo: any = store.state['userInfo']
            if (!userInfo) return {}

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
            'ithings-token': normalizedToken,
            'ithings-user-role': normalizedRole,
            'ithings-project-id': self ? (projectId ? String(projectId) : '') : '',
            // 添加用户信息上报
            ...getUserInfoHeaders(),
        }
        // 移除为空的头，避免发送空字符串
        Object.keys(authHeaders).forEach((k) => {
            if (!authHeaders[k]) delete authHeaders[k]
        })
        // 仅允许透传白名单内的用户自定义 headers
        const allowedHeaderKeys = ['iThings-app-code','ithings-project-id','ithings-token','ithings-user-role','ithings-user-name','ithings-user-phone','ithings-user-email','ithings-user-province','ithings-user-city']
        const filteredUserHeaders = Object.keys(headers || {}).reduce((acc: any, key) => {
            if (allowedHeaderKeys.includes(key)) acc[key] = headers[key]
            return acc
        }, {})
        const finalHeaders = Object.assign({}, authHeaders, filteredUserHeaders)

        // 调试日志：请求入参
        const reqId = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
        const start = Date.now()
        if (HTTP_LOG_ENABLED) {
            const headersForLog = { ...finalHeaders }
            if (headersForLog['ithings-token']) {
                headersForLog['ithings-token'] = maskToken(headersForLog['ithings-token'])
            }
            const bodyForLog = (() => {
                try {
                    const clone: any = JSON.parse(JSON.stringify(body))
                    // 文件路径单独记录，避免过长
                    return Object.assign({}, clone, { file: body?.file })
                } catch (e) {
                    return body
                }
            })()
            console.log('[UPLOAD] ▶︎ Request', {
                id: reqId,
                url: requestUrl,
                headers: headersForLog,
                formData: bodyForLog,
                filePath: body?.file || ''
            })
        }

        uni.uploadFile({
            url: requestUrl,
            filePath: body.file,
            name: "file",
            fileType: "image", //支付宝小程序必须
            formData: body,
            header: finalHeaders,
            success(res: any) {
                if (!hideLoading) {
                    uni.hideLoading()
                }
                //转换一下
                try {
                    res.data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
                } catch (e) {
                    // 保留原始 data 以便定位问题
                }
                if (HTTP_LOG_ENABLED) {
                    const duration = Date.now() - start
                    console.log('[UPLOAD] ◀︎ Response', {
                        id: reqId,
                        statusCode: res?.statusCode,
                        code: res?.data?.code,
                        msg: res?.data?.msg,
                        duration: `${duration}ms`,
                        data: res?.data
                    })
                }
                switch (res.data?.code) {
                    case 401:
                        loginOut()
                        break;
                    case 200:
                        resolve(res.data);
                        break;
                    default:
                        reject(res.data);
                        break;
                }

            },
            fail: (error: any) => {
                if(error?.statusCode && error.statusCode==401){
                    loginOut()
                }
                if (HTTP_LOG_ENABLED) {
                    const duration = Date.now() - start
                    console.log('[UPLOAD] ✖︎ Fail', {
                        id: reqId,
                        duration: `${duration}ms`,
                        error
                    })
                }
                console.log("错误阿西吧", error)
                return reject(error?.data || error)
            },
            complete: () => {
                if (!hideLoading) {
                    uni.hideLoading()
                }
            }
        });
    })


};
export default request;
