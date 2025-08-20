import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { API_BASE_URL } from '../config/api';
import hedgehogImg from '../assets/conflict.png';

const RoadmapPage = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [conflictAnalysis, setConflictAnalysis] = useState(null);
  const [dynamicSteps, setDynamicSteps] = useState([]);
  
  // 분석 결과 로드 및 동적 스텝 생성
  useEffect(() => {
    
    // ConflictDetailPage나 ConflictAnalysisResultPage에서 설정된 분석 데이터 확인
    const analysisData = sessionStorage.getItem('conflictAnalysisData');
    
    // ConflictAnalysisResultPage에서 저장된 AI 분석 결과 확인
    const tempAiSummary = sessionStorage.getItem('tempAiSummary');
    const tempAiSolutions = sessionStorage.getItem('tempAiSolutions');
    
    
    if (analysisData) {
      try {
        const parsedData = JSON.parse(analysisData);
        setConflictAnalysis(parsedData);
        
        // AI 분석 결과로부터 동적 스텝 생성
        if (parsedData.recommendedActions || parsedData.recommended_actions) {
          const recommendedActions = parsedData.recommendedActions || parsedData.recommended_actions;
          
          const steps = createDynamicSteps(recommendedActions);
          setDynamicSteps(steps);
        } else {
          setDynamicSteps(getDefaultSteps());
        }
      } catch (error) {
        setDynamicSteps(getDefaultSteps());
      }
    } else if (tempAiSummary && tempAiSolutions) {
      // ConflictAnalysisResultPage에서 온 경우, 기본 AI 분석 결과를 활용
      
      // 기본 AI 솔루션을 파싱하여 로드맵 단계로 변환
      const solutions = tempAiSolutions.split('\n').filter(line => line.trim().length > 0);
      
      if (solutions.length > 0) {
        const simplifiedActions = {
          immediate: solutions.slice(0, Math.ceil(solutions.length / 5)),
          shortTerm: solutions.slice(Math.ceil(solutions.length / 5), Math.ceil(solutions.length * 2 / 5)),
          midTerm: solutions.slice(Math.ceil(solutions.length * 2 / 5), Math.ceil(solutions.length * 3 / 5)),
          longTerm: solutions.slice(Math.ceil(solutions.length * 3 / 5), Math.ceil(solutions.length * 4 / 5)),
          alternative: solutions.slice(Math.ceil(solutions.length * 4 / 5))
        };
        
        const steps = createDynamicSteps(simplifiedActions);
        setDynamicSteps(steps);
      } else {
        setDynamicSteps(getDefaultSteps());
      }
    } else {
      setDynamicSteps(getDefaultSteps());
    }
  }, []);

  // AI 분석 결과를 기반으로 동적 스텝 생성
  const createDynamicSteps = (recommendedActions) => {
    
    let processedActions;
    
    // recommendedActions가 배열인 경우 단계별로 나누기
    if (Array.isArray(recommendedActions)) {
      const actions = recommendedActions.filter(action => action && action.trim().length > 0);
      processedActions = {
        immediate: actions.slice(0, Math.ceil(actions.length / 5)),
        shortTerm: actions.slice(Math.ceil(actions.length / 5), Math.ceil(actions.length * 2 / 5)),
        midTerm: actions.slice(Math.ceil(actions.length * 2 / 5), Math.ceil(actions.length * 3 / 5)),
        longTerm: actions.slice(Math.ceil(actions.length * 3 / 5), Math.ceil(actions.length * 4 / 5)),
        alternative: actions.slice(Math.ceil(actions.length * 4 / 5))
      };
    } else if (typeof recommendedActions === 'object' && recommendedActions !== null) {
      processedActions = recommendedActions;
    } else {
      processedActions = {
        immediate: [],
        shortTerm: [],
        midTerm: [],
        longTerm: [],
        alternative: []
      };
    }
    
    
    const steps = [
      {
        id: 1,
        title: "즉시 실행 (감정 조절)",
        description: "오늘~내일 안에 할 수 있는 응급처치",
        content: "감정이 격해질 때 즉시 실행할 수 있는 응급 대응 방법입니다.",
        actions: processedActions.immediate || [],
        period: "오늘~내일",
        color: "#83673f"
      },
      {
        id: 2,
        title: "단기 해결책",
        description: "1-2주 내에 실행할 구체적인 행동",
        content: "갈등의 직접적인 해결을 위한 첫 걸음입니다.",
        actions: processedActions.shortTerm || [],
        period: "1-2주 내",
        color: "#cd9f6e"
      },
      {
        id: 3,
        title: "중기 관계 회복",
        description: "1-3개월 동안 진행할 관계 개선 전략",
        content: "신뢰를 회복하고 관계를 재건하는 단계입니다.",
        actions: processedActions.midTerm || [],
        period: "1-3개월",
        color: "#f8d6b3"
      },
      {
        id: 4,
        title: "장기 예방 및 성장",
        description: "3개월 이상의 지속적인 관계 발전",
        content: "갈등 재발 방지와 더 나은 관계로의 성장입니다.",
        actions: processedActions.longTerm || [],
        period: "3개월 이상",
        color: "#EE9278"
      },
      {
        id: 5,
        title: "대안 계획",
        description: "문제가 해결되지 않을 때의 Plan B",
        content: "모든 노력에도 불구하고 해결되지 않을 때의 대안입니다.",
        actions: processedActions.alternative || [],
        period: "필요시",
        color: "#7F5539"
      }
    ];
    
    return steps;
  };

  // 기본 스텝 (AI 분석이 없을 때)
  const getDefaultSteps = () => {
    return [
      {
        id: 1,
        title: "갈등 상황 인식",
        description: "현재 갈등 상황을 명확히 파악하고 정리해보세요",
        content: "갈등의 원인, 관련된 사람들, 그리고 현재 상황을 객관적으로 분석해보는 단계입니다.",
        actions: [
          "갈등이 언제부터 시작되었는지 파악하기",
          "갈등의 핵심 원인 찾아보기",
          "관련된 모든 사람들의 입장 정리하기"
        ],
        period: "지금 바로",
        color: "#83673f"
      },
      {
        id: 2,
        title: "감정 정리하기",
        description: "자신과 상대방의 감정을 이해하고 정리해보세요",
        content: "갈등 상황에서 느끼는 감정들을 인정하고, 상대방의 입장에서도 생각해보는 시간을 가져보세요.",
        actions: [
          "내가 느끼는 감정을 솔직하게 인정하기",
          "상대방이 느낄 수 있는 감정 생각해보기",
          "감정에 휩쓸리지 않고 객관적으로 바라보기"
        ],
        period: "1-2일 내",
        color: "#cd9f6e"
      },
      {
        id: 3,
        title: "대화 준비하기",
        description: "건설적인 대화를 위한 준비를 해보세요",
        content: "무엇을 말할지, 어떤 방식으로 대화할지 미리 계획을 세워보는 단계입니다.",
        actions: [
          "대화의 목표 명확히 하기",
          "말하고 싶은 내용 정리하기",
          "상대방의 이야기를 들을 준비하기"
        ],
        period: "1주일 내",
        color: "#f8d6b3"
      },
      {
        id: 4,
        title: "대화 실행하기",
        description: "준비된 내용을 바탕으로 실제 대화를 진행해보세요",
        content: "서로의 이야기를 듣고, 공감하며, 해결방안을 함께 찾아가는 단계입니다.",
        actions: [
          "차분하고 존중하는 태도로 대화하기",
          "서로의 입장을 충분히 듣기",
          "함께 해결방안 찾아보기"
        ],
        period: "2-4주 내",
        color: "#EE9278"
      },
      {
        id: 5,
        title: "관계 회복하기",
        description: "갈등 해결 후 관계를 더욱 발전시켜 나가세요",
        content: "갈등을 통해 배운 점들을 바탕으로 더 나은 관계를 만들어가는 단계입니다.",
        actions: [
          "해결된 내용을 서로 확인하기",
          "앞으로의 관계 개선 방안 논의하기",
          "갈등 경험을 통한 성장 인정하기"
        ],
        period: "지속적으로",
        color: "#7F5539"
      }
    ];
  };

  const steps = dynamicSteps;

  const handleGoBack = () => {
    navigate(-1);
  };


  const handleStepClick = (stepId) => {
    setCurrentStep(stepId);
  };

  const currentStepData = steps.find(step => step.id === currentStep) || steps[0] || {
    id: 1,
    title: "로딩중...",
    description: "분석 결과를 불러오는 중입니다.",
    content: "잠시만 기다려주세요.",
    actions: [],
    period: "",
    color: "#83673f"
  };

  return (
    <div 
      className="bg-gradient-to-br from-orange-50 via-white to-yellow-50 relative" 
      style={{ 
        zoom: '0.9',
        minHeight: '100vh',
        paddingBottom: '3rem',
        background: 'linear-gradient(to bottom right, rgb(255 247 237), rgb(255 255 255), rgb(254 249 195))',
        backgroundAttachment: 'fixed'
      }}
    >
      {/* 전체 배경 컨테이너 */}
      <div className="fixed inset-0 z-0">
        <div 
          className="absolute top-0 left-0 w-full h-full" 
          style={{ 
            background: 'linear-gradient(to bottom, rgb(248, 214, 179), white)',
            opacity: 0.14
          }}
        ></div>
      </div>

      {/* 메인 컨텐츠 */}
      <main className="max-w-6xl mx-auto px-4 py-6 relative z-10">
        {/* 헤더 */}
        <div className="flex flex-row items-center justify-between text-3xl font-bold mb-4 py-2 px-6" style={{ color: '#8B4513' }}>
          <div className="flex items-center gap-4">
            <button 
              onClick={handleGoBack}
              className="text-2xl hover:opacity-70 transition-opacity"
              style={{ color: '#8B4513' }}
            >
              ←
            </button>
            <div>
              <h3 className="text-4xl font-bold" style={{ color: '#333333' }}>
                5단계 해결 로드맵
              </h3>
              <p className="text-base" style={{ color: '#666666' }}>
                {conflictAnalysis 
                  ? 'AI가 분석한 당신의 갈등 상황에 맞는 단계별 해결 방법입니다' 
                  : '각 단계를 차근차근 따라가며 갈등을 현명하게 해결해보세요'
                }
              </p>
            </div>
          </div>
          
          {conflictAnalysis && (
            <div className="bg-orange-100 text-orange-800 px-4 py-2 rounded-full text-sm font-medium">
              ✨ AI 분석 기반 맞춤 로드맵
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-between gap-6">
          {/* 왼쪽: 단계 목록 */}
          <div className="w-1/3">
            <div className="bg-white p-5 rounded-xl shadow-lg">
              <h4 className="font-bold text-lg mb-4" style={{ color: '#8B4513' }}>📋 단계별 가이드</h4>
              <div className="space-y-3">
                {steps.map((step) => (
                  <div 
                    key={step.id}
                    className={`p-3 rounded-lg cursor-pointer transition-all transform hover:-translate-y-1 ${
                      currentStep === step.id ? 'ring-2' : ''
                    }`}
                    style={{
                      background: currentStep === step.id ? step.color : '#FFFFFF',
                      color: currentStep === step.id ? '#FFFFFF' : '#333333',
                      '--ring-color': step.color,
                      '--tw-ring-color': step.color,
                      boxShadow: currentStep === step.id ? '0 4px 15px rgba(0, 0, 0, 0.2)' : 'none',
                      transition: 'all 0.3s ease'
                    }}
                    onMouseEnter={(e) => {
                      if (currentStep !== step.id) {
                        e.currentTarget.style.background = step.color;
                        e.currentTarget.style.color = '#FFFFFF';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (currentStep !== step.id) {
                        e.currentTarget.style.background = '#FFFFFF';
                        e.currentTarget.style.color = '#333333';
                        e.currentTarget.style.boxShadow = 'none';
                      }
                    }}
                    onClick={() => handleStepClick(step.id)}
                  >
                    <div className="flex items-center gap-3">
                      <div 
                        className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm text-white"
                        style={{ 
                          backgroundColor: currentStep === step.id ? 'rgba(255,255,255,0.2)' : step.color
                        }}
                      >
                        {step.id}
                      </div>
                      <div>
                        <h4 className="font-bold text-base">{step.title}</h4>
                        <p className="text-xs opacity-90">{step.period}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 오른쪽: 선택된 단계 상세 내용 */}
          <div className="w-7/12">
            <div className="bg-white p-6 rounded-xl shadow-lg">
              <div className="px-3 py-3">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex gap-3 items-start flex-1 min-w-0">
                    <span
                      className="text-white text-xs px-3 py-1 rounded font-medium flex-shrink-0"
                      style={{ 
                        background: currentStepData.color
                      }}
                    >
                      단계 {currentStepData.id}
                    </span>
                    <h4
                      className="text-2xl font-bold transition-colors flex-1 min-w-0 leading-tight"
                      style={{ color: '#333333' }}
                    >
                      {currentStepData.title}
                    </h4>
                  </div>
                  
                  <div className="flex flex-col items-end gap-1 text-sm flex-shrink-0" style={{ color: '#666666' }}>
                    <span className="whitespace-nowrap">⏱️ {currentStepData.period}</span>
                  </div>
                </div>
                
                <div className="mb-4">
                  <p className="text-base leading-relaxed" style={{ color: '#666666' }}>
                    {currentStepData.description}
                  </p>
                </div>

                <div className="mb-5">
                  <p className="text-base leading-relaxed" style={{ color: '#333333' }}>
                    {currentStepData.content}
                  </p>
                </div>

                <div className="border-l-4 pl-4 mb-6" style={{ borderColor: currentStepData?.color || '#333' }}>
                  <h4 className="text-lg font-bold mb-3" style={{ color: '#333333' }}>
                    이 단계에서 해야 할 일
                  </h4>
                  <ul className="space-y-2 text-sm" style={{ color: '#666666' }}>
                    {currentStepData && currentStepData.actions && currentStepData.actions.length > 0 ? (
                      currentStepData.actions.map((action, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-sm mt-1" style={{ color: currentStepData.color }}>•</span>
                          <span>{action}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-gray-400 italic flex items-start gap-2">
                        <span className="text-sm mt-1">•</span>
                        <span>이 단계에 대한 구체적인 액션이 아직 생성되지 않았습니다.</span>
                      </li>
                    )}
                  </ul>
                </div>

                {/* 추가 실용적인 조언 섹션 */}
                <div className="bg-gray-50 p-4 rounded-lg mb-4">
                  <h5 className="font-semibold text-base mb-2" style={{ color: '#333333' }}>💡 실용적인 조언</h5>
                  <div className="text-sm text-gray-700 space-y-1">
                    {currentStepData.id === 1 && (
                      <>
                        <p>• 감정이 격해질 때는 10초간 깊게 숨을 쉬며 마음을 가라앉혀보세요</p>
                        <p>• "나는 지금 화가 났다"고 감정을 인정하고 수용하는 것부터 시작하세요</p>
                        <p>• 상대방에게 바로 반응하지 말고 잠시 시간을 갖고 생각해보세요</p>
                      </>
                    )}
                    {currentStepData.id === 2 && (
                      <>
                        <p>• 문제 해결에 집중하되, 서로를 비난하지 않는 대화 방식을 선택하세요</p>
                        <p>• "너는 항상..." 같은 절대적 표현 대신 구체적 상황에 대해 이야기하세요</p>
                        <p>• 상대방의 입장에서 한 번 더 생각해보는 시간을 가져보세요</p>
                      </>
                    )}
                    {currentStepData.id === 3 && (
                      <>
                        <p>• 신뢰 회복은 시간이 걸리는 과정임을 인정하고 서두르지 마세요</p>
                        <p>• 작은 약속부터 지켜나가며 점진적으로 관계를 회복해나가세요</p>
                        <p>• 과거의 실수를 반복하지 않기 위한 구체적인 방법을 함께 논의하세요</p>
                      </>
                    )}
                    {currentStepData.id === 4 && (
                      <>
                        <p>• 정기적인 소통의 시간을 만들어 서로의 상황을 공유하세요</p>
                        <p>• 갈등 예방을 위한 규칙이나 원칙을 함께 만들어보세요</p>
                        <p>• 관계 발전을 위해 새로운 추억을 만들어나가는 활동을 계획해보세요</p>
                      </>
                    )}
                    {currentStepData.id === 5 && (
                      <>
                        <p>• 모든 관계가 회복되는 것은 아님을 인정하고 현실적으로 접근하세요</p>
                        <p>• 자신의 정신건강과 웰빙을 우선시하는 선택도 필요할 수 있습니다</p>
                        <p>• 전문가의 도움이나 주변 지인의 조언을 구하는 것도 고려해보세요</p>
                      </>
                    )}
                  </div>
                </div>

                {/* 예상 소요 시간과 난이도 */}
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <h6 className="font-semibold text-sm text-blue-800 mb-1">예상 소요 시간</h6>
                    <p className="text-xs text-blue-700">
                      {currentStepData.id === 1 && '즉시 ~ 1일'}
                      {currentStepData.id === 2 && '1-2주'}
                      {currentStepData.id === 3 && '1-3개월'}
                      {currentStepData.id === 4 && '3개월 이상'}
                      {currentStepData.id === 5 && '상황에 따라 다름'}
                    </p>
                  </div>
                  <div className="bg-orange-50 p-3 rounded-lg">
                    <h6 className="font-semibold text-sm text-orange-800 mb-1">실행 난이도</h6>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((level) => (
                        <div
                          key={level}
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor: level <= currentStepData.id ? '#fb923c' : '#fed7aa'
                          }}
                        />
                      ))}
                      <span className="text-xs text-orange-700 ml-1">
                        {currentStepData.id === 1 && '쉬움'}
                        {currentStepData.id === 2 && '보통'}
                        {currentStepData.id === 3 && '보통'}
                        {currentStepData.id === 4 && '어려움'}
                        {currentStepData.id === 5 && '매우 어려움'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 네비게이션 버튼 */}
                <div className="flex justify-between pt-4">
                  <button
                    onClick={() => currentStep > 1 && setCurrentStep(currentStep - 1)}
                    disabled={currentStep === 1}
                    className="px-6 py-3 rounded-lg font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm shadow"
                    style={{ 
                      backgroundColor: currentStep === 1 ? '#d1d5db' : '#8B4513',
                      color: '#FFFFFF'
                    }}
                  >
                    이전 단계
                  </button>
                  
                  <button
                    onClick={() => currentStep < 5 && setCurrentStep(currentStep + 1)}
                    disabled={currentStep === 5}
                    className="px-6 py-3 rounded-lg font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm shadow"
                    style={{ 
                      backgroundColor: currentStep === 5 ? '#d1d5db' : currentStepData.color,
                      color: '#FFFFFF'
                    }}
                  >
                    다음 단계
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>


      </main>
    </div>
  );
};

export default RoadmapPage;