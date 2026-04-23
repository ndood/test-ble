/* eslint-disable */
import store from "@/store/index";
import config from "@/config/env.config";
import extConfig from "@/config/extConfig";
let websocket: any;
let isConnect: boolean = false;
let lockReconnect: boolean = false; //避免重复连接
let reconnectTimeOutObj: any; //重连定时对象
let timeoutObj: any; //心跳定时对象
export const webSocketInit = () => {
  //路径
  const wsUrlConfig = (config as any).wsServer;
  const baseUrl: string = (config as any).baseUrl || ''
  const baseIsHttps = typeof baseUrl === 'string' && baseUrl.startsWith('https://')
  const baseIsHttp = typeof baseUrl === 'string' && baseUrl.startsWith('http://')
  // 按 baseUrl 协议自动规范 ws/wss，保持域名不变
  let wsUrl = wsUrlConfig
  if (baseIsHttp && /^wss:\/\//.test(wsUrlConfig)) {
    wsUrl = wsUrlConfig.replace(/^wss:\/\//, 'ws://')
  } else if (baseIsHttps && /^ws:\/\//.test(wsUrlConfig)) {
    wsUrl = wsUrlConfig.replace(/^ws:\/\//, 'wss://')
  }
  //Ithings框架所需参数（归一化为字符串）
  const tokenState: any = store.state["ithingsToken"];
  const token = typeof tokenState === 'string' ? tokenState : (tokenState && (tokenState.accessToken || tokenState.token)) || ''
  const roleState: any = store.state["ithingsUserRole"];
  const role = roleState ? String(roleState) : ''
  const projectIdState: any = store.state["ithingsProjectId"];
  const projectId = projectIdState ? String(projectIdState) : ''

  const authHeaders = {
    "Ithings-Token": token,
    "Ithings-User-Role": role,
    "Ithings-Project-Id": projectId
  };

  const appCodeUsed = '(none)'

  if (websocket) {
    websocket.close();
  }
  console.log('[WS] init', {
    url: wsUrl,
    platform: (uni as any).getSystemInfoSync && (uni as any).getSystemInfoSync()?.platform,
    hasToken: !!token,
    hasRole: !!role,
    hasProjectId: !!projectId,
    appCodeUsed: appCodeUsed,
    normalizedFrom: wsUrlConfig
  })
  try {
    const headerPreview = {
      'Ithings-Token': token || '',
      'Ithings-User-Role': role || '',
      'Ithings-Project-Id': projectId || ''
    }
    console.log('[WS] headers', headerPreview)
  } catch (_e) {}
  websocket = uni.connectSocket({
    url: wsUrl,
    header: authHeaders,
    success: () => {
      console.log("websoket连接成功");
      store.commit("$uStore", {
        name: "ws",
        value: websocket
      });
    },
    fail: (err: any) => {
      console.log('[WS] connectSocket fail', JSON.stringify(err || {}))
    }
  });

  websocket.onOpen((res: any) => {
    isConnect = true;
    console.log("onOpen 连接打开", res);
    // 清除重连定时器
    clearTimeout(reconnectTimeOutObj);
    // 开启心跳检测
    start();
    // 连接成功后开始监听数据
    websocket.onMessage((res: any) => {
      let data: any
      try {
        data = JSON.parse(res.data);
      } catch (parseErr) {
        console.log('[WS] onMessage JSON.parse error', res && res.data)
        return
      }
      if (data.code == 200) {
        if (data.type == "down.pong") {
          // console.log("收到心跳回复", new Date().getTime());
          store.commit("$uStore", {
            name: "pong",
            value: new Date().getTime()
          });
        } else {
          if (data.path == "devicePropertyReport") {
            uni.$emit("devicePropertyReport", data);
          }
          if (data.path == "userOrderPay") {
            uni.$emit("userOrderPay", data);
          }
          if (data.path == "deviceConn") {
            console.log("监听成功设备上下限", data);
            uni.$emit("deviceConn", data);
          }

          if (data.path == "deviceOtaReport") {
            uni.$emit("deviceOtaReport", data);
          }

          if (data.path == "deviceActionReport") {
            uni.$emit("deviceActionReport", data);
          }
        }
        if (data.handler && data.handler["Traceparent"]) {
          const webSub = store.state["webSub"];
          if (webSub && webSub.length > 0) {
            // 有暂留缓存订阅,执行重订阅
            webSub.map((item: any) => {
              sendWebSocketMessage(item.jsonStr);
            });
          } else {
            console.log("设备进行上下线监听", store.state["ithingsProjectId"]);
            if (store.state["ithingsProjectId"]) {
              // ws上线订阅设备信息
              sendWs({
                type: "up.sub",
                body: {
                  code: "deviceConn",
                  params: {
                    projectID: store.state["ithingsProjectId"]
                  }
                }
              });
            } else {
              let t = setInterval(() => {
                if (store.state["ithingsProjectId"]) {
                  clearTimeout(t);
                  sendWs({
                    type: "up.sub",
                    body: {
                      code: "deviceConn",
                      params: {
                        projectID: store.state["ithingsProjectId"]
                      }
                    }
                  });
                }
              }, 1000);
            }
          }
        }
      }
      // 开始心跳定时
      reset();
    });
    console.log("WebSocket连接正常打开中...！", res);
  });

  websocket.onClose((e) => {
    try {
      console.log("已经被关闭了", JSON.stringify(e || {}));
      if (e && (e as any).code !== undefined) {
        console.log('[WS] close code', (e as any).code, 'reason', (e as any).reason || '')
      }
    } catch (_e) {
      console.log("已经被关闭了");
    }
    isConnect = false;
    reconnect();
  });

  websocket.onError((err: any) => {
    try {
      console.log("出错了", JSON.stringify(err || {}), 'state=', websocket && websocket.readyState);
    } catch (_e) {
      console.log("出错了");
    }
    isConnect = false;
    reconnect();
  });

  return websocket;
};

// reset和start方法主要用来控制心跳的定时。
const reset = () => {
  // 清除定时器重新发送一个心跳信息
  clearTimeout(timeoutObj);
  start();
};
const start = () => {
  timeoutObj = setTimeout(() => {
    //这里发送一个心跳，后端收到后，返回一个心跳消息，
    //onmessage拿到返回的心跳就说明连接正常
    websocket.send({
      data: JSON.stringify({
        type: "up.ping",
        body: {}
      })
    });
  }, 10000);
};

// 关闭websocket【离开这个页面的时候执行关闭】
const closeSocket = () => {
  lockReconnect = true;
  clearTimeout(reconnectTimeOutObj);
  websocket.onClose();
  websocket.onError();
  // 清空订阅信息
  store.commit("$delete", "webSub");
};

const sendWs = (data: any) => {
  data.jsonStr = JSON.stringify(data);
  try {
    const preview = {
      type: data && data.type,
      code: data && data.body && data.body.code,
      params: (data && data.body && data.body.params) || null,
      json: data.jsonStr
    }
    console.log('[WS] sendWs', preview)
  } catch (_e) {
    console.log('[WS] sendWs', data && data.type)
  }
  if (data.type == "up.sub") {
    // 订阅
    if (store.state["webSub"]) {
      const dataAll = store.state["webSub"];
      if (dataAll && dataAll.length > 0) {
        let isAdd: boolean = true;
        /**
         * 遍历所有数据项，检查是否存在特定条件的项。
         * 此函数的目的是在给定的数据集中查找特定类型的项，这些项满足特定的条件，
         * 即项的类型为"up.sub"，且内容中的code为"devicePropertyReport"，同时设备名和产品ID与给定的数据项匹配。
         * 如果找到这样的项，则将isAdd标记为false，表示不需要添加新的数据项。
         *
         * @param dataAll 包含所有数据项的数组。
         * @param data 当前正在处理的数据项。
         * @param isAdd 一个布尔值，表示是否应该添加新的数据项。
         */
        dataAll.map((item: any) => {
          if (
            item.type == "up.sub" &&
            item.body.code == "devicePropertyReport"
          ) {
            if (
              item.body.params.deviceName == data.body.params.deviceName &&
              item.body.params.productID == data.body.params.productID
            ) {
              isAdd = false;
            }
          }
          if (
            item.body.code == "deviceConn" &&
            data.body.code == item.body.code
          ) {
            isAdd = false;
          }
        });
        if (isAdd) {
          dataAll.push(data);
          store.commit("$uStore", {
            name: "webSub",
            value: dataAll
          });
        }
      } else {
        store.commit("$uStore", {
          name: "webSub",
          value: [data]
        });
      }
    } else {
      store.commit("$uStore", {
        name: "webSub",
        value: [data]
      });
    }
  }
  if (data.type == "up.unsub" && store.state["webSub"]) {
    //取消订阅
    const dataAll = store.state["webSub"];
    if (dataAll && dataAll.length > 0) {
      dataAll.map((item: any, index: number) => {
        if (item.type == "up.sub" && item.body.code == "devicePropertyReport") {
          if (
            item.body.params.deviceName == data.body.params.deviceName &&
            item.body.params.productID == data.body.params.productID
          ) {
            dataAll.splice(index, 1);
          }
        }
      });
      store.commit("$uStore", {
        name: "webSub",
        value: dataAll
      });
    }
  }
  // 发送websocket信息
  sendWebSocketMessage(data.jsonStr);
};
const sendWebSocketMessage = (data: string) => {
  // uni.showModal({
  //     title:"发送指令",
  //     content:data,
  //     showCancel:false
  // }).then()
  if (isConnect) {
    websocket.send({
      data,
      async success() {
        console.log("消息发送成功");
      }
    });
  } else {
    setTimeout(() => {
      sendWebSocketMessage(data);
    }, 1000);
  }
};
let a = 0;
// 重连

export const reconnect = () => {
  websocket.close();
  // 防止多个方法调用，多处重连
  if (lockReconnect) return;
  lockReconnect = true;
  console.log("  " + "");
  //没连接上会一直重连，设置延迟避免请求过多
  reconnectTimeOutObj = setTimeout(() => {
    console.log("重连次数", a++);
    // 重新连接
    webSocketInit();
    lockReconnect = false;
  }, 5000);
};
export default {
  websocket,
  webSocketInit,
  closeSocket,
  sendWebSocketMessage,
  sendWs,
  reconnect
};
