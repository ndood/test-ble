/* eslint-disable */
 // ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /utils/validate.ts
// 作者：liukaiming
// desc:校验封装
// company:福建合创网络科技有限公司
// ==========================================================================
// 定义手机号校验函数
const validatePhoneNumber=(phone:string)=>{
    // 使用正则表达式进行校验
    const regExp = /^(13[0-9]|14[01456879]|15[0-35-9]|16[2567]|17[0-8]|18[0-9]|19[0-35-9])\d{8}$/;

    if (regExp.test(phone)) {
        return true; // 返回true表示手机号格式正确
    } else {
        return false; // 返回false表示手机号格式不正确
    }
}

//定义邮箱校验
const validateEmail=(email:string)=> {
    if (email) {
        const reg = RegExp(/^\w+([-+.]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/).test(email)
        if (reg) {
            return true;
        } else {
           return false;
        }
    }
}
//定义密码校验
const validatePassword=(ps:any) =>{
    let level:number=0
    if (ps.length < 8) {
       return 0
    }
    const num:any =new RegExp(`[0-9]{1}`) 
    const a_z:any= new RegExp(`[a-z]{1}`)
    const A_Z:any= new RegExp(`[A-Z]{1}`)
    const symbol:any= new RegExp(`[!@#~$%^&*()+|_]{1}`)
    num.test(ps)?level++:"";
    a_z.test(ps)?level++:"";
    A_Z.test(ps)?level++:"";
    symbol.test(ps)?level++:"";
    return level
}
/**
 * 输出方法
 */
export default {
    validatePhoneNumber,
    validateEmail,
    validatePassword
  };