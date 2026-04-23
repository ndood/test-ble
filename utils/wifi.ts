 
class wifi {
    static startWifi() {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        return new Promise((resolve:any, reject:any) =>
            uni.startWifi({ success: resolve, fail: reject }));
    };
    static stopWifi() {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        return new Promise((resolve:any, reject:any) =>
            uni.stopWifi({ success: resolve, fail: reject }));
    };
    static getConnectedWifi() {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        return new Promise((resolve:any, reject:any) =>
            uni.getConnectedWifi({ success: resolve, fail: reject }));
    };
    static getWifiList() {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        return new Promise((resolve:any, reject:any) =>
            uni.getWifiList({ success: resolve, fail: reject }));
    };
}
export default wifi