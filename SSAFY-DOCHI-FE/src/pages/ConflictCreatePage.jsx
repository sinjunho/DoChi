import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../config/api.js';
import useAuthStore from '../stores/AuthStore.js';
import ProgressIndicator from '../components/conflict/ProgressIndicator';
import Step1ConflictType from '../components/conflict/Step1ConflictType';
import Step2ConflictDetail from '../components/conflict/Step2ConflictDetail';
import Step4EmotionState from '../components/conflict/Step4EmotionState';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import hedgehogImg from '../assets/conflict.png';

const ConflictCreatePage = () => {
  const navigate = useNavigate();
  const { user, isLoggedIn } = useAuthStore();
  
  // 시연용 모드 설정
  const presentationMode = true;
  
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    conflictType: '',
    conflictWhen: '',
    conflictFrequency: 1,
    participants: '',
    desiredOutcome: [],
    priority: 'NONE',
    talkWillingness: 'NONE',
    initialEmotion: [],
    intensity: 5
  });

  const [isLoading, setIsLoading] = useState(false);
  const [tempConflictId, setTempConflictId] = useState(null);

  // 비로그인 시 접근 차단
  useEffect(() => {
    if (!isLoggedIn) {
      navigate('/login', { replace: true });
    }
  }, [isLoggedIn, navigate]);

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-yellow-50 flex items-center justify-center">
        <div className="text-lg text-gray-600">로그인 페이지로 이동 중...</div>
      </div>
    );
  }

  const handleFormChange = (updates) => {
    setFormData(prev => ({ ...prev, ...updates }));
  };

  const handleNextStep = () => {
    if (currentStep < 3) {
      setCurrentStep(currentStep + 1);
    } else if (currentStep === 3) {
      handleAnalyzeConflict();
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  // AI 분석 요청
  const handleAnalyzeConflict = async () => {
    setIsLoading(true);
    setCurrentStep(4);

    try {
      // 시연용 모드인 경우 하드코딩 처리
      if (presentationMode) {
        console.log('[시연용] 하드코딩 갈등 분석 시작');
        
        // 3초 로딩
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // 하드코딩된 갈등 ID (시연용)
        const hardcodedConflictId = 'presentation-conflict-demo';
        
        // 하드코딩된 갈등 데이터를 sessionStorage에 저장
        const hardcodedConflictData = {
          id: hardcodedConflictId,
          title: '마감 기한 vs 완성도 갈등',
          conflictType: 'WORK',
          description: '팀 프로젝트 발표 자료 준비 중 민수와 나 사이에 갈등이 생겼다. 민수는 마감 기한을 맞추는 것이 가장 중요하다고 생각하고, 나는 자료의 완성도를 높이는 것이 더 중요하다고 생각한다.',
          intensity: 7,
          initialEmotion: 'FRUSTRATION',
          priority: 'SOLUTION',
          desiredOutcome: '서로의 입장을 이해하고 프로젝트를 성공적으로 완료하고 싶다',
          talkWillingness: 'YES',
          opponentName: '민수',
          relationship: '직장 동료',
          // AI 분석 결과 하드코딩
          conflictAnalysis: `즉각적 원인: 팀 프로젝트 발표 자료 준비 중 마감 기한과 자료 완성도 사이에서 의견 충돌이 발생했습니다.\n\n근본적 원인: 민수는 시간의 엄격함을, 나는 퀄리티의 중요성을 우선시하는 서로 다른 가치관을 가지고 있습니다. 이로 인해 기대치의 불일치와 의사소통의 혼선이 나타나고 있습니다.\n\n반복 패턴: 이러한 갈등은 프로젝트 진행 시마다 반복되며, 특히 업무의 기한과 품질 간의 균형을 맞추지 못하는 구조적 문제로 인해 더욱 심화됩니다.`,
          myPosition: `심리적 입장: 나는 프로젝트에 대한 성취욕이 강하며, 내 작업이 아닌 다른 사람의 일정으로 인해 손해를 보고 있다고 느끼고 있습니다. 이로 인해 자신의 가치가 낮아지는 느낌을 받습니다.\n\n핵심 니즈: 프로젝트의 완성도를 높이고 싶지만, 내 의견이 무시받는 것에 대한 두려움을 가지고 있습니다. 나는 협력이 이루어지기를 원하지만, 민수의 압박감이 그것을 방해하고 있습니다.`,
          partnerPosition: `심리적 상태: 민수는 시간의 압박으로 인해 큰 스트레스를 느끼고 있으며, 팀이 마감 기한을 지키지 못할 경우에 대한 두려움이 큽니다. 그는 공동의 책임감을 느끼며, 자신의 노력이 무시당하는 것에 대한 공포를 가지고 있습니다.\n\n가능한 관점: 민수는 효율적인 시간 관리를 우선시하며 비효율적인 상황에 대해 불만이 있지만, 이는 나의 퀄리티 지향성과 대립됩니다. 그의 행동은 결과적 성공을 위한 방어적인 태도로 해석될 수 있습니다.`
        };
        
        // sessionStorage에 하드코딩 데이터 저장
        sessionStorage.setItem('presentationConflictData', JSON.stringify(hardcodedConflictData));
        
        console.log('[시연용] 하드코딩 데이터 저장 완료');
        
        // 하드코딩된 ConflictDetailPage로 이동
        navigate(`/conflicts/${hardcodedConflictId}`);
        return;
      }

      const payload = {
        title: formData.title || '제목 없음',
        description: formData.description || '설명 없음',
        conflictType: formData.conflictType || 'ETC',
        conflictWhen: Number(formData.conflictWhen) || 1,
        conflictFrequency: Number(formData.conflictFrequency) || 1,
        intensity: Number(formData.intensity) || 5,
        participants: formData.participants && formData.participants.trim() !== ''
          ? formData.participants
          : null,
        desiredOutcome: Array.isArray(formData.desiredOutcome) && formData.desiredOutcome.length > 0 
          ? formData.desiredOutcome.join(',')
          : 'NONE',
        priority: formData.priority || 'NONE',
        talkWillingness: formData.talkWillingness || 'NONE',
        initialEmotion: Array.isArray(formData.initialEmotion) && formData.initialEmotion.length > 0 
          ? formData.initialEmotion.join(',')
          : 'ETC'
      };

      // sessionStorage에 데이터 저장
      sessionStorage.setItem('tempTitle', payload.title);
      sessionStorage.setItem('tempDescription', payload.description);
      sessionStorage.setItem('tempConflictType', payload.conflictType);
      sessionStorage.setItem('tempIntensity', payload.intensity);
      sessionStorage.setItem('tempEmotion', payload.initialEmotion);
      sessionStorage.setItem('tempPriority', payload.priority);
      sessionStorage.setItem('tempTalkWillingness', payload.talkWillingness);
      sessionStorage.setItem('tempDesiredOutcome', payload.desiredOutcome);

      console.log("📤 갈등 생성 데이터:", JSON.stringify(payload, null, 2));

      // MySQL에 직접 저장 (AI 분석은 백엔드에서 처리)
      const createResponse = await fetch(`${API_BASE_URL}/conflict/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(payload)
      });

      console.log('Create Response Status:', createResponse.status);
      const createResponseText = await createResponse.text();
      console.log('Create Response Body:', createResponseText);

      if (!createResponse.ok) {
        // 서버 에러 메시지를 파싱해서 표시
        let errorMessage = '갈등 등록 중 오류가 발생했습니다.';
        try {
          const errorData = JSON.parse(createResponseText);
          if (errorData.message) {
            errorMessage = errorData.message;
          } else if (createResponseText.includes('AI 분석')) {
            errorMessage = 'AI 분석에 실패했습니다. 잠시 후 다시 시도해주세요.';
          } else if (createResponseText.includes('저장')) {
            errorMessage = '갈등 저장에 실패했습니다. 다시 시도해주세요.';
          }
        } catch (e) {
          // JSON 파싱 실패 시 기본 메시지 사용
        }
        throw new Error(errorMessage);
      }

      const createResult = JSON.parse(createResponseText);
      console.log('=== 서버 응답 전체 구조 ===', createResult);
      
      // 실제 conflictId 추출
      const conflictId = createResult.data?.id || createResult.data?.conflictId;
      
      if (!conflictId) {
        throw new Error('서버에서 갈등 ID를 반환하지 않았습니다.');
      }
      
      console.log('✅ 갈등 저장 완료, conflictId:', conflictId);
      setTempConflictId(conflictId);

      // 갈등 상세 페이지로 이동
      console.log('🔄 갈등 상세 페이지로 이동:', conflictId);
      navigate(`/conflicts/${conflictId}`);

    } catch (error) {
      console.error('갈등 분석 오류:', error);
      alert(error.message || '갈등 분석 중 오류가 발생했습니다.');
      setCurrentStep(3); // 이전 단계로 돌아가기
    } finally {
      setIsLoading(false);
    }
  };



  // 단계별 제목과 설명 설정
  const getStepInfo = (step) => {
    switch (step) {
      case 1:
        return {
          title: "갈등 유형을 골라주세요",
          description: "어떤 갈등을 겪고 계신지 선택해주세요"
        };
      case 2:
        return {
          title: "갈등 상황 설명하기",
          description: "어떤 사람과 갈등이 있었는지 작성해주세요"
        };
      case 3:
        return {
          title: "내가 원하는 해결 결과",
          description: "갈등이 어떻게 해결되기를 원하는지 알려주세요"
        };
      case 4:
        return {
          title: "참견도치가 분석중",
          description: "갈등 상황을 분석하고 맞춤형 해결방안을 생성하고 있습니다"
        };
      default:
        return {
          title: "갈등 유형을 골라주세요",
          description: "갈등 상황을 단계별로 작성해주시면 AI가 분석해드릴게요"
        };
    }
  };

  const stepInfo = getStepInfo(currentStep);

  return (
    <div style={{ 
      minHeight: '100vh',
      paddingBottom: '5rem',
      background: 'linear-gradient(to bottom right, rgb(255 247 237), rgb(255 255 255), rgb(254 249 195))',
      backgroundAttachment: 'fixed'
    }}>
      <div className="max-w-5xl mx-auto px-6 py-8">
        {/* 상단 네비게이션 및 제목 */}
        <div className="relative mb-8">
          <div className="absolute left-0 top-0">
            <span
              onClick={() => navigate('/mypage')}
              className="text-gray-500 hover:text-gray-700 transition-colors text-sm cursor-pointer"
            >
              ← 갈등 목록으로 돌아가기
            </span>
          </div>
          <div className="text-center">
            <h1 className="text-4xl font-bold text-gray-800 mb-1">
              <span className="bg-[linear-gradient(108deg,rgba(191,125,44,1)_0%,rgba(139,69,19,1)_100%)] [-webkit-background-clip:text] bg-clip-text [-webkit-text-fill-color:transparent] [text-fill-color:transparent]">
                {stepInfo.title}
              </span>
            </h1>
            <p className="text-sm text-gray-600">
              {stepInfo.description}
            </p>
          </div>
        </div>
        
        {/* Progress Indicator */}
        <div className="text-center mb-6">
          <ProgressIndicator currentStep={currentStep} totalSteps={4} />
        </div>

        {/* Main Content Area */}
        <div className="bg-white rounded-3xl p-8 pt-4 min-h-[700px] relative overflow-hidden mb-8" style={{ transform: 'scale(0.9)', transformOrigin: 'top center' }}>
          {/* 고슴도치 이미지 - 왼쪽 하단 */}
          <div className="absolute bottom-6 left-6" style={{ zIndex: -1 }}>
            <img src={hedgehogImg} alt="고슴도치" className="w-48 h-48 object-contain opacity-80" />
          </div>
          {/* Step 1: 갈등 유형 */}
          {currentStep === 1 && (
            <Step1ConflictType
              formData={formData}
              onChange={handleFormChange}
              onNext={handleNextStep}
            />
          )}

          {/* Step 2: 갈등 상세 + 발생 시기 */}
          {currentStep === 2 && (
            <Step2ConflictDetail
              formData={formData}
              onChange={handleFormChange}
              onNext={handleNextStep}
              onPrev={handlePrevStep}
            />
          )}

          {/* Step 3: 감정 상태 */}
          {currentStep === 3 && (
            <Step4EmotionState
              formData={formData}
              onChange={handleFormChange}
              onNext={handleNextStep}
              onPrev={handlePrevStep}
              isLoading={isLoading}
            />
          )}

          {/* Step 4: AI 분석 로딩 화면 */}
          {currentStep === 4 && (
            <div className="flex flex-col items-center justify-center min-h-[650px] text-center">
              {/* 로딩 스피너 */}
              <div className="mb-8">
                <LoadingSpinner type="gif" size="xlarge" />
              </div>
              
              {/* 로딩 메시지 */}
              <h3 className="text-2xl font-bold text-gray-800 mb-4">
                <span className="bg-[linear-gradient(108deg,rgba(191,125,44,1)_0%,rgba(139,69,19,1)_100%)] [-webkit-background-clip:text] bg-clip-text [-webkit-text-fill-color:transparent] [text-fill-color:transparent]">
                  {presentationMode ? '참견도치가 분석중입니다 (시연용)' : '참견도치가 분석중입니다'}
                </span>
              </h3>
                            
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConflictCreatePage;
