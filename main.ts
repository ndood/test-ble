import App from './App.vue'

import { createSSRApp } from 'vue'
import apis from '@/apis/api'
import umixin from '@/store/umixin'
import tools from '@/utils'
export function createApp() {
  const app = createSSRApp(App)
  //引入全局mixin方法
  app.config.globalProperties.$mixin = umixin
  //引入全局工具类
  app.config.globalProperties.$tools = tools
  //引入全局apis
  app.config.globalProperties.$apis = apis
  return {
    app
  }
}

