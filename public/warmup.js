// 暖场：一段时间没人互动时自动进入。目标是「这里一直很热闹」，而不是「快来人啊」：
// - 队列空了就打「暖场观众」的免费款（点赞 / 666 / 换款），看起来和真实观众一样，不打主播欢迎牌、不打玩法示例牌；
//   暖场观众只做免费款：不送礼、不上榜、不计入「已经打印」、纪念款和点赞能量；真实观众来了永远优先；
// - 小熊气泡和 LED 屏播报直播间的实时数据（今日已打印、点赞能量、下一张纪念款、榜一），夹几条玩法；
// - 机械臂去传送带上「巡检」徽章并挥手（main.js 的 stepArmShow），镜头慢慢巡游。有任何互动立刻退出。

/** 进入暖场前要安静多久（毫秒） */
export const WARM_AFTER_MS = 20000;
/** 每条提示停留多久 */
export const WARM_PROMPT_MS = 7000;
/** 一直打印：队列空了以后隔多久接一张填充牌（暖场观众）。真实观众永远优先，填充牌打到一半来了真实观众会加速收尾 */
export const FILLER_GAP_MS = 1500; // 现在空闲时不打填充牌（main.js makeIdleJob 返回 null），只用来节流空闲检查
/** 离下一张纪念款还差多少张以内才播报（差太多不刺激） */
export const MILESTONE_HINT_WITHIN = 30;

/**
 * 按直播间当前数据生成暖场提示。bear：小熊气泡（短）；led：LED 屏第二行（可以长，会滚动）。
 * 有数据的条目才出现；最后两条是玩法，保证任何时候都有内容。
 */
export function warmPrompts({ printed = 0, energy = 0, energyMax = 500, nextMilestone = null, top = null } = {}) {
  const list = [{ bear: '点赞打你的头像', led: '点个赞 → 马上把你的头像打成徽章' }]; // 头号卖点放第一条
  if (printed > 0) list.push({ bear: `今天${printed}张啦`, led: `今日已打印 ${printed} 张` });
  const left = Math.max(0, energyMax - energy);
  list.push({ bear: `还差${left}赞开彩灯`, led: `点赞能量 ${energy}/${energyMax} · 攒满全场开彩灯` });
  if (nextMilestone && nextMilestone - printed <= MILESTONE_HINT_WITHIN) {
    list.push({ bear: `第${nextMilestone}张有惊喜`, led: `第 ${nextMilestone} 张是限定纪念款 · 还差 ${nextMilestone - printed} 张` });
  }
  if (top) list.push({ bear: '榜一闪闪发光', led: `今日榜一：${top}` });
  list.push({ bear: '猫耳款超可爱', led: '评论「猫耳 / 皇冠 / 金色」→ 换款' });
  list.push({ bear: '连击长翅膀', led: '连击送礼 → 翅膀光环' });
  return list;
}

/** 暖场观众开关：false 时刚开播没人就不打 */
export const WARM_CROWD = false; // 已停用：空闲时改打「虚位以待」空牌（main.js makeIdleJob），保留下面的名单和 pickWarmCrowd 供测试
export const WARM_CROWD_NAMES = [
  '橘子汽水', '晚风不及你', '山海不渝', '奶茶三分糖', '月亮邮递员', '今天也要加油鸭', '芝士就是力量', '一只咸鱼',
  '小蘑菇', '阿杰同学', '甜甜圈儿', '风吹麦浪', '慢慢走', '星河滚烫', '可乐加冰', '小鹿乱撞', '番茄炒蛋', '云朵棉花糖',
  '夏天的风', '蓝色鲸鱼', '吃饱了才有力气', '海盐芝士', '南风知我意', '摸鱼达人', '桃桃乌龙', '晴天娃娃',
];
const DEMO_AVATARS = 14; // public/assets/demo-avatars/0.jpg ~ 13.jpg

/**
 * 挑一位暖场观众和他「做」的免费互动。recent：最近用过的名字（避免连着重复）；rand 可注入便于测试。
 * 返回 { user, giftId, count, style }；user.id 以 __warm_ 开头。
 */
export function pickWarmCrowd(recent = [], rand = Math.random) {
  const pool = WARM_CROWD_NAMES.filter((n) => !recent.includes(n));
  const name = pool[Math.floor(rand() * pool.length)] ?? WARM_CROWD_NAMES[0];
  const idx = WARM_CROWD_NAMES.indexOf(name);
  // 七成带演示头像（按名字固定一张，同一个人每次头像一样），三成用卡通默认头像，和真实直播间差不多
  const avatar = idx % 10 < 7 ? `assets/demo-avatars/${idx % DEMO_AVATARS}.jpg` : undefined;
  const r = rand();
  let giftId = 'like', count = 3 + Math.floor(rand() * 38), style = null;
  if (r > 0.6 && r <= 0.8) { giftId = 'comment666'; count = 1; }
  else if (r > 0.8) { giftId = 'commentStyle'; count = 1; style = ['ears', 'gold', 'pink', 'crown', 'blue'][Math.floor(rand() * 5)]; }
  return { user: { id: `__warm_${name}`, name, avatar, level: Math.floor(rand() * 5) }, giftId, count, style };
}

export class WarmUp {
  constructor({ now = () => performance.now() } = {}) {
    this.now = now;
    this.lastInteraction = now();
    this.promptAt = 0;
    this.promptIdx = -1;
    this.since = 0;
  }
  /** 有真实互动时调用 */
  touch() {
    this.lastInteraction = this.now();
  }
  get active() {
    return this.now() - this.lastInteraction > WARM_AFTER_MS;
  }
  /** 暖场已经持续多少秒（镜头巡游用） */
  seconds() {
    return Math.max(0, (this.now() - this.lastInteraction - WARM_AFTER_MS) / 1000);
  }
  /** 每帧调用；到点换下一条提示时返回它，否则 null。stats 见 warmPrompts（可以传函数，到点才调用） */
  nextPrompt(stats) {
    if (!this.active) return null;
    const t = this.now();
    if (t - this.promptAt < WARM_PROMPT_MS) return null;
    this.promptAt = t;
    const list = warmPrompts(typeof stats === 'function' ? stats() : stats);
    this.promptIdx = (this.promptIdx + 1) % list.length;
    return list[this.promptIdx];
  }
}

