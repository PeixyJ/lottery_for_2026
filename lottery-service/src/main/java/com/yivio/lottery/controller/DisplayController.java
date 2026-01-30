package com.yivio.lottery.controller;


import com.yivio.lottery.model.socket.*;
import com.yivio.lottery.service.RoomService;
import com.yivio.lottery.websocket.WebSocketSessionManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

import static com.yivio.lottery.model.MessageType.START_FIRECRACKER_RAIN;
import static com.yivio.lottery.model.MessageType.STOP_FIRECRACKER_RAIN;

/**
 * 大屏控制器
 * <p>
 * User: peixinyi
 * Date: 2026/1/14 09:47
 */
@RestController
@RequestMapping("/display")
public class DisplayController {

    private static final Logger log = LoggerFactory.getLogger(DisplayController.class);

    private final WebSocketSessionManager sessionManager;
    private final RoomService roomService;

    public DisplayController(WebSocketSessionManager sessionManager, RoomService roomService) {
        this.sessionManager = sessionManager;
        this.roomService = roomService;
    }

    /**
     * 启动鞭炮雨效果
     *
     * @param count          每次掉落数量
     * @param intervalTimeMs 掉落间隔时间
     * @param rounds         掉落轮数
     */
    @PostMapping("/firecracker/start")
    public void startFirecracker(
            @RequestParam(defaultValue = "5") Integer count,
            @RequestParam(defaultValue = "5000") Integer intervalTimeMs,
            @RequestParam(defaultValue = "10") Integer rounds) {

        EnabledFirecracker enabledFirecracker = new EnabledFirecracker(count, intervalTimeMs, rounds);
        SocketRequest<EnabledFirecracker> request = new SocketRequest<>(START_FIRECRACKER_RAIN.getType(), enabledFirecracker);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 停止鞭炮雨效果
     *
     * @return void
     * @author peixinyi
     * @version 1.0.0
     * @since 10:37 2026/1/14
     */
    @PostMapping("/firecracker/stop")
    public void stopFirecracker() {
        SocketRequest<EnabledFirecracker> request = new SocketRequest<>(STOP_FIRECRACKER_RAIN.getType(), null);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 启动抽奖
     *
     * @param count 抽奖人数
     */
    @PostMapping("/lottery/start")
    public void startLottery(@RequestParam(defaultValue = "1") Integer count) {
        log.info("Starting lottery with count: {}", count);
        SocketRequest<EnableLottery> request = new SocketRequest<>("START_LOTTERY", new EnableLottery(count));
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 重置抽奖
     */
    @PostMapping("/lottery/reset")
    public void resetLottery() {
        SocketRequest<Void> request = new SocketRequest<>("RESET_LOTTERY", null);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 强制重置抽奖
     */
    @PostMapping("/lottery/force-reset")
    public void forceResetLottery() {
        SocketRequest<Void> request = new SocketRequest<>("FORCE_RESET_LOTTERY", null);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 创建球
     */
    @PostMapping("/create-ball")
    public void createBall(@RequestParam(name = "roomId") String roomId,
                           @RequestParam(name = "ballIdentity") String ballIdentity,
                           @RequestParam(name = "nickname") String nickname,
                           @RequestParam(name = "color") String color,
                           @RequestParam(name = "image") String image,
                           @RequestParam(name = "localX") double localX,
                           @RequestParam(name = "localY") double localY) {
        CreateBall createBall = new CreateBall();

        // 从 Redis 获取小球信息（位置和积分），不存在则使用默认值
        Integer score = roomService.getBallScore(roomId, ballIdentity);

        createBall.setBallIdentity(ballIdentity);
        createBall.setNickname(nickname);
        createBall.setColor(color);
        createBall.setImage(image);
        createBall.setLocalX(0);
        createBall.setLocalY(0);
        createBall.setScore(score == null ? 0 : score);

        SocketRequest<CreateBall> request = new SocketRequest<>("CREATE_BALL", createBall);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 删除球
     */
    @PostMapping("/delete-ball")
    public void deleteBall(@RequestParam(name = "ballIdentity") String ballIdentity) {
        SocketRequest<DeleteBall> request = new SocketRequest<>("DELETE_BALL", new DeleteBall(ballIdentity));
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 跳动小球
     */
    @PostMapping("/jump-ball")
    public void jumpBall(@RequestParam(name = "ballIdentity") String ballIdentity) {
        SocketRequest<JumpBall> request = new SocketRequest<>("JUMP_BALL", new JumpBall(ballIdentity));
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 抖动小球
     */
    @PostMapping("/jitter-ball")
    public void jitterBall(@RequestParam(name = "ballIdentity") String ballIdentity) {
        SocketRequest<JitterBall> request = new SocketRequest<>("JITTER_BALL", new JitterBall(ballIdentity));
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 移动小球
     *
     * @param ballIdentity
     * @param x
     * @param y
     */
    @PostMapping("/move-ball")
    public void moveBall(@RequestParam(name = "ballIdentity") String ballIdentity,
                         @RequestParam(name = "x", defaultValue = "0", required = false) Double x,
                         @RequestParam(name = "y", defaultValue = "0", required = false) Double y) {
        MoveBall moveBall = new MoveBall(ballIdentity, x, y);
        SocketRequest<MoveBall> request = new SocketRequest<>("MOVE_BALL", moveBall);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 小球放烟花
     *
     * @param ballIdentity
     * @return void
     * @author peixinyi
     * @version 1.0.0
     * @since 17:38 2026/1/14
     */
    @PostMapping("/firework-ball")
    public void ballFirework(@RequestParam(name = "ballIdentity") String ballIdentity) {
        BallFirework ballFirework = new BallFirework(ballIdentity);
        SocketRequest<BallFirework> request = new SocketRequest<>("FIREWORK_BALL", ballFirework);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 发送消息
     *
     * @param ballIdentity
     * @return void
     * @author peixinyi
     * @version 1.0.0
     * @since 20:53 2026/1/14
     */
    @PostMapping("/message-ball")
    public void ballMessage(@RequestParam(name = "ballIdentity") String ballIdentity, @RequestParam(name = "message") String message) {
        BallMessage ballMessage = new BallMessage(ballIdentity, message);
        SocketRequest<BallMessage> request = new SocketRequest<>("MESSAGE_BALL", ballMessage);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 获取场景备份（仅返回在线小球）
     *
     * @param roomId 房间ID
     * @return 场景备份JSON数据（仅包含在线小球），不存在则返回null
     */
    @GetMapping("/scene/{roomId}")
    public String getSceneBackup(@PathVariable String roomId) {
        return roomService.getRoomSceneWithOnlineBalls(roomId);
    }


    /**
     * 财神来了
     *
     * @param imageSrc
     * @return void
     * @author peixinyi
     * @version 1.0.0
     * @since 14:06 2026/1/15
     */
    @PostMapping("/caisheng")
    public void caishengCome(@RequestParam("imageSrc") String imageSrc) {
        SocketRequest<String> request = new SocketRequest<>("FLYING_PHOTO", imageSrc);
        sessionManager.broadcastToDisplays(request);
    }

    /**
     * 获取房间所有用户的分数缓存
     *
     * @param roomId 房间ID
     * @return 用户分数映射: ballIdentity -> scoreType -> score
     */
    @GetMapping("/scores/{roomId}")
    public Map<String, Map<String, Integer>> getRoomScores(@PathVariable String roomId) {
        return roomService.getRoomScores(roomId);
    }

    /**
     * 获取指定用户的分数缓存
     *
     * @param roomId       房间ID
     * @param ballIdentity 用户标识
     * @return 分数映射: scoreType -> score
     */
    @GetMapping("/scores/{roomId}/{ballIdentity}")
    public Map<String, Integer> getUserScores(@PathVariable String roomId,
                                              @PathVariable String ballIdentity) {
        return roomService.getUserScores(roomId, ballIdentity);
    }

    /**
     * 清除房间分数缓存
     *
     * @param roomId 房间ID
     */
    @DeleteMapping("/scores/{roomId}")
    public void clearRoomScores(@PathVariable String roomId) {
        roomService.clearRoomScores(roomId);
    }

    /**
     * 开始大决战
     *
     * @param duration 持续时间（毫秒）
     */
    @PostMapping("/battle/start")
    public void startBattle(@RequestParam(defaultValue = "300000") Long duration) {
        SocketRequest<Map<String, Long>> request = new SocketRequest<>("START_BATTLE", Map.of("duration", duration));
        sessionManager.broadcastToDisplays(request);
        log.info("开始大决战 | duration={}", duration);
    }

    /**
     * 停止大决战
     */
    @PostMapping("/battle/stop")
    public void stopBattle() {
        SocketRequest<Void> request = new SocketRequest<>("STOP_BATTLE", null);
        sessionManager.broadcastToDisplays(request);
        log.info("停止大决战");
    }

    /**
     * 展示图片
     *
     * @param imageId 图片编号
     */
    @PostMapping("/image/show")
    public void showImage(@RequestParam("imageId") String imageId) {
        SocketRequest<Map<String, String>> request = new SocketRequest<>("SHOW_IMAGE", Map.of("imageId", imageId));
        sessionManager.broadcastToDisplays(request);
        log.info("展示图片 | imageId={}", imageId);
    }

    /**
     * 关闭展示图片
     */
    @PostMapping("/image/hide")
    public void hideImage() {
        SocketRequest<Void> request = new SocketRequest<>("HIDE_IMAGE", null);
        sessionManager.broadcastToDisplays(request);
        log.info("关闭展示图片");
    }

    /**
     * 展示二维码
     *
     * @param content 二维码内容（如用户加入房间的URL）
     */
    @PostMapping("/qrcode/show")
    public void showQrcode(@RequestParam("content") String content) {
        SocketRequest<Map<String, String>> request = new SocketRequest<>("SHOW_QRCODE", Map.of("content", content));
        sessionManager.broadcastToDisplays(request);
        log.info("展示二维码 | content={}", content);
    }

    /**
     * 隐藏二维码
     */
    @PostMapping("/qrcode/hide")
    public void hideQrcode() {
        SocketRequest<Void> request = new SocketRequest<>("HIDE_QRCODE", null);
        sessionManager.broadcastToDisplays(request);
        log.info("隐藏二维码");
    }

}
