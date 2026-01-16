package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/15 10:39
 */
@Data
public class StopBall {

    private String ballIdentity;

    public StopBall(String ballIdentity) {
        this.ballIdentity = ballIdentity;
    }
}
