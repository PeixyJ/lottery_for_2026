# 年会抽奖系统

一个实时互动的年会抽奖系统，支持多人在线参与、大屏展示、抽奖和大决战等功能。

## 项目结构

```
lottery_for_2026/
├── lottery-service/   # Spring Boot 后端服务
├── lottery-admin/     # React 管理控制台
├── lottery-user/      # React 用户端
└── lottery-phaser/    # Phaser 3 大屏显示端
```

## 系统架构

```
┌─────────────────┐     WebSocket      ┌──────────────────┐
│  lottery-admin  │────────────────────│                  │
│  (React 控制台)  │     REST API       │  lottery-service │
└─────────────────┘                    │  (Spring Boot)   │
                                       │                  │
┌─────────────────┐     WebSocket      │  端口: 8080      │
│  lottery-user   │────────────────────│                  │
│  (React 玩家端)  │     /user          │  WebSocket:      │
└─────────────────┘                    │  /user - 用户端   │
                                       │  /display - 显示端│
┌─────────────────┐     WebSocket      │                  │
│ lottery-phaser  │────────────────────│                  │
│ (Phaser 大屏)   │     /display       └──────────────────┘
└─────────────────┘
```

## 功能特性

- **小球互动**: 用户通过手机控制大屏上的专属小球（移动、跳跃、抖动）
- **实时抽奖**: 管理员可发起抽奖，随机抽取幸运用户
- **大决战模式**: 小球碰撞吞噬，分高者获胜
- **特效系统**: 烟花、鞭炮雨、财神驾到等节日特效
- **弹幕消息**: 用户可发送弹幕显示在大屏

## 技术栈

| 模块 | 技术 |
|------|------|
| 后端 | Java 21, Spring Boot 3.2.1, Spring WebSocket, Lombok |
| Admin 控制台 | React 19, TypeScript, Vite 7 |
| 用户端 | React 19, TypeScript, Vite 7 |
| 大屏显示 | Phaser 3.90, QRCode |
| 部署 | Docker, Docker Compose |

## 快速开始

### 环境要求

- Java 21+
- Node.js 18+
- Maven 3.8+
- Docker & Docker Compose (可选)

### 启动后端服务

```bash
cd lottery-service
mvn spring-boot:run
```

或使用 Docker:

```bash
cd lottery-service
docker-compose up --build
```

### 启动前端应用

**Admin 控制台 (端口 10522)**
```bash
cd lottery-admin
npm install
npm run dev
```

**用户端 (端口 10413)**
```bash
cd lottery-user
npm install
npm run dev
```

**Phaser 大屏 (端口 3000)**
```bash
cd lottery-phaser
npm install
npm run dev
```

## 端口配置

| 服务 | 端口 |
|------|------|
| lottery-service | 8080 |
| lottery-admin | 10522 |
| lottery-user | 10413 |
| lottery-phaser | 3000 |

## WebSocket 消息类型

### 小球管理
- `CREATE_BALL` - 创建小球
- `DELETE_BALL` - 删除小球

### 小球控制
- `MOVE_BALL` - 移动小球
- `JUMP_BALL` - 小球跳跃
- `JITTER_BALL` - 小球抖动
- `STOP_BALL` - 停止小球

### 特效与互动
- `FIREWORK_BALL` - 烟花特效
- `MESSAGE_BALL` - 弹幕消息
- `START_FIRECRACKER_RAIN` / `STOP_FIRECRACKER_RAIN` - 鞭炮雨
- `FLYING_PHOTO` - 财神驾到

### 抽奖系统
- `START_LOTTERY` - 开始抽奖
- `RESET_LOTTERY` - 重置抽奖

### 大决战模式
- `START_BATTLE` - 开始大决战
- `STOP_BATTLE` - 停止大决战
- `UPDATE_SCORE` / `GET_SCORE` - 分数管理

## 游戏机制

### 小球成长
- 基础半径: 40 像素
- 每 10 分增加 5 像素
- 最大为初始大小的 2.5 倍 (100 像素)
- 达到 **120 分**后大小不再变化

### 速度变化
- 每 10 分速度降低 10%
- 最低为初始速度的 40%

## 生产构建

```bash
# 后端
cd lottery-service && mvn clean package -DskipTests -B

# 前端
cd lottery-admin && npm run build
cd lottery-user && npm run build
cd lottery-phaser && npm run build
```

## License

MIT
