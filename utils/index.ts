 
import { Md5 } from "./md5";
import tool from "./tools";
import validate from "./validate";
import webSocket from  "./websocket"
import blueTooth from "./bluetooths";
import wifi from "./wifi";
import { generateDeviceAuthSignature, decryptDeviceAuthPayload, encryptDeviceAuthPayload } from "./signature";
export default{
    Md5,
    ...tool,
    ...validate,
    ...webSocket,
    blueTooth,
    wifi,
    generateDeviceAuthSignature,
    decryptDeviceAuthPayload,
    encryptDeviceAuthPayload
}