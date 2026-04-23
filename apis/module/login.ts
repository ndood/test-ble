// ==========================================================================
// 日期：2024-01-17 18:34:20
// 路径: /apis/module/login.ts
// 作者：liukaiming
// desc:login接口
// company:福建合创网络科技有限公司
// ==========================================================================
import request from "@/utils/request";
//导入输入字段定义
import type * as m from "./login.m";
//前缀url
const url: string = "/api/v1/system/user/";
const sys_url:string="/api/v1/system/project/"
//用户登录
export const userLogin = (data: m.userLoginReq) => {
  return request({
    url: url + "self/login",
    method: "POST",
    body: data,
    hideLoading: data.hideLoading ? data.hideLoading: false,
    hideToast: data.hideToast !== undefined ? data.hideToast : false,
  });
};

//用户注册
export const userRegister = (data: m.userRegisterReq) => {
  return request({
    url: url + "self/register",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};

//获取验证码
export const captcha = (data: m.captchaReq) => {
  return request({
    url: url + "self/captcha",
    method: "POST",
    body: data,
    // 避免遮挡错误提示的 toast，验证码拉取不显示 loading
    hideLoading: true,
    hideToast:true
  });
};
//用户忘记密码
export const userForgetPwd = (data: m.userForgetPwdReq) => {
  return request({
    url: url + "self/forget-pwd",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};
//用户修改密码
export const userChangePwd = (data: m.userChangePwdReq) => {
  return request({
    url: url + "self/change-pwd",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};

//用户获取自己的用户信息
export const userRead = (data: m.userReadReq) => {
  return request({
    url: url + "self/read",
    method: "POST",
    body: data,
    hideLoading: true,
  });
};
//用户获取自己的项目权限列表
export const userProjects = (data: m.userProjectsReq) => {
  return request({
    url: sys_url + "info/index",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};
//修改用户资料
export const userUpdate = (data: m.userUpdateReq) => {
  return request({
    url: url + "self/update",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};

//注销用户资料
export const userCancel = (data:any={}) => {
  return request({
    url: url + "self/cancel",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};

//腾讯云后台用户注册登录
export const tencentCloudUserLogin = (data: m.tencentCloudUserLoginReq) => {
  return request({
    url: url + "self/tencent-cloud-login",
    method: "POST",
    body: data,
    hideLoading: false,
  });
};