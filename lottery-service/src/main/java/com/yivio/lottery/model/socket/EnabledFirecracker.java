package com.yivio.lottery.model.socket;


import lombok.AllArgsConstructor;
import lombok.Data;

/**
 * 启用鞭炮雨参数
 * <p>
 * User: peixinyi
 * Date: 2026/1/14 10:02
 */
@Data
@AllArgsConstructor
public class EnabledFirecracker {

    /**
     * 每次掉落数量
     */
    private Integer count;

    /**
     * 掉落间隔时间
     */
    private Integer intervalTimeMs;

    /**
     * 掉落轮数
     */
    private Integer rounds;

}
