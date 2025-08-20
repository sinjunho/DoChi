import apiClient from '../config/axios.js';

const comfortService = {
  // 채팅방 생성
  createChatRoom: async (title = '새로운 대화') => {
    try {
      const response = await apiClient.post('/chat/rooms', { title });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 채팅방 목록 조회  
  getChatRooms: async () => {
    try {
      const response = await apiClient.get('/chat/rooms');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 채팅방 삭제
  deleteChatRoom: async (chatRoomId) => {
    try {
      const response = await apiClient.delete(`/chat/rooms/${chatRoomId}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 채팅방 제목 수정
  updateChatRoomTitle: async (chatRoomId, title) => {
    try {
      const response = await apiClient.put(`/chat/rooms/${chatRoomId}/title`, { newTitle: title });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 메시지 전송 (핵심 기능)
  sendMessage: async (sessionId, message, mode = 'NORMAL') => {
    const requestStartTime = Date.now();
    const requestId = `req_${Math.random().toString(36).substr(2, 9)}`;
    
    
    try {
      const requestConfig = {
        sessionId,
        message, 
        mode
      };
      
      const axiosConfig = mode === 'COMIC' ? { timeout: 180000 } : {};
      
      if (mode === 'COMIC') {
      }
      
      const response = await apiClient.post('/chat', requestConfig, axiosConfig);
      
      const requestDuration = Date.now() - requestStartTime;
      
      if (mode === 'COMIC' && response.data?.message?.startsWith('COMIC_GENERATING:')) {
        const comicId = response.data.message.replace('COMIC_GENERATING:', '');
      }
      
      return response.data;
    } catch (error) {
      const requestDuration = Date.now() - requestStartTime;
      
      if (error.code === 'ECONNABORTED') {
      } else if (error.response?.status >= 500) {
      } else if (!error.response) {
      }
      
      throw error;
    }
  },

  // 채팅 기록 조회
  getMessages: async (chatRoomId, sessionId) => {
    try {
      const response = await apiClient.get(`/chat/rooms/${chatRoomId}/messages`, {
        params: { sessionId }
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 세션 저장 (Redis → DB 저장)
  saveSession: async (sessionId, chatRoomId) => {
    try {
      const response = await apiClient.post('/chat/save', null, {
        params: { sessionId, chatRoomId }
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 세션 종료 (Redis → DB 저장)
  exitSession: async (sessionId, chatRoomId) => {
    try {
      const response = await apiClient.post('/chat/exit', null, {
        params: { sessionId, chatRoomId }
      });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // 만화 생성 상태 확인
  checkComicStatus: async (comicId) => {
    try {
      const response = await apiClient.get(`/chat/comic/status/${comicId}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

};

export default comfortService;
