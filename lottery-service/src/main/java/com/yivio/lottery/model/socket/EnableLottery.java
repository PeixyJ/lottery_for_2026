package com.yivio.lottery.model.socket;


import lombok.Data;

/**
 *
 *
 * User: peixinyi
 * Date: 2026/1/14 10:53
 */
@Data
public class EnableLottery {

    /**
     * 抽奖数量
     */
    int count;

    public EnableLottery(int count) {
        this.count = count;
    }
}
