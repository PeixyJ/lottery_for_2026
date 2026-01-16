package com.yivio.lottery.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yivio.lottery.model.socket.*;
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
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * 客户端 WebSocket 处理器
 * 连接地址: ws://host:port/client?bellId=xxx&clientId=yyy
 */
@Component
public class UserWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(UserWebSocketHandler.class);
    private static final String BALL_IDENTITY = "ballIdentity";
    private static final String NICKNAME = "nickname";
    private static final String COLOR = "color";
    private static final String IMAGE = "image";
    private static final String ROOM_ID = "roomId";

    private final WebSocketSessionManager sessionManager;
    private final RoomService roomService;
    private final ObjectMapper objectMapper;

    public UserWebSocketHandler(WebSocketSessionManager sessionManager, RoomService roomService) {
        this.sessionManager = sessionManager;
        this.roomService = roomService;
        this.objectMapper = sessionManager.getObjectMapper();
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        URI uri = session.getUri();
        if (uri == null) {
            log.warn("[Client] 无法获取连接 URI，关闭连接");
            session.close(CloseStatus.BAD_DATA);
            return;
        }

        Map<String, String> params = UriComponentsBuilder.fromUri(uri).build()
                .getQueryParams().toSingleValueMap();

        String ballIdentity = params.get(BALL_IDENTITY);
        String nickname = params.get(NICKNAME);
        // URL 解码 nickname（处理中文编码如 %E8%A3%B4%E6%AC%A3%E5%A5%951）
        if (nickname != null) {
            nickname = URLDecoder.decode(nickname, StandardCharsets.UTF_8);
        }
        String color = params.get(COLOR);
        String images = params.get(IMAGE);
        String roomId = params.get(ROOM_ID);

        if (ballIdentity == null || ballIdentity.isBlank() || nickname == null || nickname.isBlank()) {
            log.warn("[Client] 缺少必要参数 bellId 或 clientId，关闭连接 | uri={}", uri);
            session.close(CloseStatus.BAD_DATA);
            return;
        }

        // 存储到 session attributes 中，以便断开时使用
        session.getAttributes().put(BALL_IDENTITY, ballIdentity);
        session.getAttributes().put(NICKNAME, nickname);

        sessionManager.addClientSession(ballIdentity, nickname, session);

        // 如果携带 roomId，发送房间初始化信息
        if (roomId != null && !roomId.isBlank()) {
            sendSceneInit(session, roomId);
        }

        // 需要创建 Ball
        CreateBall createBall = new CreateBall();

        // 从 Redis 获取小球信息（位置和积分），不存在则使用默认值
        double localX = 0.0;
        double localY = 0.0;
        Integer score = 0;

        if (roomId != null && !roomId.isBlank()) {
            score = roomService.getBallScore(roomId, ballIdentity);
        }

        createBall.setBallIdentity(ballIdentity);
        createBall.setNickname(nickname);
        createBall.setColor(color);
        createBall.setImage(images);
        createBall.setLocalX(localX);
        createBall.setLocalY(localY);
        createBall.setScore(score);

        SocketRequest<CreateBall> request = new SocketRequest<>(MessageType.CREATE_BALL.getValue(), createBall);
        sessionManager.broadcastToDisplays(request);
        log.info("[Client] 连接成功 | ballIdentity={} | nickname={} | roomId={} | sessionId={}",
                ballIdentity, nickname, roomId, session.getId());
    }

    /**
     * 发送房间场景初始化信息
     */
    private void sendSceneInit(WebSocketSession session, String roomId) {
        String sceneJson = roomService.getRoomSceneWithOnlineBalls(roomId);
        if (sceneJson == null) {
            log.debug("[Client] 房间场景不存在 | roomId={}", roomId);
            return;
        }

        try {
            // 解析场景数据并构建 SCENE_INIT 消息
            JsonNode sceneNode = objectMapper.readTree(sceneJson);
            SocketRequest<JsonNode> initRequest = new SocketRequest<>(MessageType.SCENE_INIT.getValue(), sceneNode);
            String initJson = objectMapper.writeValueAsString(initRequest);
            session.sendMessage(new TextMessage(initJson));
            log.info("[Client] 发送房间初始化信息 | roomId={}", roomId);
        } catch (IOException e) {
            log.error("[Client] 发送房间初始化信息失败 | roomId={} | error={}", roomId, e.getMessage());
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String ballIdentity = (String) session.getAttributes().get(BALL_IDENTITY);
        if (ballIdentity == null) {
            log.warn("[Client] 收到消息但 ballIdentity 为空");
            return;
        }

        String payload = message.getPayload();
        try {
            JsonNode rootNode = objectMapper.readTree(payload);
            String typeStr = rootNode.path("type").asText();
            MessageType type = MessageType.fromValue(typeStr);
            JsonNode data = rootNode.path("payload");

            if (type == null) {
                log.warn("[Client] 未知消息类型 | type={}", typeStr);
                return;
            }

            switch (type) {
                case MOVE_BALL -> handleMove(ballIdentity, data);
                case STOP_BALL -> handleStop(ballIdentity);
                case JUMP_BALL -> handleJump(ballIdentity);
                case JITTER_BALL -> handleJitter(ballIdentity);
                case FIREWORK_BALL -> handleFirework(ballIdentity);
                case MESSAGE_BALL -> handleMessage(ballIdentity, data);
                case GET_SCORE -> handleGetScore(session, ballIdentity, data);
                default -> log.warn("[Client] 未处理的消息类型 | type={}", type);
            }
        } catch (Exception e) {
            log.error("[Client] 解析消息失败 | payload={} | error={}", payload, e.getMessage());
        }
    }

    private void handleStop(String ballIdentity) {
        StopBall stopBall = new StopBall(ballIdentity);
        SocketRequest<StopBall> request = new SocketRequest<>(MessageType.STOP_BALL.getValue(), stopBall);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 停止 | ballIdentity={}", ballIdentity);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String ballIdentity = (String) session.getAttributes().get(BALL_IDENTITY);
        String nickname = (String) session.getAttributes().get(NICKNAME);

        if (ballIdentity != null && nickname != null) {
            sessionManager.removeClientSession(ballIdentity, nickname);
            log.info("[Client] 连接关闭 | bellId={} | clientId={} | sessionId={} | status={}",
                    ballIdentity, nickname, session.getId(), status);
        }
        DeleteBall deleteBall = new DeleteBall(ballIdentity);
        SocketRequest<DeleteBall> request = new SocketRequest<>(MessageType.DELETE_BALL.getValue(), deleteBall);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 处理移动消息
     */
    private void handleMove(String ballIdentity, JsonNode data) {
        Double x = data.path("x").asDouble();
        Double z = data.path("z").asDouble();
        MoveBall moveBall = new MoveBall(ballIdentity, x, z);
        SocketRequest<MoveBall> request = new SocketRequest<>(MessageType.MOVE_BALL.getValue(), moveBall);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 移动 | ballIdentity={} | x={} | z={}", ballIdentity, x, z);
    }

    /**
     * 处理跳动消息
     */
    private void handleJump(String ballIdentity) {
        JumpBall jumpBall = new JumpBall(ballIdentity);
        SocketRequest<JumpBall> request = new SocketRequest<>(MessageType.JUMP_BALL.getValue(), jumpBall);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 跳动 | ballIdentity={}", ballIdentity);
    }

    /**
     * 处理抖动消息
     */
    private void handleJitter(String ballIdentity) {
        JitterBall jitterBall = new JitterBall(ballIdentity);
        SocketRequest<JitterBall> request = new SocketRequest<>(MessageType.JITTER_BALL.getValue(), jitterBall);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 抖动 | ballIdentity={}", ballIdentity);
    }

    /**
     * 处理烟花消息
     */
    private void handleFirework(String ballIdentity) {
        BallFirework ballFirework = new BallFirework(ballIdentity);
        SocketRequest<BallFirework> request = new SocketRequest<>(MessageType.FIREWORK_BALL.getValue(), ballFirework);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 烟花 | ballIdentity={}", ballIdentity);
    }

    /**
     * 处理文字消息
     */
    private void handleMessage(String ballIdentity, JsonNode data) {
        String content = data.path("content").asText();
        BallMessage ballMessage = new BallMessage(ballIdentity, content);
        SocketRequest<BallMessage> request = new SocketRequest<>(MessageType.MESSAGE_BALL.getValue(), ballMessage);
        sessionManager.broadcastToDisplays(request);
        log.debug("[Client] 消息 | ballIdentity={} | content={}", ballIdentity, content);
    }

    /**
     * 处理获取积分请求
     */
    private void handleGetScore(WebSocketSession session, String ballIdentity, JsonNode data) {
        String roomId = data.path("roomId").asText(null);
        if (roomId == null || roomId.isBlank()) {
            log.warn("[Client] GET_SCORE 失败，roomId 为空 | ballIdentity={}", ballIdentity);
            return;
        }

        // 获取用户分数
        Map<String, Integer> scores = roomService.getUserScores(roomId, ballIdentity);

        // 构建响应
        SocketRequest<Map<String, Integer>> response = new SocketRequest<>(MessageType.GET_SCORE.getValue(), scores);
        try {
            String responseJson = objectMapper.writeValueAsString(response);
            session.sendMessage(new TextMessage(responseJson));
            log.debug("[Client] GET_SCORE 成功 | ballIdentity={} | roomId={} | scores={}",
                    ballIdentity, roomId, scores);
        } catch (IOException e) {
            log.error("[Client] GET_SCORE 发送失败 | ballIdentity={} | error={}", ballIdentity, e.getMessage());
        }
    }
}
