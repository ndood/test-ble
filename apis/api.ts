// ==========================================================================
// 日期：2024-01-17 18:34:20
// 路径: /apis/api.ts
// 作者：liukaiming
// desc:api接口集合
// company:福建合创网络科技有限公司
// ==========================================================================
//登录部分接口
import * as login from './module/login';
//公共部分接口
import * as common from './module/common';
//用户部分接口
import * as user from './module/user';
//设备部分接口
import * as device from './module/device';
// 规则部分接口
import * as rule from './module/rule'
//物模型部分接口
import * as model from './module/model'
//控制端接口
import * as  control from './module/control'
// 定义接口导入
export default {
	...common,
	...login,
	...user,
	...device,
	...rule,
	...model,
	...control,
}
