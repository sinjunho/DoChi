import { useState, useRef, useEffect } from 'react';

export const useSSESTT = (roomName, participantName, livekitRoom = null) => {
  // STT 관련 상태 (기본값 true로 변경)
  const [sttEnabled, setSttEnabled] = useState(true);
  const [aiMediationEnabled, setAiMediationEnabled] = useState(true);
  const [coachingEnabled, setCoachingEnabled] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [currentSpeech, setCurrentSpeech] = useState({ speaker: null, text: '' });
  
  // LiveKit 연결 상태
  const [livekitConnected, setLivekitConnected] = useState(false);
  
  // SSE 연결
  const eventSourceRef = useRef(null);
  const syncIntervalRef = useRef(null);

  // STT 관련 참조
  const recognitionRef = useRef(null);
  const speechTimeoutRef = useRef(null);
  const conversationLogRef = useRef([]);
  const lastSentTextRef = useRef('');
  const lastSentTimeRef = useRef(0);
  const processingRef = useRef(false);
  const coachingTimeoutRef = useRef(null);
  const lastCoachingTimeRef = useRef(0);
  const lastSpeechTimeRef = useRef(Date.now());

  // 중복 방지를 위한 메시지 캐시
  const messageCache = useRef(new Set());
  const lastMessageTime = useRef(new Map());

  // 메시지 중복 체크 함수
  const isDuplicateMessage = (speaker, text, source) => {
    const messageKey = `${speaker}:${text}`;
    const now = Date.now();
    
    // 같은 메시지가 2초 내에 왔으면 중복
    if (messageCache.current.has(messageKey)) {
      const lastTime = lastMessageTime.current.get(messageKey) || 0;
      if (now - lastTime < 2000) {
        return true;
      }
    }
    
    // 새 메시지로 등록
    messageCache.current.add(messageKey);
    lastMessageTime.current.set(messageKey, now);
    
    // 캐시 정리 (100개 이상이면 오래된 것 삭제)
    if (messageCache.current.size > 100) {
      const oldEntries = Array.from(lastMessageTime.current.entries())
        .filter(([_, time]) => now - time > 60000); // 1분 이상 된 것
      
      oldEntries.forEach(([key, _]) => {
        messageCache.current.delete(key);
        lastMessageTime.current.delete(key);
      });
    }
    
    return false;
  };

  // SSE 연결 초기화
  useEffect(() => {
    if (!roomName) return;
    
    
    // SSE 연결
    const sseUrl = window.location.hostname === 'localhost'
      ? `http://localhost:8002/sse/room/${roomName}/stream`
      : `https://i13c209.p.ssafy.io/ai/sse/room/${roomName}/stream`;
    
    
    eventSourceRef.current = new EventSource(sseUrl);
    
    eventSourceRef.current.onopen = () => {};
    
    eventSourceRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        
        if (data.type === 'stt_result') {
          const isMyMessage = data.speaker === participantName;
          
          // 내 메시지는 이미 로컬에서 처리했으므로 스킵
          if (!isMyMessage) {
            // 중복 체크
            if (isDuplicateMessage(data.speaker, data.text, 'SSE')) {
              return;
            }
            
            console.log('[STT] 상대방 메시지 수신:', data.text);
            const remoteMessage = {
              id: `sse_${Date.now()}_${Math.random()}`,
              speaker: data.speaker,
              text: data.text,
              timestamp: new Date(data.timestamp).toLocaleTimeString('ko-KR', {
                hour: '2-digit',
                minute: '2-digit'
              }),
              type: 'remote_stt',
              isRemote: true,
              source: 'sse'
            };
            
            setConversations(prev => [...prev, remoteMessage]);
            conversationLogRef.current.push(remoteMessage);
          }
        }
        
        // 연결 확인 메시지
        if (data.type === 'connected') {
        }
      } catch (error) {
      }
    };
    
    eventSourceRef.current.onerror = (error) => {
      // 재연결 시도
      setTimeout(() => {
        if (eventSourceRef.current?.readyState === EventSource.CLOSED) {
          initSSEConnection();
        }
      }, 5000);
    };
    
    // 초기 동기화 (기존 대화 불러오기)
    syncWithRedis();
    
    // 정기 동기화 (7초마다 - 더 빠른 업데이트)
    syncIntervalRef.current = setInterval(async () => {
      await syncWithRedis();
    }, 7000);
    
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
      }
    };
  }, [roomName, participantName]);

  // SSE 연결 초기화 함수
  const initSSEConnection = () => {
    if (!roomName) return;
    
    const sseUrl = window.location.hostname === 'localhost'
      ? `http://localhost:8002/sse/room/${roomName}/stream`
      : `https://i13c209.p.ssafy.io/ai/sse/room/${roomName}/stream`;
    
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }
    
    eventSourceRef.current = new EventSource(sseUrl);
    
    eventSourceRef.current.onopen = () => {
    };
    
    eventSourceRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'stt_result' && data.speaker !== participantName) {
          const remoteMessage = {
            id: Date.now() + Math.random(),
            speaker: data.speaker,
            text: data.text,
            timestamp: new Date(data.timestamp).toLocaleTimeString('ko-KR', {
              hour: '2-digit',
              minute: '2-digit'
            }),
            type: 'remote_stt',
            isRemote: true,
            source: 'sse'
          };
          
          setConversations(prev => [...prev, remoteMessage]);
          conversationLogRef.current.push(remoteMessage);
        }
      } catch (error) {
      }
    };
  };

  // LiveKit Room 변경 시 Data Channel 초기화
  useEffect(() => {
    if (livekitRoom && sttEnabled) {
      initLivekitDataChannel();
    }
  }, [livekitRoom, sttEnabled]);

  // LiveKit Data Channel 설정
  const initLivekitDataChannel = () => {
    if (!livekitRoom) {
      return false;
    }

    try {
      
      // 기존 리스너 제거
      livekitRoom.removeAllListeners('dataReceived');
      
      // LiveKit Room의 Data 이벤트 리스너 등록 (보조 역할)
      livekitRoom.on('dataReceived', (payload, participant) => {
        try {
          const decoder = new TextDecoder();
          const dataString = decoder.decode(payload);
          const data = JSON.parse(dataString);
          
          // SSE가 주 역할, LiveKit은 보조 역할
          if (data.type === 'stt_result' && data.speaker !== participantName) {
            // SSE에서 처리하므로 여기서는 로그만
          }
        } catch (error) {
        }
      });

      setLivekitConnected(true);
      return true;
    } catch (error) {
      return false;
    }
  };

  // Redis 동기화
  const syncWithRedis = async () => {
    if (!roomName) return;
    
    try {
      const apiUrl = window.location.hostname === 'localhost'
        ? `http://localhost:8002/sse/room/${roomName}/recent`
        : `https://i13c209.p.ssafy.io/ai/sse/room/${roomName}/recent`;
      
      
      const response = await fetch(apiUrl);
      if (response.ok) {
        const data = await response.json();
        
        if (data.conversations && data.conversations.length > 0) {
          const redisConversations = data.conversations.map(conv => ({
            id: `redis_${conv.id || Date.now()}_${Math.random()}`,
            speaker: conv.speaker,
            text: conv.text,
            timestamp: new Date().toLocaleTimeString('ko-KR', {
              hour: '2-digit',
              minute: '2-digit'
            }),
            type: conv.speaker === participantName ? 'my_stt' : 'remote_stt',
            isRemote: conv.speaker !== participantName,
            source: 'redis'
          }));
          
          setConversations(prev => {
            // 기존 데이터와 병합 (중복 제거)
            const merged = [...prev];
            
            redisConversations.forEach(newConv => {
              const exists = merged.some(existing => 
                existing.speaker === newConv.speaker && 
                existing.text === newConv.text
              );
              
              if (!exists) {
                merged.push(newConv);
              }
            });
            
            // 시간순 정렬
            return merged.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
          });
        }
      }
    } catch (error) {
    }
  };

  // LiveKit Data Channel로 STT 결과 전송
  const sendSTTToLiveKit = (speaker, text) => {
    if (!livekitRoom || !livekitConnected) {
      return false;
    }

    try {
      const encoder = new TextEncoder();
      const message = {
        type: 'stt_result',
        speaker: speaker,
        text: text,
        timestamp: new Date().toISOString(),
        roomId: roomName
      };
      
      const data = encoder.encode(JSON.stringify(message));
      
      livekitRoom.localParticipant.publishData(data, { 
        reliable: true,
        topic: 'stt'
      });
      
      return true;
    } catch (error) {
      return false;
    }
  };

  // STT 데이터를 FastAPI로 전송
  const sendSTTToFastAPI = async (speaker, text) => {
    try {
      const payload = {
        roomId: roomName,
        speakerId: speaker,
        text: text,
        timestamp: new Date().toISOString()
      };

      console.log('[STT] 내 메시지 전송:', payload.text);
      
      const apiUrl = window.location.hostname === 'localhost'
        ? '/ai/speech/process-conflict-chunk'
        : 'https://i13c209.p.ssafy.io/ai/speech/process-conflict-chunk';
      
      await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      
    } catch (error) {
    }
  };

  // 음성 인식 결과 처리
  const handleSpeechResult = async (finalText) => {
    const trimmedText = finalText.trim();
    
    if (!trimmedText || trimmedText.length < 2) {
      return;
    }

    // 중복 방지
    const now = Date.now();
    if (trimmedText === lastSentTextRef.current && now - lastSentTimeRef.current < 2000) {
      return;
    }

    lastSentTextRef.current = trimmedText;
    lastSentTimeRef.current = now;

    // 1. 내 STT를 즉시 화면에 추가
    const myMessage = {
      id: Date.now(),
      speaker: participantName,
      text: trimmedText,
      timestamp: new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit'
      }),
      type: 'my_stt',
      isLocal: true,
      source: 'local'
    };
    
    setConversations(prev => [...prev, myMessage]);
    conversationLogRef.current.push(myMessage);

    // 2. LiveKit으로 즉시 전송 (상대방 빠른 UI 업데이트)
    sendSTTToLiveKit(participantName, trimmedText);

    // 3. FastAPI로 전송 (Redis 저장)
    await sendSTTToFastAPI(participantName, trimmedText);

    // 4. 코칭 분석 (활성화된 경우)
    if (aiMediationEnabled || coachingEnabled) {
      await checkCoachingNeeded();
    }

    // 현재 발언 초기화
    setCurrentSpeech({ speaker: null, text: '' });
    lastSpeechTimeRef.current = Date.now();
  };

  // 코칭 필요 여부 체크
  const checkCoachingNeeded = async () => {
    const now = Date.now();
    if (now - lastCoachingTimeRef.current < 5000) {
      return; // 5초 쿨다운
    }

    try {
      const recentConversations = conversationLogRef.current.slice(-10);
      
      if (recentConversations.length < 3) {
        return;
      }

      const coachingApiUrl = window.location.hostname === 'localhost'
        ? '/ai/speech/coaching/realtime'
        : 'https://i13c209.p.ssafy.io/ai/speech/coaching/realtime';
      
      const response = await fetch(coachingApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversation: recentConversations.map(c => ({
            speaker: c.speaker,
            text: c.text
          })),
          roomId: roomName,
          silenceDuration: (Date.now() - lastSpeechTimeRef.current) / 1000
        })
      });

      if (response.ok) {
        const result = await response.json();
        
        if (result.coachingNeeded && result.coachingMessage) {
          const coaching = {
            id: Date.now(),
            speaker: '참견도치',
            text: result.coachingMessage,
            timestamp: new Date().toLocaleTimeString('ko-KR', {
              hour: '2-digit',
              minute: '2-digit'
            }),
            type: 'coaching',
            isCoachingMessage: true,
            urgency: result.urgency,
            triggerType: result.triggerType
          };
          
          setConversations(prev => [...prev, coaching]);
          lastCoachingTimeRef.current = now;
        }
      }
    } catch (error) {
    }
  };

  // 음성 인식 시작
  const startSTT = () => {
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      alert('이 브라우저는 음성 인식을 지원하지 않습니다.');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'ko-KR';

    recognition.onstart = () => {
      setSttEnabled(true);
    };

    recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      // 최종 결과가 있으면 즉시 처리하고 타이머 취소
      if (finalTranscript) {
        if (speechTimeoutRef.current) {
          clearTimeout(speechTimeoutRef.current);
          speechTimeoutRef.current = null;
        }
        handleSpeechResult(finalTranscript);
        setCurrentSpeech({ speaker: null, text: '' }); // 중간 결과 UI 초기화
      }

      // 중간 결과는 UI 표시용으로만 사용
      if (interimTranscript && !finalTranscript) {
        setCurrentSpeech({
          speaker: participantName,
          text: interimTranscript
        });
        
        // 타이머 재설정 (3초로 늘림, 더 신중하게)
        if (speechTimeoutRef.current) {
          clearTimeout(speechTimeoutRef.current);
        }

        speechTimeoutRef.current = setTimeout(() => {
          // 3초 동안 최종 결과가 없으면 중간 결과를 전송
          if (interimTranscript) {
            handleSpeechResult(interimTranscript);
            setCurrentSpeech({ speaker: null, text: '' });
          }
        }, 3000);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        alert('마이크 권한이 필요합니다.');
      }
    };

    recognition.onend = () => {
      setSttEnabled(false);
      
      if (speechTimeoutRef.current) {
        clearTimeout(speechTimeoutRef.current);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  // 음성 인식 중지
  const stopSTT = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setSttEnabled(false);
    
    if (speechTimeoutRef.current) {
      clearTimeout(speechTimeoutRef.current);
    }
  };

  // STT 토글
  const toggleSTT = () => {
    if (sttEnabled) {
      stopSTT();
    } else {
      startSTT();
    }
  };

  // AI 중재 토글
  const toggleAIMediation = () => {
    setAiMediationEnabled(!aiMediationEnabled);
  };

  // 코칭 토글
  const toggleCoaching = () => {
    setCoachingEnabled(!coachingEnabled);
  };

  return {
    // 상태
    sttEnabled,
    aiMediationEnabled,
    coachingEnabled,
    currentSpeech,
    
    // 대화 데이터
    conversations,
    
    // 함수
    toggleSTT,
    toggleAIMediation,
    toggleCoaching,
    startSTT,
    stopSTT,
    handleSpeechResult,
    sendSTTToFastAPI,
    sendSTTToLiveKit,
    checkCoachingNeeded,
    syncWithRedis,
    
    // Refs (필요시)
    recognitionRef,
    speechTimeoutRef,
    conversationLogRef
  };
};