import { useState } from 'react';
import { api } from './api';
import './App.css';

function App() {
  const [loading, setLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [socketUrl, setSocketUrl] = useState(() => localStorage.getItem('socketUrl') || '');
  const [roomId, setRoomId] = useState('');

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 2000);
  };

  const handleAction = async (action: string, fn: () => Promise<void>) => {
    if (loading) return;
    setLoading(action);
    try {
      await fn();
      showMessage('success', `${action}成功`);
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : `${action}失败`);
    } finally {
      setLoading(null);
    }
  };

  const handleSaveSettings = () => {
    localStorage.setItem('socketUrl', socketUrl);
    setShowSettings(false);
    showMessage('success', '设置已保存');
  };

  const handleClearScores = () => {
    if (!roomId.trim()) {
      showMessage('error', '请输入房间ID');
      return;
    }
    handleAction('清除分数', () => api.clearRoomScores(roomId.trim()));
  };

  return (
    <div className="admin-container">
      {/* 头部 */}
      <header className="header">
        <div className="header-content">
          <span className="header-icon">🎊</span>
          <h1>年会控制台</h1>
          <span className="header-icon">🎊</span>
        </div>
        <button className="btn-settings" onClick={() => setShowSettings(true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3"/>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
        </button>
      </header>

      {/* 消息提示 */}
      {message && (
        <div className={`message ${message.type}`}>
          <span className="message-icon">{message.type === 'success' ? '✓' : '✕'}</span>
          {message.text}
        </div>
      )}

      {/* 设置弹窗 */}
      {showSettings && (
        <div className="modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>设置</h2>
              <button className="modal-close" onClick={() => setShowSettings(false)}>×</button>
            </div>
            <div className="form-group">
              <label>Socket 地址</label>
              <input
                type="text"
                value={socketUrl}
                onChange={e => setSocketUrl(e.target.value)}
                placeholder="ws://lottery-server.eternalcloud.cn"
              />
            </div>
            <div className="modal-buttons">
              <button className="btn-cancel" onClick={() => setShowSettings(false)}>
                取消
              </button>
              <button className="btn-save" onClick={handleSaveSettings}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 特效控制 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">✨</span>
          <h2>特效控制</h2>
        </div>
        <div className="card-body">
          <button
            className="btn btn-firecracker"
            disabled={loading !== null}
            onClick={() => handleAction('启动鞭炮雨', api.startFirecracker)}
          >
            <span className="btn-icon">🧨</span>
            <span className="btn-text">{loading === '启动鞭炮雨' ? '启动中...' : '鞭炮雨'}</span>
          </button>
        </div>
      </section>

      {/* 财神驾到 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">🧧</span>
          <h2>财神驾到</h2>
        </div>
        <div className="card-body card-body-grid">
          <button
            className="btn btn-god"
            disabled={loading !== null}
            onClick={() => handleAction('周军', () => api.caishen('/images/zhoujun.png'))}
          >
            <span className="btn-avatar">👤</span>
            <span className="btn-text">{loading === '周军' ? '...' : '周军'}</span>
          </button>
          <button
            className="btn btn-god"
            disabled={loading !== null}
            onClick={() => handleAction('陈士良', () => api.caishen('/images/chenshiliang.png'))}
          >
            <span className="btn-avatar">👤</span>
            <span className="btn-text">{loading === '陈士良' ? '...' : '陈士良'}</span>
          </button>
          <button
            className="btn btn-god"
            disabled={loading !== null}
            onClick={() => handleAction('许金祥', () => api.caishen('/images/xujingxiang.png'))}
          >
            <span className="btn-avatar">👤</span>
            <span className="btn-text">{loading === '许金祥' ? '...' : '许金祥'}</span>
          </button>
        </div>
      </section>

      {/* 幸运抽奖 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">🎰</span>
          <h2>幸运抽奖</h2>
        </div>
        <div className="card-body card-body-grid">
          <button
            className="btn btn-prize btn-prize-1"
            disabled={loading !== null}
            onClick={() => handleAction('一等奖', () => api.startLottery(1))}
          >
            <span className="btn-icon">🥇</span>
            <span className="btn-text">{loading === '一等奖' ? '...' : '一等奖'}</span>
            <span className="btn-badge">1人</span>
          </button>
          <button
            className="btn btn-prize btn-prize-2"
            disabled={loading !== null}
            onClick={() => handleAction('二等奖', () => api.startLottery(3))}
          >
            <span className="btn-icon">🥈</span>
            <span className="btn-text">{loading === '二等奖' ? '...' : '二等奖'}</span>
            <span className="btn-badge">3人</span>
          </button>
          <button
            className="btn btn-prize btn-prize-3"
            disabled={loading !== null}
            onClick={() => handleAction('三等奖', () => api.startLottery(5))}
          >
            <span className="btn-icon">🥉</span>
            <span className="btn-text">{loading === '三等奖' ? '...' : '三等奖'}</span>
            <span className="btn-badge">5人</span>
          </button>
        </div>
        <div className="card-footer">
          <button
            className="btn btn-outline"
            disabled={loading !== null}
            onClick={() => handleAction('重置抽奖', api.resetLottery)}
          >
            <span className="btn-icon">↺</span>
            <span className="btn-text">{loading === '重置抽奖' ? '处理中...' : '重置抽奖'}</span>
          </button>
        </div>
      </section>

      {/* 展示图片 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">🖼️</span>
          <h2>展示图片</h2>
        </div>
        <div className="card-body card-body-grid">
          <button
            className="btn btn-image"
            disabled={loading !== null}
            onClick={() => handleAction('展示图片1', () => api.showImage('1'))}
          >
            <span className="btn-icon">📷</span>
            <span className="btn-text">{loading === '展示图片1' ? '...' : '图片 1'}</span>
          </button>
          <button
            className="btn btn-image"
            disabled={loading !== null}
            onClick={() => handleAction('展示图片31', () => api.showImage('31'))}
          >
            <span className="btn-icon">📷</span>
            <span className="btn-text">{loading === '展示图片31' ? '...' : '图片 31'}</span>
          </button>
          <button
            className="btn btn-image"
            disabled={loading !== null}
            onClick={() => handleAction('展示图片32', () => api.showImage('32'))}
          >
            <span className="btn-icon">📷</span>
            <span className="btn-text">{loading === '展示图片32' ? '...' : '图片 32'}</span>
          </button>
          <button
            className="btn btn-image"
            disabled={loading !== null}
            onClick={() => handleAction('展示图片51', () => api.showImage('51'))}
          >
            <span className="btn-icon">📷</span>
            <span className="btn-text">{loading === '展示图片51' ? '...' : '图片 51'}</span>
          </button>
          <button
            className="btn btn-image"
            disabled={loading !== null}
            onClick={() => handleAction('展示图片52', () => api.showImage('52'))}
          >
            <span className="btn-icon">📷</span>
            <span className="btn-text">{loading === '展示图片52' ? '...' : '图片 52'}</span>
          </button>
        </div>
        <div className="card-footer">
          <button
            className="btn btn-outline"
            disabled={loading !== null}
            onClick={() => handleAction('关闭展示图片', api.hideImage)}
          >
            <span className="btn-icon">✕</span>
            <span className="btn-text">{loading === '关闭展示图片' ? '处理中...' : '关闭展示图片'}</span>
          </button>
        </div>
      </section>

      {/* 二维码控制 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">📱</span>
          <h2>二维码</h2>
        </div>
        <div className="card-body card-body-row">
          <button
            className="btn btn-qrcode-show"
            disabled={loading !== null}
            onClick={() => handleAction('展示二维码', () => api.showQRCode(''))}
          >
            <span className="btn-icon">📲</span>
            <span className="btn-text">{loading === '展示二维码' ? '...' : '展示二维码'}</span>
          </button>
          <button
            className="btn btn-qrcode-hide"
            disabled={loading !== null}
            onClick={() => handleAction('隐藏二维码', api.hideQRCode)}
          >
            <span className="btn-icon">✕</span>
            <span className="btn-text">{loading === '隐藏二维码' ? '...' : '隐藏二维码'}</span>
          </button>
        </div>
      </section>

      {/* 大决战 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">⚔️</span>
          <h2>大决战</h2>
        </div>
        <div className="card-body card-body-row">
          <button
            className="btn btn-battle-start"
            disabled={loading !== null}
            onClick={() => handleAction('开始大决战', () => api.startBattle(300000))}
          >
            <span className="btn-icon">▶</span>
            <span className="btn-text">{loading === '开始大决战' ? '...' : '开始'}</span>
            <span className="btn-badge">5分钟</span>
          </button>
          <button
            className="btn btn-battle-stop"
            disabled={loading !== null}
            onClick={() => handleAction('停止大决战', api.stopBattle)}
          >
            <span className="btn-icon">■</span>
            <span className="btn-text">{loading === '停止大决战' ? '...' : '停止'}</span>
          </button>
        </div>
      </section>

      {/* 数据管理 */}
      <section className="card">
        <div className="card-header">
          <span className="card-icon">🗃️</span>
          <h2>数据管理</h2>
        </div>
        <div className="card-body">
          <div className="input-group">
            <input
              type="text"
              className="input"
              value={roomId}
              onChange={e => setRoomId(e.target.value)}
              placeholder="输入房间ID"
            />
            <button
              className="btn btn-clear-scores"
              disabled={loading !== null}
              onClick={handleClearScores}
            >
              <span className="btn-text">{loading === '清除分数' ? '...' : '清除分数'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 底部间距 */}
      <div className="footer-spacer"></div>
    </div>
  );
}

export default App;
