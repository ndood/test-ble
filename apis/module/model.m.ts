
export interface getProfileListReq {
    codes: string[];
    device?: DeviceCore;
    [property: string]: any;
}
export interface updateProfileReq{
    code: string;
    device?: DeviceCore;
    areaID ?: string;
    /**
     * json格式字符串
     */
    params: string;
    self ?: boolean;

    [property: string]: any;
}
export interface getProfileReq {
    code: string;
    device?: DeviceCore;
    withProjects ?: boolean;
    self ?: boolean;
    areaID ?: string;
    [property: string]: any;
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

export interface deleteProfileReq{
    code: string;
    device?: DeviceCore;
    [property: string]: any;
}