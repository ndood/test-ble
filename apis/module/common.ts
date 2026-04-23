// ==========================================================================
// 日期：2024-01-27 18:34:20
// 路径: /apis/module/common.ts
// 作者：liukaiming
// desc:common接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
import upload from "@/utils/upload";
//导入输入字段定义
import type * as m from "./common.m";
//前缀url
const common_url : string = "/api/v1/system/common/";
const area_url : string = "/api/v1/system/area/";
const ops_url : string = "/api/v1/system/ops/"
const user_url : string = "/api/v1/system/user/"
const project_url : string = "/api/v1/system/project/"
const data_url : string = "/api/v1/system/data/"
const self_url : string = "/api/v1/system/user/self/"
const tenant_url : string = "/api/v1/system/tenant/"
const upgrade_url : string = "/api/v1/things/ota/firmware/"
const project2_url : string = "/api/v1/system/data/project/"
//上传图片
export const uploadFile = (data : m.uploadFileReq) => {
	return upload({
		url: common_url + "upload-file",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};

//获取天气情况
export const getWather = (data : m.getWatherReq) => {
	return request({
		url: common_url + "weather/read",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};

//获取项目区域
export const getProduct = (data : m.getProductReq) => {
	return request({
		url: area_url + "info/index",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}


//获取项目区域
export const getProductDetail = (data : m.getProductDetailReq) => {
	return request({
		url: area_url + "info/read",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}



//更新项目区域
export const updateProduct = (data : m.updateProductReq) => {
	return request({
		url: area_url + "info/update",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}




// 申请用户区域权限
export const applyUserCreate = (data : m.applyUserCreateReq) => {
	return request({
		url: user_url + "self/area/apply/create",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}
// 获取用户消息列表
export const getUserMessageList = (data : m.getUserMessageListReq) => {
	return request({
		url: user_url + "self/message/index",
		method: "POST",
		body: data,
		hideLoading: true,
	});
}

// 批量已读用户消息
export const userMessageMultiIsRead = (data : m.userMessageMultiIsReadReq) => {
	return request({
		url: user_url + "self/message/multi-is-read",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}

//获取用户未读消息统计
export const userMessageStatistics = () => {
	return request({
		url: user_url + "self/message/statistics",
		method: "POST",
		body: {},
		hideLoading: true,
	});
}

//创建帮助与反馈
export const feedbackCreate = (data : m.feedbackCreateReq) => {
	return request({
		url: ops_url + "feedback/create",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

//创建设备工单
export const createWorkOrder = (data : m.createWorkOrderReq) => {
	return request({
		url: ops_url + "work-order/create",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//获取维护工单列表
export const workOrderList = (data : m.workOrderListReq) => {
	return request({
		url: ops_url + "work-order/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}

// 获取用户列表(搜索)
export const searchUserList = (data : m.searchUserListReq) => {
	return request({
		url: user_url + "info/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}

//更新用户信息
export const updateUserInfo = (data : m.updateUserReq) => {
	return request({
		url: self_url + "update",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}




//新增区域
export const createArea = (data : m.createProductReq) => {
	return request({
		url: area_url + "info/create",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}


//删除区域
export const deleteArea = (data : m.createProductReq) => {
	return request({
		url: area_url + "info/delete",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
		hideToast: true
	});
}



//新增项目
export const createFamily = (data : m.FamilyReq) => {
	return request({
		url: project_url + "info/create",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}


//删除自己的项目
export const delSelfFamily = (data : m.delFamilyReq) => {
	return request({
		url: project_url + "info/delete",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}


//更新项目
export const updateFamily = (data : m.FamilyReq) => {
	return request({
		url: project_url + "info/update",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}


//获取项目列表
export const getFamily = (data : m.FamilyReq) => {
	return request({
		url: project_url + "info/index",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

//退出别人的项目列表
export const backOtherFamily = (data : m.FamilyReq) => {
	return request({
		url: project2_url + "delete",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

// 固件升级确认接口已废弃，统一使用 otaUpgrade(startUpdate=true)



//创建二维码
export const createQrCode = (data : m.createQrCodeReq) => {
	return request({
		url: common_url + "qr-code/read",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//创建授权项目权限
export const addFamilyMember = (data : m.familyMemberReq) => {
	return request({
		url: data_url + "project/create",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}

//获取授权项目权限
export const getFamilyMember = (data : m.familyMemberInfoReq) => {
	return request({
		url: data_url + "project/index",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}


//删除授权项目权限
export const deleteFamilyMember = (data : m.familyMemberInfoReq) => {
	return request({
		url: data_url + "project/delete",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}




//精确搜索用户
export const preciseSearchUser = (data : m.searchUserReq) => {
	return request({
		url: self_url + "user/search",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
		hideToast: true
	});
}

//更新项目配置
export const updateProjectConfig = (data : m.updateProjectConfigReq) => {
	return request({
		url: project_url + "profile/update",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

//获取项目配置
export const getProjectConfig = (data : m.updateProjectConfigReq) => {
	return request({
		url: project_url + "profile/read",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

//获取区域配置
export const getAreaConfig = (data : m.updateProjectConfigReq) => {
	return request({
		url: area_url + "profile/update",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}

//获取协议详情
export const getAgreement = (data : m.getAgreementReq) => {
	return request({
		url: tenant_url + "agreement/read",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	})
}
