import Phaser from 'phaser';
import socketManager from '../managers/SocketManager.js';
import QRCode from 'qrcode';

const CONFIG = {
    PLAYER_INITIAL_SIZE: 40,
    PLAYER_SPEED: 300,
    FIRECRACKER_SIZE: 40,
    FIRECRACKER_SPAWN_RATE: 200,
    MAX_FIRECRACKERS: 50,
    GOLD_SIZE: 32,
    GOLD_COUNT: 10,
    FRICTION: 0.95,
    SOCKET_URL: 'ws://lottery-server.eternalcloud.cn/display'
};

export default class MainScene extends Phaser.Scene {
    constructor() {
        super({ key: 'MainScene' });
        this.allBalls = new Map(); // 所有小球 ballIdentity -> ball
        this.controlledBalls = new Map(); // 被控制的小球 odId -> ballName
        this.ballVelocities = new Map(); // 小球速度 ballIdentity -> {vx, vy}
        this.wonBallIds = new Set(); // 已中奖的小球ID（独立存储，不随小球删除而丢失）
        this.firecrackers = [];
        this.golds = [];
        this.danmus = [];
        this.particles = [];
        this.firecrackerEnabled = false;
        this.lastFirecrackerSpawn = 0;
        this.isLottery = false;
        this.isShaking = false;
        this.shakeTime = 0;
        this.isConnected = false;
        this.celebrationElements = []; // 庆祝页面元素

        // 大决战模式相关
        this.gameMode = 'normal'; // 'normal' | 'battle'
        this.battleStartTime = 0; // 大决战开始时间
        this.battleDuration = 5 * 60 * 1000; // 5分钟
        this.battleBoundary = null; // 边界图形
        this.battleBoundaryRadius = 0; // 当前边界半径
        this.initialBoundaryRadius = 0; // 初始边界半径
        this.minBoundaryRadius = 150; // 最小边界半径
        this.timerText = null; // 计时器文本
        this.lotteryMusic = null; // 抽奖背景音乐
        this.centerImageDisplay = null; // 当前显示的居中图片
        this.qrcodeDisplay = null; // 二维码显示对象
    }

    preload() {
        // 加载背景图片
        this.load.image('background', '/images/bg.png');
        // 加载鞭炮和金币图片
        this.load.image('firecracker', '/images/b.png');
        this.load.image('gold', '/images/j.png');
        // 加载抽奖背景音乐
        this.load.audio('lotteryMusic', '/lotterydraw.wav');
        // 加载二维码图片
        this.load.image('qrcode', '/images/QRCODE.png');
    }

    create() {
        // 扩展物理世界边界，允许碰撞体部分超出屏幕
        // 但小球中心会被手动限制在屏幕内（见 checkBallsBounds 方法）
        const maxBallRadius = CONFIG.PLAYER_INITIAL_SIZE * 2.5;
        this.physics.world.setBounds(
            -maxBallRadius,
            -maxBallRadius,
            this.scale.width + maxBallRadius * 2,
            this.scale.height + maxBallRadius * 2
        );

        // 监听窗口大小变化，同步更新物理世界边界
        this.scale.on('resize', (gameSize) => {
            const maxRadius = CONFIG.PLAYER_INITIAL_SIZE * 2.5;
            this.physics.world.setBounds(
                -maxRadius,
                -maxRadius,
                gameSize.width + maxRadius * 2,
                gameSize.height + maxRadius * 2
            );
        });

        // 添加背景图片
        const bg = this.add.image(this.scale.width / 2, this.scale.height / 2, 'background');
        bg.setDisplaySize(this.scale.width, this.scale.height);
        bg.setDepth(-1); // 确保在最底层

        // Create firework graphics (reused)
        this.fireworkGraphics = this.add.graphics();
        this.fireworkGraphics.setDepth(100);

        // Setup UI event listeners
        this.setupUIListeners();

        // Update leaderboard
        this.updateLeaderboard();

        // Initialize socket connection
        this.initSocket();

        // 解锁音频（浏览器需要用户交互后才能播放音频）
        this.input.once('pointerdown', () => {
            if (this.sound.locked) {
                this.sound.unlock();
            }
        });

        // 加载 CSV 名单并创建小球
        this.loadPlayersFromCSV();
    }

    // ========== CSV 加载方法 ==========

    async loadPlayersFromCSV() {
        try {
            const response = await fetch('/players.csv');
            if (!response.ok) {
                console.warn('[Display] Failed to load players.csv:', response.status);
                return;
            }

            const csvText = await response.text();
            const lines = csvText.trim().split('\n');

            // 跳过标题行
            for (let i = 1; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;

                // 解析 CSV 行（名称,编码,能否中奖）
                const parts = line.split(',').map(s => s.trim());
                const [name, code, canWinFlag] = parts;
                if (!name || !code) continue;

                // 解析能否中奖标志（默认为 Y）
                const canWin = canWinFlag !== 'N';

                // 随机颜色
                const colors = ['red', 'green', 'blue', 'yellow', 'pink', 'cyan', 'orange', 'purple'];
                const randomColor = colors[Math.floor(Math.random() * colors.length)];

                // 创建小球
                this.createBall({
                    ballIdentity: code,
                    nickname: name,
                    color: randomColor,
                    localX: 0,  // 0 表示随机位置
                    localY: 0,
                    score: 0,
                    canWin: canWin
                });
            }

            console.log(`[Display] Loaded ${lines.length - 1} players from CSV`);
        } catch (error) {
            console.error('[Display] Error loading players.csv:', error);
        }
    }

    // ========== Socket Methods ==========

    initSocket() {
        // Setup socket event handlers
        this.setupSocketListeners();

        // Update status to connecting
        this.updateConnectionStatus('connecting');

        // Try to connect
        socketManager.connect(CONFIG.SOCKET_URL)
            .then(() => {
                console.log('[Display] Socket connected');
                this.isConnected = true;
                // Status will be updated by the 'connected' event
            })
            .catch((err) => {
                console.log('[Display] Socket connection failed, running in offline mode:', err);
                this.isConnected = false;
                this.updateConnectionStatus('disconnected');
            });
    }

    setupSocketListeners() {
        // 连接状态
        socketManager.on('connected', () => {
            this.isConnected = true;
            this.updateConnectionStatus('connected');
            console.log('[Display] Connected to server');
        });

        socketManager.on('disconnected', () => {
            this.isConnected = false;
            this.updateConnectionStatus('disconnected');
            console.log('[Display] Disconnected from server');
        });

        // 客户端绑定小球
        socketManager.on('bindBall', (data) => {
            // data: { odId, ballName }
            this.bindClientToBall(data.odId, data.ballName);
        });

        // 客户端解绑小球
        socketManager.on('unbindBall', (data) => {
            // data: { odId }
            this.unbindClient(data.odId);
        });

        // 接收摇杆控制指令
        socketManager.on('joystick', (data) => {
            // data: { odId, direction: {x, y} } 或 { odId, vx, vy }
            this.handleJoystickInput(data);
        });

        // 接收弹幕
        socketManager.on('danmu', (data) => {
            // data: { odId, text }
            this.handleRemoteDanmu(data);
        });

        // 接收烟花指令
        socketManager.on('firework', (data) => {
            // data: { odId }
            this.handleRemoteFirework(data);
        });

        // 接收抖动指令
        socketManager.on('shake', () => {
            this.startShake();
        });

        // 接收抽奖指令
        socketManager.on('lottery', (data) => {
            // data: { count }
            if (data.count) {
                this.startLottery(data.count);
            }
        });

        // 接收重置抽奖指令
        socketManager.on('resetLottery', () => {
            this.resetLottery();
        });

        // 接收鞭炮雨开关
        socketManager.on('firecrackerToggle', (data) => {
            this.firecrackerEnabled = data.enabled;
            const switchEl = document.getElementById('firecrackerSwitch');
            if (switchEl) switchEl.checked = data.enabled;
        });

        // 接收红包生成指令
        socketManager.on('spawnGolds', () => {
            this.spawnGolds();
        });

        // 移动小球
        socketManager.on('MOVE_BALL', (data) => {
            // data: { ballIdentity, x, z }
            this.moveBall(data);
        });

        // 停止小球
        socketManager.on('STOP_BALL', (data) => {
            // data: { ballIdentity }
            this.stopBall(data.ballIdentity);
        });

        // 小球跳跃
        socketManager.on('JUMP_BALL', (data) => {
            // data: { ballIdentity }
            this.jumpBall(data.ballIdentity);
        });

        // 小球抖动
        socketManager.on('JITTER_BALL', (data) => {
            // data: { ballIdentity }
            this.jitterBall(data.ballIdentity);
        });

        // 小球放烟花
        socketManager.on('FIREWORK_BALL', (data) => {
            // data: { ballIdentity }
            this.fireworkBall(data.ballIdentity);
        });

        // 小球发送消息
        socketManager.on('MESSAGE_BALL', (data) => {
            // data: { ballIdentity, content }
            this.messageBall(data.ballIdentity, data.content);
        });

        // 开始鞭炮雨
        socketManager.on('START_FIRECRACKER_RAIN', (data) => {
            // data: { count, intervalTimeMs, rounds }
            this.startFirecrackerRain(data);
        });

        // 照片飞入
        socketManager.on('FLYING_PHOTO', (data) => {
            // data: 图片路径 (string)
            this.flyingPhoto(data);
        });

        // 开始抽奖
        socketManager.on('START_LOTTERY', (data) => {
            // data: { count }
            this.startLottery(data.count || 1);
        });

        // 重置抽奖（只关闭领取红包页面，不重置中奖状态）
        socketManager.on('RESET_LOTTERY', () => {
            this.closeCelebration();
        });

        // 开始大决战模式
        socketManager.on('START_BATTLE', (data) => {
            console.log('[Display] Received START_BATTLE:', data);
            const duration = data?.duration || 5 * 60 * 1000; // 默认5分钟
            this.startBattleMode(duration);
        });

        // 停止大决战模式
        socketManager.on('STOP_BATTLE', () => {
            this.stopBattleMode();
        });

        // 显示图片
        socketManager.on('SHOW_IMAGE', (data) => {
            // data: { imageId }
            const imageId = data?.imageId || '1';
            this.showCenterImage(imageId);
        });

        // 隐藏图片
        socketManager.on('HIDE_IMAGE', () => {
            this.hideCenterImage();
        });

        // 显示二维码
        socketManager.on('SHOW_QRCODE', () => {
            this.showQRCode();
        });

        // 隐藏二维码
        socketManager.on('HIDE_QRCODE', () => {
            this.hideQRCode();
        });
    }

    // 绑定客户端到小球
    bindClientToBall(odId, ballName) {
        const ball = this.allBalls.get(ballName);
        if (!ball) {
            console.warn(`[Display] Ball not found: ${ballName}`);
            return;
        }

        this.controlledBalls.set(odId, ballName);
        this.ballVelocities.set(ballName, { vx: 0, vy: 0 });
        console.log(`[Display] Client ${odId} bound to ball ${ballName}`);
    }

    // 解绑客户端
    unbindClient(odId) {
        const ballName = this.controlledBalls.get(odId);
        if (ballName) {
            this.ballVelocities.set(ballName, { vx: 0, vy: 0 });
            this.controlledBalls.delete(odId);
            console.log(`[Display] Client ${odId} unbound`);
        }
    }

    // 处理摇杆输入
    handleJoystickInput(data) {
        const { odId, vx, vy, direction } = data;
        const ballName = this.controlledBalls.get(odId);

        if (!ballName) {
            console.warn(`[Display] No ball bound for client: ${odId}`);
            return;
        }

        const ball = this.allBalls.get(ballName);
        const speedMultiplier = ball?.ballData?.speedMultiplier || 1;

        // 支持两种格式: { vx, vy } 或 { direction: { x, y } }
        let velocityX = vx ?? (direction?.x ?? 0);
        let velocityY = vy ?? (direction?.y ?? 0);

        // 归一化并应用速度（考虑速度乘数）
        const length = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
        if (length > 0) {
            const speed = CONFIG.PLAYER_SPEED * speedMultiplier;
            velocityX = (velocityX / length) * speed;
            velocityY = (velocityY / length) * speed;
        }

        this.ballVelocities.set(ballName, { vx: velocityX, vy: velocityY });
    }

    // 处理远程弹幕
    handleRemoteDanmu(data) {
        const { odId, text } = data;
        const ballName = this.controlledBalls.get(odId);
        const ball = ballName ? this.allBalls.get(ballName) : null;

        if (!ball || !text) return;

        const color = Phaser.Display.Color.HSLToColor(Math.random(), 0.8, 0.6).rgba;
        const danmu = this.add.container(ball.x, ball.y - ball.ballData.radius - 30);

        const bg = this.add.graphics();
        const textObj = this.add.text(0, 0, text, {
            fontSize: '18px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: color
        });
        textObj.setOrigin(0.5, 0.5);

        bg.fillStyle(0x000000, 0.6);
        bg.fillRoundedRect(-textObj.width / 2 - 8, -14, textObj.width + 16, 28, 8);

        danmu.add(bg);
        danmu.add(textObj);
        danmu.setDepth(50);
        danmu.createTime = Date.now();
        danmu.target = ball;

        this.danmus.push(danmu);
    }

    // 处理远程烟花
    handleRemoteFirework(data) {
        const { odId } = data;
        const ballName = this.controlledBalls.get(odId);
        const ball = ballName ? this.allBalls.get(ballName) : null;

        if (!ball) return;

        // 在对应小球位置绽放烟花
        for (let i = 0; i < 3; i++) {
            this.time.delayedCall(i * 150, () => {
                const offsetX = (Math.random() - 0.5) * 50;
                const offsetY = (Math.random() - 0.5) * 50;
                this.explodeFirework({
                    x: ball.x + offsetX,
                    y: ball.y + offsetY,
                    color: Phaser.Display.Color.HSLToColor(Math.random(), 1, 0.6).color
                });
            });
        }
    }

    // 应用远程控制的速度到小球
    applyRemoteVelocities() {
        // 抽奖期间禁止移动
        if (this.isLottery) return;

        this.ballVelocities.forEach((velocity, ballName) => {
            const ball = this.allBalls.get(ballName);
            if (ball && ball.body) {
                ball.body.setVelocity(velocity.vx, velocity.vy);
            }
        });
    }

    drawGrid() {
        const graphics = this.add.graphics();
        graphics.lineStyle(1, 0x2a2a4a);

        for (let x = 0; x < this.scale.width; x += 50) {
            graphics.moveTo(x, 0);
            graphics.lineTo(x, this.scale.height);
        }

        for (let y = 0; y < this.scale.height; y += 50) {
            graphics.moveTo(0, y);
            graphics.lineTo(this.scale.width, y);
        }

        graphics.strokePath();
    }

    createBallTexture(name, color, radius, isHighlight) {
        const size = (radius + 10) * 2;
        const graphics = this.make.graphics({ x: 0, y: 0 });
        const center = size / 2;

        // Highlight effect
        if (isHighlight) {
            graphics.fillStyle(0xffd700, 0.5);
            graphics.fillCircle(center, center, radius * 1.3);
        }

        // Simple glow (just 2 layers instead of 12)
        graphics.fillStyle(color, 0.15);
        graphics.fillCircle(center, center, radius + 8);
        graphics.fillStyle(color, 0.25);
        graphics.fillCircle(center, center, radius + 4);

        // Main circle
        graphics.fillStyle(color, 1);
        graphics.fillCircle(center, center, radius);
        graphics.lineStyle(isHighlight ? 5 : 3, isHighlight ? 0xffd700 : 0xffffff);
        graphics.strokeCircle(center, center, radius);

        graphics.generateTexture(name, size, size);
        graphics.destroy();
    }

    // 根据 Socket 消息创建小球
    createBall(data) {
        const { ballIdentity, nickname, color, image, localX, localY, score, canWin } = data;

        // 大决战模式下禁止新加入小球
        if (this.gameMode === 'battle') {
            console.log(`[Display] Battle mode active, new ball rejected: ${ballIdentity}`);
            return;
        }

        // 检查是否已存在
        if (this.allBalls.has(ballIdentity)) {
            console.log(`[Display] Ball already exists: ${ballIdentity}`);
            return;
        }

        // 解析颜色
        let ballColor = 0x00ff88; // 默认颜色

        // 颜色名称映射
        const colorMap = {
            'red': 0xff6b6b,
            'green': 0x00ff88,
            'blue': 0x48dbfb,
            'yellow': 0xfeca57,
            'pink': 0xff9ff3,
            'cyan': 0x54a0ff,
            'orange': 0xffa502,
            'purple': 0x9b59b6
        };

        if (color) {
            // URL 解码 (%23 -> #)
            const decodedColor = decodeURIComponent(color);

            if (colorMap[decodedColor]) {
                // 颜色名称
                ballColor = colorMap[decodedColor];
            } else if (decodedColor.startsWith('#')) {
                // 十六进制颜色 (#F7DC6F -> 0xF7DC6F)
                ballColor = parseInt(decodedColor.slice(1), 16);
            } else if (decodedColor.startsWith('0x')) {
                // 0x格式
                ballColor = parseInt(decodedColor, 16);
            } else {
                // 尝试直接解析为十六进制
                const parsed = parseInt(decodedColor, 16);
                if (!isNaN(parsed)) {
                    ballColor = parsed;
                }
            }
        }

        // 生成纹理名称
        const textureName = `ball_${ballIdentity}`;
        if (!this.textures.exists(textureName)) {
            this.createBallTexture(textureName, ballColor, CONFIG.PLAYER_INITIAL_SIZE, false);
            this.createBallTexture(`${textureName}_highlight`, ballColor, CONFIG.PLAYER_INITIAL_SIZE, true);
        }

        // 计算位置 (如果 localX/localY 为 0，则随机位置)
        const x = localX > 0 ? localX : Phaser.Math.Between(100, this.scale.width - 100);
        const y = localY > 0 ? localY : Phaser.Math.Between(100, this.scale.height - 100);

        // 创建容器
        const ball = this.add.container(x, y);
        ball.setDepth(10);

        // 创建中奖金光效果（默认隐藏）
        const wonGlow = this.add.graphics();
        wonGlow.setAlpha(0);
        ball.add(wonGlow);
        ball.wonGlow = wonGlow;

        // 创建精灵
        const sprite = this.add.sprite(0, 0, textureName);
        ball.add(sprite);
        ball.sprite = sprite;

        // 添加名称文字
        const nameText = this.add.text(0, 0, nickname || ballIdentity.slice(0, 6), {
            fontSize: `${CONFIG.PLAYER_INITIAL_SIZE * 0.7}px`,
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 2
        });
        nameText.setOrigin(0.5, 0.5);
        ball.add(nameText);
        ball.nameText = nameText;

        // 检查是否已中奖（从独立存储中检查）
        const hasWon = this.wonBallIds.has(ballIdentity);

        // 小球数据
        ball.ballData = {
            id: ballIdentity,
            radius: CONFIG.PLAYER_INITIAL_SIZE,
            color: ballColor,
            score: score || 0,
            name: nickname || ballIdentity.slice(0, 6),
            textureName: textureName,
            hasWon: hasWon,
            isHighlight: false,
            speedMultiplier: 1, // 速度乘数，随分数降低
            canWin: canWin !== false // 能否中奖标志，默认为 true
        };

        // 启用物理
        this.physics.world.enable(ball);
        ball.body.setCircle(CONFIG.PLAYER_INITIAL_SIZE, -CONFIG.PLAYER_INITIAL_SIZE, -CONFIG.PLAYER_INITIAL_SIZE);

        // 如果有初始分数，更新大小和速度（必须在物理体创建之后）
        if (score && score > 0) {
            this.updateBallSizeAndSpeed(ball);
        }

        // 如果已中奖，显示金光效果
        if (hasWon) {
            this.showWonGlow(ball);
        }
        // 禁用默认世界边界碰撞，由 checkBallsBounds 手动处理（让小球中心贴边，视觉可超出）
        ball.body.setCollideWorldBounds(false);
        ball.body.setBounce(0.5);

        // 注册到 allBalls
        this.allBalls.set(ballIdentity, ball);

        console.log(`[Display] Ball created: ${nickname} (${ballIdentity})`);

        // 更新排行榜
        this.updateLeaderboard();
    }

    // 根据 Socket 消息删除小球
    deleteBall(ballIdentity) {
        const ball = this.allBalls.get(ballIdentity);
        if (!ball) {
            console.warn(`[Display] Ball not found: ${ballIdentity}`);
            return;
        }

        // 从 allBalls 移除
        this.allBalls.delete(ballIdentity);

        // 从控制映射移除
        this.ballVelocities.delete(ballIdentity);

        // 销毁游戏对象
        ball.destroy();

        console.log(`[Display] Ball deleted: ${ballIdentity}`);

        // 更新排行榜
        this.updateLeaderboard();
    }

    // 根据 Socket 消息移动小球
    moveBall(data) {
        // 抽奖期间禁止移动
        if (this.isLottery) return;

        const { ballIdentity, x, z } = data;
        const ball = this.allBalls.get(ballIdentity);

        if (!ball) {
            console.warn(`[Display] Ball not found for move: ${ballIdentity}`);
            return;
        }

        const speedMultiplier = ball.ballData?.speedMultiplier || 1;

        // x, z 作为方向向量 (z 对应屏幕 y 轴)
        let vx = x || 0;
        let vy = z || 0;

        // 归一化并应用速度（考虑速度乘数）
        const length = Math.sqrt(vx * vx + vy * vy);
        if (length > 0) {
            const speed = CONFIG.PLAYER_SPEED * speedMultiplier;
            vx = (vx / length) * speed;
            vy = (vy / length) * speed;
        }

        // 设置速度
        this.ballVelocities.set(ballIdentity, { vx, vy });
    }

    // 根据 Socket 消息停止小球
    stopBall(ballIdentity) {
        const ball = this.allBalls.get(ballIdentity);
        if (!ball) {
            return;
        }

        // 清除速度
        this.ballVelocities.set(ballIdentity, { vx: 0, vy: 0 });

        // 立即停止物理速度
        if (ball.body) {
            ball.body.setVelocity(0, 0);
        }
    }

    // 根据 Socket 消息让小球跳跃
    jumpBall(ballIdentity) {
        // 抽奖期间禁止跳跃
        if (this.isLottery) return;

        const ball = this.allBalls.get(ballIdentity);
        if (!ball) {
            return;
        }

        // 如果正在跳跃，忽略
        if (ball.isJumping) {
            return;
        }

        ball.isJumping = true;

        // 跳跃动画：放大 -> 缩小 -> 恢复
        this.tweens.add({
            targets: ball,
            scaleX: 1.3,
            scaleY: 1.3,
            duration: 150,
            ease: 'Quad.easeOut',
            yoyo: true,
            onComplete: () => {
                ball.isJumping = false;
            }
        });
    }

    // 根据 Socket 消息让小球抖动
    jitterBall(ballIdentity) {
        // 抽奖期间禁止抖动
        if (this.isLottery) return;

        const ball = this.allBalls.get(ballIdentity);
        if (!ball) {
            return;
        }

        // 如果正在抖动，忽略
        if (ball.isJittering) {
            return;
        }

        ball.isJittering = true;
        const originalX = ball.x;
        const originalY = ball.y;
        const intensity = 5;
        let count = 0;
        const maxCount = 10;

        // 抖动动画
        const jitterInterval = this.time.addEvent({
            delay: 30,
            callback: () => {
                if (count < maxCount) {
                    ball.x = originalX + (Math.random() - 0.5) * intensity * 2;
                    ball.y = originalY + (Math.random() - 0.5) * intensity * 2;
                    count++;
                } else {
                    // 恢复原位
                    ball.x = originalX;
                    ball.y = originalY;
                    ball.isJittering = false;
                    jitterInterval.remove();
                }
            },
            loop: true
        });
    }

    // 根据 Socket 消息在小球位置放烟花
    fireworkBall(ballIdentity) {
        // 抽奖期间禁止烟花
        if (this.isLottery) return;

        const ball = this.allBalls.get(ballIdentity);
        if (!ball) {
            return;
        }

        // 在小球位置绽放烟花
        for (let i = 0; i < 3; i++) {
            this.time.delayedCall(i * 150, () => {
                const offsetX = (Math.random() - 0.5) * 60;
                const offsetY = (Math.random() - 0.5) * 60;
                this.explodeFirework({
                    x: ball.x + offsetX,
                    y: ball.y + offsetY
                });
            });
        }
    }

    // 根据 Socket 消息在小球上方显示消息
    messageBall(ballIdentity, content) {
        const ball = this.allBalls.get(ballIdentity);
        if (!ball || !content) {
            return;
        }

        // 创建消息气泡容器
        const bubble = this.add.container(ball.x, ball.y - ball.ballData.radius - 40);
        bubble.setDepth(50);

        // 消息文字
        const textObj = this.add.text(0, 0, content, {
            fontSize: '18px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffffff'
        });
        textObj.setOrigin(0.5, 0.5);

        // 气泡背景
        const padding = 12;
        const bg = this.add.graphics();
        bg.fillStyle(0x000000, 0.75);
        bg.fillRoundedRect(
            -textObj.width / 2 - padding,
            -textObj.height / 2 - padding / 2,
            textObj.width + padding * 2,
            textObj.height + padding,
            10
        );

        // 气泡小三角
        bg.fillTriangle(
            -8, textObj.height / 2 + padding / 2,
            8, textObj.height / 2 + padding / 2,
            0, textObj.height / 2 + padding / 2 + 10
        );

        bubble.add(bg);
        bubble.add(textObj);

        // 记录目标小球和创建时间
        bubble.target = ball;
        bubble.createTime = Date.now();

        // 添加到弹幕列表（复用弹幕的更新逻辑）
        this.danmus.push(bubble);

        // 入场动画
        bubble.setScale(0);
        bubble.setAlpha(0);
        this.tweens.add({
            targets: bubble,
            scaleX: 1,
            scaleY: 1,
            alpha: 1,
            duration: 150,
            ease: 'Back.easeOut'
        });
    }

    updateBallHighlight(ball, isHighlight) {
        if (ball.ballData.isHighlight === isHighlight) return;

        ball.ballData.isHighlight = isHighlight;
        const textureName = isHighlight
            ? `${ball.ballData.textureName}_highlight`
            : ball.ballData.textureName;
        ball.sprite.setTexture(textureName);
    }

    // 显示中奖金光效果
    showWonGlow(ball) {
        if (!ball.wonGlow) return;

        const radius = ball.ballData.radius || CONFIG.PLAYER_INITIAL_SIZE;
        const glow = ball.wonGlow;

        // 绘制金光
        glow.clear();
        // 外圈淡金光
        glow.fillStyle(0xffd700, 0.15);
        glow.fillCircle(0, 0, radius + 20);
        // 中圈金光
        glow.fillStyle(0xffd700, 0.25);
        glow.fillCircle(0, 0, radius + 12);
        // 内圈金光
        glow.fillStyle(0xffd700, 0.35);
        glow.fillCircle(0, 0, radius + 5);

        // 显示金光
        glow.setAlpha(0.8);

        // 添加呼吸动画
        if (ball.glowTween) {
            ball.glowTween.stop();
        }
        ball.glowTween = this.tweens.add({
            targets: glow,
            alpha: { from: 0.8, to: 0.4 },
            duration: 1000,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });
    }

    // 隐藏中奖金光效果
    hideWonGlow(ball) {
        if (!ball.wonGlow) return;

        if (ball.glowTween) {
            ball.glowTween.stop();
            ball.glowTween = null;
        }
        ball.wonGlow.setAlpha(0);
    }

    setupUIListeners() {
        const firecrackerSwitch = document.getElementById('firecrackerSwitch');
        if (firecrackerSwitch) {
            firecrackerSwitch.addEventListener('change', (e) => {
                this.firecrackerEnabled = e.target.checked;
            });
        }

        const goldBtn = document.getElementById('goldBtn');
        if (goldBtn) {
            goldBtn.addEventListener('click', () => this.spawnGolds());
        }

        const lotteryBtn = document.getElementById('lotteryBtn');
        if (lotteryBtn) {
            lotteryBtn.addEventListener('click', () => this.startLottery());
        }

        const resetLotteryBtn = document.getElementById('resetLotteryBtn');
        if (resetLotteryBtn) {
            resetLotteryBtn.addEventListener('click', () => this.resetLottery());
        }

        const closeResult = document.getElementById('closeResult');
        if (closeResult) {
            closeResult.addEventListener('click', () => {
                document.getElementById('lotteryResult').style.display = 'none';
            });
        }

        const danmuBtn = document.getElementById('danmuBtn');
        const danmuInput = document.getElementById('danmuInput');
        if (danmuBtn && danmuInput) {
            danmuBtn.addEventListener('click', () => this.sendDanmu());
            danmuInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.sendDanmu();
            });
        }

        const fireworkBtn = document.getElementById('fireworkBtn');
        if (fireworkBtn) {
            fireworkBtn.addEventListener('click', () => this.launchFireworks());
        }

        const shakeBtn = document.getElementById('shakeBtn');
        if (shakeBtn) {
            shakeBtn.addEventListener('click', () => this.startShake());
        }

        // Settings panel
        this.setupSettingsListeners();
    }

    setupSettingsListeners() {
        const settingsBtn = document.getElementById('settingsBtn');
        const settingsPanel = document.getElementById('settingsPanel');
        const closeSettings = document.getElementById('closeSettings');
        const connectBtn = document.getElementById('connectBtn');
        const disconnectBtn = document.getElementById('disconnectBtn');
        const socketUrlInput = document.getElementById('socketUrl');
        const roomIdInput = document.getElementById('roomId');

        // 从 URL 读取房间号
        const urlParams = new URLSearchParams(window.location.search);
        const roomFromUrl = urlParams.get('room');
        if (roomFromUrl && roomIdInput) {
            roomIdInput.value = roomFromUrl;
        }

        // Toggle settings panel
        if (settingsBtn && settingsPanel) {
            settingsBtn.addEventListener('click', () => {
                settingsPanel.classList.toggle('show');
            });
        }

        // Close settings panel
        if (closeSettings && settingsPanel) {
            closeSettings.addEventListener('click', () => {
                settingsPanel.classList.remove('show');
            });
        }

        // Connect button
        if (connectBtn) {
            connectBtn.addEventListener('click', () => {
                const url = socketUrlInput?.value?.trim();
                const roomId = roomIdInput?.value?.trim();

                if (!url) {
                    alert('请输入服务器地址');
                    return;
                }

                // 更新 URL 中的房间号参数
                if (roomId) {
                    const newUrl = new URL(window.location.href);
                    newUrl.searchParams.set('room', roomId);
                    window.history.replaceState({}, '', newUrl);
                }

                this.updateConnectionStatus('connecting');

                // Disconnect first if already connected
                if (this.isConnected) {
                    socketManager.disconnect();
                }

                socketManager.connect(url)
                    .then(() => {
                        console.log('[Display] Connected to:', url);
                        // 连接成功后发送房间号
                        if (roomId) {
                            socketManager.send('joinRoom', { roomId });
                        }
                    })
                    .catch((err) => {
                        console.error('[Display] Connection failed:', err);
                        this.updateConnectionStatus('disconnected');
                    });
            });
        }

        // Disconnect button
        if (disconnectBtn) {
            disconnectBtn.addEventListener('click', () => {
                socketManager.disconnect();
                this.isConnected = false;
                this.updateConnectionStatus('disconnected');
            });
        }

        // QR Code generation
        const generateQrBtn = document.getElementById('generateQrBtn');
        const qrCodeUrlInput = document.getElementById('qrCodeUrl');
        const qrCodeContainer = document.getElementById('qrCodeContainer');
        const qrCodeCanvas = document.getElementById('qrCodeCanvas');

        if (generateQrBtn && qrCodeUrlInput && qrCodeCanvas) {
            generateQrBtn.addEventListener('click', async () => {
                const url = qrCodeUrlInput.value.trim();
                if (!url) {
                    alert('请输入链接地址');
                    return;
                }

                try {
                    // Generate QR Code using qrcode library
                    await QRCode.toCanvas(qrCodeCanvas, url, {
                        width: 200,
                        margin: 2,
                        color: {
                            dark: '#000000',
                            light: '#ffffff'
                        }
                    });

                    // Show QR code container
                    if (qrCodeContainer) {
                        qrCodeContainer.classList.add('show');
                    }
                    console.log('[Display] QR Code generated for:', url);
                } catch (error) {
                    console.error('[Display] QR Code generation error:', error);
                    alert('二维码生成失败');
                }
            });

            // Also generate on Enter key
            qrCodeUrlInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    generateQrBtn.click();
                }
            });
        }

        // Update initial status
        this.updateConnectionStatus(this.isConnected ? 'connected' : 'disconnected');
    }

    updateConnectionStatus(status) {
        const statusEl = document.getElementById('socketStatus');
        const connectBtn = document.getElementById('connectBtn');
        const disconnectBtn = document.getElementById('disconnectBtn');

        if (!statusEl) return;

        // Remove all status classes
        statusEl.classList.remove('status-connected', 'status-disconnected', 'status-connecting');

        switch (status) {
            case 'connected':
                statusEl.textContent = '已连接';
                statusEl.classList.add('status-connected');
                if (connectBtn) connectBtn.disabled = true;
                if (disconnectBtn) disconnectBtn.disabled = false;
                break;
            case 'connecting':
                statusEl.textContent = '连接中...';
                statusEl.classList.add('status-connecting');
                if (connectBtn) connectBtn.disabled = true;
                if (disconnectBtn) disconnectBtn.disabled = true;
                break;
            case 'disconnected':
            default:
                statusEl.textContent = '未连接';
                statusEl.classList.add('status-disconnected');
                if (connectBtn) connectBtn.disabled = false;
                if (disconnectBtn) disconnectBtn.disabled = true;
                break;
        }
    }

    spawnFirecracker() {
        if (this.firecrackers.length >= CONFIG.MAX_FIRECRACKERS) return;

        const x = Phaser.Math.Between(30, this.scale.width - 30);
        const y = Phaser.Math.Between(30, this.scale.height - 30);

        const firecracker = this.add.image(x, y, 'firecracker');
        firecracker.setOrigin(0.5, 0.5);
        // 计算缩放比例使图片显示为目标大小
        const targetScale = CONFIG.FIRECRACKER_SIZE / Math.max(firecracker.width, firecracker.height);
        firecracker.setScale(targetScale);
        this.firecrackers.push(firecracker);
    }

    // 开始鞭炮雨
    startFirecrackerRain(data) {
        const { count = 10, intervalTimeMs = 5000, rounds = 5 } = data;
        let currentRound = 0;

        // 立即执行第一轮
        this.spawnFirecrackerBatch(count);
        currentRound++;

        // 如果还有剩余轮次，设置定时器
        if (rounds > 1) {
            const rainInterval = this.time.addEvent({
                delay: intervalTimeMs,
                callback: () => {
                    this.spawnFirecrackerBatch(count);
                    currentRound++;

                    if (currentRound >= rounds) {
                        rainInterval.remove();
                    }
                },
                loop: true
            });
        }

        console.log(`[Display] Firecracker rain started: ${count} per round, ${rounds} rounds, ${intervalTimeMs}ms interval`);
    }

    // 批量生成鞭炮
    spawnFirecrackerBatch(count) {
        // 播放鞭炮声音
        this.playFirecrackerSound();

        for (let i = 0; i < count; i++) {
            // 稍微错开生成时间，视觉效果更好
            this.time.delayedCall(i * 50, () => {
                const x = Phaser.Math.Between(30, this.scale.width - 30);
                const y = Phaser.Math.Between(30, this.scale.height - 30);

                const firecracker = this.add.image(x, y, 'firecracker');
                firecracker.setOrigin(0.5, 0.5);
                // 计算目标缩放比例
                const targetScale = CONFIG.FIRECRACKER_SIZE / Math.max(firecracker.width, firecracker.height);
                firecracker.setScale(0);
                firecracker.setAlpha(0);

                // 入场动画
                this.tweens.add({
                    targets: firecracker,
                    scaleX: targetScale,
                    scaleY: targetScale,
                    alpha: 1,
                    duration: 200,
                    ease: 'Back.easeOut'
                });

                this.firecrackers.push(firecracker);
            });
        }
    }

    // 播放鞭炮声音
    playFirecrackerSound() {
        const audio = new Audio('/bianpaosheng.wav');
        audio.volume = 0.5;
        audio.play().catch(err => {
            console.log('[Display] Audio play failed:', err);
        });
    }

    // 照片飞入效果
    flyingPhoto(imagePath) {
        // 播放笑声
        const audio = new Audio('/laughter.wav');
        audio.volume = 0.6;
        audio.play().catch(err => {
            console.log('[Display] Audio play failed:', err);
        });

        // 动态加载图片
        const textureKey = `flying_photo_${Date.now()}`;
        this.load.image(textureKey, imagePath);
        this.load.once('complete', () => {
            this.createFlyingPhotoAnimation(textureKey);
        });
        this.load.start();
    }

    // 创建照片飞入动画
    createFlyingPhotoAnimation(textureKey) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 创建照片容器
        const container = this.add.container(this.scale.width + 200, centerY);
        container.setDepth(1000);

        // 照片
        const photo = this.add.image(0, 0, textureKey);
        photo.setScale(0.5);

        // 添加发光边框
        const glowGraphics = this.add.graphics();
        const photoWidth = photo.width * 0.5;
        const photoHeight = photo.height * 0.5;

        // 金色边框
        glowGraphics.lineStyle(6, 0xffd700, 1);
        glowGraphics.strokeRect(-photoWidth / 2 - 10, -photoHeight / 2 - 10, photoWidth + 20, photoHeight + 20);

        // 外发光
        glowGraphics.lineStyle(12, 0xffd700, 0.3);
        glowGraphics.strokeRect(-photoWidth / 2 - 16, -photoHeight / 2 - 16, photoWidth + 32, photoHeight + 32);

        container.add(glowGraphics);
        container.add(photo);

        // 添加闪烁星星装饰
        const stars = [];
        for (let i = 0; i < 8; i++) {
            const angle = (Math.PI * 2 / 8) * i;
            const radius = Math.max(photoWidth, photoHeight) / 2 + 40;
            const star = this.add.text(
                Math.cos(angle) * radius,
                Math.sin(angle) * radius,
                '✨',
                { fontSize: '24px' }
            );
            star.setOrigin(0.5, 0.5);
            stars.push(star);
            container.add(star);
        }

        // 星星闪烁动画
        stars.forEach((star, i) => {
            this.tweens.add({
                targets: star,
                alpha: { from: 0.3, to: 1 },
                scale: { from: 0.8, to: 1.2 },
                duration: 300,
                delay: i * 50,
                yoyo: true,
                repeat: -1
            });
        });

        // 动画序列
        this.tweens.chain({
            targets: container,
            tweens: [
                // 1. 从右侧飞入到中央，带旋转
                {
                    x: centerX,
                    rotation: { from: 0.3, to: 0 },
                    duration: 800,
                    ease: 'Back.easeOut'
                },
                // 2. 放大 + 抖动效果 + 发射红包
                {
                    scale: 1.3,
                    duration: 400,
                    ease: 'Bounce.easeOut',
                    onStart: () => {
                        // 抖动效果
                        this.tweens.add({
                            targets: container,
                            angle: { from: -3, to: 3 },
                            duration: 50,
                            yoyo: true,
                            repeat: 5
                        });
                        // 从照片中心发射红包
                        this.spawnGoldsFromCenter(container.x, container.y, 50);
                    }
                },
                // 3. 停留并脉冲
                {
                    scale: 1.1,
                    duration: 300,
                    yoyo: true,
                    repeat: 2,
                    ease: 'Sine.easeInOut'
                },
                // 4. 缩小准备离开
                {
                    scale: 0.8,
                    duration: 300,
                    ease: 'Quad.easeIn'
                },
                // 5. 从左侧飞出，带旋转
                {
                    x: -300,
                    rotation: -0.5,
                    scale: 0.3,
                    alpha: 0,
                    duration: 600,
                    ease: 'Quad.easeIn',
                    onComplete: () => {
                        container.destroy();
                    }
                }
            ]
        });

        // 添加粒子拖尾效果
        this.time.addEvent({
            delay: 50,
            repeat: 30,
            callback: () => {
                if (container.active) {
                    const sparkle = this.add.text(
                        container.x + (Math.random() - 0.5) * 100,
                        container.y + (Math.random() - 0.5) * 100,
                        '⭐',
                        { fontSize: '16px' }
                    );
                    sparkle.setDepth(999);
                    sparkle.setAlpha(0.8);

                    this.tweens.add({
                        targets: sparkle,
                        alpha: 0,
                        scale: 0,
                        duration: 500,
                        onComplete: () => sparkle.destroy()
                    });
                }
            }
        });
    }

    // 在页面中间显示图片
    showCenterImage(imageId) {
        const imagePath = `/images/${imageId}.jpg`;
        const textureKey = `center_image_${imageId}_${Date.now()}`;

        // 动态加载图片
        this.load.image(textureKey, imagePath);
        this.load.once('complete', () => {
            this.createCenterImageDisplay(textureKey);
        });
        this.load.start();
    }

    // 创建居中图片显示
    createCenterImageDisplay(textureKey) {
        // 如果已有显示的图片，先关闭
        if (this.centerImageDisplay) {
            this.hideCenterImage();
        }

        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 创建半透明背景遮罩
        const overlay = this.add.graphics();
        overlay.fillStyle(0x000000, 0.7);
        overlay.fillRect(0, 0, this.scale.width, this.scale.height);
        overlay.setDepth(5000);
        overlay.setInteractive(new Phaser.Geom.Rectangle(0, 0, this.scale.width, this.scale.height), Phaser.Geom.Rectangle.Contains);

        // 创建图片容器
        const container = this.add.container(centerX, centerY);
        container.setDepth(5001);

        // 图片
        const image = this.add.image(0, 0, textureKey);

        // 计算缩放，使图片适应屏幕（最大占屏幕 80%）
        const maxWidth = this.scale.width * 0.8;
        const maxHeight = this.scale.height * 0.8;
        const scaleX = maxWidth / image.width;
        const scaleY = maxHeight / image.height;
        const scale = Math.min(scaleX, scaleY, 1); // 不放大超过原始大小
        image.setScale(scale);

        // 添加白色边框
        const borderGraphics = this.add.graphics();
        const imgWidth = image.width * scale;
        const imgHeight = image.height * scale;
        borderGraphics.lineStyle(4, 0xffffff, 1);
        borderGraphics.strokeRect(-imgWidth / 2 - 8, -imgHeight / 2 - 8, imgWidth + 16, imgHeight + 16);

        container.add(borderGraphics);
        container.add(image);

        // 添加关闭按钮
        const closeBtn = this.add.text(imgWidth / 2 + 20, -imgHeight / 2 - 20, '✕', {
            fontSize: '36px',
            fontFamily: 'Arial',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3
        });
        closeBtn.setOrigin(0.5, 0.5);
        closeBtn.setInteractive({ useHandCursor: true });
        container.add(closeBtn);

        // 保存引用
        this.centerImageDisplay = { container, overlay };

        // 关闭函数
        const closeDisplay = () => {
            this.hideCenterImage();
        };

        // 点击关闭按钮关闭
        closeBtn.on('pointerdown', closeDisplay);
        closeBtn.on('pointerover', () => {
            this.tweens.add({ targets: closeBtn, scale: 1.2, duration: 100 });
        });
        closeBtn.on('pointerout', () => {
            this.tweens.add({ targets: closeBtn, scale: 1, duration: 100 });
        });

        // 点击遮罩关闭
        overlay.on('pointerdown', closeDisplay);

        // 入场动画
        container.setScale(0);
        container.setAlpha(0);
        overlay.setAlpha(0);

        this.tweens.add({
            targets: overlay,
            alpha: 1,
            duration: 200
        });

        this.tweens.add({
            targets: container,
            scale: 1,
            alpha: 1,
            duration: 400,
            ease: 'Back.easeOut'
        });

        console.log(`[Display] Showing center image: ${textureKey}`);
    }

    // 隐藏居中图片
    hideCenterImage() {
        if (!this.centerImageDisplay) {
            console.log('[Display] No center image to hide');
            return;
        }

        const { container, overlay } = this.centerImageDisplay;
        this.centerImageDisplay = null;

        this.tweens.add({
            targets: [container, overlay],
            alpha: 0,
            duration: 300,
            onComplete: () => {
                container.destroy();
                overlay.destroy();
            }
        });

        // 同时触发重置抽奖功能
        this.closeCelebration();

        console.log('[Display] Hiding center image and resetting lottery');
    }

    // 显示二维码
    showQRCode() {
        // 如果已有显示的二维码，先隐藏
        if (this.qrcodeDisplay) {
            this.hideQRCode();
        }

        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 创建半透明背景遮罩
        const overlay = this.add.graphics();
        overlay.fillStyle(0x000000, 0.7);
        overlay.fillRect(0, 0, this.scale.width, this.scale.height);
        overlay.setDepth(5000);

        // 创建容器
        const container = this.add.container(centerX, centerY);
        container.setDepth(5001);

        // 二维码图片
        const qrImage = this.add.image(0, 0, 'qrcode');

        // 计算缩放，使二维码适应屏幕（最大占屏幕 60%）
        const maxWidth = this.scale.width * 0.6;
        const maxHeight = this.scale.height * 0.6;
        const scaleX = maxWidth / qrImage.width;
        const scaleY = maxHeight / qrImage.height;
        const scale = Math.min(scaleX, scaleY, 1);
        qrImage.setScale(scale);

        // 添加白色边框和背景
        const imgWidth = qrImage.width * scale;
        const imgHeight = qrImage.height * scale;
        const padding = 20;

        const bgGraphics = this.add.graphics();
        bgGraphics.fillStyle(0xffffff, 1);
        bgGraphics.fillRoundedRect(
            -imgWidth / 2 - padding,
            -imgHeight / 2 - padding,
            imgWidth + padding * 2,
            imgHeight + padding * 2,
            16
        );

        container.add(bgGraphics);
        container.add(qrImage);

        // 保存引用
        this.qrcodeDisplay = { container, overlay };

        // 入场动画
        container.setScale(0);
        container.setAlpha(0);
        overlay.setAlpha(0);

        this.tweens.add({
            targets: overlay,
            alpha: 1,
            duration: 200
        });

        this.tweens.add({
            targets: container,
            scale: 1,
            alpha: 1,
            duration: 400,
            ease: 'Back.easeOut'
        });

        console.log('[Display] Showing QR code');
    }

    // 隐藏二维码
    hideQRCode() {
        if (!this.qrcodeDisplay) {
            console.log('[Display] No QR code to hide');
            return;
        }

        const { container, overlay } = this.qrcodeDisplay;
        this.qrcodeDisplay = null;

        this.tweens.add({
            targets: [container, overlay],
            alpha: 0,
            duration: 300,
            onComplete: () => {
                container.destroy();
                overlay.destroy();
            }
        });

        console.log('[Display] Hiding QR code');
    }

    spawnGolds() {
        for (let i = 0; i < CONFIG.GOLD_COUNT; i++) {
            const x = Phaser.Math.Between(30, this.scale.width - 30);
            const y = Phaser.Math.Between(30, this.scale.height - 30);

            const gold = this.add.image(x, y, 'gold');
            gold.setOrigin(0.5, 0.5);
            // 计算缩放比例使图片显示为目标大小
            const targetScale = CONFIG.GOLD_SIZE / Math.max(gold.width, gold.height);
            gold.setScale(targetScale);
            this.golds.push(gold);
        }
    }

    // 从中心点发射红包散落到各处
    spawnGoldsFromCenter(cx, cy, count = 50) {
        for (let i = 0; i < count; i++) {
            // 稍微错开生成时间
            this.time.delayedCall(i * 30, () => {
                // 红包从中心点生成
                const gold = this.add.image(cx, cy, 'gold');
                gold.setOrigin(0.5, 0.5);
                // 计算目标缩放比例
                const targetScale = CONFIG.GOLD_SIZE / Math.max(gold.width, gold.height);
                gold.setScale(0);
                gold.setDepth(500);
                // 飞行中不可拾取
                gold.canCollect = false;

                // 随机目标位置
                const targetX = Phaser.Math.Between(50, this.scale.width - 50);
                const targetY = Phaser.Math.Between(50, this.scale.height - 50);

                // 随机旋转角度
                const rotation = (Math.random() - 0.5) * Math.PI * 2;

                // 飞出动画
                this.tweens.add({
                    targets: gold,
                    x: targetX,
                    y: targetY,
                    scale: { from: 0, to: targetScale },
                    rotation: rotation,
                    duration: 800 + Math.random() * 400,
                    ease: 'Cubic.easeOut',
                    onComplete: () => {
                        gold.setRotation(0);
                        gold.setDepth(1);
                        // 落地后可拾取
                        gold.canCollect = true;
                    }
                });

                this.golds.push(gold);
            });
        }
    }

    startLottery(count) {
        if (this.isLottery) return;

        const allParticipants = Array.from(this.allBalls.values());
        const lotteryCount = count || parseInt(document.getElementById('lotteryCount')?.value) || 1;

        if (allParticipants.length === 0) {
            console.log('[Display] No participants for lottery');
            return;
        }

        const available = allParticipants.filter(p => !p.ballData.hasWon);
        if (available.length === 0) {
            console.log('[Display] All participants have won');
            return;
        }
        if (available.length < lotteryCount) {
            console.log(`[Display] Not enough participants: ${available.length} < ${lotteryCount}`);
            return;
        }

        this.isLottery = true;

        // 播放抽奖背景音乐
        try {
            if (this.lotteryMusic) {
                this.lotteryMusic.stop();
            }
            this.lotteryMusic = this.sound.add('lotteryMusic', { loop: true, volume: 0.6 });
            this.lotteryMusic.play();
            console.log('[Display] 抽奖音乐开始播放');
        } catch (e) {
            console.error('[Display] 抽奖音乐播放失败:', e);
        }

        // 停止所有小球的移动
        this.allBalls.forEach(ball => {
            if (ball.body) {
                ball.body.setVelocity(0, 0);
            }
        });
        // 清除所有速度记录
        this.ballVelocities.clear();

        const currentWinners = [];
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 保存小球原始位置和大小
        const originalPositions = new Map();
        const originalScales = new Map();
        available.forEach(ball => {
            originalPositions.set(ball, { x: ball.x, y: ball.y });
            originalScales.set(ball, ball.scaleX);
            // 统一设置为相同大小
            ball.setScale(1);
        });

        // 创建抽奖舞台
        this.createLotteryStage(available, currentWinners, lotteryCount, originalPositions, originalScales);
    }

    // 创建炫酷抽奖舞台
    createLotteryStage(participants, currentWinners, totalCount, originalPositions, originalScales) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 背景遮罩
        const overlay = this.add.graphics();
        overlay.fillStyle(0x000000, 0.7);
        overlay.fillRect(0, 0, this.scale.width, this.scale.height);
        overlay.setDepth(500);
        overlay.setAlpha(0);

        this.tweens.add({
            targets: overlay,
            alpha: 1,
            duration: 500
        });

        // 聚光灯效果
        const spotlight = this.add.graphics();
        spotlight.setDepth(650); // 在小球下面，但在 overlay 上面
        this.lotterySpotlight = spotlight;

        // 标题
        const title = this.add.text(centerX, 80, '🎰 幸运抽奖 🎰', {
            fontSize: '48px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#000000',
            strokeThickness: 4
        });
        title.setOrigin(0.5, 0.5);
        title.setDepth(600);
        title.setScale(0);

        this.tweens.add({
            targets: title,
            scale: 1,
            duration: 500,
            ease: 'Back.easeOut'
        });

        // 标题闪烁
        this.tweens.add({
            targets: title,
            alpha: { from: 1, to: 0.7 },
            duration: 500,
            yoyo: true,
            repeat: -1
        });

        // 将小球移动到圆形排列
        const radius = Math.min(this.scale.width, this.scale.height) * 0.3;
        participants.forEach((ball, index) => {
            const angle = (Math.PI * 2 / participants.length) * index - Math.PI / 2;
            const targetX = centerX + Math.cos(angle) * radius;
            const targetY = centerY + Math.sin(angle) * radius;

            ball.setDepth(700); // 确保小球在最上层
            this.tweens.add({
                targets: ball,
                x: targetX,
                y: targetY,
                duration: 500,
                ease: 'Back.easeOut',
                delay: index * 20
            });
        });

        // 等待小球就位后开始抽奖
        this.time.delayedCall(600 + participants.length * 20, () => {
            this.runLotteryAnimation(participants, currentWinners, totalCount, originalPositions, originalScales, overlay, title, spotlight);
        });
    }

    // 运行抽奖动画
    runLotteryAnimation(participants, currentWinners, remainingCount, originalPositions, originalScales, overlay, title, spotlight) {
        if (remainingCount <= 0) {
            // 恢复小球位置和大小
            participants.forEach(ball => {
                const pos = originalPositions.get(ball);
                const scale = originalScales.get(ball) || 1;
                if (pos) {
                    this.tweens.add({
                        targets: ball,
                        x: pos.x,
                        y: pos.y,
                        scaleX: scale,
                        scaleY: scale,
                        duration: 500,
                        delay: 200
                    });
                } else {
                    this.tweens.add({
                        targets: ball,
                        scaleX: scale,
                        scaleY: scale,
                        duration: 500,
                        delay: 200
                    });
                }
                ball.setDepth(10);
            });

            // 清理舞台
            this.time.delayedCall(500, () => {
                this.tweens.add({
                    targets: [overlay, title],
                    alpha: 0,
                    duration: 300,
                    onComplete: () => {
                        overlay.destroy();
                        title.destroy();
                        spotlight.destroy();
                    }
                });

                this.showWinnerCelebration(currentWinners);

                // 停止抽奖背景音乐
                if (this.lotteryMusic) {
                    this.lotteryMusic.stop();
                    this.lotteryMusic = null;
                }
                this.isLottery = false;
            });
            return;
        }

        const available = participants.filter(p => !p.ballData.hasWon);
        // 可中奖的小球（用于选择中奖者）
        const eligibleForWin = available.filter(p => p.ballData.canWin !== false);
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 检查是否还有可中奖的小球
        if (eligibleForWin.length === 0) {
            console.log('[Display] No eligible participants for lottery');
            // 直接结束抽奖
            this.runLotteryAnimation(participants, currentWinners, 0, originalPositions, originalScales, overlay, title, spotlight);
            return;
        }

        // 当前轮次提示
        const roundText = this.add.text(centerX, centerY - 200, `第 ${currentWinners.length + 1} / ${currentWinners.length + remainingCount} 位`, {
            fontSize: '32px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffffff'
        });
        roundText.setOrigin(0.5, 0.5);
        roundText.setDepth(600);

        // 预先决定中奖者（只从可中奖的小球中选择）
        const winnerIndex = Phaser.Math.Between(0, eligibleForWin.length - 1);
        const winner = eligibleForWin[winnerIndex];

        // 绘制聚光灯
        const drawSpotlight = (ball, intensity = 1) => {
            spotlight.clear();
            spotlight.fillStyle(0xffd700, 0.15 * intensity);
            spotlight.fillCircle(ball.x, ball.y, 130);
            spotlight.fillStyle(0xffd700, 0.25 * intensity);
            spotlight.fillCircle(ball.x, ball.y, 100);
            spotlight.fillStyle(0xffd700, 0.4 * intensity);
            spotlight.fillCircle(ball.x, ball.y, 75);
            spotlight.fillStyle(0xffffff, 0.3 * intensity);
            spotlight.fillCircle(ball.x, ball.y, 55);
            spotlight.lineStyle(6, 0xffd700, intensity);
            spotlight.strokeCircle(ball.x, ball.y, 65);
        };

        // 快速随机闪烁动画
        let flashCount = 0;
        const totalFlashes = 15 + Phaser.Math.Between(5, 10); // 总闪烁次数
        let lastHighlighted = null;
        let speed = 50; // 初始速度

        const flashStep = () => {
            // 重置上一个高亮的球
            if (lastHighlighted) {
                this.tweens.add({
                    targets: lastHighlighted,
                    scaleX: 1,
                    scaleY: 1,
                    duration: 30
                });
                this.updateBallHighlight(lastHighlighted, false);
            }

            flashCount++;

            // 判断是否结束
            if (flashCount >= totalFlashes) {
                // 最终定格在中奖者
                this.revealWinner(winner, available, spotlight, drawSpotlight, roundText,
                    participants, currentWinners, remainingCount, originalPositions, originalScales, overlay, title);
                return;
            }

            // 随机选一个球高亮（最后几次更可能选中中奖者）
            let targetBall;
            if (flashCount > totalFlashes - 5 && Math.random() < 0.4) {
                targetBall = winner;
            } else {
                targetBall = available[Phaser.Math.Between(0, available.length - 1)];
            }

            // 高亮当前球
            this.tweens.add({
                targets: targetBall,
                scaleX: 1.2,
                scaleY: 1.2,
                duration: 30
            });
            this.updateBallHighlight(targetBall, true);
            drawSpotlight(targetBall, 0.7);
            lastHighlighted = targetBall;

            // 逐渐减速
            if (flashCount > totalFlashes * 0.6) {
                const progress = (flashCount - totalFlashes * 0.6) / (totalFlashes * 0.4);
                speed = 50 + progress * progress * 150; // 50ms -> 200ms
            }

            this.time.delayedCall(speed, flashStep);
        };

        // 开始闪烁
        this.time.delayedCall(200, flashStep);
    }

    // 揭晓中奖者
    revealWinner(winner, available, spotlight, drawSpotlight, roundText, participants, currentWinners, remainingCount, originalPositions, originalScales, overlay, title) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 其他球变暗
        available.forEach(ball => {
            if (ball !== winner) {
                this.tweens.add({
                    targets: ball,
                    alpha: 0.3,
                    scaleX: 0.8,
                    scaleY: 0.8,
                    duration: 300
                });
            }
        });

        // 中奖者飞到中心并放大
        this.tweens.add({
            targets: winner,
            x: centerX,
            y: centerY,
            scaleX: 1.8,
            scaleY: 1.8,
            duration: 400,
            ease: 'Back.easeOut',
            onUpdate: () => {
                drawSpotlight(winner, 1.5);
            }
        });

        // 创建扩散光环
        this.time.delayedCall(300, () => {
            this.createWinnerRings(centerX, centerY);
        });

        // 创建粒子爆炸
        this.time.delayedCall(400, () => {
            this.createGoldenParticles(centerX, centerY);
            // 屏幕震动
            this.cameras.main.shake(200, 0.01);
        });

        // 标记中奖
        winner.ballData.hasWon = true;
        this.wonBallIds.add(winner.ballData.id);
        currentWinners.push(winner);

        // 显示中奖金光效果
        this.showWonGlow(winner);

        // 显示中奖文字
        this.time.delayedCall(500, () => {
            const winText = this.add.text(centerX, centerY - 120, '🎉 恭喜中奖 🎉', {
                fontSize: '36px',
                fontFamily: 'Arial',
                fontStyle: 'bold',
                color: '#ffd700',
                stroke: '#000000',
                strokeThickness: 4
            });
            winText.setOrigin(0.5, 0.5);
            winText.setDepth(800);
            winText.setScale(0);

            this.tweens.add({
                targets: winText,
                scaleX: 1,
                scaleY: 1,
                duration: 300,
                ease: 'Back.easeOut'
            });

            // 恢复其他球并继续
            this.time.delayedCall(1000, () => {
                // 恢复其他球的透明度
                available.forEach(ball => {
                    if (ball !== winner) {
                        this.tweens.add({
                            targets: ball,
                            alpha: 1,
                            scaleX: 1,
                            scaleY: 1,
                            duration: 200
                        });
                    }
                });

                // 中奖者回到原位
                const originalPos = originalPositions.get(winner);
                if (originalPos) {
                    this.tweens.add({
                        targets: winner,
                        x: originalPos.x,
                        y: originalPos.y,
                        scaleX: 1,
                        scaleY: 1,
                        duration: 300
                    });
                }

                winText.destroy();
                roundText.destroy();
                spotlight.clear();

                // 继续下一轮
                this.time.delayedCall(300, () => {
                    this.runLotteryAnimation(participants, currentWinners, remainingCount - 1, originalPositions, originalScales, overlay, title, spotlight);
                });
            });
        });
    }

    // 创建金色粒子爆炸
    createGoldenParticles(x, y) {
        const particles = [];
        const colors = [0xffd700, 0xffec8b, 0xffa500, 0xffffff];

        for (let i = 0; i < 30; i++) {
            const particle = this.add.graphics();
            particle.fillStyle(colors[Phaser.Math.Between(0, colors.length - 1)], 1);
            particle.fillCircle(0, 0, Phaser.Math.Between(3, 8));
            particle.setPosition(x, y);
            particle.setDepth(750);
            particles.push(particle);

            const angle = (Math.PI * 2 / 30) * i + Math.random() * 0.5;
            const distance = Phaser.Math.Between(100, 200);
            const targetX = x + Math.cos(angle) * distance;
            const targetY = y + Math.sin(angle) * distance;

            this.tweens.add({
                targets: particle,
                x: targetX,
                y: targetY,
                alpha: 0,
                scaleX: 0.3,
                scaleY: 0.3,
                duration: Phaser.Math.Between(500, 800),
                ease: 'Cubic.easeOut',
                onComplete: () => particle.destroy()
            });
        }
    }

    // 创建扩散光环
    createWinnerRings(x, y) {
        for (let i = 0; i < 3; i++) {
            const ring = this.add.graphics();
            ring.lineStyle(4, 0xffd700, 1);
            ring.strokeCircle(0, 0, 50);
            ring.setPosition(x, y);
            ring.setDepth(740);
            ring.setAlpha(1);
            ring.setScale(0.5);

            this.tweens.add({
                targets: ring,
                scaleX: 3 + i * 0.5,
                scaleY: 3 + i * 0.5,
                alpha: 0,
                duration: 600,
                delay: i * 150,
                ease: 'Cubic.easeOut',
                onComplete: () => ring.destroy()
            });
        }
    }

    // 单个中奖者特效
    showSingleWinnerEffect(winner, callback) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 放大跳动
        this.tweens.add({
            targets: winner,
            scaleX: 1.8,
            scaleY: 1.8,
            duration: 300,
            ease: 'Bounce.easeOut'
        });

        // 闪烁边框
        const flash = this.add.graphics();
        flash.setDepth(750); // 确保在小球上面

        let flashCount = 0;
        const flashInterval = this.time.addEvent({
            delay: 100,
            callback: () => {
                flash.clear();
                if (flashCount % 2 === 0) {
                    // 外圈金色发光
                    flash.fillStyle(0xffd700, 0.3);
                    flash.fillCircle(winner.x, winner.y, 120);

                    // 金色边框
                    flash.lineStyle(10, 0xffd700, 1);
                    flash.strokeCircle(winner.x, winner.y, 90);

                    // 白色高亮边框
                    flash.lineStyle(6, 0xffffff, 0.9);
                    flash.strokeCircle(winner.x, winner.y, 100);

                    // 红色外圈（新年风格）
                    flash.lineStyle(4, 0xff0000, 0.7);
                    flash.strokeCircle(winner.x, winner.y, 110);
                }
                flashCount++;
                if (flashCount >= 12) {
                    flashInterval.remove();
                    flash.destroy();

                    // 恢复大小
                    this.tweens.add({
                        targets: winner,
                        scaleX: 1,
                        scaleY: 1,
                        duration: 200,
                        onComplete: callback
                    });
                }
            },
            loop: true
        });

        // 显示名字
        const namePopup = this.add.text(winner.x, winner.y - 100, `🧧 ${winner.ballData.name} 🧧`, {
            fontSize: '42px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#CC0000',
            strokeThickness: 5
        });
        namePopup.setOrigin(0.5, 0.5);
        namePopup.setDepth(800); // 确保在最上层
        namePopup.setScale(0);

        this.tweens.add({
            targets: namePopup,
            scale: 1,
            y: winner.y - 120,
            duration: 400,
            ease: 'Back.easeOut'
        });

        // 小烟花
        for (let i = 0; i < 3; i++) {
            this.time.delayedCall(i * 100, () => {
                this.explodeFirework({
                    x: winner.x + (Math.random() - 0.5) * 80,
                    y: winner.y + (Math.random() - 0.5) * 80
                });
            });
        }

        // 延迟清理名字
        this.time.delayedCall(1500, () => {
            this.tweens.add({
                targets: namePopup,
                alpha: 0,
                y: namePopup.y - 30,
                duration: 300,
                onComplete: () => namePopup.destroy()
            });
        });
    }

    // 中国新年风格的中奖庆祝展示
    showWinnerCelebration(winners) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 播放鞭炮声
        const audio = new Audio('/bianpaosheng.wav');
        audio.volume = 0.6;
        audio.play().catch(() => {});

        // 清除之前的庆祝元素
        this.closeCelebration();

        // 创建全部元素的容器（方便统一销毁）
        const allElements = [];
        this.celebrationElements = allElements; // 保存引用

        // 创建红色渐变遮罩
        const overlay = this.add.graphics();
        overlay.fillGradientStyle(0x8B0000, 0x8B0000, 0xDC143C, 0xDC143C, 0.9);
        overlay.fillRect(0, 0, this.scale.width, this.scale.height);
        overlay.setDepth(2000);
        overlay.setAlpha(0);
        allElements.push(overlay);

        this.tweens.add({
            targets: overlay,
            alpha: 1,
            duration: 500
        });

        // 金色光芒背景
        const raysContainer = this.add.container(centerX, centerY);
        raysContainer.setDepth(2001);
        allElements.push(raysContainer);

        const rays = this.add.graphics();
        for (let i = 0; i < 16; i++) {
            const angle = (Math.PI * 2 / 16) * i;
            rays.fillStyle(0xffd700, 0.4);
            rays.beginPath();
            rays.moveTo(0, 0);
            rays.lineTo(Math.cos(angle - 0.12) * 800, Math.sin(angle - 0.12) * 800);
            rays.lineTo(Math.cos(angle + 0.12) * 800, Math.sin(angle + 0.12) * 800);
            rays.closePath();
            rays.fill();
        }
        raysContainer.add(rays);

        this.tweens.add({
            targets: raysContainer,
            rotation: Math.PI * 2,
            duration: 15000,
            repeat: -1
        });

        // 两侧灯笼
        const lanternPositions = [
            { x: 80, y: 120 }, { x: this.scale.width - 80, y: 120 },
            { x: 80, y: this.scale.height - 120 }, { x: this.scale.width - 80, y: this.scale.height - 120 }
        ];
        lanternPositions.forEach((pos, i) => {
            const lantern = this.add.text(pos.x, pos.y, '🏮', { fontSize: '80px' });
            lantern.setOrigin(0.5, 0.5);
            lantern.setDepth(2002);
            lantern.setScale(0);
            allElements.push(lantern);

            this.tweens.add({
                targets: lantern,
                scale: 1,
                duration: 500,
                delay: i * 100,
                ease: 'Back.easeOut'
            });

            // 灯笼摇摆
            this.tweens.add({
                targets: lantern,
                rotation: { from: -0.15, to: 0.15 },
                duration: 1000 + i * 200,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.easeInOut'
            });
        });

        // 主卡片容器
        const container = this.add.container(centerX, centerY);
        container.setDepth(2003);
        container.setScale(0);
        container.setAlpha(0);
        allElements.push(container);

        // 主背景 - 中国红卡片
        const bgWidth = 550;
        const bgHeight = 350 + winners.length * 80;
        const bg = this.add.graphics();

        // 最外层金色发光
        bg.fillStyle(0xffd700, 0.6);
        bg.fillRoundedRect(-bgWidth / 2 - 15, -bgHeight / 2 - 15, bgWidth + 30, bgHeight + 30, 20);

        // 红色主背景
        bg.fillStyle(0xCC0000, 1);
        bg.fillRoundedRect(-bgWidth / 2, -bgHeight / 2, bgWidth, bgHeight, 15);

        // 金色内边框
        bg.lineStyle(6, 0xffd700, 1);
        bg.strokeRoundedRect(-bgWidth / 2 + 15, -bgHeight / 2 + 15, bgWidth - 30, bgHeight - 30, 10);

        // 金色装饰角
        const cornerSize = 30;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy]) => {
            const cx = dx * (bgWidth / 2 - 25);
            const cy = dy * (bgHeight / 2 - 25);
            bg.fillStyle(0xffd700, 1);
            bg.fillCircle(cx, cy, 8);
        });

        container.add(bg);

        // 顶部福字
        const fuChar = this.add.text(0, -bgHeight / 2 - 50, '福', {
            fontSize: '72px',
            fontFamily: 'serif',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#8B0000',
            strokeThickness: 6
        });
        fuChar.setOrigin(0.5, 0.5);
        container.add(fuChar);

        // 福字旋转闪烁
        this.tweens.add({
            targets: fuChar,
            scale: { from: 1, to: 1.2 },
            duration: 500,
            yoyo: true,
            repeat: -1
        });

        // 恭喜发财标题
        const title = this.add.text(0, -bgHeight / 2 + 60, '🐉 恭喜发财 🐉', {
            fontSize: '48px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#8B0000',
            strokeThickness: 5
        });
        title.setOrigin(0.5, 0.5);
        container.add(title);

        // 副标题
        const subtitle = this.add.text(0, -bgHeight / 2 + 115, '✨ 新年大吉 好运连连 ✨', {
            fontSize: '24px',
            fontFamily: 'Arial',
            color: '#ffec8b'
        });
        subtitle.setOrigin(0.5, 0.5);
        container.add(subtitle);

        // 中奖者展示
        winners.forEach((winner, index) => {
            const nameY = -bgHeight / 2 + 180 + index * 90;

            // 红包背景
            const nameBg = this.add.graphics();
            nameBg.fillStyle(0x8B0000, 0.8);
            nameBg.fillRoundedRect(-200, nameY - 35, 400, 70, 35);
            nameBg.lineStyle(3, 0xffd700, 1);
            nameBg.strokeRoundedRect(-200, nameY - 35, 400, 70, 35);
            container.add(nameBg);

            // 红包图标
            const hongbao = this.add.text(-170, nameY, '🧧', { fontSize: '42px' });
            hongbao.setOrigin(0.5, 0.5);
            container.add(hongbao);

            // 名字
            const nameText = this.add.text(10, nameY, winner.ballData.name, {
                fontSize: '40px',
                fontFamily: 'Arial',
                fontStyle: 'bold',
                color: '#ffd700',
                stroke: '#000000',
                strokeThickness: 2
            });
            nameText.setOrigin(0.5, 0.5);
            container.add(nameText);

            // 金元宝图标
            const gold = this.add.text(170, nameY, '🥇', { fontSize: '36px' });
            gold.setOrigin(0.5, 0.5);
            container.add(gold);

            // 名字入场动画
            nameText.setAlpha(0);
            nameText.setX(100);
            this.tweens.add({
                targets: nameText,
                alpha: 1,
                x: 10,
                duration: 600,
                delay: 600 + index * 300,
                ease: 'Back.easeOut'
            });

            // 红包和金元宝动画
            this.tweens.add({
                targets: [hongbao, gold],
                scale: { from: 1, to: 1.2 },
                duration: 400,
                yoyo: true,
                repeat: -1,
                delay: index * 150
            });
        });

        // 底部祝福语
        const blessing = this.add.text(0, bgHeight / 2 - 100, '🎊 大吉大利 新年快乐 🎊', {
            fontSize: '22px',
            fontFamily: 'Arial',
            color: '#ffec8b'
        });
        blessing.setOrigin(0.5, 0.5);
        container.add(blessing);

        // 关闭按钮 - 金色
        const closeBtn = this.add.text(0, bgHeight / 2 - 45, '🧨 领取红包 🧨', {
            fontSize: '28px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#8B0000',
            backgroundColor: '#ffd700',
            padding: { x: 40, y: 15 }
        });
        closeBtn.setOrigin(0.5, 0.5);
        closeBtn.setInteractive({ useHandCursor: true });
        container.add(closeBtn);

        closeBtn.on('pointerover', () => {
            this.tweens.add({ targets: closeBtn, scale: 1.1, duration: 100 });
        });
        closeBtn.on('pointerout', () => {
            this.tweens.add({ targets: closeBtn, scale: 1, duration: 100 });
        });
        closeBtn.on('pointerdown', () => {
            // 关闭并清理所有元素
            allElements.forEach(el => {
                this.tweens.add({
                    targets: el,
                    alpha: 0,
                    scale: el === container ? 0 : 1,
                    duration: 400,
                    ease: 'Back.easeIn',
                    onComplete: () => el.destroy()
                });
            });
        });

        // 主卡片入场
        this.tweens.add({
            targets: container,
            scale: 1,
            alpha: 1,
            duration: 800,
            ease: 'Back.easeOut'
        });

        // 满天红包雨和金币
        for (let i = 0; i < 80; i++) {
            this.time.delayedCall(i * 40, () => {
                const item = this.add.text(
                    Phaser.Math.Between(0, this.scale.width),
                    -50,
                    ['🧧', '🧧', '🧧', '💰', '🪙', '✨', '🎊', '🏮'][Phaser.Math.Between(0, 7)],
                    { fontSize: `${Phaser.Math.Between(24, 48)}px` }
                );
                item.setDepth(2005);
                allElements.push(item);

                this.tweens.add({
                    targets: item,
                    y: this.scale.height + 50,
                    x: item.x + (Math.random() - 0.5) * 300,
                    rotation: Math.PI * 3 * (Math.random() > 0.5 ? 1 : -1),
                    duration: 4000 + Math.random() * 2000,
                    onComplete: () => item.destroy()
                });
            });
        }

        // 持续烟花
        const launchFireworks = () => {
            for (let i = 0; i < 8; i++) {
                this.time.delayedCall(i * 200, () => {
                    this.explodeFirework({
                        x: Phaser.Math.Between(100, this.scale.width - 100),
                        y: Phaser.Math.Between(100, this.scale.height - 100)
                    });
                });
            }
        };
        launchFireworks();
        this.time.delayedCall(2000, launchFireworks);
        this.time.delayedCall(4000, launchFireworks);

        // 在中奖者位置特别放烟花
        winners.forEach((winner, index) => {
            this.time.delayedCall(500 + index * 400, () => {
                for (let i = 0; i < 5; i++) {
                    this.time.delayedCall(i * 80, () => {
                        this.explodeFirework({
                            x: winner.x + (Math.random() - 0.5) * 120,
                            y: winner.y + (Math.random() - 0.5) * 120
                        });
                    });
                }
            });
        });
    }

    // 关闭庆祝页面
    closeCelebration() {
        if (this.celebrationElements && this.celebrationElements.length > 0) {
            this.celebrationElements.forEach(el => {
                if (el && el.active) {
                    this.tweens.add({
                        targets: el,
                        alpha: 0,
                        duration: 300,
                        onComplete: () => {
                            if (el && el.destroy) {
                                el.destroy();
                            }
                        }
                    });
                }
            });
            this.celebrationElements = [];
        }
    }

    resetLottery() {
        // 清空独立存储的中奖记录
        this.wonBallIds.clear();

        // 重置所有小球的中奖状态
        this.allBalls.forEach(ball => {
            ball.ballData.hasWon = false;
            this.updateBallHighlight(ball, false);
        });
        console.log('[Display] Lottery reset, won records cleared');
    }

    sendDanmu() {
        const input = document.getElementById('danmuInput');
        const text = input.value.trim();
        if (!text) return;

        // 在屏幕中央显示弹幕
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        const color = Phaser.Display.Color.HSLToColor(Math.random(), 0.8, 0.6).rgba;

        const danmu = this.add.container(centerX, centerY - 100);

        const bg = this.add.graphics();
        const textObj = this.add.text(0, 0, text, {
            fontSize: '24px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: color
        });
        textObj.setOrigin(0.5, 0.5);

        bg.fillStyle(0x000000, 0.6);
        bg.fillRoundedRect(-textObj.width / 2 - 8, -14, textObj.width + 16, 28, 8);

        danmu.add(bg);
        danmu.add(textObj);
        danmu.setDepth(50);
        danmu.createTime = Date.now();
        danmu.target = null; // 无目标，固定位置

        this.danmus.push(danmu);
        input.value = '';
    }

    launchFireworks() {
        // 在屏幕多处绽放烟花
        for (let i = 0; i < 7; i++) {
            this.time.delayedCall(i * 100, () => {
                const x = Phaser.Math.Between(100, this.scale.width - 100);
                const y = Phaser.Math.Between(100, this.scale.height - 100);
                this.explodeFirework({ x, y });
            });
        }
    }

    explodeFirework(fw) {
        const baseHue = Math.random();

        // 主粒子 - 减少数量
        const mainCount = 20;
        for (let i = 0; i < mainCount; i++) {
            const angle = (Math.PI * 2 / mainCount) * i + Math.random() * 0.2;
            const speed = 4 + Math.random() * 3;
            const hue = (baseHue + Math.random() * 0.15) % 1;
            this.particles.push({
                x: fw.x,
                y: fw.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: 4 + Math.random() * 2,
                color: Phaser.Display.Color.HSLToColor(hue, 1, 0.6).color,
                alpha: 1
            });
        }

        // 星星粒子
        const starCount = 6;
        for (let i = 0; i < starCount; i++) {
            const angle = (Math.PI * 2 / starCount) * i;
            const speed = 5 + Math.random() * 2;
            this.particles.push({
                x: fw.x,
                y: fw.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: 3,
                color: 0xffd700,
                alpha: 1,
                isStar: true
            });
        }
    }

    startShake() {
        this.isShaking = true;
        this.shakeTime = 30;
    }

    updateLeaderboard() {
        const allBalls = Array.from(this.allBalls.values());
        allBalls.sort((a, b) => b.ballData.score - a.ballData.score);

        const rankList = document.getElementById('rankList');
        if (rankList) {
            if (allBalls.length === 0) {
                rankList.innerHTML = '<div style="color: #888; text-align: center;">暂无玩家</div>';
                return;
            }
            rankList.innerHTML = allBalls.slice(0, 10).map((ball, index) => {
                const rankIcon = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : (index + 1);
                const colorHex = '#' + ball.ballData.color.toString(16).padStart(6, '0');
                return `<div class="rank-item">
                    <span class="rank">${rankIcon}</span>
                    <span class="name" style="color: ${colorHex}">${ball.ballData.name}</span>
                    <span class="score">${ball.ballData.score}</span>
                </div>`;
            }).join('');
        }
    }

    update(time, delta) {
        // 应用远程控制的速度
        this.applyRemoteVelocities();

        // 检查小球边界
        this.checkBallsBounds();

        // 生成鞭炮
        if (this.firecrackerEnabled && time - this.lastFirecrackerSpawn > CONFIG.FIRECRACKER_SPAWN_RATE) {
            this.spawnFirecracker();
            this.lastFirecrackerSpawn = time;
        }

        // 处理小球碰撞
        this.handleBallCollisions();

        // 大决战模式更新
        if (this.gameMode === 'battle') {
            this.updateBattleMode(time, delta);
        }

        // 检查道具拾取（红包、鞭炮）
        this.checkCollisions();

        // 更新弹幕
        this.updateDanmus();

        // 更新烟花
        this.updateFireworks();

        // 更新抖动
        this.updateShake();

        // 绘制烟花
        this.drawFireworks();
    }

    // 检查所有小球边界
    checkBallsBounds() {
        // 抽奖期间禁止边界检查和反弹
        if (this.isLottery) return;

        const w = this.scale.width;
        const h = this.scale.height;
        const bounce = 0.5;

        this.allBalls.forEach(ball => {
            let bounced = false;

            // 限制小球中心在屏幕内（视觉上小球边缘可以超出屏幕）
            if (ball.x < 0) {
                ball.x = 0;
                if (ball.body && ball.body.velocity.x < 0) {
                    ball.body.velocity.x *= -bounce;
                    bounced = true;
                }
            } else if (ball.x > w) {
                ball.x = w;
                if (ball.body && ball.body.velocity.x > 0) {
                    ball.body.velocity.x *= -bounce;
                    bounced = true;
                }
            }

            if (ball.y < 0) {
                ball.y = 0;
                if (ball.body && ball.body.velocity.y < 0) {
                    ball.body.velocity.y *= -bounce;
                    bounced = true;
                }
            } else if (ball.y > h) {
                ball.y = h;
                if (ball.body && ball.body.velocity.y > 0) {
                    ball.body.velocity.y *= -bounce;
                    bounced = true;
                }
            }
        });
    }

    handleBallCollisions() {
        // 抽奖期间禁止碰撞
        if (this.isLottery) return;

        const balls = Array.from(this.allBalls.values());

        // Ball vs Ball
        for (let i = 0; i < balls.length; i++) {
            for (let j = i + 1; j < balls.length; j++) {
                const ballA = balls[i];
                const ballB = balls[j];

                const dx = ballB.x - ballA.x;
                const dy = ballB.y - ballA.y;
                const distSq = dx * dx + dy * dy;
                const minDist = ballA.ballData.radius + ballB.ballData.radius;
                const minDistSq = minDist * minDist;

                if (distSq < minDistSq && distSq > 0) {
                    // 大决战模式下，分数不同的球不反弹，由 checkBallEating 处理
                    if (this.gameMode === 'battle' && ballA.ballData.score !== ballB.ballData.score) {
                        continue;
                    }

                    const distance = Math.sqrt(distSq);
                    const overlap = minDist - distance;
                    const nx = dx / distance;
                    const ny = dy / distance;

                    if (ballA.body) {
                        ballA.body.velocity.x -= nx * overlap * 15;
                        ballA.body.velocity.y -= ny * overlap * 15;
                    }
                    if (ballB.body) {
                        ballB.body.velocity.x += nx * overlap * 15;
                        ballB.body.velocity.y += ny * overlap * 15;
                    }

                    ballA.x -= nx * overlap * 0.5;
                    ballA.y -= ny * overlap * 0.5;
                    ballB.x += nx * overlap * 0.5;
                    ballB.y += ny * overlap * 0.5;
                }
            }
        }
    }

    checkCollisions() {
        let scoreChanged = false;
        const balls = Array.from(this.allBalls.values());
        const updatedBalls = []; // 记录积分变化的小球

        // 所有小球都可以收集道具
        balls.forEach(ball => {
            const ballX = ball.x;
            const ballY = ball.y;
            const ballRadius = ball.ballData.radius;
            let ballScoreChanged = false;

            // Firecrackers
            for (let i = this.firecrackers.length - 1; i >= 0; i--) {
                const fc = this.firecrackers[i];
                const dx = ballX - fc.x;
                const dy = ballY - fc.y;
                const distSq = dx * dx + dy * dy;
                const minDist = ballRadius + CONFIG.FIRECRACKER_SIZE / 2;

                if (distSq < minDist * minDist) {
                    ball.ballData.score += 1;
                    fc.destroy();
                    this.firecrackers.splice(i, 1);
                    scoreChanged = true;
                    ballScoreChanged = true;
                }
            }

            // Golds
            for (let i = this.golds.length - 1; i >= 0; i--) {
                const gold = this.golds[i];
                // 检查是否可拾取（飞行中的红包不可拾取）
                if (gold.canCollect === false) continue;

                const dx = ballX - gold.x;
                const dy = ballY - gold.y;
                const distSq = dx * dx + dy * dy;
                const minDist = ballRadius + CONFIG.GOLD_SIZE / 2;

                if (distSq < minDist * minDist) {
                    // 能否中奖标志为 N 的小球捡到金币只得 2 分，否则得 5 分
                    ball.ballData.score += ball.ballData.canWin === false ? 2 : 5;
                    gold.destroy();
                    this.golds.splice(i, 1);
                    scoreChanged = true;
                    ballScoreChanged = true;
                }
            }

            // 记录积分变化的小球
            if (ballScoreChanged) {
                updatedBalls.push(ball);
                // 更新小球大小和速度
                this.updateBallSizeAndSpeed(ball);
            }
        });

        if (scoreChanged) {
            this.updateLeaderboard();

            // 发送积分更新给服务器
            const roomId = document.getElementById('roomId')?.value?.trim() || '';
            updatedBalls.forEach(ball => {
                socketManager.send('UPDATE_SCORE', {
                    roomId: roomId,
                    ballIdentity: ball.ballData.id,
                    score: ball.ballData.score
                });
            });
        }
    }

    updateDanmus() {
        const now = Date.now();
        for (let i = this.danmus.length - 1; i >= 0; i--) {
            const danmu = this.danmus[i];
            const elapsed = now - danmu.createTime;

            if (elapsed >= 3000) {
                danmu.destroy();
                this.danmus.splice(i, 1);
            } else {
                // 如果有目标，跟随目标移动
                if (danmu.target) {
                    danmu.setPosition(
                        danmu.target.x,
                        danmu.target.y - danmu.target.ballData.radius - 30
                    );
                }
                danmu.setAlpha(1 - (elapsed / 3000));
            }
        }
    }

    updateFireworks() {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.97;
            p.vy *= 0.97;
            p.alpha -= 0.02;
            p.radius *= 0.98;

            if (p.alpha <= 0) {
                this.particles.splice(i, 1);
            }
        }
    }

    drawFireworks() {
        this.fireworkGraphics.clear();

        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i];

            // 光晕
            this.fireworkGraphics.fillStyle(p.color, p.alpha * 0.3);
            this.fireworkGraphics.fillCircle(p.x, p.y, p.radius * 1.5);

            // 主粒子
            this.fireworkGraphics.fillStyle(p.color, p.alpha);
            this.fireworkGraphics.fillCircle(p.x, p.y, p.radius);

            // 星星中心高亮
            if (p.isStar) {
                this.fireworkGraphics.fillStyle(0xffffff, p.alpha);
                this.fireworkGraphics.fillCircle(p.x, p.y, p.radius * 0.4);
            }
        }
    }

    updateShake() {
        if (this.isShaking && this.shakeTime > 0) {
            const shakeIntensity = 5;

            // Shake all balls
            this.allBalls.forEach(ball => {
                ball.x += (Math.random() - 0.5) * shakeIntensity;
                ball.y += (Math.random() - 0.5) * shakeIntensity;
            });

            this.shakeTime--;
            if (this.shakeTime <= 0) {
                this.isShaking = false;
            }
        }
    }

    // 根据分数更新小球大小和速度
    updateBallSizeAndSpeed(ball) {
        const score = ball.ballData.score;
        const baseRadius = CONFIG.PLAYER_INITIAL_SIZE;
        const baseSpeed = CONFIG.PLAYER_SPEED;

        // 大小：每10分增加5像素，最大为初始的2.5倍
        const newRadius = Math.min(baseRadius + Math.floor(score / 10) * 5, baseRadius * 2.5);

        // 速度：每10分降低10%，最低为初始的40%
        const speedMultiplier = Math.max(1 - Math.floor(score / 10) * 0.1, 0.4);
        ball.ballData.speedMultiplier = speedMultiplier;

        // 只有半径变化时才更新
        if (ball.ballData.radius !== newRadius) {
            ball.ballData.radius = newRadius;

            // 更新物理碰撞体
            if (ball.body) {
                ball.body.setCircle(newRadius, -newRadius, -newRadius);
            }

            // 更新视觉缩放
            const scale = newRadius / baseRadius;
            ball.setScale(scale);

            // 更新名字文字大小（保持相对大小）
            if (ball.nameText) {
                ball.nameText.setFontSize(`${baseRadius * 0.7}px`);
            }

            // 如果已中奖，更新金光效果
            if (ball.ballData.hasWon) {
                this.showWonGlow(ball);
            }
        }
    }

    // ========== 大决战模式方法 ==========

    // 开始大决战模式
    startBattleMode(duration = 5 * 60 * 1000) {
        console.log('[Display] startBattleMode called, current mode:', this.gameMode, 'balls:', this.allBalls.size);

        if (this.gameMode === 'battle') {
            console.log('[Display] Battle mode already active');
            return;
        }

        // 检查是否有小球（至少需要1个）
        if (this.allBalls.size < 1) {
            console.log('[Display] No balls for battle mode');
            return;
        }

        console.log('[Display] Starting battle mode with duration:', duration);
        this.gameMode = 'battle';
        this.battleStartTime = Date.now();
        this.battleDuration = duration;

        // 计算初始边界半径（屏幕对角线的一半）
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;
        this.initialBoundaryRadius = Math.sqrt(centerX * centerX + centerY * centerY);
        this.battleBoundaryRadius = this.initialBoundaryRadius;

        // 创建边界图形
        this.battleBoundary = this.add.graphics();
        this.battleBoundary.setDepth(5);

        // 创建计时器文本
        this.timerText = this.add.text(centerX, 50, '', {
            fontSize: '48px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ff4444',
            stroke: '#000000',
            strokeThickness: 4
        });
        this.timerText.setOrigin(0.5, 0.5);
        this.timerText.setDepth(1000);

        // 创建模式标题
        this.battleTitle = this.add.text(centerX, 100, '大决战模式', {
            fontSize: '32px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#000000',
            strokeThickness: 3
        });
        this.battleTitle.setOrigin(0.5, 0.5);
        this.battleTitle.setDepth(1000);

        // 标题脉冲动画
        this.tweens.add({
            targets: this.battleTitle,
            scale: { from: 1, to: 1.1 },
            duration: 500,
            yoyo: true,
            repeat: -1
        });

        // 播放开始音效
        this.playBattleStartSound();

        // 显示开始提示
        this.showBattleStartAnnouncement();

        // 启动持续鞭炮雨
        this.battleFirecrackerTimer = this.time.addEvent({
            delay: 3000, // 每3秒一波
            callback: () => {
                this.spawnFirecrackerBatch(8); // 每波8个鞭炮
            },
            loop: true
        });
        // 立即触发第一波
        this.spawnFirecrackerBatch(8);
    }

    // 停止大决战模式
    stopBattleMode() {
        if (this.gameMode !== 'battle') return;

        console.log('[Display] Stopping battle mode');
        this.gameMode = 'normal';

        // 停止鞭炮雨
        if (this.battleFirecrackerTimer) {
            this.battleFirecrackerTimer.remove();
            this.battleFirecrackerTimer = null;
        }

        // 清理UI元素
        if (this.battleBoundary) {
            this.battleBoundary.destroy();
            this.battleBoundary = null;
        }
        if (this.timerText) {
            this.timerText.destroy();
            this.timerText = null;
        }
        if (this.battleTitle) {
            this.battleTitle.destroy();
            this.battleTitle = null;
        }

        // 恢复所有小球的边界
        this.allBalls.forEach(ball => {
            if (ball.body) {
                ball.body.setCollideWorldBounds(true);
            }
        });
    }

    // 更新大决战模式
    updateBattleMode(time, delta) {
        const elapsed = Date.now() - this.battleStartTime;
        const remaining = Math.max(0, this.battleDuration - elapsed);
        const progress = elapsed / this.battleDuration;

        // 更新计时器显示
        if (this.timerText) {
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            this.timerText.setText(`${minutes}:${seconds.toString().padStart(2, '0')}`);

            // 最后30秒变红闪烁
            if (remaining <= 30000) {
                this.timerText.setColor('#ff0000');
                this.timerText.setAlpha(0.5 + Math.sin(time / 100) * 0.5);
            }
        }

        // 更新边界半径（线性缩小）
        this.battleBoundaryRadius = this.initialBoundaryRadius -
            (this.initialBoundaryRadius - this.minBoundaryRadius) * Math.min(progress, 1);

        // 绘制边界
        this.drawBattleBoundary();

        // 将小球限制在边界内
        this.constrainBallsToBoundary();

        // 检查小球互吃
        this.checkBallEating();

        // 检查是否只剩一个小球或时间结束
        if (this.allBalls.size <= 1 || remaining <= 0) {
            this.endBattle();
        }
    }

    // 绘制大决战边界
    drawBattleBoundary() {
        if (!this.battleBoundary) return;

        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;
        const radius = this.battleBoundaryRadius;

        this.battleBoundary.clear();

        // 红色警戒边界
        this.battleBoundary.lineStyle(4, 0xff0000, 0.8);
        this.battleBoundary.strokeCircle(centerX, centerY, radius);

        // 脉冲发光边界
        const pulseAlpha = 0.3 + Math.sin(Date.now() / 200) * 0.2;
        this.battleBoundary.lineStyle(8, 0xff4444, pulseAlpha);
        this.battleBoundary.strokeCircle(centerX, centerY, radius + 5);

        // 外圈金色边框
        this.battleBoundary.lineStyle(2, 0xffd700, 0.6);
        this.battleBoundary.strokeCircle(centerX, centerY, radius + 12);
    }

    // 将小球限制在边界内
    constrainBallsToBoundary() {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;
        const radius = this.battleBoundaryRadius;

        this.allBalls.forEach(ball => {
            const dx = ball.x - centerX;
            const dy = ball.y - centerY;
            const distance = Math.sqrt(dx * dx + dy * dy);
            const ballRadius = ball.ballData.radius;

            // 如果小球超出边界
            if (distance + ballRadius > radius) {
                // 计算边界上的位置
                const maxDist = radius - ballRadius;
                const ratio = maxDist / distance;
                ball.x = centerX + dx * ratio;
                ball.y = centerY + dy * ratio;

                // 反弹速度
                if (ball.body) {
                    const nx = dx / distance;
                    const ny = dy / distance;
                    const dot = ball.body.velocity.x * nx + ball.body.velocity.y * ny;
                    if (dot > 0) {
                        ball.body.velocity.x -= 2 * dot * nx;
                        ball.body.velocity.y -= 2 * dot * ny;
                    }
                }
            }
        });
    }

    // 检查小球互吃
    checkBallEating() {
        const balls = Array.from(this.allBalls.values());
        const toRemove = [];

        for (let i = 0; i < balls.length; i++) {
            for (let j = i + 1; j < balls.length; j++) {
                const ballA = balls[i];
                const ballB = balls[j];

                // 跳过已标记删除的小球
                if (toRemove.includes(ballA) || toRemove.includes(ballB)) continue;

                const dx = ballB.x - ballA.x;
                const dy = ballB.y - ballA.y;
                const distSq = dx * dx + dy * dy;
                const minDist = ballA.ballData.radius + ballB.ballData.radius;

                // 碰撞检测 - 碰到就触发吃
                if (distSq < minDist * minDist) {
                    const scoreA = ballA.ballData.score;
                    const scoreB = ballB.ballData.score;

                    if (scoreA === scoreB) continue; // 同分不吃

                    // 大分吃小分
                    const winner = scoreA > scoreB ? ballA : ballB;
                    const loser = scoreA > scoreB ? ballB : ballA;

                    // 胜者获得败者的积分
                    winner.ballData.score += loser.ballData.score;

                    // 使用统一的方法更新大小（与正常模式一致）
                    this.updateBallSizeAndSpeed(winner);

                    // 标记败者删除
                    toRemove.push(loser);

                    // 吃掉特效
                    this.showEatEffect(winner, loser);
                }
            }
        }

        // 删除被吃的小球
        toRemove.forEach(ball => {
            this.deleteBall(ball.ballData.id);
        });

        // 如果有小球被吃，更新排行榜
        if (toRemove.length > 0) {
            this.updateLeaderboard();
        }
    }

    // 吃掉特效
    showEatEffect(winner, loser) {
        const x = loser.x;
        const y = loser.y;

        // 播放吃掉音效
        const audio = new Audio('/bianpaosheng.wav');
        audio.volume = 0.3;
        audio.play().catch(() => {});

        // 爆炸粒子
        for (let i = 0; i < 12; i++) {
            const angle = (Math.PI * 2 / 12) * i;
            const speed = 3 + Math.random() * 2;
            this.particles.push({
                x: x,
                y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: 4,
                color: loser.ballData.color,
                alpha: 1
            });
        }

        // 显示 "+分数" 提示
        const scoreText = this.add.text(winner.x, winner.y - winner.ballData.radius - 30,
            `+${loser.ballData.score}`, {
            fontSize: '32px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#00ff00',
            stroke: '#000000',
            strokeThickness: 3
        });
        scoreText.setOrigin(0.5, 0.5);
        scoreText.setDepth(100);

        this.tweens.add({
            targets: scoreText,
            y: scoreText.y - 50,
            alpha: 0,
            duration: 1000,
            ease: 'Quad.easeOut',
            onComplete: () => scoreText.destroy()
        });

        // 胜者跳动效果
        this.tweens.add({
            targets: winner,
            scaleX: winner.scaleX * 1.3,
            scaleY: winner.scaleY * 1.3,
            duration: 150,
            yoyo: true,
            ease: 'Quad.easeOut'
        });
    }

    // 大决战结束
    endBattle() {
        if (this.gameMode !== 'battle') return;

        console.log('[Display] Battle ended');

        // 找出胜利者（剩余小球中积分最高的）
        const balls = Array.from(this.allBalls.values());
        let winner = null;
        if (balls.length > 0) {
            winner = balls.reduce((a, b) => a.ballData.score > b.ballData.score ? a : b);
        }

        // 停止大决战模式
        this.stopBattleMode();

        // 显示获奖页面
        if (winner) {
            this.showBattleWinner(winner);
        }
    }

    // 显示大决战胜利者
    showBattleWinner(winner) {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 播放胜利音效
        const audio = new Audio('/bianpaosheng.wav');
        audio.volume = 0.8;
        audio.play().catch(() => {});

        // 清除之前的庆祝元素
        this.closeCelebration();

        const allElements = [];
        this.celebrationElements = allElements;

        // 背景遮罩
        const overlay = this.add.graphics();
        overlay.fillGradientStyle(0x1a0a30, 0x1a0a30, 0x3a1a50, 0x3a1a50, 0.95);
        overlay.fillRect(0, 0, this.scale.width, this.scale.height);
        overlay.setDepth(2000);
        overlay.setAlpha(0);
        allElements.push(overlay);

        this.tweens.add({
            targets: overlay,
            alpha: 1,
            duration: 500
        });

        // 光芒效果
        const raysContainer = this.add.container(centerX, centerY);
        raysContainer.setDepth(2001);
        allElements.push(raysContainer);

        const rays = this.add.graphics();
        for (let i = 0; i < 12; i++) {
            const angle = (Math.PI * 2 / 12) * i;
            rays.fillStyle(0xffd700, 0.3);
            rays.beginPath();
            rays.moveTo(0, 0);
            rays.lineTo(Math.cos(angle - 0.15) * 1000, Math.sin(angle - 0.15) * 1000);
            rays.lineTo(Math.cos(angle + 0.15) * 1000, Math.sin(angle + 0.15) * 1000);
            rays.closePath();
            rays.fill();
        }
        raysContainer.add(rays);

        this.tweens.add({
            targets: raysContainer,
            rotation: Math.PI * 2,
            duration: 20000,
            repeat: -1
        });

        // 主容器
        const container = this.add.container(centerX, centerY);
        container.setDepth(2003);
        container.setScale(0);
        container.setAlpha(0);
        allElements.push(container);

        // 主背景卡片
        const bgWidth = 600;
        const bgHeight = 450;
        const bg = this.add.graphics();

        // 金色发光
        bg.fillStyle(0xffd700, 0.5);
        bg.fillRoundedRect(-bgWidth / 2 - 20, -bgHeight / 2 - 20, bgWidth + 40, bgHeight + 40, 25);

        // 深紫色背景
        bg.fillStyle(0x2a1a4a, 1);
        bg.fillRoundedRect(-bgWidth / 2, -bgHeight / 2, bgWidth, bgHeight, 20);

        // 金色边框
        bg.lineStyle(6, 0xffd700, 1);
        bg.strokeRoundedRect(-bgWidth / 2 + 10, -bgHeight / 2 + 10, bgWidth - 20, bgHeight - 20, 15);

        container.add(bg);

        // 皇冠
        const crown = this.add.text(0, -bgHeight / 2 - 40, '👑', { fontSize: '80px' });
        crown.setOrigin(0.5, 0.5);
        container.add(crown);

        this.tweens.add({
            targets: crown,
            y: crown.y - 10,
            duration: 500,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // 标题
        const title = this.add.text(0, -bgHeight / 2 + 70, '大决战冠军', {
            fontSize: '52px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffd700',
            stroke: '#000000',
            strokeThickness: 5
        });
        title.setOrigin(0.5, 0.5);
        container.add(title);

        // 胜利者名字
        const winnerName = this.add.text(0, -20, winner.ballData.name, {
            fontSize: '64px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#ffd700',
            strokeThickness: 6
        });
        winnerName.setOrigin(0.5, 0.5);
        container.add(winnerName);

        // 名字入场动画
        winnerName.setAlpha(0);
        winnerName.setScale(0.5);
        this.tweens.add({
            targets: winnerName,
            alpha: 1,
            scale: 1,
            duration: 800,
            delay: 500,
            ease: 'Back.easeOut'
        });

        // 分数显示
        const scoreDisplay = this.add.text(0, 70, `最终积分: ${winner.ballData.score}`, {
            fontSize: '36px',
            fontFamily: 'Arial',
            color: '#ffec8b'
        });
        scoreDisplay.setOrigin(0.5, 0.5);
        container.add(scoreDisplay);

        // 装饰
        const decorations = ['🏆', '⭐', '🎉', '🎊'];
        decorations.forEach((emoji, i) => {
            const angle = (Math.PI * 2 / 4) * i + Math.PI / 4;
            const radius = 180;
            const deco = this.add.text(
                Math.cos(angle) * radius,
                Math.sin(angle) * radius,
                emoji,
                { fontSize: '48px' }
            );
            deco.setOrigin(0.5, 0.5);
            container.add(deco);

            this.tweens.add({
                targets: deco,
                scale: { from: 1, to: 1.3 },
                duration: 400,
                yoyo: true,
                repeat: -1,
                delay: i * 100
            });
        });

        // 关闭按钮
        const closeBtn = this.add.text(0, bgHeight / 2 - 60, '确定', {
            fontSize: '32px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#2a1a4a',
            backgroundColor: '#ffd700',
            padding: { x: 60, y: 15 }
        });
        closeBtn.setOrigin(0.5, 0.5);
        closeBtn.setInteractive({ useHandCursor: true });
        container.add(closeBtn);

        closeBtn.on('pointerover', () => {
            this.tweens.add({ targets: closeBtn, scale: 1.1, duration: 100 });
        });
        closeBtn.on('pointerout', () => {
            this.tweens.add({ targets: closeBtn, scale: 1, duration: 100 });
        });
        closeBtn.on('pointerdown', () => {
            allElements.forEach(el => {
                this.tweens.add({
                    targets: el,
                    alpha: 0,
                    scale: el === container ? 0 : 1,
                    duration: 400,
                    ease: 'Back.easeIn',
                    onComplete: () => el.destroy()
                });
            });
        });

        // 主卡片入场
        this.tweens.add({
            targets: container,
            scale: 1,
            alpha: 1,
            duration: 800,
            ease: 'Back.easeOut'
        });

        // 彩带和星星雨
        for (let i = 0; i < 100; i++) {
            this.time.delayedCall(i * 30, () => {
                const item = this.add.text(
                    Phaser.Math.Between(0, this.scale.width),
                    -50,
                    ['⭐', '✨', '🎊', '🎉', '💫', '🌟'][Phaser.Math.Between(0, 5)],
                    { fontSize: `${Phaser.Math.Between(20, 40)}px` }
                );
                item.setDepth(2005);
                allElements.push(item);

                this.tweens.add({
                    targets: item,
                    y: this.scale.height + 50,
                    x: item.x + (Math.random() - 0.5) * 200,
                    rotation: Math.PI * 4 * (Math.random() > 0.5 ? 1 : -1),
                    duration: 3000 + Math.random() * 2000,
                    onComplete: () => item.destroy()
                });
            });
        }

        // 烟花
        const launchFireworks = () => {
            for (let i = 0; i < 10; i++) {
                this.time.delayedCall(i * 150, () => {
                    this.explodeFirework({
                        x: Phaser.Math.Between(100, this.scale.width - 100),
                        y: Phaser.Math.Between(100, this.scale.height - 100)
                    });
                });
            }
        };
        launchFireworks();
        this.time.delayedCall(2000, launchFireworks);
    }

    // 播放大决战开始音效
    playBattleStartSound() {
        const audio = new Audio('/bianpaosheng.wav');
        audio.volume = 0.6;
        audio.play().catch(() => {});
    }

    // 显示大决战开始公告
    showBattleStartAnnouncement() {
        const centerX = this.scale.width / 2;
        const centerY = this.scale.height / 2;

        // 大标题
        const announcement = this.add.text(centerX, centerY, '大决战开始!', {
            fontSize: '96px',
            fontFamily: 'Arial',
            fontStyle: 'bold',
            color: '#ff4444',
            stroke: '#000000',
            strokeThickness: 8
        });
        announcement.setOrigin(0.5, 0.5);
        announcement.setDepth(3000);
        announcement.setScale(0);
        announcement.setAlpha(0);

        // 入场动画
        this.tweens.add({
            targets: announcement,
            scale: 1,
            alpha: 1,
            duration: 500,
            ease: 'Back.easeOut',
            onComplete: () => {
                // 保持显示后消失
                this.time.delayedCall(1500, () => {
                    this.tweens.add({
                        targets: announcement,
                        scale: 2,
                        alpha: 0,
                        duration: 500,
                        ease: 'Quad.easeIn',
                        onComplete: () => announcement.destroy()
                    });
                });
            }
        });

        // 副标题
        const subtitle = this.add.text(centerX, centerY + 80, '大球吃小球，最后一个获胜!', {
            fontSize: '32px',
            fontFamily: 'Arial',
            color: '#ffd700',
            stroke: '#000000',
            strokeThickness: 3
        });
        subtitle.setOrigin(0.5, 0.5);
        subtitle.setDepth(3000);
        subtitle.setAlpha(0);

        this.tweens.add({
            targets: subtitle,
            alpha: 1,
            duration: 500,
            delay: 300,
            onComplete: () => {
                this.time.delayedCall(1800, () => {
                    this.tweens.add({
                        targets: subtitle,
                        alpha: 0,
                        duration: 300,
                        onComplete: () => subtitle.destroy()
                    });
                });
            }
        });

        // 震动效果
        this.startShake();

        // 边缘烟花
        for (let i = 0; i < 8; i++) {
            this.time.delayedCall(i * 100, () => {
                this.explodeFirework({
                    x: Phaser.Math.Between(50, this.scale.width - 50),
                    y: Phaser.Math.Between(50, this.scale.height - 50)
                });
            });
        }
    }
}
