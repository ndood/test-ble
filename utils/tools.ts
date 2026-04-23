/* eslint-disable */
// ==========================================================================
// 日期：2024-01-16 18:34:20
// 路径: /utils/tools.ts
// 作者：liukaiming
// desc:工具类封装
// company:福建合创网络科技有限公司
// ==========================================================================

declare const wx: {
	canIUse?: (api: string) => boolean
	getFileSystemManager?: () => {
		writeFile(options: {
			filePath: string
			data: string
			encoding: "base64"
			success?: () => void
			fail?: (err : any) => void
		}) : void
	}
	env?: {
		USER_DATA_PATH?: string
	}
} | undefined

const biggerThan = (baseline : string, current : string) => {
	const normalize = (version : string) => version.split(".").map(segment => Number(segment) || 0)
	const baseArr = normalize(baseline)
	const curArr = normalize(current)
	const len = Math.max(baseArr.length, curArr.length)
	for (let i = 0; i < len; i++) {
		const base = baseArr[i] ?? 0
		const cur = curArr[i] ?? 0
		if (cur > base) {
			return true
		}
		if (cur < base) {
			return false
		}
	}
	return true
}

/**
 * 展示加载效果
 *
 * @param show 是否展示
 * @param title 提示信息
 */
function loading(show : boolean, title = "加载中...") {
	if (show) {
		uni.showLoading({ title });
	} else {
		uni.hideLoading();
	}
}

/**
 * 展示提示消息
 *
 * @param title 提示消息
 * @param icon
 */
function toast(title : string, icon : "success" | "loading" | "none" | undefined = "none") {
	uni.showToast({
		icon,
		title,
	});
}

/**
 * 弹窗展示消息
 *
 * @param content
 * @param title 提示消息
 * @param showCancel
 * @param success
 * @param error
 */
function message(content : string = '温馨提示', title : string = '温馨提示', showCancel : boolean = true, success : () => void, error : () => void) {
	uni.showModal({
		title,
		content,
		showCancel: true,
		cancelText: "取消",
		confirmText: "确定",
		success: ({ confirm, cancel }) => {
			if (confirm) {
				success()
			}
			if (cancel) {
				error()
			}
		}
	})
}


/**
 * 获取标准化的Date实例
 *
 * 时间字符串有两个标准:
 * ISO 8601标准: YYYY-MM-DDThh:mm:ss
 * RFC2822标准: YYYY/MM/DD HH:MM:SS ± timezon(时区用4位数字表示)
 *
 * IOS new Date支持标准的ISO 8601与RFC2822时间字符串，但是如: 2017-08-25 19:13:00这种字符串直接new Date会返回null
 *
 * @param dateStr
 */
export function getStandardDate(dateStr : string) : Date {
	let date = new Date(dateStr);

	// 先尝试直接new，如果不合法再继续走
	// @ts-ignore

	if (!isNaN(date)) {
		return date;
	}

	try {
		let arr : string[] = dateStr.split(/[-+ :T.]/);
		arr = arr.map(row => row.replace(/\D/g, ''));

		date = new Date();

		date.setFullYear(Number(arr[0]));
		date.setMonth(Number(arr[1]) - 1);
		date.setDate(Number(arr[2]));
		date.setHours(Number(arr[3]) || 0);
		date.setMinutes(Number(arr[4]) || 0);
		date.setSeconds(Number(arr[5]) || 0);
		date.setMilliseconds(Number(arr[6]) || 0);
		return date;
	} catch (err) {
		console.error(err);
		return new Date(dateStr);
	}
}

/**
 * 格式化时间
 *
 * dd - 天
 * mm - 月
 * yyyy - 年
 * hh - 小时
 * MM - 分钟
 * ss - 秒
 *
 * @param {*} [date]
 * @param [pattern]
 * @return {Date}
 */
export const getDate = (date : any) : Date => {
	if (!(date instanceof Date)) {
		if (typeof date === 'string') {
			date = getStandardDate(date);
		} else if (typeof date === 'number') {
			if (String(date).length === 10) {
				date = Math.floor(date * 1000);
			}
			date = new Date(date);
		} else {
			date = new Date();
		}
	}
	return date;
}

// 计算文字字节数
const bytesCount = (str : string) => {
	let cnt = 0;
	for (let i = 0; i < str.length; i++) {
		const c = str.charAt(i);
		if (/^[\u0000-\u00ff]$/.test(c)) {
			cnt++;
		} else {
			cnt += 2;
		}
	}
	return cnt;

}

function base64ToPath(base64 : any) {
	return new Promise(function (resolve, reject) {
		if (typeof window === "object" && "document" in window) {
			base64 = base64.split(",");
			const type = base64[0].match(/:(.*?);/)[1];
			const str = atob(base64[1]);
			let n = str.length;
			const array = new Uint8Array(n);
			while (n--) {
				array[n] = str.charCodeAt(n);
			}
			return resolve(
				(window.URL || window.webkitURL).createObjectURL(
					new Blob([array], { type: type })
				)
			);
		}
		let extName = base64.match(/data\:\S+\/(\S+);/);
		if (extName) {
			extName = extName[1];
		} else {
			reject(new Error("base64 error"));
		}
		const fileName = Date.now() + 1 + "." + extName;
		if (typeof plus === "object") {
			const basePath = "_doc";
			const dirPath = "uniapp_temp";
			const filePath = basePath + "/" + dirPath + "/" + fileName;
			if (
				!biggerThan(
					plus.os.name === "Android" ? "1.9.9.80627" : "1.9.9.80472",
					plus.runtime.innerVersion
				)
			) {
				plus.io.resolveLocalFileSystemURL(
					basePath,
					function (entry) {
						entry.getDirectory(
							dirPath,
							{
								create: true,
								exclusive: false,
							},
							function (entry) {
								entry.getFile(
									fileName,
									{
										create: true,
										exclusive: false,
									},
									function (entry) {
										entry.createWriter(function (writer) {
											writer.onwrite = function () {
												resolve(filePath);
											};
											writer.onerror = reject;
											writer.seek(0);
											writer.writeAsBinary(
												base64.replace(
													/^data:\S+\/\S+;base64,/,
													""
												)
											);
										}, reject);
									},
									reject
								);
							},
							reject
						);
					},
					reject
				);
				return;
			}
			const bitmap = new plus.nativeObj.Bitmap(fileName);
			bitmap.loadBase64Data(
				base64,
				function () {
					bitmap.save(
						filePath,
						{},
						function () {
							bitmap.clear();
							resolve(filePath);
						},
						function (error) {
							bitmap.clear();
							reject(error);
						}
					);
				},
				function (error) {
					bitmap.clear();
					reject(error);
				}
			);
			return;
		}
		if (typeof wx === "object" && wx?.canIUse?.("getFileSystemManager")) {
			const userDataPath = wx?.env?.USER_DATA_PATH || (uni as any)?.env?.USER_DATA_PATH || ""
			const filePath = (userDataPath ? userDataPath + "/" : "") + fileName;
			uni.getFileSystemManager().writeFile({
				filePath: filePath,
				data: base64.replace(/^data:\S+\/\S+;base64,/, ""),
				encoding: "base64",
				success: function () {

					console.log("filePath", filePath)

					resolve(filePath);
				},
				fail: function (error) {
					reject(error);
				},
			});
			return;
		}
		reject(new Error("not support"));
	});
}




// 解析markdown语法为html
const markdownToHTML = (markdownContent : string) => {
	// 处理标题
	markdownContent = markdownContent.replace(/^#\s(.*)$/gm, '<h1>$1</h1>');
	markdownContent = markdownContent.replace(/^##\s(.*)$/gm, '<h2>$1</h2>');
	markdownContent = markdownContent.replace(/^###\s(.*)$/gm, '<h3>$1</h3>');
	markdownContent = markdownContent.replace(/^####\s(.*)$/gm, '<h4>$1</h4>');
	markdownContent = markdownContent.replace(/^#####\s(.*)$/gm, '<h5>$1</h5>');
	markdownContent = markdownContent.replace(/^######\s(.*)$/gm, '<h6>$1</h6>');

	// 处理加粗、斜体、删除线
	markdownContent = markdownContent.replace(/\*\*(.*)\*\*/gm, '<strong>$1</strong>');
	markdownContent = markdownContent.replace(/__(.*)__/gm, '<strong>$1</strong>');
	markdownContent = markdownContent.replace(/\*(.*)\*/gm, '<em>$1</em>');
	markdownContent = markdownContent.replace(/_(.*)_/gm, '<em>$1</em>');
	markdownContent = markdownContent.replace(/~~(.*)~~/gm, '<del>$1</del>');

	// 处理链接和图片
	markdownContent = markdownContent.replace(/\[(.*?)\]\((.*?)\)/gm, '<a href="$2" rel="external nofollow" >$1</a>');
	markdownContent = markdownContent.replace(/!\[(.*?)\]\((.*?)\)/gm, '<img src="$2" alt="$1">');

	// 处理行内代码和代码块
	markdownContent = markdownContent.replace(/`(.*?)`/gm, '<code>$1</code>');
	markdownContent = markdownContent.replace(/```([\s\S]*?)```/gm, '<pre>$1</pre>');

	// 处理换行
	markdownContent = markdownContent.replace(/\n/g, "<br>");

	return markdownContent;
}

//  时间戳转换成年月日时分秒
const timestampToDate = (time : number) => {
	const date : Date = new Date(time)
	const Y : string = date.getFullYear() + '/'
	const M : string = (date.getMonth() + 1 < 10 ? '0' + (date.getMonth() + 1) : date.getMonth() + 1) + '/'
	const D : string = (date.getDate() < 10 ? '0' + date.getDate() : date.getDate()) + ' '
	const h : string = (date.getHours() < 10 ? '0' + date.getHours() : date.getHours()) + ':'
	const m : string = (date.getMinutes() < 10 ? '0' + date.getMinutes() : date.getMinutes()) + ':'
	const s : string = date.getSeconds() < 10 ? '0' + date.getSeconds() : String(date.getSeconds())
	return Y + M + D + h + m + s
}


//  时间戳转换成月日时分
const timestampToDates = (time : number) => {
	const date : Date = new Date(time)
	const Y : string = date.getFullYear() + '/'
	const M : string = (date.getMonth() + 1 < 10 ? '0' + (date.getMonth() + 1) : date.getMonth() + 1) + '/'
	const D : string = (date.getDate() < 10 ? '0' + date.getDate() : date.getDate()) + ' '
	const h : string = (date.getHours() < 10 ? '0' + date.getHours() : date.getHours()) + ':'
	const m : string = date.getMinutes() < 10 ? '0' + date.getMinutes() : String(date.getMinutes())
	return M + D + h + m
}




//  秒转换成年月日时分秒
const secondsToDate = (time : number) => {
	const date : Date = new Date(time * 1000)
	const Y : string = date.getFullYear() + '/'
	const M : string = (date.getMonth() + 1 < 10 ? '0' + (date.getMonth() + 1) : date.getMonth() + 1) + '/'
	const D : string = (date.getDate() < 10 ? '0' + date.getDate() : date.getDate()) + ' '
	const h : string = (date.getHours() < 10 ? '0' + date.getHours() : date.getHours()) + ':'
	const m : string = (date.getMinutes() < 10 ? '0' + date.getMinutes() : date.getMinutes()) + ':'
	const s : string = date.getSeconds() < 10 ? '0' + date.getSeconds() : String(date.getSeconds())
	return Y + M + D + h + m + s
}


//年月日时分秒转秒
const DateToSeconds = (year : any, month : any, day : any, hour : any, minute : any) => {
	// JavaScript的Date对象月份是从0开始的，所以需要减1
	const date = new Date(year, month - 1, day, hour, minute);
	// 返回自Unix纪元以来的毫秒数，然后除以1000转换为秒
	return date.getTime() / 1000;
}



const buf2hex = (buffer : Array<number>) => {
	return Array.prototype.map.call(new Uint8Array(buffer), x => ('00' + x.toString(16)).slice(-2)).join('');
}



const string2Hex = (str : string) => {
	str = str.toLowerCase();
	let newBuffer = new ArrayBuffer(str.length / 2);
	let hexBuffer = new Uint8Array(newBuffer, 0);
	let h = 0,
		l = 0;
	for (let i = 0; i < str.length / 2; i++) {
		h = str.charCodeAt(2 * i);

		l = str.charCodeAt(2 * i + 1);
		if (48 <= h && h <= 57) {
			h = h - 48;
		} else {
			h = h - 97 + 10;
		}
		if (48 <= l && l <= 57) {
			l = l - 48;
		} else {
			l = l - 97 + 10;
		}
		hexBuffer[i] = h * 16 + l;
	}
	return hexBuffer;
}


const ab2hex = (buffer : any) => {
	const hexArr = Array.prototype.map.call(
		new Uint8Array(buffer),
		function (bit : any) {
			return ('00' + bit.toString(16)).slice(-2)
		}
	)
	return hexArr.join('')
}

const hexCharCodeToStr = (hexCharCodeStr : string) => {
	var trimedStr = hexCharCodeStr.trim();
	var rawStr = trimedStr.substr(0, 2).toLowerCase() === "0x" ? trimedStr.substr(2) : trimedStr;
	var len = rawStr.length;
	if (len % 2 !== 0) {
		alert("存在非法字符!");
		return "";
	}
	var curCharCode;
	var resultStr = [];
	for (var i = 0; i < len; i = i + 2) {
		curCharCode = parseInt(rawStr.substr(i, 2), 16);
		resultStr.push(String.fromCharCode(curCharCode));
	}
	return resultStr.join("");
}
const buf2str2 = (buffer : any) => {
	let resHex = ab2hex(buffer)
	console.log(resHex, "hex字符")
	// 最后将16进制转换为ascii码，就能看到对应的结果
	let result = hexCharCodeToStr(resHex)
	console.log(result, "最终解析")
	return result
}

const buf2str = (buffer : Array<number>) => {
	const encodedString = String.fromCodePoint.apply(null, new Uint8Array(buffer));
	const decodedString : string = decodeURIComponent(escape(encodedString));//没有这一步中文会乱码
	return decodedString
}

const strToArraybuffer = (typeNum : string | number = 0x53, subCMD : number = 4, data : Array<number> = []) => {
	const buffer = new ArrayBuffer(20)
	const bufView = new Uint8Array(buffer)
	const typeByte = typeof typeNum === "string" ? parseInt(typeNum, 10) : typeNum
	bufView[0] = Number.isNaN(typeByte) ? 0 : typeByte & 0xff // 指令1
	const secondByte = subCMD ? subCMD : data.length
	bufView[1] = secondByte // 指令2
	for (let i = 0; i < 18; i++) { // 3-18位值（一共20，我这里不满20位补0）
		const item = data[i]
		bufView[2 + i] = typeof item === "number" ? item : 0
	}
	return buffer
}


const stringToUint8Array = (string : string) => {
	let pos = 0;
	const len = string.length;
	const out = [];
	let at = 0; // output position
	let tlen = Math.max(32, len + (len >> 1) + 7); // 1.5x size
	let target = new Uint8Array((tlen >> 3) << 3); // ... but at 8 byte offset
	while (pos < len) {
		let value = string.charCodeAt(pos++);
		if (value >= 0xd800 && value <= 0xdbff) {
			// high surrogate
			if (pos < len) {
				const extra = string.charCodeAt(pos);
				if ((extra & 0xfc00) === 0xdc00) {
					++pos;
					value = ((value & 0x3ff) << 10) + (extra & 0x3ff) + 0x10000;
				}
			}
			if (value >= 0xd800 && value <= 0xdbff) {
				continue; // drop lone surrogate
			}
		}
		// expand the buffer if we couldn't write 4 bytes
		if (at + 4 > target.length) {
			tlen += 8; // minimum extra
			tlen *= (1.0 + (pos / string.length) * 2); // take 2x the remaining
			tlen = (tlen >> 3) << 3; // 8 byte offset
			const update = new Uint8Array(tlen);
			update.set(target);
			target = update;
		}
		if ((value & 0xffffff80) === 0) { // 1-byte
			target[at++] = value; // ASCII
			continue;
		} else if ((value & 0xfffff800) === 0) { // 2-byte
			target[at++] = ((value >> 6) & 0x1f) | 0xc0;
		} else if ((value & 0xffff0000) === 0) { // 3-byte
			target[at++] = ((value >> 12) & 0x0f) | 0xe0;
			target[at++] = ((value >> 6) & 0x3f) | 0x80;
		} else if ((value & 0xffe00000) === 0) { // 4-byte
			target[at++] = ((value >> 18) & 0x07) | 0xf0;
			target[at++] = ((value >> 12) & 0x3f) | 0x80;
			target[at++] = ((value >> 6) & 0x3f) | 0x80;
		} else {
			// FIXME: do we care
			continue;
		}
		target[at++] = (value & 0x3f) | 0x80;
	}
	return target.slice(0, at);
}



const versionCompare = (ver1 : string, ver2 : string) => {
	const version1pre = parseFloat(ver1)
	const version2pre = parseFloat(ver2)
	const version1next = parseInt(ver1.replace(version1pre + ".", ""))
	const version2next = parseInt(ver2.replace(version2pre + ".", ""))
	if (version1pre > version2pre)
		return true
	else if (version1pre < version2pre)
		return false
	else {
		if (version1next > version2next)
			return true
		else
			return false
	}
}

const getUniqueId = (bf : any) => {
	const buffer = bf.slice(4, 10);
	const mac = Array.prototype.map.call(new Uint8Array(buffer), x => ('00' + x.toString(16)).slice(-2)).join('');
	return mac.toUpperCase()
}

const removePlaceholder = (str : string, placeholder : string) => {
	return str.replace(new RegExp(placeholder.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'g'), '');
}

//hexString 转 arraybuffer
const hexStringToArrayBuffer = (hexString : string) => {
	if (!hexString.match(/^[0-9a-fA-F]{2}(([0-9a-fA-F]{2})+)$/)) {
		throw new Error('Invalid hex string');
	}
	var view = new Uint8Array(hexString.length / 2);
	for (var i = 0; i < hexString.length; i += 2) {
		view[i / 2] = parseInt(hexString.substring(i, i + 2), 16);
	}
	return view.buffer;
}


//获取wifi列表
const getYKWifiList = (str : string) => {
	let a = str.split("list-")
	let b = a[1].split("-end")
	let list = b[0].split("{&}")
	let l : Array<{ name : string, rssi : number | string }> = [];
	list.map((item, _index) => {
		if (item !== "") {
			let wifi = item.split("{^}")
			let i = {
				name: "",
				rssi: ""
			};
			i.name = wifi[0];
			i.rssi = wifi[1];
			l.push(i)
		}
	})
	let obj = {};
	l = l.reduce(function (a, b) {
		if (!obj[b.name]) {
			obj[b.name] = true
			a.push(b)
		}
		return a;
	}, [])
	return l;
}

//展示产品图片
const showProductImgs = (productID : string) => {
	let image = ""
	switch (productID) {
		case '003':
		case '119':
		case '002':
		case '00k':
			image = '/static/gateway.png'
			break;

		case '008':
			image = '/static/ble_gateway.png'
			break;

		case '120':
		case '00i':
		case '010':
		case '011':
			image = '/static/control_door.png'
			break;

		case '00a':  //小眯眼 2.0
		case '00j':  //小眯眼 1.0
			image = '/static/little_squint_eyes.png'
			break;

		case '001':  //WiFi多频智能开关
			image = '/static/gateway.png'
			break;

		default://默认设备图标
			//image = '/static/deviceIcon/ble_door.png'
			break;
	}

	return image
}


//判断解码方式
const judgeDecodeMethod = (productList : any, productID : string) => {
	let tagsInfo = {
		key: "",
		value: ""
	}

	let tagsValue = ""

	let productInfo = productList.find((item : any) => {
		return productID == item.productID
	})


	console.log("tags问题", productInfo)

	if (productInfo != undefined && productInfo.tags != null) {
		tagsInfo = productInfo.tags.find((item : any) => {
			return item.key == 'decoding_method'
		})

		if (tagsInfo != undefined) {
			tagsValue = tagsInfo.value
		}
	}
	return tagsValue
}


//展示设备状态
const showDeviceStatus = (item : any, isBle : any) => {
	let netType = item.netType
	let isConnect = item.bleConnect
	let status = item.status
	let statuText = ""
	// 1-未激活，2-在线，3-离线 4-异常(频繁上下线,告警中) 5.远程服务过期
	//1:其他,2:wi-fi,3:2G/3G/4G,4:5G,5:BLE,6:LoRaWAN,7:wifi+ble,8:有线网,9:4G+BLE
	switch (status) {
		case 1:
			statuText = "未激活"
			break;
		case 2:  //在线
			if (netType == 1 || netType == 2 || netType == 3 || netType == 4 || netType == 6 || netType == 8) {
				statuText = "在线"
			} else if (netType == 7 || netType == 9) {
				isBle == true ? (isConnect == true ? statuText = "已连接" : statuText = "未连接") : statuText = "在线"
			} else {
				isConnect == true ? statuText = "已连接" : statuText = "未连接"
			}
			break;

		case 3:  //离线
			if (netType == 1 || netType == 2 || netType == 3 || netType == 4 || netType == 6 || netType == 8) {
				statuText = "离线"
			} else {
				isConnect == true ? statuText = "已连接" : statuText = "未连接"
			}
			break;
		case 4:
			statuText = "异常"
			break;
		case 5:
			statuText = "远程服务已过期"
			break;
		default:
			break;
	}
	return statuText
}

/**
 * 挂在uni简化方案
 */
export default {
	loading,
	toast,
	message,
	markdownToHTML,
	timestampToDate,
	buf2hex,
	buf2str,
	versionCompare,
	getUniqueId,
	removePlaceholder,
	secondsToDate,
	getDate,
	base64ToPath,
	bytesCount,
	DateToSeconds,
	ab2hex,
	hexCharCodeToStr,
	buf2str2,
	strToArraybuffer,
	stringToUint8Array,
	timestampToDates,
	string2Hex,
	hexStringToArrayBuffer,
	getYKWifiList,
	showProductImgs,
	judgeDecodeMethod,
	showDeviceStatus,
	// deviceDot,
	// showBleImgs
};
