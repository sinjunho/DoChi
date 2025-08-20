# Kafka Partitioning 성능 비교 테스트

화상채팅 방 관리에서 Kafka 파티셔닝 적용 전후의 성능을 수치화하여 비교하는 종합 테스트 스위트입니다.

## 📋 개요

이 테스트 스위트는 다음과 같은 비교를 수행합니다:
- **파티셔닝 미적용**: 단일 파티션 Kafka 토픽 사용
- **파티셔닝 적용**: 다중 파티션 + Consumer Group을 활용한 부하 분산

## 🔧 설치 및 설정

### 1. 필요 패키지 설치
```bash
pip install -r requirements.txt
```

### 2. Kafka 서버 실행
```bash
# Kafka와 Zookeeper가 localhost:9092에서 실행되고 있어야 합니다
# Docker Compose를 사용하는 경우:
docker-compose up kafka zookeeper
```

### 3. 백엔드 서버 실행
```bash
# 화상채팅 API 서버가 localhost:8080에서 실행되고 있어야 합니다
```

## 🚀 테스트 실행

### 전체 자동화 테스트 (권장)
```bash
python run_comparison_test.py
```

### 개별 테스트 실행

#### 1. 기본 부하 테스트만 실행
```bash
python kafka-load-test.py
```

#### 2. 실시간 메트릭 모니터링만 실행 (5분간)
```bash
python kafka-metrics-collector.py
```

## 📊 측정 지표

### 응답 시간 메트릭
- **평균 응답 시간**: API 호출의 평균 응답 시간
- **P95 응답 시간**: 95번째 백분위수 응답 시간
- **P99 응답 시간**: 99번째 백분위수 응답 시간
- **최대 응답 시간**: 가장 느린 응답 시간

### Kafka 성능 메트릭
- **Producer 지연시간**: 메시지 전송에 걸리는 시간
- **Consumer 지연시간**: 메시지 수신에 걸리는 시간
- **End-to-End 지연시간**: 메시지 전송부터 수신까지 전체 시간
- **Consumer Lag**: 처리되지 않은 메시지 수
- **파티션 분산도**: 메시지가 파티션별로 얼마나 고르게 분산되는지

### 시스템 리소스 메트릭
- **CPU 사용률**: 테스트 중 평균 CPU 사용량
- **메모리 사용률**: 테스트 중 평균 메모리 사용량
- **네트워크 I/O**: 송수신 바이트 수
- **디스크 I/O**: 읽기/쓰기 바이트 수
- **TCP 연결 수**: 활성 네트워크 연결 수

### 처리량 메트릭
- **총 요청 수**: 테스트 중 처리된 전체 요청 수
- **성공 요청 수**: 성공적으로 처리된 요청 수
- **실패 요청 수**: 실패한 요청 수
- **에러율**: 실패율 백분율
- **초당 처리량 (RPS)**: Requests Per Second

## 📈 결과 해석

### 개선율 계산
모든 메트릭에 대해 다음 공식으로 개선율을 계산합니다:
```
개선율 (%) = ((비파티셔닝 값 - 파티셔닝 값) / 비파티셔닝 값) × 100
```

### 긍정적 개선 지표
- **응답 시간 감소**: 마이너스 값일수록 좋음
- **에러율 감소**: 마이너스 값일수록 좋음
- **리소스 사용량 감소**: 마이너스 값일수록 좋음
- **Kafka 지연시간 감소**: 마이너스 값일수록 좋음

### 예상 개선 효과
파티셔닝 적용 시 일반적으로 기대되는 개선 효과:
- **응답 시간**: 20-40% 개선
- **처리량**: 30-60% 증가
- **에러율**: 50-80% 감소
- **시스템 부하**: 15-30% 감소

## 📁 출력 파일

테스트 완료 후 다음 파일들이 생성됩니다:

### JSON 결과 파일
- `kafka_partitioning_comparison_[timestamp].json`: 전체 비교 결과
- `non_partitioned_test_detailed_metrics_[timestamp].json`: 비파티셔닝 상세 메트릭
- `partitioned_test_detailed_metrics_[timestamp].json`: 파티셔닝 상세 메트릭

### 시각화 차트
- `kafka_performance_comparison_[timestamp].png`: 성능 비교 차트
- `non_partitioned_test_comprehensive_metrics_[timestamp].png`: 비파티셔닝 상세 차트
- `partitioned_test_comprehensive_metrics_[timestamp].png`: 파티셔닝 상세 차트

## ⚙️ 테스트 설정 커스터마이징

`LoadTestConfig` 클래스에서 다음 설정을 조정할 수 있습니다:

```python
config = LoadTestConfig(
    concurrent_rooms=50,      # 동시 화상채팅 방 수
    messages_per_room=100,    # 방당 Kafka 메시지 수
    test_duration=300,        # 테스트 지속 시간 (초)
    api_base_url="http://localhost:8080/api",
    kafka_bootstrap_servers="localhost:9092",
    partition_count=10        # 파티션 수
)
```

## 🔍 트러블슈팅

### Kafka 연결 실패
```bash
# Kafka 서버 상태 확인
kafka-topics --bootstrap-server localhost:9092 --list
```

### API 서버 연결 실패
```bash
# API 서버 상태 확인
curl http://localhost:8080/api/health
```

### 권한 오류
```bash
# 현재 사용자에게 Kafka 토픽 관리 권한이 있는지 확인
```

### 메모리 부족
- `concurrent_rooms`와 `messages_per_room` 값을 줄여보세요
- 테스트 머신의 메모리를 늘리거나 다른 프로세스를 종료하세요

## 📞 지원

추가 질문이나 문제가 있으면 개발팀에 문의하세요.

## 🏷️ 버전 정보
- Version: 1.0.0
- Last Updated: 2024-08-20
- Python Compatibility: 3.8+