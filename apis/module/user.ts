// ==========================================================================
// 日期：2024-01-17 18:34:20
// 路径: /apis/module/user.ts
// 作者：liukaiming
// desc:user接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./user.m";
//前缀url
const url: string = "/api/v1/things/user/";

const device_url : string = "/api/v1/things/user/device/";

const user_url : string = "/api/v1/system/user/"

const order_url : string = "/api/v1/sale/order/"


//获取用户收藏的设备
export const userDevice = (data={}) => {
  return request({
    url: device_url + "collect/index",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};
//用户批量收藏设备
export const userCollectDevice = (data:m.UserDeviceReq) => {
  return request({
    url: device_url + "collect/multi-create",
    method: "POST",
    body: data,
    self:data.self?data.self:false,
    hideLoading: true,
  });
};

//用户批量取消收藏设备
export const userUnCollectDevice = (data:m.UserDeviceReq) => {
  return request({
    url: device_url + "collect/multi-delete",
    method: "POST",
    body: data,
    self:data.self?data.self:false,
    hideLoading: true,
  });
};

// 获取用户设备分享列表
export const  deviceShareList=(data:m.deviceShareListReq)=>{
  return request({
    url: device_url + "share/index",
    method: "POST",
    body: data,
    hideLoading: false,
  });
}

// 获取用户设备分享详情
export const  deviceShareDetail=(data:m.deviceShareDetailReq)=>{
  return request({
    url: device_url + "share/read",
    method: "POST",
    body: data,
    self:data.self?data.self:false,
    hideLoading: true,
  });
}

// 分享用户设备
export const  createDeviceShare = (data:m.createDeviceShareReq)=>{
  return request({
    url: device_url + "share/create",
    method: "POST",
    body: data,
    self:data.self,
    hideLoading: false,
  });
}

// 更新用户设备分享权限
export const  updateDeviceShare=(data:m.updateDeviceShareReq)=>{
  return request({
    url: device_url + "share/update",
    method: "POST",
    body: data,
    hideLoading: false,
  });
}

// 删除用户设备分享
export const  deleteDeviceShare=(data:m.deleteDeviceShareReq)=>{
  return request({
    url: device_url + "share/delete",
    method: "POST",
    body: data,
    self:data.self?data.self:false,
    hideLoading: false,
  });
}

// 批量删除用户设备分享
export const  multiDeleteDeviceShare=(data:m.multiDeleteDeviceShareReq)=>{
  return request({
    url: device_url + "share/multi-delete",
    method: "POST",
    body: data,
    hideLoading: false,
  });
}


//获取用户信息
export const getUserInfo = (data:m.userReq) => {
  return request({
    url: user_url + "self/read",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};


//获取用户订单列表
export  const getUserOrederList = (data:m.userOrederListReq) => {
  return request({
    url: order_url + "info/index",
    method: "POST",
    body: data,
    self:data.self?data.self:false,
    hideLoading: false,
  });
};


//生成批量分享设备的二维码
export const getMultiShareDeviceQr = (data:m.multiShareDeviceReq)=>{
	return request({
	  url: device_url + "share/multi-create",
	  method: "POST",
	  body: data,
	  self:data.self?data.self:false,
	  hideLoading: true,
	});
}

//获取批量分享的设备列表
export const getMultiShareDeviceList = (data:m.multiShareDeviceListReq)=>{
	return request({
	  url: device_url + "share/multi-index",
	  method: "POST",
	  body: data,
	  self:data.self?data.self:false,
	  hideLoading: true,
	});
}

//接受批量分享设备
export const acceptMultiShareDevice = (data:m.acceptMultiShareDeviceReq) =>{
	return request({
	  url: device_url + "share/multi-accept",
	  method: "POST",
	  body: data,
	  self:data.self?data.self:false,
	  hideLoading: true,
	});
}


//邮箱 手机号码 绑定
export  const  bindUserMessage = (data:m.bindUserReq) =>{
    return request({
        url: user_url + "self/bind-account",
        method: "POST",
        body: data,
        self:data.self?data.self:false,
        hideLoading: true,
    });
}