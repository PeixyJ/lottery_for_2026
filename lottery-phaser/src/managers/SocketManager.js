/**
 * Socket Manager - Display End
 * 显示端 Socket 管理器
 *
 * 架构: 客户端(摇杆) -> 服务器 -> 显示端(本端)
 * 显示端只接收服务器转发的控制指令，不主动发送位置
 */

class SocketManager {
    constructor() {
        this.socket = null;
        this.url = null;
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 3000;
        this.eventHandlers = new Map();

        // 玩家绑定映射: odId -> ballName
        this.playerBindings = new Map();
    }

    /**
     * 连接服务器
     * @param {string} url - WebSocket 服务器地址
     * @returns {Promise<void>}
     */
    connect(url) {
        return new Promise((resolve, reject) => {
            if (this.isConnected) {
                resolve();
                return;
            }

            this.url = url;

            try {
                this.socket = new WebSocket(url);

                this.socket.onopen = () => {
                    console.log('[Display] Connected to server');
                    this.isConnected = true;
                    this.reconnectAttempts = 0;

                    // 注册为显示端
                    this.send('register', { role: 'display' });

                    this.emit('connected');
                    resolve();
                };

                this.socket.onclose = (event) => {
                    console.log('[Display] Disconnected:', event.code, event.reason);
                    this.isConnected = false;
                    this.emit('disconnected', { code: event.code, reason: event.reason });
                    this.attemptReconnect();
                };

                this.socket.onerror = (error) => {
                    console.error('[Display] Connection error:', error);
                    this.emit('error', error);
                    reject(error);
                };

                this.socket.onmessage = (event) => {
                    this.handleMessage(event.data);
                };

            } catch (error) {
                console.error('[Display] Failed to create WebSocket:', error);
                reject(error);
            }
        });
    }

    /**
     * 断开连接
     */
    disconnect() {
        if (this.socket) {
            this.socket.close();
            this.socket = null;
            this.isConnected = false;
            this.reconnectAttempts = this.maxReconnectAttempts;
        }
    }

    /**
     * 尝试重连
     */
    attemptReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.log('[Display] Max reconnect attempts reached');
            this.emit('reconnectFailed');
            return;
        }

        this.reconnectAttempts++;
        console.log(`[Display] Reconnecting (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);

        setTimeout(() => {
            if (!this.isConnected && this.url) {
                this.connect(this.url).catch(() => {});
            }
        }, this.reconnectDelay);
    }

    /**
     * 发送消息到服务器
     */
    send(type, data = {}) {
        const message = JSON.stringify({ type, data, timestamp: Date.now() });

        if (this.isConnected && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(message);
        }
    }

    /**
     * 处理服务器消息
     */
    handleMessage(rawData) {
        console.log('[Display] Raw message:', rawData);

        try {
            const message = JSON.parse(rawData);
            console.log('[Display] Parsed message:', JSON.stringify(message, null, 2));

            const { type, data, payload } = message;
            // 支持 data 或 payload 两种格式
            this.emit(type, payload || data);

        } catch (error) {
            console.error('[Display] Failed to parse message:', error);
        }
    }

    /**
     * 注册事件处理器
     */
    on(event, handler) {
        if (!this.eventHandlers.has(event)) {
            this.eventHandlers.set(event, []);
        }
        this.eventHandlers.get(event).push(handler);
    }

    /**
     * 移除事件处理器
     */
    off(event, handler) {
        if (!this.eventHandlers.has(event)) return;

        const handlers = this.eventHandlers.get(event);
        const index = handlers.indexOf(handler);
        if (index !== -1) {
            handlers.splice(index, 1);
        }
    }

    /**
     * 触发事件
     */
    emit(event, data) {
        if (!this.eventHandlers.has(event)) return;

        this.eventHandlers.get(event).forEach(handler => {
            try {
                handler(data);
            } catch (error) {
                console.error(`[Display] Error in handler for '${event}':`, error);
            }
        });
    }

    // ========== 显示端专用方法 ==========

    /**
     * 绑定玩家到小球
     */
    bindPlayer(odId, ballName) {
        this.playerBindings.set(odId, ballName);
    }

    /**
     * 解绑玩家
     */
    unbindPlayer(odId) {
        this.playerBindings.delete(odId);
    }

    /**
     * 获取玩家绑定的小球
     */
    getBoundBall(odId) {
        return this.playerBindings.get(odId);
    }

    /**
     * 获取所有绑定
     */
    getAllBindings() {
        return this.playerBindings;
    }
}

// 导出单例
const socketManager = new SocketManager();
export default socketManager;

export { SocketManager };
