// H5端开发和生产环境协议
let protocalDev: string = "ws://";
let protocalProd: string = "ws://";

// 条件编译，微信端和移动端使用wxs协议
// #ifdef MP-WEIXIN || APP-PLUS
protocalDev = "ws://";
protocalProd = "ws://";
// #endif

const version: string = "1.0.0";

//需要永久保存的Vuex参数  "paymentConfig" 通知 "products"  "configData" 控制台批量测试数据
const savaData: Array<string> = [
  "ithingsToken",
  "ithingsUserRole",
  // 已移除："ithingsAppCode"，统一从 extConfig 读取
  "userInfo",
  "ithingsProjectId",
  "ithingsProject",
  "userList",
  "collectList",
  "areaList",
  "areaActive",
  "scene",
  "versionUpdate",
  "timingIndex",
  "wifiInfo",
  "isCheckBleAuth",
  "projects",
  "userProfileInfo",
  "aggregate",
  "itControl",
  "isFindDevice",
  "productList",
  "configData",
  "accountInfo"
];

const CONFIG: any = {
  // 开发环境配置
  development: {
    savaData: savaData,
    officialWebUrl: "http://core.jihuozao.cn:7777",
    baseUrl: "http://core.jihuozao.cn:7777", // http://139.159.188.223:7777
    wsServer: protocalDev + "core.jihuozao.cn:7777/api/v1/system/common/websocket/connect",
    staticUrl: "http://core.jihuozao.cn:7777", //图片地址
    uploadUrl: "http://core.jihuozao.cn:7777", //上传图片地址
    txWsUrl: protocalDev + "new.cloud.tencent.com/iotstudio_v2_weapp_1",
    version
  },

  // 生产环境配置
  production: {
    savaData: savaData,
    officialWebUrl: "http://core.jihuozao.cn:7777",
    baseUrl: "http://core.jihuozao.cn:7777",
    wsServer: protocalProd + "core.jihuozao.cn:7777/api/v1/system/common/websocket/connect",
    staticUrl: "http://core.jihuozao.cn:7777",
    uploadUrl: "http://core.jihuozao.cn:7777",
    txWsUrl: protocalProd + "new.cloud.tencent.com/iotstudio_v2_weapp_1",
    version
  }
};

export default CONFIG[
  process.env.NODE_ENV ? process.env.NODE_ENV : "development"
];

// 全局调试开关（生产环境自动移除日志）
// 使用方法：if (__DEV__) console.log(...)
// DCE（死代码消除）会在打包时移除 if (__DEV__) 内的代码
export const __DEV__ = process.env.NODE_ENV !== 'production';
