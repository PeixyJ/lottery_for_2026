package com.yivio.lottery.model.socket;


import lombok.AllArgsConstructor;
import lombok.Data;

/**
 * Socket 请求模型
 * <p>
 * User: peixinyi
 * Date: 2026/1/14 10:02
 */
@Data
public class SocketRequest<T> {

    /**
     * 消息类型
     */
    private String type;

    /**
     * 消息内容
     */
    private T payload;

    /**
     * 时间戳
     */
    private Long timestamp;


    public SocketRequest(String type, T payload) {
        this.type = type;
        this.payload = payload;
        this.timestamp = System.currentTimeMillis();
    }

}
