#include "mysys.h"
#include <math.h>
#include <string.h>
#include "cmt453x_rtc.h"

_work_type_ work_type;

// ����RTC�ṹ�壨ʹ��ϵͳ���壩
RTC_TimeType RTC_1TimeStructure;
RTC_DateType RTC_1DateStructure;



extern void work__steps__in( uint32_t step );
extern void work__sleep__in( uint32_t time,uint32_t timestamp );
extern _work_type_ work_type;


/*----�˶�˯���㷨---------------------------------------------------------------------------------------------------*/
#if 1

#define		LOW_WORK_STATE_NUM		0.05f
#define		HID_WORK_STATE_NUM		0.05f



// ǰ��������̬����
static void work__step_detection(void);
static void work__sleep_detection(void);
static void work__check_daily_reset(void);
static void work__handle_sleep_state_change(uint8_t old_state, uint8_t new_state);
static void work__calculate_sleep_quality(void);
static void work__save_previous_day_stats(void);
//static uint8_t work__get_activity_level(void);

// �Ľ��Ĳ�������㷨 - ʹ��512 LSB/g������
static void work__step_detection(void)
{

// �����������ڴ洢����ļ��ٶ�ģֵ
    static float magnitude_buffer[100] = {0}; // 1.28������ݻ�����
    static int buffer_index = 0;
    
    // �������״̬����
    static uint32_t last_step_time = 0;           // �ϴμ�⵽������ʱ��
    static float step_threshold = 0.10f;          // ���������ֵ (Լ77 LSB)
    static float noise_threshold = 0.05f;         // ������ֵ (Լ26 LSB)
    static uint8_t potential_step = 0;            // Ǳ�ڲ�����־
    static float peak_value = 0.0f;               // ��ǰ��ֵ
    static float valley_value = 9999.0f;          // ��ǰ��ֵ
    
    // ���㵱ǰ���ε�ƽ�����ٶ�ģֵ
    float batch_sum_step = 0.0f;
    float batch_max = 0.0f;
    
    // ����25��������
    for (int i = 0; i < 25; i++) {
        // ��ԭʼ����ת��Ϊg��λ (512 LSB/g)
        float x = (float)work_type.x_buf[i] * 0.001953125f;
        float y = (float)work_type.y_buf[i] * 0.001953125f;
        float z = (float)work_type.z_buf[i] * 0.001953125f;
        
        // ������ٶ�ģֵ����ȥ��������(1g)
				float magnitude_2 = sqrtf(x*x + y*y + z*z)- 0.981;
			
			//���˶�״̬��
        float magnitude_state = fabsf(  (float)(magnitude_2 ));
			// ����������ͳ������
       
        if (magnitude_state > batch_max) {
            batch_max = magnitude_state;
        }
				
				
			//�����������
				float magnitude_step = magnitude_2-1.0;
        if (magnitude_step < 0) magnitude_step = 0;
        batch_sum_step += magnitude_step;
        
        
        // ���·�ֵ�͹�ֵ
        if (magnitude_step > peak_value) {
            peak_value = magnitude_step;
        }
        if (magnitude_step < valley_value) {
            valley_value = magnitude_step;
        }
        
        // ����ǰģֵ���뻺����
        magnitude_buffer[buffer_index] = magnitude_step;
        buffer_index = (buffer_index + 1) % 32;
        
        // ���Ǳ�ڲ��� - ��ǰֵ������ֵ
        if (magnitude_step > step_threshold) {
            potential_step = 1;
        }
        
        // �����⵽Ǳ�ڲ����ҵ�ǰֵ��ʼ�½�
        if (potential_step && magnitude_step < peak_value * 0.7f) {
            float peak_to_valley = peak_value - valley_value;
            
            // ����Ȳ��Ƿ��㹻����ȷ��Ϊһ��
            if (peak_to_valley > step_threshold) {
                uint32_t current_time = work_type.new_timestamp;//work__save_timestamp();
                
                // ��ֹ�ظ��Ʋ� (��С�����0.2��)
                if ((current_time - last_step_time) > 0.2f) {
                    work_type.daily_step_count++;
                    last_step_time = current_time;
                    work_type.steps_start_timestamp = work_type.new_timestamp;
                    // ��̬������ֵ
                    step_threshold = (step_threshold * 0.9f) + (peak_to_valley * 0.07f);
                    
                    // ȷ����ֵ�ں�����Χ��
                    if (step_threshold < noise_threshold * 2.0f) {
                        step_threshold = noise_threshold * 2.0f;
                    }
                    if (step_threshold > noise_threshold * 10.0f) {
                        step_threshold = noise_threshold * 10.0f;
                    }
                }
                
                // ����״̬�Լ����һ��
                potential_step = 0;
                peak_value = 0.0f;
                valley_value = 9999.0f;
            }
        }
    }
    
    
    
    // ���»ǿ��
    work_type.activity_intensity = batch_max;
    
		// ����������ƽ��ֵ
    float batch_avg = batch_sum_step / 25.0f;
		
    // �����ʱ��û�л���𽥽�����ֵ����Ӧ����
    static int low_activity_counter = 0;
    if (batch_avg < noise_threshold * 2.0f) {
        low_activity_counter++;
        if (low_activity_counter > 4) { // Լ4���������
            step_threshold *= 0.995f;
            if (step_threshold < noise_threshold * 2.0f) {
                step_threshold = noise_threshold * 2.0f;
            }
            low_activity_counter = 4; // ��ֹ���
        }
    } else {
        low_activity_counter = 0;
    }
    
    // ���������Ϣ
    // if (work_type.x_buf[0] != 0) { // ȷ������Ч����
    //     work_type.debug_accel_x = (float)work_type.x_buf[0] * 0.001953125f;
    //     work_type.debug_accel_y = (float)work_type.y_buf[0] * 0.001953125f;
    //     work_type.debug_accel_z = (float)work_type.z_buf[0] * 0.001953125f;
    //     work_type.debug_accel_magnitude = batch_max;
    // }
    
}


// �Ľ���˯�߼���㷨 - ���ǰ���˯�ߣ��������ֵ
static void work__sleep_detection(void)
{
    uint32_t current_time = work_type.new_timestamp;//work__save_timestamp();
    RTC_GetTime(RTC_FORMAT_BIN, &RTC_1TimeStructure);
    RTC_GetDate(RTC_FORMAT_BIN, &RTC_1DateStructure);
    uint8_t current_hour = RTC_1TimeStructure.Hours;
    
    // ����ˮƽ
    uint8_t old_sleep_state = work_type.sleep_state;
    
    // ����Ƿ���Ҫ����ÿ������
    
    
    // ������˯�߿���������ϵͳ
    uint8_t sleep_score = 0;
    
    // ����1�����ڻǿ�ȵ�˯���жϣ�Ȩ�أ�40%��
    if (work_type.activity_intensity < LOW_WORK_STATE_NUM)   // ������ֵ��0.02 * 100/512
    {
        sleep_score += 40; // �ͻˮƽ
    }
    else //if (work_type.activity_intensity < HID_WORK_STATE_NUM)  // ������ֵ��0.05 * 100/512
    {
        sleep_score += 20; // �е�ƫ�ͻ
    }
    
    // ����2�����ʸ����жϣ�Ȩ�أ�30%��
    if (work_type.heart_now > 0) 
    {
        if (work_type.heart_now < work_type.resting_heart_rate + 5)
        {
            sleep_score += 30; // ���ʽӽ���Ϣ����
        }
        else if (work_type.heart_now < work_type.resting_heart_rate + 15)
        {
            sleep_score += 15; // �����Ը��ھ�Ϣ����
        }
    }
    
    // ����3��ʱ���жϣ�Ȩ�أ�30%��
    // ��Ҫ˯��ʱ�Σ�����10�㵽����7�㣩
    if (current_hour >= 22 || current_hour <= 7)
    {
        sleep_score += 30; // ҹ����Ҫ˯��ʱ��
    }
    // ����������ʱ�Σ�����12�㵽����2�㣩
    else if (current_hour >= 12 && current_hour <= 14)
    {
        sleep_score += 20; // ����ʱ��
    }
    // ��������������ʱ�Σ���Ȩ�ؽϵͣ�
    else
    {
        sleep_score += 10; // ����ʱ��Ҳ����˯�ߣ�����Ҫ��ǿ������
    }
    
    // �����������ͻ��⣨��ֹ���ݾ�ֹ����Ϊ˯�ߣ�
    static uint32_t low_activity_duration = 0;
    static uint32_t last_low_activity_time = 0;
    
    if (work_type.activity_intensity < LOW_WORK_STATE_NUM)  // ������ֵ��0.02 * 100/512
    {
        if (last_low_activity_time == 0)
        {
            last_low_activity_time = current_time;
        }
        low_activity_duration = current_time - last_low_activity_time;
    }
    else
    {
        low_activity_duration = 0;
        last_low_activity_time = 0;
    }
    
		
		
		static uint8_t rouse_score =0;

		
		
		//��������˯�������������ǿ�Ȼ���ж�Ϊ����
		//�ж�����Ϊ���ڵ�һ�δ�����ǿ�Ȼ��ѵ�ʱ���ڣ���5��������30�θ߻ʱ���ж�Ϊ����
		static uint32_t sleep_high_state_num= 0;
		static uint32_t sleep_high_state_time= 0;
		if ( old_sleep_state!= SLEEP_AWAKE )
		{
			
			//��������˯�߸�״̬ʱ��Ļ�
			if ( sleep_high_state_time ) 
			{
				sleep_high_state_time--;
				//5����ʱ�䵽��ȡ���ж�����״̬
				if ( sleep_high_state_time==0 )
				{
					sleep_high_state_time =0;
					sleep_high_state_num=0;
				}
			}
			
			if (work_type.activity_intensity > HID_WORK_STATE_NUM)
			{
				if ( sleep_high_state_time ==0 )
				{
					sleep_high_state_num=1;
					sleep_high_state_time = 60*5;//����һ������ʱ��ʱ����5���Ӻ�����
				}
				else 
				{
					sleep_high_state_num++;//ÿ�θ�ǿ���˶��������+1
				}
				
				//�����5������30�θ�ǿ���˶������ж�Ϊ����
				if ( sleep_high_state_num >= 30 )
				{
					rouse_score =100;
					sleep_high_state_time =0;
					sleep_high_state_num=0;
				}
				
			}
			//
				
		}
		//
		
		
		static uint32_t sleep_0_heart_time=0;
		
		//��˯������£�����10��������Ϊ0�Ļ��ͻ���
		//����˯��ʱ�䲢�Ҽ�ȥ10���ӵ�˯��ʱ��
		if ( old_sleep_state!= SLEEP_AWAKE )
		{
			//�����˯��״̬������10�����ж�
			if ( work_type.heart_now ==0 )
			{
				sleep_0_heart_time ++;
				if ( sleep_0_heart_time >=10*60 )
				{
					uint32_t sleep_duration = current_time - work_type.sleep_start_time;
					sleep_0_heart_time = 0;
					work_type.daily_sleep_time += (sleep_duration -10*60 ); 
					work_type.sleep_state = SLEEP_AWAKE;
				}
			}
			else //�����ʲ�Ϊ0 ʱ����
			{
				sleep_0_heart_time = 0;
			}
		}
		//
		
		
		
		
		
		
    // ����˯������ȷ��˯��״̬
    if (sleep_score >= 70 && low_activity_duration >= 300) // ��Ҫ����5���������ͻ
    {
				
			// ��¼˯�߿�ʼʱ��
        if (work_type.sleep_state == SLEEP_AWAKE)
        {
            work_type.sleep_start_time = current_time;
//            // ˯��״̬�仯ʱ����ʵʱ����
//            if (work_type.state & WK_BLE_CONT_STATE) {
//                work__send_realtime_data_via_ble();
//            }
        }
			
			
        // ��˯�����֣�����˯��״̬
        if (work_type.activity_intensity < LOW_WORK_STATE_NUM &&   // ������ֵ��0.01 * 100/512
            work_type.heart_now < work_type.resting_heart_rate + 5)
        {
            work_type.sleep_state = SLEEP_DEEP;
        }
        else
        {
            work_type.sleep_state = SLEEP_LIGHT;
        }
        
        
    }

		if ( rouse_score>=100)
    {
				rouse_score=0;
				low_activity_duration=0;
			old_sleep_state =0;
        
        
        // �����˯��״̬������ͳ��˯��ʱ��
        if (work_type.sleep_state != SLEEP_AWAKE)
        {
            uint32_t sleep_duration = current_time - work_type.sleep_start_time;
            work_type.total_sleep_time += sleep_duration;
            
//            // ����֮ǰ��״̬������˯/ǳ˯ʱ��
//            if (old_sleep_state == SLEEP_DEEP)
//            {
//                work_type.deep_sleep_time += sleep_duration;
//                work_type.daily_deep_sleep_time += sleep_duration;
//            }
//            else
//            {
//                work_type.light_sleep_time += sleep_duration;
//                work_type.daily_light_sleep_time += sleep_duration;
//            }
            
            work_type.daily_sleep_time += sleep_duration;
//            work__sleep__in( work_type.daily_sleep_time , work_type.sleep_start_time );
//            // ˯��״̬�仯ʱ����ʵʱ����
//            if (work_type.state & WK_BLE_CONT_STATE) {
//                work__send_realtime_data_via_ble();
//            }
        }
				// �߻ˮƽ���˯�����֣�����״̬
        work_type.sleep_state = SLEEP_AWAKE;
    }
    
//    // ˯��״̬�仯����
//    if (old_sleep_state != work_type.sleep_state)
//    {
//        work__handle_sleep_state_change(old_sleep_state, work_type.sleep_state);
//    }
    
    // ���¾�Ϣ���ʣ��ڵͻʱ�Σ�
    if (work_type.activity_intensity < LOW_WORK_STATE_NUM &&   // ������ֵ��0.02 * 100/512
        work_type.heart_now > 40 && 
        work_type.heart_now < 100)
    {
        // ������Ӧ��Ϣ����
        if (work_type.resting_heart_rate == 0)
        {
            work_type.resting_heart_rate = work_type.heart_now;
        }
        else
        {
            work_type.resting_heart_rate = (work_type.resting_heart_rate * 9 + work_type.heart_now) / 10;
        }
    }
}







// ˯��״̬�仯����
static void work__handle_sleep_state_change(uint8_t old_state, uint8_t new_state)
{
    uint32_t current_time = work_type.new_timestamp;//work__save_timestamp();
    
    switch (new_state)
    {
        case SLEEP_AWAKE:
            // ��˯�������������Լ���˯������
            if (old_state != SLEEP_AWAKE)
            {
                work__calculate_sleep_quality();
            }
            break;
            
        case SLEEP_DEEP:
            // ������˯״̬
            break;
            
        case SLEEP_LIGHT:
            // ����ǳ˯״̬
            break;
    }
}
//


// ����˯������
static void work__calculate_sleep_quality(void)
{
    uint32_t total_sleep = work_type.light_sleep_time + work_type.deep_sleep_time;
    
    if (total_sleep > 0)
    {
        // ������˯����
        uint8_t deep_sleep_ratio = (work_type.deep_sleep_time * 100) / total_sleep;
        
        // ����˯����������
//        if (work_type.state & WK_BLE_CONT_STATE) {
//            char sleep_quality_msg[120];
//            sprintf(sleep_quality_msg,
//                "{\"otp\":\"sleep_quality\",\"total_sleep\":%u,\"deep_sleep\":%u,\"light_sleep\":%u,\"deep_ratio\":%d}",
//                total_sleep / 60, work_type.deep_sleep_time / 60, work_type.light_sleep_time / 60, deep_sleep_ratio
//            );
//            mysys__ble_send((uint8_t*)sleep_quality_msg, strlen(sleep_quality_msg));
//        }
    }
}
//

// ����ǰһ������ݣ���ѡ��
static void work__save_previous_day_stats(void)
{
    // �����Ҫ������ʷ���ݣ�����������ʵ��
    // ��work_type.daily_* ���ݱ��浽Flash
}
//











#endif
/*----�˶�˯���㷨---------------------------------------------------------------------------------------------------*/



/*----�����---------------------------------------------------------------------------------------------------*/
#if 1

#define ALL_SAVE_DATE												4//�������ݴ��������

#define	ALL_TIMESTAMP_SIZE									4//���е�ʱ�������


#define	LX_SAVE_HZ													0.03//���ȴ���Ƶ��
#define	LX_START_TIMESTAMP_ADDR							0//����ʱ�����ʼ��ַ
#define	LX_START_DATE_ADD										(LX_START_TIMESTAMP_ADDR+ALL_TIMESTAMP_SIZE)//�������ݴ�����ʵ��ַ
#define	LX_DATE_ONCE_SIZE										2//ÿ�����ȵĴ�С
#define LX_DATE_HZ													1//��ȴ����Ƶ���Ƕ���
#define	LX_DATE_NUM													( ALL_SAVE_DATE * 86400 * LX_SAVE_HZ ) //���� X ÿ������� X ����Ƶ��
#define	LX_DATE_SIZE												( LX_DATE_ONCE_SIZE * LX_DATE_NUM + LX_START_DATE_ADD )//���ȴ�����ܳ��ȣ�ָ�Ĵ洢���������ж��������˼


#define	HEART_SAVE_PERIOD										60//���ʴ�������
#define	HEART_START_TIMESTAMP_ADDR					( LX_START_DATE_ADD + LX_DATE_SIZE )//����ʱ�����ʼ��ַ
#define	HEART_START_DATE_ADD								( HEART_START_TIMESTAMP_ADDR+ALL_TIMESTAMP_SIZE )//���ʿ�ʼ���ݵĵ�ַ
#define	HEART_DATE_HZ												25//ÿ�ε�����Ƶ���Ƕ���
#define	HEART_DATE_ONCE_SIZE								(HEART_DATE_HZ*2)//ÿ���������ݵĴ�С,25Hz���
#define	HEART_DATE_NUM											( ALL_SAVE_DATE * 86400 / HEART_SAVE_PERIOD ) //���� X ÿ������� / ��������
#define	HEART_DATE_SIZE											( HEART_DATE_ONCE_SIZE * HEART_DATE_NUM + HEART_START_DATE_ADD )//���ȴ�����ܳ��ȣ�ָ�Ĵ洢���������ж��������˼


#define	STEPS_SAVE_PERIOD										ALL_SAVE_DATE //������������
#define STEPS_START_ADDR										(HEART_START_TIMESTAMP_ADDR + HEART_DATE_SIZE)//�����洢��ʼ��ַ
#define STEPS_DATE_ONCE_SIZE								8//�������ݴ��泤�ȣ�ǰ�ĸ��ֽ�ʱ��������ĸ��ֽ㲽��
#define STEPS_DATE_NUM											( ALL_SAVE_DATE )
#define STEPS_DATE_SIZE											( STEPS_DATE_NUM*STEPS_DATE_ONCE_SIZE*STEPS_SAVE_PERIOD )
//steps


//#define	SLEEP_SAVE_PERIOD										60*60*24//˯�ߴ�������
#define SLEEP_START_ADDR										(STEPS_START_ADDR + STEPS_DATE_SIZE)//˯�ߴ洢��ʼ��ַ
#define SLEEP_DATE_ONCE_SIZE								8//˯�����ݴ��泤�ȣ�ǰ�ĸ���ʱ��������ĸ���˯��
#define SLEEP_DATE_NUM											( 10000 )
#define SLEEP_DATE_SIZE											( SLEEP_DATE_NUM*SLEEP_DATE_ONCE_SIZE )
//˯��


//#define	POSE_SAVE_PERIOD										60//��̬����Ƶ��,��Լ����1����
//#define	POSE_START_TIMESTAMP_ADDR						( HEART_START_DATE_ADD + HEART_DATE_SIZE )//��̬
//#define	POSE_START_DATE_ADD									( POSE_START_TIMESTAMP_ADDR+ALL_TIMESTAMP_SIZE )//��̬��ʼ���ݵĵ�ַ
//#define	POSE_DATE_HZ												25//ÿ�ε�����Ƶ���Ƕ���
//#define	POSE_DATE_ONCE_SIZE									(POSE_DATE_HZ*2*3)//ÿ����̬���ݵĴ�С,25Hz�����x+y+z�ļ��ٶ�
//#define	POSE_DATE_NUM												( ALL_SAVE_DATE * 86400 / POSE_SAVE_PERIOD ) //���� X ÿ������� / ����Ƶ��
//#define	POSE_DATE_SIZE											( POSE_DATE_ONCE_SIZE * POSE_DATE_NUM + POSE_START_DATE_ADD )//��̬������ܳ��ȣ�ָ�Ĵ洢���������ж��������˼

//һЩ���ò�����
#define	DEV_NAME														"lugia_666"
#define	CONFIG_START_ADD										(0x1CE000 -4*1024)//(  HEART_DATE_SIZE + HEART_START_TIMESTAMP_ADDR  )//����������ʵ��

#define		INFO_START_ADDR			(0x1CE000)
#define		INFO_LEN						(1024*4)

#define 	UPGRADEPACK_START_ADDR							(INFO_START_ADDR+INFO_LEN)//Ҳ������1.8M֮�����������
#define 	UPGRADEPACK_SIZE										(196*1024)//Ҳ������1.8M֮�����������

//��ȡʱ����ĺ���
uint32_t work__save_timestamp(void)
{
	RTC_GetTime(RTC_FORMAT_BIN, &RTC_1TimeStructure);		
	RTC_GetDate(RTC_FORMAT_BIN, &RTC_1DateStructure);
	return mytimestamp__date_timestamp(
			2000+RTC_1DateStructure.Year,
			RTC_1DateStructure.Month,
			RTC_1DateStructure.Date,
			RTC_1TimeStructure.Hours,
			RTC_1TimeStructure.Minutes,
			RTC_1TimeStructure.Seconds
		);
}

//��ʼ����ȵ�����
void work__save_init_illuminance(void)
{
	//�Ȼ�ȡʱ������ж���ľ�����⣬������������
//	W25QXX_WAKEUP();	
//	W25QXX_Read( (uint8_t*)&work_type.heart_rate_save_start_timestamp,LX_START_TIMESTAMP_ADDR, ALL_TIMESTAMP_SIZE  );	
//	W25QXX_PowerDown();
}

uint16_t buf_illuminance2[25];

//����һ�ι��ն�����
static void work__save_illuminance(uint16_t illuminance)
{
	if (//���ʱ����������ԣ����ٱ���һ��ʱ���
		work_type.illuminance_save_start_timestamp==0 || 
		work_type.illuminance_save_start_timestamp==0xffffffff 
	)
	{
		int X=0;
		//��ȡʱ���
		work_type.illuminance_save_start_timestamp =work_type.new_timestamp;//work__save_timestamp();
		//����ʱ���
		W25QXX_Write_NoCheck( (uint8_t*)&work_type.illuminance_save_start_timestamp,LX_START_TIMESTAMP_ADDR, ALL_TIMESTAMP_SIZE  );
		
	}
	
	//��ȡ���
	work_type.illuminance_data = (bh_data_read());
	//������
	W25QXX_Write_NoCheck( 
		(uint8_t*)&work_type.illuminance_data,
		LX_START_DATE_ADD + LX_DATE_ONCE_SIZE * work_type.illuminance_save_num , 
		LX_DATE_ONCE_SIZE //ÿ�����ȵ�size  
	);
	
	//��ȴ�������+1
	work_type.illuminance_save_num ++;	
	//������������
	if ( work_type.illuminance_save_num >= LX_DATE_NUM ) work_type.illuminance_save_num=0;
}

//��ʼ�����ʵ�����
static void work__save_init_heart(void)
{
	//�Ȼ�ȡʱ������ж���ľ�����⣬������������
//	W25QXX_WAKEUP();	
//	W25QXX_Read( (uint8_t*)&work_type.heart_rate_save_start_timestamp,LX_START_TIMESTAMP_ADDR, ALL_TIMESTAMP_SIZE  );	
//	W25QXX_PowerDown();
}

//����һ����������
static void work__save_heart(void)
{
	if (//���ʱ����������ԣ����ٱ���һ��ʱ���
		work_type.heart_rate_save_start_timestamp==0 || 
		work_type.heart_rate_save_start_timestamp==0xffffffff 
	)
	{
		int X=0;
		//��ȡʱ���
		work_type.heart_rate_save_start_timestamp =work_type.new_timestamp;//work__save_timestamp();
		//����ʱ���
		W25QXX_Write_NoCheck( 
			(uint8_t*)&work_type.heart_rate_save_start_timestamp,
			HEART_START_TIMESTAMP_ADDR, 
			ALL_TIMESTAMP_SIZE  );
		
	}
	
	uint16_t heart = work_type.heart_now;
	//uint16_t heart = 100;
	

	W25QXX_Write_NoCheck( 
		(uint8_t*)&heart,
		HEART_START_DATE_ADD + (HEART_DATE_ONCE_SIZE * work_type.heart_rate_save_num) , 
		2//HEART_DATE_ONCE_SIZE //ÿ�����ʵ�size  ����2����
	);
	//���ʴ�������+1
	work_type.heart_rate_save_num ++;	
	//������������
	if ( work_type.heart_rate_save_num >= HEART_DATE_SIZE ) work_type.heart_rate_save_num=0;
}

//��ʼ����̬������
static void work__save_init_posture(void)
{
	//�Ȼ�ȡʱ������ж���ľ�����⣬������������
//	W25QXX_WAKEUP();	
//	W25QXX_Read( (uint8_t*)&work_type.heart_rate_save_start_timestamp,LX_START_TIMESTAMP_ADDR, ALL_TIMESTAMP_SIZE  );	
//	W25QXX_PowerDown();
}


#if 0
uint8_t bufposture_save[ POSE_DATE_ONCE_SIZE+10 ];
//����һ����̬����
static void work__save_posture(void)
{
	if (//���ʱ����������ԣ����ٱ���һ��ʱ���
		work_type.posture_save_start_timestamp==0 || 
		work_type.posture_save_start_timestamp==0xffffffff 
	)
	{
		int X=0;
		//��ȡʱ���
		work_type.posture_save_start_timestamp =work_type.new_timestamp;//work__save_timestamp();
		//����ʱ���
		W25QXX_Write_NoCheck( (uint8_t*)&work_type.posture_save_start_timestamp,POSE_START_TIMESTAMP_ADDR, ALL_TIMESTAMP_SIZE  );
		
	}
	
	//uint16_t heart = work_type.heart_now;
	
	memcpy( bufposture_save,work_type.x_buf,POSE_DATE_HZ*2 );
	memcpy( bufposture_save+POSE_DATE_HZ*2,work_type.y_buf,POSE_DATE_HZ*2 );
	memcpy( bufposture_save+POSE_DATE_HZ*4,work_type.z_buf,POSE_DATE_HZ*2 );
	

	W25QXX_Write_NoCheck( 
		(uint8_t*) bufposture_save ,
		POSE_START_DATE_ADD + POSE_DATE_ONCE_SIZE * work_type.posture_save_num , 
		POSE_DATE_ONCE_SIZE//ÿ����̬��size  
	);
	//��̬��������+1
	work_type.posture_save_num ++;	
	//������������
	if ( work_type.posture_save_num >= POSE_DATE_NUM ) work_type.posture_save_num=0;
}

#endif
//

//����һ�β�����������������
static void work__save_steps(void)
{
	uint32_t buf[2];
	buf[0] = work_type.steps_start_timestamp;
	buf[1] = work_type.daily_step_count;
	//���沽��
	W25QXX_Write_NoCheck(
		(uint8_t*)&buf,
		STEPS_START_ADDR + STEPS_DATE_ONCE_SIZE * work_type.steps_save_num , 
		STEPS_DATE_ONCE_SIZE //ÿ�����ȵ�size  
	);
	
	//������������+1
	work_type.steps_save_num ++;	
	//������������
	if ( work_type.steps_save_num >= STEPS_DATE_NUM ) work_type.steps_save_num=0;
	work_type.daily_step_count =0;
	work_type.steps_start_timestamp = work_type.new_timestamp;//work__save_timestamp();
}
//

//����һ��˯�ߣ�������������
static void work__save_sleep(void)
{
	uint32_t buf[2];
	buf[0] = work_type.sleep_start_time;
	buf[1] = work_type.daily_sleep_time;
	//���沽��
	W25QXX_Write_NoCheck(
		(uint8_t*)&buf,
		SLEEP_START_ADDR + SLEEP_DATE_ONCE_SIZE * work_type.sleeps_save_num , 
		SLEEP_DATE_ONCE_SIZE //ÿ�����ȵ�size  
	);
	
//	buf[0]=0;buf[1]=0;
//	W25QXX_Read( 
//				(uint8_t*)&buf,
//				SLEEP_START_ADDR + work_type.sleeps_save_num *SLEEP_DATE_ONCE_SIZE, 
//				SLEEP_DATE_ONCE_SIZE  );	
	
	
	//������������+1
	work_type.sleeps_save_num ++;	
	//������������
	if ( work_type.sleeps_save_num >= SLEEP_DATE_NUM ) work_type.sleeps_save_num=0;
	
	work_type.daily_sleep_time =0;
	work_type.sleep_start_time = work_type.new_timestamp;// work__save_timestamp();
}
//





//����������
static void work__save_upgrade_pack(char *data, uint16_t len, uint32_t addr)
{
	W25QXX_Write_NoCheck( 
			(uint8_t*)data,
			addr, 
			len  );
}

// OTA 最后一包 ACK（带校验结果），提升 App 侧调试可见性
static void work__ota_send_final_data_ack(const char *state, int upgrade_ok, int will_reboot)
{
	sprintf(
		(char *)work_type.ble_tx_buf,
		"{\"otp\":\"ota_data_ack\",\"state\":\"%s\",\"upgrade_ok\":%d,\"will_reboot\":%d}",
		state,
		upgrade_ok,
		will_reboot
	);
	mysys__ble_send(work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf));
	rwip_schedule();
}

// OTA 校验结果上报给 App，便于调试
static void work__ota_send_verify_result(int upgrade_ok, int will_reboot)
{
	sprintf(
		(char *)work_type.ble_tx_buf,
		"{\"otp\":\"ota_verify\",\"upgrade_ok\":%d,\"will_reboot\":%d}",
		upgrade_ok,
		will_reboot
	);
	mysys__ble_send(work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf));
	// 让协议栈尽快把调试结果发出去，避免紧接着复位时丢包
	rwip_schedule();
	// 额外等待一小段时间，提升 ota_verify 在复位前被手机收到的概率
	for (int i = 0; i < 80; i++)
	{
		rwip_schedule();
		delay_n_ms(1);
	}
}

static char work__save_upgrade_pack_check_md5(void)
{
	//ʡʱ����������У�飬MD5������
	//return 0;
	if ( work_type.upgrade.all_len == work_type.upgrade.len )
	{
		work__ota_send_final_data_ack("succeed", 1, 1);
		work__ota_send_verify_result(1, 1);

		typedef struct
		{
			char versions[3];
			uint32_t len;
			char flg;
		}
		_image_type_;
		_image_type_ image_type;
		//'{"otp":"ota","len":140608,"md5_16":"4f5463abab73993b","versions":"v0.0.1","pack_num":352}'
		image_type.versions[0] = work_type.upgrade.versions[1];
		image_type.versions[1] = work_type.upgrade.versions[3];
		image_type.versions[2] = work_type.upgrade.versions[5];

		
		image_type.flg = 1;
		image_type.len = work_type.upgrade.all_len;
		work__save_upgrade_pack(  (char *)&image_type ,sizeof(image_type) , INFO_START_ADDR );
		
		pwm__set(500);
		delay_n_10us(20*1000);
		pwm__set(1001);
		
		NVIC_SystemReset();
		
	}
	else
	{
		work__ota_send_final_data_ack("failed", 0, 0);
		work__ota_send_verify_result(0, 0);

		pwm__set(500);
		delay_n_10us(200*1000);
		pwm__set(1001);
		
		memset( &work_type.upgrade,0,sizeof(work_type.upgrade) );
	}
	
	return 0;
}

#endif
/*----�����---------------------------------------------------------------------------------------------------*/

/*----��̬����---------------------------------------------------------------------------------------------------*/

#if 1

//��̬�жϴ���
void work__posture_int_handle(void)
{
	//����Ĭ����ÿ���ȡһ����̬
	//return;
	//��̬����ʱ���һ
	work_type.get_posture_save_time++;
	if ( work_type.get_posture_save_time>= work_type.set_posture_save_time )
	{
		event__in( WK_GET_POSTURE , EV_ONCE , NULL,0 );
		work_type.get_posture_save_time =0;
	}
}
//

int test_xl=50;

void work__posture_get(void)
{
	uint8_t num;
	num = SL_SC7A20H_Read_FIFO_Buf( work_type.x_buf ,work_type.y_buf ,work_type.z_buf );	
	if ( num<GYRO_GET_HZ )
	{
		for ( char a=num;a<GYRO_GET_HZ;a++ )
		{
			work_type.x_buf [a] = work_type.x_buf [num-1];
			work_type.y_buf [a] = work_type.y_buf [num-1];
			work_type.z_buf [a] = work_type.z_buf [num-1];
		}
	}
    
    // ִ���˶�˯���㷨
//    work__step_detection();      // �������
//    work__sleep_detection();     // ˯�߼��
  work_type.daily_step_count = yundong__hanlde( work_type.x_buf, work_type.y_buf ,work_type.z_buf );
    // ���»ˮƽ
//    work_type.activity_level = work__get_activity_level();
	
	work__steps__in( work_type.daily_step_count );
	
}

#endif
/*----��̬����---------------------------------------------------------------------------------------------------*/

/*----���ʲ���---------------------------------------------------------------------------------------------------*/
#if 1

//���ʴ򿪣�����ִ�й������õ�
static void work__heart_en(void)
{
//	gh30x_mcu_start_mode_set(RUN_MODE_ADT_HB_DET);
//	gh30x_module_start(GH30X_RUN_MODE_HB);	//ֻ�������ʼ��
	
	//GH30X_FUNCTION_HR      RUN_MODE_ADT_HB_DET
	
	gh30x_mcu_start_mode_set(RUN_MODE_INVALID);
	//gh30x_module_start(GH30X_FUNCTION_HR);	//ֻ�������ʼ��   GH30X_FUNCTION_HR|GH30X_FUNCTION_HRV
	gh30x_module_start(  GH30X_FUNCTION_HR   );
//	HBD_FifoConfig(0, HBD_FUNCTIONAL_STATE_ENABLE);
//  HBD_FifoConfig(1, HBD_FUNCTIONAL_STATE_ENABLE);
	work_type.state |= WK_GET_HEART_ING;//���ڻ�ȡ���ʵ�״̬
}

//���ʹرգ�����ִ�й������õ�
static  void work__heart_ds(void)
{
//	if ( (work_type.state & WK_GET_HEART_ING)==0 ) return ;
	
//	HBD_FifoConfig(0, HBD_FUNCTIONAL_STATE_DISABLE);
//  HBD_FifoConfig(1, HBD_FUNCTIONAL_STATE_DISABLE);
	gh30x_module_stop();
	work_type.state &=~ WK_GET_HEART_ING;//�رջ�ȡ���ʵ�״̬
	work_type.get_heart_time =0;
}







//�������Ͽ�ʼ�ɼ�����
static void work__heart_nowStart()
{
	work_type.get_heart_time = work_type.set_heart_time-2;//����2��֮�������ʼ��
}
//

//��ȡ���ʣ���ȡ�����ʺ�ر����ʣ��ⲿ���ã��������㷨������ʹ��ܵ�
uint32_t heart_buf_num =0; 
uint16_t heart_buf22[100]={0};
void work__heart_get(uint32_t data)
{
	if ( (work_type.state & WK_GET_HEART_ING)==0 )return ;
	heart_buf22[heart_buf_num]=data;
	
	work_type.heart_now =data;	
	event__in( WK_GET_HEART , EV_ONCE , NULL,0 );
    
//    // ���ʸ���ʱ����ʵʱ����
//    if (work_type.state & WK_BLE_CONT_STATE) {
//        work__send_realtime_data_via_ble();
//    }
}

//��ȡ���ʺ�Ĵ���������ִ�й������õ�
static void work__heart_get_handle(void)
{
	//work__heart_ds();
	work_type.state &=~ WK_GET_HEART_ING;//�رջ�ȡ���ʵ�״̬
	//��������һ����֮��ر�
	work_type.get_heart_time= work_type.set_heart_time+ work_type.out_heart_time -1;
	event__in( WK_CLOSE_HEART , EV_ONCE , NULL,0 );
	work_type.get_heart_time=0;	
}

//����������flash �Ĵ���������ִ�й������õ�
static void work__heart_save_handle(void)
{
	work__save_heart();
}

//�����ж�����ʱ�亯������ÿ�λ��Ѻ��ʱ���õ�
void work__heart__int_handle(void)
{
	//return ;
	//���ʻ�ȡ����ʱ��+1
	work_type.get_heart_time++;
	//�ȴ���ȡ����ʱ�䵽��
	if (work_type.get_heart_time == work_type.set_heart_time)
	{
		//ִֻ��һ�δ�����
		//work__heart_en();
		event__in( WK_OPEN_HEART , EV_ONCE , NULL,0 );
		heart_buf_num++;
		if ( heart_buf_num >=100 )
		{
			heart_buf_num =0;
		}
	}
	//����ʼ��ȡ����֮���ж�һ���ǲ��ǳ�ʱ��ȡ�����ˣ���ʱ�͹رջ�ȡ����
	if (work_type.get_heart_time > work_type.set_heart_time)
	{
		if ( (work_type.get_heart_time - work_type.set_heart_time)>= work_type.out_heart_time )
		{
			//work__heart_ds();
			event__in( WK_CLOSE_HEART , EV_ONCE , NULL,0 );
			work_type.state &=~ WK_GET_HEART_ING;//�رջ�ȡ���ʵ�״̬
			work_type.get_heart_time=0;			
			work_type.heart_now = 0;//�����⵽������
			
//			heart_getflg++;
//			if ( heart_getflg >=3 )
//			{
//				heart_getflg2 =0;
//				work_type.heart_now =0;
//			}
			
			
		}
	}
	
	//return ;//�Ȳ���������
	
	//��������ʱ��+1
	work_type.get_heart_save_time++;
	if ( work_type.get_heart_save_time>= work_type.set_heart_save_time)
	{
		work_type.get_heart_save_time =0;
		event__in( WK_SAVE_HEART , EV_ONCE , NULL,0 );
		
	}
}

//���ʸ����㷨�����������ʵײ���Ҫ������ڣ��ڴ�����һЩ���ƣ��Է�ֹ����
void work__heart_handle(void)
{
	//ֻ�д������ʲŻ�ȥ���л�ȡ
	if ( work_type.state & WK_GET_HEART_ING )
		hal_gh30x_int_handler_bottom_half();
}

#endif
/*----���ʲ���---------------------------------------------------------------------------------------------------*/


/*----��������---------------------------------------------------------------------------------------------------*/
#if 1
//�����Ķ�ʱ����
static void work__steps__int_handle(void)
{
	//ÿ���賿����һ�Σ������
	if (
			RTC_1TimeStructure.Hours ==0 &&
			RTC_1TimeStructure.Minutes ==0 &&
			RTC_1TimeStructure.Seconds == 0
		)
	{
		work__save_steps();
		work__save_sleep();
	}
}
//

void work__steps__in( uint32_t step )
{
	work_type.daily_step_count =step;
}




#endif
/*----��������---------------------------------------------------------------------------------------------------*/

/*----˯�߲���---------------------------------------------------------------------------------------------------*/
#if 1

void work__sleep__in( uint32_t time,uint32_t timestamp )
{
	work_type.daily_sleep_time =time;
	work_type.sleep_start_time = timestamp;
	work__save_sleep();
}


#endif
/*----˯�߲���---------------------------------------------------------------------------------------------------*/



/*-----��ص�ѹ����-------------------------------------------------------------------------------------------------------*/
#if 1

//��ص�ѹ��⴦��
void work__power_check_handle(void)
{
	//adc__get();
	//WK_GET_POWER
	event__in( WK_GET_POWER , EV_ONCE , NULL,0 );
}

//��ص�ѹ��⴦��
void work__power_check(void)
{
//	return ;
	//work_type.power = (float)adc__get() * ;
	work_type.power =  adc__get();
	
	if ( work_type.power>MIN_POWER )
	{
		work_type.power = ((float)(work_type.power-MIN_POWER)/(float)( MAX_POWER-MIN_POWER ))*100;
		//�������С�� 10%���ͽ���͵�ģʽ
		if ( work_type.power<=10 )
		{
			work_type.state |= WK_LOW_POWER;
		}
		else
		//����������10%�˳��͵�ģʽ
		{
			work_type.state &=~ WK_LOW_POWER;
		}
	}
	else
	//����С�������ʱ��Ҳ�ǽ���͵�ģʽ
	{
		work_type.power =0;
		work_type.state |= WK_LOW_POWER;
		
	}	
}

#endif
/*-----��ص�ѹ����-------------------------------------------------------------------------------------------------------*/

/*-----������������-------------------------------------------------------------------------------------------------------*/
#if 1
//�����رգ����ⲿͨ��
void work__ble_close(void)
{
	work_type.ble_cont_timeout_time_buf = 0;
	work_type.ble_open_time_buf =0;
	work_type.state &=~ WK_OPEN_BLE;
	work_type.state &=~ WK_BLE_CONT_STATE;
	event__in( WK_BLE_OPEN_ING , EV_ONCE , NULL,0 );
	//GPIO_SetBits( LED_PORT , LED_PIN );
}

//�������ӳɹ������ⲿͨ��
void work__ble_cont_succeed(void)
{
	work_type.state |= WK_BLE_CONT_STATE;
	//GPIO_ResetBits( LED_PORT , LED_PIN );
    
    // ���ӳɹ�����������һ��ʵʱ����
//    work__send_realtime_data_via_ble();
}

int test_packlen=0;
int test_pack[500];

//�������մ���
//蓝牙接收处理
void work__ble_rx_handle(uint8_t *data, uint16_t len)
{
	//蓝牙接收到数据的时候就清除连接超时计数器
	work_type.ble_cont_timeout_time_buf = 0;
	//
	
	if ( strstr( (char *)data, "ota_data:") )
	{
		
		char *pack_all_l;
		char *pack_num_l;
		char *pack_size_l;
		// ota_data:1000:1:400:
		pack_all_l = strstr( (char *)data,":");
		work_type.upgrade.pack_all =atol( pack_all_l+1);
		pack_num_l = strstr( (char *)pack_all_l+1,":");
		work_type.upgrade.pack_num =atol( pack_num_l+1);
		pack_size_l = strstr( (char *)pack_num_l+1,":");
		work_type.upgrade.pack_size =atol( pack_size_l+1);
		
		
		work__save_upgrade_pack( strstr( (char *)pack_size_l+1,":")+1 ,work_type.upgrade.pack_size, work_type.upgrade.pack_num*400+UPGRADEPACK_START_ADDR );
		
		test_pack[work_type.upgrade.pack_num] = work_type.upgrade.pack_size;
		
		work_type.upgrade.len += work_type.upgrade.pack_size;
		
		// 让蓝牙协议栈有机会处理底层事件，避免 flash 写入耗时导致 BLE 堆积
		rwip_schedule();
		
		//如果接收长度等于固件长度的话
		if ( work_type.upgrade.len >= work_type.upgrade.all_len )
		{
			work__save_upgrade_pack_check_md5();
		}
		else
		{
			mysys__ble_send( "{\"otp\":\"ota_data_ack\",\"state\":\"succeed\"}",sizeof( "{\"otp\":\"ota_data_ack\",\"state\":\"succeed\"}" ) );
		}
	}
	else if ( strstr( (char *)data, "{\"otp\":\"cont\"}") )
	{
		// WK_BLE_TESTSYNCHRODATA
		event__in( WK_BLE_TESTSYNCHRODATA , EV_ONCE , NULL,0 );
	}
	
	else if ( strstr( (char *)data, "{\"otp\":\"times_set\"") )
	{
		// WK_BLE_TESTSYNCHRODATA
		//event__in( WK_APP_SET_TIMER , EV_ONCE , NULL,0 );
		//long lnum = atol("123456");
		work_type.app_timestamp = (uint32_t)atol(( char *) data+31) +8*60*60;
		
		int y;
		char mon,d,h,m,s; 
		
		mytimestamp__timestamp_date(
			work_type.app_timestamp,
			&y,&mon,&d,&h,&m,&s
		);
		RTC_1DateStructure.Year = y-2000;
		RTC_1DateStructure.Month = mon;
		RTC_1DateStructure.Date = d;
		RTC_1TimeStructure.Hours = h;
		RTC_1TimeStructure.Minutes = m;
		RTC_1TimeStructure.Seconds = s;
		
		RTC_SetDate(RTC_FORMAT_BIN, 		&RTC_1DateStructure);
		RTC_ConfigTime(RTC_FORMAT_BIN, 	&RTC_1TimeStructure);
		mysys__ble_send( "{\"otp\":\"times_set_ack\",\"state\":\"succeed\"}",sizeof( "{\"otp\":\"times_set_ack\",\"state\":\"succeed\"}" ) );
		
	}
	else if ( strstr( (char *)data, "{\"otp\":\"get_keys\"}") )
	{
		// WK_BLE_TESTSYNCHRODATA
		//event__in( WK_BLE_TESTSYNCHRODATA , EV_ONCE , NULL,0 );
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"get_keys_ack\",\
\"ClientId\":\"%s\",\
\"Username\":\"%s\",\
\"Password\":\"%s\",\
\"state\":\"succeed\"}", work_type.config.ClientId,work_type.config.Username,work_type.config.Password  );
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
	} 
	else if ( strstr( (char *)data, "{\"otp\":\"ota\"") )
	{
		memset( test_pack , 0 ,sizeof(test_pack) );
		memset( &work_type.upgrade,0,sizeof(work_type.upgrade) );
		
		char *all_len_l;
		all_len_l = strstr( (char *)data,"\"len\":");
		work_type.upgrade.all_len = atoi( all_len_l+6 );
		
		char *md5_16_l;
		md5_16_l = strstr( (char *)data,"\"md5_16\":");
		memcpy( work_type.upgrade.md5_16,md5_16_l+10,16  );
		
		//versions
		char *versions_l;
		versions_l = strstr( (char *)data,"versions");
		memcpy( work_type.upgrade.versions ,versions_l+11, 6  );
		
		work_type.state |=  WK_UP_STATE;//设置为更新固件状态
		mysys__ble_send( "{\"otp\":\"ota_ack\",\"state\":\"succeed\"}",sizeof( "{\"otp\":\"ota_ack\",\"state\":\"succeed\"}" ) );
		
	}
}
//������
static void work__ble_open(void)
{
	//����򿪹��˾Ͳ��ٴ���
	if ( work_type.state&WK_OPEN_BLE )return;
	//�����������е��¼�����ֹϵͳ�����Լ���������
	
	//WK_BLE_RUN
	//WK_OPEN_BLE 
	work_type.ble_open_time_buf =0;
	work_type.state |= WK_OPEN_BLE;
	work__heart_ds();//������֮ǰ���Ϲر����ʲɼ�
	app_ble_out_sleep_init();
}

//�����������е�
static void work__ble_open_ing( uint32_t res )
{
	//��������򿪱�־Ϊ����Ļ�����ζ��Ҫ�ر�������
	if ( (work_type.state & WK_OPEN_BLE)==0 )
	{
		//����ɾ���ʱ��������ѭ���¼�		
		event__clean_cycle(res);
		hp_ble_adv_stop();
		hp_ble_disconnect();
		//����Ǵ�������״̬�¹ر���������ζ������ʧ��
		if ( work_type.state& WK_UP_STATE )
		{
			work_type.state &=~WK_UP_STATE;
			pwm__set(500);
			delay_n_10us(200*1000);
			pwm__set(1001);
		}
		work__heart_nowStart();//�ر����������Ͽ����ɼ�
		
	}
}

//����ͬ�����ݵȴ�Ӧ��ע�⣡����������Ӧ��У��Ҫ����
static char work__ble_synchrodata_handle__loding_ack(void)
{
	//�ȴ���5����
	for (int a=0;a<5;a++)
	{
		//�ȴ�ͬʱ��һ�������߳�ջ
		rwip_schedule();
		delay_n_ms(1);
	}
	return 0;
}

//����ͬ�����ݴ���
static void work__ble_synchrodata_handle(void)
{
	//��־Ϊͬ������״̬
	work_type.state |= WK_BLE_SYNCHRODATA;
	
	work__heart_ds();
	
	W25QXX_WAKEUP();	
	
	//cont_ack
	//�������ӳɹ����豸�����汾��
	sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"cont_ack\",\
\"keys\":\"succeed\",\
\"versions\":\"%s\",\
\"state\":\"succeed\"}", 
	DEV_VERSIONS);
	mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
	
	/*------------------��ͬ������------------------------------*/
	#if 1
	sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"power\",\"data\":[%d]}", work_type.power );
	mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
	//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
	if (work__ble_synchrodata_handle__loding_ack() != 0)
	{
		goto out;
	}
	#endif
	/*------------------��ͬ������------------------------------*/
	
	
	/*------------------��ͬ�����ն�------------------------------*/

	#if 1
	uint16_t buf_illuminance[25];
	
	//���Ӧ�÷��͵Ĺ�ȶ���
	uint32_t illuminance_num = work_type.illuminance_save_num/25 ;
	//����С��25�Ĺ������
	if ( work_type.illuminance_save_num%25 )
	{
		illuminance_num ++;
	}
	
	for ( uint32_t a=0;a<illuminance_num;a++ )
	{
		//W25QXX_WAKEUP();	
		W25QXX_Read( 
			(uint8_t*)&buf_illuminance,
			LX_START_DATE_ADD + a*25*LX_DATE_ONCE_SIZE, 
			sizeof(buf_illuminance)  );	
		//W25QXX_PowerDown();	
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"LX\",\
\"timestamp\":%u,\
\"data\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}\x00",
		work_type.illuminance_save_start_timestamp + a*(uint32_t)25*30 -8*60*60,
		buf_illuminance[0],buf_illuminance[1],buf_illuminance[2],buf_illuminance[3],buf_illuminance[4],buf_illuminance[5],buf_illuminance[6],buf_illuminance[7],buf_illuminance[8],buf_illuminance[9],
		buf_illuminance[10],buf_illuminance[11],buf_illuminance[12],buf_illuminance[13],buf_illuminance[14],buf_illuminance[15],buf_illuminance[16],buf_illuminance[17],buf_illuminance[18],buf_illuminance[19],
		buf_illuminance[20],buf_illuminance[21],buf_illuminance[22],buf_illuminance[23],buf_illuminance[24]
		);
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
		//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
		if (work__ble_synchrodata_handle__loding_ack() != 0)
		{
			goto out;
		}
	}
	
	#endif
	/*------------------��ͬ�����ն�------------------------------*/

	/*------------------��ͬ������------------------------------*/
	#if 1
	uint16_t buf_heart[25];
	
	//���Ӧ�÷��͵����ʶ���
	uint32_t heart_num = work_type.heart_rate_save_num/25 ;
	//����С��25����������
	if ( work_type.heart_rate_save_num%25 )
	{
		heart_num ++;
	}
	
	for ( uint32_t a=0;a<heart_num;a++ )
	{
		
		for (uint32_t q=0;q<25;q++)
		{
			W25QXX_Read(
				(uint8_t*)&buf_heart+q*2,
				HEART_START_DATE_ADD + a*25*HEART_DATE_ONCE_SIZE + q*HEART_DATE_ONCE_SIZE ,
				2  );	
		}
		
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"hrrest2\",\
\"timestamp\":%u,\
\"data\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}\x00",
		work_type.heart_rate_save_start_timestamp + a*25*HEART_SAVE_PERIOD -8*60*60,// HEART_SAVE_HZ 0.01
		buf_heart[0],buf_heart[1],buf_heart[2],buf_heart[3],buf_heart[4],buf_heart[5],buf_heart[6],buf_heart[7],buf_heart[8],buf_heart[9],
		buf_heart[10],buf_heart[11],buf_heart[12],buf_heart[13],buf_heart[14],buf_heart[15],buf_heart[16],buf_heart[17],buf_heart[18],buf_heart[19],
		buf_heart[20],buf_heart[21],buf_heart[22],buf_heart[23],buf_heart[24]
		);
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
		//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
		if (work__ble_synchrodata_handle__loding_ack() != 0)
		{
			goto out;
		}
	}
	
	#endif
	/*------------------��ͬ������------------------------------*/
	
	/*------------------��ͬ����̬------------------------------*/
	#if 0
	short buf_posture[25];
	
	//���Ӧ�÷��͵����ʶ���
	uint32_t posture_num = work_type.posture_save_num ;
//	//����С��25����������
//	if ( work_type.posture_save_num%25 )
//	{
//		posture_num ++;
//	}
	
	for ( uint32_t a=0;a<posture_num;a++ )
	{
		//X
		W25QXX_Read( 
			(uint8_t*)&buf_posture,
			POSE_START_DATE_ADD  +a*POSE_DATE_ONCE_SIZE , 
			POSE_DATE_HZ*2  );					
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"accelerometer\",\
\"timestamp\":%u,\
\"data\":{\"x\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}}\x00",
		work_type.posture_save_start_timestamp + a*POSE_SAVE_PERIOD,// HEART_SAVE_HZ 0.01
		buf_posture[0],buf_posture[1],buf_posture[2],buf_posture[3],buf_posture[4],buf_posture[5],buf_posture[6],buf_posture[7],buf_posture[8],buf_posture[9],
		buf_posture[10],buf_posture[11],buf_posture[12],buf_posture[13],buf_posture[14],buf_posture[15],buf_posture[16],buf_posture[17],buf_posture[18],buf_posture[19],
		buf_posture[20],buf_posture[21],buf_posture[22],buf_posture[23],buf_posture[24]
		);
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
		//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
		if (work__ble_synchrodata_handle__loding_ack() != 0)
		{
			goto out;
		}
		
		
		//Y
		W25QXX_Read( 
			(uint8_t*)&buf_posture,
			POSE_START_DATE_ADD  +a*POSE_DATE_ONCE_SIZE+25*2 , 
			POSE_DATE_HZ*2  );	
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"accelerometer\",\
\"timestamp\":%u,\
\"data\":{\"y\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}}\x00",
		work_type.posture_save_start_timestamp + a*POSE_SAVE_PERIOD,// HEART_SAVE_HZ 0.01
		buf_posture[0],buf_posture[1],buf_posture[2],buf_posture[3],buf_posture[4],buf_posture[5],buf_posture[6],buf_posture[7],buf_posture[8],buf_posture[9],
		buf_posture[10],buf_posture[11],buf_posture[12],buf_posture[13],buf_posture[14],buf_posture[15],buf_posture[16],buf_posture[17],buf_posture[18],buf_posture[19],
		buf_posture[20],buf_posture[21],buf_posture[22],buf_posture[23],buf_posture[24]
		);
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
		//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
		if (work__ble_synchrodata_handle__loding_ack() != 0)
		{
			goto out;
		}
		
		//Z
		W25QXX_Read( 
			(uint8_t*)&buf_posture,
			POSE_START_DATE_ADD  +a*POSE_DATE_ONCE_SIZE+50*2 , 
			POSE_DATE_HZ*2  );	
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"accelerometer\",\
\"timestamp\":%u,\
\"data\":{\"z\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}}\x00",
		work_type.posture_save_start_timestamp + a*POSE_SAVE_PERIOD,// HEART_SAVE_HZ 0.01
		buf_posture[0],buf_posture[1],buf_posture[2],buf_posture[3],buf_posture[4],buf_posture[5],buf_posture[6],buf_posture[7],buf_posture[8],buf_posture[9],
		buf_posture[10],buf_posture[11],buf_posture[12],buf_posture[13],buf_posture[14],buf_posture[15],buf_posture[16],buf_posture[17],buf_posture[18],buf_posture[19],
		buf_posture[20],buf_posture[21],buf_posture[22],buf_posture[23],buf_posture[24]
		);
		mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
		//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
		if (work__ble_synchrodata_handle__loding_ack() != 0)
		{
			goto out;
		}
	}
	
	#endif
	/*------------------��ͬ����̬------------------------------*/
	
	/*------------------��ͬ������------------------------------*/
	#if 1
	uint32_t buf_steps[STEPS_DATE_NUM*2];
	
	//���Ӧ�÷��͵Ĳ���
	uint32_t steps_num = work_type.steps_save_num ;
	if (steps_num>0)
	{
		//��ȡ�����еĲ���
		W25QXX_Read( 
			(uint8_t*)&buf_steps,
			STEPS_START_ADDR , 
			(uint16_t)STEPS_DATE_SIZE  );	
		
		//ѭ���������еĲ���
		for (int a=0;a<work_type.steps_save_num;a++)
		{
			sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"step_num\",\
\"timestamp\":%u,\
\"data\":[%u]}\x00",
			buf_steps[a*2]-8*60*60,buf_steps[a*2+1]*1.5
			);
			mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
			//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
			if (work__ble_synchrodata_handle__loding_ack() != 0)
			{
				goto out;
			}
		}
	
	
	
	}
	if ( 
		work_type.daily_step_count!=0&&
		work_type.steps_start_timestamp != work_type.old_send_steps_start_timestamp//���и��²�����ʱ����ϱ�

	)
	{
		
		work_type.old_send_steps_start_timestamp = work_type.steps_start_timestamp;//��һ�¾ɵ��ϱ�ʱ���
		//�ѵ�ǰû�����Ĳ���Ҳ���ͳ�ȥ
		sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"step_num\",\
\"timestamp\":%u,\
\"data\":[%u]}\x00",
			work_type.steps_start_timestamp -8*60*60, (uint32_t)((float)work_type.daily_step_count*1.5)
			);
			mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
			//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
			if (work__ble_synchrodata_handle__loding_ack() != 0)
			{
				goto out;
			}
	}
	
	work_type.steps_save_num=0;
	
	#endif
	/*------------------��ͬ������------------------------------*/
	
	/*------------------��ͬ��˯��ʱ��------------------------------*/
	#if 1
	
	//���Ӧ�÷��͵�˯��ʱ�����
	uint32_t sleeps_num = work_type.sleeps_save_num ;

	if (sleeps_num>0)
	{
		for ( uint32_t a=0;a<sleeps_num;a++ )
		{
			
			uint32_t buf[2];
			
			//W25QXX_WAKEUP();	
			W25QXX_Read( 
				(uint8_t*)&buf,
				SLEEP_START_ADDR + a*SLEEP_DATE_ONCE_SIZE, 
				SLEEP_DATE_ONCE_SIZE  );	
			//W25QXX_PowerDown();	
	//{"otp":"sleep_time","timestamp":1758624940,"data":[120]}
			sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"sleep_time\",\
\"timestamp\":%u,\
\"data\":[%u]}\x00",
			buf[0] -8*60*60 ,
			buf[1]/60/60);
			mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
			//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
			if (work__ble_synchrodata_handle__loding_ack() != 0)
			{
				goto out;
			}
		}
		
		
		//
		
		work_type.sleeps_save_num = 0;
	}
	if ( //work_type.daily_sleep_time
			work_type.daily_sleep_time!=0&&
			work_type.sleep_start_time != work_type.sleeps_lod_timestamp//���и��²�����ʱ����ϱ�

		)
		{
			work_type.sleeps_lod_timestamp = work_type.sleep_start_time;
			sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"sleep_time\",\
\"timestamp\":%u,\
\"data\":[%u]}\x00",
			work_type.sleep_start_time-8*60*60,
			work_type.daily_sleep_time/60);
			mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
			//û��Ӧ��ͬ��ʧ�ܣ��˳��ȴ�����
			if (work__ble_synchrodata_handle__loding_ack() != 0)
			{
				goto out;
			}
			
		}
	
	
	#endif
	/*------------------��ͬ��˯��ʱ��------------------------------*/

		
		
	
//�����豸��Ϣ������ϸ�app	
	sprintf( (char *)work_type.ble_tx_buf ,"{\"otp\":\"send_end\"}");
	mysys__ble_send( work_type.ble_tx_buf, strlen((char *)work_type.ble_tx_buf) );
	
	work_type.heart_rate_save_start_timestamp =0;
	work_type.heart_rate_save_num =0;
	
	work_type.posture_save_start_timestamp =0;
	work_type.posture_save_num =0;
	
	work_type.illuminance_save_start_timestamp =0;
	work_type.illuminance_save_num =0;
	
	work_type.sleeps_save_num =0;
	work_type.steps_save_num=0;
	//������Ͼ͸�ʽ��flash��ע�⣡�����������������ϸ��������ʽ��
	W25QXX_Erase_Chip();
	W25QXX_Write_NoCheck( (uint8_t*)&work_type.config,CONFIG_START_ADD, sizeof(work_type.config)  );	
	
	out:
	W25QXX_PowerDown();	
	work_type.state &=~ WK_BLE_SYNCHRODATA;
}

//������ʱ���ĸ��ִ���
static void work__ble_time_handle(void)
{
//	return ;
	//ֻ���������ر�״̬�²���ִ�������ʱ��������������
	if ( (work_type.state&WK_OPEN_BLE)==0 )
	{
		//work_type.ble_open_time_buf =0;
		work_type.ble_interval_open_time_buf ++;
		//��ʱ������
		if ( work_type.ble_interval_open_time_buf == work_type.ble_interval_open_time_set )
		{
			work_type.ble_interval_open_time_buf = 0;
			event__in( WK_BLE_OPEN , EV_ONCE , NULL,0 );
		}
	}
	
	if ( (work_type.state&WK_BLE_CONT_STATE) )  //�����ڴ����ӵ�ʱ��Ϳ�ʼ����
	{
		work_type.ble_cont_timeout_time_buf++;
		if ( work_type.ble_cont_timeout_time_set == work_type.ble_cont_timeout_time_buf )
		{
			work__ble_close();
		}
	}
	
	
	//�����򿪵�ʱ����ܹ������ʱ�䴦��
	if ( (work_type.state&WK_OPEN_BLE)==0 )return;
	//���������ӳɹ���ʱ��͹رգ��رյȴ����������ر�
	if ( (work_type.state&WK_BLE_CONT_STATE) )return;
	//GPIO_TogglePin( LED_PORT , LED_PIN );
	
	work_type.ble_open_time_buf ++;
	if ( work_type.ble_open_time_buf ==work_type.ble_open_time_set )
	{
		work__ble_close();
	}
}

#endif 
/*-----������������-------------------------------------------------------------------------------------------------------*/

/*-----��繤�����ݴ�-------------------------------------------------------------------------------------------------------*/
#if 1
//��綨ʱ������
void work__charge_time_handle(void)
{
//	return ;
	if( GPIO_ReadInputDataBit( POW_5V_PORT , POW_5V_PIN ) == SET )
	{
		work_type.state |= WK_CHARGE_STATE;
		
		
		delay_n_ms(5);
		if ( 
			
			//(GPIO_ReadInputDataBit( POW_U2_CHRG_PORT , POW_U2_CHRG_PIN ) == RESET ) &&
			(work_type.power<90)
		)
		{
			work_type.power_pwm_value +=5;
			if ( work_type.power_pwm_value <1000 )
			{
				pwm__set(  work_type.power_pwm_value  );
				//work_type.power_pwm_value =0;
			}
			else if ( work_type.power_pwm_value <2000 )
			{
				pwm__set(  2000 - work_type.power_pwm_value  );
			}
			else 
			{
				work_type.power_pwm_value =0;
			}
		}
		else
		{
			pwm__set(0);
		}
		
	}
	else
	{
		if ( work_type.state & WK_CHARGE_STATE )
		{
			work_type.state &=~ WK_CHARGE_STATE;
			pwm__set(0xffff);
		}
		
	}
}

#endif
/*-----��繤�����ݴ�-------------------------------------------------------------------------------------------------------*/



/*-----д���������-------------------------------------------------------------------------------------------------------*/
#if 1

char work__in_test_data_flg=0;
void  work__in_test_data()
{//return ;
	if (work__in_test_data_flg)
	{
		work__in_test_data_flg=0;
		for ( int a=0;a<400;a++ )
		{
			work__heart_save_handle();
		}
		for ( int a=0;a<800;a++ )
		{
			work__save_illuminance(0);
		}
	}
}

#endif 
/*-----д���������-------------------------------------------------------------------------------------------------------*/


/*----�ⲿ����---------------------------------------------------------------------------------------------------*/
#if 1
extern char sleep_flg;

///ÿ�λ�����Ҫ����������
void work__rouse(void)
{
	//����ͬ������״̬,0������״̬��1����״̬��
	if ( work_type.state & WK_BLE_SYNCHRODATA )
	{
		return ;
	}
	
	sleep_flg =0;
	
	//����ǲ��Ǵ��ڳ��״̬
	work__power_check_handle();
	work_type.new_timestamp = work__save_timestamp();
	//�жϰ����ǲ��ǳ���
	if( GPIO_ReadInputDataBit( SW_PORT, SW_PIN ) == RESET )
	{
		work_type.sw_down_time_buf ++;
		if ( work_type.sw_down_time_buf == work_type.sw_down_time_set ) 
		{
			if ( (work_type.state&WK_OPEN_BLE)==0 )
			{
				//����ִ���¼��������Ǵ�����
				event__in( WK_BLE_OPEN , EV_ONCE , NULL,0 );
			}
		}
		
	}
	else
	{
		work_type.sw_down_time_buf =0;
	}
	//�жϰ����ǲ��ǳ���
	
	//������ڵ����͵�״̬���Ͳ�������Щ�¼�
	if ( work_type.state & WK_LOW_POWER )
	{
		GPIO_ResetBits( LED_PORT , LED_PIN );
		delay_n_ms(10);
		GPIO_SetBits( LED_PORT , LED_PIN );
		return ;
	}
	//
	
	work__ble_time_handle();
	
	// ��������ʱ����ʵʱ���ݣ�����ÿ30�뷢��һ�Σ�
//    static uint32_t realtime_send_counter = 0;
//    realtime_send_counter++;
//    if (realtime_send_counter >= 30) { // 30�뷢��һ��
//        realtime_send_counter = 0;
//        // ֻ������������״̬�²ŷ���ʵʱ����
//        if (work_type.state & WK_BLE_CONT_STATE) {
//            event__in(WK_SEND_REALTIME_DATA, EV_ONCE, NULL, 0);
//        }
//    }
	
	//�����ڳ��״̬������һ������
	if ( (work_type.state & WK_CHARGE_STATE)==0 )
	{
		
		
		//�ж��ǲ��ǵ��˻�ȡ���ȵ�ʱ��
		work_type.get_lx_time++;
		if ( work_type.set_lx_time <= work_type.get_lx_time )
		{
			work_type.get_lx_time=0;
			//WK_GET_BRIGHTNESS д���ȡ�����¼�
			event__in( WK_GET_BRIGHTNESS , EV_ONCE , NULL,0 );
		}
	//	//�ж��ǲ��ǵ��˻�ȡ���ȵ�ʱ��
		
		//��ȡ��̬�Ĵ���
		work__posture_int_handle();
		//��ȡ���ʵĴ���
		work__heart__int_handle();
		
		//�������жϴ���
		work__steps__int_handle();
	}
}

//������������������ʱ
void work__handle(void)
{
	work__in_test_data();
	
	uint32_t res = event__get( &work_type.ev_flg,work_type.ev_buf,&work_type.ev_len );
	if ( res!=0xffffffff )
	{
		switch( work_type.ev_flg )
		{
			 
			//���Ȼ�ȡ
			case WK_GET_BRIGHTNESS:
			{
				//GPIO_TogglePin( LED_PORT , LED_PIN );
				work__save_illuminance(0);
			}
			break;
			
			//������
			case WK_BLE_OPEN:
			{
				work__ble_open();
			}
			break;
			
			//��������������
			case WK_BLE_OPEN_ING://�����ʹ�����
			{
				work__ble_open_ing(res);
			}
			break;
			
			//������
			case WK_OPEN_HEART://�����ʹ�����
			{
				work__heart_en();
			}
			break;
			
			//�ر�����
			case WK_CLOSE_HEART://�����ʹ�����
			{
				work__heart_ds();
			}
			break;
			
			//��ȡ������Ҫ����������
			case WK_GET_HEART:
			{
				work__heart_get_handle();
			}
			break;
			
			//��ʱ�������ʣ����������Ƿ��ȡ�ɹ�
			case WK_SAVE_HEART:
			{
				work__heart_save_handle();
			}
			break;
			
			//������̬����
//			case WK_SAVE_POSTURE:
//			{
//				work__save_posture();
//			}
//			break;
			//
			
			//��ʼͬ������
			case WK_BLE_TESTSYNCHRODATA:
			{
				//work__ble_close();
				work__ble_synchrodata_handle();
			}
			break;
			
			//��ȡ��̬
			case WK_GET_POSTURE:
			{
				work__posture_get();
			}
			break;
			
			//��ȡ����
			case WK_GET_POWER:
			{
				work__power_check();
			}
			break;
		}
	}
	else//û���¼���ʱ���ִ����������
	{
		work__charge_time_handle();
		rwip_schedule();
		
		//���ڳ��״̬�Ż�ɼ����ʺ�����
		if ( (work_type.state & WK_CHARGE_STATE)==0 )
		{
			if ( (work_type.state&WK_BLE_CONT_STATE)==0 )
			{
				//GPIO_TogglePin( LED_PORT , LED_PIN );
				sleep__en();
			}
			
			//����ֻ�д򿪵�ʱ��Ż��������
			if ( work_type.state & WK_GET_HEART_ING )
			{
				work__heart_handle();
			}
		}
	}
}

#endif
/*----�ⲿ����---------------------------------------------------------------------------------------------------*/

/*----�ײ�---------------------------------------------------------------------------------------------------*/
#if 1

void work__init(void)
{
	memset( &work_type , 0, sizeof(work_type) );
	
	W25QXX_WAKEUP();	
	W25QXX_Read( (uint8_t*)&work_type.config,CONFIG_START_ADD, sizeof(work_type.config)  );	
	W25QXX_PowerDown();
	
	if ( strcmp(work_type.config.name, DEV_NAME)  )
	{
		W25QXX_WAKEUP();	
		memset( &work_type , 0, sizeof(work_type) );
		W25QXX_Erase_Chip(); 
		memcpy( work_type.config.name,DEV_NAME,sizeof(DEV_NAME) );
		W25QXX_Write_NoCheck( (uint8_t*)&work_type.config,CONFIG_START_ADD, sizeof(work_type.config)  );	
		W25QXX_PowerDown();
	}

	
	
	
	//��ʼ����ȴ��湦��
	work__save_init_illuminance();
	work__save_init_heart();
	
	work_type.sw_down_time_set =3;//���ð�������Ĭ��ʱ��
	work_type.set_lx_time=30;//�������Ȳ���ʱ��
	work_type.ble_open_time_set =40*1;//��������������ʱ��
	
	work_type.ble_interval_open_time_set =60*1;//���ö�ʱ������ʱ������Ҳ���Ƕ�ô�һ�Σ�Ĭ��1����һ��
	// 开机/复位后立即开启一次广播窗口，覆盖 OTA 重启后快速重连场景
	event__in( WK_BLE_OPEN , EV_ONCE , NULL,0 );
	
	work_type.set_heart_time = 60*5;//���û�ȡ����ʱ��
	//work_type.set_heart_time = 60;//���û�ȡ����ʱ��
	work_type.out_heart_time = 30;//���û�ȡ���ʳ�ʱʱ��Ϊxx��
	
	work_type.set_heart_save_time = HEART_SAVE_PERIOD;//���ñ������ʵ�ʱ��Ϊ
	//work_type.set_posture_save_time =POSE_SAVE_PERIOD;//������̬����ʱ��Ϊ1����
	work_type.set_posture_save_time =1;//������̬����ʱ��Ϊ1����
	
	
	//�����������ӳ���5��û��ͨ��ʱ�͹ر�
	work_type.ble_cont_timeout_time_set =10;
#if STEP_STET_EN
	work_type.ble_cont_timeout_time_set =9999;
#endif
	
	work_type.daily_step_count =0;
	work_type.steps_start_timestamp = work__save_timestamp();
	
	work_type.daily_sleep_time =0;
//	work_type.sleeps_start_timestamp = work__save_timestamp();
	
	
	
	// ��ʼ���˶�˯���㷨��ر���
    work_type.step_count = 0;
    work_type.daily_step_count = 0;
    work_type.last_daily_reset_time = work__save_timestamp();
    work_type.sleep_state = SLEEP_AWAKE;
    work_type.activity_level = ACTIVITY_LOW;
    work_type.last_step_time = 0;
    work_type.sleep_start_time = 0;
    work_type.total_sleep_time = 0;
    work_type.deep_sleep_time = 0;
    work_type.light_sleep_time = 0;
    work_type.daily_sleep_time = 0;
    work_type.daily_deep_sleep_time = 0;
    work_type.daily_light_sleep_time = 0;
    work_type.resting_heart_rate = 70; // Ĭ�Ͼ�Ϣ����
    work_type.heart_rate_variability = 0;
    work_type.last_activity_time = 0;
    work_type.activity_intensity = 0.0f;
    work_type.daily_active_minutes = 0;
    work_type.last_active_check_time = work__save_timestamp();
    work_type.step_sensitivity = 1; // Ĭ����������
    
//    // ��ʼ����̬������ر���
//    work_type.pattern_consistency = 0;
//    memset(work_type.recent_step_times, 0, sizeof(work_type.recent_step_times));
//    work_type.step_time_index = 0;
//    memset(work_type.recent_step_magnitudes, 0, sizeof(work_type.recent_step_magnitudes));
//    work_type.step_magnitude_index = 0;
//    
//    // ��ʼ�������ü��ٶ�����
//    work_type.debug_accel_x = 0.0f;
//    work_type.debug_accel_y = 0.0f;
//    work_type.debug_accel_z = 0.0f;
//    work_type.debug_accel_magnitude = 0.0f;
	
	//test ��������
	memcpy ( work_type.config.ClientId, ClientId_NAME ,sizeof( ClientId_NAME ) );
	memcpy ( work_type.config.Username, Username_NAME ,sizeof( Username_NAME ) );
	memcpy ( work_type.config.Password, Password_NAME ,sizeof( Password_NAME ) );
}

#endif
/*----�ײ�---------------------------------------------------------------------------------------------------*/
