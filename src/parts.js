export const WHEELS = {
  standard: {
    id: 'standard',
    name: '标准胶胎',
    radius: 0.42,
    width: 0.28,
    suspensionRestLength: 0.34,
    suspensionStiffness: 36,
    dampingRelaxation: 3.4,
    dampingCompression: 3.8,
    frictionSlip: 3.2,
    rollingDrag: 0.018,
    airDragFactor: 1.0,
    color: 0x2b2d2f,
    hubColor: 0xeae6dc,
  },
  ceramic: {
    id: 'ceramic',
    name: '陶瓷窄轮',
    radius: 0.38,
    width: 0.16,
    suspensionRestLength: 0.26,
    suspensionStiffness: 52,
    dampingRelaxation: 2.2,
    dampingCompression: 2.5,
    frictionSlip: 2.4,
    rollingDrag: 0.004, // 极低滚阻，长坡极速极高
    airDragFactor: 0.88,
    color: 0xf4f4f0,
    hubColor: 0xe85d4a,
  },
  monster: {
    id: 'monster',
    name: '越野大脚',
    radius: 0.62,
    width: 0.42,
    suspensionRestLength: 0.50,
    suspensionStiffness: 26,
    dampingRelaxation: 4.5,
    dampingCompression: 4.8,
    frictionSlip: 4.2,
    rollingDrag: 0.026,
    airDragFactor: 1.32, // 风阻更大，但过颠簸如履平地
    color: 0x232528,
    hubColor: 0xe6a13a,
  },
};

export const MODS = {
  none: {
    id: 'none',
    name: '无改装',
    extraMass: 0,
    airDragMult: 1.0,
    downforce: 0,
  },
  spoiler: {
    id: 'spoiler',
    name: '空气尾翼',
    extraMass: 0.4,
    airDragMult: 0.72,   // 降低风阻
    downforce: 0.09,     // 随速度平方增加的下压力，跳台更稳
    pitchStabilize: 2.4, // 空中抑制翻滚
  },
  soap: {
    id: 'soap',
    name: '洗洁精底盘',
    extraMass: 0.3,
    airDragMult: 0.96,
    downforce: 0,
    chassisFriction: 0.005, // 翻车或刮底盘几乎零摩擦！
  },
  ice: {
    id: 'ice',
    name: '融化冰块',
    extraMass: 5.0,      // 起步极重，势能拉满
    meltDuration: 5.5,   // 5.5 秒内逐渐融化掉 5kg
    airDragMult: 1.04,
    downforce: 0,
  },
  spring: {
    id: 'spring',
    name: '定时弹簧',
    extraMass: 0.6,
    airDragMult: 1.02,
    downforce: 0,
    triggerTime: 2.2,    // 发车 2.2 秒自动弹射
    impulseStrength: 68, // 强力前推冲量
  },
  magnet: {
    id: 'magnet',
    name: '磁力底盘',
    extraMass: 0.8,
    airDragMult: 1.0,
    downforce: 0,
    magnetForce: 32,     // 贴近赛道时强力向下吸附，过搓衣板不弹跳
  },
};
