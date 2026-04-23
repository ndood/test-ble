import CryptoES from 'crypto-es'

export type DeviceAuthSignInput = {
    productID: string
    deviceName: string
    productSecret: string
    nonce?: number
    timestamp?: number
}

export type DeviceAuthSignOutput = {
    nonce: number
    timestamp: number
    signature: string
    signString: string
}

/**
 * 生成设备认证签名（HMAC-SHA1 → Base64）
 * 步骤：
 * 1. 对 deviceName、nonce、productID、timestamp 按字典序升序排序
 * 2. 按 key=value&key=value 拼接
 * 3. 使用 HMAC-SHA1 计算，密钥为 productSecret
 * 4. 结果使用 Base64 编码
 */
export function generateDeviceAuthSignature(input: DeviceAuthSignInput): DeviceAuthSignOutput {
    const nonce = input.nonce ?? Math.floor(Math.random() * 2_147_483_647)
    const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000)

    const kv: Record<string, string | number> = {
        deviceName: input.deviceName,
        nonce,
        productID: input.productID,
        timestamp
    }

    const signString = Object.keys(kv)
        .sort()
        .map((k) => `${k}=${kv[k]}`)
        .join('&')

    const mac = CryptoES.HmacSHA1(signString, input.productSecret)
    const signature = mac.toString(CryptoES.enc.Base64)

    return { nonce, timestamp, signature, signString }
}

/**
 * 解密平台返回的 data.payload
 * - AES-CBC，Key: 取 productSecret 前16位（不足右侧补'0'），IV: '0' * 16
 * - 输入 payload 为 base64 字符串
 * - 返回解密后的 JSON 对象
 */
export function decryptDeviceAuthPayload<T = any>(payloadBase64: string, productSecret: string): T {
    if (!payloadBase64) {
        throw new Error('payload 为空')
    }
    const keyStr = (productSecret || '').slice(0, 16).padEnd(16, '0')
    const ivStr = '0'.repeat(16)
    const key = CryptoES.enc.Utf8.parse(keyStr)
    const iv = CryptoES.enc.Utf8.parse(ivStr)

    const decrypted = CryptoES.AES.decrypt(payloadBase64, key, {
        iv,
        mode: CryptoES.mode.CBC,
        padding: CryptoES.pad.Pkcs7
    })
    const plaintext = decrypted.toString(CryptoES.enc.Utf8)
    if (!plaintext) {
        throw new Error('payload 解密失败')
    }
    return JSON.parse(plaintext)
}

/**
 * 按规范加密原始 payload（用于本地验证或调试）
 */
export function encryptDeviceAuthPayload(payload: any, productSecret: string): string {
    const json = typeof payload === 'string' ? payload : JSON.stringify(payload)
    const keyStr = (productSecret || '').slice(0, 16).padEnd(16, '0')
    const ivStr = '0'.repeat(16)
    const key = CryptoES.enc.Utf8.parse(keyStr)
    const iv = CryptoES.enc.Utf8.parse(ivStr)
    const encrypted = CryptoES.AES.encrypt(CryptoES.enc.Utf8.parse(json), key, {
        iv,
        mode: CryptoES.mode.CBC,
        padding: CryptoES.pad.Pkcs7
    })
    return encrypted.toString() // base64
}


