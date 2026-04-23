<template>
  <view>
    <calendar :data="calendarData" @select="onSelectDay"/>
    <view v-if="selectedDayData">
      <text>步数: {{ selectedDayData.step_total }}</text>
      <text>睡眠: {{ selectedDayData.sleep_total }} 分钟</text>
      <text>光照: {{ selectedDayData.lux_avg_day }} lux</text>
      <text>心率: {{ selectedDayData.hr_avg_day }} bpm</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { useDailyStore } from '../store/useDailyStore'

const { dailyData, updateDay } = useDailyStore()
const calendarData = ref([]) // 可以存每一天的元数据
const selectedDayData = ref(null)

function onSelectDay(day) {
  selectedDayData.value = dailyData[day.dateKey]
}
</script>