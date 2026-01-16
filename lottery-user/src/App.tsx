import { useState, useEffect, useCallback, useRef } from 'react'
import { pinyin } from 'pinyin-pro'
import './App.css'

// 生成随机颜色
function generateRandomColor(): string {
  const colors = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
    '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
    '#F8B500', '#FF6F61', '#6B5B95', '#88B04B', '#F7CAC9'
  ]
  return colors[Math.floor(Math.random() * colors.length)]
}

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

type MessageType = 'MOVE_BALL' | 'JUMP_BALL' | 'JITTER_BALL' | 'FIREWORK_BALL' | 'MESSAGE_BALL' | 'STOP_BALL' | 'GET_SCORE'

interface BallMessage {
  type: MessageType
  payload: Record<string, unknown>
}

function App() {
  const [roomId, setRoomId] = useState('1301')
  const [nickname, setNickname] = useState(() => {
    return localStorage.getItem('nickname') || ''
  })
  const [ballIdentity, setBallIdentity] = useState(() => {
    return localStorage.getItem('ballIdentity') || ''
  })
  const [color, setColor] = useState(generateRandomColor)
  const [status, setStatus] = useState<ConnectionStatus>('disconnected')
  const [message, setMessage] = useState('')
  const [isJoined, setIsJoined] = useState(false)
  const [textMessage, setTextMessage] = useState('')
  const wsRef = useRef<WebSocket | null>(null)
  const joystickRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [joystickPos, setJoystickPos] = useState({ x: 0, y: 0 })
  const moveIntervalRef = useRef<number | null>(null)
  const [fireworkCooldown, setFireworkCooldown] = useState(0)
  const [jumpCooldown, setJumpCooldown] = useState(false)
  const [jitterCooldown, setJitterCooldown] = useState(false)
  const [score, setScore] = useState(0)
  const scoreIntervalRef = useRef<number | null>(null)

  // Socket 配置相关状态
  const [socketHost, setSocketHost] = useState(() => {
    return localStorage.getItem('socketHost') || 'lottery-server.eternalcloud.cn'
  })
  const [showSettings, setShowSettings] = useState(false)
  const [tempSocketHost, setTempSocketHost] = useState(socketHost)

  const sendMessage = useCallback((msg: BallMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg))
    }
  }, [])

  const handleJump = useCallback(() => {
    if (jumpCooldown) return
    sendMessage({ type: 'JUMP_BALL', payload: {} })
    setJumpCooldown(true)
    setTimeout(() => setJumpCooldown(false), 1000)
  }, [sendMessage, jumpCooldown])

  const handleJitter = useCallback(() => {
    if (jitterCooldown) return
    sendMessage({ type: 'JITTER_BALL', payload: {} })
    setJitterCooldown(true)
    setTimeout(() => setJitterCooldown(false), 1000)
  }, [sendMessage, jitterCooldown])

  const handleFirework = useCallback(() => {
    if (fireworkCooldown > 0) return
    sendMessage({ type: 'FIREWORK_BALL', payload: {} })
    setFireworkCooldown(5)
  }, [sendMessage, fireworkCooldown])

  // 缓存昵称和身份标识
  useEffect(() => {
    if (nickname) {
      localStorage.setItem('nickname', nickname)
    }
  }, [nickname])

  useEffect(() => {
    if (ballIdentity) {
      localStorage.setItem('ballIdentity', ballIdentity)
    }
  }, [ballIdentity])

  // 烟花冷却倒计时
  useEffect(() => {
    if (fireworkCooldown > 0) {
      const timer = setTimeout(() => {
        setFireworkCooldown(fireworkCooldown - 1)
      }, 1000)
      return () => clearTimeout(timer)
    }
  }, [fireworkCooldown])

  const handleSendTextMessage = useCallback(() => {
    if (textMessage.trim()) {
      sendMessage({ type: 'MESSAGE_BALL', payload: { content: textMessage.trim() } })
      setTextMessage('')
    }
  }, [textMessage, sendMessage])

  const handleMove = useCallback((x: number, z: number) => {
    sendMessage({ type: 'MOVE_BALL', payload: { x, z } })
  }, [sendMessage])

  // 摇杆控制
  const handleJoystickStart = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleJoystickMove = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    if (!isDragging || !joystickRef.current) return

    const rect = joystickRef.current.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2

    let clientX: number, clientY: number
    if ('touches' in e) {
      clientX = e.touches[0].clientX
      clientY = e.touches[0].clientY
    } else {
      clientX = e.clientX
      clientY = e.clientY
    }

    const maxRadius = rect.width / 2 - 25
    let deltaX = clientX - centerX
    let deltaY = clientY - centerY

    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
    if (distance > maxRadius) {
      deltaX = (deltaX / distance) * maxRadius
      deltaY = (deltaY / distance) * maxRadius
    }

    setJoystickPos({ x: deltaX, y: deltaY })

    // 计算移动方向 (归一化到 -0.5 到 0.5 的范围，向右旋转45度)
    const cos45 = 0.707
    const normalizedX = ((deltaX + deltaY) * cos45 / maxRadius) * 0.5
    const normalizedZ = ((deltaY - deltaX) * cos45 / maxRadius) * 0.5

    // 发送移动消息
    handleMove(normalizedX, normalizedZ)
  }, [isDragging, handleMove])

  const handleJoystickEnd = useCallback(() => {
    setIsDragging(false)
    setJoystickPos({ x: 0, y: 0 })
    if (moveIntervalRef.current) {
      clearInterval(moveIntervalRef.current)
      moveIntervalRef.current = null
    }
    sendMessage({ type: 'STOP_BALL', payload: {} })
  }, [sendMessage])

  useEffect(() => {
    if (isDragging && joystickPos.x !== 0 || joystickPos.y !== 0) {
      if (moveIntervalRef.current) {
        clearInterval(moveIntervalRef.current)
      }
      moveIntervalRef.current = window.setInterval(() => {
        const maxRadius = 50
        const cos45 = 0.707
        const normalizedX = ((joystickPos.x + joystickPos.y) * cos45 / maxRadius) * 0.5
        const normalizedZ = ((joystickPos.y - joystickPos.x) * cos45 / maxRadius) * 0.5
        if (normalizedX !== 0 || normalizedZ !== 0) {
          handleMove(normalizedX, normalizedZ)
        }
      }, 100)
    }
    return () => {
      if (moveIntervalRef.current) {
        clearInterval(moveIntervalRef.current)
      }
    }
  }, [isDragging, joystickPos, handleMove])

  const connectWebSocket = useCallback(() => {
    if (!roomId.trim() || !nickname.trim() || !ballIdentity.trim()) {
      setMessage('请输入房间号、昵称和身份标识')
      return
    }

    setStatus('connecting')
    setMessage('正在连接...')

    const params = new URLSearchParams({
      ballIdentity: ballIdentity.trim(),
      nickname: nickname.trim(),
      color: color,
      image: '',
      roomId: roomId.trim()
    })

    const wsUrl = `ws://${socketHost}/user?${params.toString()}`

    try {
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        setStatus('connected')
        setMessage('')
        setIsJoined(true)

        // 每秒发送 GET_SCORE 请求
        scoreIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: 'GET_SCORE',
              payload: { roomId: roomId.trim() }
            }))
          }
        }, 1000)
      }

      ws.onmessage = (event) => {
        console.log('收到消息:', event.data)
        try {
          const data = JSON.parse(event.data)
          // 处理分数消息
          if (data.type === 'GET_SCORE' && data.payload?.score !== undefined) {
            setScore(Number(data.payload.score))
          } else if (data.type === 'winner') {
            setMessage('恭喜你中奖了！')
          } else if (data.message) {
            setMessage(data.message)
          }
        } catch {
          setMessage(event.data)
        }
      }

      ws.onerror = () => {
        setStatus('error')
        setMessage('连接出错，请检查服务器是否启动')
      }

      ws.onclose = () => {
        setStatus('disconnected')
        if (isJoined) {
          setMessage('连接已断开')
        }
        // 清除 GET_SCORE 定时器
        if (scoreIntervalRef.current) {
          clearInterval(scoreIntervalRef.current)
          scoreIntervalRef.current = null
        }
      }
    } catch {
      setStatus('error')
      setMessage('连接失败')
    }
  }, [roomId, nickname, ballIdentity, color, isJoined, socketHost])

  const disconnect = useCallback(() => {
    if (scoreIntervalRef.current) {
      clearInterval(scoreIntervalRef.current)
      scoreIntervalRef.current = null
    }
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    setIsJoined(false)
    setStatus('disconnected')
    setMessage('')
    setScore(0)
  }, [])

  // 保存 Socket 设置
  const saveSocketSettings = useCallback(() => {
    setSocketHost(tempSocketHost)
    localStorage.setItem('socketHost', tempSocketHost)
    setShowSettings(false)
  }, [tempSocketHost])

  // 打开设置弹窗
  const openSettings = useCallback(() => {
    setTempSocketHost(socketHost)
    setShowSettings(true)
  }, [socketHost])

  // 昵称失去焦点时自动生成拼音作为身份标识
  const handleNicknameBlur = useCallback(() => {
    if (nickname.trim() && !ballIdentity.trim()) {
      const pinyinStr = pinyin(nickname.trim(), { toneType: 'none', type: 'array' }).join('')
      setBallIdentity(pinyinStr.toLowerCase())
    }
  }, [nickname, ballIdentity])

  // 重连功能
  const reconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    connectWebSocket()
  }, [connectWebSocket])

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [])

  const getStatusText = () => {
    switch (status) {
      case 'connecting': return '连接中...'
      case 'connected': return '已连接'
      case 'error': return '连接错误'
      default: return '未连接'
    }
  }

  const getStatusClass = () => {
    switch (status) {
      case 'connected': return 'status-connected'
      case 'connecting': return 'status-connecting'
      case 'error': return 'status-error'
      default: return 'status-disconnected'
    }
  }

  return (
    <div className="app-container">
      <div className="lottery-card">
        <div className="header">
          {!isJoined && (
            <button className="settings-btn" onClick={openSettings} title="设置">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
          )}
          <h1>恒云智联</h1>
          <h2>2026 年会抽奖</h2>
        </div>

        {!isJoined ? (
          <div className="join-form">
            <div className="form-group">
              <label>房间号</label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="请输入房间号"
                disabled={status === 'connecting'}
              />
            </div>

            <div className="form-group">
              <label>您的昵称</label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onBlur={handleNicknameBlur}
                placeholder="请输入您的昵称 例如 欣奕"
                disabled={status === 'connecting'}
                maxLength={3}
              />
            </div>

            <div className="form-group">
              <label>身份标识</label>
              <input
                type="text"
                value={ballIdentity}
                onChange={(e) => setBallIdentity(e.target.value)}
                placeholder="请输入身份标识 例如 peixinyi"
                disabled={status === 'connecting'}
              />
            </div>

            <div className="form-group">
              <label>选择颜色</label>
              <div className="color-picker">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  disabled={status === 'connecting'}
                />
                <span className="color-value">{color}</span>
                <button
                  type="button"
                  className="random-color-btn"
                  onClick={() => setColor(generateRandomColor())}
                  disabled={status === 'connecting'}
                >
                  随机
                </button>
              </div>
            </div>

            <button
              className="join-btn"
              onClick={connectWebSocket}
              disabled={status === 'connecting'}
            >
              {status === 'connecting' ? '加入中...' : '加入抽奖'}
            </button>

            {message && (
              <div className={`message ${status === 'error' ? 'error' : ''}`}>
                {message}
              </div>
            )}
          </div>
        ) : (
          <div className="control-panel">
            {/* 用户信息栏 */}
            <div className="user-info-bar">
              <div className="user-avatar" style={{ backgroundColor: color }}>
                {nickname.charAt(0)}
              </div>
              <div className="user-details">
                <span className="user-name">{nickname}</span>
                <span className="room-info">房间: {roomId}</span>
              </div>
              <div className="score-display">
                <span className="score-label">分数</span>
                <span className="score-value">{score}</span>
              </div>
              <div className={`status-dot ${getStatusClass()}`} title={getStatusText()}></div>
              {(status === 'disconnected' || status === 'error') && (
                <button className="reconnect-btn" onClick={reconnect}>
                  重连
                </button>
              )}
            </div>

            {/* 摇杆区域 */}
            <div className="joystick-section">
              <div
                className="joystick-container"
                ref={joystickRef}
                onMouseDown={handleJoystickStart}
                onMouseMove={handleJoystickMove}
                onMouseUp={handleJoystickEnd}
                onMouseLeave={handleJoystickEnd}
                onTouchStart={handleJoystickStart}
                onTouchMove={handleJoystickMove}
                onTouchEnd={handleJoystickEnd}
              >
                <div className="joystick-base">
                  <div
                    className="joystick-handle"
                    style={{
                      transform: `translate(${joystickPos.x}px, ${joystickPos.y}px)`
                    }}
                  />
                </div>
                <span className="joystick-label">移动控制</span>
              </div>
            </div>

            {/* 动作按钮 */}
            <div className="action-buttons">
              <button
                className={`action-btn jump-btn ${jumpCooldown ? 'cooldown' : ''}`}
                onClick={handleJump}
                disabled={jumpCooldown}
              >
                <span className="btn-icon">⬆</span>
                <span className="btn-text">跳跃</span>
              </button>
              <button
                className={`action-btn jitter-btn ${jitterCooldown ? 'cooldown' : ''}`}
                onClick={handleJitter}
                disabled={jitterCooldown}
              >
                <span className="btn-icon">〰</span>
                <span className="btn-text">抖动</span>
              </button>
              <button
                className={`action-btn firework-btn ${fireworkCooldown > 0 ? 'cooldown' : ''}`}
                onClick={handleFirework}
                disabled={fireworkCooldown > 0}
              >
                <span className="btn-icon">✦</span>
                <span className="btn-text">{fireworkCooldown > 0 ? `${fireworkCooldown}s` : '烟花'}</span>
              </button>
            </div>

            {/* 消息输入 */}
            <div className="message-input-section">
              <input
                type="text"
                value={textMessage}
                onChange={(e) => setTextMessage(e.target.value)}
                placeholder="发送弹幕消息..."
                onKeyDown={(e) => e.key === 'Enter' && handleSendTextMessage()}
                maxLength={10}
              />
              <button className="send-btn" onClick={handleSendTextMessage}>
                发送
              </button>
            </div>

            {/* 退出按钮 */}
            <button className="leave-btn" onClick={disconnect}>
              退出房间
            </button>

            {message && (
              <div className={`message ${status === 'error' ? 'error' : ''}`}>
                {message}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 设置弹窗 */}
      {showSettings && (
        <div className="settings-modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="settings-header">
              <h3>服务器设置</h3>
              <button className="close-btn" onClick={() => setShowSettings(false)}>×</button>
            </div>
            <div className="settings-body">
              <div className="form-group">
                <label>Socket 服务器地址</label>
                <input
                  type="text"
                  value={tempSocketHost}
                  onChange={(e) => setTempSocketHost(e.target.value)}
                  placeholder="例如: 192.168.1.111:8080"
                />
                <span className="input-hint">格式: IP地址:端口号</span>
              </div>
            </div>
            <div className="settings-footer">
              <button className="cancel-btn" onClick={() => setShowSettings(false)}>取消</button>
              <button className="save-btn" onClick={saveSocketSettings}>保存</button>
            </div>
          </div>
        </div>
      )}

      <footer className="footer">
        <p>浙江恒云智联数字科技有限公司 © 2026</p>
      </footer>
    </div>
  )
}

export default App
