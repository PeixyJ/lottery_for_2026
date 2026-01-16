package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 16:27
 */
@Data
public class MoveBall {

    String ballIdentity;

    Double x;

    Double z;

    public MoveBall(String ballIdentity, Double x, Double z) {
        this.ballIdentity = ballIdentity;
        this.x = x;
        this.z = z;
    }

}
