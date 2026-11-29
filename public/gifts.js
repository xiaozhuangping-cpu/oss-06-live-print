// 礼物 → 特效 配置表。加礼物 / 改特效只动这里，不动代码。
// tier: 0 免费 / 1 入门礼 / 2 小额礼 / 3 中额礼 / 4 大额礼

export const MAX_TIER = 4;

export const TIERS = {
  0: { name: '免费', camera: 'none', seconds: 2, fx: [] },
  // party：酒吧五彩灯（迪斯科球 + 彩色摇头灯），seconds 亮多久，level 1 三盏慢扫 / 2 六盏快扫 / 3 再加爆闪
  1: { name: '入门礼', camera: 'push_in', seconds: 5, fx: ['filament'], sfx: 'ding', party: { seconds: 5, level: 1 } },
  2: { name: '小额礼', camera: 'push_in', seconds: 6.5, fx: ['filament', 'rain'], sfx: 'ding', party: { seconds: 7, level: 1 } },
  3: { name: '中额礼', camera: 'orbit', seconds: 9, fx: ['filament', 'lights', 'rain'], sfx: 'chime', thanks: true, party: { seconds: 11, level: 2 } },
  4: { name: '大额礼', camera: 'cinematic', seconds: 13, fx: ['filament', 'lights', 'darken', 'fireworks'], sfx: 'fanfare', thanks: true, voice: true, party: { seconds: 16, level: 3 } },
};

// 连击升档：同一人同一礼物合并后数量达到阈值，特效 +1 档
export const COMBO_UPGRADE = [10, 66];

// 连击外观升级：同一位观众连续送礼（相邻两次礼物间隔不超过 COMBO_STREAK_GAP_MS）累计的礼物个数，
// 达到 min 就给徽章加料，逐级叠加：翅膀 → 光环 → 金色金属 → 彩虹流光
export const COMBO_STREAK_GAP_MS = 3 * 60 * 1000;
export const COMBO_LOOKS = [
  { min: 3, key: 'wings', name: '翅膀' },
  { min: 10, key: 'halo', name: '光环' },
  { min: 30, key: 'gold', name: '金色' },
  { min: 66, key: 'rainbow', name: '彩虹' },
];
/** 连击个数 → 已解锁的外观 key 集合 */
export function comboLooks(n = 0) {
  return new Set(COMBO_LOOKS.filter((l) => n >= l.min).map((l) => l.key));
}

// 里程碑纪念款：今天给观众打的第 N 张（不算主播示范牌、系统纪念牌）自动打成限定纪念款。按张数固定触发，不随机，不是抽奖。
export const MILESTONES = [100, 520, 666, 1000, 1314, 2000, 3000, 5000, 6666, 8888, 9999];
export function isMilestone(n) {
  return MILESTONES.includes(n) || (n > 10000 && n % 1000 === 0);
}

// 一单最多打几张（防止 ×99 棒棒糖打一整天）
export const MAX_PRINTS_PER_JOB = 5;

// size 徽章缩放；base 底座颜色；frame 边框颜色；material: matte | metal | glow
// prints 每个礼物打几张；freeRank 免费单里谁覆盖谁（评论口令 > 点赞）
// value 礼物榜积分（约等于抖币单价，只用来排榜一展示台；平台推送带真实单价时可替换）
export const GIFTS = {
  enter:      { label: '欢迎光临', tier: 0, size: 0.8, base: '#f1efe9', icon: '🚪', rule: '进直播间 → 打印', freeRank: 0 },
  like:       { label: '点赞',     tier: 0, size: 0.8, base: '#f1efe9', icon: '👍', rule: '点赞 → 打印', freeRank: 1 },
  // 关注 / 分享：浏览器插件从直播间网页读到「关注了主播」「分享了直播间」时触发（文案待实地核对）
  guanzhu:    { label: '关注',     tier: 0, size: 0.82, base: '#e3f3e6', icon: '👤', rule: '关注 → 打印', freeRank: 1.8 },
  share:      { label: '分享',     tier: 0, size: 0.82, base: '#e8ecfb', icon: '🔗', rule: '分享 → 打印', freeRank: 1.5 },
  follow:     { label: '粉丝团',   tier: 0, size: 0.82, base: '#e6f0fb', icon: '💛', rule: '加粉丝团 → 专属款', freeRank: 2 },
  comment666: { label: '评论666',  tier: 0, size: 0.95, base: '#fff7d6', icon: '💬', rule: '评论666 → 大张', freeRank: 3 },
  // 评论固定口令换款式：只匹配下面 COMMENT_STYLES 的关键词，评论原文不上屏
  commentStyle: { label: '定制款', tier: 0, size: 0.92, base: '#f1efe9', icon: '🎨', rule: '评论猫耳/皇冠 → 换款', freeRank: 2.5 },

  xiaoxinxin:   { label: '小心心', tier: 1, size: 1.05, base: '#8cc79a', frame: '#d4a537', crown: true, icon: '💗', rule: '小心心 → 超大', value: 1 },
  renqipiao:    { label: '人气票', tier: 1, size: 0.98, base: '#c9abeb', frame: '#b98cff', crown: true, icon: '🎫', rule: '人气票 → 大张', value: 1 },
  bangbangtang: { label: '棒棒糖', tier: 2, size: 0.95, prints: 3, base: '#f7b0c9', frame: '#ff6fa3', crown: true, icon: '🍭', rule: '棒棒糖 → 超大×3', value: 3 },
  xianhua:      { label: '鲜花',   tier: 2, size: 0.95, prints: 5, base: '#f6cf7c', frame: '#f08a3c', crown: true, icon: '🌸', rule: '鲜花 → 超大×5', value: 3 },
  coin5:        { label: '5抖币+',   tier: 3, size: 1.08, base: '#9cc2e6', frame: '#cfd8e3', material: 'metal', crown: true, icon: '💎', rule: '5抖币+ → 大张', value: 5 },
  coin100:      { label: '100抖币+', tier: 4, size: 1.12, base: '#ffd66e', frame: '#ffcf4a', material: 'glow', crown: true, icon: '👑', rule: '100抖币+ → 超大', value: 100 },

  // 点赞能量攒满 → 全场纪念牌（系统生成，不进规则表，不接受外部推送）
  // 限时挑战成功 → 巨型纪念牌（系统生成）
  challenge: { label: '挑战成功', tier: 3, size: 1.3, base: '#ffe3f0', frame: '#ff5fa2', material: 'glow', crown: true, icon: '🏆', system: true },
  energy: { label: '全场纪念', tier: 2, size: 1.05, base: '#fff1c9', frame: '#e0b400', material: 'glow', crown: true, icon: '⚡', system: true },

  // 空闲时自动打印的主播牌，不进规则表
  idle: { label: '点赞打印你的头像', tier: 0, size: 0.85, base: '#ffe1a8', icon: '⭐', hidden: true, freeRank: -1 },
};

// 评论口令 → 徽章款式。word 是评论里要包含的关键词；look 覆盖徽章外观（frame 圆框色 / base 底座色 / crown 皇冠 / ears 猫耳）。
// 同一位观众说过一次就记住，本场之后打的徽章（点赞、礼物）都用这个款。接入其他事件来源时，可以复用这里的关键词表。
export const COMMENT_STYLES = {
  gold:  { word: '金色', label: '金色款', look: { frame: '#d4a537', base: '#fbefd2', material: 'metal' } },
  pink:  { word: '粉色', label: '粉色款', look: { frame: '#e5799b', base: '#fde3ea' } },
  blue:  { word: '蓝色', label: '蓝色款', look: { frame: '#3b7fd1', base: '#e0edfb' } },
  ears:  { word: '猫耳', label: '猫耳款', look: { ears: true } },
  crown: { word: '皇冠', label: '皇冠款', look: { crown: true } },
};
/** 评论内容 → 款式 id（没命中返回 null） */
export function styleFromComment(text = '') {
  for (const [id, s] of Object.entries(COMMENT_STYLES)) if (String(text).includes(s.word)) return id;
  return null;
}
