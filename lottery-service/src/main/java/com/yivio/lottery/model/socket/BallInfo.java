package com.yivio.lottery.model.socket;

import lombok.Data;

import java.util.List;

/**
 * 球球信息
 */
@Data
public class BallInfo {

    private String id;

    private String name;

    private String color;

    private List<Double> position;

    private Integer score;

}
