// ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /store/umixin.ts
// 作者：liukaiming
// desc:miXin全局封装
// company:福建合创网络科技有限公司
// ==========================================================================
import goloalConfig from '@/config/env.config'
import api from "@/apis/api"
import tools from "@/utils/tools"
import store from "./index";


export default {
  methods: {
    //获取全局配置
    getGoloalConfig(){
      return goloalConfig;
    },
    //获取Api集合
    getApis(){
     return api;
    },
    //获取工具类集合
    getTool(){
      return tools;
    },
    //前往页面
    goToPage(page:string="",type:string="gate",delta:number=1){
      if(type=="gate"){
        uni.navigateTo({ url: page })
      }else if(type=="launch"){
        uni.reLaunch({ url: page })
      }else if(type=="redirect"){
        uni.redirectTo({ url: page })
      }else{
        uni.navigateBack({delta:delta})
      }
    },
	  //保存Vuex的值
    saveVuexData(name: string, value: any): void {
      store.commit("$uStore", {
        name,
        value,
      });
    },
    //获取Vuex的值
    getVuexData(key: string): any {
      const data = store.state[key];
      if (data) {
        return data;
      } else {
        return null;
      }
    },
    //删除Vuex中的值
    removeVuexData(key: string):any{
      store.commit("$delete", key);
    },
    //清空Vuex中的数据
    clearVuexData(){
      store.commit("$clearAll");
    },
    // 获取主题颜色值信息
    getThemes(){
      const theme=this.getVuexData("theme")
      return this.getVuexData(theme)
    },
    //更换主题信息
    updateTheme(theme:string="sky-blue"){
      store.commit("$updateTheme", {
        theme,
        message:"success",
      });
    },
  },
};
