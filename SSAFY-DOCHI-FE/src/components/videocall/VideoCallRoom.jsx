import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Room, RoomEvent, Track } from 'livekit-client';
import useAuthStore from '../../stores/AuthStore';
import apiClient from '../../config/axios';
import { useSSESTT } from '../../hooks/useSSESTT';
import { useEmotionDetection } from '../../hooks/useEmotionDetection';
import ConversationSidebar from './ConversationSidebar';
import LoadingSpinner from '../LoadingSpinner';

const VideoCallRoom = ({ userId, isHost, onEndCall }) => {
  // 인증 스토어에서 토큰과 사용자 정보 가져오기
  const { token, isLoggedIn, user } = useAuthStore();
  const navigate = useNavigate();
  const params = useParams();
  const roomCodeFromUrl = params.roomCode;

  // 발표용 모드 (하드코딩 레포트 사용)
  const presentationMode = true;

  // 게스트 모드 관련 상태
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [guestNickname, setGuestNickname] = useState('');
  const [showGuestModal, setShowGuestModal] = useState(false);

  // 설정 - URL에서 방 ID 추출 (한 번만 계산)
  const extractedFromUrl = useMemo(() => {
    const pathSegments = window.location.pathname.split('/');
    const extractedRoomId = pathSegments[pathSegments.length - 1] || 'test-room';
    return extractedRoomId;
  }, [window.location.pathname]);
  
  const roomName = roomCodeFromUrl || extractedFromUrl;
  // 실제 사용자 정보 사용: 로그인된 경우 닉네임 우선, 없으면 ID, 게스트인 경우 닉네임
  const getUserIdentifier = () => {
    if (!isLoggedIn || !user) return '게스트';
    
    // nickname 우선, 없으면 userId - 갈등 레포트에서 더 친근하게 표시
    const identifier = user.nickname || user.userId || user.username || user.loginId || user.email;
    
    return identifier;
  };
  
  const [participantName, setParticipantName] = useState(getUserIdentifier());

  // 타이머 관련 상태
  const [callStartTime, setCallStartTime] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  
  // 레포트 생성 중 상태
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const timerInterval = useRef(null);
  const maxCallDuration = 30 * 60 * 1000; // 30분 (밀리초)

  // LiveKit 상태 
  const [room, setRoom] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [localVideoTrack, setLocalVideoTrack] = useState(null);
  const [localAudioTrack, setLocalAudioTrack] = useState(null);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showConnectButton, setShowConnectButton] = useState(true); // 연결 버튼 표시 상태
  const [showMediaTest, setShowMediaTest] = useState(false); // 미디어 테스트 화면 표시 상태

  // 미디어 테스트 관련 상태
  const [testStream, setTestStream] = useState(null);
  const [testVideoEnabled, setTestVideoEnabled] = useState(true);
  const [testAudioEnabled, setTestAudioEnabled] = useState(true);
  const [audioLevel, setAudioLevel] = useState(0);
  const [mediaDevices, setMediaDevices] = useState({ cameras: [], microphones: [], speakers: [] });
  const [selectedCamera, setSelectedCamera] = useState('');
  const [selectedMicrophone, setSelectedMicrophone] = useState('');

  const [noiseSuppressionEnabled, setNoiseSuppressionEnabled] = useState(true);
  const [speakingParticipants, setSpeakingParticipants] = useState(new Set());
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);

  const [isMicOn, setIsMicOn] = useState(false);  // 초기 상태: OFF
  const [isCameraOn, setIsCameraOn] = useState(false);  // 초기 상태: OFF

  // 실제 통화에서 사용할 미디어 설정 (테스트에서 가져옴)
  const [activeCamera, setActiveCamera] = useState('');
  const [activeMicrophone, setActiveMicrophone] = useState('');
  const [activeNoiseSuppression, setActiveNoiseSuppression] = useState(true);

  // LiveKit URL
  const LIVEKIT_URL = window.location.hostname === 'localhost' 
    ? 'ws://localhost:7880'
    : 'wss://i13c209.p.ssafy.io/livekit';

  // 참조들
  const localVideoRef = useRef(null);
  const testVideoRef = useRef(null); // 미디어 테스트용 비디오 참조
  const testAudioContextRef = useRef(null); // 오디오 레벨 측정용
  const testAnalyserRef = useRef(null);
  const remoteVideoRefs = useRef(new Map());
  const remoteAudioRefs = useRef(new Map());
  const pendingVideoTracks = useRef(new Map());
  const pendingAudioTracks = useRef(new Map());

  // 실제 방 ID 얻기 (연결된 room 객체에서) - 메모이제이션으로 최적화
  const actualRoomId = useMemo(() => {
    const id = room?.name || roomName;
    return id;
  }, [room?.name, roomName]);

  // LiveKit 방 연결 함수 
  const connectToRoom = async (overrideSettings = null) => {
    // 매개변수로 전달된 설정이 있으면 사용, 없으면 현재 상태 사용
    const cameraEnabled = overrideSettings?.cameraEnabled ?? isCameraOn;
    const micEnabled = overrideSettings?.micEnabled ?? isMicOn;
    const cameraDeviceId = overrideSettings?.cameraDeviceId ?? activeCamera;
    const micDeviceId = overrideSettings?.micDeviceId ?? activeMicrophone;
    const noiseSuppression = overrideSettings?.noiseSuppression ?? activeNoiseSuppression;
    try {
      setError(null);
      setIsLoading(true);

      let accessToken;
      const identity = isGuestMode ? participantName : (isLoggedIn ? participantName : 'guest');
      
      try {
        if (isGuestMode || !isLoggedIn) {
          const response = await apiClient.post('/video-call/guest-token', {
            room: roomName,
            identity: identity,
            name: identity
          });

          accessToken = response.data.data.token;
        } else {
          const response = await apiClient.post(`/video-call/token?room=${encodeURIComponent(roomName)}`);
          accessToken = response.data.data.token;
        }
        
        // ConflictReportPage 접근용으로 토큰 저장
        localStorage.setItem(`conflict_report_token_${roomName}`, accessToken);
        } catch (tokenError) {
        if (tokenError.response?.status === 404) {
          throw new Error('토큰 생성 API를 찾을 수 없습니다. 서버 연결을 확인해주세요.');
        } else if (tokenError.response?.status === 500) {
          throw new Error('서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
        } else {
          throw new Error('토큰 생성에 실패했습니다. 네트워크 연결을 확인해주세요.');
        }
      }

      const newRoom = new Room({
        adaptiveStream: true,
        dynacast: true,
        publishDefaults: {
          simulcast: false,
          videoCodec: 'h264'
        }
      });

      // 참가자 트랙 상태 업데이트 함수
      const updateParticipantTrackStatus = (participantSid, trackKind, enabled) => {
        setParticipants(prev => prev.map(participant => {
          if (participant.sid === participantSid) {
            const updated = { ...participant };
            if (trackKind === 'video') {
              updated.isVideoEnabled = enabled;
            } else if (trackKind === 'audio') {
              updated.isAudioEnabled = enabled;
            }
            return updated;
          }
          return participant;
        }));
      };

      await newRoom.connect(LIVEKIT_URL, accessToken);
      
      // 참가자 수 체크 (나 + 상대방 = 최대 2명)
      const totalParticipants = Array.from(newRoom.remoteParticipants.values()).length + 1; 
      if (totalParticipants > 2) {
        throw new Error('이미 2명이 참여 중입니다. 1:1 대화방은 최대 2명까지만 참여할 수 있습니다.');
      }

      // 이벤트 리스너 설정
      setupRoomEventListeners(newRoom);
      
      setRoom(newRoom);
      setIsConnected(true);

      // 기존 참가자들 처리 
      const remoteParticipants = Array.from(newRoom.remoteParticipants.values());
      const participantsWithStatus = remoteParticipants.map(participant => ({
        ...participant,
        isAudioEnabled: !participant.audioTrackPublications.values().next().value?.isMuted ?? true,
        isVideoEnabled: !participant.videoTrackPublications.values().next().value?.isMuted ?? true
      }));
      setParticipants(participantsWithStatus);

      // 기존 참가자 join
      remoteParticipants.forEach(participant => {
        
        // 비디오 트랙 연결
        participant.videoTrackPublications.forEach(publication => {
          if (publication.track) {
            const videoRef = remoteVideoRefs.current.get(participant.sid);
            if (videoRef?.current) {
              publication.track.attach(videoRef.current);
            } else {
              // 아직 ref가 없으면 pending에 저장
              pendingVideoTracks.current.set(participant.sid, publication.track);
            }
          }
        });

        // 오디오 트랙 연결
        participant.audioTrackPublications.forEach(publication => {
          if (publication.track) {
            const audioRef = remoteAudioRefs.current.get(participant.sid);
            if (audioRef?.current) {
              publication.track.attach(audioRef.current);
            } else {
              // 아직 ref가 없으면 pending에 저장
              pendingAudioTracks.current.set(participant.sid, publication.track);
            }
          }
        });
      });

      // 미디어 테스트에서 설정한 상태에 따라 맞춤형 미디어 활성화
      try {
        const mediaConstraints = {};
        
        if (cameraEnabled) {
          mediaConstraints.video = {
            deviceId: cameraDeviceId && cameraDeviceId !== '' ? { exact: cameraDeviceId } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 }
          };
        }
        
        if (micEnabled) {
          mediaConstraints.audio = {
            deviceId: micDeviceId && micDeviceId !== '' ? { exact: micDeviceId } : undefined,
            echoCancellation: true,
            noiseSuppression: noiseSuppression
          };
        }
        
        if (mediaConstraints.video || mediaConstraints.audio) {
          
          const customStream = await navigator.mediaDevices.getUserMedia(mediaConstraints);
          
          // 로컬 비디오 엘리먼트에 스트림 연결
          if (localVideoRef.current && mediaConstraints.video && customStream.getVideoTracks().length > 0) {
            localVideoRef.current.srcObject = customStream;
            localVideoRef.current.muted = true;
            await localVideoRef.current.play().catch(() => {});
          }
          
          // 비디오 트랙 publish
          if (mediaConstraints.video && customStream.getVideoTracks().length > 0) {
            const videoTrack = customStream.getVideoTracks()[0];
            
            const videoPublication = await newRoom.localParticipant.publishTrack(videoTrack, {
              name: 'camera',
              simulcast: false
            });
            setLocalVideoTrack(videoPublication.track);
          } else if (mediaConstraints.video) {
          }
          
          // 오디오 트랙 publish
          if (mediaConstraints.audio && customStream.getAudioTracks().length > 0) {
            const audioTrack = customStream.getAudioTracks()[0];
            const audioPublication = await newRoom.localParticipant.publishTrack(audioTrack, {
              name: 'microphone'
            });
            setLocalAudioTrack(audioPublication.track);
          }
        }
      } catch (mediaError) {
        // 실패 시 기본 방법으로 fallback
        try {
          if (cameraEnabled) {
            await newRoom.localParticipant.setCameraEnabled(true);
          }
          if (micEnabled) {
            await newRoom.localParticipant.setMicrophoneEnabled(true);
          }
        } catch (fallbackError) {
        }
      }

    } catch (error) {
      setError(`연결 실패: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  // 방 이벤트 리스너 설정
  const setupRoomEventListeners = (room) => {
    room.on(RoomEvent.ParticipantConnected, (participant) => {
      
      // 1:1 대화방 제한 체크 (나 + 상대방 = 최대 2명)
      const totalParticipants = Array.from(room.remoteParticipants.values()).length + 1; // +1은 나 자신
      if (totalParticipants > 2) {
        // 초과된 참가자에게 알림 (참가자 본인이 볼 수 있도록)
        if (participant.identity !== room.localParticipant.identity) {
          alert('이 대화방은 1:1 대화방으로 최대 2명까지만 참여할 수 있습니다.');
        }
        return;
      }
      
      // 참가자 초기 트랙 상태 설정
      const participantWithStatus = {
        ...participant,
        isAudioEnabled: !participant.audioTrackPublications.values().next().value?.isMuted ?? true,
        isVideoEnabled: !participant.videoTrackPublications.values().next().value?.isMuted ?? true
      };
      
      setParticipants(prev => [...prev, participantWithStatus]);
    });

    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      setParticipants(prev => prev.filter(p => p.sid !== participant.sid));
      
      // 1:1 통화에서 상대방이 나가면 자동으로 통화 종료 제안
      const remainingParticipants = Array.from(room.remoteParticipants.values());
      if (remainingParticipants.length === 0) {
        
        setTimeout(() => {
          const shouldExit = window.confirm(
            '상대방이 통화를 종료했습니다.\n\n' +
            '통화를 종료하시겠습니까?\n' +
            '(취소를 누르면 대기실에 남아있습니다)'
          );
          
          if (shouldExit) {
            handleLeaveRoom(true);
          } else {
          }
        }, 3000);
      }
    });

    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      
      if (track.kind === Track.Kind.Video) {
        const videoRef = remoteVideoRefs.current.get(participant.sid);
        if (videoRef?.current) {
          track.attach(videoRef.current);
        } else {
          pendingVideoTracks.current.set(participant.sid, track);
        }
      } else if (track.kind === Track.Kind.Audio) {
        const audioRef = remoteAudioRefs.current.get(participant.sid);
        if (audioRef?.current) {
          track.attach(audioRef.current);
        } else {
          pendingAudioTracks.current.set(participant.sid, track);
        }
      }
    });

    room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
    });

    // 트랙 음소거/음소거 해제 이벤트
    room.on(RoomEvent.TrackMuted, (publication, participant) => {
      updateParticipantTrackStatus(participant.sid, publication.kind, false);
    });

    room.on(RoomEvent.TrackUnmuted, (publication, participant) => {
      updateParticipantTrackStatus(participant.sid, publication.kind, true);
    });

    // Speaking 감지를 위한 AudioLevelChanged 이벤트
    room.on(RoomEvent.AudioLevelChanged, (level, participant) => {
      if (level > 0.1) { // speaking threshold
        setSpeakingParticipants(prev => {
          const newSet = new Set(prev);
          if (participant) {
            newSet.add(participant.sid);
            // STT 화자 업데이트 알림
            window.dispatchEvent(new CustomEvent('speakerChanged', {
              detail: { 
                speakerId: participant.identity,
                participantSid: participant.sid,
                level: level
              }
            }));
          } else {
            // local participant speaking
            setIsLocalSpeaking(true);
            window.dispatchEvent(new CustomEvent('speakerChanged', {
              detail: { 
                speakerId: participantName,
                participantSid: 'local',
                level: level
              }
            }));
          }
          return newSet;
        });
      } else {
        // Not speaking anymore
        setSpeakingParticipants(prev => {
          const newSet = new Set(prev);
          if (participant) {
            newSet.delete(participant.sid);
          } else {
            setIsLocalSpeaking(false);
          }
          return newSet;
        });
      }
    });
  };

  // 참가자 비디오 참조 생성
  const createParticipantVideoRef = (participantSid) => {
    if (!remoteVideoRefs.current.has(participantSid)) {
      remoteVideoRefs.current.set(participantSid, React.createRef());
      
      // 대기 중인 비디오 트랙이 있으면 연결
      const pendingVideoTrack = pendingVideoTracks.current.get(participantSid);
      if (pendingVideoTrack) {
        setTimeout(() => {
          const videoRef = remoteVideoRefs.current.get(participantSid);
          if (videoRef?.current) {
            pendingVideoTrack.attach(videoRef.current);
          }
        }, 100);
        pendingVideoTracks.current.delete(participantSid);
      }
    }
    return remoteVideoRefs.current.get(participantSid);
  };

  // 참가자 오디오 참조 생성
  const createParticipantAudioRef = (participantSid) => {
    if (!remoteAudioRefs.current.has(participantSid)) {
      remoteAudioRefs.current.set(participantSid, React.createRef());
      
      // 대기 중인 오디오 트랙이 있으면 연결
      const pendingAudioTrack = pendingAudioTracks.current.get(participantSid);
      if (pendingAudioTrack) {
        setTimeout(() => {
          const audioRef = remoteAudioRefs.current.get(participantSid);
          if (audioRef?.current) {
            pendingAudioTrack.attach(audioRef.current);
            // 오디오 엘리먼트 설정 확인
            if (audioRef.current.muted) {
              audioRef.current.muted = false;
            }
            audioRef.current.play().catch(e => {});
          }
        }, 500); // 더 긴 지연시간으로 변경
        pendingAudioTracks.current.delete(participantSid);
      }
    }
    return remoteAudioRefs.current.get(participantSid);
  };

  // SSE STT 훅 사용 (실제 방 ID 사용)
  const sttHook = useSSESTT(actualRoomId, participantName, room);
  const {
    sttEnabled, aiMediationEnabled, conversations,
    recognitionRef, speechTimeoutRef, conversationLogRef,
    toggleSTT, toggleAIMediation, stopSTT, startSTT, handleSpeechResult, sendSTTToFastAPI
  } = sttHook;

  // 감정인식 훅 사용 (실제 방 ID 사용)
  const emotionHook = useEmotionDetection(actualRoomId, participantName);
  const {
    emotionScores, conflictLevel,
    emotionAccumulatorRef, lastEmotionSentTimeRef,
    startEmotionDetection, stopEmotionDetection, updateEmotionScores,
    sendAccumulatedEmotionsToFastAPI, analyzeConflictLevel, generateEmotionAdvice,
    sendFinalEmotionData
  } = emotionHook;

  // 사용자 정보 변경 감지하여 participantName 업데이트
  useEffect(() => {
    const newParticipantName = getUserIdentifier();
    if (newParticipantName !== participantName) {
      setParticipantName(newParticipantName);
    }
  }, [isLoggedIn, user]);

  // 초기화 및 정리
  useEffect(() => {
    // 로그인 상태 확인
    if (!isLoggedIn && !isGuestMode) {
      setShowGuestModal(true);
      return;
    }

    // 로그인 사용자도 연결 버튼 표시
    if (isLoggedIn && !isGuestMode) {
      setShowConnectButton(true);
    }

    // 자동 연결 제거 - 수동 연결 버튼 방식으로 변경

    return () => {
      handleLeaveRoom();
    };
  }, [isLoggedIn, isGuestMode, room]);

  // 페이지 언마운트시 정리 (브라우저 이벤트)
  useEffect(() => {
    const handleBeforeUnload = () => {
      handleLeaveRoom();
    };

    const handlePopState = () => {
      handleLeaveRoom();
    };

    // 상대방이 나갔을 때 처리
    const handleRemoteUserLeft = () => {
      handleLeaveRoom(true); // 갈등 레포트로 이동
    };

    // 대기실 모드 처리
    const handleWaitingForUsers = () => {
      // 대기 중 메시지를 표시하거나 UI 업데이트
    };

    // 브라우저 종료/새로고침/뒤로가기 이벤트 처리
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('remoteUserLeft', handleRemoteUserLeft);
    window.addEventListener('waitingForUsers', handleWaitingForUsers);

    // 컴포넌트 언마운트시 정리
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('remoteUserLeft', handleRemoteUserLeft);
      window.removeEventListener('waitingForUsers', handleWaitingForUsers);
      handleLeaveRoom();
    };
  }, []);

  // 로컬 비디오 연결 (백업 파일 방식)
  useEffect(() => {
    if (localVideoTrack && localVideoRef.current) {
      const mediaStream = new MediaStream([localVideoTrack.mediaStreamTrack]);
      localVideoRef.current.srcObject = mediaStream;
      localVideoRef.current.muted = true;
      localVideoRef.current.play().catch(() => {});
      
      // 비디오 메타데이터가 로드되면 표정 분석 시작
      const handleLoadedMetadata = async () => {
        await startEmotionDetection(localVideoRef.current);
      };
      
      localVideoRef.current.addEventListener('loadedmetadata', handleLoadedMetadata);
      
      return () => {
        if (localVideoRef.current) {
          localVideoRef.current.removeEventListener('loadedmetadata', handleLoadedMetadata);
        }
      };
    } else if (!localVideoTrack && localVideoRef.current) {
      // 비디오 트랙이 없을 때 비디오 엘리먼트 정리
      localVideoRef.current.srcObject = null;
    }
  }, [localVideoTrack]);

  // 표정 분석 정리 (컴포넌트 언마운트시)
  useEffect(() => {
    return () => {
      stopEmotionDetection();
    };
  }, []);

  // 마이크 상태에 따른 STT 자동 연동
  useEffect(() => {
    if (isMicOn && !sttEnabled) {
      // 마이크가 켜지면 STT도 자동으로 시작
      startSTT();
    } else if (!isMicOn && sttEnabled) {
      // 마이크가 꺼지면 STT도 자동으로 중지
      stopSTT();
    }
  }, [isMicOn, sttEnabled, startSTT, stopSTT]);

  // 미디어 테스트 초기화 및 상태 변경 감지
  useEffect(() => {
    if (showMediaTest) {
      if (!mediaDevices.cameras.length && !mediaDevices.microphones.length) {
        // 디바이스 목록이 없으면 먼저 가져오기
        getMediaDevices().then(() => {
          startTestStream();
        });
      } else {
        // 디바이스 목록이 있으면 바로 스트림 시작
        startTestStream();
      }
    }

    return () => {
      if (showMediaTest) {
        stopTestStream();
      }
    };
  }, [showMediaTest, testVideoEnabled, testAudioEnabled]); // 미디어 상태 변경도 감지

  // 갈등 레벨 분석 (감정 점수 변화 감지)
  useEffect(() => {
    analyzeConflictLevel(emotionScores);
  }, [emotionScores]);

  // 타이머 업데이트 및 30분 제한
  useEffect(() => {
    if (callStartTime && isConnected) {
      timerInterval.current = setInterval(() => {
        const now = Date.now();
        const elapsed = now - callStartTime;
        setElapsedTime(elapsed);

        // 30분 경과 시 자동 종료
        if (elapsed >= maxCallDuration) {
          alert('통화 시간 30분이 경과하여 자동으로 종료됩니다.');
          handleLeaveRoom(true); // 갈등 레포트로 이동
        }

        // 25분 경과 시 경고
        if (elapsed >= 25 * 60 * 1000 && elapsed < 25 * 60 * 1000 + 1000) {
          alert('통화 시간이 5분 남았습니다.');
        }
      }, 1000);

      return () => {
        if (timerInterval.current) {
          clearInterval(timerInterval.current);
        }
      };
    }
  }, [callStartTime, isConnected]);

  // 시간 포맷 함수
  const formatTime = (milliseconds) => {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const remainingMinutes = 30 - minutes;
    
    return {
      elapsed: `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
      remaining: remainingMinutes > 0 ? `${remainingMinutes}분 남음` : '곧 종료'
    };
  };


  // 게스트로 참가
  const handleGuestJoin = () => {
    if (!guestNickname.trim()) {
      alert('닉네임을 입력해주세요.');
      return;
    }

    setParticipantName(guestNickname);
    setIsGuestMode(true);
    setShowGuestModal(false);
    setShowConnectButton(true); // 연결 버튼 표시
  };

  // 연결 시작 버튼 클릭 - 미디어 테스트 단계로 이동
  const handleStartConnection = () => {
    setShowConnectButton(false);
    setShowMediaTest(true);
  };

  // 미디어 테스트 완료 후 실제 연결
  const handleMediaTestComplete = async () => {
    
    // 테스트 스트림 정리
    stopTestStream();
    setShowMediaTest(false);
    setCallStartTime(Date.now());
    
    // 상태 업데이트
    setIsCameraOn(testVideoEnabled);
    setIsMicOn(testAudioEnabled);
    setActiveCamera(selectedCamera);
    setActiveMicrophone(selectedMicrophone);
    setActiveNoiseSuppression(noiseSuppressionEnabled);
    
    // 테스트 설정을 직접 전달하여 상태 비동기 문제 해결
    await connectToRoom({
      cameraEnabled: testVideoEnabled,
      micEnabled: testAudioEnabled,
      cameraDeviceId: selectedCamera,
      micDeviceId: selectedMicrophone,
      noiseSuppression: noiseSuppressionEnabled
    });
  };

  // 미디어 디바이스 목록 가져오기
  const getMediaDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(device => device.kind === 'videoinput');
      const microphones = devices.filter(device => device.kind === 'audioinput');
      const speakers = devices.filter(device => device.kind === 'audiooutput');
      
      setMediaDevices({ cameras, microphones, speakers });
      
      // 기본 디바이스 선택
      if (cameras.length > 0 && !selectedCamera) {
        setSelectedCamera(cameras[0].deviceId);
      }
      if (microphones.length > 0 && !selectedMicrophone) {
        setSelectedMicrophone(microphones[0].deviceId);
      }
    } catch (error) {
    }
  };

  // 테스트 스트림 시작
  const startTestStream = async () => {
    try {
      // getUserMedia는 최소 하나의 미디어(audio 또는 video)가 필요
      if (!testVideoEnabled && !testAudioEnabled) {
        return;
      }

      const constraints = {
        video: testVideoEnabled ? {
          deviceId: selectedCamera && selectedCamera !== '' ? { exact: selectedCamera } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        } : false,
        audio: testAudioEnabled ? {
          deviceId: selectedMicrophone && selectedMicrophone !== '' ? { exact: selectedMicrophone } : undefined,
          echoCancellation: true,
          noiseSuppression: noiseSuppressionEnabled
        } : false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      setTestStream(stream);

      // 비디오 연결
      if (testVideoRef.current && testVideoEnabled) {
        testVideoRef.current.srcObject = stream;
        testVideoRef.current.play().catch(() => {});
      }

      // 오디오 레벨 분석 시작
      if (testAudioEnabled) {
        setupAudioLevelDetection(stream);
      }

    } catch (error) {
      setError(`미디어 접근 실패: ${error.message}`);
    }
  };

  // 오디오 레벨 감지 설정
  const setupAudioLevelDetection = (stream) => {
    try {
      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      
      analyser.fftSize = 256;
      source.connect(analyser);
      
      testAudioContextRef.current = audioContext;
      testAnalyserRef.current = analyser;
      
      // 오디오 레벨 모니터링 시작
      const checkAudioLevel = () => {
        if (!testAnalyserRef.current) return;
        
        const bufferLength = testAnalyserRef.current.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        testAnalyserRef.current.getByteFrequencyData(dataArray);
        
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        setAudioLevel(Math.round((average / 255) * 100));
        
        requestAnimationFrame(checkAudioLevel);
      };
      
      checkAudioLevel();
    } catch (error) {
    }
  };

  // 테스트 스트림 정리
  const stopTestStream = () => {
    if (testStream) {
      testStream.getTracks().forEach(track => track.stop());
      setTestStream(null);
    }
    
    if (testAudioContextRef.current) {
      testAudioContextRef.current.close();
      testAudioContextRef.current = null;
    }
    
    if (testVideoRef.current) {
      testVideoRef.current.srcObject = null;
    }
    
    setAudioLevel(0);
  };

  // 테스트 비디오 토글
  const toggleTestVideo = async () => {
    const newVideoEnabled = !testVideoEnabled;
    setTestVideoEnabled(newVideoEnabled);
    
    // 스트림이 없거나 비어있는 경우 새로 생성 (즉시 실행)
    if (!testStream || (testStream.getTracks().length === 0)) {
      // 새 상태로 즉시 스트림 생성
      if (newVideoEnabled || testAudioEnabled) {
        try {
          const constraints = {
            video: newVideoEnabled ? {
              deviceId: selectedCamera && selectedCamera !== '' ? { exact: selectedCamera } : undefined,
              width: { ideal: 1280 },
              height: { ideal: 720 }
            } : false,
            audio: testAudioEnabled ? {
              deviceId: selectedMicrophone && selectedMicrophone !== '' ? { exact: selectedMicrophone } : undefined,
              echoCancellation: true,
              noiseSuppression: noiseSuppressionEnabled
            } : false
          };

          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          setTestStream(stream);

          // 비디오 연결
          if (testVideoRef.current && newVideoEnabled) {
            testVideoRef.current.srcObject = stream;
            testVideoRef.current.play().catch(() => {});
          }

          // 오디오 레벨 분석 시작
          if (testAudioEnabled) {
            setupAudioLevelDetection(stream);
          }
        } catch (error) {
          setError(`미디어 접근 실패: ${error.message}`);
        }
      }
      return;
    }
    
    if (newVideoEnabled) {
      // 비디오를 켜는 경우
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: selectedCamera && selectedCamera !== '' ? { exact: selectedCamera } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        });
        
        const newVideoTrack = videoStream.getVideoTracks()[0];
        
        // 기존 비디오 트랙이 있다면 제거
        const existingVideoTracks = testStream.getVideoTracks();
        existingVideoTracks.forEach(track => {
          testStream.removeTrack(track);
          track.stop();
        });
        
        // 새 비디오 트랙 추가
        testStream.addTrack(newVideoTrack);
        
        // 비디오 엘리먼트 업데이트
        if (testVideoRef.current) {
          testVideoRef.current.srcObject = testStream;
          testVideoRef.current.play().catch(() => {});
        }
      } catch (error) {
        setTestVideoEnabled(false);
      }
    } else {
      // 비디오를 끄는 경우
      const videoTracks = testStream.getVideoTracks();
      videoTracks.forEach(track => {
        testStream.removeTrack(track);
        track.stop();
      });
      
      // 오디오도 없으면 스트림 완전 정리
      if (!testAudioEnabled || testStream.getAudioTracks().length === 0) {
        stopTestStream();
        return;
      }
      
      // 비디오만 꺼진 경우 비디오 엘리먼트 업데이트
      if (testVideoRef.current) {
        testVideoRef.current.srcObject = testStream;
      }
    }
  };

  // 테스트 오디오 토글
  const toggleTestAudio = async () => {
    const newAudioEnabled = !testAudioEnabled;
    setTestAudioEnabled(newAudioEnabled);
    
    // 스트림이 없거나 비어있는 경우 새로 생성 (즉시 실행)
    if (!testStream || (testStream.getTracks().length === 0)) {
      // 새 상태로 즉시 스트림 생성
      if (newAudioEnabled || testVideoEnabled) {
        try {
          const constraints = {
            video: testVideoEnabled ? {
              deviceId: selectedCamera && selectedCamera !== '' ? { exact: selectedCamera } : undefined,
              width: { ideal: 1280 },
              height: { ideal: 720 }
            } : false,
            audio: newAudioEnabled ? {
              deviceId: selectedMicrophone && selectedMicrophone !== '' ? { exact: selectedMicrophone } : undefined,
              echoCancellation: true,
              noiseSuppression: noiseSuppressionEnabled
            } : false
          };

          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          setTestStream(stream);

          // 비디오 연결
          if (testVideoRef.current && testVideoEnabled) {
            testVideoRef.current.srcObject = stream;
            testVideoRef.current.play().catch(() => {});
          }

          // 오디오 레벨 분석 시작
          if (newAudioEnabled) {
            setupAudioLevelDetection(stream);
          }
        } catch (error) {
          setError(`미디어 접근 실패: ${error.message}`);
        }
      }
      return;
    }
    
    // 오디오 분석기 정리
    if (testAudioContextRef.current) {
      testAudioContextRef.current.close();
      testAudioContextRef.current = null;
    }
    setAudioLevel(0);
    
    if (newAudioEnabled) {
      // 오디오를 켜는 경우
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedMicrophone && selectedMicrophone !== '' ? { exact: selectedMicrophone } : undefined,
            echoCancellation: true,
            noiseSuppression: noiseSuppressionEnabled
          }
        });
        
        const newAudioTrack = audioStream.getAudioTracks()[0];
        
        // 기존 오디오 트랙이 있다면 제거
        const existingAudioTracks = testStream.getAudioTracks();
        existingAudioTracks.forEach(track => {
          testStream.removeTrack(track);
          track.stop();
        });
        
        // 새 오디오 트랙 추가
        testStream.addTrack(newAudioTrack);
        
        // 오디오 레벨 분석 재시작
        setupAudioLevelDetection(testStream);
      } catch (error) {
        setTestAudioEnabled(false);
      }
    } else {
      // 오디오를 끄는 경우
      const audioTracks = testStream.getAudioTracks();
      audioTracks.forEach(track => {
        testStream.removeTrack(track);
        track.stop();
      });
      
      // 비디오도 없으면 스트림 완전 정리
      if (!testVideoEnabled || testStream.getVideoTracks().length === 0) {
        stopTestStream();
        return;
      }
    }
  };

  // 디바이스 변경 - 해당 미디어만 재시작
  const handleDeviceChange = async (type, deviceId) => {
    if (type === 'camera') {
      setSelectedCamera(deviceId);
      
      // 스트림이 있고 비디오가 활성화된 경우에만 변경
      if (testStream && testVideoEnabled && testStream.getTracks().length > 0) {
        // 기존 비디오 트랙 제거
        const videoTracks = testStream.getVideoTracks();
        videoTracks.forEach(track => {
          testStream.removeTrack(track);
          track.stop();
        });
        
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          });
          
          const newVideoTrack = videoStream.getVideoTracks()[0];
          testStream.addTrack(newVideoTrack);
          
          if (testVideoRef.current) {
            testVideoRef.current.srcObject = testStream;
            testVideoRef.current.play().catch(() => {});
          }
        } catch (error) {
        }
      }
    } else if (type === 'microphone') {
      setSelectedMicrophone(deviceId);
      
      // 스트림이 있고 오디오가 활성화된 경우에만 변경
      if (testStream && testAudioEnabled && testStream.getTracks().length > 0) {
        // 오디오 분석기 정리
        if (testAudioContextRef.current) {
          testAudioContextRef.current.close();
          testAudioContextRef.current = null;
        }
        setAudioLevel(0);
        
        // 기존 오디오 트랙 제거
        const audioTracks = testStream.getAudioTracks();
        audioTracks.forEach(track => {
          testStream.removeTrack(track);
          track.stop();
        });
        
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: { exact: deviceId },
              echoCancellation: true,
              noiseSuppression: noiseSuppressionEnabled
            }
          });
          
          const newAudioTrack = audioStream.getAudioTracks()[0];
          testStream.addTrack(newAudioTrack);
          
          // 오디오 레벨 분석 재시작
          setupAudioLevelDetection(testStream);
        } catch (error) {
        }
      }
    }
  };

  // 로그인 페이지로 이동
  const handleLogin = () => {
    window.location.href = '/login';
  };

  // 마이크 토글
  const toggleMicrophone = async () => {
    if (!room) return;

    try {
      if (isMicOn) {
        // 마이크 끄기 - 오디오 트랙 unpublish
        const audioPublications = Array.from(room.localParticipant.audioTrackPublications.values());
        for (const publication of audioPublications) {
          await room.localParticipant.unpublishTrack(publication.track);
        }
        setLocalAudioTrack(null);
        setIsMicOn(false);
        console.log('마이크 OFF - 트랙 unpublish 완료');
      } else {
        // 마이크 켜기 - 새 오디오 트랙 publish
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: activeMicrophone && activeMicrophone !== '' ? { exact: activeMicrophone } : undefined,
              echoCancellation: true,
              noiseSuppression: activeNoiseSuppression
            }
          });
          
          const audioTrack = audioStream.getAudioTracks()[0];
          const audioPublication = await room.localParticipant.publishTrack(audioTrack, {
            name: 'microphone'
          });
          setLocalAudioTrack(audioPublication.track);
          setIsMicOn(true);
          console.log('마이크 ON - 새 트랙 publish 완료');
        } catch (customError) {
          console.warn('마이크 활성화 실패:', customError);
          // 대안: LiveKit 내장 방법 시도
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            setTimeout(() => {
              const audioPublication = Array.from(room.localParticipant.audioTrackPublications.values())[0];
              if (audioPublication?.track) {
                setLocalAudioTrack(audioPublication.track);
                setIsMicOn(true);
                console.log('마이크 ON - 내장 방법 사용');
              }
            }, 100);
          } catch (fallbackError) {
            console.error('마이크 켜기 완전 실패:', fallbackError);
          }
        }
      }
    } catch (error) {
      console.error('마이크 토글 실패:', error);
      alert('마이크 권한이 필요합니다. 브라우저 설정에서 마이크 접근을 허용해주세요.');
    }
  };

  // 비디오 토글
  const toggleVideo = async () => {
    if (!room) return;

    try {
      if (isCameraOn) {
        // 카메라 끄기
        await room.localParticipant.setCameraEnabled(false);
        setLocalVideoTrack(null); // 트랙 제거
      } else {
        // 카메라 켜기 - 테스트에서 설정한 디바이스 사용
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: activeCamera && activeCamera !== '' ? { exact: activeCamera } : undefined,
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          });
          
          const videoTrack = videoStream.getVideoTracks()[0];
          const videoPublication = await room.localParticipant.publishTrack(videoTrack, {
            name: 'camera',
            simulcast: false
          });
          setLocalVideoTrack(videoPublication.track);
        } catch (customError) {
          console.warn('맞춤형 카메라 활성화 실패, 기본 방법 사용:', customError);
          await room.localParticipant.setCameraEnabled(true);
          
          setTimeout(() => {
            const videoPublication = Array.from(room.localParticipant.videoTrackPublications.values())[0];
            if (videoPublication?.track) {
              setLocalVideoTrack(videoPublication.track);
            }
          }, 100);
        }
      }
      setIsCameraOn(!isCameraOn);
    } catch (error) {
      alert('카메라 권한이 필요합니다. 브라우저 설정에서 카메라 접근을 허용해주세요.');
    }
  };

  // 소음 억제 토글
  const toggleNoiseSuppression = () => {
    setNoiseSuppressionEnabled(!noiseSuppressionEnabled);
  };

  // 통합 룸 나가기 함수 (isEndCall: 종료버튼 클릭 여부)
  const handleLeaveRoom = async (isEndCall = false) => {
    // 종료 버튼 클릭 시 로딩 상태 시작
    if (isEndCall) {
      setIsGeneratingReport(true);
    }

    // STT 정리
    stopSTT();

    // 표정 분석 정리
    stopEmotionDetection();

    // 로컬 미디어 트랙 정리
    if (localVideoRef.current && localVideoRef.current.srcObject) {
      const stream = localVideoRef.current.srcObject;
      stream.getTracks().forEach(track => {
        track.stop();
      });
      localVideoRef.current.srcObject = null;
    }

    // Room 연결 해제
    if (room) {
      await sendFinalEmotionData();
      room.disconnect();
      setRoom(null);
      setIsConnected(false);
    }

    // 종료 버튼 클릭 시에만 갈등 레포트로 이동
    if (isEndCall) {
      // 발표모드가 아닐 때만 데이터 처리 지연 시간 추가
      if (!presentationMode) {
        console.log('[레포트 생성] 데이터 처리 대기 중...');
        await new Promise(resolve => setTimeout(resolve, 4000)); // 4초 대기
        console.log('[레포트 생성] 대기 완료, 레포트 페이지로 이동');
      } else {
        console.log('[시연용] 즉시 레포트 페이지로 이동');
      }
      
      setIsGeneratingReport(false); // 로딩 상태 종료
      
      if (onEndCall) {
        onEndCall();
      } else {
        // presentationMode일 때는 하드코딩 데이터를 저장하고 일반 갈등 레포트 페이지로 이동
        if (presentationMode) {
          console.log('[시연용] 하드코딩 데이터 저장 후 일반 레포트 페이지로 이동');
          
          // 감정 데이터 가져오기
          const emotionHistoryKey = `emotion_history_${roomName}`;
          const emotionHistory = JSON.parse(localStorage.getItem(emotionHistoryKey) || '{}');
          
          // 하드코딩 레포트 데이터
          const hardcodedReportData = {
            room_id: roomName,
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
          
          // localStorage에 하드코딩 데이터 저장 (ConflictReportPage에서 사용할 키로 저장)
          localStorage.setItem(`presentation_report_${roomName}`, JSON.stringify(hardcodedReportData));
          
          // 일반 갈등 레포트 페이지로 이동
          navigate(`/conflict-report/${roomName}`);
        } else {
          // 일반 모드는 기존 갈등 레포트로 이동
          navigate(`/conflict-report/${actualRoomId}`);
        }
      }
    }
    // 뒤로가기나 페이지 이탈 시에는 단순히 리소스만 정리
  };

  // 게스트 모달 컴포넌트
  const GuestModal = () => (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-[#FEFCF8] rounded-lg p-6 max-w-md w-full border border-[#5C351A]">
        <h2 className="text-2xl font-bold mb-4 text-[#2A2A2A]">화상채팅 참여</h2>
        <p className="text-[#4A4A4A] mb-6">
          게스트로 참여하거나 로그인하여 참여할 수 있습니다.
        </p>

        <div className="space-y-4">
          <div>
            <label htmlFor="guestNickname" className="block text-sm font-medium text-[#2A2A2A] mb-2">
              닉네임
            </label>
            <input
              type="text"
              id="guestNickname"
              value={guestNickname}
              onChange={(e) => setGuestNickname(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  handleGuestJoin();
                }
              }}
              placeholder="닉네임을 입력하세요"
              className="w-full px-3 py-2 border border-[#D6CDB8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C351A]"
              autoFocus
            />
          </div>

          <div className="flex space-x-3">
            <button
              onClick={handleGuestJoin}
              className="flex-1 bg-[#5C351A] hover:bg-[#4D280E] text-white py-2 px-4 rounded-lg transition-colors"
            >
              게스트로 참여
            </button>
            <button
              onClick={handleLogin}
              className="flex-1 bg-[#4D280E] hover:bg-[#3E1F0A] text-white py-2 px-4 rounded-lg transition-colors"
            >
              로그인
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // 로딩 및 에러 처리
  // 레포트 생성 중 로딩을 최우선으로 처리
  if (isGeneratingReport) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex items-center justify-center">
        <div className="bg-white rounded-lg p-8 text-center shadow-xl">
          <LoadingSpinner 
            size="large" 
            text="갈등 레포트 생성 중..." 
            type="gif"
          />
          <p className="text-sm text-[#4A4A4A] mt-4">AI가 대화를 분석하고 있습니다...</p>
        </div>
      </div>
    );
  }

  if (showGuestModal) {
    return <GuestModal />;
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-red-600 mb-4">연결 오류</h2>
          <p className="text-[#4A4A4A] mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-3 bg-[#5C351A] text-white rounded-lg hover:bg-[#4D280E] shadow-lg border border-[#3E1F0A]"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  // 미디어 테스트 화면
  if (showMediaTest && !isGeneratingReport && !isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex items-center justify-center p-4">
        <div className="bg-[#FEFCF8] rounded-lg shadow-xl max-w-4xl w-full">
          <div className="p-6">
            <h2 className="text-2xl font-bold text-[#2A2A2A] mb-2">카메라 및 마이크 테스트</h2>
            <p className="text-[#4A4A4A]">통화를 시작하기 전에 카메라와 마이크가 제대로 작동하는지 확인해주세요.</p>
          </div>

          <div className="p-6 grid md:grid-cols-2 gap-6">
            {/* 비디오 프리뷰 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-[#2A2A2A]">카메라 테스트</h3>
              <div className="relative bg-[#F2EDE2] rounded-lg overflow-hidden aspect-video">
                {testVideoEnabled ? (
                  <video
                    ref={testVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#4A4A4A]">
                    <div className="text-center">
                      <span className="text-4xl mb-2 block">📷</span>
                      <p>카메라가 꺼져있습니다</p>
                    </div>
                  </div>
                )}
                <div className="absolute bottom-2 right-2">
                  <button
                    onClick={toggleTestVideo}
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-white transition-colors ${
                      testVideoEnabled ? 'bg-[#5C351A] hover:bg-[#4D280E]' : 'bg-[#D6CDB8] hover:bg-[#CCC2A7]'
                    }`}
                  >
                    {testVideoEnabled ? '📷' : '🚫'}
                  </button>
                </div>
              </div>

              {/* 카메라 선택 */}
              {mediaDevices.cameras.length > 1 && (
                <div>
                  <label className="block text-sm font-medium text-[#2A2A2A] mb-2">카메라 선택</label>
                  <select
                    value={selectedCamera}
                    onChange={(e) => handleDeviceChange('camera', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#BF7D2C] bg-[#F8F5F0]"
                  >
                    {mediaDevices.cameras.map((camera) => (
                      <option key={camera.deviceId} value={camera.deviceId}>
                        {camera.label || `카메라 ${camera.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 오디오 테스트 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-[#2A2A2A]">마이크 테스트</h3>
              
              {/* 마이크 레벨 표시 */}
              <div className="p-4 bg-[#F8F5F0] rounded-lg">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-[#4A4A4A]">음성 레벨</span>
                  <span className="text-sm text-[#5C351A] font-medium">{audioLevel}%</span>
                </div>
                <div className="w-full bg-[#D6CDB8] rounded-full h-3">
                  <div
                    className={`h-3 rounded-full transition-all duration-150 ${
                      audioLevel > 50 ? 'bg-green-500' :
                      audioLevel > 20 ? 'bg-yellow-500' : 'bg-[#CCC2A7]'
                    }`}
                    style={{ width: `${Math.min(audioLevel, 100)}%` }}
                  />
                </div>
                <p className="text-xs text-[#4A4A4A] mt-1">
                  마이크에 대고 말씀해보세요. 막대가 움직이면 정상입니다.
                </p>
              </div>

              {/* 마이크 토글 */}
              <button
                onClick={toggleTestAudio}
                className={`w-full py-3 rounded-lg font-medium transition-colors ${
                  testAudioEnabled 
                    ? 'bg-[#5C351A] hover:bg-[#4D280E] text-white' 
                    : 'bg-[#D6CDB8] hover:bg-[#CCC2A7] text-[#4A4A4A]'
                }`}
              >
                {testAudioEnabled ? '🎤 마이크 켜짐' : '🔇 마이크 꺼짐'}
              </button>

              {/* 마이크 선택 */}
              {mediaDevices.microphones.length > 1 && (
                <div>
                  <label className="block text-sm font-medium text-[#2A2A2A] mb-2">마이크 선택</label>
                  <select
                    value={selectedMicrophone}
                    onChange={(e) => handleDeviceChange('microphone', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#BF7D2C] bg-[#F8F5F0]"
                  >
                    {mediaDevices.microphones.map((mic) => (
                      <option key={mic.deviceId} value={mic.deviceId}>
                        {mic.label || `마이크 ${mic.deviceId.slice(0, 8)}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 소음 억제 설정 */}
              <div className="flex items-center justify-between p-3 bg-[#F8F5F0] rounded-lg">
                <span className="text-sm text-[#4A4A4A]">소음 억제</span>
                <button
                  onClick={toggleNoiseSuppression}
                  className={`px-3 py-1 rounded text-sm font-medium ${
                    noiseSuppressionEnabled ? 'bg-[#5C351A] text-white' : 'bg-[#D6CDB8] text-[#4A4A4A]'
                  }`}
                >
                  {noiseSuppressionEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          {/* 현재 설정 요약 */}
          <div className="px-6 py-4 bg-[#F8F5F0]">
            <h4 className="text-sm font-medium text-[#2A2A2A] mb-2">통화 시작 시 적용될 설정:</h4>
            <div className="flex gap-4 text-sm text-[#4A4A4A]">
              <span className={`flex items-center gap-1 ${testVideoEnabled ? 'text-[#5C351A] font-medium' : ''}`}>
                {testVideoEnabled ? '📷' : '🚫'} 카메라: {testVideoEnabled ? 'ON' : 'OFF'}
              </span>
              <span className={`flex items-center gap-1 ${testAudioEnabled ? 'text-[#5C351A] font-medium' : ''}`}>
                {testAudioEnabled ? '🎤' : '🔇'} 마이크: {testAudioEnabled ? 'ON' : 'OFF'}
              </span>
              <span className={`flex items-center gap-1 ${noiseSuppressionEnabled ? 'text-[#5C351A] font-medium' : ''}`}>
                🔧 소음억제: {noiseSuppressionEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>

          {/* 하단 버튼 */}
          <div className="p-6 flex justify-between">
            <button
              onClick={() => {
                stopTestStream();
                setShowMediaTest(false);
                setShowConnectButton(true);
              }}
              className="px-6 py-3 bg-[#D6CDB8] text-[#2A2A2A] rounded-lg hover:bg-[#CCC2A7] transition-colors"
            >
              뒤로 가기
            </button>
            <button
              onClick={() => {
                stopTestStream();
                handleMediaTestComplete();
              }}
              className="px-8 py-3 bg-[#5C351A] text-white font-semibold rounded-lg hover:bg-[#4D280E] transition-colors shadow-lg"
            >
              이 설정으로 통화 시작
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 연결 버튼 표시 조건
  if (showConnectButton && !isConnected && !isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex items-center justify-center">
        <div className="bg-[#FEFCF8] p-8 rounded-lg shadow-xl max-w-md w-full mx-4 text-center">
          <h2 className="text-2xl font-bold text-[#2A2A2A] mb-4">화상 회의 준비</h2>
          <div className="mb-6">
            <p className="text-[#4A4A4A] mb-2">룸: <span className="font-semibold text-[#5C351A]">{roomName}</span></p>
            <p className="text-[#4A4A4A]">
              참가자: <span className="font-semibold text-[#5C351A]">{isGuestMode ? `게스트 ${participantName}` : participantName}</span>
            </p>
          </div>
          <div className="space-y-3">
            <button
              onClick={handleStartConnection}
              className="w-full px-6 py-3 bg-[#5C351A] text-white font-semibold rounded-lg hover:bg-[#4D280E] transition-colors shadow-lg border-2 border-[#3E1F0A]"
            >
              🎤📹 미디어 테스트
            </button>
            <button
              onClick={() => window.location.href = '/'}
              className="w-full px-6 py-3 bg-[#D6CDB8] text-[#2A2A2A] rounded-lg hover:bg-[#CCC2A7] transition-colors shadow border border-[#C2B596]"
            >
              나가기
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isConnected && !isGeneratingReport) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-[#5C351A] mx-auto mb-4"></div>
          <p className="text-[#2A2A2A] text-xl font-medium">연결 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-4rem)] lg:h-[calc(100vh-5rem)] bg-gradient-to-br from-[#F5F2ED] via-[#E8DCC0] to-[#D6CDB8] flex flex-col overflow-hidden">

      {/* 헤더 */}
      <div className="bg-[#FEFCF8] shadow-lg p-4 flex-shrink-0"> 
        <div className="flex justify-between items-center">
          <div className="flex-1">
            <h1 className="text-[#2A2A2A] text-xl font-bold">화상 회의</h1>
            <p className="text-sm text-[#4A4A4A]">
              룸: {roomName} | {isGuestMode ? `게스트: ${participantName}` : `로그인: ${isLoggedIn ? '완료' : '필요'}`}
            </p>
          </div>
          
          {/* AI 감정 분석 - 헤더로 이동 */}
          <div className="flex items-center space-x-4 px-4">
            {/* 갈등 레벨 */}
            <div className="text-center">
              <div className="text-xs text-[#5C351A] font-medium mb-1">갈등 레벨</div>
              <div className="flex items-center space-x-2">
                <div className="w-20 bg-[#D6CDB8] rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all duration-300 ${
                      conflictLevel > 70 ? 'bg-red-500' :
                      conflictLevel > 40 ? 'bg-yellow-500' : 'bg-green-500'
                    }`}
                    style={{ width: `${conflictLevel}%` }}
                  />
                </div>
                <span className="text-xs text-[#5C351A] font-medium">{Math.round(conflictLevel)}%</span>
              </div>
            </div>
            
            {/* 현재 감정 */}
            {Object.entries(emotionScores).length > 0 && (
              <div className="text-center">
                <div className="text-xs text-[#5C351A] font-medium mb-1">현재 감정</div>
                <div className="flex space-x-3">
                  {Object.entries(emotionScores).map(([name, scores]) => {
                    // timestamp 제외하고 감정만 필터링
                    const emotionsOnly = Object.entries(scores).filter(([key]) => key !== 'timestamp');
                    const topEmotion = emotionsOnly.sort(([,a], [,b]) => b - a)[0];
                    if (!topEmotion) return null;
                    const [emotion, score] = topEmotion;
                    
                    // 감정을 한글로 변환
                    const emotionLabels = {
                      happy: '기쁨',
                      sad: '슬픔', 
                      angry: '화남',
                      surprised: '놀람',
                      neutral: '평온'
                    };

                    // 감정별 이모지
                    const emotionEmojis = {
                      happy: '😊',
                      sad: '😢',
                      angry: '😠',
                      surprised: '😲',
                      neutral: '😌'
                    };
                    
                    return (
                      <div key={name} className="text-center">
                        <div className={`text-sm font-bold ${
                          score > 50 ? 'text-red-600' : 'text-[#5C351A]'
                        }`}>
                          <span className="text-lg mr-1">{emotionEmojis[emotion] || '😐'}</span>
                          {emotionLabels[emotion] || emotion}: {score}%
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          
          {/* 타이머 표시 */}
          {isConnected && (
            <div className="text-center px-4">
              <div className="text-2xl font-bold text-[#5C351A]">
                {formatTime(elapsedTime).elapsed}
              </div>
              <div className={`text-sm ${
                elapsedTime >= 25 * 60 * 1000 ? 'text-red-500 animate-pulse' : 
                elapsedTime >= 20 * 60 * 1000 ? 'text-[#5C351A]' : 
                'text-[#4A4A4A]'
              }`}>
                {formatTime(elapsedTime).remaining}
              </div>
            </div>
          )}
          
          <div className="flex-1 text-right">
            <span className={`text-sm px-2 py-1 rounded ${
              isConnected ? 'bg-green-100 text-green-700' : 'bg-[#F2EDE2] text-[#4A4A4A]'
            }`}>
              {isConnected ? '● 연결됨' : '○ 연결 중...'}
            </span>
          </div>
        </div>
      </div>

      {/* 메인 비디오 영역 */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* 비디오 그리드 */}
        <div className="flex-1 relative">
          <div className={`h-full grid gap-2 p-4 ${
            participants.length === 0 ? 'grid-cols-1' : 'grid-cols-2'
          }`}>
            
            {/* 로컬 비디오 */}
            <div className="relative bg-[#F2EDE2] rounded-lg overflow-hidden">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-2 left-2 bg-[#FEFCF8] bg-opacity-90 text-[#2A2A2A] px-2 py-1 rounded text-sm flex items-center space-x-1">
                <span>나</span>
                <svg className={`w-3 h-3 ${isMicOn ? 'text-green-600' : 'text-red-600'}`} fill="currentColor" viewBox="0 0 20 20">
                  {isMicOn ? (
                    <path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" clipRule="evenodd" />
                  ) : (
                    <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v4a1 1 0 01-1.707.707L6.586 7H4a1 1 0 010-2h2.586l1.707-1.707a1 1 0 011.09-.217zM12 6a1 1 0 112 0v2a1 1 0 11-2 0V6zm-4 8a1 1 0 100 2h8a1 1 0 100-2H8z" clipRule="evenodd" />
                  )}
                </svg>
                <svg className={`w-3 h-3 ${isCameraOn ? 'text-green-600' : 'text-red-600'}`} fill="currentColor" viewBox="0 0 20 20">
                  {isCameraOn ? (
                    <path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v2.586A2 2 0 0113.414 8l3.293-3.293a1 1 0 011.414 1.414l-3 3a2 2 0 000 2.828l3 3a1 1 0 01-1.414 1.414L13.414 12A2 2 0 0112 11.414V14a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"/>
                  ) : (
                    <path fillRule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A2 2 0 0018 13.414V9.586a2 2 0 00-.586-1.414L14.828 5.586A2 2 0 0013.414 5H11a1 1 0 000 2h2.414l2 2v4.414l-2-2H9.414L3.707 2.293zM4 7a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 001.032-.276L4 7z" clipRule="evenodd" />
                  )}
                </svg>
                {isLocalSpeaking && (
                  <svg className="w-3 h-3 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" />
                  </svg>
                )}
              </div>
              
            </div>

            {/* 원격 참가자 비디오 */}
            {participants.map((participant) => (
              <div key={participant.sid} className="relative bg-[#F2EDE2] rounded-lg overflow-hidden">
                <video
                  ref={createParticipantVideoRef(participant.sid)}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
                <audio
                  ref={createParticipantAudioRef(participant.sid)}
                  autoPlay
                />
                <div className="absolute bottom-2 left-2 bg-[#FEFCF8] bg-opacity-90 text-[#2A2A2A] px-2 py-1 rounded text-sm flex items-center space-x-1">
                  <span>{participant.name}</span>
                  <svg className={`w-3 h-3 ${participant.isAudioEnabled ? 'text-green-600' : 'text-red-600'}`} fill="currentColor" viewBox="0 0 20 20">
                    {participant.isAudioEnabled ? (
                      <path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" clipRule="evenodd" />
                    ) : (
                      <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v4a1 1 0 01-1.707.707L6.586 7H4a1 1 0 010-2h2.586l1.707-1.707a1 1 0 011.09-.217zM12 6a1 1 0 112 0v2a1 1 0 11-2 0V6zm-4 8a1 1 0 100 2h8a1 1 0 100-2H8z" clipRule="evenodd" />
                    )}
                  </svg>
                  <svg className={`w-3 h-3 ${participant.isVideoEnabled ? 'text-green-600' : 'text-red-600'}`} fill="currentColor" viewBox="0 0 20 20">
                    {participant.isVideoEnabled ? (
                      <path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v2.586A2 2 0 0113.414 8l3.293-3.293a1 1 0 011.414 1.414l-3 3a2 2 0 000 2.828l3 3a1 1 0 01-1.414 1.414L13.414 12A2 2 0 0112 11.414V14a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"/>
                    ) : (
                      <path fillRule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A2 2 0 0018 13.414V9.586a2 2 0 00-.586-1.414L14.828 5.586A2 2 0 0013.414 5H11a1 1 0 000 2h2.414l2 2v4.414l-2-2H9.414L3.707 2.293zM4 7a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 001.032-.276L4 7z" clipRule="evenodd" />
                    )}
                  </svg>
                  {speakingParticipants.has(participant.sid) && (
                    <svg className="w-3 h-3 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" />
                    </svg>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 사이드바 - AI 대화코치 */}
        <ConversationSidebar
          emotionScores={emotionScores}
          conflictLevel={conflictLevel}
          conversations={conversations}
          sttEnabled={sttEnabled}
          aiMediationEnabled={aiMediationEnabled}
          toggleSTT={toggleSTT}
          toggleAIMediation={toggleAIMediation}
          participantName={participantName}
        />
      </div>

      {/* 하단 컨트롤 바 */}
      <div className="bg-[#FEFCF8] shadow-lg p-4 flex-shrink-0">
        <div className="flex justify-center items-center space-x-4">
          {/* 마이크 토글 */}
          <button
            onClick={toggleMicrophone}
            className={`p-3 rounded-full transition-colors ${
              isMicOn ? 'bg-[#BF7D2C] hover:bg-[#8B4513] text-white' : 'bg-red-600 hover:bg-red-700 text-white'
            }`}
            title={isMicOn ? '마이크 끄기' : '마이크 켜기'}
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              {isMicOn ? (
                <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
              ) : (
                <path d="M10.8 4.9c0-.66.54-1.2 1.2-1.2s1.2.54 1.2 1.2l-.01 3.91L15 10.6V5c0-1.66-1.34-3-3-3-1.54 0-2.79 1.16-2.96 2.65l1.76 1.76V4.9zM19 11h-1.7c0 .58-.1 1.13-.27 1.64l1.27 1.27c.44-.88.7-1.87.7-2.91zM4.41 2.86L3 4.27l6 6V11c0 1.66 1.34 3 3 3 .23 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.24-5.3-5H5.3c0 3.53 2.61 6.43 6 6.93V21h2v-3.07c.98-.07 1.91-.37 2.72-.84L21 22.14l1.41-1.41L4.41 2.86z"/>
              )}
            </svg>
          </button>

          {/* 비디오 토글 */}
          <button
            onClick={toggleVideo}
            className={`p-3 rounded-full transition-colors ${
              isCameraOn ? 'bg-[#BF7D2C] hover:bg-[#8B4513] text-white' : 'bg-red-600 hover:bg-red-700 text-white'
            }`}
            title={isCameraOn ? '비디오 끄기' : '비디오 켜기'}
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              {isCameraOn ? (
                <path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/>
              ) : (
                <path d="M21 6.5l-4 4V7a1 1 0 0 0-1-1H9.5l8 8V10.5l4 4v-8zM3.4 1.7L2 3.1 4.9 6H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.9l1.9 1.9 1.4-1.4L3.4 1.7z"/>
              )}
            </svg>
          </button>

          {/* 소음 억제 토글 */}
          <button
            onClick={toggleNoiseSuppression}
            className={`p-3 rounded-full transition-colors ${
              noiseSuppressionEnabled
                ? 'bg-[#BF7D2C] hover:bg-[#8B4513] text-white'
                : 'bg-gray-500 hover:bg-gray-600 text-white'
            }`}
            title={noiseSuppressionEnabled ? '소음 제거 ON' : '소음 제거 OFF'}
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              {noiseSuppressionEnabled ? (
                <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
              ) : (
                <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.42.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>
              )}
            </svg>
          </button>

          {/* 나가기 버튼 */}
          <button
            onClick={() => handleLeaveRoom(true)}
            disabled={isGeneratingReport}
            className="w-12 h-12 rounded-full bg-[#5C351A] hover:bg-[#4D280E] flex items-center justify-center text-white transition-colors shadow-lg border-2 border-[#3E1F0A] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.996.996 0 0 1 0-1.41L2.77 9.19c.18-.18.43-.29.71-.29.27 0 .52.1.7.28.79.73 1.68 1.36 2.66 1.85.33.16.56.51.56.9v3.1c1.45.47 3 .72 4.6.72s3.15-.25 4.6-.72v-3.1c0-.39.23-.74.56-.9.98-.49 1.87-1.12 2.66-1.85.18-.18.43-.28.7-.28.28 0 .53.11.71.29l2.48 2.48c.39.39.39 1.02 0 1.41L21.71 15.56c-.18.18-.43.29-.71.29-.27 0-.52-.1-.7-.28-.79-.73-1.68-1.36-2.66-1.85-.33-.16-.56-.51-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/>
            </svg>
          </button>
        </div>

        {/* 상태 표시 */}
        <div className="flex justify-center mt-2 text-sm text-[#4A4A4A] font-medium">
          <span>마이크: {isMicOn ? 'ON' : 'OFF'}</span>
          <span className="mx-2">|</span>
          <span>카메라: {isCameraOn ? 'ON' : 'OFF'}</span>
          <span className="mx-2">|</span>
          <span>STT: {sttEnabled ? 'ON' : 'OFF'}</span>
          {aiMediationEnabled && (
            <>
              <span className="mx-2">|</span>
              <span>AI 중재: ON</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default VideoCallRoom;