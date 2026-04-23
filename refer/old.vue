<template>
	<view class="flex flex-h search-device-box">
		<view class="flex flex-h flex-ac flex-jc search-device-top-box">
			<view class="flex flex-h flex-ac search-device-title-box">
				<view class="flex flex-h flex-ac">
					<text class="search-device-t1">{{ $t("discove_device") }}</text>
					<view class="flex flex-w flex-ac flex-jc">
						<text class="search-device-t2">{{
              $t("in_configuration_state")
            }}</text>
						<image :src="imageUrl + '/home/blue_next.svg'" class="search-device-img3"></image>
					</view>
				</view>
			</view>
			<view>
				<image :src="imageUrl + '/device_search.gif'" class="search-device-img2"></image>
			</view>
		</view>

		<view class="flex flex-h mg-t-48">
			<view class="flex flex-w flex-ac flex-jb" style="width: 100%">
				<text class="search-device-t1">{{ $t("available_devices") }}</text>
				<view class="flex flex-w flex-ac flex-jc" style="width: 48rpx; height: 48rpx">
					<image :class="{ 'rotate-animation': isRotating }" :src="imageUrl + '/home/data_sync.svg'"
						mode="scaleToFill" style="width: 40rpx; height: 40rpx" @click="handleRotateClick" />
				</view>
			</view>
			<scroll-view :scroll-y="true" class="flex flex-h search-device-list-box"
				:style="{ height: windowHeight + 'px' }">
				<view class="flex flex-w flex-ac flex-jb search-device-list-item-box"
					v-for="(item, index) in blue.deviceList" :key="index">
					<view class="flex flex-w flex-ac">
						<view style="margin-right: 4rpx">
							<image :src="showProductImg(item.type)" style="width: 128rpx; height: 128rpx"
								mode="aspectFill"></image>
						</view>
						<view class="flex flex-h search-device-title-list-box">
							<text style="font-weight: 1000; font-size: 30rpx; color: black">{{
                item.localName
              }}</text>
							<text class="mg-t-24 search-device-t5 ts-20">信号强度：{{ item.RSSI }}db</text>
						</view>
					</view>

					<!--wifi＋ble产品显示这边-->
					<!--          <view class="flex flex-w flex-jb mg-t-16 mg-b-16" style="width: 100%"-->
					<!--                >-->
					<!--            <button class="flex flex-w flex-ac flex-jc contentWifi-btn mg-r-32"-->
					<!--                    @click="addWiFi(index,'device',item)"> 设备网络配网-->
					<!--            </button> &lt;!&ndash;设备wifi列表&ndash;&gt;-->
					<!--            <button class="flex flex-w flex-ac flex-jc contentWifi-btn mg-l-32"-->
					<!--                     @click="addWiFi(index,'xcx',item)"> 手机网络配网-->
					<!--            </button> &lt;!&ndash;小程序搜索wifi列表&ndash;&gt;-->
					<!--          </view>-->

					<view v-if="item.type == '0A' || item.type == '0D' || item.type == '0H'">
						<button class="contentWifi-btn" @click="addWiFi(index, 'xcx', item)">
							{{ $t("add") }}
						</button>
					</view>

					<view v-else>
						<!--纯蓝牙设备添加-->
						<button class="contentWifi-btn" @click="addWiFi(index, 'addBleDevice', item)">
							{{ $t("add") }}
						</button>
					</view>
				</view>

				<m-list-curd :list="blue.deviceList" :empty-text="$t('no_equipment')"
					:empty-img-url="imageUrl + '/home/no_device.svg'">
				</m-list-curd>
			</scroll-view>
		</view>

		<!-- wifi列表-->
		<view :class="
        isXcxWifiConnect == true ? 'search-device-mask' : 'search-device-mask1'
      " v-if="popShow == true && isWifiBleProduct == true">
			<view class="flex flex-h flex-ac flex-jc search-device-pop-box" @click.stop="() => {}">
				<view class="flex flex-w flex-jb">
					<view class="flex flex-w flex-a flex-jc search-device-pop-box" @click.stop="() => {}">
						<image :src="imageUrl + '/cameratest/wifi-icon/wifi.svg'" class="icon-image"></image>
						<text class="search-device-t3">{{ $t("local_area_network") }}</text>
						<view class="search-refresh" @click.stop="refreshWiFiList">{{
              $t("flushed")
            }}</view>
					</view>
				</view>

				<image :src="imageUrl + '/device_search.gif'" class="search-device-img2" v-if="refreshWifiShow"></image>
				<scroll-view :scroll-y="true" class="flex flex-w" v-if="blue.wifiList.length > 0">
					<view v-for="(item, index) in blue.wifiList" :key="index" @click.stop="connectWifi(item, index)"
						class="flex flex-w" style="width: 558rpx; margin-top: 24rpx">
						<view class="search-device-img4">
							<image :src="imageUrl + '/home/click_right.svg'" class="icon-32-image"
								v-show="clickIndex === index"></image>
						</view>
						<view class="flex flex-w flex-ac flex-jb search-device-wifi-item-box">
							<view class="flex flex-w flex-ac">
								<text class="search-device-t1">{{ item.name }}</text>
							</view>

							<view class="flex flex-w">
								<image :src="showSignalImg(item)" class="icon-40-image"></image>
							</view>
						</view>
					</view>
				</scroll-view>
			</view>
		</view>

		<m-msg-box :title="$t('content_wifi')" ref="wifiRef" :showConfirm="true" @confirm="wifiConfirm"
			@btnCancel="closeShowWifiList">
			<!--小程序搜索wifi-->
			<view v-if="isXcxWifiConnect == true" style="width: 100%"
				class="flex flex-w flex-jb mg-b-32 mg-r-24 mg-t-32">
				<view class="flex flex-w">
					<text class="search-device-t1 mg-r-24">WIFI账号</text>
					<text class="ts-28 mg-l-16" style="font-weight: 1000">{{
            isConnectWifi
          }}</text>
				</view>
				<text class="ts-28" style="color: #4f98ff; font-weight: 1000" @click="changeNetWork">切换WIFI</text>
			</view>

			<view class="flex flex-w flex-ac mg-t-24" style="width: 100%">
				<text class="search-device-t1 mg-r-24">WIFI密码</text>
				<view class="flex flex-w flex-jb search-device-input">
					<input :placeholder="pwdPlaceholder" :password="changePwd" @input="getWifiPassWord"
						v-model="wifiPassWord" />
					<!--请输入谁的密码-->
					<view class="flex flex-w flex-ac flex-jc search-device-changepwd-box" @click="showPWD">
						<image :src="imageUrl + '/login/eye_on.svg'" class="icon-32-image" v-if="changePwd === false">
						</image>
						<image :src="imageUrl + '/login/eye_off.svg'" class="icon-32-image" v-if="changePwd"></image>
					</view>
				</view>
			</view>

			<view class="flex flex-w mg-t-32">
				<view class="search-device-wifiPwd-choice flex flex-jc flex-ac" @click="
            rememberWifiInfo.isRememberPwd == true
              ? (rememberWifiInfo.isRememberPwd = false)
              : (rememberWifiInfo.isRememberPwd = true)
          ">
					<view class="search-device-wifiPwd-choice-ac" v-if="rememberWifiInfo.isRememberPwd == true"></view>
				</view>
				<text class="flex flex-w ts-28 home-t1 tc-black-09 mg-l-16" @click="
            rememberWifiInfo.isRememberPwd == true
              ? (rememberWifiInfo.isRememberPwd = false)
              : (rememberWifiInfo.isRememberPwd = true)
          ">
					记住密码
				</text>
			</view>
		</m-msg-box>

		<!-- wifi连接是否成功的提示-->
		<m-tips-box ref="mPopMsgRef"></m-tips-box>

		<!--配网过程-->
		<view class="search-update-mask" v-if="netWorkPop == true">
			<view class="flex flex-h search-update-content-box">
				<text class="loading-title">{{ addNetWorkObj.title }}</text>
				<view style="width: 100%">
					<!--设备获取Wi-Fi信息-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 75rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.deviceGetNetwrk.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.deviceGetNetwrk.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/loading_finish.png" v-else></image>
						<text :class="
                addNetWorkObj.deviceGetNetwrk.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              ">{{ addNetWorkObj.deviceGetNetwrk.content }}</text>
					</view>

					<!--设备获取deviceID-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 56rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.deviceGetIp.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.deviceGetIp.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/connect_fail.png"
							v-else-if="addNetWorkObj.deviceGetIp.isFail == true">
							<!--网络连接失败-->
						</image>
						<image class="loading-finish-img" src="/static/loading_finish.png"
							v-else-if="addNetWorkObj.deviceGetIp.isFail == false"></image>
						<!--网络连接成功-->
						<text class="loading-fail-text"
							v-if="addNetWorkObj.deviceGetIp.isFail == true">{{ addNetWorkObj.deviceGetIp.failContent }}</text>
						<!--网络连接失败-->
						<!--网络正在连接 连接成功-->
						<text :class="
                addNetWorkObj.deviceGetIp.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              " v-else>{{ addNetWorkObj.deviceGetIp.content }}</text>
					</view>

					<!--设备配网-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 56rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.connectNetwrk.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.connectNetwrk.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/connect_fail.png"
							v-else-if="addNetWorkObj.connectNetwrk.isFail == true">
							<!--网络连接失败-->
						</image>
						<image class="loading-finish-img" src="/static/loading_finish.png"
							v-else-if="addNetWorkObj.connectNetwrk.isFail == false"></image>
						<!--网络连接成功-->
						<text class="loading-fail-text"
							v-if="addNetWorkObj.connectNetwrk.isFail == true">{{ addNetWorkObj.connectNetwrk.failContent }}</text>
						<!--网络连接失败-->
						<!--网络正在连接 连接成功-->
						<text :class="
                addNetWorkObj.connectNetwrk.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              " v-else>{{ addNetWorkObj.connectNetwrk.content }}</text>
					</view>

					<!--设备注册-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 56rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.registerDevice.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.registerDevice.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/loading_finish.png" v-else></image>
						<text :class="
                addNetWorkObj.registerDevice.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              ">{{ addNetWorkObj.registerDevice.content }}</text>
					</view>

					<!--设备加密-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 56rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.encryptDevice.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.encryptDevice.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/loading_finish.png" v-else></image>
						<text :class="
                addNetWorkObj.encryptDevice.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              ">{{ addNetWorkObj.encryptDevice.content }}</text>
					</view>

					<!--设备绑定-->
					<view class="flex flex-w flex-ac" style="width: 100%; margin-top: 56rpx; padding-left: 24rpx"
						v-if="addNetWorkObj.bindDevice.isShow == true">
						<image class="loading-img" src="/static/loading.png"
							v-if="addNetWorkObj.bindDevice.isLoading == true"></image>
						<image class="loading-finish-img" src="/static/loading_finish.png" v-else></image>
						<text :class="
                addNetWorkObj.bindDevice.isLoading == true
                  ? 'loading-text'
                  : 'loading-finish-text'
              ">{{ addNetWorkObj.bindDevice.content }}</text>
					</view>
				</view>

				<view class="flex flex-w flex-ac flex-jc" style="width: 100%">
					<!--确定按钮-->
					<button class="netWork-loading-btn" v-if="addNetWorkObj.bindDevice.isFail == false"
						@click="btnClick('confirm')">
						确定
					</button>
					<!--重新连接网络-->
					<button class="netWork-loading-btn" v-else-if="
              addNetWorkObj.connectNetwrk.isFail == true ||
              addNetWorkObj.deviceGetIp.isFail == true
            " @click="btnClick('connetWifi')">
						重新连接WIFI
					</button>
				</view>
			</view>
		</view>

		<!--温馨提示-->
		<m-msg-box title="温馨提示" ref="tipsRef" :showConfirm="true" :showCancel="false">
			<view class="flex flex-h flex-jc flex-ac" style="width: 100%">
				<text class="home-t1 tc-blue ts-32">{{ tipText }}</text>
			</view>
		</m-msg-box>
	</view>
</template>
<script setup lang="ts">
	import { ref, getCurrentInstance, onMounted } from "vue";
	import {
		onReady,
		onPullDownRefresh,
		onUnload,
		onLoad,
		onShow
	} from "@dcloudio/uni-app";
	import products from "@/types/product";
	import { TextEncoder } from "text-encoding";
	import {
		encrypt,
		confuseDecrypt,
		decrypt,
		ecbDecrypt,
		ecbEncrypt
	} from "./communication";
	import crypto from "crypto-es";
	import type { WordArray } from "crypto-es/lib/core";
	import blued from "@/../utils/bluetoothCurd";
	import * as deviceCommunication from "@/pages/home/communication";
	import lib from "../../lib/index";
	import { includes } from "underscore";
	import blues from "@/../utils/bluetoothCurd"
	import { TextDecoder } from 'text-encoding'
	import { EasyFile } from 'uni-easy-file';
	// import { openFile } from 'uni-easy-file';
	// import * as EasyFile from 'uni-easy-file';

	// import * as fs from 'fs';
	// import * as path from 'path';
	// 引用静态图片资源

	// import configData1 from '@/static/app.json'; 
	// // import configData1 from '@/static/config.txt'; 
	// import configData2 from '/static/config.txt';
	// // 引用配置文件
	// import imageFile22 from '@/static/config.txt'; 


	const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));


	// const showWiFiLoading = ref(false)
	const hideLoadingText = ref(false);
	const pwdPlaceholder = ref("");
	const refreshWifiShow = ref(false);
	const deviceVersion = ref("");
	const isXcxWifiConnect = ref(true);
	const isConnectWifi = ref("");
	const isSuccess = ref();
	const tempBleKey = ref("");
	const rememberWifiInfo = ref({
		isRememberPwd: false,
		wifiList: []
	});

	const tipsRef = ref();
	const tipText = ref("");

	const bindLevel = ref(0);
	const isGetMD5Nonce = ref(false);

	// 蓝牙密钥
	const bleKey : WordArray = ref("");
	const userProfile = ref({
		showStyle: "",
		isFilterDevice: false,
		bleDeviceList: []
	});

	const netWorkPop = ref(false);

	const wifiFailTimer = ref();

	//配网产品对象
	const addNetWorkObj = ref({
		title: "正在努力配网中，请耐心等待...",
		deviceGetNetwrk: {
			//设备获取Wi-Fi信息
			isLoading: false,
			isShow: false,
			content: "正在向设备WIFI信息..."
		},
		deviceGetIp: {
			//设备获取到ip地址
			isLoading: false,
			isShow: false,
			isFail: false, //连接网络失败
			content: "设备正在连接WIFI中...",
			failContent: "网络连接失败，请检查WIFI密码是否正确"
		},
		connectNetwrk: {
			//连接网络
			isLoading: false,
			content: "设备正在连接服务器中...",
			isShow: false,
			isFail: false, //连接网络失败
			failContent: "网络连接失败，请检查WIFI密码是否正确"
		},
		registerDevice: {
			//注册设备
			isLoading: false,
			content: "设备正在注册中...",
			isShow: false
		},
		encryptDevice: {
			//加密设备
			isLoading: false,
			content: "设备正在加密中...",
			isShow: false
		},
		bindDevice: {
			//绑定设备
			isLoading: false,
			content: "设备正在绑定中...",
			isShow: false,
			isFail: true
		}
	});

	const senBleToDevice = (data : string, type : number = 1) => {
		let buffer : any;
		if (type == 1) {
			buffer = gbkToArray(data);
		} else {
			buffer = proxy.$tools.hexStringToArrayBuffer(data);
		}
		console.log("const senBleToDevice = (data: string, type: number = 1) => {");
		blued.writeBLECharacteristicValue(buffer);
	};

	const showProductImg = (type : string) => {
		return proxy.$tools.showProductImgs(products.all[type]);
	};

	const gbkToArray = (content : string) => {
		let _encoder = new TextEncoder("utf8", {
			NONSTANDARD_allowLegacyEncoding: true
		});
		// content 需要打印的字符串
		const val = _encoder.encode(content);
		return val.buffer;
	};

	//获取全局变量
	const { proxy } = getCurrentInstance() as any;
	//图片地址前缀
	const imageUrl = ref(proxy.$mixin.methods.getGoloalConfig().staticUrl);
	const selIndex = ref(-1);
	const connectWifiType = ref("xcx");
	const decodeMethod = ref("");
	const closeShowWifiList = () => {
		let deviceId = "";
		deviceVersion.value == "iOS"
			? (deviceId = blue.value.device.iosDeviceId)
			: (deviceId = blue.value.device.androidDeviceId);
		popShow.value = false;
		blue.value.wifiList = [];
		blue.value.showWifi = false;

		// 关闭蓝牙连接
		if (deviceId != blued.blueConfig.connectDeviceAddress) {
			decodeMethod.value = proxy.$tools.judgeDecodeMethod(
				productList.value,
				blue.value.device.productID
			);
			if (decodeMethod.value == "ecb") {
				senBleToDevice(ecbEncrypt("byebye", bleKey.value).encryptedStr, 2);
			} else {
				senBleToDevice(encrypt("byebye", bleKey.value).encryptedStr);
			}
			blued.closeBLEConnection(deviceId);
		}
	};

	const bleDeviceId = ref(""); //00i产品记录
	const catchNum = ref(0); //捕捉失败次数
	const clickAddNow = ref(false); //主页点击立即添加  扫描到可以添加的蓝牙设备
	const clickAddNowInfo = ref({
		productID: "",
		deviceName: ""
	});
	const discoveryTime = ref(0);
	const bindTokenStatus = ref(1);
	const isSuccessBindDevice = ref(false);
	onUnload(() => {
		// 关闭蓝牙连接
		uni.$off("deviceConn");
		uni.$off("blue");
		clearInterval(tokenTimer.value);
		clearTimeout(wifiFailTimer.value);
		proxy.$mixin.methods.saveVuexData("initBleKey", "yk_secret_663432");
	});

	onReady(() => {
		const requestLocationAuthorize = () => {
			if (typeof uni.authorize === "function") {
				uni.authorize({
					scope: "scope.userLocation",
					success() {
						console.log("用户允许定位权限");
					}
				});
			} else {
				uni.getLocation({
					type: "wgs84",
					success() {
						console.log("用户允许定位权限");
					}
				});
			}
		};

		if (typeof uni.getSetting === "function") {
			uni.getSetting({
				success(res) {
					if (!res.authSetting["scope.userLocation"]) {
						requestLocationAuthorize();
					}
				},
				fail: requestLocationAuthorize
			});
			return;
		}

		const getAppAuthorizeSetting = (uni as any).getAppAuthorizeSetting as ((options : any) => void) | undefined;
		if (typeof getAppAuthorizeSetting === "function") {
			getAppAuthorizeSetting({
				success(res : UniNamespace.GetAppAuthorizeSettingResult) {
					if (res.locationAuthorized !== "authorized") {
						requestLocationAuthorize();
					}
				},
				fail: requestLocationAuthorize
			});
			return;
		}

		requestLocationAuthorize();
	});

	onLoad((options) => {
		console.log("点击搜索蓝牙之后运行的吗？");

		// let { deviceName, productID, isAddNow } = options;
		// isAddNow == "true"
		// 	? (discoveryTime.value = 500)
		// 	: (discoveryTime.value = 5000);
		// if (deviceName !== undefined && productID !== undefined) {
		// 	clickAddNow.value = true;
		// 	clickAddNowInfo.value.productID = productID;
		// 	clickAddNowInfo.value.deviceName = deviceName;
		// }
		// windowHeight.value = uni.getWindowInfo().screenHeight - 380;

		// if (
		// 	blued.blueConfig.isAuthBlue == false ||
		// 	blued.blueConfig.isAuthLocalMap == false ||
		// 	blued.blueConfig.openBlePermission == false
		// ) {
		// 	blued.blueConfig.openBlePermission = true;
		// 	console.log("C栋");
		// 	blued.checkBlueAuth();
		// }
	});

	const showSignalImg = (item : any) => {
		let level = 0;
		if (Number(item.rssi) > -65) {
			level = 4;
		}
		if (Number(item.rssi) >= -75 && Number(item.rssi) < -65) {
			level = 3;
		}
		if (Number(item.rssi) >= -82 && Number(item.rssi) < -75) {
			level = 2;
		}
		if (Number(item.rssi) >= -88 && Number(item.rssi) < -82) {
			level = 1;
		}
		let name : string;
		name = "/cameratest/wifi-icon/wifi_" + level + ".svg";
		return imageUrl.value + name;
	};

	//切换网络
	const changeNetWork = () => {
		blue.value.wifiList = [];
		if (deviceVersion.value != "iOS") {
			popShow.value = true;
			refreshWifiShow.value = true;
		}
		uni.getWifiList({
			success: (res1) => {
				console.log("获取wifi列表命令发送 成功", res1);
			},
			fail: (err) => {
				console.error("获取wifi列表 失败", err);
				uni.showToast({
					title: err.errMsg,
					icon: "error"
				});
			}
		});
	};

	const addWiFi = (index : number, type : string, items : any) => {
		blued.stopBluetoothDevicesDiscovery();

		connectWifiType.value = type;
		selIndex.value = index;
		deviceVersion.value == "iOS"
			? (blue.value.device.iosDeviceId = items.deviceId)
			: (blue.value.device.androidDeviceId = items.deviceId);

		blue.value.device.blueName = items.name;
		let array = items.localName.split("-");
		blue.value.device.productID = products.all[array[1]];
		blue.value.device.deviceName = array[2];

		//绑定级别
		let bindLevelIndex = productList.value.findIndex((item : any) => {
			return item.productID == blue.value.device.productID;
		});

		bindLevel.value = productList.value[bindLevelIndex].bindLevel;

		if (items.type == "0D" || items.type == "0A" || items.type == "0H") {
			//wifi+ble设备
			hideLoadingText.value = true;
			isWifiBleProduct.value = true;
			blue.value.device.isBle = false;
		} else {
			addNetWorkObj.value.title = "正在努力绑定中，请耐心等待...";
		}

		//需要判断下是否有被连接的设备

		console.log(
			"=====看看设备是否有被连接=====",
			blued.blueConfig,
			blue.value.device,
			items.deviceId
		);

		if (blued.blueConfig.isConnect == true) {
			decodeMethod.value = proxy.$tools.judgeDecodeMethod(
				productList.value,
				blue.value.device.productID
			);
			if (blued.blueConfig.connectDeviceAddress != items.deviceId) {
				//直接进行连接
				if (blued.blueConfig.isAdapter == true) {
					if (decodeMethod.value == "ecb") {
						senBleToDevice(ecbEncrypt("byebye", bleKey.value).encryptedStr, 2);
					} else {
						senBleToDevice(encrypt("byebye", bleKey.value).encryptedStr);
					}
					blued.closeBLEConnection(blued.blueConfig.connectDeviceAddress);
					setTimeout(() => {
						if (
							items.type != "0D" &&
							items.type != "0A" &&
							items.type != "0H"
						) {
							netWorkPop.value = true;
							addNetWorkObj.value.connectNetwrk.isShow = true;
							addNetWorkObj.value.connectNetwrk.isLoading = true;
							addNetWorkObj.value.connectNetwrk.content =
								"设备正在连接蓝牙中...";
						} else {
							uni.showLoading({
								title: "正在连接蓝牙中...",
								mask: true
							});
						}
						blued.createBLEConnection(items.deviceId);
					}, 300);
				}
			} else {
				if (decodeMethod.value == "ecb") {
					senBleToDevice(ecbEncrypt("hello", bleKey.value).encryptedStr, 2);
				} else {
					if (type == "device") {
						//设备网络配网
						popShow.value = true;
						isXcxWifiConnect.value = false;
						wifiRef.value.showMsg(true);
						refreshWifiShow.value = true;
						senBleToDevice(encrypt("list", bleKey.value).encryptedStr);
					} else {
						startWifi();
					}
				}
			}
		} else {
			if (items.type != "0D" && items.type != "0A" && items.type != "0H") {
				//纯蓝牙设备
				netWorkPop.value = true;
				addNetWorkObj.value.connectNetwrk.isShow = true;
				addNetWorkObj.value.connectNetwrk.isLoading = true;
				addNetWorkObj.value.connectNetwrk.content = "设备正在连接蓝牙中...";
			} else {
				uni.showLoading({
					title: "正在连接蓝牙中...",
					mask: true
				});
			}
			blued.createBLEConnection(items.deviceId);
		}
	};

	//获取绑定的token
	const getBindTokens = () => {
		console.log("------------获取绑定的token--------------");
		proxy.$mixin.methods
			.getApis()
			.getBindToken()
			.then((res : any) => {
				if (res.code == 200) {
					bindToken.value = res.data.token;
					let bindTokens = "token_" + bindToken.value;
					senBleToDevice(encrypt(bindTokens, bleKey.value).encryptedStr);
				}
			});
	};

	//轮循获取绑定token状态
	// const getBindTokenStatus = () => {
	// 	console.log("--------------有走到轮循这边--------------")
	// 	let status = 1

	// 	console.log("-----------返回的token状态------------",status)

	// 	return status
	// }

	const isGetDeviceConn = ref(false);
	const timer2 = ref();
	const productList = ref([]);
	const bindToken = ref("");

	const unbindData = ref({
		productID: "",
		deviceName: "",
		secretType: "ble_key",
		signature: "",
		timestamp: 0,
		signType: "hmacmd5",
		nonce: 0,
		self: true
	});

	// 监听用户下拉刷新
	onPullDownRefresh(() => {
		console.log("监听用户刷新");
		hideLoadingText.value = false;
		// showWiFiLoading.value = false
		blue.value.deviceList = [];
		blued.setScanDevicesConfigs({
			deviceNames: [""],//陈阗阗 修改蓝牙扫描规则
			mode: 2,
			scanTimeOut: discoveryTime.value
		});
		blued.startBluetoothDevicesDiscovery();
	});

	const windowHeight = ref(0);

	onMounted(() => {
		bleKey.value = crypto.enc.Utf8.parse("yk_secret_663432");

		deviceVersion.value = proxy.$mixin.methods.getVuexData("deviceVersion");
		if (proxy.$mixin.methods.getVuexData("wifiInfo")) {
			rememberWifiInfo.value = JSON.parse(
				proxy.$mixin.methods.getVuexData("wifiInfo")
			);
		}
		blued.blueConfig.isCheckBleToothAuth = false;
		blued.blueConfig.isOutSideClickCancel = false;
		blued.blueConfig.showModal = false;
		productList.value = proxy.$mixin.methods.getVuexData("productList");
		//获取用户配置信息
		getUserProfileInfo();
	});

	//点击配网按钮
	const btnClick = (type : string) => {
		console.log("点击配网按钮")
		netWorkPop.value = false;
		switch (type) {
			case "confirm": //确定
				updateDeviceList(
					blue.value.device.deviceName,
					blue.value.device.productID
				);
				proxy.$mixin.methods.saveVuexData(
					"searchDevice",
					JSON.stringify(blue.value.device)
				);
				if (
					blue.value.device.productID == "00k" ||
					blue.value.device.productID == "00a" ||
					blue.value.device.productID == "00c"
				) {
					uni.redirectTo({ url: "/packageB/pages/wmDevice/other_gateway" });
				} else if (
					blue.value.device.productID == "008" ||
					blue.value.device.productID == "001"
				) {
					uni.navigateBack();
				} else {
					uni.redirectTo({ url: "/packageB/pages/wmDevice/index" });
				}
				blue.value.device = {};
				break;

			case "connetWifi": //重新连接Wifi
				initAddWifi();

				addNetWorkObj.value.deviceGetNetwrk.isShow = true;
				addNetWorkObj.value.deviceGetNetwrk.isLoading = true;

				wifiRef.value.showMsg();
				pwdPlaceholder.value = '请输入"' + isConnectWifi.value + '"的密码';
				senBleToDevice(
					encrypt("ssid+" + isConnectWifi.value, bleKey.value).encryptedStr
				);
				getRemberPwd();
				break;

			default:
				break;
		}
	};

	const aggregateAddDevice = () => {
		proxy.$mixin.methods.saveVuexData("toAllList", {
			deviceName: blue.value.device.deviceName,
			productID: blue.value.device.productID
		});
	};

	const monitorWifiList = () => {//陈阗阗注释掉，因为没有这个接口
		uni.onGetWifiList((res) => {
			if (res.wifiList.length > 0 && deviceVersion.value != "iOS") {
				let { wifiList } = res;
				let tempWifiList = [];
				// 过滤同名WiFi信号
				console.log("wifi敏真0", wifiList);
				wifiList.map((item : any) => {
					if (item.signalStrength > 50 && item.signalStrength <= 100) {
						item.signalStrength = -45;
					} else if (item.signalStrength > 35 && item.signalStrength <= 60) {
						item.signalStrength = -60;
					} else if (item.signalStrength > 25 && item.signalStrength <= 35) {
						item.signalStrength = -70;
					} else if (item.signalStrength > 15 && item.signalStrength <= 25) {
						item.signalStrength = -80;
					}
					let data = {
						name: item.SSID,
						rssi: item.signalStrength,
						frequency: item.frequency
					};

					if (
						item.frequency >= 2400 &&
						item.frequency <= 2500 &&
						item.SSID != ""
					) {
						tempWifiList.push(data);
					}
				});

				blue.value.wifiList = tempWifiList.reduce((result, item) => {
					if (result.indexOf(item) == -1) {
						result.push(item);
					}
					return result;
				}, []);

				blue.value.wifiList.sort((a, b) => {
					return Number(b.rssi) - Number(a.rssi);
				});

				console.log("wifi显示的列表", blue.value.wifiList);

				refreshWifiShow.value = false;
				popShow.value = true;
			}
		});
	};

	//获取用户配置
	const getUserProfileInfo = () => {
		if (proxy.$mixin.methods.getVuexData("userProfileInfo") !== null) {
			let data = JSON.parse(
				proxy.$mixin.methods.getVuexData("userProfileInfo")
			);
			userProfile.value.showStyle = data.showStyle;
			userProfile.value.isFilterDevice = data.isFilterDevice;
			if (data.bleDeviceList !== null) {
				userProfile.value.bleDeviceList = data.bleDeviceList;
			} else {
				userProfile.value.bleDeviceList = [];
			}
		}
	};

	//更新设备配置
	const updateDeviceInfo = () => {
		let deviceProfile = {
			iosDeviceId: blue.value.device.iosDeviceId,
			androidDeviceId: blue.value.device.androidDeviceId
		};
		proxy.$mixin.methods
			.getApis()
			.updateDeviceProfile({
				code: "blue",
				device: {
					deviceName: blue.value.device.deviceName,
					productID: blue.value.device.productID
				},
				params: JSON.stringify(deviceProfile)
			})
			.then((res : any) => {
				if (res.code == 200) {
					console.log("==========更新设备配置成功===========", deviceProfile);
				}
			});
	};

	//更新用户配置 (只针对wifi+ble设备)
	const updateUserProfileInfo = (type : string) => {
		let userProflie = {
			deviceName: blue.value.device.deviceName,
			productID: blue.value.device.productID,
			isBle: false
		};
		//判断如果设备相同只需替换对应id 不需要添加
		if (userProfile.value.bleDeviceList.length > 0) {
			let index = userProfile.value.bleDeviceList.findIndex((item) => {
				return item.deviceName == blue.value.device.deviceName;
			});

			if (index == -1) {
				//个人配置没有存在这个设备
				let blueDevice = {
					deviceName: blue.value.device.deviceName,
					productID: blue.value.device.productID,
					isBle: false
				};
				userProfile.value.bleDeviceList.push(blueDevice);
			}
		} else {
			userProfile.value.bleDeviceList.push(userProflie);
		}

		proxy.$mixin.methods
			.getApis()
			.updateUserProfile({
				code: "homeConfig",
				params: JSON.stringify(userProfile.value),
				self: true
			})
			.then((res : any) => {
				if (res.code == 200) {
					proxy.$mixin.methods.saveVuexData(
						"userProfileInfo",
						JSON.stringify(userProfile.value)
					);
					proxy.$mixin.methods.saveVuexData("updateUserInfo", true);

					addNetWorkObj.value.registerDevice.isLoading = false;
					addNetWorkObj.value.registerDevice.content = "设备注册成功";
					addNetWorkObj.value.bindDevice.isShow = true;
					addNetWorkObj.value.bindDevice.isLoading = true;

					if (type == "wifi") {
						bindDevices();
					} else {
						bind4gBleDevice();
					}
				}
			});
	};

	const bindDevices = () => {
		let data = {
			device: {
				deviceName: blue.value.device.deviceName,
				productID: blue.value.device.productID
			},
			self: true,
			hideLoading: true
		};

		proxy.$mixin.methods
			.getApis()
			.bindDevice(data)
			.then((res : any) => {
				console.log("这边绑定成功", res);

				if (res.code == 200) {
					isSuccessBindDevice.value = true;
					decodeMethod.value = proxy.$tools.judgeDecodeMethod(
						productList.value,
						blue.value.device.productID
					);
					if (decodeMethod.value == "cbc") {
						timer2.value = setTimeout(() => {
							uni.hideLoading();
						}, 10000);
					}

					//更新设备信息 地址 经纬度
					updateDeviceAddress();
				}
			})
			.catch((err : any) => {
				console.log("这边绑定上了吗", err);

				//设备已被绑定 需要进行解绑
				if (err.code == 2000007) {
					switch (bindLevel.value) {
						case 1: //强绑定
							uni.hideLoading();
							tipsRef.value.showMsg();
							tipText.value = "该设备已被其他用户绑定";
							break;
						case 2: //中绑定
							middleBinding("wifi");
							break;
						case 3: //弱绑定
							weakBinding("wifi");
							break;
						default:
							break;
					}
				}
			});
	};

	//往缓存中添加设备
	const updateDeviceList = (deviceName : string, productID : string) => {
		let projectID = proxy.$mixin.methods.getVuexData("ithingsProjectId");
		//获取设备信息

		let data = {
			productID: productID,
			deviceName: deviceName,
			withProperties: [],
			withProfiles: [],
			withOwner: true,
			hideLoading: true,
			self: true
		};

		proxy.$mixin.methods
			.getApis()
			.getDeviceDetail(data)
			.then((res : any) => {
				console.log("获取设备信息", res);

				if (res.code == 200) {
					blue.value.device = res.data;

					console.log("======获取设备信息这边========", res.data);

					let info = lib.getAggregate(proxy);
					if (res.data.productID == "120") {
						res.data.btnList = [
							{
								imgUrl: "/static/th_open_a.svg",
								title: proxy.$t("open"),
								name: "hc_on",
								isLoading: false
							},
							{
								imgUrl: "/static/th_stop_a.svg",
								title: proxy.$t("pause"),
								name: "hc_stop",
								isLoading: false
							},
							{
								imgUrl: "/static/th_close_a.svg",
								title: proxy.$t("close"),
								name: "hc_off",
								isLoading: false
							}
						];
					} else if (
						res.data.productID == "00i" ||
						res.data.productID == "010" ||
						res.data.productID == "011"
					) {
						res.data.btnList = [
							{
								imgUrl: "/static/th_open_a.svg",
								title: proxy.$t("open"),
								name: "hc_on",
								isLoading: false
							},
							{
								imgUrl: "/static/th_stop_a.svg",
								title: proxy.$t("pause"),
								name: "hc_stop",
								isLoading: false
							},
							{
								imgUrl: "/static/th_close_a.svg",
								title: proxy.$t("close"),
								name: "hc_off",
								isLoading: false
							},
							{
								imgUrl: "/static/th_lock_a.svg",
								title: "锁定",
								name: "hc_lock",
								isLoading: false
							}
						];
					}
					info[projectID].waterfall.list.unshift(res.data);
					info[projectID].waterfall.onLineDeviceList.unshift(res.data);
					lib.updateAggregate(proxy, projectID, info[projectID]);
					console.log("这边添加的设备", lib.getAggregate(proxy));
					proxy.$mixin.methods.saveVuexData("alreadyAddDevice", "true");
				}
			})
			.catch((err : any) => {
				console.log("错误333", err.msg, data);
			});
	};

	//绑定4G+BLE设备
	const bind4gBleDevice = () => {
		proxy.$mixin.methods
			.getApis()
			.wifiBleBindDevice({
				device: {
					productID: blue.value.device.productID,
					deviceName: blue.value.device.deviceName
				},
				token: bindToken.value
			})
			.then((res : any) => {
				if (res.code == 200) {
					//更新设备配置
					updateDeviceInfo();

					//更新设备信息 地址 经纬度
					updateDeviceAddress();

					//将密码账号记住
					if (rememberWifiInfo.value) {
						let findIndex = rememberWifiInfo.value.wifiList.findIndex(
							(item : any) => {
								return item.wifiName == isConnectWifi.value;
							}
						);
						if (findIndex > -1) {
							rememberWifiInfo.value.wifiList[findIndex].wifiPwd =
								wifiPassWord.value;
						} else {
							let data = {
								wifiName: isConnectWifi.value,
								wifiPwd: wifiPassWord.value
							};
							rememberWifiInfo.value.wifiList.push(data);
						}
					} else {
						let data = {
							wifiName: isConnectWifi.value,
							wifiPwd: wifiPassWord.value
						};
						rememberWifiInfo.value.wifiList.push(data);
					}

					blued.closeBLEConnection(blued.blueConfig.connectDeviceAddress);
					proxy.$mixin.methods.saveVuexData(
						"wifiInfo",
						JSON.stringify(rememberWifiInfo.value)
					);
				}
			})
			.catch((err : any) => {
				//设备已被绑定 需要进行解绑
				if (err.code == 2000007) {
					switch (bindLevel.value) {
						case 1: //强绑定
							uni.hideLoading();
							tipsRef.value.showMsg();
							tipText.value = "该设备已被其他用户绑定";
							break;
						case 2: //中绑定
							middleBinding("4G");
							break;
						case 3: //弱绑定
							weakBinding("4G");
							break;
						default:
							break;
					}
				}
			});
	};

	const isDissConnet = ref(false);
	const tokenGet = ref(false);
	const popShow = ref(false);

	const isWifiBleProduct = ref(false);
	const tokenTimer = ref();
	const getSsidNum = ref(0);
	const refreshWiFiList = () => {
		blue.value.wifiList = [];
		refreshWifiShow.value = true;
		if (connectWifiType.value == "device") {
			senBleToDevice(encrypt("reco", bleKey.value).encryptedStr);
		} else {
			//使用小程序搜索wifi
			if (deviceVersion.value != "iOS") {
				changeNetWork();
			}
		}
	};
	// 获取当前路径信息

	// 添加一个辅助函数用于 Base64 到二进制的转换
	const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
	  try {
		  console.log('文件大小：', base64.length);
			return uni.base64ToArrayBuffer(base64);
	  } catch (error) {
	    console.error("Base64 to ArrayBuffer conversion failed:", error);
	    return new ArrayBuffer(0);
	  }
	};
	// 将字符串数组转换为 ArrayBuffer
	const stringArrayToArrayBuffer = (stringArray: string[]): ArrayBuffer => {
	  // 将字符串数组连接成一个字符串，使用分隔符分隔
	  // const combinedString = stringArray.join(',');
	  
	  // 使用 TextEncoder 转换为 Uint8Array
	  const encoder = new TextEncoder();
	  const uint8Array = encoder.encode(stringArray);
	  
	  // 返回 ArrayBuffer
	  return uint8Array.buffer;
	};

	// 基本类型判断
	const checkBasicType = (value: any): string => {
	  return typeof value;
	};
	// 将字符串分割为字符数组
	const stringToCharArray = (str: string): string[] => {
	  return str.split('');
	};
	
	// 将 ArrayBuffer 转换为字符串
	const arrayBufferToString = (arrayBuffer: ArrayBuffer): string => {
	  try {
	    const textDecoder = new TextDecoder('utf-8');
	    return textDecoder.decode(arrayBuffer);
	  } catch (error) {
	    console.error("ArrayBuffer to string conversion failed:", error);
	    return "";
	  }
	};

	// 从源 ArrayBuffer 复制指定范围的数据到目标 ArrayBuffer
	const copyArrayBufferRange = (
	  source: ArrayBuffer, 
	  target: ArrayBuffer, 
	  sourceStart: number = 0, 
	  targetStart: number = 0,
	  length?: number
	): boolean => {
	  try {
	    const sourceView = new Uint8Array(source);
	    const targetView = new Uint8Array(target);
	    
	    // 如果未指定长度，则复制从 sourceStart 到末尾的所有数据
	    const copyLength = length ?? (source.byteLength - sourceStart);
	    
	    // 边界检查
	    if (sourceStart + copyLength > source.byteLength) {
	      console.error("源 ArrayBuffer 范围超出边界");
	      return false;
	    }
	    
	    if (targetStart + copyLength > target.byteLength) {
	      console.error("目标 ArrayBuffer 范围超出边界");
	      return false;
	    }
	    
	    // 执行复制
	    targetView.set(sourceView.subarray(sourceStart, sourceStart + copyLength), targetStart);
	    
	    // console.log(`成功复制 ${copyLength} 字节数据`);
	    return true;
	  } catch (error) {
	    console.error("范围复制 ArrayBuffer 失败:", error);
	    return false; 
	  }
	};
	
	// 统计 ArrayBuffer 中非零字节的数量
	const countNonZeroBytes = (buffer: ArrayBuffer): number => {
	  const uint8Array = new Uint8Array(buffer);
	  let count = 0;
	  
	  for (let i = 0; i < uint8Array.length; i++) {
	    if (uint8Array[i] !== 0) {
	      count++;
	    }
	  }
	  
	  return count;
	};
	
	//
	const arrayBufferToHex2 = (buffer: ArrayBuffer)  => {
		const bytes = new Uint8Array(buffer);
		let hexString = '';
		for (let i = 0; i < bytes.length; i++) {
			hexString += bytes[i].toString(16).padStart(2, '0').toUpperCase() + ' ';
			// 每16个字节换行，便于阅读
			if ((i + 1) % 64 === 0) {
			hexString += '\n';
			}
		}
		console.log(hexString)
		// return hexString.trim();
	};
	
	//复制字符串到ArrayBuffer
	function copyStringToArrayBuffer(str: string, arrayBuffer: ArrayBuffer, offset: number = 0): number {
		// 使用 TextEncoder 将字符串编码为 UTF-8 字节数组
		const encoder = new TextEncoder();
		const encodedData = encoder.encode(str);

		// 检查是否有足够的空间
		if (offset + encodedData.length > arrayBuffer.byteLength) {
		throw new Error('ArrayBuffer space insufficient for the string');
		}

		// 创建视图并复制数据
		const view = new Uint8Array(arrayBuffer);
		view.set(encodedData, offset);

		// 返回写入的字节数
		return encodedData.length; 
	} 
	
	  
	//版本v0.0.1
	// let md5 = "4f5463abab73993b";    
	// let versions = "v0.0.1"  
	// let pack_size = 128304;  
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/1761907290998b85ee9b5.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":128304,"md5_16":"4f5463abab73993b","versions":"v0.0.1","pack_num":320}'
  
	//版本v0.0.2   
	// let md5 = "4f5463abab73993b";
	// let versions = "v0.0.2"   
	// let pack_size = 128304;  
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/1761907401ae866a69d5a.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":128304,"md5_16":"4f5463abab73993b","versions":"v0.0.2","pack_num":320}'
	  
	//https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/1762268975e8d2fdbf180.bin
	//版本v0.0.3
	// let md5 = "4f5463abab73993b";
	// let versions = "v0.0.3"   
	// let pack_size = 128440;  
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/1762269730b7c75047f55.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":128440,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	 
	// let md5 = "4f5463abab73993b";    
	// let versions = "v0.0.1"   
	// let pack_size = 143784; // 143,784
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/17655807410987db47193.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":143784,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	 
	// let md5 = "4f5463abab73993b";
	// let versions = "v0.0.1"    
	// let pack_size = 143848; // 143848  hx-A10251026011.bin_base64.bin
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/17658097146fc4d102388.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":143848,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	//143,784
	
	// let md5 = "4f5463abab73993b";
	// let versions = "v0.0.1"    
	// let pack_size = 143848; // 143848  hx-A10251026012.bin_base64.bin
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/17658033180cb7e2922b5.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":143848,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	
	
	//https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/176727806571f78ccbba8.bin
	let md5 = "4f5463abab73993b";
	let versions = "v0.0.1"    
	let pack_size = 144756; // 144756   hx-A10251026002.bin_base64.bin   130,924
	let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/176761742178bfd43314d.bin';
	let sendDtat_pack_info='{"otp":"ota","len":144756,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	
	// https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/176605325998a15b096fa.bin
	//https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/17659118717a5e532604f.bin
	// let md5 = "4f5463abab73993b";
	// let versions = "v0.0.1"    
	// let pack_size = 144420; // 144420  hx-A10251026009.bin_base64.bin
	// let bin_url = 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/176605325998a15b096fa.bin';
	// let sendDtat_pack_info='{"otp":"ota","len":144420,"md5_16":"4f5463abab73993b","versions":"v0.0.3","pack_num":320}'
	
	// 基础延时函数
	function delay(ms: number): Promise<void> {
	  return new Promise(resolve => setTimeout(resolve, ms));
	}
	// 蓝牙OTA升级 
	const bleOtaUpgrade  = async  ( deviceId : string ) =>  {
		console.log("开始升级");
		
		// uni.showModal({
		//   title: "温馨提示",
		//   content: "开始升级！", 
		//   confirmText: "前往授权",
		//   cancelText: "取消",
		//   // ...
		// })
		blues.showToastOneSecond("开始升级","none"); 
		let onceSize =400		
		//每次发送发400个字节 Math.floor
		// let onceNum = Math.round(blued.blueConfig.binDataLen/onceSize - blued.blueConfig.binDataLen%1); 
		let onceNum = Math.floor(blued.blueConfig.binDataLen/onceSize - blued.blueConfig.binDataLen%1); 
		let endOncesize = blued.blueConfig.binDataLen%onceSize;
		console.log("开始升级" , onceNum);
		blues.showToastOneSecond("开始发送升级包","none");
		if (blued.blueConfig.binDataLen%onceSize)
			onceNum ++;
		// 循环   
		for (let i = 0; i < onceNum; i++) {
		// for (let i = 0; i < 10; i++) {
			// try { 
			blues.showToastOneSecond("发送升级"+i,"none");
			//新建发送缓存  
			let bytes = new ArrayBuffer(500);
			const encoder = new TextEncoder();  
			//写入发送缓存头数据
			let head = "ota_data:"
			head =head+String(onceNum); //写入长度
			head =head+':'; //写入长度
			head =head+String(i); //包数量 
			head =head+':'; //写入长度
			// head =head+String(onceSize); //包数量
			if ( i==(onceNum - 1)  ){
				// sendLen = bytesLen+endOncesize;//countNonZeroBytes(bytes)//获取发送长度
				head =head+String(endOncesize); //包数量
			}
			else{
				// sendLen = bytesLen+onceSize;//countNonZeroBytes(bytes)//获取发送长度
				head =head+String(onceSize); //包数量
			}
			head =head+':'; //写入长度
			console.log( head );
			let headLen = head.length
			// console.log( headLen );
			const encodedText = encoder.encode(head);
			const uint8Array = new Uint8Array(bytes);
			uint8Array.set(encodedText, 0);
			//获取头的长度
			let bytesLen = countNonZeroBytes(bytes)
			// console.log( bytesLen );
			copyArrayBufferRange(blued.blueConfig.binData ,bytes ,(onceSize)*i ,bytesLen , onceSize)
			let sendLen=0
			if ( i==(onceNum - 1)  ){
				sendLen = bytesLen+endOncesize;//countNonZeroBytes(bytes)//获取发送长度
			}
			else{
				sendLen = bytesLen+onceSize;//countNonZeroBytes(bytes)//获取发送长度
			}
			// console.log( sendLen );
			arrayBufferToHex2( bytes )
			// blued.bleSendData(bytes,deviceId,sendLen)
			// console.log(`第${i+1}个数据包发送成功`);
			// sleep(1000); // 等待1秒
				 
			try {
			// 阻塞等待发送完成
			// await bleSendData(dataBuffer, deviceId, dataLength);
				await blued.bleSendData(bytes,deviceId,sendLen)
				// 只有在发送完成后才会执行这里的代码
				// console.log('数据发送完成，可以执行下一步操作');
			} catch (error) {
				blues.showToastOneSecond("发送失败请重启APP后重试","none");
				console.error('发送数据失败:', error);
				// 处理错误情况
			} 
			console.log(`第${i+1}个数据包发送成功`);  
			await delay(10); // 延时1秒
		}
		//发送完毕后关闭蓝牙
		blues.closeInWorkFail(blues.blueConfig.bleConnectDevInfo[1]);
		blues.showToastOneSecond("发送完毕","none");
	}  
	 
	
	  
	 
	//获取升级文件
	const getBin = () => {
		// openLocalFile( 'https://bmwfileres5.bmwax.cn/mqrcode/mqrfile/1749142/1761726131_1045774738_v0.0.1.txt' );

		uni.downloadFile({ 
			// url: 'https://bmwfileres5.bmwax.cn/mqrcode/mqrfile/1749142/1761752631_0083335296_config.txt', // 注意这里的路径是相对于项目根目录的
			// url: 'https://bmwfileres5.bmwax.cn/mqrcode/mqrfile/1749142/1761767028_5469960026_v0.0.1.txt',
			url: bin_url,//v0.0.1
			//url: 'https://images.tuyacn.com/smart/firmware/upgrade/ay1583224021503qnEvf/1761876798707dc578896.bin',//v0.0.1
			// url: 'https://gitee.com/Ilikecoppy/STM32_DMA2D/raw/main/STM32_DMA2D%E6%8A%80%E6%9C%AF.docx',
			success: (res) => {
				console.log('下载代码 ', res.statusCode);
				blues.showToastOneSecond("下载代码","none");
				if (res.statusCode === 200) {
					console.log('下载成功');
					blues.showToastOneSecond("下载成功","none");
					blued.blueConfig.bin = res.tempFilePath;
					console.log('文件已保存到:', blued.blueConfig.bin);
					// 读取二进制文件内容
					// 添加延迟确保文件完全写入
					setTimeout(() => {
						if (blued.blueConfig.bin) {
							readTextFileExample(blued.blueConfig.bin)
							
							// console.log('解码后文件大小：', textDecoder.byteLength);
						}
					}, 1000);
					// 后续处理，例如发送到服务器或者存储在本地
				}
			},
			fail: (res) => {
				// if (res.statusCode === 200) {
				console.log('失败');
				// 后续处理，例如发送到服务器或者存储在本地
				// }
			}
		});
	}
	
	//读取临时文件
	const readTextFileExample = (textContent) => {
		plus.io.requestFileSystem(
			plus.io.PRIVATE_DOC,             // 应用私有目录
			fs => {
				fs.root.getFile(
					textContent,                   // 要读的文件名
					{ create: false },
					fileEntry => {
						fileEntry.file(file => {
							const reader = new plus.io.FileReader();
							reader.onloadend = e => {
								console.log('文件大小：', e.target.result.length);
								const reader2 =  base64ToArrayBuffer(e.target.result)
								console.log('解码后文件大小：', reader2.byteLength);
								// blued.blueConfig.binData.set(reader2);
								blues.showToastOneSecond("文件解码成功","none");
								copyArrayBufferRange( reader2,blued.blueConfig.binData,0,0,reader2.byteLength )
								blued.blueConfig.binDataLen = reader2.byteLength;
								console.log('解码后文件大小：', blued.blueConfig.binData.byteLength , blued.blueConfig.binDataLen);
								bleOtaUpgrade(blued.blueConfig.bleConnectDevInfo[1])
								// return reader2;
							}; 
							reader.readAsText(file, 'utf-8');   
							// reader.readAsBinaryString(file);
						});
					},
					err => console.error('getFile 失败：', err)
				);
			},
			err => console.error('requestFileSystem 失败：', err)
		);

	}

	onShow(() => { //陈阗阗注释掉的，没有wifi这个接口
		

		console.log("搜索的");



		// blues.bleGetUpdateBinData()
		// getBin();
		
		// readBinaryFile(blued.blueConfig.bin)

		// readTextFileExample("12421343")
		// readTextFileExample();

		
		
		//监听
		// 进行上下线监听并对数据进行分发
		uni.$on("deviceConn", (data : any) => {
			console.log("-----------设备上下线通知----------------", data);
			if (
				data.body.device.deviceName == blue.value.device.deviceName &&
				data.body.device.productID == blue.value.device.productID
			) {
				if (data.body.status == 1 && isGetDeviceConn.value == false) {
					isGetDeviceConn.value = true;
					clearTimeout(timer2.value);
					clearInterval(tokenTimer.value);

					setTimeout(() => {
						addNetWorkObj.value.bindDevice.isLoading = false;
						addNetWorkObj.value.bindDevice.content = "设备绑定成功";
						addNetWorkObj.value.bindDevice.isFail = false;
					}, 3000);
				}
			}
		});

		//蓝牙监听
		uni.$on("blue", (res : any) => {
			// console.log("searchDevice页面", res);
			let { type, err, msg, data, curd } = res;

			if (type == "auth") {//适配器没有打开 进行打开适配器
				if (blued.blueConfig.isAdapter == false) {
					//适配器没有打开 进行打开适配器
					blued.openBluetoothAdapter();
				}
			}
			// console.log("蓝牙监听"); 
			// console.log("蓝牙监听" + type);
			if (type == "adapter" && curd == "open" && msg == "ok") {//进行刷新设备啥的
				console.log(
					"===================进行刷新=======================" +
					bleDeviceId.value
				);
				uni.startPullDownRefresh();
			}

			//是否校验蓝牙权限
			if (type == "adapter" && curd == "open" && msg == "fail") {//用户取消授权蓝牙权限
				//用户取消授权蓝牙权限
				proxy.$mixin.methods.saveVuexData("isCheckBleAuth", "false");
				blued.blueConfig.isCheckBleToothAuth = false;
				blued.blueConfig.isOutSideClickCancel = true;
			}

			if (type == "characteristics" && curd == "notify") {//应当是发送数据的东西
				decodeMethod.value = proxy.$tools.judgeDecodeMethod(
					productList.value,
					blue.value.device.productID
				);

				if ((decodeMethod.value = "ecb")) {
					setTimeout(() => {
						senBleToDevice(ecbEncrypt("hi", bleKey.value).encryptedStr, 2); //发送hello
					}, 200);

					if (bleDeviceId.value !== "") {
						senBleToDevice(
							ecbEncrypt("hi", crypto.enc.Utf8.parse(tempBleKey.value))
								.encryptedStr,
							2
						); //发送hello
					}
				} else {
					senBleToDevice(encrypt("hi", bleKey.value).encryptedStr);
				}
			}

			if (type == "connect" && curd == "disconnected") {//我这边进行断开连接
				if (bleDeviceId.value != "") {
					setTimeout(() => {
						console.log("======我这边进行断开连接=======");
						isDissConnet.value = true;
						blued.createBLEConnection(bleDeviceId.value);
					}, 200);
				}
			}

			/*陈阗阗修改的蓝牙适配器搜索和不搜索功能*/
			if (type == "search" && curd == "start") {//应当是 搜索设备初始化一些东西啥的
				console.log("搜索设备初始化一些东西啥的");
				// blues.searchBlueAndConnect("", 600000);
			}
			if (type == "search" && curd == "end") {//应当是 搜索设备初始化一些东西啥的
				console.log("关闭搜索");
			}
			/*陈阗阗修改的蓝牙适配器搜索和不搜索功能*/

			//发送数据接口
			if (type == "send") {
				console.log("发送的内容是： " + data);
				decodeMethod.value = proxy.$tools.judgeDecodeMethod(
					productList.value,
					blue.value.device.productID
				);

				if ((decodeMethod.value = "ecb")) {
					setTimeout(() => {
						senBleToDevice(ecbEncrypt("hi", bleKey.value).encryptedStr, 2); //发送hello
					}, 200);

					if (bleDeviceId.value !== "") {
						senBleToDevice(
							ecbEncrypt(data, crypto.enc.Utf8.parse(tempBleKey.value))
								.encryptedStr,
							2
						); //发送hello
					}
				} else {
					senBleToDevice(encrypt("hi", bleKey.value).encryptedStr);
				}
			}

			if (type == "devices") {//这边是搜索到的设备
				console.log("有设备1");

				if (data.length > 0) {
					//有设备
					console.log("有设备2");
					data.map((item : any) => {
						item.type = item.localName.split("-")[1];
						item.productID = products.all[item.type];
						item.deviceName = item.localName.split("-")[2];
					});
					blue.value.deviceList = data;
					clearTimeout(rotatingTimer.value);
					isRotating.value = false;
					if (clickAddNow.value == true) {
						blue.value.deviceList.map((item : any, index : number) => {
							if (
								item.deviceName == clickAddNowInfo.value.deviceName &&
								item.productID == clickAddNowInfo.value.productID
							) {
								if (
									item.type == "0A" ||
									item.type == "0D" ||
									item.type == "0H"
								) {
									addWiFi(index, "xcx", item);
								} else {
									addWiFi(index, "addBleDevice", item);
								}
							}
						});
					}
				}
				uni.stopPullDownRefresh();
			}


			if (type == "callback") {//设备返回的数据
				//设备返回的数据
				let str = "";
				// 定义接口类型
				interface User {
					otp : string;
					keys : string;
					state : string;
					ClientId : string;
					Username : string;
					Password : string;
					timestamp : number;
					versions : number;
					data : {
						x : [];
						y : [];
						z : [];
					};
				}

				console.log(
					"============接收到设备返回的数据============"//,
					// selIndex.value,
					// blue.value.deviceList.length
				);
				const textDecoder = new TextDecoder('utf-8');
				const str1 = textDecoder.decode((data));
				// const decoder = new TextDecoder('utf-8');
				// console.log("为什么没有数据1  " + data);
				// console.log("为什么没有数据1  " + data.byteLength);
				console.log("有数据  " + str1);
				// console.log("为什么没有数据1  " + textDecoder.decode( (data)) );

				const rxJson : User = JSON.parse(str1);
				// console.log("为什么没有数据1  " + rxJson); 
				console.log("json " + rxJson.otp);

				//json 的操作判断
				switch (rxJson.otp) {
					//获取了手表的鉴权，蓝宇你操作后台登陆绑定啥的
					case "get_keys_ack": {
						console.log("成功获取手环的鉴权信息")
						console.log("ClientId：", rxJson.ClientId)
						console.log("Username：", rxJson.Username)
						console.log("Password：", rxJson.Password)

						/*蓝宇补一下后台登陆绑定鉴权巴拉巴拉的*/
						let myiotBiding = 1;//设置为1能绑定后台
						/*蓝宇补一下后台登陆绑定鉴权巴拉巴拉的*/
						// if (myiotBiding) {
						// 	blues.bleBidingSucceed();
						// }
						// else {
						// 	blues.closeInWorkFail(blues.blueConfig.bleConnectDevInfo[1]);
						// }
						
						
						
						blues.showToastOneSecond("开始发送升级包","none");
						console.log("数据传输完成" + sendDtat_pack_info);
						blues.bleSendDataString( blues.blueConfig.bleConnectDevInfo[1] ,sendDtat_pack_info )
						
						getBin();  
						
					   // blues.closeInWorkFail(blues.blueConfig.bleConnectDevInfo[1]);
					   
					}
					break;

					// (1)连接成功命令返回
					case "cont_ack": {
						//存一下版本号
						blues.blueConfig.bleConnectDevInfo[4] = rxJson.versions;
						//getBin();
					}
					break;

					// 设备发送结束命令
					case "send_end": { 
						
						
						console.log("数据传输完成");
						//判断一下是不是需要OTA升级 
	// 					if (blues.blueConfig.bleConnectDevInfo[4] != versions) {
	// 						//不等于这个版本号就是需要升级 127420
	// 						console.log("数据传输完成" + sendDtat_pack_info);
	// 						blues.bleSendDataString( blues.blueConfig.bleConnectDevInfo[1] ,sendDtat_pack_info )							
	// 						getBin();  
	// 						// blues.closeInWorkFail(blues.blueConfig.bleConnectDevInfo[1]);
	// 						// blues.bleGetUpdateBinData();  
	// 					}  
	// 					else {
							//等于这个版本号就不用升级了，交互完成直接关闭蓝牙
							blues.closeInWorkFail(blues.blueConfig.bleConnectDevInfo[1]);
						// }

					}
					break;

				}


				//下面这个蓝宇你别管他，完全没用的
				if (0) {
					if (selIndex.value != -1 && blue.value.deviceList.length > 0) {
						if (
							blue.value.deviceList[selIndex.value].type == "0I" ||
							blue.value.deviceList[selIndex.value].type == "0J" ||
							blue.value.deviceList[selIndex.value].type == "0E" ||
							blue.value.deviceList[selIndex.value].type == "0F" ||
							blue.value.deviceList[selIndex.value].type == "0K" ||
							blue.value.deviceList[selIndex.value].type == "0L"
						) {
							console.log(
								"============bleDeviceId数据============",
								isDissConnet.value
							);

							if (bleDeviceId.value !== "" && isDissConnet.value == true) {
								try {
									console.log(
										"====这边密钥是啥====",
										proxy.$tools.buf2hex(data),
										tempBleKey.value
									);
									str = ecbDecrypt(
										proxy.$tools.buf2hex(data),
										crypto.enc.Utf8.parse(tempBleKey.value)
									).decryptedStr;
								} catch (e) {
									console.log("=============出现错误=========", e);
									catchNum.value++;
								}

								console.log(
									"============抓取错误的次数================",
									catchNum.value
								);

								if (catchNum.value == 0) {
									bleKey.value = crypto.enc.Utf8.parse(tempBleKey.value);
								} else {
									tempBleKey.value = "yk_secret_663432";
								}

								addNetWorkObj.value.encryptDevice.isLoading = false;
								addNetWorkObj.value.encryptDevice.content = "设备加密成功";
								addNetWorkObj.value.bindDevice.isShow = true;
								addNetWorkObj.value.bindDevice.isLoading = true;
								console.log("===============绑定1=================");
								bleDeviceId.value = "";
								catchNum.value = 0;
								isDissConnet.value = false;
								bindDevices();
							} else {
								if (isGetMD5Nonce.value == true) {
									addNetWorkObj.value.encryptDevice.isLoading = false;
									addNetWorkObj.value.encryptDevice.content = "设备加密成功";
									addNetWorkObj.value.bindDevice.isShow = true;
									addNetWorkObj.value.bindDevice.isLoading = true;

									const encoder = new TextEncoder();
									const buffer = encoder.encode(proxy.$tools.buf2hex(data)); // 将字符串转为 UTF-8 字节数组
									unbindData.value.signature = uni.arrayBufferToBase64(buffer);
									console.log("===============绑定2=================");
									setTimeout(() => {
										bindDevices();
									}, 500);
									isGetMD5Nonce.value = false;
								} else {
									str = ecbDecrypt(
										proxy.$tools.buf2hex(data),
										bleKey.value
									).decryptedStr;
								}
							}
						} else {
							str = new TextDecoder("utf-8").decode(new Uint8Array(data));
							str = str.replace(/\u0000/g, "");
							str = decrypt(confuseDecrypt(str), bleKey.value).decryptedStr;
						}

						console.log("================解析出来的值是啥================", str);

						if (str.includes("hello")) {
							uni.hideLoading();
							if (
								blue.value.deviceList[selIndex.value].type == "0I" ||
								blue.value.deviceList[selIndex.value].type == "0J" ||
								blue.value.deviceList[selIndex.value].type == "0E" ||
								blue.value.deviceList[selIndex.value].type == "0F" ||
								blue.value.deviceList[selIndex.value].type == "0K" ||
								blue.value.deviceList[selIndex.value].type == "0L"
							) {
								addNetWorkObj.value.connectNetwrk.isLoading = false;
								addNetWorkObj.value.connectNetwrk.content = "设备连接蓝牙成功";

								if (addNetWorkObj.value.encryptDevice.isShow == false) {
									addNetWorkObj.value.registerDevice.isShow = true;
									addNetWorkObj.value.registerDevice.isLoading = true;
									clearTimeout(timeOutTimer.value);
								}

								senBleToDevice(ecbEncrypt("hello", bleKey.value).encryptedStr, 2);

								if (addNetWorkObj.value.encryptDevice.isShow == false) {
									addNetWorkObj.value.registerDevice.isLoading = false;
									addNetWorkObj.value.registerDevice.content = "设备注册成功";
									addNetWorkObj.value.encryptDevice.isShow = true;
									addNetWorkObj.value.encryptDevice.isLoading = true;
									console.log("这边加密开始");
									//更新设备配置
									updateDeviceInfo();
								}

								//写入发送hello的加密
							} else {
								hideLoadingText.value = false;
								if (blue.value.wifiList.length == 0) {
									if (connectWifiType.value == "device") {
										//设备配网
										popShow.value = true;
										isXcxWifiConnect.value = false;
										wifiRef.value.showMsg(true);
										console.log("这里3333");
										refreshWifiShow.value = true;
										setTimeout(() => {
											senBleToDevice(encrypt("list", bleKey.value).encryptedStr);
										}, 200);
									} else {
										//手机网络配网
										startWifi();
									}
								}
							}
						}
					}


				}
			}

			if (type == "findDevice") {
				/*这里要写上后台查找是不是可以被绑定
				步骤1：根据 item.deviceName 的设备ID去后台查看是否可以被绑定
				步骤2：可以的话进行BLE蓝牙连接
				步骤3：连接成功后
				*/
				let deviceName = "", bleMac = "";
				deviceName = data[0];
				bleMac = data[1];
				// deviceName = data.localName | data.name;
				// deviceName = data;
				// let deviceName ="1234";
				let findDevice_state = 0;//0就是可以被绑定。1以上就是不能被绑定

				/*蓝宇你补上和后台的沟通*/

				/*蓝宇你补上和后台的沟通*/

				console.log("设备名字： " + deviceName);
				console.log("设备ID： " + bleMac);
				//搜索设备操作
				switch (findDevice_state) {
					//开始连接蓝牙
					case 0: {

						blued.blueConfig.bleStartConnect = true;//标志一下需要连接的标志
						blued.blueConfig.bleStartBinding = true;//标志一下需要绑定的标志
						blued.blueConfig.connectDeviceAddress = bleMac;
						blued.blueConfig.bleConnectDevInfo[0] = deviceName;
						blued.blueConfig.bleConnectDevInfo[1] = bleMac;
						blues.createBleConnection(blued.blueConfig.connectDeviceAddress)
					}
						break;

					//其他值就默认为没绑定或者其他情况
				}
			}
			if (type == "error") {
				console.log("home错误", err, msg);
			}
		});


		//启动蓝牙功能的
		//判断是不是没打开蓝牙的
		if (
			blued.blueConfig.isAuthBlue == false ||
			blued.blueConfig.isAuthLocalMap == false ||
			blued.blueConfig.openBlePermission == false
		) {
			blued.blueConfig.openBlePermission = true;
			console.log("C栋");
			// blued.checkBlueAuth();
		}
		blued.checkBlueAuth();
		if (blued.blueConfig.isAdapter == true) {
			console.log("是会走这边");
			uni.startPullDownRefresh();
		}

		// blued.bleOpen();

		//监听获取小程序的WIFI列表
		// monitorWifiList();
	});

	const deviceGetNetworkTimer = ref();

	const initAddWifi = () => {
		addNetWorkObj.value = {
			deviceGetNetwrk: {
				//设备获取Wi-Fi信息
				isLoading: false,
				isShow: false,
				content: "正在向设备WIFI信息..."
			},
			deviceGetIp: {
				//设备获取到ip地址
				isLoading: false,
				isShow: false,
				content: "设备正在连接WIFI中...",
				isFail: false, //连接网络失败
				failContent: "网络连接失败，请检查WIFI密码是否正确"
			},
			connectNetwrk: {
				//连接网络
				isLoading: false,
				content: "设备正在连接服务器中...",
				isShow: false,
				isFail: false, //连接网络失败
				failContent: "网络连接失败，请检查WIFI密码是否正确"
			},
			registerDevice: {
				//注册设备
				isLoading: false,
				content: "设备正在注册中...",
				isShow: false
			},
			encryptDevice: {
				//加密设备
				isLoading: false,
				content: "设备正在加密中...",
				isShow: false
			},
			bindDevice: {
				//绑定设备
				isLoading: false,
				content: "设备正在绑定中...",
				isShow: false,
				isFail: true
			}
		};
	};

	const startWifi = () => {
		//启动WIFI
		uni.startWifi({
			success: (res) => {
				console.log("启动wifi 成功", res);
			},
			fail: (err) => {
				console.error("启动wifi 失败", err);
				uni.showToast({
					title: err.errMsg,
					icon: "error"
				});
			}
		});

		//获取连接wifi信息
		uni.getConnectedWifi({
			success: (res) => {
				if (res.wifi !== null) {
					wifiRef.value.showMsg();
					isXcxWifiConnect.value = true;
					isConnectWifi.value = res.wifi.SSID;
					pwdPlaceholder.value = '请输入"' + res.wifi.SSID + '"的密码';
					senBleToDevice(
						encrypt("ssid+" + res.wifi.SSID, bleKey.value).encryptedStr
					);
					getRemberPwd();
				}
			},
			fail: (err) => {
				isXcxWifiConnect.value = false;
				wifiRef.value.showMsg(true);
				console.log("这里11111", err);
				if (err.errno == 1505005 || err.errno == 1505002) {
					tipsRef.value.showMsg();
					tipText.value = "请前往连接WI-FI";
				}
				if (err.errno == 1505003) {
					tipsRef.value.showMsg();
					tipText.value = "请打开手机的位置信息";
				}
			}
		});
	};

	const getRemberPwd = () => {
		if (rememberWifiInfo.value.isRememberPwd == true) {
			let findIndex = rememberWifiInfo.value.wifiList.findIndex((item : any) => {
				return item.wifiName == isConnectWifi.value;
			});

			if (findIndex > -1) {
				wifiPassWord.value = rememberWifiInfo.value.wifiList[findIndex].wifiPwd;
			} else {
				wifiPassWord.value = "";
			}
		}
	};

	const blue = ref<blueInter>({
		deviceList: [],
		device: {
			productID: "",
			deviceName: "",
			iosDeviceId: "",
			androidDeviceId: "",
			blueName: "",
			isBle: false
		},
		wifiList: [],
		showWifi: false
	});

	interface blueInter {
		deviceList : Array<{
			name : string;
			advMac : string;
			RSSI : number;
			iosDeviceId : string;
			androidDeviceId : string;
			isLoading : boolean;
			localName : string;
			type : string;
		}>;
		showWifi : boolean;
		device : {
			productID : string;
			deviceName : string;
			iosDeviceId : string;
			androidDeviceId : string;
			blueName : string;
			isBle : boolean;
		};
		wifiList : Array<{ name : string; rssi : number | string }>;
	}

	const wifiRef = ref();
	const clickIndex = ref(-1);
	const connectWifi = (item : any, index : number) => {
		clickIndex.value = index;
		wifiPassWord.value = "";
		if (deviceVersion.value != "iOS") {
			//Android调用wifi列表
			isConnectWifi.value = item.name;
			popShow.value = false;
		}
		pwdPlaceholder.value = '请输入"' + item.name + '"的密码';
		senBleToDevice(encrypt("ssid+" + item.name, bleKey.value).encryptedStr);
		getRemberPwd();
	};
	const wifiPassWord = ref("");
	const getWifiPassWord = (event) => {
		wifiPassWord.value = event.detail.value;
	};

	const mPopMsgRef = ref();

	//获取wifi密码
	const wifiConfirm = () => {
		addNetWorkObj.value.title = "正在努力配网中，请耐心等待...";
		if (wifiPassWord.value) {
			senBleToDevice(
				encrypt("pwd+" + wifiPassWord.value, bleKey.value).encryptedStr
			);
			netWorkPop.value = true;
			addNetWorkObj.value.deviceGetNetwrk.isShow = true;
			addNetWorkObj.value.deviceGetNetwrk.isLoading = true;
		} else {
			mPopMsgRef.value.init(
				proxy.$t("password_cannot_empty"),
				imageUrl.value + "/pop_error.svg"
			);
		}
		deviceTimerOut();
		popShow.value = false;
	};

	const timeOutTimer = ref();

	const deviceTimerOut = () => {
		timeOutTimer.value = setTimeout(() => {
			blue.value.wifiList = [];
			wifiPassWord.value = "";

			if (addNetWorkObj.value.connectNetwrk.isShow == true) {
				addNetWorkObj.value.connectNetwrk.isLoading = false;
				addNetWorkObj.value.connectNetwrk.isFail = true;
				addNetWorkObj.value.connectNetwrk.failContent =
					"设备连接服务器失败，请重试";
			}

			if (addNetWorkObj.value.deviceGetIp.isShow == true) {
				addNetWorkObj.value.deviceGetIp.isLoading = false;
				addNetWorkObj.value.deviceGetIp.isFail = true;
				addNetWorkObj.value.deviceGetIp.failContent =
					"设备连接WI-FI失败，请重试";
			}
		}, 90000);
	};

	const changePwd = ref(true);

	const showPWD = () => {
		if (changePwd.value) {
			//连接成功需要跳转到连接设备的页面
			changePwd.value = false;
		} else {
			changePwd.value = true;
		}
	};

	//弱绑定
	const weakBinding = (type : string) => {
		let data = {
			deviceName: blue.value.device.deviceName,
			productID: blue.value.device.productID,
			self: true
		};
		unbindDevices(data, "weak", type);
	};

	//中绑定
	const middleBinding = (type : string) => {
		unbindData.value.deviceName = blue.value.device.deviceName;
		unbindData.value.productID = blue.value.device.productID;

		console.log("中绑定的值", unbindData.value);

		unbindDevices(unbindData.value, "middle", type);
	};

	//解绑设备
	const unbindDevices = (data : any, type : string, types : string) => {
		proxy.$mixin.methods
			.getApis()
			.unbindDevice(data)
			.then((res : any) => {
				if (res.code == 200) {
					if (type == "middle") {
						senBleToDevice(
							ecbEncrypt("change_ok", bleKey.value).encryptedStr,
							2
						);
						bleKey.value = crypto.enc.Utf8.parse(tempBleKey.value);
					}
					if (types == "4G") {
						bind4gBleDevice();
					} else {
						console.log("===============绑定3=================");
						bindDevices();
					}
				}
			});
	};

	const updateDeviceAddress = () => {
		proxy.$mixin.methods
			.getApis()
			.deviceUpdate({
				self: true,
				hideLoading: true,
				position: {
					longitude: blued.blueConfig.longitude,
					latitude: blued.blueConfig.latitude
				},
				deviceName: blue.value.device.deviceName,
				productID: blue.value.device.productID
			})
			.then((res : any) => {
				console.log("更新设备成功", res);
				if (res.code == 200) {
					let bleKeys = tempBleKey.value.split("_")[2];
					console.log("发送蓝牙的秘钥", bleKey.value);

					if (
						blue.value.device.productID == "010" ||
						blue.value.device.productID == "00a" ||
						blue.value.device.productID == "011"
					) {
						senBleToDevice(
							ecbEncrypt("change_ok", bleKey.value).encryptedStr,
							2
						);
						bleKey.value = crypto.enc.Utf8.parse(tempBleKey.value);
					}

					proxy.$mixin.methods
						.getApis()
						.propertySend({
							data: JSON.stringify({ ble_key: bleKeys }),
							deviceName: blue.value.device.deviceName,
							productID: blue.value.device.productID,
							shadowControl: 3,
							self: true,
							hideLoading: true,
							hideToast: true
						})
						.then((res : any) => {
							console.log("保存看呀秘钥", res);
							if (res.code == 200) {
								uni.hideLoading();

								if (
									blue.value.device.productID == "010" ||
									blue.value.device.productID == "00a" ||
									blue.value.device.productID == "00j" ||
									blue.value.device.productID == "00i" ||
									blue.value.device.productID == "011"
								) {
									addNetWorkObj.value.bindDevice.isLoading = false;
									addNetWorkObj.value.bindDevice.content = "设备绑定成功";
									addNetWorkObj.value.bindDevice.isFail = false;
								} else {
									setTimeout(() => {
										addNetWorkObj.value.bindDevice.isLoading = false;
										addNetWorkObj.value.bindDevice.content = "设备绑定成功";
										addNetWorkObj.value.bindDevice.isFail = false;
									}, 10000);
								}
							}
						})
						.catch((err : any) => {
							console.log("这边怎么会出错", err);
						});
				}
			});
	};

	// 添加旋转状态控制
	const isRotating = ref(false);
	const rotatingTimer = ref(null);
	// 处理点击旋转
	const handleRotateClick = () => {
		clearTimeout(rotatingTimer.value);
		blue.value.deviceList = [];
		isRotating.value = true;
		uni.startPullDownRefresh();
		// 3秒后停止旋转
		isRotating.value = true;
	};
</script>
<style lang="scss" scoped>
	:deep(::-webkit-scrollbar) {
		display: none;
		width: 0;
		height: 0;
	}

	.search-device-box {
		width: 686upx;
		background: #f1f1f1;
		padding: 32upx;
		height: 95vh;
	}

	.search-device-t4 {
		width: 638upx;
		height: 56upx;
		color: rgba(0, 0, 0, 0.63);
		font-size: 32upx;
		font-weight: 1000;
		text-align: center;
	}

	.search-update-mask {
		background: rgba(0, 0, 0, 0.4);
		width: 100vw;
		height: 100vh;
		opacity: 1;
		position: fixed;
		left: 0;
		bottom: 0;
		display: flex;
		flex-direction: row;
		justify-content: center;
		z-index: 1;
	}

	.search-update-content-box {
		width: 95%;
		height: 62%;
		padding: 32upx;
		bottom: 0;
		background: #ffffff;
		border-top-right-radius: 50upx;
		border-top-left-radius: 50upx;
		position: fixed;
	}

	.search-msg-jd {
		width: 420upx;
		height: 22upx;
		border-radius: 24upx;
		background: rgb(217, 217, 217);
		overflow: hidden;
		margin-left: 24upx;
	}

	.search-msg-jda {
		width: 420upx;
		position: relative;
		height: 22upx;
		border-radius: 24upx;
		background: rgb(79, 152, 255);
		/* position: absolute; */
	}

	.search-msg-jdt {
		color: rgb(0, 0, 0);
		font-size: 28upx;
		font-weight: 700;
		line-height: 36upx;
		margin-left: 72upx;
	}

	.search-device-top-box {
		border-radius: 24upx;
	}

	.search-device-list-item-box {
		background: #ffffff;
		margin: 24upx 24upx 0;
		padding-bottom: 16upx;
		border-bottom: 1upx solid rgba(0, 0, 0, 0.1);
	}

	.search-device-list-item-box:last-child {
		border-bottom: none;
	}

	.search-device-t1 {
		color: rgba(0, 0, 0, 0.9);
		font-size: 28upx;
		font-weight: 1000;
	}

	.contentWifi-btn {
		width: 150rpx;
		height: 75rpx;
		background-color: rgb(79, 152, 255);
		border-radius: 16upx;
		color: white;
		font-size: 28upx;
		font-weight: 1000;
	}

	.contentWifi-btn2 {
		width: 120upx;
		background-color: rgba(104, 177, 255, 0.68);
		border-radius: 16upx;
		color: white;
		font-size: 28upx;
		font-weight: 1000;
	}

	.search-refresh {
		padding: 10upx 20upx 10upx 20upx;
		border-radius: 16upx;
		background-color: #4e97fd;
		color: #ffffff;
		font-size: 28upx;
		font-weight: 500;
		margin-left: 30upx;
	}

	.search-device-t2 {
		color: rgb(79, 152, 255);
		font-size: 28upx;
		font-weight: 800;
		line-height: 48upx;
	}

	.search-device-t3 {
		color: rgb(81, 81, 81);
		font-size: 40upx;
		font-weight: 1000;
		margin-left: 16upx;
	}

	.search-device-t5 {
		color: rgb(145, 145, 145);
		font-size: 28upx;
		font-weight: 1000;
	}

	.search-device-title-box {
		margin-left: 24upx;
	}

	.search-device-title-list-box {
		height: 128rpx;
	}

	.search-device-img2 {
		width: 260upx;
		height: 260upx;
		margin-top: 32upx;
	}

	.search-device-img3 {
		width: 24upx;
		height: 24upx;
		margin-top: 5upx;
	}

	.search-device-list-box {
		width: 686upx;
		margin-top: 32upx;
		background: white;
		border-radius: 24upx;
		margin-bottom: 32upx;
	}

	.search-device-mask {
		width: 100vw;
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		background: rgba(0, 0, 0, 0.4);
		z-index: 5;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
	}

	.search-device-mask1 {
		width: 100vw;
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		background: rgba(0, 0, 0, 0.4);
		z-index: 4;
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: center;
	}

	.search-device-pop-box {
		width: 558upx;
		padding: 32upx;
		background: #ffffff;
		border-radius: 24upx;
		position: relative;
	}

	.search-device-wifi-box {
		width: 558upx;
		margin-top: 24upx;
	}

	.search-device-img4 {
		width: 32upx;
		height: 32upx;
		margin-top: 10upx;
	}

	.search-device-wifi-item-box {
		width: 100%;
		margin-left: 24upx;
		padding-bottom: 16upx;
	}

	.search-device-input {
		width: 490upx;
		background: rgb(243, 243, 243);
		border-radius: 24upx;
		font-size: 28upx;
	}

	.search-device-changepwd-box {
		width: 15%;
		height: 90upx;
	}

	input {
		padding-top: 24upx;
		padding-bottom: 24upx;
		padding-left: 16upx;
	}

	.setting-btn-no {
		width: 100%;
		height: 75upx;
		line-height: 88upx;
		text-align: center;
		border-radius: 44upx;
		font-size: 32upx;
		color: rgb(255, 255, 255);
		margin-bottom: 16upx;
		background: rgb(193, 223, 255);
	}

	.setting-btn-ok {
		width: 100%;
		height: 75upx;
		line-height: 88upx;
		text-align: center;
		border-radius: 44upx;
		font-size: 32upx;
		color: rgb(255, 255, 255);
		background: rgb(79, 152, 255);
		margin-bottom: 16upx;
	}

	.search-update-img {
		width: 56upx;
		height: 56upx;
		position: absolute;
		margin-top: -16upx;
	}

	.search-device-wifiPwd-choice {
		width: 36upx;
		height: 36upx;
		border-radius: 50%;
		border: 1upx solid rgba(0, 0, 0, 0.26);
	}

	.search-device-wifiPwd-choice-ac {
		width: 26upx;
		height: 26upx;
		background: rgb(79, 152, 255);
		border-radius: 50%;
	}

	.search-device-circle {
		width: 36upx;
		height: 36upx;
		border-radius: 50%;
		border: 1upx solid rgba(0, 0, 0, 0.26);
	}

	.search-device-circle-ac {
		width: 26upx;
		height: 26upx;
		background: rgb(79, 152, 255);
		border-radius: 50%;
	}

	.loading-img {
		width: 48upx;
		height: 48upx;
		margin-right: 24upx;
		animation: rotate 1s linear infinite;
		/* 动画名称、时长、速度曲线、循环 */
	}

	.loading-finish-img {
		width: 48upx;
		height: 48upx;
		margin-right: 24upx;
	}

	.loading-text {
		font-weight: bold;
		font-size: 34upx;
		color: #999999;
	}

	.loading-fail-text {
		font-weight: bold;
		font-size: 34upx;
		color: #fa523f;
	}

	.loading-finish-text {
		font-weight: bold;
		font-size: 34upx;
		color: rgb(79, 152, 255);
	}

	.loading-title {
		font-weight: bold;
		font-size: 40upx;
		margin-top: 32upx;
		margin-bottom: 32upx;
		color: rgb(79, 152, 255);
		text-align: center;
	}

	.netWork-loading-btn {
		align-items: center;
		width: 90%;
		background-color: rgb(79, 152, 255);
		border-radius: 20upx;
		position: fixed;
		color: #ffffff;
		bottom: 100rpx;
	}

	@keyframes rotate {
		0% {
			transform: rotate(0deg);
		}

		100% {
			transform: rotate(360deg);
		}
	}

	.rotate-animation {
		animation: rotate 1.5s linear infinite;
	}

	@keyframes rotate {
		from {
			transform: rotate(0deg);
		}

		to {
			transform: rotate(360deg);
		}
	}
</style>