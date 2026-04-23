export interface rule<T>{
    id?:string|number;
    headImg?:string|string;
    name?:string;
    tag?:string;
    status?:number;
    desc?:string;
    isUpdateHeadImg?:boolean,
    type?:"auto" | "manual";  //触发类型 auto: 自动触发 manual:手动触发
    if?:{
        triggers?:Array<trigger>
    },
    then?:{
        actions?:Array<thenAction>
    };
    when?:when;
    // ---------自定义字段部分，用来页面的判断，可不用-----------//
    active?:T,
    list?:Array<thenAction>
}

// 条件类型字段定义
export interface when{
    validRanges?:Array<whenRange>; //生效时间段
    invalidRanges?:Array<whenRange>; //无效时间段(最高优先级)
    conditions?:whenConditions;    //条件 todo(暂不支持)


    // ---------自定义字段部分，用来页面的判断，可不用-----------//

    touchToLeft?:boolean,//用来组件滑动判断(这个用来自定义判断，非接口参数)
    // 用户判断添加还是修改
    curdType?:'edit'|"add";
    // 操作类型(执行(数组内部元素) or 如果条件(数组内部元素) or 前置条件集合(数组集合) or 前置有效条件(数组内部元素) or 前置无效条件(数组内部元素)
    moldType?:"then"|"trigger"|"when"|"whenValid"|"whenInvalid"|"if";

}

export interface whenConditions{
    terms?:Array<whenConditionsTerm>;
    type?:string;
}

export interface whenConditionsTerm{
    columnType?:"property"|"weather"; //字段类型 property:属性 weather:天气
    property?:whenConditionsTermProperty;//属性类型
    weather?:any; //todo 天气状态处于xxx
}

export interface whenConditionsTermProperty{
    productID?:string; //产品id
    deviceName?:string; //设备名称
    dataID?:string; //属性的id   aa.bb.cc
    termType?:"eq"|"not"|"btw"|"gt"|"gte"|"lt"|"lte"|"in"; //动态条件类型  eq: 相等  not:不相等  btw:在xx之间  gt: 大于  gte:大于等于 lt:小于  lte:小于等于   in:在xx值之间
    values?:Array<string>;
}
export interface whenRange{
    type?:"date"| "time"; //范围类型 date: 日期范围 time: 时间范围
    dateRange?:dateRange; //日期范围
    timeRange?:timeRange; //时间范围
    order?:number|string;//排序

    // ---------自定义字段部分，用来页面的判断，可不用-----------//

    touchToLeft?:boolean,//用来组件滑动判断(这个用来自定义判断，非接口参数)
    // 用户判断添加还是修改
    curdType?:'edit'|"add";
    // 操作类型(执行(数组内部元素) or 如果条件(数组内部元素) or 前置条件集合(数组集合) or 前置有效条件(数组内部元素) or 前置无效条件(数组内部元素)
    moldType?:"then"|"trigger"|"when"|"whenValid"|"whenInvalid";
}

// 触发条件字段定义
export interface trigger{
    type?:"timer"|"device";
    device?:triggerDevice; //设备触发
    timer?:time; //定时触发
    order?:number; //排序
    // ---------自定义字段部分，用来页面的判断，可不用-----------//
    touchToLeft?:boolean,//用来组件滑动判断(这个用来自定义判断，非接口参数)
    // 用户判断添加还是修改
    curdType?:'edit'|"add";
    // 操作类型(执行(数组内部元素) or 如果条件(数组内部元素) or 前置条件集合(数组集合) or 前置有效条件(数组内部元素) or 前置无效条件(数组内部元素)
    moldType?:"then"|"trigger"|"when"|"whenValid"|"whenInvalid";
}

//触发设备字段类型定义
export interface triggerDevice{
    productID?:string; //产品id
    productName?:string;//产品名称
    selectType?: "all" | "fixed"; //设备选择方式  all: 全部 fixed:指定的设备
    groupID?:number; //分组id
    deviceName?:string; //选择的列表  选择的列表, fixedDevice类型是设备名列表
    deviceAlias?: string; //设备别名,只读
    type?: "connected"|"disConnected"|"propertyReport"|"eventReport"; //触发类型  connected:上线 disConnected:下线 propertyReport:属性上报 eventReport: 事件上报
    dataID?:string; //选择为属性或事件时需要填该字段 属性的id及事件的id aa.bb.cc
    dataName?:string; ////对应的物模型定义,只读
    values?:Array<string>;//比较条件列表
    termType?:"eq"|"not"|"btw"|"gt"|"gte"|"lt"|"let"|"in";  //动态条件类型  eq: 相等  not:不相等  btw:在xx之间  gt: 大于  gte:大于等于 lt:小于  lte:小于等于   in:在xx值之间
    value?:undefined;
    schemaAffordance?: string; //对应的物模型定义,只读
}


export interface thenAction{
    id?:string|number;
    order?:number;
    type?: "notify" | "delay" | "device" | "alarm" ;//执行器类型 notify: 通知 delay:延迟 device:设备输出 alarm:告警
    delay?:number;//延迟秒数
    alarm?:thenActionAlarm;
    notify?:thenActionNotify;
    device?:thenActionDevice;


    // ---------自定义字段部分，用来页面的判断，可不用-----------//
    touchToLeft?:boolean,//用来组件滑动判断(这个用来自定义判断，非接口参数)
    // 用户判断添加还是修改
    curdType?:'edit'|"add";
    // 操作类型(执行 or 添加条件)
    moldType?:"then"|"trigger"|"whenValid"|"whenInvalid";
}

export interface thenActionDevice {
    areaID?:string; //涉及到的区域ID
    areaName?:string; //区域名称
    productID?:string; //产品id
    productName?:string;//产品名称
    selectType?:"fixed" | "all"|"group"; //设备选择方式   fixedDevice:指定的设备 allDevice:全部 group:某个设备组的设备
    deviceName?:string; //选择的设备列表 指定设备的时候才需要填写(如果设备换到其他区域里,这里删除该设备)
    deviceAlias?:string; //设备别名,只读
    groupID?:number|string; //分组id
    type?:"propertyControl"|"action"|"todo"; // 云端向设备发起属性控制: propertyControl  应用调用设备行为:action  todo:通知设备上报
    dataID?:string; // 属性的id及事件的id
    dataName?:string; //属性名称
    schemaAffordance?: string; //对应的物模型定义,只读
    value?:string; //传的值
    values?:Array<{
        dataID?:string; // 属性的id及事件的id
        dataName?:string; //属性名称
        schemaAffordance?: string; //对应的物模型定义,只读
        value?:string; //传的值

        // ---------自定义字段部分，用来页面的判断，可不用-----------//
        touchToLeft?:boolean,//用来组件滑动判断(这个用来自定义判断，非接口参数)
    }>,

    // 为了兼容自定义的字段
    termType?:undefined;
}
export interface thenActionAlarm{
    mode:"trigger" | "relieve"; //告警模式  trigger: 触发告警  relieve: 解除告警
}
export interface thenActionNotify{
    type:"msgCenter" //app上直接弹窗或者消息通知
}


//--------------------------------------------------------------通用字段类型定义部分--------------------------------------------------------//
// 状态保持类型
export interface statekeep {
    type?:"duration"|"repeating";  //持续时间: duration  重复次数 repeating
    value?:number; //持续的时间或重复的次数
    unit?:"second"|"minute"|"hour"|"week" |"month"; //时间单位 second:秒  minute:分钟  hour:小时  week:星期 month:月
}

//时间定义
export interface time {
    execAt?:number;//执行的时间点 从0点加起来的秒数 如 1点就是 1*60*60
    execRepeat?:string; //二进制周一到周日 0111111
}

// 时间范围 只支持后面几种特殊字符:*  - ,
export interface timeRange{
    type: "allDay" | "light" | "night" | "customRange";   //时间类型  allDay:全天 light:白天(从日出到日落) night:夜间(从日落到日出) customRange:自定义时间范围
    startTime?:number; //自定义开始时间 从0点加起来的秒数
    endTime?:number; //自定义结束时间 从0点加起来的秒数
}

// 日期范围
export interface dateRange{
    type: "allDay" | "workday" | "weekend" | "holiday" | "customRange"|"customWeek";   //日期类型 allDay:全天 workday: 工作日 weekend: 周末 holiday: 节假日 customRange:自定义日期  customWeek:自定义周末
    startDate?:string; //开始日期 2006-01-02
    endDate?:string;   //结束日期 2006-01-02
    repeat?:"0000000";//重复 二进制周一到周日 11111111 这个参数只有定时触发才有
}