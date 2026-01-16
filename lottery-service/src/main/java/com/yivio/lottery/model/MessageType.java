package com.yivio.lottery.model;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 10:07
 */
@Getter
@AllArgsConstructor
public enum MessageType {

    /**
     * 开始鞭炮雨
     */
    START_FIRECRACKER_RAIN("START_FIRECRACKER_RAIN"),
    /**
     * 停止鞭炮雨
     */
    STOP_FIRECRACKER_RAIN("STOP_FIRECRACKER_RAIN"),

    /**
     * 开始抽奖
     */
    START_LOTTERY("START_LOTTERY"),

    /**
     * 重置抽奖
     */
    RESET_LOTTERY("RESET_LOTTERY"),

    /**
     * 强制重置抽奖
     */
    FORCE_RESET_LOTTERY("FORCE_RESET_LOTTERY"),

    CREATE_BALL("CREATE_BALL"),
    DELETE_BALL("DELETE_BALL"),
    JUMP_BALL("JUMP_BALL"),
    JITTER_BALL("JITTER_BALL"),
    FIREWORK_BALL("FIREWORK_BALL")
    ;

    private final String type;

}
