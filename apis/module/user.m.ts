/**
 * 进行数据分页（不传默认2000相当于全部）
 */
export interface Page {
	page : number;
	size : number;
	[property : string] : any;
}

export interface UserDeviceReq {
	/**
	 * 1:读权限,只能读,不能写 4:管理权限,可以修改别人的权限
	 */
	devices : DeviceCore[];

	self ?: boolean,

	[property : string] : any;
}

/**
 * 设备主要字段
 */
export interface DeviceCore {
	/**
	 * 设备名
	 */
	deviceName : string;
	/**
	 * 产品id
	 */
	productID : string;
	[property : string] : any;
}


export interface deviceShareListReq {
	device ?: DeviceCore;
	page ?: Page;
}

export interface deviceShareDetailReq {
	device ?: DeviceCore;
	id ?: number;
	self ?: boolean
}

export interface createDeviceShareReq {
	/**
	 * 操作权限，hubLog:设备消息记录,ota:ota升级权限,deviceTiming:设备定时
	 */
	accessPerm ?: string[];
	device ?: DeviceCore;
	/**
	 * 物模型权限,只需要填写需要授权并授权的物模型id
	 */
	schemaPerm ?: string[];
	/**
	 * 分享的对象
	 */
	userID ?: string;

	/**
	 * 1:全部授权 2:部分授权
	 */
	authType ?: number;

	/**
	 * 过期时间
	 */
	expTime ?: string;

	self ?: boolean
}

export interface updateDeviceShareReq {
	/**
	 * 操作权限，hubLog:设备消息记录,ota:ota升级权限,deviceTiming:设备定时
	 */
	accessPerm ?: string[];
	id ?: number;
	/**
	 * 物模型权限,只需要填写需要授权并授权的物模型id
	 */
	schemaPerm ?: string[];
}

export interface deleteDeviceShareReq {
	id ?: number;
	self ?: boolean
}
export interface multiDeleteDeviceShareReq {
	ids ?: [number],
	projectID ?: string
}

export interface userReq {
	userID ?: string;
	withRoles ?: boolean

}

export interface userOrederListReq {
	page ?: PageInfo;
	/**
	 * 支付状态
	 */
	status : number;
	timeRange ?: TimeRange;
	/**
	 * 同时获取设备信息(如果有的话)
	 */
	withDevice : boolean;
	/**
	 * 同时返回商品信息
	 */
	withGood : boolean;
	[property : string] : any;
}


/**
 * PageInfo
 */
export interface PageInfo {
	/**
	 * 页码
	 */
	page ?: number;
	/**
	 * 每页大小
	 */
	size ?: number;
	[property : string] : any;
}

/**
 * TimeRange
 */
export interface TimeRange {
	/**
	 * 结束时间 unix时间戳
	 */
	end ?: number;
	/**
	 * 开始时间 unix时间戳
	 */
	start ?: number;
	[property : string] : any;
}


export interface multiShareDeviceReq {
	/**
	  * 系统功能权限 2:读写权限 3读权限
	  */
	accessPerm ?: { [key : string] : any };
	/**
	 * 授权类型:1:全部授权 2:部分授权
	 */
	authType ?: number;
	createdTime ?: number;
	/**
	 * 批量设备信息
	 */
	devices ?: DeviceCore[];
	/**
	 * 到期时间
	 */
	expTime ?: number;
	/**
	 * 普通功能权限 2:读写权限 3读权限
	 */
	schemaPerm ?: { [key : string] : any };
	[property : string] : any;
}
export interface multiShareDeviceListReq {
	shareToken ?: string;
	[property : string] : any;
}
export interface acceptMultiShareDeviceReq {
	shareToken ?: string;
	devices ?: DeviceCore[];
	[property : string] : any;
}

export  interface  bindUserReq {
	/**
	 * 手机号注册时填写手机号 email填写邮箱
	 */
	account?: string;
	/**
	 * 验证码    微信登录填code 账号密码登录时填写密码
	 */
	code?: string;
	/**
	 * 验证码编号 微信登录填state
	 */
	codeID?: string;
	/**
	 * 验证方式:phone手机号注册 wxOpen 微信开放平台登录 wxIn 微信内 wxMiniP 微信小程序
	 */
	type: Type;
	[property: string]: any;
}
