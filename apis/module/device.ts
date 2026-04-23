// ==========================================================================
// 日期：2024-02-18 18:33:18
// 路径: /apis/module/device.ts
// 作者：liukaiming
// desc:device接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./device.m";
// 直接导入 otaUpgradeReq，避免命名空间类型未识别问题
import type { otaUpgradeReq as OtaUpgradeReq } from "./device.m";
import { generateDeviceAuthSignature, decryptDeviceAuthPayload } from "@/utils/signature";
//前缀url
const product_url: string = "/api/v1/things/product/";
const device_url: string = "/api/v1/things/device/"
const dealer_url: string = "/api/v1/sale/distributor/"

//获取产品列表
export const getDeviceProduct = (data: m.getDeviceProductReq) => {
    return request({
        url: product_url + "info/index",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}

//获取产品详情
export const getDeviceProductDetail = (data: m.getDeviceProductReq) => {
    return request({
        url: product_url + "info/read",
        method: "POST",
        body: data,
        hideLoading: false,
        self: data.self ? data.self : true,
    });
}


//获取设备产品分类列表
export const getDeviceCategoryProduct = (data: m.getDeviceCategoryProductReq) => {
    return request({
        url: product_url + "category/index",
        method: "POST",
        body: data,
        hideLoading: false,
    });
};
// 获取设备列表
export const getDevice = (data: m.getDeviceReq) => {
    return request({
        url: device_url + "info/index",
        method: "POST",
        body: data,
        self: data.self,
        hideToast: true,
        hideLoading: true,
    });
};

// 获取设备详情
export const getDeviceDetail = (data: m.getDeviceDetailReq) => {
    return request({
        url: device_url + "info/read",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideToast: true,
        hideLoading: true,
    });
}
//设备交互,调用设备属性
export const propertySend = (data: m.propertySendReq) => {
    console.log('propertySend', data);
    // return new Promise((resolve,reject)=>{
    //   setTimeout(()=>{
    //     resolve({
    //       code: 200,
    //       data: [],
    //     })
    //   },1000)
    // })
    return request({
        url: device_url + "interact/property-control-send",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading !== undefined ? data.hideLoading : true,
        hideToast: data.hideToast ? data.hideToast : false
    });
}


//设备交互,调用设备属性
export const multiPropertySends = (data: m.multiPropertySendReq) => {
    return request({
        url: device_url + "interact/property-control-multi-send",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading !== undefined ? data.hideLoading : true,
        hideToast: data.hideToast ? data.hideToast : false
    });
}

// 异步下发结果查询（通过 msgToken 获取执行结果）
export const propertyControlRead = (data: m.propertyControlReadReq) => {
    return request({
        url: device_url + "interact/property-control-read",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading ? data.hideLoading : false,
        hideToast: data.hideToast ? data.hideToast : false
    });
}


//设备信息修改
export const deviceUpdate = (data: m.deviceUpdateReq) => {
    return request({
        url: device_url + "info/update",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: true
    });
}

//批量更新设备
export const batchUpdateDevice = (data: m.deviceUpdateReq) => {
    return request({
        url: device_url + "info/multi-update",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: false,
    });
}


//删除(移除设备)
export const deviceDelete = (data: m.deviceDeleteReq) => {
    return request({
        url: device_url + "info/delete",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: false,
    });
}

//获取设备物模型
export const deviceSchema = (data: m.deviceSchemaReq) => {
    return request({
        url: product_url + "schema/index",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}


//获取设备命令日志
export const deviceSendLog = (data: m.deviceSendLogReq) => {
    return request({
        url: device_url + "msg/send-log/index",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: true,
    });
}

//获取设备状态日志
export const deviceStatusLog = (data: m.deviceStatusLogReq) => {
    return request({
        url: device_url + "msg/status-log/index",
        method: "POST",
        body: data,
        self: data.self,
        hideLoading: false,
    });
}

//获取设备事件日志
export const deviceEventLog = (data: m.deviceEventLogReq) => {
    return request({
        url: device_url + "msg/event-log/index",
        method: "POST",
        body: data,
        self: data.self,
        hideLoading: false,
    });
}

// 获取设备属性日志
export const devicePropertyLog = (data: m.devicePropertyLogReq) => {
    return request({
        url: device_url + "msg/property-log/index",
        method: "POST",
        body: {
            ...data,
            // deviceName: "hx-A10251026010", 
            // "timeStart": "1766160000000",
    
        },
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading ?? false,
    });
}

// 批量获取设备属性日志
export const devicePropertyLogMultiIndex = (data: m.devicePropertyLogMultiReq) => {
    return request({
        url: device_url + "msg/property-log/multi-index",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading ?? false,
    });
}

//设备绑定
export const bindDevice = (data: m.bindDeviceReq) => {
    return request({
        url: device_url + "info/bind",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: true,
        hideToast: true
    });
}
//解绑设备
export const unbindDevice = (data: m.unbindDeviceReq) => {
    return request({
        url: device_url + "info/unbind",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: true,
    });
}


//经销商和管理员解绑设备
export const notUserUnbindDevice = (data: m.unbindDeviceReq) => {
    return request({
        url: dealer_url + "device/unbind",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: false,
    });
}


//设备转让
export const transferDevice = (data: m.transferDeviceReq) => {
    return request({
        url: device_url + "info/transfer",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: false,
    });
}

//查询设备是否被绑定
export const checkDeviceBind = (data: m.checkDeviceBindReq) => {
    return request({
        url: device_url + "info/can-bind",
        method: "POST",
        body: data,
        hideLoading: data.hideLoading,
        hideToast: true
    });
}

//调用设备行为
export const invokeDeviceBehaviors = (data: m.invokeDeviceBehaviorReq) => {
    return request({
        url: device_url + "interact/action-send",
        method: "POST",
        body: data,
        self: data.self ? data.self : false,
        hideLoading: data.hideLoading ? data.hideLoading : false,
        hideToast: true
    });
}

//
export const getDeviceSchemaDetail = (data: m.getDeviceSchemaDetailReq) => {
    return request({
        url: device_url + "msg/property-log-latest/index",
        method: "POST",
        body: {
            ...data,
            // deviceName: "hx-A10251026010",
        },
        hideLoading: true,
    });
}

//创建绑定token （WIFI+BLE）
export const getBindToken = (data={}) => {
    return request({
        url: device_url + "info/bind/token/create",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}


//绑定token状态查询
export const bindTokenStatusQuery = (data:m.bindTokenStatusReq) =>{
    return request({
        url: device_url + "info/bind/token/read",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}


//WIFI+BLE产品绑定
export const wifiBleBindDevice = (data:m.wifiBleBindInfoReq) =>{
    return request({
        url: device_url + "info/bind",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}

// 设备 OTA 升级查询/准备（新接口）：/api/v1/things/device/info/ota/upgrade
// 请求体示例：{ productID, deviceName, version, startUpdate }
export const otaUpgrade = (data: OtaUpgradeReq) => {
    // 调试：打印请求体，便于定位“云端暂无固件”问题
    try { console.log('[API] /device/info/ota/upgrade 请求体:', data) } catch (_) {}
    return request({
        url: device_url + "info/ota/upgrade",
        method: "POST",
        body: data,
        hideLoading: false,
    });
}


// 设备认证注册
export const deviceAuthRegister = (data: m.deviceAuthRegisterReq) => {
    return request({
        url: device_url + "auth/register",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}
// 设备认证注册（自动生成签名）
export const deviceAuthRegisterWithSign = (data: {
    productID: string
    deviceName: string
    productSecret: string
    nonce?: number
    timestamp?: number
    self?: boolean
    hideLoading?: boolean
    hideToast?: boolean
}) => {
    const { nonce, timestamp, signature } = generateDeviceAuthSignature({
        productID: data.productID,
        deviceName: data.deviceName,
        productSecret: data.productSecret,
        nonce: data.nonce,
        timestamp: data.timestamp
    })
    return deviceAuthRegister({
        productID: data.productID,
        deviceName: data.deviceName,
        nonce,
        timestamp,
        signature,
        self: data.self,
        hideLoading: data.hideLoading,
        hideToast: data.hideToast
    } as any)
}

// 解析设备认证注册返回数据（解密 payload）
export function parseDeviceAuthRegisterPayload(resp: any, productSecret: string) {
    const payloadB64 = resp?.data?.payload
    const payload = payloadB64 ? decryptDeviceAuthPayload(payloadB64, productSecret) : null
    return {
        code: resp?.code,
        msg: resp?.msg,
        len: resp?.data?.len,
        payload
    }
}

// 设备认证登录
export const deviceAuthLogin = (data: m.DeviceLogin) => {
    return request({
        url: device_url + "auth/login",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}

// 设备操作认证（ACL）
export const deviceAuthAccess = (data: m.DeviceAuthAccessReq) => {
    return request({
        url: device_url + "auth/access",
        method: "POST",
        body: data,
        hideLoading: true,
    });
}
