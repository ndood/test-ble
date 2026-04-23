export interface getDeviceProductReq {
    /**
     * 过滤设备类型:1:设备,2:网关,3:子设备
     */
    deviceType?: number;
    page?: Page;
    /**
     * 过滤产品id列表
     */
    productIDs?: string[];
    /**
     * 过滤产品名称
     */
    productName?: string;
    /**
     * key tag过滤查询，非模糊查询 为tag的名,value为tag对应的值
     */
    tags?: Tag[];
    /**
     * 同时返回品类内容
     */
    withCategory?: boolean;
    /**
     * 同时返回协议内容
     */
    withProtocol?: boolean;

    [property: string]: any;

    /**
     * 过滤产品类型
     */
    productCategoryID?: number;

    /**
     *产品ID
     */
    productID?: string;

    self?: boolean;

    expTime?: ExpTime

}



export interface getDeviceCategoryProductReq {
    /**
     * 过滤名称
     */
    name?: null | string;
    page?: Page;

    [property: string]: any;
}

export interface Page {
    /**
     * 页码
     */
    page: number;
    /**
     * 每页大小
     */
    size: number;

    orders?: orders[];


    [property: string]: any;
}


export interface orders {
    filed?: string

    sort?: number

}

export interface ExpTime {
    cmpTYpe?: string,
    value?: string
}


export interface getDeviceReq {
    /**
     * 区域IDs
     */
    areaIDs?: string[];
    /**
     * 过滤条件:模糊查询 设备别名
     */
    deviceAlias?: string;
    /**
     * 过滤条件:模糊查询 设备名，过滤条件:模糊查询 设备名
     */
    deviceName?: string;
    /**
     * 在线状态过滤，1: 在线 2:不在线
     */
    isOnline?: number | null;
    /**
     * 是否获取分享设备，1:是
     */
    isShared?: number;
    /**
     * 过滤分享的设备，1:同时获取分享的设备2.只获取分享的设备
     */
    withShared?: number;

    page?: Page;
    /**
     * 设备定位,默认百度坐标系，用于获取以该点为中心，Range范围内的设备列表，与Range连用
     */
    position?: Position;
    /**
     * 产品品类id过滤
     */
    productCategoryID?: number;
    /**
     * 产品id ，为空时获取所有产品
     */
    productID?: string;
    /**
     * 项目IDs
     */
    projectIDs?: string[];
    /**
     * 过滤条件:距离坐标点固定范围内的设备 单位：米
     */
    range?: number;
    /**
     * key tag过滤查询，非模糊查询 为tag的名,value为tag对应的值
     */
    tags?: Tag[];
    /**
     * 获取设备最新属性，如果不为nil,如果为空,获取设备所有最新属性 如果传了属性列表,则会返回属性列表
     */
    withProperties?: string[];

    isOnlyCore ?: boolean;

    withCollect?: number;

    [property: string]: any;

    withOwner?: boolean;

    deviceNames?: string[];
    // 自定义字段
    self?: boolean,

    notAreaID?: string,

    hideToast?: boolean


}

export interface getDeviceDetailReq {
    deviceName: string;
    /**
     * 产品id ，为空时获取所有产品
     */
    productID: string;

    hideLoading : boolean;

    /**
     * 获取设备最新属性，如果不为nil,如果为空,获取设备所有最新属性 如果传了属性列表,则会返回属性列表
     */
    withProperties?: string[] | null;

    withArea : boolean ;


    [property: string]: any;

    self?: boolean
}

/**
 * 设备定位,默认百度坐标系，用于获取以该点为中心，Range范围内的设备列表，与Range连用
 */
export interface Position {
    /**
     * 维度
     */
    latitude?: number;
    /**
     * 经度
     */
    longitude?: number;

    [property: string]: any;
}

/**
 * 非模糊查询 为tag的名,value为tag对应的值
 */
export interface Tag {
    key: string;
    value: string;

    [property: string]: any;
}

export interface multiPropertySendReq {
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



export interface propertySendReq {
    /**
     * 属性数据，JSON格式字符串, 注意字段需要在物模型属性里定义
     */
    data: string;
    /**
     * 设备名
     */
    deviceName: string;
    /**
     * 是否异步操作，异步情况通过获取接口来获取
     */
    isAsync?: boolean;
    /**
     * 产品id
     */
    productID: string;

    self?: boolean;

    hideLoading ?: boolean;

    hideToast ?: boolean;

    syncTimeout ?: number;
    /**
     * 设备影子控制，0:自动(正常下发，修改云端，并计入日志),当设备不在线的时候设置设备影子,设备在线时直接下发给设备 1:只实时下发,不在线报错 2:如果有设备影子只修改影子,没有的也不下发 3.只修改云端不下发设备(不计入日志) 4.代设备上报信息(计入日志)
     */
    shadowControl?: number;

    [property: string]: any;
}

export interface propertyControlReadReq {
    /**
     * 产品id
     */
    productID: string;
    /**
     * 设备名
     */
    deviceName: string;
    /**
     * 消息 token（调用 property-control-send 返回的 msgToken）
     */
    msgToken: string;

    self?: boolean;

    hideLoading?: boolean;

    hideToast?: boolean;

    [property: string]: any;
}





export interface deviceUpdateReq {
    /**
     * 详细地址
     */
    address?: string;
    /**
     * 项目区域id
     */
    areaID?: string;
    /**
     * 设备证书
     */
    cert?: string;
    /**
     * 创建时间
     */
    createdTime?: string;
    /**
     * 设备别名
     */
    deviceAlias?: string;
    /**
     * 设备名称，不可修改
     */
    deviceName: string;
    /**
     * 激活时间
     */
    firstLogin?: string;
    /**
     * 模组硬件型号
     */
    hardInfo?: string;
    /**
     * SIM卡卡号
     */
    iccid?: string;
    /**
     * IMEI信息
     */
    imei?: string;
    /**
     * 在线状态，1离线 2在线 只读
     */
    isOnline?: number;
    /**
     * 最后上线时间
     */
    lastLogin?: string;
    /**
     * 日志级别，1)关闭 2)错误 3)告警 4)信息 5)调试
     */
    logLevel?: number;
    /**
     * MAC信息
     */
    mac?: string;
    /**
     * 移动运营商，1)移动 2)联通 3)电信 4)广电
     */
    mobileOperator?: number;
    /**
     * 手机号
     */
    phone?: string;
    /**
     * 设备定位
     */
    position?: Position;
    /**
     * 产品id，不可修改
     */
    productID: string;
    /**
     * 项目id
     */
    projectID?: string;
    /**
     * 设备秘钥
     */
    secret?: string;
    /**
     * 模组软件版本
     */
    softInfo?: string;
    tags?: Tag[];
    /**
     * 所属用户id
     */
    userID?: string;
    /**
     * 固件版本
     */
    version?: string;

    self?: boolean;

    hideToast ?: boolean;
    /**
     * 获取的属性列表,如果不传withProperty,则不会返回，key是属性id,value是{"value:"xxx","timestamp":123}的结构体,时间戳是毫秒时间戳
     */
    withProperties?: { [key: string]: any };

    [property: string]: any;
}

export interface deviceDeleteReq {
    /**
     * 设备名称，不可修改
     */
    deviceName: string;
    /**
     * 产品id，不可修改
     */
    productID: string;

    [property: string]: any;
}

export interface deviceSchemaReq {
    /**
     * 功能分类: 1:普通功能 2:系统功能
     */
    funcGroup?: number;
    /**
     * 过滤标识符列表
     */
    identifiers?: string[] | null;
    /**
     * 是否支持场景联动控制
     */
    isCanSceneLinkage?: number;
    /**
     * 标识符名字过滤
     */
    name?: string;
    page?: Page;
    productID: string;
    /**
     * 过滤条件: 物模型标签 ，1:自定义 2:可选 3:必选
     */
    tag?: number | null;
    /**
     * 物模型类型，1:property属性 2:event事件 3:action行为
     */
    type?: number | null;
    /**
     * 用户权限操作: 1:r(只读) 3:rw(可读可写)
     */
    userPerm?: number;
    [property: string]: any;
}

export interface deviceSendLogReq {
    actions: string[];
    /**
     * 区域id
     */
    areaIDs: string[];
    /**
     * 设备名称
     */
    deviceName: string;
    page?: Page;
    /**
     * 产品id
     */
    productID: string;
    /**
     * 项目id
     */
    projectID: string;
    /**
     * 请求结果
     */
    resultCode?: number;
    /**
     * 时间的结束
     */
    timeEnd?: string;
    /**
     * 获取时间的开始
     */
    timeStart?: string;
    /**
     * 用户id
     */
    userID: string;

    withUser : boolean;

    [property: string]: any;
}

export interface deviceStatusLogReq {
    /**
     * 区域id
     */
    areaIDs?: string[];
    /**
     * 设备名称
     */
    deviceName?: string;
    page?: Page;
    /**
     * 产品id
     */
    productID?: string;
    /**
     * 项目id
     */
    projectID?: string;
    status?: number;
    /**
     * 时间的结束
     */
    timeEnd?: string;
    /**
     * 获取时间的开始
     */
    timeStart?: string;

    [property: string]: any;
}

export interface deviceEventLogReq {
    /**
     * 获取的具体标识符的数据
     */
    dataID: string;
    /**
     * 设备名，不填获取产品下所有设备
     */
    deviceNames: string[];
    page?: Page;
    /**
     * 产品id
     */
    productID: string;
    /**
     * 时间的结束
     */
    timeEnd: string;
    /**
     * 获取时间的开始
     */
    timeStart: string;

    /**
     * 事件类型，信息:info  告警alert  故障:fault
     */
    types?: string[] | null;

    [property: string]: any;
}

export interface devicePropertyLogReq {
    productID: string;
    deviceName: string;
    dataID: string;
    /**
     * 毫秒级时间戳字符串
     */
    timeStart?: string;
    /**
     * 毫秒级时间戳字符串
     */
    timeEnd?: string;
    /**
     * 分页参数
     */
    page?: Page;
    self?: boolean;
    hideLoading?: boolean;

    [property: string]: any;
}

export interface devicePropertyLogMultiReq {
    /**
     * 批量查询请求体
     */
    reqs: devicePropertyLogReq[];
    self?: boolean;
    hideLoading?: boolean;

    [property: string]: any;
}

export interface devicePropertyLogItem {
    timestamp: string;
    deviceName: string;
    dataID: string;
    value: string; // JSON 字符串
    tenantCode: string;
    projectID: string;
    areaID: string;

    [property: string]: any;
}

export interface devicePropertyLogListData {
    list: devicePropertyLogItem[];
    page: number;
    pageSize: number;
    total: number;

    [property: string]: any;
}

export interface devicePropertyLogRes {
    code: number;
    msg: string;
    data: devicePropertyLogListData;

    [property: string]: any;
}

export interface bindDeviceReq {
    /**
     * 区域id
     */
    areaID?: string;
    device: DeviceCore;

    hideLoading ?: boolean;

    /**
     * 协议code
     */
    protocolCode?: string;

    // 自定义字段
    self?: boolean,

}

/**
 * 设备主要字段
 */
export interface DeviceCore {
    /**
     * 设备名
     */
    deviceName: string;
    /**
     * 产品id
     */
    productID: string;

    [property: string]: any;
}

export interface unbindDeviceReq {
    deviceName: string;
    productID: string;
    self?: boolean
}

export interface transferDeviceReq {
    devices: [
        {
            deviceName: string,
            productID: string,
            productName: string
        }
    ];
    /**
     * 是否清除数据:1是 2否
     */
    isCleanData: string;
    projectID?: string;
    /**
     * 转让给: 1: 某个人 2: 自己的某个项目
     */
    transferTo: number;
    /**
     * 协议code
     */
    userID?: string;

    self?: boolean;

    srcProjectID ?: string;

    areaID ?: string
}

export interface checkDeviceBindReq {
    device?: DeviceCore;
    [property: string]: any;
}

export interface getDeviceProtocolReq {
    page?: {
        page?: number,
        size?: number
    },
}

export interface getProductCategoryReq {
    id?: number
}


export interface invokeDeviceBehaviorReq {
    /**
     * 产品数据模板中行为功能的标识符，由开发者自行根据设备的应用场景定义
     */
    actionID: string;
    /**
     * 设备名
     */
    deviceName: string;
    /**
     * 输入参数
     */
    inputParams: string;
    /**
     * 是否异步操作 异步情况通过获取接口来获取
     */
    isAsync?: boolean;
    option?: SendOption;
    /**
     * 产品id
     */
    productID: string;
    [property: string]: any;
}

export interface SendOption {
    /**
     * 请求超时,超时后会进行重试
     */
    requestTimeout?: number;
    /**
     * 重试间隔
     */
    retryInterval?: number;
    /**
     * 超时失败时间
     */
    timeoutToFail?: number;
    [property: string]: any;
}

export interface getDeviceSchemaDetailReq{
    /**
     * 获取的具体标识符的数据，如果不指定则获取所有属性数据
     */
    dataIDs: string[];
    /**
     * 设备名
     */
    deviceName: string;
    /**
     * 产品id
     */
    productID: string;
    [property: string]: any;
}


export interface  bindTokenStatusReq{
    token?:string
}


export  interface  wifiBleBindInfoReq {
    areaID?: string;
    device: DeviceCore;
    /**
     * 配网token,中绑定需要
     */
    token?: string;
    [property: string]: any;
}

export interface deviceAuthRegisterReq {
    /**
     * 产品ID
     */
    productID: string;
    /**
     * 设备名称
     */
    deviceName: string;
    /**
     * 随机数
     */
    nonce: number;
    /**
     * 秒级时间戳
     */
    timestamp: number;
    /**
     * 签名信息
     */
    signature: string;

    [property: string]: any;
}

// 设备 OTA 升级请求体
export interface otaUpgradeReq {
    /**
     * 产品ID
     */
    productID: string;
    /**
     * 设备名称
     */
    deviceName: string;
    /**
     * 当前设备版本（用于服务端判断是否需要升级）
     */
    version: string;
    /**
     * 是否立即开始升级（false 表示仅查询/准备阶段）
     */
    startUpdate?: boolean;
    [property: string]: any;
}

// 设备 OTA 升级返回结构（简化）
export interface OtaFirmwareFile {
    size?: number;
    name?: string;
    fileUrl: string;
    fileMd5?: string;
    signature?: string;
    [property: string]: any;
}

export interface OtaFirmwareInfo {
    version?: string;
    name?: string;
    desc?: string;
    isDiff?: number;
    signMethod?: string; // e.g. "MD5"
    extra?: string;
    files?: OtaFirmwareFile[];
    [property: string]: any;
}

export interface otaUpgradeResp {
    code: number;
    msg?: string;
    data?: {
        firmware?: OtaFirmwareInfo;
        [property: string]: any;
    };
    [property: string]: any;
}

/**
 * DeviceAuthLoginReq
 */
export interface DeviceLogin {
    /**
     * 客户端证书 base64后传过来
     */
    certificate?: string;
    /**
     * clientID
     */
    clientID: string;
    /**
     * 访问的ip地址
     */
    ip: string;
    /**
     * 密码
     */
    password?: string;
    /**
     * 用户名
     */
    username: string;

    [property: string]: any;
}

export interface DeviceAuthAccessReq {
    username: string;
    topic: string;
    clientID: string;
    access: string;
    ip: string;

    [property: string]: any;
}
