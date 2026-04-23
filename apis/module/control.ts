import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./control.m";


//设备数量
const statistics_url : string = "/api/v1/data/staticstics/"
const workOrder_url : string = "/api/v1/system/ops/";
const dealer_url : string = "/api/v1/sale/distributor/"
const good_url : string = "/api/v1/sale/good/info/"
const creatgood_url : string = "/api/v1/sale/order/"
const device_url : string = "/api/v1/sale/distributor/device/"


//支付状态 1:支付中 2:支付成功 3:支付关闭
export const getDeviceLineSum = (data : m.deviceSumReq) => {
	return request({
		url: statistics_url + "info/read",
		method: "POST",
		body: data,
		hideLoading: true,
		self: data.self,
	});
}

//经销商发送指令
export const multiDeviceSend = (data : m.multiDeviceSendReq) => {
	return request({
		url: device_url + "interact/property-control-multi-send",
		method: "POST",
		body: data,
		hideLoading: true,
		self: data.self,
	});
}





//客户端获取经销商信息详情
export const getDealerInfo = (data : m.dealerInfoReq) => {
	return request({
		url: dealer_url + "info/client/read",
		method: "POST",
		body: data,
		hideLoading: false,
		self: data.self,
	});
}


//获取C端统计设备
export const getCDeviceLineSum = (data : m.deviceSumReq) => {
	return request({
		url: statistics_url + "info/read",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: true,
	});
}



//获取维护工单列表
export const getTicketList = (data : m.getTicketsReq) => {
	return request({
		url: workOrder_url + "work-order/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};



//迁移设备数据
export const migrateDeviceData = (data : m.deviceDataReq) => {
	return request({
		url: dealer_url + "device/move",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};



//获取经销商列表
export const getDealerList = (data : m.getDealerReq) => {
	return request({
		url: dealer_url + "info/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};


//获取经销商详情
export const getDealerListDetail = (data : m.getDealerReq) => {
	return request({
		url: dealer_url + "info/read",
		method: "POST",
		body: data,
		hideLoading: true,
	});
};



//申请成为经销商
export const beDealerInfo = (data : m.applyDealerReq) => {
	return request({
		url: dealer_url + "apply/create",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
};

//获取申请经销商列表
export const getDealerInfoList = (data : m.getDealerReq) => {
	return request({
		url: dealer_url + "apply/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};


//更新经销商列表
export const updateDealerInfo = (data : m.updateDealerReq) => {
	return request({
		url: dealer_url + "info/update",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//更新申请经销商列表
export const updateDealerInfoList = (data : m.updateDealerReq) => {
	return request({
		url: dealer_url + "apply/update",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};


//获取C端套餐列表
export const getGoodList = (data : m.goodReq) => {
	return request({
		url: good_url + "client/index",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
};


//获取管理端套餐列表
export const getGoodListManage = (data : m.goodReq) => {
	return request({
		url: good_url + "index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};

//获取套餐详情
export const getGoodListDetail = (data : m.goodReq) => {
	return request({
		url: good_url + "read",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};


//创建管理端商品
export const createGoodList = (data : m.updateGoodReq) => {
	return request({
		url: good_url + "create",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};




//更新管理端套餐信息
export const updateGoodListDetail = (data : m.updateGoodReq) => {
	return request({
		url: good_url + "update",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};

//更新经销商套餐信息
export const updateDistributionGoodListDetail = (data : m.updateGoodReq) => {
	return request({
		url: dealer_url + "good/update",
		method: "POST",
		body: data,
		hideLoading: false,
	});
};


//重置日期
export const resetDate = (data : m.resetDateReq) => {
	return request({
		url: dealer_url + "device/reset",
		method: "POST",
		body: data,
		hideLoading: true,
	});
}


export const createGoodOrder = (data : m.createGoodReq) => {
	return request({
		url: creatgood_url + "info/create",
		method: "POST",
		body: data,
		hideLoading: true,
	});
}


//获取订单列表
export const getGoodOrderList = (data : m.getGoodListReq) => {
	return request({
		url: creatgood_url + "info/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//获取批量设备统计
export const batchDeviceStatistics = (data : m.staticsticsInfoIndexReq) => {
	return request({
		url: statistics_url + "info/index",
		method: "POST",
		body: data,
		self: false,
		hideLoading: true,
	});
}




//获取订单详情
export const getGoodOrderDetail = (data : m.getGoodListDetailReq) => {
	return request({
		url: creatgood_url + "info/read",
		method: "POST",
		body: data,
		self: data.self ? data.self : false,
		hideLoading: false,
	});
}



//获取经销商设备列表
export const getDistributionDeviceList = (data : m.distributiondeviceReq) => {
	return request({
		url: dealer_url + "device/index",
		method: "POST",
		body: data,
		hideLoading: false,

	});
}

//获取经销商下面的订单列表
export const getDistributionDeviceOrderList = (data : m.distributionDeviceOrderReq) => {
	return request({
		url: dealer_url + "order/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//获取经销商销售流水
export const getDistributionSaleList = (data : m.distributionDeviceSaleReq) => {
	return request({
		url: dealer_url + "water/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}



//管理员删除商品
export const delGood = (data : m.delGoodReq) => {
	return request({
		url: good_url + "delete",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}



//扫码绑定分销商设备列表
export const bindDistributionDevice = (data : m.bindDistributionDeviceDeviceReq) => {
	return request({
		url: dealer_url + "device/create",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//解绑分销商设备列表
export const unBindDistributionDevice = (data : m.bindDistributionDeviceDeviceReq) => {
	return request({
		url: dealer_url + "device/delete",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//获取经销商套餐列表
export const getPackageList = (data : m.getGoodReq) => {
	return request({
		url: dealer_url + "good/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//经销商查看设备日志
export const getDealerStatusLog = (data : m.getDealerLogReq) => {
	return request({
		url: dealer_url + "device/msg/status-log/index",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//经销商获取事件日志
export const getDealerEventLog = (data : m.getDealerEventLogReq) => {
	return request({
		url: dealer_url + "device/msg/event-log/index",
		method: "POST",
		body: data,
		hideLoading: true,
		self: data.self,
	});
}

//经销商获取操作日志
export const getDealerOperateLog = (data : m.getDealerOperateLogReq) => {
	return request({
		url: dealer_url + "device/msg/send-log/index",
		method: "POST",
		body: data,
		hideLoading: true,
		self: data.self,
	});
}


//获取经销商设备详情
export const getDistributionDeviceDetail = (data : m.getDistrubitionDeviceDetailReq) => {
	return request({
		url: dealer_url + "device/read",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}


//经销商管理员OTA设备
export const otaDistributionDevice = (data : m.otaDistributionDeviceReq) => {
	return request({
		url: dealer_url + "device/ota/confirm",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}



//经销商管理员重启设备
export const restartDistributionDevice = (data : m.restartDistributionDeviceReq) => {
	return request({
		url: dealer_url + "device/interact/property-control-send",
		method: "POST",
		body: data,
		hideLoading: false,
	});
}