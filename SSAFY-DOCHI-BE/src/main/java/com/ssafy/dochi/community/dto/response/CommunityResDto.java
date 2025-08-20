package com.ssafy.dochi.community.dto.response;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
@AllArgsConstructor
public class CommunityResDto {
    private Long id;
    private Long userId;
    private String author;
    private String category;
    private String title;
    private String content;
    private Integer viewCount;
    private Integer commentCount;
    private String tags;
    private String createdAt;
    private String updatedAt;
    
    // 좋아요 통계 필드 추가
    private Integer likeCount;          // 좋아요 개수
    private Integer dislikeCount;       // 싫어요 개수
    private String userLikeType;        // 현재 사용자의 좋아요 상태 ("LIKE", "DISLIKE", null)
}
