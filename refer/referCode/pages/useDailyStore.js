import { reactive } from 'vue'
import { calculateStep, calculateSleep, calculateLux, calculateHeartRate } from './dailyMetrics'

export function useDailyStore() {
  const dailyData = reactive({}) // key=日期，value={step_total, sleep_total,...}

  function updateDay(dateKey, accData, luxData, hrData) {
    dailyData[dateKey] = {
      step_total: calculateStep(accData),
      sleep_total: calculateSleep(accData, luxData),
      lux_avg_day: calculateLux(luxData),
      hr_avg_day: calculateHeartRate(hrData)
    }
  }

  return { dailyData, updateDay }
}