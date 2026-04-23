export interface uploadFileReq {
	//上传的文件
	file : any;
}
//获取天气入参声明
export interface getWatherReq {
	position : Position;
	[property : string] : any;
}

/**
 * position
 */
export interface Position {
	latitude : number;
	longitude : number;
	[property : string] : any;
}

//获取项目列表
export interface getProductReq {
	areaIDs ?: string[];
	page ?: PageInfo;
	/**
	 * 父级区域
	 */
	parentAreaID ?: string;
	projectID ?: string;

	self ?: boolean;

	[property : string] : any;
}

//获取区域详情
export interface getProductDetailReq {
	areaID ?: string;

	self ?: boolean
}


//更新项目区域信息
export interface updateProductReq {
	/**
	 * 项目区域id(雪花id)
	 */
	areaID ?: string;
	/**
	 * 区域图片
	 */
	areaImg ?: string;
	/**
	 * 项目区域名称
	 */
	areaName : string;
	/**
	 * 项目区域备注
	 */
	desc ?: string;
	/**
	 * 是否是叶子节点
	 */
	isLeaf ?: number;
	/**
	 * 是否更新区域图片
	 */
	isUpdateAreaImg ?: boolean;
	/**
	 * 上级项目区域id(雪花id)
	 */
	parentAreaID ?: string;
	/**
	 * 项目区域定位(默认百度坐标系BD09)
	 */
	position ?: { [key : string] : any };
	/**
	 * 所属项目id(雪花id)
	 */
	projectID ?: string;
	/**
	 * 用途，commonSpace:公共区域 other: 非公共区域
	 */
	useBy ?: string;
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


export interface applyUserCreateReq {
	/**
	 * 区域id
	 */
	areaID : string;
	/**
	 * 1:读权限,只能读,不能写 4:管理权限,可以修改别人的权限
	 */
	authType : number;
	[property : string] : any;
}

export interface feedbackCreateReq {
	/**
	 * 联系信息
	 */
	contactInformation : string;
	/**
	 * 问题描述
	 */
	issueDesc : string;
	/**
	 * 问题类型，设备问题:thingsDevice
	 * 智能场景:thingsScene
	 * 体验问题: experience
	 * 其他: other
	 */
	type : string;

	self ?: boolean;

	[property : string] : any;
}
export interface createWorkOrderReq {
	/**
	 * 项目区域id
	 */
	areaID ?: string;
	/**
	 * 问题描述
	 */
	issueDesc ?: string;
	/**
	 * 参数，json格式,key和value都是字符串类型
	 * "params": {
	 *     "productID": "xxx",
	 *     "deviceName": "xxx",
	 *     "userName": "xxx@qq.com",
	 *     "deviceAlias": "fff",
	 *     "areaNamePath": "3楼-前台-会议室"
	 *   },
	 */
	params ?: { [key : string] : any };
	/**
	 * 工单类型，deviceMaintenance:设备维修工单
	 */
	type ?: string;
	[property : string] : any;
}

export interface workOrderListReq {
	page ?: Page;
	status ?: number;
	/**
	 * 工单类型，deviceMaintenance:设备维修工单
	 */
	type : string;
	[property : string] : any;
}
export interface Page {
	/**
	 * 页码
	 */
	page : number;
	/**
	 * 每页大小
	 */
	size : number;
	[property : string] : any;
}

export interface getUserMessageListReq {
	/**
	 * 消息组，device  //设备通知
	 * system //系统通知
	 */
	group ?: string;
	/**
	 * 是否已读
	 */
	isRead ?: number;
	/**
	 * 消息编码
	 */
	notifyCode ?: string;
	page ?: Page;
	str1 ?: string;
	str2 ?: string;
	str3 ?: string;
	[property : string] : any;
}
export interface userMessageMultiIsReadReq {
	ids : number[];
	[property : string] : any;
}

export interface searchUserListReq {
	/**
	 * 按邮箱筛选
	 */
	email ?: string;
	/**
	 * 分页
	 */
	page : Page;
	/**
	 * 按手机号筛选
	 */
	phone ?: string;
	/**
	 * 按用户账号筛选
	 */
	userName ?: string;
	[property : string] : any;
}


export interface updateUserReq {
	/**
		* 用户所在城市
		*/
	city ?: string;
	/**
	 * 用户所在国家
	 */
	country ?: string;
	/**
	 * 创建时间
	 */
	createdTime ?: string;
	/**
	 * 部门ID列表
	 */
	deptIDs ?: string[];
	depts ?: DeptInfo[];
	/**
	 * 用户所拥有的设备数量统计
	 */
	deviceCount ?: number;
	/**
	 * 邮箱
	 */
	email ?: string;
	/**
	 * 用户头像
	 */
	headImg ?: string;
	/**
	 * 是否所有数据权限（1是，2否）
	 */
	isAllData ?: number;
	/**
	 * 用户头像
	 */
	isUpdateHeadImg ?: boolean;
	/**
	 * 用户的语言，简体中文为zh_CN
	 */
	language ?: string;
	/**
	 * 最后登录ip
	 */
	lastIP ?: string;
	messageNotRead ?: { [key : string] : any };
	/**
	 * 用户的昵称
	 */
	nickName ?: string;
	/**
	 * 登录密码
	 */
	password ?: string;
	/**
	 * 手机号
	 */
	phone ?: string;
	/**
	 * 项目列表
	 */
	projects ?: ProjectInfo[];
	/**
	 * 用户所在省份
	 */
	province ?: string;
	/**
	 * 注册ip
	 */
	regIP ?: string;
	/**
	 * 用户角色默认
	 */
	role ?: number;
	roles ?: RoleInfo[];
	/**
	 * 用户的性别，值为1时是男性，值为2时是女性，值为0时是未知
	 */
	sex ?: number;
	status ?: number;
	/**
	 * 标签对象
	 */
	tags ?: { [key : string] : any };
	tenant ?: TenantInfo;
	/**
	 * 用户id
	 */
	userID ?: string;
	/**
	 * 用户名(唯一)
	 */
	userName ?: string;
	[property : string] : any;
}

export interface DeptInfo {
    children?: DeptInfo[];
    /**
     * 描述
     */
    desc?: string;
    /**
     * 钉钉的部门ID
     */
    dingTalkID?: string;
    /**
     * 编号
     */
    id?: string;
    /**
     * 1-2-3-的格式记录顶级区域到当前id的路径
     */
    idPath?: string;
    /**
     * 部门名称
     */
    name?: string;
    parent?: DeptInfo;
    /**
     * 父节点
     */
    parentID?: string;
    /**
     * 排序标记
     */
    sort?: number;
    /**
     * 状态  1:启用,2:禁用
     */
    status?: number;
    /**
     * 只读,用户统计,包含下级部门的人数
     */
    userCount?: number;
    [property: string]: any;
}

/**
 * ProjectInfo
 */
export interface ProjectInfo {
    /**
     * 项目详细地址（读写）
     */
    address?: string;
    adminUser?: UserCore;
    /**
     * 管理员用户id（读写）
     */
    adminUserID?: string;
    /**
     * 报警状态(只读) （1正常 2提醒 3一般 4严重 5紧急 6超紧急）
     */
    alarmStatus?: number;
    /**
     * 建筑面积(单位平米)
     */
    area?: number;
    /**
     * 项目下的区域统计(只读)
     */
    areaCount?: number;
    areas?: AreaInfo[];
    /**
     * 创建时间（只读）
     */
    createdTime?: string;
    /**
     * 项目备注（读写）
     */
    desc?: string;
    /**
     * 项目下的设备统计(只读)
     */
    deviceCount?: number;
    /**
     * 项目下的设备在线统计(只读)
     */
    deviceOnlineCount?: number;
    /**
     * 是否是系统创建的,系统创建的只有管理员可以删除
     */
    isSysCreated?: number;
    isUpdateProjectImg?: boolean;
    position?: Point;
    /**
     * w.h/m2 每平方米功耗 建筑定额能耗 Power per square meter
     */
    ppsm?: number;
    /**
     * 项目id（只读）
     */
    projectID?: string;
    projectImg?: string;
    /**
     * 项目名称（读写）
     */
    projectName?: string;
    /**
     * 排序标记,默认为1
     */
    sort?: number;
    /**
     * 项目状态  1 正常，2-禁用，3-过期
     */
    status?: number;
    /**
     * 自定义标签
     */
    tags?: { [key: string]: any };
    /**
     * 项目类型
     */
    type?: string;
    /**
     * 项目下的用户统计(只读)
     */
    userCount?: number;
    [property: string]: any;
}

/**
 * UserCore
 */
export interface UserCore {
    /**
     * 创建时间
     */
    createdTime?: string;
    /**
     * 邮箱
     */
    email?: string;
    /**
     * 用户头像
     */
    headImg?: string;
    /**
     * 最后登录ip
     */
    lastIP?: string;
    /**
     * 用户的昵称
     */
    nickName?: string;
    /**
     * 手机号
     */
    phone?: string;
    /**
     * 注册ip
     */
    regIP?: string;
    /**
     * 标签对象
     */
    tags?: { [key: string]: any };
    /**
     * 用户id
     */
    userID?: string;
    /**
     * 用户名(唯一)
     */
    userName?: string;
    [property: string]: any;
}

/**
 * AreaInfo
 */
export interface AreaInfo {
    /**
     * 项目区域id（只读）
     */
    areaID?: string;
    /**
     * 项目区域ids（只读）
     */
    areaIDPath?: string;
    areaImg?: string;
    /**
     * 项目区域名称（读写）
     */
    areaName?: string;
    /**
     * （只读）
     */
    areaNamePath?: string;
    /**
     * 下级项目区域列表（只读）
     */
    children?: AreaInfo[];
    /**
     * 区域配置文件
     */
    configFile?: string;
    /**
     * 创建时间（只读）
     */
    createdTime?: string;
    /**
     * 项目区域备注（读写）
     */
    desc?: string;
    /**
     * 设备数量统计(只读)
     */
    deviceCount?: number;
    /**
     * 分组数量统计(只读)
     */
    groupCount?: number;
    /**
     * 是否是子节点（只读）
     */
    isLeaf?: number;
    /**
     * 是否是系统创建的,系统创建的只有管理员可以删除
     */
    isSysCreated?: number;
    isUpdateAreaImg?: boolean;
    isUpdateConfigFile?: boolean;
    /**
     * 下级的数量统计（只读）
     */
    lowerLevelCount?: number;
    /**
     * 上级项目区域id（只读）
     */
    parentAreaID?: string;
    position?: Point;
    /**
     * 项目id（只读）
     */
    projectID?: string;
    /**
     * 排序标记,默认为1
     */
    sort?: number;
    /**
     * 自定义标签
     */
    tags?: { [key: string]: any };
    /**
     * 用途: commonSpace default
     */
    useBy?: string;
    [property: string]: any;
}

/**
 * Point
 */
export interface Point {
    /**
     * 纬度
     */
    latitude: number;
    /**
     * 经度
     */
    longitude: number;
    [property: string]: any;
}

/**
 * RoleInfo
 */
export interface RoleInfo {
    /**
     * 角色编码
     */
    code?: string;
    /**
     * 创建时间
     */
    createdTime?: number;
    /**
     * 备注
     */
    desc?: string;
    /**
     * 编号
     */
    id?: number;
    /**
     * 角色名称
     */
    name?: string;
    /**
     * 角色状态
     */
    status?: number;
    [property: string]: any;
}

/**
 * TenantInfo
 */
export interface TenantInfo {
    adminRoleID?: number;
    adminUserID?: string;
    adminUserInfo?: UserCore;
    backgroundColour?: string;
    backgroundDesc?: string;
    backgroundImg?: string;
    /**
     * 应用编号
     */
    code: string;
    /**
     * 创建时间
     */
    createdTime?: string;
    defaultProject?: ProjectInfo;
    defaultProjectID?: number;
    /**
     * 备注
     */
    desc?: string;
    /**
     * 页尾
     */
    footer?: string;
    /**
     * 接口编号
     */
    id?: number;
    isUpdateBackgroundImg?: boolean;
    isUpdateLogoImg?: boolean;
    logoImg?: string;
    /**
     * 接口名称
     */
    name?: string;
    status?: number;
    title?: string;
    titleEn?: string;
    /**
     * 租户下的用户统计
     */
    userCount?: number;
    [property: string]: any;
}


export interface createProductReq {
	/**
	 * 区域图片
	 */
	areaImg ?: string;
	/**
	 * 项目区域名称
	 */
	areaName : string;
	/**
	 * 项目区域备注
	 */
	desc ?: string;
	/**
	 * 是否是叶子节点
	 */
	isLeaf ?: number;
	/**
	 * 是否更新区域图片
	 */
	isUpdateAreaImg ?: boolean;
	/**
	 * 上级项目区域id(雪花id)
	 */
	parentAreaID ?: string;
	/**
	 * 项目区域定位(默认百度坐标系BD09)
	 */
	position ?: { [key : string] : any };
	/**
	 * 所属项目id(雪花id)
	 */
	projectID ?: string;
	/**
	 * 用途，commonSpace:公共区域 other: 非公共区域
	 */
	useBy ?: string;

	self ?: boolean;


	[property : string] : any;

}


export interface createQrCodeReq {
	/**
	 * 要打开的小程序版本。正式版为 "release"，体验版为 "trial"，开发版为 "develop"。默认是正式版。
	 */
	envVersion ?: string;
	/**
	 * 默认是主页，页面 page，例如 pages/index/index，根路径前不要填加
	 * /，不能携带参数（参数请放在scene字段里），如果不填写这个字段，默认跳主页面。scancode_time为系统保留参数，不允许配置
	 */
	page ?: string;
	/**
	 * 最大32个可见字符，只支持数字，大小写英文以及部分特殊字符：!#$&'()*+,/:;=?@-._~，其它字符请自行编码为合法字符（因不支持%，中文无法使用 urlencode
	 * 处理，请使用其他编码方式）
	 */
	scene ?: string;
	[property : string] : any;
}


export interface FamilyReq {

	page ?: {
		page ?: number;
		size ?: number;
	}
	targetID ?: string;

	targetType ?: string;

	projectID ?: string;

	projectName ?: string;

	withTopAreas ?: boolean;

	self ?: boolean
}


export interface delFamilyReq {
	projectID ?: string;
	withAdminUser ?: boolean
  self ?: boolean
}

// 已弃用：固件升级确认请求体，统一改用 otaUpgradeReq(startUpdate=true)



export interface familyMemberReq {
	/**
	 * 1:管理权限,可以修改别人的权限,及读写权限 2:读写权限,可以读写该权限 3:读权限,只能读,不能修改
	 */
	authType ?: string;
	/**
	 * 项目id
	 */
	projectID ?: string;
	targetID ?: string;
	/**
	 * role 或者user
	 */
	targetType ?: string;
	[property : string] : any;

	self ?: boolean

}


export interface familyMemberInfoReq {
	/**
	 * 进行数据分页（不传默认2000相当于全部）
	 */
	page ?: {
		page ?: number;
		size ?: number;
	};
	self ?: boolean;
	/**
	 * 项目id
	 */
	projectID ?: string;
	targetID ?: string;
	/**
	 * 1:管理权限,可以修改别人的权限,及读写权限 2:读写权限,可以读写该权限 3:读权限,只能读,不能修改
	 */
	targetType ?: string;
	[property : string] : any;
}



export interface searchUserReq {

	account ?: string;

	self ?: boolean
}

export interface updateProjectConfigReq {
	code ?: string;

	params ?: string;

	[property : string] : any;
}


export interface interfaceAreaConfigReq {
	code ?: string;

	params ?: string;

	[property : string] : any;
}


export interface getAgreementReq {
	code ?: string;
	/**
	 * id
	 */
	id ?: number;
	self ?: boolean;
}
