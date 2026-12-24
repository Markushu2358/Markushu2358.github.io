import { CLIPS } from './motion.js';

export const SKILLS = [
  {
    id: 'baseline', name: '凌空抽射', style: '底线进攻型', english: 'Aggressive Baseliner',
    subtitle: '迎前调整 · 高点抽击 · 完整随挥', color: '#d5ed83', duration: CLIPS.baseline.duration,
    effect: '面对较高、较慢的回球，主动进入场内，在球落地前用完整正手挥拍抽击，以提前触球和进攻球速压缩对手的反应时间。方向由玩家选择。',
    situation: '对手回出较高、较慢的球，有时间迎前并在胸肩高度处理',
    focus: '参考莎拉波娃正手凌空抽射：侧身宽站、后脚承重，非持拍臂伸出辅助平衡；重心前移时持拍手先带动，再让拍头加速甩出。身前肩高触球，向上刷球并向目标延伸，躯干转向球网后完成随挥。',
    cue: '前移承重，肩高刷球，向目标完整送出',
    scope: '单拍范围：迎前调整 → 一次凌空抽射 → 完整随挥。动作参考 Tennis.com 对莎拉波娃的专项拆解；凌空指球未落地，双脚离地不是条件。当前为程序化技术示意，非逐帧复刻。',
    contacts: [{ time: CLIPS.baseline.hit, label: '凌空抽击' }],
    steps: [
      { start: 0, end: .65, name: '迎前调整', text: '判断较高、较慢的来球，主动向场内接近，提前转肩抬拍，脚步从前进转为小步调整。', focus: '主动进入场内，边接近边完成转肩准备', key: .4 },
      { start: .65, end: 1.15, name: '转肩引拍', text: '侧身宽站、后脚承重，持拍臂后引，非持拍臂伸出辅助平衡，头和视线持续追球。', focus: '侧身、后脚承重和伸出的非持拍臂形成准备姿态', key: 1.02 },
      { start: 1.15, end: 1.65, name: '凌空抽击', text: '重心移向前脚，躯干转动带出持拍手、拍头随后甩出；在身前肩高触球，拍面迎球并向上刷球。', focus: '前脚承重，身前肩高触球，挥拍带出上旋', key: CLIPS.baseline.hit },
      { start: 1.65, end: 3.2, name: '完整随挥', text: '前臂向目标充分延伸，双肩转向球网，再顺势绕至另一侧收拍；重心前送后落稳，结束这一拍。', focus: '先向目标伸展再绕肩收拍，与短促截击拉开差异', key: 2.2 },
    ],
  },
  {
    id: 'counter', name: '极限回锋', style: '防守反击型', english: 'Counterpuncher',
    subtitle: '横向追赶 · 跑动反击 · 顺势制动', color: '#89d5f1', duration: CLIPS.counter.duration,
    effect: '强化一次大范围横向追球，在受压位置完成有攻击性的回击，将球送向另一侧空当。',
    situation: '被拉向边线，需要横向追赶的来球',
    focus: '追球交代受压，击球突出反击。持拍臂在跑动中准备、向前侧挥出，球拍连续通过触球点；触球后承接横向惯性，屈膝缓冲收势。',
    cue: '追到球后，完成有威胁的这一拍',
    scope: '单拍范围：横向追球 → 跑动回击 → 顺势制动。硬地右手正手示例，具体球星动作证据待补，不标为穆雷动作复刻；未附加折返回位。',
    contacts: [{ time: CLIPS.counter.hit, label: '跑动回击' }],
    steps: [
      { start: 0, end: 1.3, name: '横向追球', text: '身体向来球一侧启动，以交替脚步横向追赶，持拍手随移动提前准备。', focus: '大幅横移，视线持续关注来球', key: .95 },
      { start: 1.3, end: 1.95, name: '伸展准备', text: '最后一步伸向外侧，屈膝承重，躯干随来球方向侧倾，持拍臂保留向前挥出的空间。', focus: '伸展够球，同时为这一拍的主动挥动留空间', key: 1.75 },
      { start: 1.95, end: 2.4, name: '跑动回击', text: '在身体侧前方触球，持拍手与躯干一起转动，把球打向对侧空当。', focus: '跑动中完成完整的一次反击，触球前后连贯', key: CLIPS.counter.hit },
      { start: 2.4, end: 3.5, name: '顺势制动', text: '完成随挥，外侧腿屈膝吸收横向冲势，重心随惯性移动后收稳，结束这一拍。', focus: '承接横向惯性，制动收势即结束', key: 2.95 },
    ],
  },
  {
    id: 'serve', name: '凌空重炮', style: '大力发球型', english: 'Big Server',
    subtitle: '抛球蓄转 · 向上挥击 · 前落缓冲', color: '#f5b77b', duration: CLIPS.serve.duration,
    effect: '打出速度更高的强力平击发球，压缩对手的接发时间；发球方向可选择外角、中路或追身位置。',
    situation: '发球回合，主动制造接发压力',
    focus: '抛球与蓄力同步，蹬伸带动身体与持拍臂向上迎球，离地是发力的结果。高点触球后顺势随挥，前脚屈膝承接落地。',
    cue: '从地面向上发力，连续挥过高点',
    scope: '单拍范围：发球准备 → 一次发球 → 落地缓冲。参考拉奥尼奇的强发球方向，当前为通用技术预演，非球星个人动作复刻。',
    contacts: [{ time: CLIPS.serve.hit, label: '高点击球' }],
    steps: [
      { start: 0, end: .75, name: '沉稳准备', text: '侧身站定，持球手与持拍手在身前靠近，完成重心调整。', focus: '稳定站姿，双手准备与身体节奏一致', key: .4 },
      { start: .75, end: 2.05, name: '抛球蓄转', text: '持球手向上送球，持拍臂向后准备；双膝下沉，躯干转动并向上伸展。', focus: '抛球、屈膝与蓄转同步，躯干保持受控伸展', key: 1.75 },
      { start: 2.05, end: 2.5, name: '蹬伸上挥', text: '双腿蹬伸，身体向上并略向场内延伸，持拍肘上提，球拍由背后连续上挥。', focus: '从腿到持拍臂连续向上发力', key: 2.35 },
      { start: 2.5, end: 2.98, name: '高点击球', text: '在身体充分伸展时触球，球拍连续挥过高点，再顺势向前下方随挥。', focus: '向上迎球，触球前保持拍头加速', key: CLIPS.serve.hit },
      { start: 2.98, end: 4.15, name: '前落缓冲', text: '前脚落入场内并屈膝缓冲，后腿向后抬起平衡身体，持拍手顺势完成随挥。', focus: '身体前落与挥拍惯性自然衔接，落地后结束', key: 3.55 },
    ],
  },
  {
    id: 'volley', name: '疾进封网', style: '发球上网型', english: 'Serve-and-Volleyer',
    subtitle: '迎前接近 · 身前截击 · 向前续步', color: '#c4a9ef', duration: CLIPS.volley.duration,
    effect: '强化一次迎前截击，在来球落地前于身体前侧触球，以紧凑出拍将球送向对手空当，击后继续向前占据网前位置。',
    situation: '已经处于上网途中，迎接对手的回球',
    focus: '向前跑动中调整到可稳定击球的姿态，球拍留在身前，短引拍、短前送。右手正手示例以左脚向侧前方承重，触球后顺势向前续步。',
    cue: '迎前接住这一拍，脚步继续向前',
    scope: '单拍范围：迎前跑动 → 一次截击 → 向前续步。借鉴埃德伯格、拉夫特网前脚步与身体控制的方向，发球属于此前比赛背景，不在本技能内。',
    contacts: [{ time: CLIPS.volley.hit, label: '迎前截击' }],
    steps: [
      { start: 0, end: .65, name: '迎前接近', text: '从上网途中开始向前接近来球，球拍保持身前，步幅逐渐缩短。', focus: '持续向前接近，持拍位置始终便于迎球', key: .4 },
      { start: .65, end: 1.25, name: '调整持拍', text: '小步调整重心，拍头提前立起，身体略转向正手侧，为短促截击准备。', focus: '先取得身体平衡，球拍紧凑准备', key: 1.02 },
      { start: 1.25, end: 1.95, name: '身前截击', text: '左脚向侧前方跨出承重，持拍手短促向前送，在身体前侧截住未落地的球。', focus: '迎前承重与触球衔接，短引拍、短随挥', key: CLIPS.volley.hit },
      { start: 1.95, end: 3.2, name: '向前续步', text: '球拍短随挥收住，后脚跟进，身体继续向前进入更靠近球网的位置。', focus: '随挥紧凑，击后脚步继续向前', key: 2.65 },
    ],
  },
];

export function stepAt(skill, time) {
  return skill.steps.findIndex((step, i) => time < step.end || i === skill.steps.length - 1);
}
