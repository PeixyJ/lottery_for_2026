package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 21:00
 */
@Data
public class MessageBall {

    /**
     * 球的唯一标识
     */
    private String ballIdentity;

    /**
     * 球的消息
     */
    private String message;

    public MessageBall(String ballIdentity, String message) {
        this.ballIdentity = ballIdentity;
        this.message = message;
    }
}
