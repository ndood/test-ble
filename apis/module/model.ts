// ==========================================================================
// 日期：2024-04-16 09:53:18
// 路径: /apis/module/model.ts
// 作者：liukaiming
// desc:物模型部分接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./model.m";
//前缀url
const device_url: string = "/api/v1/things/device/";
const user_url:string="/api/v1/system/user/self/"
const area_url:string=" /api/v1/system/area/"

//获取设备配置列表
export const getDeviceProfileList=(data: m.getProfileListReq)=>{
    return getProfileList(device_url,data)
}
//获取用户配置列表
export const getUserProfileList=(data: m.getProfileListReq)=>{
    return getProfileList(user_url,data)
}

//更新设备配置
export const updateDeviceProfile=(data: m.updateProfileReq)=>{
    return updateProfile(device_url,data)
}
//更新用户配置
export const updateUserProfile=(data: m.updateProfileReq)=>{
    return updateProfile(user_url,data)
}
//获取设备配置
export const getDeviceProfile=(data: m.getProfileReq)=>{
    return getProfile(device_url,data)
}

//获取用户配置
export const getUserProfile=(data: m.getProfileReq)=>{
    return getProfile(user_url,data)
}
//删除设备配置
export const deleteDeviceProfile=(data: m.deleteProfileReq)=>{
    return deleteProfile(device_url,data)
}
//删除用户配置
export const deleteUserProfile=(data: m.deleteProfileReq)=>{
    return deleteProfile(user_url,data)
}

//获取区域配置
export const getAreaProfiles=(data: m.getProfileReq)=>{
    return getAreaProfile(area_url,data)
}

//更新区域配置
export const updateAreaProfiles=(data: m.updateProfileReq)=>{
    return updateAreaProfile(area_url,data)
}



//获取配置列表
const getProfileList = (url:string, data: m.getProfileListReq) => {
    return request({
        url: url + "profile/index",
        method: "POST",
        body: data,
        hideLoading: false,
    });
};

//更新配置
const updateProfile = (url:string,data: m.updateProfileReq) => {
    return request({
        url: url + "profile/update",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: true,
    });
};

//获取配置
const getProfile = (url:string,data: m.getProfileReq) => {
    return request({
        url: url + "profile/read",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: true,
    });
};

//删除配置
const deleteProfile = (url:string,data: m.deleteProfileReq) => {
    return request({
        url: url + "profile/delete",
        method: "POST",
        body: data,
        hideLoading: false,
    });
}


//获取区域配置
const getAreaProfile = (url:string,data: m.getProfileReq) => {
    return request({
        url: url + "profile/read",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}


//更新区域配置
const updateAreaProfile = (url:string,data: m.updateProfileReq) => {
    return request({
        url: url + "profile/update",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}