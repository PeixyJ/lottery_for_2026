// const BASE_URL = 'http://lottery-server.eternalcloud.cn';
const BASE_URL = 'http://localhost:8080';

export const api = {
  // 鞭炮雨控制 - 固定参数
  startFirecracker: async (): Promise<void> => {
    const searchParams = new URLSearchParams({
      count: '10',
      intervalTimeMs: '5000',
      rounds: '5',
    });
    const response = await fetch(`${BASE_URL}/display/firecracker/start?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('启动鞭炮雨失败');
    }
  },

  stopFirecracker: async (): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/firecracker/stop`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('停止鞭炮雨失败');
    }
  },

  // 财神来了
  caishen: async (imageSrc: string): Promise<void> => {
    const searchParams = new URLSearchParams({ imageSrc });
    const response = await fetch(`${BASE_URL}/display/caisheng?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('财神来了失败');
    }
  },

  // 抽奖控制
  startLottery: async (count: number): Promise<void> => {
    const searchParams = new URLSearchParams({
      count: count.toString(),
    });
    const response = await fetch(`${BASE_URL}/display/lottery/start?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('启动抽奖失败');
    }
  },

  resetLottery: async (): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/lottery/reset`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('重置抽奖失败');
    }
  },

  // 大决战控制
  startBattle: async (duration: number): Promise<void> => {
    const searchParams = new URLSearchParams({
      duration: duration.toString(),
    });
    const response = await fetch(`${BASE_URL}/display/battle/start?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('开始大决战失败');
    }
  },

  stopBattle: async (): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/battle/stop`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('停止大决战失败');
    }
  },

  // 清除房间分数缓存
  clearRoomScores: async (roomId: string): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/scores/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      throw new Error('清除房间分数缓存失败');
    }
  },
};
