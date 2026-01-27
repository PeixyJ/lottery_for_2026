# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

这是一个实时年会抽奖系统，包含以下组件：
- **lottery-service**: Spring Boot 后端 WebSocket 服务器
- **lottery-admin**: React 管理控制台（控制特效、抽奖、大决战）
- **lottery-user**: React 用户端（玩家加入房间、控制小球）
- **lottery-phaser**: Phaser 3 游戏引擎（大屏显示端）

## 常用命令

### 后端 (lottery-service)
```bash
# 构建
cd lottery-service && mvn clean package -DskipTests -B

# 运行
cd lottery-service && mvn spring-boot:run

# Docker 构建与运行
cd lottery-service && docker-compose up --build
```

### 前端应用

**Admin 控制台 (端口 10522)**
```bash
cd lottery-admin && npm install && npm run dev
npm run build    # 生产构建
npm run lint     # ESLint 检查
```

**用户端 (端口 10413)**
```bash
cd lottery-user && npm install && npm run dev
npm run build
npm run lint
```

**Phaser 游戏端 (端口 3000)**
```bash
cd lottery-phaser && npm install && npm run dev
npm run build
```

## 架构

```
┌─────────────────┐     WebSocket      ┌──────────────────┐
│  lottery-admin  │────────────────────│                  │
│  (React 控制台)  │     REST API       │  lottery-service │
└─────────────────┘                    │  (Spring Boot)   │
                                       │                  │
┌─────────────────┐     WebSocket      │  WebSocket:      │
│  lottery-user   │────────────────────│  /user - 用户端   │
│  (React 玩家端)  │     /user          │  /display - 显示端│
└─────────────────┘                    │                  │
                                       │  REST:           │
┌─────────────────┐     WebSocket      │  /display/*      │
│ lottery-phaser  │────────────────────│                  │
│ (Phaser 大屏)   │     /display       └──────────────────┘
└─────────────────┘
```

### 通信流程
1. **Admin** 通过 REST API 发送控制命令到后端
2. **后端** 通过 WebSocket 广播到所有 Display 客户端（Phaser 大屏）
3. **User** 通过 WebSocket 发送操作指令（移动、跳跃、抖动、烟花）
4. **后端** 转发用户操作到 Display 端进行渲染

### WebSocket 消息类型
- `CREATE_BALL` / `DELETE_BALL` - 小球管理
- `MOVE_BALL` / `JUMP_BALL` / `JITTER_BALL` / `STOP_BALL` - 小球控制
- `FIREWORK_BALL` / `MESSAGE_BALL` - 特效与弹幕
- `START_LOTTERY` / `RESET_LOTTERY` - 抽奖控制
- `START_BATTLE` / `STOP_BATTLE` - 大决战模式
- `START_FIRECRACKER_RAIN` / `STOP_FIRECRACKER_RAIN` - 鞭炮雨
- `FLYING_PHOTO` - 财神驾到
- `UPDATE_SCORE` / `GET_SCORE` - 分数管理

### 关键配置
- 后端服务器: 端口 8080
- WebSocket 端点: `/user` (用户端), `/display` (显示端)
- Redis 用于分数缓存和房间状态管理

## 技术栈

- **后端**: Java 21, Spring Boot 3.2.1, Spring WebSocket, Lombok
- **前端**: React 19, TypeScript, Vite 7
- **游戏**: Phaser 3.90, QRCode
- **部署**: Docker, Docker Compose
