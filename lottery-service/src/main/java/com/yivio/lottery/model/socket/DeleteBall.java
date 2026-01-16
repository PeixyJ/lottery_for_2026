package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 15:01
 */
@Data
public class DeleteBall {

    /**
     * 球的唯一标识
     */
    private String ballIdentity;

    public DeleteBall(String ballIdentity) {
        this.ballIdentity = ballIdentity;
    }
}
