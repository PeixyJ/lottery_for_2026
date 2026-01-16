package com.yivio.lottery.model.socket;

/**
 * WebSocket 消息类型枚举
 */
public enum MessageType {

    CREATE_BALL("CREATE_BALL"),
    DELETE_BALL("DELETE_BALL"),
    MOVE_BALL("MOVE_BALL"),
    STOP_BALL("STOP_BALL"),
    JUMP_BALL("JUMP_BALL"),
    JITTER_BALL("JITTER_BALL"),
    FIREWORK_BALL("FIREWORK_BALL"),
    MESSAGE_BALL("MESSAGE_BALL"),
    SCENE_BACKUP("SCENE_BACKUP"),
    SCENE_INIT("SCENE_INIT"),
    SYNC_BACKUP("SYNC_BACKUP"),
    GET_SCORE("GET_SCORE");

    private final String value;

    MessageType(String value) {
        this.value = value;
    }

    public String getValue() {
        return value;
    }

    public static MessageType fromValue(String value) {
        for (MessageType type : values()) {
            if (type.value.equals(value)) {
                return type;
            }
        }
        return null;
    }
}
