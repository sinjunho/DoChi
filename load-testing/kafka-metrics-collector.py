#!/usr/bin/env python3
"""
Kafka 성능 메트릭 실시간 수집기
파티셔닝 적용 전후 상세 성능 데이터 수집
"""

import time
import json
import threading
import psutil
import logging
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional
from confluent_kafka.admin import AdminClient, ConfigResource
from confluent_kafka import Consumer, Producer, TopicPartition
import asyncio
import aiohttp
from datetime import datetime, timedelta
import matplotlib.pyplot as plt
import pandas as pd

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

@dataclass
class KafkaMetrics:
    """Kafka 상세 메트릭"""
    timestamp: float
    
    # Producer 메트릭
    producer_send_rate: float = 0.0
    producer_request_rate: float = 0.0
    producer_batch_size_avg: float = 0.0
    producer_record_send_rate: float = 0.0
    
    # Consumer 메트릭
    consumer_fetch_rate: float = 0.0
    consumer_records_consumed_rate: float = 0.0
    consumer_lag: Dict[int, int] = None
    
    # 파티션 메트릭
    partition_count: int = 0
    partition_distribution: Dict[int, int] = None
    partition_leader_distribution: Dict[int, str] = None
    
    # 브로커 메트릭
    broker_incoming_byte_rate: float = 0.0
    broker_outgoing_byte_rate: float = 0.0
    broker_request_rate: float = 0.0
    
    # 지연시간 메트릭
    end_to_end_latency: float = 0.0
    producer_latency_avg: float = 0.0
    consumer_latency_avg: float = 0.0

@dataclass
class SystemMetrics:
    """시스템 리소스 메트릭"""
    timestamp: float
    cpu_percent: float
    memory_percent: float
    disk_read_bytes: int
    disk_write_bytes: int
    network_bytes_sent: int
    network_bytes_recv: int
    open_file_descriptors: int
    tcp_connections: int

@dataclass
class VideoCallMetrics:
    """화상채팅 관련 메트릭"""
    timestamp: float
    active_rooms: int
    total_participants: int
    avg_response_time: float
    api_success_rate: float
    websocket_connections: int

class KafkaMetricsCollector:
    """Kafka 메트릭 수집기"""
    
    def __init__(self, bootstrap_servers: str = "localhost:9092"):
        self.bootstrap_servers = bootstrap_servers
        self.admin_client = AdminClient({'bootstrap.servers': bootstrap_servers})
        self.metrics_history: List[KafkaMetrics] = []
        self.is_collecting = False
        
    def get_topic_metadata(self, topic_name: str) -> Dict:
        """토픽 메타데이터 조회"""
        try:
            metadata = self.admin_client.list_topics(topic=topic_name, timeout=10)
            topic_metadata = metadata.topics.get(topic_name)
            
            if topic_metadata is None:
                return {"error": f"Topic {topic_name} not found"}
            
            partitions_info = {}
            for partition_id, partition_metadata in topic_metadata.partitions.items():
                partitions_info[partition_id] = {
                    "leader": partition_metadata.leader,
                    "replicas": partition_metadata.replicas,
                    "isrs": partition_metadata.isrs
                }
            
            return {
                "topic": topic_name,
                "partition_count": len(topic_metadata.partitions),
                "partitions": partitions_info
            }
        except Exception as e:
            logger.error(f"Error getting topic metadata: {e}")
            return {"error": str(e)}
    
    def measure_consumer_lag(self, topic: str, group_id: str) -> Dict[int, int]:
        """Consumer Lag 측정"""
        try:
            consumer = Consumer({
                'bootstrap.servers': self.bootstrap_servers,
                'group.id': group_id,
                'auto.offset.reset': 'latest'
            })
            
            # 토픽 파티션 정보 가져오기
            metadata = consumer.list_topics(topic, timeout=10)
            if topic not in metadata.topics:
                return {}
            
            partitions = [TopicPartition(topic, p) for p in metadata.topics[topic].partitions.keys()]
            
            # 현재 오프셋과 마지막 오프셋 비교
            committed = consumer.committed(partitions, timeout=10)
            high_water_marks = consumer.get_watermark_offsets(partitions[0])
            
            lag_info = {}
            for tp in partitions:
                committed_offset = next((c.offset for c in committed if c.topic == tp.topic and c.partition == tp.partition), -1)
                if committed_offset >= 0:
                    high_offset = consumer.get_watermark_offsets(tp)[1]
                    lag_info[tp.partition] = max(0, high_offset - committed_offset)
            
            consumer.close()
            return lag_info
            
        except Exception as e:
            logger.error(f"Error measuring consumer lag: {e}")
            return {}
    
    def measure_end_to_end_latency(self, topic: str) -> float:
        """End-to-End 지연시간 측정"""
        try:
            # Producer로 타임스탬프가 포함된 메시지 전송
            producer = Producer({'bootstrap.servers': self.bootstrap_servers})
            
            start_time = time.time()
            test_message = {
                "test_timestamp": start_time,
                "test_id": f"latency_test_{int(start_time * 1000)}"
            }
            
            producer.produce(topic, json.dumps(test_message))
            producer.flush()
            
            # Consumer로 메시지 수신
            consumer = Consumer({
                'bootstrap.servers': self.bootstrap_servers,
                'group.id': f'latency_test_group_{int(time.time())}',
                'auto.offset.reset': 'latest'
            })
            
            consumer.subscribe([topic])
            
            received_time = None
            timeout_start = time.time()
            
            while time.time() - timeout_start < 10:  # 10초 타임아웃
                msg = consumer.poll(1.0)
                if msg is None:
                    continue
                if msg.error():
                    continue
                
                try:
                    message_data = json.loads(msg.value().decode('utf-8'))
                    if message_data.get('test_id') == test_message['test_id']:
                        received_time = time.time()
                        break
                except:
                    continue
            
            consumer.close()
            producer = None
            
            if received_time:
                return received_time - start_time
            else:
                return -1  # 타임아웃
                
        except Exception as e:
            logger.error(f"Error measuring end-to-end latency: {e}")
            return -1
    
    def collect_kafka_metrics(self, topics: List[str]) -> KafkaMetrics:
        """Kafka 메트릭 수집"""
        metrics = KafkaMetrics(timestamp=time.time())
        
        for topic in topics:
            # 토픽 메타데이터
            metadata = self.get_topic_metadata(topic)
            if "error" not in metadata:
                metrics.partition_count = metadata["partition_count"]
                
                # 파티션 분산 정보
                partition_dist = {}
                leader_dist = {}
                for part_id, part_info in metadata["partitions"].items():
                    partition_dist[part_id] = len(part_info["replicas"])
                    leader_dist[part_id] = str(part_info["leader"])
                
                metrics.partition_distribution = partition_dist
                metrics.partition_leader_distribution = leader_dist
            
            # Consumer lag
            metrics.consumer_lag = self.measure_consumer_lag(topic, "dochi-consumer-group")
            
            # End-to-end latency
            metrics.end_to_end_latency = self.measure_end_to_end_latency(topic)
        
        return metrics
    
    def start_collection(self, topics: List[str], interval: int = 5):
        """메트릭 수집 시작"""
        self.is_collecting = True
        
        def collect_loop():
            while self.is_collecting:
                try:
                    metrics = self.collect_kafka_metrics(topics)
                    self.metrics_history.append(metrics)
                    
                    logger.info(f"Collected metrics - Lag: {metrics.consumer_lag}, "
                              f"E2E Latency: {metrics.end_to_end_latency:.3f}s")
                    
                    time.sleep(interval)
                except Exception as e:
                    logger.error(f"Error in metrics collection: {e}")
                    time.sleep(interval)
        
        collection_thread = threading.Thread(target=collect_loop, daemon=True)
        collection_thread.start()
        logger.info(f"Started Kafka metrics collection for topics: {topics}")
    
    def stop_collection(self):
        """메트릭 수집 중지"""
        self.is_collecting = False
        logger.info("Stopped Kafka metrics collection")

class SystemMetricsCollector:
    """시스템 메트릭 수집기"""
    
    def __init__(self):
        self.metrics_history: List[SystemMetrics] = []
        self.is_collecting = False
    
    def collect_system_metrics(self) -> SystemMetrics:
        """시스템 메트릭 수집"""
        # CPU 및 메모리
        cpu_percent = psutil.cpu_percent(interval=1)
        memory = psutil.virtual_memory()
        
        # 디스크 I/O
        disk_io = psutil.disk_io_counters()
        
        # 네트워크 I/O
        net_io = psutil.net_io_counters()
        
        # 파일 디스크립터 및 연결 수
        try:
            process = psutil.Process()
            open_fds = process.num_fds() if hasattr(process, 'num_fds') else 0
        except:
            open_fds = 0
        
        try:
            tcp_connections = len([conn for conn in psutil.net_connections() if conn.type == 1])
        except:
            tcp_connections = 0
        
        return SystemMetrics(
            timestamp=time.time(),
            cpu_percent=cpu_percent,
            memory_percent=memory.percent,
            disk_read_bytes=disk_io.read_bytes if disk_io else 0,
            disk_write_bytes=disk_io.write_bytes if disk_io else 0,
            network_bytes_sent=net_io.bytes_sent if net_io else 0,
            network_bytes_recv=net_io.bytes_recv if net_io else 0,
            open_file_descriptors=open_fds,
            tcp_connections=tcp_connections
        )
    
    def start_collection(self, interval: int = 5):
        """시스템 메트릭 수집 시작"""
        self.is_collecting = True
        
        def collect_loop():
            while self.is_collecting:
                try:
                    metrics = self.collect_system_metrics()
                    self.metrics_history.append(metrics)
                    
                    logger.info(f"System metrics - CPU: {metrics.cpu_percent:.1f}%, "
                              f"Memory: {metrics.memory_percent:.1f}%, "
                              f"TCP Conns: {metrics.tcp_connections}")
                    
                    time.sleep(interval)
                except Exception as e:
                    logger.error(f"Error collecting system metrics: {e}")
                    time.sleep(interval)
        
        system_thread = threading.Thread(target=collect_loop, daemon=True)
        system_thread.start()
        logger.info("Started system metrics collection")
    
    def stop_collection(self):
        """시스템 메트릭 수집 중지"""
        self.is_collecting = False
        logger.info("Stopped system metrics collection")

class VideoCallMetricsCollector:
    """화상채팅 메트릭 수집기"""
    
    def __init__(self, api_base_url: str = "http://localhost:8080/api"):
        self.api_base_url = api_base_url
        self.metrics_history: List[VideoCallMetrics] = []
        self.is_collecting = False
    
    async def collect_api_metrics(self) -> VideoCallMetrics:
        """API 메트릭 수집"""
        metrics = VideoCallMetrics(
            timestamp=time.time(),
            active_rooms=0,
            total_participants=0,
            avg_response_time=0.0,
            api_success_rate=0.0,
            websocket_connections=0
        )
        
        try:
            async with aiohttp.ClientSession() as session:
                # API 응답 시간 측정
                start_time = time.time()
                async with session.get(f"{self.api_base_url}/videocall/rooms") as response:
                    response_time = time.time() - start_time
                    metrics.avg_response_time = response_time
                    
                    if response.status == 200:
                        data = await response.json()
                        metrics.active_rooms = len(data.get('rooms', []))
                        metrics.api_success_rate = 100.0
                    else:
                        metrics.api_success_rate = 0.0
                        
        except Exception as e:
            logger.error(f"Error collecting API metrics: {e}")
            metrics.api_success_rate = 0.0
        
        return metrics
    
    def start_collection(self, interval: int = 10):
        """화상채팅 메트릭 수집 시작"""
        self.is_collecting = True
        
        def collect_loop():
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            
            while self.is_collecting:
                try:
                    metrics = loop.run_until_complete(self.collect_api_metrics())
                    self.metrics_history.append(metrics)
                    
                    logger.info(f"VideoCall metrics - Active rooms: {metrics.active_rooms}, "
                              f"API Response: {metrics.avg_response_time:.3f}s, "
                              f"Success rate: {metrics.api_success_rate:.1f}%")
                    
                    time.sleep(interval)
                except Exception as e:
                    logger.error(f"Error in VideoCall metrics collection: {e}")
                    time.sleep(interval)
        
        videocall_thread = threading.Thread(target=collect_loop, daemon=True)
        videocall_thread.start()
        logger.info("Started VideoCall metrics collection")
    
    def stop_collection(self):
        """화상채팅 메트릭 수집 중지"""
        self.is_collecting = False
        logger.info("Stopped VideoCall metrics collection")

class ComparativeMetricsAnalyzer:
    """비교 분석기"""
    
    def __init__(self):
        self.kafka_collector = KafkaMetricsCollector()
        self.system_collector = SystemMetricsCollector()
        self.videocall_collector = VideoCallMetricsCollector()
    
    def start_monitoring(self, topics: List[str] = None):
        """모니터링 시작"""
        if topics is None:
            topics = ["emotion_partitioned", "stt_partitioned", "speech_partitioned"]
        
        logger.info("Starting comprehensive monitoring...")
        
        self.kafka_collector.start_collection(topics, interval=3)
        self.system_collector.start_collection(interval=3)
        self.videocall_collector.start_collection(interval=5)
    
    def stop_monitoring(self):
        """모니터링 중지"""
        logger.info("Stopping monitoring...")
        
        self.kafka_collector.stop_collection()
        self.system_collector.stop_collection()
        self.videocall_collector.stop_collection()
    
    def generate_comparison_report(self, test_name: str = "kafka_performance_test"):
        """종합 비교 보고서 생성"""
        timestamp = int(time.time())
        
        # 데이터 수집
        report_data = {
            "test_name": test_name,
            "timestamp": datetime.now().isoformat(),
            "kafka_metrics": [asdict(m) for m in self.kafka_collector.metrics_history],
            "system_metrics": [asdict(m) for m in self.system_collector.metrics_history],
            "videocall_metrics": [asdict(m) for m in self.videocall_collector.metrics_history]
        }
        
        # JSON 보고서 저장
        filename = f"{test_name}_detailed_metrics_{timestamp}.json"
        with open(filename, 'w') as f:
            json.dump(report_data, f, indent=2, default=str)
        
        logger.info(f"Detailed metrics report saved to {filename}")
        
        # 시각화
        self.create_comprehensive_charts(test_name, timestamp)
        
        return filename
    
    def create_comprehensive_charts(self, test_name: str, timestamp: int):
        """종합 차트 생성"""
        fig, axes = plt.subplots(3, 2, figsize=(20, 18))
        
        # Kafka 메트릭 차트
        if self.kafka_collector.metrics_history:
            kafka_df = pd.DataFrame([asdict(m) for m in self.kafka_collector.metrics_history])
            
            # End-to-End Latency
            axes[0, 0].plot(kafka_df['timestamp'], kafka_df['end_to_end_latency'])
            axes[0, 0].set_title('Kafka End-to-End Latency')
            axes[0, 0].set_ylabel('Latency (seconds)')
            
            # Consumer Lag (if available)
            if 'consumer_lag' in kafka_df.columns and kafka_df['consumer_lag'].notna().any():
                # Consumer lag 데이터 처리 (딕셔너리 형태이므로)
                lag_values = []
                for lag_dict in kafka_df['consumer_lag']:
                    if isinstance(lag_dict, dict) and lag_dict:
                        lag_values.append(sum(lag_dict.values()))
                    else:
                        lag_values.append(0)
                
                axes[0, 1].plot(kafka_df['timestamp'], lag_values)
                axes[0, 1].set_title('Consumer Lag')
                axes[0, 1].set_ylabel('Total Lag')
        
        # 시스템 메트릭 차트
        if self.system_collector.metrics_history:
            system_df = pd.DataFrame([asdict(m) for m in self.system_collector.metrics_history])
            
            # CPU 사용률
            axes[1, 0].plot(system_df['timestamp'], system_df['cpu_percent'], label='CPU %')
            axes[1, 0].plot(system_df['timestamp'], system_df['memory_percent'], label='Memory %')
            axes[1, 0].set_title('System Resource Usage')
            axes[1, 0].set_ylabel('Usage (%)')
            axes[1, 0].legend()
            
            # 네트워크 I/O
            axes[1, 1].plot(system_df['timestamp'], system_df['network_bytes_sent'], label='Bytes Sent')
            axes[1, 1].plot(system_df['timestamp'], system_df['network_bytes_recv'], label='Bytes Received')
            axes[1, 1].set_title('Network I/O')
            axes[1, 1].set_ylabel('Bytes')
            axes[1, 1].legend()
        
        # VideoCall 메트릭 차트
        if self.videocall_collector.metrics_history:
            videocall_df = pd.DataFrame([asdict(m) for m in self.videocall_collector.metrics_history])
            
            # API 응답 시간
            axes[2, 0].plot(videocall_df['timestamp'], videocall_df['avg_response_time'])
            axes[2, 0].set_title('API Response Time')
            axes[2, 0].set_ylabel('Response Time (seconds)')
            
            # API 성공률
            axes[2, 1].plot(videocall_df['timestamp'], videocall_df['api_success_rate'])
            axes[2, 1].set_title('API Success Rate')
            axes[2, 1].set_ylabel('Success Rate (%)')
        
        plt.tight_layout()
        chart_filename = f"{test_name}_comprehensive_metrics_{timestamp}.png"
        plt.savefig(chart_filename, dpi=300, bbox_inches='tight')
        plt.show()
        
        logger.info(f"Comprehensive metrics chart saved to {chart_filename}")

# 사용 예시
async def run_monitoring_session(duration_minutes: int = 5):
    """모니터링 세션 실행"""
    analyzer = ComparativeMetricsAnalyzer()
    
    try:
        # 모니터링 시작
        analyzer.start_monitoring()
        
        logger.info(f"Monitoring for {duration_minutes} minutes...")
        await asyncio.sleep(duration_minutes * 60)
        
        # 모니터링 중지
        analyzer.stop_monitoring()
        
        # 보고서 생성
        await asyncio.sleep(2)  # 데이터 정리 시간
        report_file = analyzer.generate_comparison_report("kafka_partitioning_test")
        
        logger.info(f"Monitoring session completed. Report: {report_file}")
        
    except KeyboardInterrupt:
        logger.info("Monitoring interrupted by user")
        analyzer.stop_monitoring()

if __name__ == "__main__":
    # 5분간 모니터링 실행
    asyncio.run(run_monitoring_session(5))