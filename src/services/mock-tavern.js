function optionSetForChapter(chapter) {
  const presets = [
    ['调查酒馆大厅', '与老板交谈', '检查随身物品'],
    ['靠近可疑旅人', '观察墙上的告示', '要求队伍警戒'],
    ['尝试潜行', '直接谈判', '准备战斗姿态'],
  ];
  return presets[(chapter - 1) % presets.length];
}

export function createMockTavern() {
  return {
    async probe() {
      return {
        reachable: false,
        provider: 'mock',
        reason: 'AI Tavern unreachable, mock narrator enabled',
      };
    },

    async startSession() {
      return {
        title: '灰港酒馆的门扉',
        scene:
          '昏黄吊灯在木梁间轻晃，雨水顺着门缝滑进酒馆。四周的交谈声忽然压低，所有人都像是在等你先开口。',
        summary: '你进入了一间被风雨包围的老酒馆。',
        options: optionSetForChapter(1),
      };
    },

    async advance(state, prompt) {
      const chapter = state.session.chapter || 1;
      return {
        scene:
          chapter % 2 === 1
            ? `你说出“${prompt || '推进剧情'}”后，壁炉边的旅人缓缓放下酒杯，露出藏在袖口里的铜印。空气里多了一层试探意味。`
            : `随着局势推进，二楼传来一声重物拖拽声。老板的目光躲闪了一瞬，像是在刻意回避什么。`,
        summary: '局势继续升温，新的线索正在逼近。',
        options: optionSetForChapter(chapter + 1),
      };
    },

    async resolveSelection(index, label) {
      return {
        scene: `你选择了“${label || `第 ${index} 项`}”。四周的视线随之集中，你感觉自己已经触发了这间酒馆真正的剧情齿轮。`,
        summary: `已执行选项 ${index}。`,
        options: ['继续追问', '要求对方证明', '暂时沉默观察'],
      };
    },

    async resolveFreeform(text) {
      return {
        scene: `你低声说出“${text}”。这句话像一枚石子落进酒馆中央，原本零散的细节开始围绕你的意图重新排列。`,
        summary: '自由表达已被纳入当前剧情。',
        options: ['继续推进', '扔骰子判定', '撤回上一条'],
      };
    },
  };
}
