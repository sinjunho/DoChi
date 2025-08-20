#!/usr/bin/env python3
"""
Kafka 파티셔닝 vs 비파티셔닝 완전 자동화 비교 테스트
"""

import asyncio
import logging
import json
import time
from pathlib import Path
import subprocess
import sys
import os

# 현재 디렉토리를 Python 경로에 추가
sys.path.append(str(Path(__file__).parent))

# 하이픈이 있는 모듈명을 import하기 위해 importlib 사용
import importlib.util

spec1 = importlib.util.spec_from_file_location("kafka_load_test", Path(__file__).parent / "kafka-load-test.py")
kafka_load_test = importlib.util.module_from_spec(spec1)
spec1.loader.exec_module(kafka_load_test)

spec2 = importlib.util.spec_from_file_location("kafka_metrics_collector", Path(__file__).parent / "kafka-metrics-collector.py")
kafka_metrics_collector = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(kafka_metrics_collector)

# 클래스 가져오기
LoadTestRunner = kafka_load_test.LoadTestRunner
LoadTestConfig = kafka_load_test.LoadTestConfig
ComparativeMetricsAnalyzer = kafka_metrics_collector.ComparativeMetricsAnalyzer

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

class ComprehensiveKafkaTestSuite:
    """종합 Kafka 테스트 스위트"""
    
    def __init__(self):
        self.results = {}
        self.test_timestamp = int(time.time())
        
    async def prepare_environment(self):
        """테스트 환경 준비"""
        logger.info("Preparing test environment...")
        
        # Kafka 토픽 생성 (Python Kafka Admin Client 사용)
        try:
            from confluent_kafka.admin import AdminClient, NewTopic
            
            admin_client = AdminClient({'bootstrap.servers': 'localhost:9092'})
            
            # 기존 토픽 삭제 시도
            existing_topics = ["emotion", "stt", "speech", "emotion_partitioned", "stt_partitioned", "speech_partitioned"]
            try:
                admin_client.delete_topics(existing_topics)
                await asyncio.sleep(3)
                logger.info("Deleted existing topics")
            except:
                pass  # 토픽이 없을 수도 있음
            
            # 새 토픽 생성
            new_topics = []
            
            # 비파티셔닝 토픽 (파티션 1개)
            for topic in ["emotion", "stt", "speech"]:
                new_topics.append(NewTopic(topic, num_partitions=1, replication_factor=1))
            
            # 파티셔닝 토픽 (파티션 10개) 
            for topic in ["emotion_partitioned", "stt_partitioned", "speech_partitioned"]:
                new_topics.append(NewTopic(topic, num_partitions=10, replication_factor=1))
            
            # 토픽 생성
            fs = admin_client.create_topics(new_topics)
            for topic, f in fs.items():
                try:
                    f.result()
                    logger.info(f"Created topic: {topic}")
                except Exception as e:
                    if "already exists" not in str(e).lower():
                        logger.warning(f"Failed to create topic {topic}: {e}")
                    else:
                        logger.info(f"Topic {topic} already exists")
            
        except Exception as e:
            logger.warning(f"Failed to setup topics via Admin Client: {e}")
            logger.info("Continuing with existing topics...")
        
        await asyncio.sleep(3)
        logger.info("Environment preparation completed")
    
    async def run_non_partitioned_test(self) -> dict:
        """비파티셔닝 테스트 실행"""
        logger.info("=== RUNNING NON-PARTITIONED TEST ===")
        
        # 메트릭 수집기 시작
        analyzer = ComparativeMetricsAnalyzer()
        analyzer.start_monitoring(topics=["emotion", "stt", "speech"])
        
        # 부하 테스트 설정
        config = LoadTestConfig(
            concurrent_rooms=40,
            messages_per_room=80,
            test_duration=180,  # 3분
            api_base_url="http://localhost:8080/api",
            kafka_bootstrap_servers="localhost:9092"
        )
        
        try:
            # 부하 테스트 실행
            tester = kafka_load_test.KafkaLoadTester(config)
            
            start_time = time.time()
            await tester.simulate_video_traffic(use_partitioning=False)
            end_time = time.time()
            
            # 메트릭 계산
            metrics = tester.calculate_metrics()
            
            # 추가 시간 정보
            test_duration = end_time - start_time
            
            # 결과 저장
            result = {
                "test_type": "non_partitioned",
                "test_duration": test_duration,
                "performance_metrics": metrics,
                "timestamp": start_time
            }
            
            logger.info(f"Non-partitioned test completed in {test_duration:.2f} seconds")
            
        finally:
            # 메트릭 수집 중지
            await asyncio.sleep(5)  # 마지막 메트릭 수집 대기
            analyzer.stop_monitoring()
            
            # 상세 메트릭 보고서 생성
            report_file = analyzer.generate_comparison_report("non_partitioned_test")
            result["detailed_metrics_file"] = report_file
        
        return result
    
    async def run_partitioned_test(self) -> dict:
        """파티셔닝 테스트 실행"""
        logger.info("=== RUNNING PARTITIONED TEST ===")
        
        # 메트릭 수집기 시작
        analyzer = ComparativeMetricsAnalyzer()
        analyzer.start_monitoring(topics=["emotion_partitioned", "stt_partitioned", "speech_partitioned"])
        
        # 부하 테스트 설정 (동일한 설정)
        config = LoadTestConfig(
            concurrent_rooms=40,
            messages_per_room=80,
            test_duration=180,  # 3분
            api_base_url="http://localhost:8080/api",
            kafka_bootstrap_servers="localhost:9092"
        )
        
        try:
            # 부하 테스트 실행
            tester = kafka_load_test.KafkaLoadTester(config)
            
            start_time = time.time()
            await tester.simulate_video_traffic(use_partitioning=True)
            end_time = time.time()
            
            # 메트릭 계산
            metrics = tester.calculate_metrics()
            
            # 추가 시간 정보
            test_duration = end_time - start_time
            
            # 결과 저장
            result = {
                "test_type": "partitioned",
                "test_duration": test_duration,
                "performance_metrics": metrics,
                "timestamp": start_time
            }
            
            logger.info(f"Partitioned test completed in {test_duration:.2f} seconds")
            
        finally:
            # 메트릭 수집 중지
            await asyncio.sleep(5)  # 마지막 메트릭 수집 대기
            analyzer.stop_monitoring()
            
            # 상세 메트릭 보고서 생성
            report_file = analyzer.generate_comparison_report("partitioned_test")
            result["detailed_metrics_file"] = report_file
        
        return result
    
    def calculate_improvement_percentage(self, metric_name: str, non_part_value: float, part_value: float) -> float:
        """개선율 계산"""
        if non_part_value == 0:
            return 0.0
        return ((non_part_value - part_value) / non_part_value) * 100
    
    def generate_comparison_summary(self) -> dict:
        """비교 결과 요약 생성"""
        non_part = self.results['non_partitioned']['performance_metrics']
        partitioned = self.results['partitioned']['performance_metrics']
        
        summary = {
            "test_summary": {
                "test_timestamp": self.test_timestamp,
                "non_partitioned_duration": self.results['non_partitioned']['test_duration'],
                "partitioned_duration": self.results['partitioned']['test_duration']
            },
            
            "response_time_comparison": {
                "avg_response_time": {
                    "non_partitioned": non_part.avg_response_time,
                    "partitioned": partitioned.avg_response_time,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "avg_response_time", non_part.avg_response_time, partitioned.avg_response_time
                    )
                },
                "p95_response_time": {
                    "non_partitioned": non_part.p95_response_time,
                    "partitioned": partitioned.p95_response_time,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "p95_response_time", non_part.p95_response_time, partitioned.p95_response_time
                    )
                },
                "p99_response_time": {
                    "non_partitioned": non_part.p99_response_time,
                    "partitioned": partitioned.p99_response_time,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "p99_response_time", non_part.p99_response_time, partitioned.p99_response_time
                    )
                }
            },
            
            "throughput_comparison": {
                "total_requests": {
                    "non_partitioned": non_part.total_requests,
                    "partitioned": partitioned.total_requests
                },
                "error_rate": {
                    "non_partitioned": non_part.error_rate,
                    "partitioned": partitioned.error_rate,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "error_rate", non_part.error_rate, partitioned.error_rate
                    )
                }
            },
            
            "kafka_performance": {
                "produce_latency": {
                    "non_partitioned": non_part.kafka_produce_latency,
                    "partitioned": partitioned.kafka_produce_latency,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "kafka_produce_latency", non_part.kafka_produce_latency, partitioned.kafka_produce_latency
                    )
                }
            },
            
            "system_resources": {
                "cpu_usage": {
                    "non_partitioned": non_part.cpu_usage,
                    "partitioned": partitioned.cpu_usage,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "cpu_usage", non_part.cpu_usage, partitioned.cpu_usage
                    )
                },
                "memory_usage": {
                    "non_partitioned": non_part.memory_usage,
                    "partitioned": partitioned.memory_usage,
                    "improvement_percent": self.calculate_improvement_percentage(
                        "memory_usage", non_part.memory_usage, partitioned.memory_usage
                    )
                }
            }
        }
        
        return summary
    
    def print_summary_report(self, summary: dict):
        """요약 보고서 출력"""
        print("\n" + "="*80)
        print("KAFKA PARTITIONING PERFORMANCE COMPARISON REPORT")
        print("="*80)
        
        print(f"\nTest Duration:")
        print(f"  Non-Partitioned: {summary['test_summary']['non_partitioned_duration']:.2f} seconds")
        print(f"  Partitioned: {summary['test_summary']['partitioned_duration']:.2f} seconds")
        
        print(f"\n📊 RESPONSE TIME COMPARISON:")
        rt = summary['response_time_comparison']
        print(f"  Average Response Time:")
        print(f"    Non-Partitioned: {rt['avg_response_time']['non_partitioned']:.3f}s")
        print(f"    Partitioned: {rt['avg_response_time']['partitioned']:.3f}s")
        print(f"    Improvement: {rt['avg_response_time']['improvement_percent']:.2f}%")
        
        print(f"  P95 Response Time:")
        print(f"    Non-Partitioned: {rt['p95_response_time']['non_partitioned']:.3f}s")
        print(f"    Partitioned: {rt['p95_response_time']['partitioned']:.3f}s")
        print(f"    Improvement: {rt['p95_response_time']['improvement_percent']:.2f}%")
        
        print(f"\n⚡ KAFKA PERFORMANCE:")
        kp = summary['kafka_performance']
        print(f"  Produce Latency:")
        print(f"    Non-Partitioned: {kp['produce_latency']['non_partitioned']:.3f}s")
        print(f"    Partitioned: {kp['produce_latency']['partitioned']:.3f}s")
        print(f"    Improvement: {kp['produce_latency']['improvement_percent']:.2f}%")
        
        print(f"\n🔧 SYSTEM RESOURCES:")
        sr = summary['system_resources']
        print(f"  CPU Usage:")
        print(f"    Non-Partitioned: {sr['cpu_usage']['non_partitioned']:.1f}%")
        print(f"    Partitioned: {sr['cpu_usage']['partitioned']:.1f}%")
        print(f"    Improvement: {sr['cpu_usage']['improvement_percent']:.2f}%")
        
        print(f"  Memory Usage:")
        print(f"    Non-Partitioned: {sr['memory_usage']['non_partitioned']:.1f}%")
        print(f"    Partitioned: {sr['memory_usage']['partitioned']:.1f}%")
        print(f"    Improvement: {sr['memory_usage']['improvement_percent']:.2f}%")
        
        print(f"\n❌ ERROR RATES:")
        er = summary['throughput_comparison']['error_rate']
        print(f"    Non-Partitioned: {er['non_partitioned']:.2f}%")
        print(f"    Partitioned: {er['partitioned']:.2f}%")
        print(f"    Improvement: {er['improvement_percent']:.2f}%")
        
        print("\n" + "="*80)
    
    async def run_comprehensive_test(self):
        """종합 테스트 실행"""
        logger.info("Starting comprehensive Kafka partitioning comparison test...")
        
        try:
            # 1. 환경 준비
            await self.prepare_environment()
            
            # 2. 비파티셔닝 테스트
            self.results['non_partitioned'] = await self.run_non_partitioned_test()
            
            # 3. 시스템 안정화 대기
            logger.info("Waiting for system stabilization...")
            await asyncio.sleep(30)
            
            # 4. 파티셔닝 테스트
            self.results['partitioned'] = await self.run_partitioned_test()
            
            # 5. 결과 분석 및 보고서 생성
            summary = self.generate_comparison_summary()
            
            # 6. 전체 결과 저장
            final_results = {
                "comparison_summary": summary,
                "detailed_results": self.results
            }
            
            results_filename = f"kafka_partitioning_comparison_{self.test_timestamp}.json"
            with open(results_filename, 'w') as f:
                json.dump(final_results, f, indent=2, default=str)
            
            # 7. 요약 보고서 출력
            self.print_summary_report(summary)
            
            logger.info(f"Comprehensive test completed! Results saved to {results_filename}")
            
            return final_results
            
        except Exception as e:
            logger.error(f"Test failed: {e}")
            raise

async def main():
    """메인 실행 함수"""
    test_suite = ComprehensiveKafkaTestSuite()
    
    try:
        results = await test_suite.run_comprehensive_test()
        print(f"\n🎉 Test completed successfully!")
        print(f"📁 Check the generated files for detailed results and charts.")
        
    except KeyboardInterrupt:
        logger.info("Test interrupted by user")
    except Exception as e:
        logger.error(f"Test failed: {e}")

if __name__ == "__main__":
    asyncio.run(main())