#!/usr/bin/env python3
"""
Kafka Partitioning vs Non-Partitioning 부하 테스트 스크립트
화상채팅 방 관리 성능 비교를 위한 종합 테스트
"""

import asyncio
import aiohttp
import time
import json
import statistics
import threading
from dataclasses import dataclass, asdict
from typing import List, Dict, Any
from concurrent.futures import ThreadPoolExecutor
import psutil
import matplotlib.pyplot as plt
import pandas as pd
from confluent_kafka import Producer, Consumer
import uuid
import logging

# 로깅 설정
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

@dataclass
class LoadTestConfig:
    """부하 테스트 설정"""
    concurrent_rooms: int = 50  # 동시 화상채팅 방 수
    messages_per_room: int = 100  # 방당 메시지 수
    test_duration: int = 300  # 테스트 지속 시간 (초)
    api_base_url: str = "http://localhost:8080/api"
    kafka_bootstrap_servers: str = "localhost:9092"
    partition_count: int = 10  # 파티션 수

@dataclass
class PerformanceMetrics:
    """성능 지표 데이터 클래스"""
    # 응답 시간 관련
    avg_response_time: float = 0.0
    min_response_time: float = 0.0
    max_response_time: float = 0.0
    p95_response_time: float = 0.0
    p99_response_time: float = 0.0
    
    # 처리량 관련
    throughput_rps: float = 0.0  # Requests Per Second
    total_requests: int = 0
    successful_requests: int = 0
    failed_requests: int = 0
    
    # Kafka 관련
    kafka_produce_latency: float = 0.0
    kafka_consume_latency: float = 0.0
    message_loss_rate: float = 0.0
    partition_distribution: Dict[int, int] = None
    
    # 시스템 리소스
    cpu_usage: float = 0.0
    memory_usage: float = 0.0
    network_io: Dict[str, float] = None
    
    # 에러율
    error_rate: float = 0.0

class KafkaLoadTester:
    """Kafka 부하 테스트 클래스"""
    
    def __init__(self, config: LoadTestConfig):
        self.config = config
        self.response_times: List[float] = []
        self.kafka_produce_times: List[float] = []
        self.kafka_consume_times: List[float] = []
        self.messages_sent = 0
        self.messages_received = 0
        self.errors = 0
        self.partition_stats = {}
        
    async def create_video_room(self, session: aiohttp.ClientSession, room_id: str) -> tuple:
        """화상채팅 방 생성"""
        start_time = time.time()
        try:
            payload = {
                "conflictId": 1,
                "title": f"Load Test Room {room_id}"
            }
            
            async with session.post(
                f"{self.config.api_base_url}/videocall/room/create",
                json=payload,
                headers={"Authorization": "Bearer test-token"}
            ) as response:
                end_time = time.time()
                response_time = end_time - start_time
                
                if response.status == 200:
                    result = await response.json()
                    return True, response_time, result.get('roomCode')
                else:
                    return False, response_time, None
                    
        except Exception as e:
            end_time = time.time()
            logger.error(f"Room creation failed: {e}")
            return False, end_time - start_time, None

    def kafka_producer_test(self, use_partitioning: bool = False):
        """Kafka Producer 성능 테스트"""
        if use_partitioning:
            # 파티셔닝 사용
            from services.kafkaPartitionService import produce_with_partitioning
            
            for i in range(self.config.messages_per_room):
                room_id = f"room_{i % self.config.concurrent_rooms}"
                message = {
                    "type": "emotion_data",
                    "room_id": room_id,
                    "timestamp": time.time(),
                    "data": {"emotion": "happy", "confidence": 0.8}
                }
                
                start_time = time.time()
                try:
                    produce_with_partitioning("emotion", room_id, json.dumps(message))
                    self.kafka_produce_times.append(time.time() - start_time)
                    self.messages_sent += 1
                except Exception as e:
                    self.errors += 1
                    logger.error(f"Kafka produce error: {e}")
        else:
            # 기본 Kafka Producer 사용
            producer = Producer({'bootstrap.servers': self.config.kafka_bootstrap_servers})
            
            for i in range(self.config.messages_per_room):
                room_id = f"room_{i % self.config.concurrent_rooms}"
                message = {
                    "type": "emotion_data",
                    "room_id": room_id,
                    "timestamp": time.time(),
                    "data": {"emotion": "happy", "confidence": 0.8}
                }
                
                start_time = time.time()
                try:
                    producer.produce("emotion", json.dumps(message))
                    producer.flush()
                    self.kafka_produce_times.append(time.time() - start_time)
                    self.messages_sent += 1
                except Exception as e:
                    self.errors += 1
                    logger.error(f"Kafka produce error: {e}")

    async def simulate_video_traffic(self, use_partitioning: bool = False):
        """화상채팅 트래픽 시뮬레이션"""
        logger.info(f"Starting video traffic simulation (partitioning: {use_partitioning})")
        
        async with aiohttp.ClientSession() as session:
            # 1. 화상채팅 방들 생성
            room_creation_tasks = []
            for i in range(self.config.concurrent_rooms):
                task = self.create_video_room(session, f"room_{i}")
                room_creation_tasks.append(task)
            
            room_results = await asyncio.gather(*room_creation_tasks)
            
            # 성공한 방들만 추려내기
            successful_rooms = []
            for success, response_time, room_code in room_results:
                self.response_times.append(response_time)
                if success and room_code:
                    successful_rooms.append(room_code)
                else:
                    self.errors += 1
            
            logger.info(f"Created {len(successful_rooms)} rooms successfully")
            
            # 2. Kafka 메시지 전송 (별도 스레드에서)
            kafka_thread = threading.Thread(
                target=self.kafka_producer_test,
                args=(use_partitioning,)
            )
            kafka_thread.start()
            
            # 3. 추가 API 호출 시뮬레이션
            await self.simulate_room_operations(session, successful_rooms)
            
            kafka_thread.join()

    async def simulate_room_operations(self, session: aiohttp.ClientSession, room_codes: List[str]):
        """방 운영 관련 API 호출 시뮬레이션"""
        for room_code in room_codes:
            try:
                # 방 조회
                start_time = time.time()
                async with session.get(f"{self.config.api_base_url}/videocall/room/{room_code}") as response:
                    self.response_times.append(time.time() - start_time)
                    if response.status != 200:
                        self.errors += 1
                
                # 짧은 대기
                await asyncio.sleep(0.1)
                
            except Exception as e:
                self.errors += 1
                logger.error(f"Room operation error: {e}")

    def collect_system_metrics(self) -> Dict[str, float]:
        """시스템 리소스 메트릭 수집"""
        return {
            "cpu_percent": psutil.cpu_percent(interval=1),
            "memory_percent": psutil.virtual_memory().percent,
            "disk_io_read": psutil.disk_io_counters().read_bytes,
            "disk_io_write": psutil.disk_io_counters().write_bytes,
            "network_sent": psutil.net_io_counters().bytes_sent,
            "network_recv": psutil.net_io_counters().bytes_recv
        }

    def calculate_metrics(self) -> PerformanceMetrics:
        """성능 지표 계산"""
        metrics = PerformanceMetrics()
        
        if self.response_times:
            metrics.avg_response_time = statistics.mean(self.response_times)
            metrics.min_response_time = min(self.response_times)
            metrics.max_response_time = max(self.response_times)
            
            sorted_times = sorted(self.response_times)
            n = len(sorted_times)
            metrics.p95_response_time = sorted_times[int(n * 0.95)]
            metrics.p99_response_time = sorted_times[int(n * 0.99)]
        
        metrics.total_requests = len(self.response_times) + self.messages_sent
        metrics.successful_requests = metrics.total_requests - self.errors
        metrics.failed_requests = self.errors
        metrics.error_rate = (self.errors / metrics.total_requests * 100) if metrics.total_requests > 0 else 0
        
        if self.kafka_produce_times:
            metrics.kafka_produce_latency = statistics.mean(self.kafka_produce_times)
        
        system_metrics = self.collect_system_metrics()
        metrics.cpu_usage = system_metrics["cpu_percent"]
        metrics.memory_usage = system_metrics["memory_percent"]
        metrics.network_io = {
            "sent": system_metrics["network_sent"],
            "received": system_metrics["network_recv"]
        }
        
        return metrics

class LoadTestRunner:
    """부하 테스트 실행기"""
    
    def __init__(self, config: LoadTestConfig):
        self.config = config
        self.results = {}
    
    async def run_comparative_test(self):
        """파티셔닝 vs 비파티셔닝 비교 테스트"""
        logger.info("Starting comparative load test...")
        
        # 1. 비파티셔닝 테스트
        logger.info("=== Running NON-PARTITIONED test ===")
        non_partitioned_tester = KafkaLoadTester(self.config)
        await non_partitioned_tester.simulate_video_traffic(use_partitioning=False)
        self.results['non_partitioned'] = non_partitioned_tester.calculate_metrics()
        
        # 잠시 대기 (시스템 안정화)
        await asyncio.sleep(10)
        
        # 2. 파티셔닝 테스트
        logger.info("=== Running PARTITIONED test ===")
        partitioned_tester = KafkaLoadTester(self.config)
        await partitioned_tester.simulate_video_traffic(use_partitioning=True)
        self.results['partitioned'] = partitioned_tester.calculate_metrics()
        
        # 3. 결과 분석 및 시각화
        self.analyze_results()
        self.generate_report()
    
    def analyze_results(self):
        """결과 분석"""
        non_part = self.results['non_partitioned']
        partitioned = self.results['partitioned']
        
        logger.info("=== PERFORMANCE COMPARISON ===")
        logger.info(f"Average Response Time:")
        logger.info(f"  Non-Partitioned: {non_part.avg_response_time:.3f}s")
        logger.info(f"  Partitioned: {partitioned.avg_response_time:.3f}s")
        logger.info(f"  Improvement: {((non_part.avg_response_time - partitioned.avg_response_time) / non_part.avg_response_time * 100):.2f}%")
        
        logger.info(f"P95 Response Time:")
        logger.info(f"  Non-Partitioned: {non_part.p95_response_time:.3f}s")
        logger.info(f"  Partitioned: {partitioned.p95_response_time:.3f}s")
        
        logger.info(f"Error Rate:")
        logger.info(f"  Non-Partitioned: {non_part.error_rate:.2f}%")
        logger.info(f"  Partitioned: {partitioned.error_rate:.2f}%")
        
        logger.info(f"Kafka Produce Latency:")
        logger.info(f"  Non-Partitioned: {non_part.kafka_produce_latency:.3f}s")
        logger.info(f"  Partitioned: {partitioned.kafka_produce_latency:.3f}s")
        
        logger.info(f"System Resource Usage:")
        logger.info(f"  CPU - Non-Partitioned: {non_part.cpu_usage:.1f}%, Partitioned: {partitioned.cpu_usage:.1f}%")
        logger.info(f"  Memory - Non-Partitioned: {non_part.memory_usage:.1f}%, Partitioned: {partitioned.memory_usage:.1f}%")
    
    def generate_report(self):
        """상세 보고서 생성"""
        # JSON 형태로 상세 결과 저장
        detailed_results = {
            "test_config": asdict(self.config),
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "results": {
                "non_partitioned": asdict(self.results['non_partitioned']),
                "partitioned": asdict(self.results['partitioned'])
            }
        }
        
        with open(f"load_test_results_{int(time.time())}.json", "w") as f:
            json.dump(detailed_results, f, indent=2, default=str)
        
        # 시각화 차트 생성
        self.create_performance_charts()
    
    def create_performance_charts(self):
        """성능 비교 차트 생성"""
        fig, ((ax1, ax2), (ax3, ax4)) = plt.subplots(2, 2, figsize=(15, 12))
        
        non_part = self.results['non_partitioned']
        partitioned = self.results['partitioned']
        
        # 1. 응답 시간 비교
        metrics = ['Avg', 'P95', 'P99', 'Max']
        non_part_times = [
            non_part.avg_response_time,
            non_part.p95_response_time,
            non_part.p99_response_time,
            non_part.max_response_time
        ]
        part_times = [
            partitioned.avg_response_time,
            partitioned.p95_response_time,
            partitioned.p99_response_time,
            partitioned.max_response_time
        ]
        
        x = range(len(metrics))
        width = 0.35
        
        ax1.bar([i - width/2 for i in x], non_part_times, width, label='Non-Partitioned', alpha=0.8)
        ax1.bar([i + width/2 for i in x], part_times, width, label='Partitioned', alpha=0.8)
        ax1.set_ylabel('Response Time (seconds)')
        ax1.set_title('Response Time Comparison')
        ax1.set_xticks(x)
        ax1.set_xticklabels(metrics)
        ax1.legend()
        
        # 2. 에러율 비교
        error_rates = [non_part.error_rate, partitioned.error_rate]
        ax2.bar(['Non-Partitioned', 'Partitioned'], error_rates, color=['red', 'green'], alpha=0.7)
        ax2.set_ylabel('Error Rate (%)')
        ax2.set_title('Error Rate Comparison')
        
        # 3. 시스템 리소스 사용량
        resources = ['CPU', 'Memory']
        non_part_resources = [non_part.cpu_usage, non_part.memory_usage]
        part_resources = [partitioned.cpu_usage, partitioned.memory_usage]
        
        x = range(len(resources))
        ax3.bar([i - width/2 for i in x], non_part_resources, width, label='Non-Partitioned', alpha=0.8)
        ax3.bar([i + width/2 for i in x], part_resources, width, label='Partitioned', alpha=0.8)
        ax3.set_ylabel('Usage (%)')
        ax3.set_title('System Resource Usage')
        ax3.set_xticks(x)
        ax3.set_xticklabels(resources)
        ax3.legend()
        
        # 4. Kafka 지연시간
        kafka_latencies = [non_part.kafka_produce_latency, partitioned.kafka_produce_latency]
        ax4.bar(['Non-Partitioned', 'Partitioned'], kafka_latencies, color=['orange', 'blue'], alpha=0.7)
        ax4.set_ylabel('Latency (seconds)')
        ax4.set_title('Kafka Produce Latency')
        
        plt.tight_layout()
        plt.savefig(f'kafka_performance_comparison_{int(time.time())}.png', dpi=300, bbox_inches='tight')
        plt.show()

async def main():
    """메인 실행 함수"""
    config = LoadTestConfig(
        concurrent_rooms=30,  # 동시 방 수
        messages_per_room=50,  # 방당 메시지 수
        test_duration=120,  # 2분 테스트
        api_base_url="http://localhost:8080/api",
        kafka_bootstrap_servers="localhost:9092"
    )
    
    runner = LoadTestRunner(config)
    await runner.run_comparative_test()
    
    logger.info("Load test completed! Check generated files for detailed results.")

if __name__ == "__main__":
    asyncio.run(main())
