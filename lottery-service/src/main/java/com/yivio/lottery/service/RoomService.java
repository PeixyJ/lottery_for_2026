package com.yivio.lottery.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.yivio.lottery.model.socket.BallInfo;
import com.yivio.lottery.websocket.WebSocketSessionManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 房间服务 - 管理房间场景数据的本地缓存存储
 */
@Service
public class RoomService {

    private static final Logger log = LoggerFactory.getLogger(RoomService.class);

    // 房间场景缓存: roomId -> sceneJson
    private final Map<String, String> roomSceneCache = new ConcurrentHashMap<>();
    // 小球数据缓存: roomId -> (ballId -> ballJson)
    private final Map<String, Map<String, String>> ballCache = new ConcurrentHashMap<>();
    // 分数缓存: roomId -> ballIdentity -> scoreType -> score
    private final Map<String, Map<String, Map<String, Integer>>> scoreCache = new ConcurrentHashMap<>();

    private final WebSocketSessionManager sessionManager;
    private final ObjectMapper objectMapper;

    public RoomService(@Lazy WebSocketSessionManager sessionManager,
                       ObjectMapper objectMapper) {
        this.sessionManager = sessionManager;
        this.objectMapper = objectMapper;
    }

    /**
     * 保存房间场景数据
     *
     * @param roomId    房间ID
     * @param sceneJson 场景JSON数据
     */
    public void saveRoomScene(String roomId, String sceneJson) {
        roomSceneCache.put(roomId, sceneJson);
        log.debug("[RoomService] 保存房间场景 | roomId={}", roomId);
    }

    /**
     * 获取房间场景数据
     *
     * @param roomId 房间ID
     * @return 场景JSON数据，不存在则返回null
     */
    public String getRoomScene(String roomId) {
        String sceneJson = roomSceneCache.get(roomId);
        log.debug("[RoomService] 获取房间场景 | roomId={} | exists={}", roomId, sceneJson != null);
        return sceneJson;
    }

    /**
     * 获取房间场景数据（过滤掉不在线的小球）
     * 从本地缓存中获取小球数据
     *
     * @param roomId 房间ID
     * @return 场景JSON数据（仅包含在线小球），不存在则返回null
     */
    public String getRoomSceneWithOnlineBalls(String roomId) {
        // 从本地缓存获取所有小球数据
        Map<String, Map<String, Integer>> ballMap = getAllBalls(roomId);
        if (ballMap == null || ballMap.isEmpty()) {
            log.debug("[RoomService] 房间无小球数据 | roomId={}", roomId);
            return null;
        }

        try {
            // 获取在线小球ID
            Set<String> onlineBallIds = sessionManager.getOnlineBallIds();

            // 过滤在线的小球
            ArrayNode filteredBalls = objectMapper.createArrayNode();
            int totalCount = ballMap.size();

            for (Map.Entry<String, Map<String, Integer>> entry : ballMap.entrySet()) {
                String ballIdentity = entry.getKey();
                if (onlineBallIds.contains(ballIdentity)) {
                    // 构建小球数据节点
                    ObjectNode ballNode = objectMapper.createObjectNode();
                    ballNode.put("ballIdentity", ballIdentity);
                    // 添加所有分数字段
                    Map<String, Integer> scores = entry.getValue();
                    for (Map.Entry<String, Integer> scoreEntry : scores.entrySet()) {
                        ballNode.put(scoreEntry.getKey(), scoreEntry.getValue());
                    }
                    filteredBalls.add(ballNode);
                }
            }

            String filteredJson = objectMapper.writeValueAsString(filteredBalls);

            log.debug("[RoomService] 获取过滤后场景 | roomId={} | total={} | online={}",
                    roomId, totalCount, filteredBalls.size());
            return filteredJson;

        } catch (Exception e) {
            log.error("[RoomService] 过滤场景数据失败 | roomId={} | error={}", roomId, e.getMessage());
            return null;
        }
    }

    /**
     * 删除房间场景数据
     *
     * @param roomId 房间ID
     */
    public void deleteRoomScene(String roomId) {
        roomSceneCache.remove(roomId);
        log.debug("[RoomService] 删除房间场景 | roomId={}", roomId);
    }

    // ========== 小球数据管理 ==========

    /**
     * 保存单个小球数据
     *
     * @param roomId   房间ID
     * @param ballId   小球ID
     * @param ballJson 小球JSON数据
     */
    public void saveBall(String roomId, String ballId, String ballJson) {
        ballCache.computeIfAbsent(roomId, k -> new ConcurrentHashMap<>())
                .put(ballId, ballJson);
        log.debug("[RoomService] 保存小球 | roomId={} | ballId={}", roomId, ballId);
    }

    /**
     * 批量保存小球数据（覆盖已存在的小球，新增不存在的小球）
     *
     * @param roomId 房间ID
     * @param balls  小球Map（ballId -> ballJson）
     */
    public void saveBalls(String roomId, Map<String, String> balls) {
        if (balls == null || balls.isEmpty()) {
            return;
        }
        ballCache.computeIfAbsent(roomId, k -> new ConcurrentHashMap<>())
                .putAll(balls);
        log.debug("[RoomService] 批量保存小球 | roomId={} | count={}", roomId, balls.size());
    }

    /**
     * 获取单个小球数据
     *
     * @param roomId 房间ID
     * @param ballId 小球ID
     * @return 小球JSON数据
     */
    public Integer getBallScore(String roomId, String ballId) {
        Map<String, Map<String, Integer>> ballMap = scoreCache.get(roomId);
        if (ballMap == null) {
            return 0;
        }
        Map<String, Integer> scoreMap = ballMap.get(ballId);
        if (scoreMap == null) {
            return 0;
        }
        Integer score = scoreMap.get("score");
        if (score == null) {
            return 0;
        }
        return score;
    }

    /**
     * 获取房间所有小球数据
     *
     * @param roomId 房间ID
     * @return 小球Map（ballId -> ballJson）
     */
    public Map<String, Map<String, Integer>> getAllBalls(String roomId) {
        Map<String, Map<String, Integer>> ballMap = scoreCache.get(roomId);
        if (ballMap == null) {
            return new HashMap<>();
        }
        return ballMap;
    }

    /**
     * 删除单个小球
     *
     * @param roomId 房间ID
     * @param ballId 小球ID
     */
    public void deleteBall(String roomId, String ballId) {
        Map<String, String> roomBalls = ballCache.get(roomId);
        if (roomBalls != null) {
            roomBalls.remove(ballId);
        }
        log.debug("[RoomService] 删除小球 | roomId={} | ballId={}", roomId, ballId);
    }

    /**
     * 删除房间所有小球
     *
     * @param roomId 房间ID
     */
    public void deleteAllBalls(String roomId) {
        ballCache.remove(roomId);
        log.debug("[RoomService] 删除房间所有小球 | roomId={}", roomId);
    }

    /**
     * 获取房间小球数量
     *
     * @param roomId 房间ID
     * @return 小球数量
     */
    public long getBallCount(String roomId) {
        Map<String, String> roomBalls = ballCache.get(roomId);
        return roomBalls != null ? roomBalls.size() : 0;
    }

    // ========== 分数缓存管理 ==========

    /**
     * 更新用户分数
     *
     * @param roomId       房间ID
     * @param ballIdentity 用户标识
     * @param scoreType    分数类型
     * @param score        分数值
     */
    public void updateScore(String roomId, String ballIdentity, String scoreType, Integer score) {
        scoreCache.computeIfAbsent(roomId, k -> new ConcurrentHashMap<>())
                .computeIfAbsent(ballIdentity, k -> new ConcurrentHashMap<>())
                .put(scoreType, score);
        log.debug("[RoomService] 更新分数 | roomId={} | ballIdentity={} | {}={}",
                roomId, ballIdentity, scoreType, score);
    }

    /**
     * 批量更新用户分数
     *
     * @param roomId       房间ID
     * @param ballIdentity 用户标识
     * @param scores       分数Map (scoreType -> score)
     */
    public void updateScores(String roomId, String ballIdentity, Map<String, Integer> scores) {
        if (scores == null || scores.isEmpty()) {
            return;
        }
        scoreCache.computeIfAbsent(roomId, k -> new ConcurrentHashMap<>())
                .computeIfAbsent(ballIdentity, k -> new ConcurrentHashMap<>())
                .putAll(scores);
        log.debug("[RoomService] 批量更新分数 | roomId={} | ballIdentity={} | scores={}",
                roomId, ballIdentity, scores);
    }

    /**
     * 获取房间所有用户分数
     *
     * @param roomId 房间ID
     * @return 用户分数映射: ballIdentity -> scoreType -> score
     */
    public Map<String, Map<String, Integer>> getRoomScores(String roomId) {
        return scoreCache.get(roomId);
    }

    /**
     * 获取指定用户分数
     *
     * @param roomId       房间ID
     * @param ballIdentity 用户标识
     * @return 分数映射: scoreType -> score
     */
    public Map<String, Integer> getUserScores(String roomId, String ballIdentity) {
        Map<String, Map<String, Integer>> roomScores = scoreCache.get(roomId);
        if (roomScores == null) {
            return null;
        }
        return roomScores.get(ballIdentity);
    }

    /**
     * 清除房间分数缓存
     *
     * @param roomId 房间ID
     */
    public void clearRoomScores(String roomId) {
        scoreCache.remove(roomId);
        log.info("[RoomService] 清除房间分数缓存 | roomId={}", roomId);
    }

}
