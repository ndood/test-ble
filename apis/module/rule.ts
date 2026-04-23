// ==========================================================================
// 日期：2024-02-18 18:33:18
// 路径: /apis/module/rule.ts
// 作者：liukaiming
// desc:设备规则接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./rule.m";
//前缀url
const scene_url: string = "/api/v1/things/rule/scene/";
const device_time: string = "api/v1/things/rule/device-timer/"

//获取场景列表
export const getSceneList = (data: m.getSceneListReq) => {
    return request({
        url: scene_url + "info/index",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
};

// 获取场景详情
export const getSceneDetail=(data: m.getSceneDetailReq)=>{
    return request({
        url: scene_url + "info/read",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}


// 添加场景信息
export const addScene=(data: m.addSceneReq)=>{
    return request({
        url: scene_url + "info/create",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}


// 更新场景信息
export const updateScene=(data: m.updateSceneReq)=>{
    return request({
        url: scene_url + "info/update",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}

//删除场景信息
export const deleteScene=(data: m.deleteSceneReq)=>{
    return request({
        url: scene_url + "info/delete",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}

// 手动触发场景
export const sceneTrigger=(data: m.sceneTriggerReq)=>{
    return request({
        url: scene_url + "info/manually-trigger",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}


//获取设备定时列表
export const getDeviceTimeList = (data: m.getDeviceTimeListReq) => {
    return request({
        url: device_time + "info/index",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
};

// 获取设备定时详情
export const getDeviceTimeDetail=(data: m.getDeviceTimeDetailReq)=>{
    return request({
        url: device_time + "info/read",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: false,
    });
}

// 创建设备定时信息
export const addDeviceTime=(data: m.addDeviceTimeReq)=>{
    return request({
        url: device_time + "info/create",
        method: "POST",
        body: data,
        hideLoading: false,
    });
}

// 更新设备定时信息
export const updateDeviceTime=(data: m.updateDeviceTimeReq)=>{
    return request({
        url: device_time + "info/update",
        method: "POST",
        body: data,
        hideLoading: false,
    });
}

//删除设备定时信息
export const deleteDeviceTime=(data: m.deleteDeviceTimeReq)=>{
    return request({
        url: device_time + "info/delete",
        method: "POST",
        body: data,
        hideLoading: false,
    });
}
