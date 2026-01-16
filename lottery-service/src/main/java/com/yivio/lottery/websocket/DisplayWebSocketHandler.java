package com.yivio.lottery.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yivio.lottery.model.socket.MessageType;
import com.yivio.lottery.model.socket.SocketRequest;
import com.yivio.lottery.service.RoomService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.net.URI;
import java.util.HashMap;
import java.util.Map;

/**
 * 大屏端 WebSocket 处理器
 * 连接地址: ws://host:port/display?roomId=xxx
 */
@Component
public class DisplayWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(DisplayWebSocketHandler.class);
    private static final String ROOM = "room";
    private static final String UPDATE_SCORE = "UPDATE_SCORE";

    private final WebSocketSessionManager sessionManager;
    private final RoomService roomService;
    private final ObjectMapper objectMapper;

    public DisplayWebSocketHandler(WebSocketSessionManager sessionManager, RoomService roomService) {
        this.sessionManager = sessionManager;
        this.roomService = roomService;
        this.objectMapper = sessionManager.getObjectMapper();
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        sessionManager.addDisplaySession(session);

        // 解析 roomId 参数
        URI uri = session.getUri();
        if (uri != null) {
            Map<String, String> params = UriComponentsBuilder.fromUri(uri).build()
                    .getQueryParams().toSingleValueMap();
            String roomId = params.get(ROOM);

            // 如果有 roomId，检查并发送备份数据
            if (roomId != null && !roomId.isBlank()) {
                sendSceneInit(session, roomId);
            }
        }

        log.info("[Display] 连接成功 | sessionId={}", session.getId());
    }

    /**
     * 发送场景初始化数据
     */
    private void sendSceneInit(WebSocketSession session, String roomId) {
        String sceneJson = roomService.getRoomSceneWithOnlineBalls(roomId);
        if (sceneJson == null) {
            log.debug("[Display] 房间场景不存在 | roomId={}", roomId);
            return;
        }

        try {
            JsonNode sceneNode = objectMapper.readTree(sceneJson);
            SocketRequest<JsonNode> response = new SocketRequest<>(MessageType.SCENE_INIT.getValue(), sceneNode);
            String responseJson = objectMapper.writeValueAsString(response);
            session.sendMessage(new TextMessage(responseJson));
            log.info("[Display] 发送场景初始化 | roomId={}", roomId);
        } catch (IOException e) {
            log.error("[Display] 发送场景初始化失败 | roomId={} | error={}", roomId, e.getMessage());
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String payload = message.getPayload();
        log.info("[Display] 收到消息 | sessionId={} | payload={}", session.getId(), payload);
        try {
            JsonNode root = objectMapper.readTree(payload);
            String type = root.path("type").asText();

            if (UPDATE_SCORE.equals(type)) {
                handleUpdateScore(root);
            }
        } catch (Exception e) {
            log.error("[Display] 解析消息失败 | payload={} | error={}", payload, e.getMessage());
        }
    }

    /**
     * 处理 UPDATE_SCORE 消息，将分数缓存到 RoomService
     */
    private void handleUpdateScore(JsonNode root) {
        JsonNode data = root.path("data");
        String ballIdentity = data.path("ballIdentity").asText(null);
        String roomId = data.path("roomId").asText(null);

        if (roomId == null || roomId.isBlank()) {
            log.warn("[Display] UPDATE_SCORE 失败，roomId 为空");
            return;
        }
        if (ballIdentity == null || ballIdentity.isBlank()) {
            log.warn("[Display] UPDATE_SCORE 失败，ballIdentity 为空 | roomId={}", roomId);
            return;
        }

        // 收集所有分数类型
        Map<String, Integer> scores = new HashMap<>();
        data.fields().forEachRemaining(entry -> {
            String key = entry.getKey();
            if (!"ballIdentity".equals(key) && !"roomId".equals(key)) {
                JsonNode valueNode = entry.getValue();
                if (valueNode.isNumber()) {
                    scores.put(key, valueNode.asInt());
                }
            }
        });

        // 批量更新到 RoomService
        roomService.updateScores(roomId, ballIdentity, scores);

        log.debug("[Display] UPDATE_SCORE 成功 | roomId={} | ballIdentity={} | scores={}",
                roomId, ballIdentity, scores);
    }


    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        sessionManager.removeDisplaySession(session);
        log.info("[Display] 连接关闭 | sessionId={} | status={}", session.getId(), status);
    }

}
