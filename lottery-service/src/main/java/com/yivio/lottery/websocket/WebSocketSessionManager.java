package com.yivio.lottery.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * WebSocket 会话管理器 - 管理所有类型的会话并提供跨 Handler 消息广播
 */
@Component
public class WebSocketSessionManager {

    private static final Logger log = LoggerFactory.getLogger(WebSocketSessionManager.class);

    private final ObjectMapper objectMapper = new ObjectMapper();

    // Display 会话（全局唯一，不按 bellId 分组）
    private final Set<WebSocketSession> displaySessions = ConcurrentHashMap.newKeySet();

    // Client 会话：bellId -> Map<clientId, WebSocketSession>
    private final Map<String, Map<String, WebSocketSession>> clientSessions = new ConcurrentHashMap<>();

    // ========== Display 会话管理（全局唯一）==========

    public void addDisplaySession(WebSocketSession session) {
        displaySessions.add(session);
        log.info("[SessionManager] Display 加入 | sessionId={} | 当前数量={}",
                session.getId(), displaySessions.size());
    }

    public void removeDisplaySession(WebSocketSession session) {
        displaySessions.remove(session);
        log.info("[SessionManager] Display 离开 | sessionId={} | 剩余数量={}",
                session.getId(), displaySessions.size());
    }

    public int getDisplayCount() {
        return displaySessions.size();
    }

    // ========== Client 会话管理 ==========

    public void addClientSession(String bellId, String clientId, WebSocketSession session) {
        clientSessions.computeIfAbsent(bellId, k -> new ConcurrentHashMap<>()).put(clientId, session);
        log.info("[SessionManager] Client 加入 | bellId={} | clientId={} | 当前数量={}",
                bellId, clientId, clientSessions.get(bellId).size());
    }

    public void removeClientSession(String bellId, String clientId) {
        Map<String, WebSocketSession> sessions = clientSessions.get(bellId);
        if (sessions != null) {
            sessions.remove(clientId);
            log.info("[SessionManager] Client 离开 | bellId={} | clientId={} | 剩余数量={}",
                    bellId, clientId, sessions.size());
        }
    }

    public WebSocketSession getClientSession(String bellId, String clientId) {
        Map<String, WebSocketSession> sessions = clientSessions.get(bellId);
        return sessions != null ? sessions.get(clientId) : null;
    }

    public int getClientCount(String bellId) {
        Map<String, WebSocketSession> sessions = clientSessions.get(bellId);
        return sessions != null ? sessions.size() : 0;
    }

    /**
     * 检查小球是否在线（有活跃的 WebSocket 连接）
     *
     * @param ballId 小球ID（即 ballIdentity）
     * @return true 如果在线
     */
    public boolean isBallOnline(String ballId) {
        Map<String, WebSocketSession> sessions = clientSessions.get(ballId);
        if (sessions == null || sessions.isEmpty()) {
            return false;
        }
        // 检查是否有活跃的连接
        return sessions.values().stream().anyMatch(WebSocketSession::isOpen);
    }

    /**
     * 获取所有在线小球ID
     *
     * @return 在线小球ID集合
     */
    public Set<String> getOnlineBallIds() {
        Set<String> onlineBalls = ConcurrentHashMap.newKeySet();
        for (Map.Entry<String, Map<String, WebSocketSession>> entry : clientSessions.entrySet()) {
            if (entry.getValue() != null && !entry.getValue().isEmpty()) {
                boolean hasOpenSession = entry.getValue().values().stream()
                        .anyMatch(WebSocketSession::isOpen);
                if (hasOpenSession) {
                    onlineBalls.add(entry.getKey());
                }
            }
        }
        return onlineBalls;
    }

    // ========== 广播方法 ==========

    /**
     * 广播到所有 Display（全局广播）
     */
    public void broadcastToDisplays(Object message) {
        if (displaySessions.isEmpty()) {
            return;
        }

        String json = toJson(message);
        if (json == null) return;

        TextMessage textMessage = new TextMessage(json);
        int successCount = 0;
        for (WebSocketSession session : displaySessions) {
            if (sendMessage(session, textMessage)) {
                successCount++;
            }
        }
        log.debug("[SessionManager] 广播到 Display | 成功={}/{}", successCount, displaySessions.size());
    }

    /**
     * 广播 JSON 字符串到所有 Display
     */
    public void broadcastJsonToDisplays(String json) {
        if (displaySessions.isEmpty()) {
            return;
        }

        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : displaySessions) {
            sendMessage(session, textMessage);
        }
    }

    /**
     * 发送消息到指定客户端
     */
    public void sendToClient(String bellId, String clientId, Object message) {
        WebSocketSession session = getClientSession(bellId, clientId);
        if (session == null || !session.isOpen()) {
            return;
        }

        String json = toJson(message);
        if (json == null) return;

        sendMessage(session, new TextMessage(json));
    }

    /**
     * 广播到指定 Bell 的所有 Client
     */
    public void broadcastToClients(String bellId, Object message) {
        Map<String, WebSocketSession> sessions = clientSessions.get(bellId);
        if (sessions == null || sessions.isEmpty()) {
            return;
        }

        String json = toJson(message);
        if (json == null) return;

        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : sessions.values()) {
            sendMessage(session, textMessage);
        }
    }

    // ========== 辅助方法 ==========

    private boolean sendMessage(WebSocketSession session, TextMessage message) {
        try {
            if (session.isOpen()) {
                session.sendMessage(message);
                return true;
            }
        } catch (IOException e) {
            log.error("[SessionManager] 发送消息失败 | sessionId={} | error={}", session.getId(), e.getMessage());
        }
        return false;
    }

    public void sendMessage(WebSocketSession session, Object message) {
        String json = toJson(message);
        if (json != null && session.isOpen()) {
            try {
                session.sendMessage(new TextMessage(json));
            } catch (IOException e) {
                log.error("[SessionManager] 发送消息失败 | sessionId={} | error={}", session.getId(), e.getMessage());
            }
        }
    }

    public String toJson(Object message) {
        try {
            return objectMapper.writeValueAsString(message);
        } catch (Exception e) {
            log.error("[SessionManager] JSON 序列化失败 | error={}", e.getMessage());
            return null;
        }
    }

    public ObjectMapper getObjectMapper() {
        return objectMapper;
    }
}
