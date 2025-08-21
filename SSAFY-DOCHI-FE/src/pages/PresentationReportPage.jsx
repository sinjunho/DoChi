import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import consultantDochiImg from '../assets/consultantdochi.png';

// 컴포넌트 임포트
import ReportSummaryCards from '../components/ConflictReport/ReportSummaryCards';
import SummaryTab from '../components/ConflictReport/SummaryTab';
import EmotionTab from '../components/ConflictReport/EmotionTab';
import ResponsibilityTab from '../components/ConflictReport/ResponsibilityTab';
import ActionPlanTab from '../components/ConflictReport/ActionPlanTab';
import TranscriptTab from '../components/ConflictReport/TranscriptTab';

const PresentationReportPage = () => {
  const { roomId } = useParams();
  const navigate = useNavigate();
  
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const [selectedSpeaker, setSelectedSpeaker] = useState(null);

  useEffect(() => {
    loadPresentationReport();
  }, [roomId]);

  const loadPresentationReport = async () => {
    try {
      setLoading(true);
      console.log('[시연용] 하드코딩 레포트 로딩');
      
      // 시연용 1초 로딩
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // localStorage에서 감정 데이터 가져오기
      const emotionHistoryKey = `emotion_history_${roomId}`;
      const emotionHistory = JSON.parse(localStorage.getItem(emotionHistoryKey) || '{}');
      
      // 하드코딩 데이터
      const hardcodedData = {
        room_id: roomId,
        generated_at: new Date().toISOString(),
        sections: {
          summary: {
            title: "종합 분석 요약",
            data: {
              conflict_level: "MEDIUM",
              resolution_feasibility: "HIGH",
              key_issues: [
                "마감 시간 준수 vs 완성도 추구",
                "개인 책임(선우의 파트 지연)과 팀 전체 일정 지연"
              ],
              immediate_actions: [
                "오늘 밤까지 1차 완성본 제출 및 공유",
                "팀 전체 일정 재점검 및 남은 기간 분배",
                "각자의 기대(완성도, 일정 등)에 대해 솔직하게 이야기 나누기"
              ],
              success_probability: 85,
              professional_help_needed: false
            }
          },
          responsibility_analysis: {
            title: "갈등 책임 분석",
            data: {
              speaker_junho: {
                name: "junho",
                responsibility_percentage: 55,
                communication_style: "갈등유형: 경쟁형",
                key_issues: [
                  "자신의 목표를 우선시하며 상대방과의 협력보다는 승부를 중시"
                ]
              },
              speaker_sunwoo: {
                name: "sunwoo", 
                responsibility_percentage: 45,
                communication_style: "갈등유형: 경쟁형",
                key_issues: [
                  "자신의 목표를 우선시하며 상대방과의 협력보다는 승부를 중시"
                ]
              }
            }
          },
          action_plans: {
            title: "맞춤형 액션 플랜",
            data: {
              priority_actions: [
                "즉시 실행: 오늘 밤까지 1차 완성본 제출 및 공유",
                "1주일 내: 팀원 전체가 각자 파트의 수정사항을 모아서 한번 더 검토하고 피드백을 주고받는다",
                "1개월 내: 프로젝트 진행 과정에서 일정·완성도·책임분담에 대한 팀 내 원칙을 정하고, 비슷한 갈등이 발생하지 않도록 사전 약속을 만든다"
              ],
              communication_tips: [
                "팁 1: \"나는 ~해서 ~한 기분이 들어\"처럼 자신의 감정을 솔직하게 표현(토마스 고든의 나-전달법). 예: \"형이 늦어져서 나는 일정이 걱정돼.\"",
                "팁 2: 상대방의 말을 끝까지 듣고, \"네가 이렇게 생각하는구나?\"라고 요약해서 확인(칼 로저스의 적극적 경청)",
                "팁 3: \"네가 틀렸어!\"처럼 판단·비난하지 말고, 상황·느낌·요구·요청의 순서로 말하기(존 가트맨의 비폭력 대화). 예: \"지금 파트가 늦어져서 걱정돼. 오늘 1차본을 받으면 좋겠어.\""
              ],
              long_term_suggestions: [
                "제안 1: 매번 프로젝트 시작 전에 마감일과 수정 기간, 완성도 기준 등 팀 내 공통 규칙을 합의해서 문서로 남기기",
                "제안 2: 월 1회 정기적으로 팀워크 점검 미팅을 열어, 각자 힘들었던 점이나 개선점을 자유롭게 이야기하는 시간 만들기"
              ]
            }
          },
          emotion_analysis: {
            title: "감정 변화 분석",
            summary: {
              overall_mood: "neutral",
              emotion_volatility: "medium"
            },
            data: emotionHistory.junho ? {
              junho: {
                summary: {
                  dominant_emotion: "neutral",
                  average_score: 79,
                  total_samples: 46,
                  emotion_changes: [
                    { emotion: "neutral", timestamp: "43:45", score: 79 },
                    { emotion: "surprised", timestamp: "43:50", score: 20 }
                  ]
                },
                details: emotionHistory.junho
              }
            } : {
              junho: {
                summary: {
                  dominant_emotion: "neutral",
                  average_score: 79,
                  total_samples: 46,
                  emotion_changes: [
                    { emotion: "neutral", timestamp: "43:45", score: 79 },
                    { emotion: "surprised", timestamp: "43:50", score: 20 }
                  ]
                }
              }
            }
          },
          full_transcript: {
            title: "전체 대화 내용",
            data: [
              "junho: 선우 형 우리 오늘까지 초안 완성하기로 했잖아 근데 형 파트가 아직 반밖에 안 됐네",
              "sunwoo: 아 아직 좀 더 다듬고 싶은데 어차피 발표 전까지 시간이 있으니까 좀 더 걸려도 되잖아",
              "junho: 문제는 우리가 다른 파트랑 맞춰서 검토할 시간이 없다는 거야 형이 늦으면 팀 전체 일정이 밀린다고 그래서 짜증이 났어",
              "sunwoo: 근데 준호 너는 너무 시간에만 집착하는 것 같아 완성도가 더 중요한 거 아니야",
              "junho: 완성도 더 중요하지 근데 마감 시간을 지키는 건 기본이야 완성도가 아무리 높아도 발표 자료가 제때 안 나오면 소용없잖아",
              "sunwoo: 그렇긴 한데 난 그냥 좀 더 좋은 결과를 내고 싶었어",
              "junho: 좋아 그러면 이렇게 하자 오늘 밤까지 1차 완성본을 내고 남은 시간 동안 수정하는 거 그래야 우리 둘 다 원하는 걸 지킬 수 있잖아",
              "sunwoo: 알았어 오늘 안에 1차번 보내 줄게"
            ],
            total_lines: 8
          }
        }
      };
      
      console.log('[시연용] 하드코딩 데이터 로딩 완료');
      setReportData(hardcodedData);
      
    } catch (err) {
      console.error('시연용 레포트 로딩 실패:', err);
      setError('레포트를 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen relative">
        <div className="absolute inset-0">
          <div 
            className="absolute top-0 left-0 w-full" 
            style={{ 
              height: '100%',
              background: 'linear-gradient(to bottom, rgba(255, 206, 157, 1), white)',
              opacity: 0.14
            }}
          ></div>
        </div>
        
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <LoadingSpinner 
              size="large"
              text="AI가 갈등 분석 중..."
              type="gif"
            />
            <p className="mt-6 text-[#8B4513] text-lg font-medium">
              대화 내용을 바탕으로 맞춤형 해결책을 준비하고 있어요
            </p>
            <div className="mt-4 text-sm text-gray-600">
              <p>• 감정 패턴 분석</p>
              <p>• 갈등 원인 파악</p>
              <p>• 해결 방안 생성</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-yellow-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-red-600 mb-4">오류 발생</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-[#8B4513] text-white rounded-lg hover:bg-[#6B3410] transition-colors"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  if (!reportData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-yellow-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">레포트를 찾을 수 없습니다</h2>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-[#8B4513] text-white rounded-lg hover:bg-[#6B3410] transition-colors"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  const formatDateTime = (isoString) => {
    const utcDate = new Date(isoString);
    const koreaTime = new Date(utcDate.getTime() + (9 * 60 * 60 * 1000));
    return koreaTime.toLocaleString('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="min-h-screen relative" style={{ zoom: '0.9' }}>
      {/* 배경 */}
      <div className="absolute inset-0">
        <div 
          className="absolute top-0 left-0 w-full" 
          style={{ 
            height: '100%',
            background: 'linear-gradient(to bottom, rgba(255, 206, 157, 1), white)',
            opacity: 0.14
          }}
        ></div>
      </div>
      
      {/* 메인 컨텐츠 */}
      <div className="relative z-10 container mx-auto px-4 py-8">
        {/* 헤더 */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-4 mb-4">
            <img 
              src={consultantDochiImg} 
              alt="참견도치 컨설턴트"
              className="w-16 h-16 object-contain"
            />
            <div>
              <h1 className="text-3xl font-bold text-[#8B4513] mb-2">
                AI 갈등 분석 레포트 (시연용)
              </h1>
              <p className="text-gray-600">
                Room ID: {roomId} | 생성 시간: {formatDateTime(reportData.generated_at)}
              </p>
            </div>
          </div>
        </div>

        {/* 요약 카드 */}
        <ReportSummaryCards 
          summary={reportData.sections.summary?.data || {}} 
          emotionSummary={reportData.sections.emotion_analysis?.summary || {}} 
        />

        {/* 탭 네비게이션 */}
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg p-6 mb-8">
          <div className="flex flex-wrap gap-2 mb-6 border-b">
            {[
              { id: 'summary', label: '종합 분석', icon: '📊' },
              { id: 'emotion', label: '감정 분석', icon: '😊' },
              { id: 'responsibility', label: '책임 분석', icon: '⚖️' },
              { id: 'action', label: '액션 플랜', icon: '🎯' },
              { id: 'transcript', label: '대화 내용', icon: '💬' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                  activeTab === tab.id
                    ? 'bg-[#8B4513] text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <span>{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* 탭 내용 */}
          <div className="min-h-[400px]">
            {activeTab === 'summary' && (
              <SummaryTab 
                summaryData={reportData.sections.summary?.data}
                onNavigateToTab={setActiveTab}
              />
            )}
            {activeTab === 'emotion' && (
              <EmotionTab 
                selectedSpeaker={selectedSpeaker}
                setSelectedSpeaker={setSelectedSpeaker}
              />
            )}
            {activeTab === 'responsibility' && (
              <ResponsibilityTab 
                responsibilityData={reportData.sections.responsibility_analysis?.data}
              />
            )}
            {activeTab === 'action' && (
              <ActionPlanTab 
                actionPlanData={reportData.sections.action_plans?.data}
              />
            )}
            {activeTab === 'transcript' && (
              <TranscriptTab 
                transcriptData={reportData.sections.full_transcript?.data}
                totalLines={reportData.sections.full_transcript?.total_lines}
              />
            )}
          </div>
        </div>

        {/* 하단 네비게이션 */}
        <div className="text-center">
          <button
            onClick={() => navigate('/')}
            className="px-8 py-3 bg-[#8B4513] text-white font-semibold rounded-lg hover:bg-[#6B3410] transition-colors shadow-lg"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
};

export default PresentationReportPage;