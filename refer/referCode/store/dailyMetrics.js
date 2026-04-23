// 每日指标计算模块
export function calculateStep(accData) {
  let stepCount = 0
  const len = accData.x.length
  for (let i = 0; i < len; i++) {
    const Ax = (accData.x[i] - 32768) / 32768 * 4
    const Ay = (accData.y[i] - 32768) / 32768 * 4
    const Az = (accData.z[i] - 32768) / 32768 * 4
    const A = Math.sqrt(Ax*Ax + Ay*Ay + Az*Az)
    if (A > 1.2) stepCount++
  }
  return stepCount
}

export function calculateSleep(accData, luxData) {
  const windowSize = 30 * 25 // 30秒窗口
  let sleepStart = null
  let sleepEnd = null

  for (let i = 0; i < accData.x.length; i += windowSize) {
    const accWindow = {
      x: accData.x.slice(i, i+windowSize),
      y: accData.y.slice(i, i+windowSize),
      z: accData.z.slice(i, i+windowSize)
    }
    const luxWindow = luxData.slice(i, i+windowSize)

    let M = 0
    for (let j = 0; j < accWindow.x.length; j++) {
      const Ax = (accWindow.x[j]-32768)/32768*4
      const Ay = (accWindow.y[j]-32768)/32768*4
      const Az = (accWindow.z[j]-32768)/32768*4
      M += Math.sqrt(Ax*Ax + Ay*Ay + Az*Az)
    }
    M = M / accWindow.x.length

    const L = luxWindow.reduce((a,b)=>a+b,0)/luxWindow.length

    if(M<0.1 && L<10 && sleepStart===null) sleepStart = i/25
    if((M>0.3 || L>30) && sleepStart!==null) {
      sleepEnd = i/25
      break
    }
  }

  if(!sleepStart || !sleepEnd) return 0
  return (sleepEnd - sleepStart)/60
}

export function calculateLux(luxData){
  const sum = luxData.reduce((a,b)=>a+b,0)
  return sum / luxData.length
}

export function calculateHeartRate(hrData){
  const sum = hrData.reduce((a,b)=>a+b,0)
  return sum / hrData.length
}