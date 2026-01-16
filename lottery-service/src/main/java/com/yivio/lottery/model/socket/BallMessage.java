package com.yivio.lottery.model.socket;

import lombok.AllArgsConstructor;
import lombok.Data;

/**
 * 球球消息
 */
@Data
@AllArgsConstructor
public class BallMessage {

    private String ballIdentity;

    private String content;

}
