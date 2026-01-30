const BASE_URL = 'http://lottery-server.eternalcloud.cn';
// const BASE_URL = 'http://localhost:8080';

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

  // 展示图片
  showImage: async (imageId: string): Promise<void> => {
    const searchParams = new URLSearchParams({ imageId });
    const response = await fetch(`${BASE_URL}/display/image/show?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('展示图片失败');
    }
  },

  // 关闭展示图片
  hideImage: async (): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/image/hide`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('关闭展示图片失败');
    }
  },

  // 展示二维码
  showQRCode: async (content: string): Promise<void> => {
    const searchParams = new URLSearchParams({ content });
    const response = await fetch(`${BASE_URL}/display/qrcode/show?${searchParams}`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('展示二维码失败');
    }
  },

  // 隐藏二维码
  hideQRCode: async (): Promise<void> => {
    const response = await fetch(`${BASE_URL}/display/qrcode/hide`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error('隐藏二维码失败');
    }
  },
};
