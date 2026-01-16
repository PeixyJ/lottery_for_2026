package com.yivio.lottery.model.socket;

import lombok.Data;

import java.util.List;

/**
 * 场景备份数据
 */
@Data
public class SceneBackup {

    private String room;

    private List<BallInfo> balls;

}
