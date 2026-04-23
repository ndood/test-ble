	1.	BLE 模块接收数据后，按天 UTC 切分，调用 updateDay(dateKey, accData, luxData, hrData)
	2.	日历组件绑定 calendarData，点击日期显示指标
	3.	指标计算已经封装在 dailyMetrics.js