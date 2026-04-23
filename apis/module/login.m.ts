// ==========================================================================
// 日期：2024-01-17 18:34:20
// 路径: /apis/module/login.m.ts
// 作者：liukaiming
// desc:login接口入值参数说明
// company:福建合创网络科技有限公司
// ==========================================================================
export interface userLoginReq {
  /**
   * 登录账号，登录账号(支持用户名,邮箱,手机号登录) 账号密码登录时需要填写
   */
  account?: string;
  /**
   * 验证码    微信登录填code 登录类型为img时必输
   */
  code?: string;
  /**
   * 验证码编号 微信登录填state 登录类型为img时必输
   */
  codeID?: string;
  /**
   * 验证类型 sms 短信验证码 img 图形验证码加账号密码登录 wxopen 微信开放平台登录 wxin 微信内登录 wxminip 微信小程序
   */
  loginType: string;
  /**
   * 密码，建议md5转换 密码登录时需要填写 注意：md5转换的密码固定使用是32位小写方式的md5转换结果
   */
  password?: string;
  /**
   * 账号密码登录时需要填写.0,无密码 1，明文 2，md5加密
   */
  pwdType?: number;
  [property: string]: any;
}

export interface userRegisterReq {
  /**
   * 账号，手机号注册时填写手机号 账号密码注册时填写userName
   */
  account: string;
  /**
   * 验证码，微信登录填code 账号密码登录时填写密码
   */
  code?: string;
  /**
   * 验证码编号，微信登录填state
   */
  codeID?: string;
  info: userInfo;
  /**
   * 密码
   */
  password?: string;
  /**
   * 注册方式，phone手机号注册 email邮箱注册 wxOpen 微信开放平台登录 wxIn 微信内登录 wxMiniP 微信小程序 pwd 账号密码注册 dingApp 钉钉应用
   */
  regType: string;
  [property: string]: any;
}

export interface userInfo {
  /**
   * 查询的时候如果指定则会返回
   */
  areas?: projectArea[] | null;
  /**
   * 用户所在城市
   */
  city?: string;
  /**
   * 用户所在国家
   */
  country?: string;
  /**
   * 邮箱
   */
  email?: string;
  /**
   * 用户头像
   */
  headImg?: string;
  isAllData?: number;
  /**
   * 是否更新头像,1为true
   */
  isUpdateHeadImg?: number;
  /**
   * 用户的语言，简体中文为zh_CN
   */
  language?: string;
  /**
   * 用户名昵称
   */
  nickName?: string;
  /**
   * 登录密码
   */
  password?: string;
  /**
   * 手机号
   */
  phone?: string;
  /**
   * 用户所在省份
   */
  province?: string;
  /**
   * 默认角色，用户默认选用的角色
   */
  role?: number;
  /**
   * 查询的时候如果指定则会返回
   */
  roles?: roleInfo[] | null;
  /**
   * 用户的性别，值为1时是男性，值为2时是女性，值为0时是未知
   */
  sex?: number;
  /**
   * 用户资料标签，按需扩展（例如：gender、nation、birthday 等）
   */
  tags?: { [key: string]: any };
  /**
   * 用户公开资料标签（例如：nation、birthday 等）
   */
  pubTags?: { [key: string]: any };
  /**
   * 用户名
   */
  userName?: string;
  [property: string]: any;
}

/**
 * 项目区域信息，项目区域信息表
 */
export interface projectArea {
  /**
   * 项目区域id(雪花id)
   */
  areaID: string;
  /**
   * 项目区域名称
   */
  areaName: string;
  createdTime?: Date;
  deletedTime?: Date;
  /**
   * 项目区域备注
   */
  desc?: string;
  /**
   * 上级项目区域id(雪花id)
   */
  parentAreaID: string;
  /**
   * 项目区域定位(默认百度坐标系BD09)
   */
  position?: { [key: string]: any };
  /**
   * 所属项目id(雪花id)
   */
  projectID: string;
  updatedTime?: Date;
  [property: string]: any;
}

/**
 * 角色信息
 */
export interface roleInfo {
  /**
   * 创建时间
   */
  createdTime: number;
  desc: string;
  id: number;
  name: string;
  [property: string]: any;
}

export interface captchaReq {
  /**
   * 短信验证时填写手机号,邮箱验证时填写邮箱
   */
  account?: string;
  /**
   * 验证码，微信邮箱验证登录填code
   */
  code: string;
  /**
   * 验证码编号，微信邮箱验证登录填state
   */
  codeID: string;
  /**
   * 验证方式，短信验证,图片验证码,邮箱验证 phone|image|email
   */
  type: string;
  /**
   * 用途，login|register|changePwd|forgetPwd
   */
  use: string;
  [property: string]: any;
}

export interface userForgetPwdReq {
  /**
   * 账号，手机号注册时填写手机号 账号密码注册时填写userName
   */
  account: string;
  /**
   * 验证码，微信登录填code 账号密码登录时填写密码
   */
  code?: string;
  /**
   * 验证码编号，微信登录填state
   */
  codeID?: string;
  /**
   * 密码
   */
  password?: string;
  /**
   * 验证方式，phone手机号注册 email邮箱注册 wxOpen 微信开放平台登录 wxIn 微信内登录 wxMiniP 微信小程序 pwd 账号密码注册
   */
  type: string;
  [property: string]: any;
}

export interface userChangePwdReq {
  /**
   * 验证码
   */
  code?: string;
  /**
   * 验证码编号
   */
  codeID?: string;
  /**
   * 密码
   */
  password?: string;
  /**
   * 验证方式，phone手机号注册 email邮箱注册
   */
  type: string;
  [property: string]: any;
}
export interface userReadReq {
  userID: string;
  /**
   * 同时返回所有区域信息
   */
  withAreas?: boolean;
  /**
   * 同时返回所有角色信息
   */
  withRoles?: boolean;
}

export interface Page {
  page: number;
  size: number;
  [property: string]: any;
}
export interface userProjectsReq {
  /**
   * 当前查询页数
   */
  pageNo?: number;
  page?: Page;
  /**
   * 项目类型，场景类为110
   */
  projectType?: number;
  /**
   * 用户id
   */
  userID: string;
  [property: string]: any;
}

export interface userUpdateReq {
  /**
   * 用户所在城市
   */
  city?: string;
  /**
   * 用户所在国家
   */
  country?: string;
  /**
   * 邮箱
   */
  email?: string;
  /**
   * 用户头像存储路径
   */
  headImg?: string;
  isAllData?: number;
  /**
   * 是否更新头像
   */
  isUpdateHeadImg?: boolean;
  /**
   * 用户的语言，简体中文为zh_CN
   */
  language?: string;
  /**
   * 用户名昵称
   */
  nickName?: string;
  /**
   * 登录密码
   */
  password?: string;
  /**
   * 手机号
   */
  phone?: string;
  /**
   * 用户所在省份
   */
  province?: string;
  /**
   * 默认角色，用户默认选用的角色
   */
  role?: number;
  /**
   * 用户的性别，值为1时是男性，值为2时是女性，值为0时是未知
   */
  sex?: number;
  /**
   * 用户资料标签，按需扩展（例如：gender、nation、birthday 等）
   */
  tags?: { [key: string]: any };
  /**
   * 用户公开资料标签（例如：nation、birthday 等）
   */
  pubTags?: { [key: string]: any };
  /**
   * 用户名
   */
  userName?: string;
  [property: string]: any;
}

export interface tencentCloudUserLoginReq {

}
