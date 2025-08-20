from fastapi import APIRouter, HTTPException
from typing import Dict, Optional
from datetime import datetime
import json
from redis import Redis
from services.emotionGraphService import get_emotion_graph_data
from services.actionPlanService import aggregate_action_plans
from services.gpt_responsibility_service import analyze_responsibility_distribution
import asyncio
import re

router = APIRouter(prefix="/conflict-report", tags=["conflict_report"])

# Redis 연결
r = Redis(host="dochi-redis", port=6379, decode_responses=True)

@router.get("/{room_id}")
async def get_conflict_report(room_id: str):
    """
    최적화된 갈등 분석 레포트 생성 - GPT 1회 호출로 통합 분석
    """
    try:
        print(f"[갈등 레포트 생성 시작] Room ID: {room_id}")
        
        # 캐시 먼저 확인
        cache_key = f"conflict:report:{room_id}"
        cached_report = r.get(cache_key)
        if cached_report:
            print(f"[캐시 히트] {room_id}")
            cached_data = json.loads(cached_report)
            print(f"[캐시 데이터 구조] {list(cached_data.keys())}")
            return cached_data

        print(f"[레포트 생성 시작] {room_id}")
        report = {
            "room_id": room_id,
            "generated_at": datetime.now().isoformat(),
            "sections": {}
        }
        
        # 1. 전체 스크립트 가져오기 (Redis에서 빠르게)
        script_key = f"stt:raw:{room_id}"
        print(f"[Redis 키 확인] {script_key}")
        full_script = r.lrange(script_key, 0, -1)
        print(f"[스크립트 로드 완료] {len(full_script)}줄")
        
        if full_script:
            print(f"[스크립트 샘플] 첫 3줄: {full_script[:3]}")
        else:
            print("[경고] Redis에서 스크립트가 비어있음!")
            
        report["sections"]["full_transcript"] = {
            "title": "전체 대화 내용",
            "data": full_script,
            "total_lines": len(full_script)
        }
        
        # 2. 감정 데이터는 프론트엔드에서 localStorage로 처리 (빠른 성능)
        report["sections"]["emotion_analysis"] = {
            "title": "감정 변화 분석",
            "message": "프론트엔드에서 실시간 수집된 데이터를 활용합니다",
            "data_source": "localStorage"
        }
        print("[감정 데이터] 프론트엔드 처리로 설정")
        
        # 3. 통합 GPT 분석
        if full_script:
            # 전체 스크립트가 너무 길면 요약본 사용
            if len(full_script) > 50:  # 50줄 이상이면 중요한 부분만 추출
                important_lines = extract_important_lines(full_script)
                analysis_text = "\n".join(important_lines)
            else:
                analysis_text = "\n".join(full_script)
            
            integrated_analysis = await analyze_conflict_integrated(analysis_text)
            
            # GPT 결과를 섹션별로 분리
            report["sections"]["responsibility_analysis"] = {
                "title": "갈등 책임 분석",
                "data": integrated_analysis.get("responsibility", {})
            }
            
            report["sections"]["summary"] = {
                "title": "종합 분석 요약", 
                "data": integrated_analysis.get("summary", {})
            }
            
            report["sections"]["action_plans"] = {
                "title": "맞춤형 액션 플랜",
                "data": integrated_analysis.get("action_plans", {})
            }
            
        else:
            # 스크립트가 없을 때 기본값
            report["sections"]["responsibility_analysis"] = {
                "title": "갈등 책임 분석",
                "data": {"message": "분석할 대화 데이터가 없습니다."}
            }
            report["sections"]["summary"] = {
                "title": "종합 분석 요약",
                "data": {"message": "요약할 데이터가 없습니다."}
            }
            report["sections"]["action_plans"] = {
                "title": "맞춤형 액션 플랜", 
                "data": {"message": "액션 플랜을 생성할 데이터가 없습니다."}
            }
        
        # 캐시에 저장 (24시간)
        r.set(cache_key, json.dumps(report), ex=86400)
        
        return report
        
    except Exception as e:
        print(f"[갈등 레포트 생성 오류] {room_id}: {e}")
        return {
            "room_id": room_id,
            "error": str(e),
            "generated_at": datetime.now().isoformat(),
            "sections": {
                "full_transcript": {"title": "전체 대화 내용", "data": [], "total_lines": 0},
                "emotion_analysis": {"title": "감정 변화 분석", "data": {}, "summary": {}},
                "responsibility_analysis": {"title": "갈등 책임 분석", "data": {"error": "분석 실패"}},
                "summary": {"title": "종합 분석 요약", "data": {"error": "요약 실패"}},
                "action_plans": {"title": "맞춤형 액션 플랜", "data": {"error": "플랜 생성 실패"}}
            }
        }


async def analyze_conflict_integrated(analysis_text):
    """
    GPT 1회 호출로 책임분석, 요약, 액션플랜을 모두 생성
    실제 GPT API를 사용하여 갈등 상황 종합 분석
    """
    try:
        print(f"[GPT 분석 시작] 입력 텍스트 길이: {len(analysis_text)} 문자")
        
        # gptService 임포트
        from services.gptService import ask_gpt
        
        # 실제 STT 데이터에서 화자들 추출
        speakers = []
        lines = analysis_text.split('\n')
        print(f"[화자 추출] 총 {len(lines)}줄 분석")
        
        for line in lines:
            if ': ' in line:
                speaker = line.split(': ')[0].strip()
                if speaker not in speakers:
                    speakers.append(speaker)
        
        print(f"[화자 목록] {speakers}")
        
        # 화자가 없으면 기본값
        if not speakers:
            speakers = ['화자1', '화자2']
            print("[화자 기본값] 화자가 감지되지 않아 기본값 사용")
        
        # GPT에게 보낼 통합 프롬프트 작성
        prompt = f"""
다음은 갈등 상황의 대화 내용입니다. 이를 바탕으로 종합적인 분석을 해주세요.

대화 내용:
{analysis_text}

참가자: {', '.join(speakers)}

다음 형식으로 정확히 분석해주세요(양식 빠진 것 없이 완벽하게 작성해주세요.):

===== 1. 책임 비율 분석 =====
각 참가자의 갈등 책임 비율을 %로 표시하고, 이유를 제시해주세요. 또 토마스-킬만 갈등관리 유형 5가지 중에서 해당하는 유형을 정확히 분석해주세요.

갈등관리 유형 설명:
- 경쟁형(Competing): 자신의 이익 우선, 상대방 배려 부족
- 수용형(Accommodating): 자신을 희생하며 상대방 우선
- 회피형(Avoiding): 갈등 상황 자체를 피하거나 무시
- 타협형(Compromising): 서로 양보하며 중간 지점 찾기
- 협력형(Collaborating): 양방이 만족할 수 있는 해결책 추구

반드시 다음 형식으로 작성하세요:
 - 화자1: 60% - 상대방 의견을 무시하고 일방적으로 주장함 - 갈등유형: 경쟁형     
 - 화자2: 40% - 감정적으로 대응하여 갈등을 증폭시킴 - 갈등유형: 경쟁형


===== 2. 갈등 상황 요약 =====
- 핵심 쟁점 3가지
- 즉시 실행할 행동 3가지
- 전문가 도움 필요 여부: 필요/불필요

===== 3. 구체적 액션 플랜 =====
우선순위별 행동계획:                                     
 즉시 실행: 구체적 행동 1                                   
- 1주일 내: 구체적 행동 2                                   
- 1개월 내: 구체적 행동 3

소통 개선 팁:                                            
- 팁 1                                                      
- 팁 2                                                       
- 팁 3

장기적 제안:                                            
 - 제안 1                                                    
- 제안 2    

 모든 답변은 한국어로 대답하고, 실제 대화 내용을 바탕으로 구체적이고 실행 가능한 조언을 제공해주세요.
 또 조언을 생성할 때 토마스 고든의 나-전달법, 칼 로저스의 적극적 경청, 존 가트맨의 비폭력 대화 등 다양한 이론들에 근거해서 조언을 제공하는데 어렵게 말하기보다 풀어서 쉽게 설명해 사용자들이 이해할 수 있게 조언해주세요.  
"""

        # GPT API 호출 (비동기)
        gpt_response = await asyncio.to_thread(ask_gpt, prompt, model="gpt-4.1", temperature=0.7)
        
        # GPT 응답을 파싱하여 구조화된 데이터로 변환
        print("[GPT 응답 파싱 시작]")
        result = parse_gpt_conflict_analysis(gpt_response, speakers)
        print(f"[파싱 결과] {list(result.keys()) if result else 'None'}")
        
        if result and 'summary' in result:
            print(f"[Summary 내용] {result['summary']}")
        
        print("[GPT 분석 완료] 실제 AI 분석 결과 생성됨")
        return result
        
    except Exception as e:
        print(f"[GPT 분석 실패] {e}")
        return {
            "responsibility": {
                "responsibility_analysis": {"participants": []}, 
                "conflict_triggers": [], 
                "overall_assessment": {"severity": "UNKNOWN", "resolution_difficulty": 0}
            },
            "summary": {
                "conflict_level": "UNKNOWN",
                "resolution_feasibility": "UNKNOWN", 
                "key_issues": [],
                "immediate_actions": [],
                "success_probability": 0,
                "professional_help_needed": False
            },
            "action_plans": {
                "priority_actions": [],
                "communication_tips": [],
                "long_term_suggestions": []
            }
        }


def extract_important_lines(full_script, max_lines=30):
    """
    긴 스크립트에서 중요한 부분만 추출합니다.
    
    Args:
        full_script: 전체 대화 스크립트 리스트
        max_lines: 추출할 최대 라인 수
    
    Returns:
        추출된 중요 라인들의 리스트
    """
    if len(full_script) <= max_lines:
        return full_script
    
    # 중요 키워드를 포함한 라인 우선 선택
    important_keywords = [
        '화가', '짜증', '답답', '스트레스', '힘들', '걱정', '불안',
        '속상', '서운', '실망', '죄송', '미안', '싫어', '싫다',
        '안 돼', '안돼', '그만', '중요', '문제', '해결', '방법',
        '왜', '어떻게', '진짜', '정말', '도대체', '맞아', '맞다'
    ]
    
    important_lines = []
    regular_lines = []
    
    for line in full_script:
        is_important = any(keyword in line for keyword in important_keywords)
        if is_important:
            important_lines.append(line)
        else:
            regular_lines.append(line)
    
    # 중요한 라인을 우선적으로 포함하고, 나머지는 균등하게 샘플링
    result = important_lines[:max_lines]
    
    if len(result) < max_lines and regular_lines:
        # 남은 공간만큼 일반 라인에서 균등하게 선택
        remaining_space = max_lines - len(result)
        step = max(1, len(regular_lines) // remaining_space)
        sampled_regular = regular_lines[::step][:remaining_space]
        result.extend(sampled_regular)
    
    return result[:max_lines]

def generate_emotion_summary(emotion_data):
    """
    감정 데이터를 요약합니다.
    """
    if not emotion_data:
        return {"message": "감정 데이터가 없습니다."}
    
    summary = {
        "total_speakers": len(emotion_data),
        "speakers": [],
        "overall_mood": "neutral",
        "emotion_volatility": "low"
    }
    
    total_score = 0
    volatility_scores = []
    
    for speaker, data in emotion_data.items():
        speaker_summary = data.get("summary", {})
        
        speaker_info = {
            "name": speaker,
            "dominant_emotion": speaker_summary.get("dominant_emotion", "neutral"),
            "average_score": speaker_summary.get("average_score", 0),
            "total_samples": speaker_summary.get("total_samples", 0)
        }
        
        summary["speakers"].append(speaker_info)
        total_score += speaker_summary.get("average_score", 0)
        
        # 감정 변화 정도 계산
        changes = speaker_summary.get("emotion_changes", [])
        if len(changes) > 1:
            volatility = len(set(c.get("emotion", "neutral") for c in changes)) / len(changes)
            volatility_scores.append(volatility)
    
    # 전체 분위기 판단
    if summary["speakers"]:
        avg_score = total_score / len(summary["speakers"])
        if avg_score > 0.3:
            summary["overall_mood"] = "positive"
        elif avg_score < -0.3:
            summary["overall_mood"] = "negative"
    
    # 감정 변동성 판단
    if volatility_scores:
        avg_volatility = sum(volatility_scores) / len(volatility_scores)
        if avg_volatility > 0.7:
            summary["emotion_volatility"] = "high"
        elif avg_volatility > 0.4:
            summary["emotion_volatility"] = "medium"
    
    return summary


def parse_gpt_conflict_analysis(gpt_response, speakers):
    """
    GPT 응답을 파싱하여 구조화된 데이터로 변환
    """
    try:
        # --- 안전장치: gpt_response가 dict면 텍스트 꺼내기 ---
        if isinstance(gpt_response, dict):
            gpt_response = (
                gpt_response.get("text")
                or gpt_response.get("content")
                or json.dumps(gpt_response, ensure_ascii=False)
            )
        
        print(f"[파싱 시작] GPT 응답 길이: {len(gpt_response)}자, 화자: {speakers}")
        print(f"[파싱 디버그] GPT 응답 첫 500자: {gpt_response[:500]}")
        
        
        # GPT 응답을 섹션별로 분석
        lines = gpt_response.split('\n')
        
        # 기본 구조 초기화
        result = {
            "responsibility": {
                "responsibility_analysis": {"participants": []},
                "conflict_triggers": [],
                "overall_assessment": {"severity": "UNKNOWN", "resolution_difficulty": 0}
            },
            "summary": {
                "conflict_level": "UNKNOWN",
                "resolution_feasibility": "UNKNOWN", 
                "key_issues": [],
                "immediate_actions": [],
                "success_probability": 0,
                "professional_help_needed": False
            },
            "action_plans": {
                "priority_actions": [],
                "communication_tips": [],
                "long_term_suggestions": []
            }
        }
        
        current_section = None
        collecting_key_issues = False
        collecting_immediate_actions = False
        collecting_priority_actions = False
        collecting_communication_tips = False
        collecting_long_term_suggestions = False
        
        for line in lines:
            line = line.strip()
            if not line:
                continue
                
            # 섹션 구분 - 구분자 패턴 우선 인식
            if ("===== 1. 책임 비율 분석 =====" in line or 
                "1. 책임 비율" in line or "책임 비율" in line or 
                "책임 분석" in line or "responsibility" in line.lower()):
                current_section = "responsibility"
                collecting_key_issues = False
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                print(f"[파싱] 책임 분석 섹션 시작: {line}")
            elif ("===== 2. 갈등 상황 요약 =====" in line or
                  "2. 갈등 상황" in line or "상황 요약" in line):
                current_section = "summary"
                collecting_key_issues = False  
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                print(f"[파싱] 갈등 상황 요약 섹션 시작: {line}")
            elif ("===== 3. 구체적 액션 플랜 =====" in line or
                  "3. 구체적 액션" in line or "액션 플랜" in line or 
                  "구체적 액션" in line or "action" in line.lower()):
                current_section = "action_plans"
                collecting_key_issues = False
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                print(f"[파싱] 액션 플랜 섹션 시작: {line}")
            elif "핵심 쟁점" in line:
                collecting_key_issues = True
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                continue  # 헤더 라인은 건너뜀
            elif "즉시 실행" in line:
                collecting_immediate_actions = True
                collecting_key_issues = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                continue  # 헤더 라인은 건너뜀
            elif ("우선순위별" in line or "행동계획" in line or "priority" in line.lower() or 
                  "행동 계획" in line or "우선순위" in line):
                collecting_priority_actions = True
                collecting_key_issues = False
                collecting_immediate_actions = False
                collecting_communication_tips = False
                collecting_long_term_suggestions = False
                print(f"[파싱] 우선순위 액션 섹션 시작: {line}")
                continue
            elif ("소통 개선" in line or "communication" in line.lower() or 
                  "커뮤니케이션" in line or "소통" in line):
                collecting_communication_tips = True
                collecting_key_issues = False
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_long_term_suggestions = False
                print(f"[파싱] 소통 개선 섹션 시작: {line}")
                continue
            elif ("장기적" in line or "long" in line.lower() or 
                  "장기" in line or "향후" in line):
                collecting_long_term_suggestions = True
                collecting_key_issues = False
                collecting_immediate_actions = False
                collecting_priority_actions = False
                collecting_communication_tips = False
                print(f"[파싱] 장기적 제안 섹션 시작: {line}")
                continue
            elif line.startswith('-') or line.startswith('•') or re.match(r'^\d+[\.\)]\s*', line):
                # 항목 파싱
                content = re.sub(r'^[-•\d\.\)]+\s*', '', line).strip()
                
                # 수집 중인 섹션에 따라 처리
                if collecting_key_issues:
                    if content and "**" not in content and "3가지" not in content and len(content) > 3:
                        result["summary"]["key_issues"].append(content)
                elif collecting_immediate_actions:
                    if content and "**" not in content and "3가지" not in content and len(content) > 3:
                        result["summary"]["immediate_actions"].append(content)
                elif collecting_priority_actions:
                    if content and "**" not in content and "3가지" not in content and len(content) > 3:
                        result["action_plans"]["priority_actions"].append(content)
                        print(f"[파싱] 우선순위 액션 추가: {content}")
                elif collecting_communication_tips:
                    if content and "**" not in content and "3가지" not in content and len(content) > 3:
                        result["action_plans"]["communication_tips"].append(content)
                        print(f"[파싱] 소통 팁 추가: {content}")
                elif collecting_long_term_suggestions:
                    if content and "**" not in content and "2가지" not in content and len(content) > 3:
                        result["action_plans"]["long_term_suggestions"].append(content)
                        print(f"[파싱] 장기 제안 추가: {content}")
                elif current_section == "responsibility":
                    # 책임 비율 파싱 (예: "김철수: 60%", "화자1 70%", "A 화자: 40% - 이유...")
                    for speaker in speakers:
                        if speaker in content and ('%' in content or '퍼센트' in content):
                            # 퍼센트 추출
                            percent_match = re.search(r'(\d+)%?', content)
                            if percent_match:
                                percentage = int(percent_match.group(1))
                                # 이미 추가된 화자인지 확인
                                existing_participant = None
                                for p in result["responsibility"]["responsibility_analysis"]["participants"]:
                                    if p["name"] == speaker:
                                        existing_participant = p
                                        break
                                
                                if existing_participant:
                                    existing_participant["responsibility_percentage"] = percentage
                                else:
                                    # 새로 추가
                                    result["responsibility"]["responsibility_analysis"]["participants"].append({
                                        "name": speaker,
                                        "responsibility_percentage": percentage,
                                        "reasons": [content.split('-')[-1].strip() if '-' in content else content]
                                    })
                elif current_section == "summary":
                    if "갈등 수준" in content:
                        if "HIGH" in content.upper():
                            result["summary"]["conflict_level"] = "HIGH"
                        elif "MEDIUM" in content.upper():
                            result["summary"]["conflict_level"] = "MEDIUM"
                        elif "LOW" in content.upper():
                            result["summary"]["conflict_level"] = "LOW"
                    elif "해결 가능성" in content:
                        if "HIGH" in content.upper():
                            result["summary"]["resolution_feasibility"] = "HIGH" 
                        elif "LOW" in content.upper():
                            result["summary"]["resolution_feasibility"] = "LOW"
                    elif "핵심 쟁점" in content or "쟁점" in content:
                        # "핵심 쟁점 3가지" 같은 템플릿 텍스트는 제외
                        if "3가지" in content or "**" in content:
                            continue
                        issue = content.split(':')[-1].strip() if ':' in content else content
                        # 번호나 불렛 포인트 제거
                        issue = re.sub(r'^[-•\d\.]+\s*', '', issue).strip()
                        if issue and issue not in result["summary"]["key_issues"] and len(issue) > 3:
                            result["summary"]["key_issues"].append(issue)
                    elif "즉시 실행" in content or "즉시" in content:
                        # "즉시 실행할 행동 3가지" 같은 템플릿 텍스트는 제외
                        if "3가지" in content or "**" in content or "행동" in content and len(content) < 15:
                            continue
                        action = content.split(':')[-1].strip() if ':' in content else content
                        # 번호나 불렛 포인트 제거
                        action = re.sub(r'^[-•\d\.]+\s*', '', action).strip()
                        if action and action not in result["summary"]["immediate_actions"] and len(action) > 3:
                            result["summary"]["immediate_actions"].append(action)
                    elif "성공 확률" in content:
                        numbers = re.findall(r'\d+', content)
                        if numbers:
                            result["summary"]["success_probability"] = int(numbers[0])
                    elif "전문가" in content:
                        result["summary"]["professional_help_needed"] = "true" in content.lower()
                        
        # 변환 전 참가자 수 로그 (리스트일 때!)
        participant_list = result["responsibility"]["responsibility_analysis"]["participants"]
        print(f"[파싱 완료 전] 책임 분석 참가자 수: {len(participant_list)}명")

        # 화자별 책임 비율 검증 및 보정
        if participant_list:
            # 총 퍼센트가 100%가 되도록 조정
            total_percent = sum(p["responsibility_percentage"] for p in participant_list)
            if total_percent != 100:
                # 첫 번째 화자에게 차이만큼 조정
                if participant_list:
                    participant_list[0]["responsibility_percentage"] += (100 - total_percent)
        else:
            # GPT 응답에서 추출하지 못한 경우 빈 배열로 유지 (하드코딩 제거)
            print("[경고] GPT 응답에서 책임 비율을 추출하지 못했습니다.")
        
        # --- 프론트 호환 형태로 변환 ---
        if participant_list:
            frontend_responsibility = {}
            for p in participant_list:
                speaker_key = f"speaker_{p['name']}"
                frontend_responsibility[speaker_key] = {
                    "name": p["name"],
                    "responsibility_percentage": p["responsibility_percentage"],
                    "communication_style": "",
                    "key_issues": p.get("reasons", []),
                }
            result["responsibility"]["responsibility_analysis"] = frontend_responsibility
        else:
            result["responsibility"]["responsibility_analysis"] = {}
        
        # 갈등 고조 지점 추가 (GPT에서 추출되지 않은 경우 빈 배열)
        if "escalation_points" not in result["responsibility"]:
            result["responsibility"]["escalation_points"] = []
        
        # 최종 파싱 결과 상세 로깅
        print("=== [파싱 완료] 상세 결과 ===")
        print(f"갈등 수준: {result['summary']['conflict_level']}")
        print(f"해결 가능성: {result['summary']['resolution_feasibility']}")  
        print(f"핵심 이슈 수: {len(result['summary']['key_issues'])}")
        print(f"즉시 행동 수: {len(result['summary']['immediate_actions'])}")
        print(f"성공 확률: {result['summary']['success_probability']}%")
        print(f"우선순위 액션: {len(result['action_plans']['priority_actions'])}개")
        print(f"소통 팁: {len(result['action_plans']['communication_tips'])}개")
        print(f"장기 제안: {len(result['action_plans']['long_term_suggestions'])}개")
        print(f"책임 참가자 수: {len(result['responsibility']['responsibility_analysis'])}명")
        print("==============================")
        
        return result
        
    except Exception as e:
        print(f"[GPT 응답 파싱 실패] {e}")
        # 파싱 실패시 빈 데이터 구조 반환
        return {
            "responsibility": {
                "responsibility_analysis": {
                    "participants": []
                },
                "conflict_triggers": [],
                "overall_assessment": {"severity": "UNKNOWN", "resolution_difficulty": 0}
            },
            "summary": {
                "conflict_level": "UNKNOWN",
                "resolution_feasibility": "UNKNOWN",
                "key_issues": [],
                "immediate_actions": [],
                "success_probability": 0,
                "professional_help_needed": False
            },
            "action_plans": {
                "priority_actions": [],
                "communication_tips": [],
                "long_term_suggestions": []
            }
        }