package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 14:47
 */
@Data
public class CreateBall {
    /**
     * 球的唯一标识
     */
    private String ballIdentity;

    /**
     * 昵称
     */
    private String nickname;

    /**
     * 颜色
     */
    private String color;

    /**
     * 图片地址
     */
    private String image;

    /**
     * 本地X坐标
     */
    private double localX;

    /**
     * 本地Y坐标
     */
    private double localY;

    /**
     * 分数
     */
    private int score;

}
