package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 16:57
 */
@Data
public class JumpBall {


    private String ballIdentity;

    public JumpBall(String ballIdentity) {
        this.ballIdentity = ballIdentity;
    }
}
