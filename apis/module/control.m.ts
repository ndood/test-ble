export interface deviceSumReq {
	code ?: string,

	argFunc ?: string,

	aggregations ?: [{

		argFunc ?: string,

		column ?: string,

	}],
	columns ?: string,

	groupBy ?: string,

	filter ?: {
		areas ?: string
	},

	self ?: boolean
}


export interface multiDeviceSendReq {
  /**
     * 项目区域id,传了优先从项目区域中获取设备列表
     */
    areaID?: string;
    /**
     * 根据区域路径控制设备
     */
    areaIDPath?: string;
    /**
     * 属性数据, JSON格式字符串, 注意字段需要在物模型属性里定义
     */
    data: string;
    /**
     * 设备名列表
     */
    deviceNames?: string[];
    /**
     * 如果是不同的产品,则传这个字段,上面两个参数填了优先使用
     */
    devices?: DeviceCore[];
    /**
     * 分组ID,传了会从分组下获取设备
     */
    groupID?: string;
    /**
     * 是否异步操作 异步情况通过获取接口来获取
     */
    isAsync?: boolean;
    /**
     * 产品id
     */
    productID?: string;
    /**
     * 设备影子控制 0:自动,当设备不在线的时候设置设备影子,设备在线时直接下发给设备 1:只实时下发,不在线报错 2:如果有设备影子只修改影子,没有的也不下发
     */
    shadowControl?: number;
    /**
     * 同步超时时间(单位:秒,不填默认3秒)
     */
    syncTimeout?: number;
    [property: string]: any;
}



export interface getTicketsReq {
	/**
	 * 工单类型
	 */
	type ?: string;

	page ?: {
		page ?: number,
		size ?: number,
	};
}

export interface getDealerReq {
	withChildren ?: boolean,
	id ?: number,
	withAdmin ?: boolean
}


export interface deviceDataReq {
	new ?: DeviceCore;
	old ?: DeviceCore;
	/**
	 * 设备配置-profile,schemaAlias:profile
	 */
	withTarget ?: string[];

	[property : string] : any;
}


/**
 * DeviceCore
 */
export interface DeviceCore {
	/**
	 * 设备名称
	 */
	deviceName : string;
	/**
	 * 产品ID
	 */
	productID : string;
	productName ?: string;

	[property : string] : any;
}


export interface applyDealerReq {
	parentDistributorID ?: number;
	phone ?: string;
	bankName ?: string;
	bankAccount ?: string;
	company ?: {
		name ?: string;
		legalName ?: string;
		code ?: string;
		address ?: string;
	},
	self ?: boolean
}

export interface updateDealerReq {
	id ?: number;
	status ?: number;
	children ?: []
}


export interface dealerInfoReq {
	distributorID ?: number,
	self ?: boolean
}


export interface goodReq {
	page ?: {
		page ?: number,
		size ?: number,
	},
	device ?: {
		productID ?: string,
		productName ?: string,
		deviceName ?: string
	},
	id ?: number

	self ?: boolean

}

export interface createGoodReq {
	goodID ?: number;
	device ?: {
		productID ?: string,
		deviceName ?: string
	}

	code ?: string
}


export interface getGoodListReq {

	withGood ?: boolean;

	withDevice ?: boolean;

	status ?: number;
}


export interface getGoodListDetailReq {

	id ?: number;

	self ?: boolean

}


export interface distributiondeviceReq {
	page ?: {
		page ?: number,
		size ?: number
	},
	distributorID ?: number,
	withChildren ?: number,  //1,同时获取下级的设备列表 2,只获取下级的设备列表
	productID ?: string,
	deviceName ?: string,
	deviceAlias ?: string,
	rssi ?: {
		cmpType ?: string,
		value ?: string
	},
	deviceTypes ?: [number],
	isOnline ?: number,
	productCategoryID ?: number,
	versions ?: [string],
	withOwner ?: boolean,
	productIDs : [string]
}


export interface distributionDeviceOrderReq {
	page ?: {
		page ?: number,
		size ?: number
	},
	withDevice ?: boolean,
	withGood ?: boolean,
	withUser ?: boolean,
	withDistributor ?: boolean,
	status ?: number,
	deviceName ?: string,
	orderNum ?: string,
	distributorID ?: number,
	withChildren ?: boolean
}

export interface distributionDeviceSaleReq {
	deviceName ?: string;
	/**
	 * 经销商id
	 */
	distributorID ?: number;
	page ?: {
		page ?: number,
		size ?: number
	};
	/**
	 * 分佣状态
	 */
	status ?: number;
	/**
	 * 同时获取下级的设备列表
	 */
	withChildren ?: boolean;
	/**
	 * 同时返回商品信息
	 */
	withGood ?: boolean;

	[property : string] : any;
}


export interface delGoodReq {
	id ?: number
}


export interface bindDistributionDeviceDeviceReq {

	distributorID ?: number,

	deviceName ?: string,

	productID ?: string

}


export interface getGoodReq {
	distributorID ?: number,
	page ?: {
		page ?: number,
		size ?: number,
	},

	deviceSet ?: {
		type ?: string,
		amount ?: string,
		unit ?: string
	},

	salePrice ?: number,

	originalPrice ?: number,

	limitNum ?: number,

	status ?: number,

	parentStatus ?: number
}


export interface updateGoodReq {
	id ?: number,
	name ?: string,
	type ?: string,
	subType ?: string,
	setType ?: string,
	sort ?: number,
	tags ?: [string],
	salePrice ?: number,
	originalPrice ?: number,
	costPrice ?: number,
	tradePrice ?: number,
	deviceSet ?: {
		type ?: string,
		amount : number,
		unit : string
	},
	isTimeLimit ?: number,
	timeLimitStart ?: number,
	timeLimitEnd ?: number,
	isJoinDistribution ?: number,
	limitNum ?: number,
	status ?: number,
	scopeType ?: string,
	scopeApplyIDs ?: [string]
}


export interface resetDateReq {
	productID ?: string,
	productName ?: string,
	deviceName ?: string
}


/**
 * StaticsticsInfoIndexReq
 */
export interface staticsticsInfoIndexReq {
	finds : StaticsticsInfoReadReq[];

	[property : string] : any;
}

/**
 * StaticsticsInfoReadReq
 */
export interface StaticsticsInfoReadReq {
	aggregations ?: Aggregation[];
	code : string;
	columns ?: string;
	filter ?: { [key : string] : any };
	groupBy ?: string;
	page ?: PageInfo;

	[property : string] : any;
}

/**
 * Aggregation
 */
export interface Aggregation {
	argFunc ?: string;
	column ?: string;

	[property : string] : any;
}

/**
 * PageInfo
 */
export interface PageInfo {
	/**
	 * 排序
	 */
	orders ?: OrderBy[];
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
 * OrderBy
 */
export interface OrderBy {
	/**
	 * 排序的字段名
	 */
	field ?: string;
	/**
	 * 排序方式：0 从小到大, 1 从大到小
	 */
	sort ?: number;

	[property : string] : any;
}

export interface getDealerLogReq {
	/**
	 * 设备名
	 */
	deviceName ?: string;
	page ?: PageInfo;
	/**
	 * 产品id
	 */
	productID ?: string;
	/**
	 * 在线状态
	 */
	status ?: number;
	/**
	 * 时间的结束(毫秒时间戳)
	 */
	timeEnd ?: string;
	/**
	 * 获取时间的开始(毫秒时间戳)
	 */
	timeStart ?: string;

	[property : string] : any;
}


export interface getDealerEventLogReq {
	  /**
	     * 获取的具体标识符的数据 如果不指定则获取所有属性数据,一个属性一条,如果没有获取到的不会返回值
	     */
	    dataID?: string;
	    /**
	     * 设备名(不填获取产品下所有设备)
	     */
	    deviceName?: string;
	    page?: PageInfo;
	    /**
	     * 产品id 获取产品id下的所有设备信息
	     */
	    productID?: string;
	    /**
	     * 时间的结束
	     */
	    timeEnd?: string;
	    /**
	     * 获取时间的开始
	     */
	    timeStart?: string;
	    /**
	     * 类型 事件类型: 信息:info  告警alert  故障:fault
	     */
	    types?: string[];
	    [property: string]: any;
}


export interface getDealerOperateLogReq {
	 actions?: string[];
	    /**
	     * 只有管理员有权限
	     */
	    areaID?: number;
	    /**
	     * 只有管理员有权限
	     */
	    areaIDPath?: string;
	    /**
	     * 只有管理员有权限
	     */
	    areaIDs?: number[];
	    /**
	     * 模糊查询
	     */
	    dataID?: string;
	    /**
	     * 精确查询
	     */
	    dataIDs?: string[];
	    /**
	     * 设备名
	     */
	    deviceName?: string;
	    page?: PageInfo;
	    /**
	     * 只有管理员有权限
	     */
	    productCategoryID?: number;
	    /**
	     * 产品id
	     */
	    productID?: string;
	    /**
	     * 只有管理员有权限
	     */
	    projectID?: number;
	    /**
	     * 请求结果状态,200为成功
	     */
	    resultCode?: number;
	    /**
	     * 时间的结束(毫秒时间戳)
	     */
	    timeEnd?: string;
	    /**
	     * 获取时间的开始(毫秒时间戳)
	     */
	    timeStart?: string;
	    userID?: string;
	    /**
	     * 同时返回用户信息
	     */
	    withUser?: boolean;
	    [property: string]: any;
}


export interface getDistrubitionDeviceDetailReq {
	/**
	 * 设备名称 读写
	 */
	deviceName : string;
	/**
	 * 产品id 为空时获取所有产品
	 */
	productID ?: string;
	/**
	 * 同时获取拥有人的信息
	 */
	withOwner ?: boolean;
	withProfiles ?: string[];
	
	/**
	 * 如果不为nil,如果为空,获取设备所有最新属性 如果传了属性列表,则会返回属性列表
	 */
	withProperties ?: string[];

	[property : string] : any;
}

export interface otaDistributionDeviceReq {
	deviceName ?: string;
	productID ?: string;

	[property : string] : any;
}


export interface restartDistributionDeviceReq {
	/**
	 * 属性数据, JSON格式字符串, 注意字段需要在物模型属性里定义
	 */
	data : string;
	/**
	 * 设备名
	 */
	deviceName : string;
	/**
	 * 是否异步操作 异步情况通过获取接口来获取
	 */
	isAsync ?: boolean;
	/**
	 * 产品id
	 */
	productID : string;
	/**
	 * 设备影子控制 0:自动,当设备不在线的时候设置设备影子,设备在线时直接下发给设备 1:只实时下发,不在线报错 2:如果有设备影子只修改影子,没有的也不下发 3:只修改云端的值
	 * 4:只修改云端的值并记录操作日志
	 */
	shadowControl ?: number;
	/**
	 * 同步超时时间(单位:秒,不填默认3秒)
	 */
	syncTimeout ?: number;

	[property : string] : any;
}