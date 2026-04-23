// ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /store/index.ts
// 作者：liukaiming
// desc:Vuex store 封装
// company:福建合创网络科技有限公司
// ==========================================================================
import projectConfig from '@/config/env.config';
// 导入颜色主题包
import themes from "@/config/themes";
import { createStore } from 'vuex';

interface obj {
	[key:string]:any
}

// 需要永久存储，且下次APP启动需要取出的，在state中的变量名
const saveStateKeys = projectConfig.savaData;

// 保存变量到本地存储中
const saveMingData = function (key:string, value:any) {
	// 判断变量名是否在需要存储的数组中
	if (saveStateKeys.indexOf(key) != -1) {
		// 获取本地存储的lifeData对象，将变量添加到对象中
		let tmp = uni.getStorageSync('mingData');
		// 第一次打开APP，不存在mingData变量，故放一个{}空对象
		tmp = tmp ? tmp : {};
		tmp[key] = value;
		// 执行这一步后，所有需要存储的变量，都挂载在本地的mingData对象中
		uni.setStorageSync('mingData', tmp);
	}
}
//从本地缓存中删除变量
const deleteMingData = function (key:string) {
	// 判断变量名是否在需要存储的数组中
	if (saveStateKeys.indexOf(key) != -1) {
		// 获取本地存储的lifeData对象，将变量添加到对象中
		let tmp = uni.getStorageSync('mingData');
		// 第一次打开APP，不存在mingData变量，故放一个{}空对象
		tmp = tmp ? tmp : {};
		delete tmp[key]
		// 执行这一步后，所有需要存储的变量，都挂载在本地的mingData对象中
		uni.setStorageSync('mingData', tmp);
	}
}
const data:Array<string>=projectConfig.savaData
let states:obj={}

data.map(item=>{
	states[item]=""
})

// 进行对象合并
states={...themes,...states}

const store = createStore({
	state: states,
	mutations: {
		// 切换主题
		$updateTheme(state:obj, { theme, message = 'success' }) {
			if (state.scheme.includes(theme)) {
				state.theme = theme
				message &&
				uni.showToast({
					title: message,
					icon: 'none'
				})
			} else {
				console.warn(new Error('no this themes'))
			}
		},
		$uStore (state:any, payload:any) {
			// 判断是否多层级调用，state中为对象存在的情况，诸如user.info.score = 1
			const nameArr:Array<string> = payload.name.split('.');
			let saveKey = '';
			const len = nameArr.length;
			if (len >= 2) {
				let obj = state[nameArr[0]];
				for (let i = 1; i < len - 1; i++) {
					obj = obj[nameArr[i]];
				}
				obj[nameArr[len - 1]] = payload.value;
				saveKey = nameArr[0];
			} else {
				// 单层级变量，在state就是一个普通变量的情况
				state[payload.name] = payload.value;
				saveKey = payload.name;
			}
			// 保存变量到本地，见顶部函数定义
			saveMingData(saveKey, state[saveKey])
		},
		$delete (state:any,key:string){
			delete state[key]
			deleteMingData(key)
		},
		$clearAll (state:any) {
			Object.keys(state).map(key=>{
				if(key!=="theme"&&key!=="scheme"&&key!=="sky-blue"&&key!=="fresher-powder"&&key!=="rich-gold"){
					delete state[key]
				}
			})
			uni.clearStorage()
		}

	},
	actions: {

	},
	modules: {

	},
})

// 从缓存中取得相同的key进行覆盖操作
const mingData = uni.getStorageSync('mingData') || {};
for (const key in mingData) {
	if (store.state.hasOwnProperty(key)) {
		store.commit('$uStore', {
			name: key,
			value: mingData[key]
		})
	}
}

export default store;