//获取场景列表(入参)
export interface getSceneListReq {
    /**
     * 所属区域
     */
    areaID?: number;
    /**
     * 场景名模糊查询
     */
    name?: string;
    page?: Page;
    /**
     * 状态，1启用 2禁用
     */
    state?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 触发类型，auto: 自动触发 manual:手动触发
     */

    self ?: boolean;

    triggerType?: string;
    [property: string]: any;
}

//分页参数
export interface Page {
    /**
     * 页码
     */
    page: number;
    /**
     * 每页大小
     */
    size: number;
    [property: string]: any;
}

// 获取场景详情(入参)
export interface getSceneDetailReq {
    id: number;

    self ?: boolean;

    [property: string]: any;
}

// 创建场景信息(入参)
export interface addSceneReq {
    /**
     * 描述
     */
    desc?: string;
    headImg?: string;
    /**
     * 只有这个参数为true的时候才会更新图片,传参为图片的file path
     */
    isUpdateHeadImg?: boolean;
    /**
     * 场景名称
     */
    name?: string;
    /**
     * 状态，1启用 2禁用
     */
    status?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 满足条件时执行的动作
     */
    then?: string;
    /**
     * 触发器
     */
    trigger?: string;
    /**
     * 触发条件列表
     */
    when?: string;

    self ?: boolean ;

    [property: string]: any;
}

// 修改场景信息(入参)
export interface updateSceneReq {
    /**
     * 所属区域
     */
    areaIDs?: string[];
    /**
     * 描述
     */
    desc?: string;
    headImg?: string;
    id?: number;
    /**
     * 只有这个参数为true的时候才会更新图片,传参为图片的file path
     */
    isUpdateHeadImg?: boolean;
    /**
     * 场景名称
     */
    name?: string;
    /**
     * 状态，1启用 2禁用
     */
    status?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 满足条件时执行的动作
     */
    then?: string;
    /**
     * 触发器
     */
    trigger?: string;
    /**
     * 触发条件列表
     */
    when?: string;

    self ?: boolean;

    [property: string]: any;
}

// 删除场景信息(入参)
export interface deleteSceneReq {
    id: number;

    self ?: boolean;

    [property: string]: any;
}

// 手动触发场景(入参)
export interface sceneTriggerReq{
    /**
     * 场景联动id
     */
    id: number;

    self ?: boolean;

    [property: string]: any;
}

//获取设备定时列表(入参)
export interface getDeviceTimeListReq {
    /**
     * 所属区域
     */
    areaID?: number;
    /**
     * 场景名模糊查询
     */
    name?: string;
    page?: Page;
    /**
     * 状态，1启用 2禁用
     */
    state?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 触发类型，auto: 自动触发 manual:手动触发
     */
    triggerType?: string;

    self ?: boolean;

    [property: string]: any;
}

//获取设备定时详情(入参)
export interface getDeviceTimeDetailReq {
    id: number;

    self ?: boolean;

    [property: string]: any;
}

//添加设备定时信息(入参)
export interface addDeviceTimeReq{
    /**
     * 描述
     */
    desc?: string;
    headImg?: string;
    /**
     * 只有这个参数为true的时候才会更新图片,传参为图片的file path
     */
    isUpdateHeadImg?: boolean;
    /**
     * 场景名称
     */
    name?: string;
    /**
     * 状态，1启用 2禁用
     */
    status?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 满足条件时执行的动作
     */
    then?: string;
    /**
     * 触发器
     */
    trigger?: string;
    /**
     * 触发条件列表
     */
    when?: string;
    [property: string]: any;
}

//修改设备定时信息(入参)
export interface updateDeviceTimeReq{
    /**
     * 所属区域
     */
    areaIDs?: string[];
    /**
     * 描述
     */
    desc?: string;
    headImg?: string;
    id?: number;
    /**
     * 只有这个参数为true的时候才会更新图片,传参为图片的file path
     */
    isUpdateHeadImg?: boolean;
    /**
     * 场景名称
     */
    name?: string;
    /**
     * 状态，1启用 2禁用
     */
    status?: number;
    /**
     * 标签，admin: 管理员 normal: 普通
     */
    tag?: string;
    /**
     * 满足条件时执行的动作
     */
    then?: string;
    /**
     * 触发器
     */
    trigger?: string;
    /**
     * 触发条件列表
     */
    when?: string;
    [property: string]: any;
}

//删除设备定时信息(入参)
export interface deleteDeviceTimeReq {
    id: number;
    [property: string]: any;
}