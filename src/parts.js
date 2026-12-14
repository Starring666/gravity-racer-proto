export const WHEELS = {
  standard: {
    id: 'standard',
    name: '超跑光头胎',
    radius: 0.37,
    width: 0.28,
    restLen: 0.28,
    stiffness: 280,
    damping: 26,
    latGrip: 0.24,     // 真实玩具硬胎：可顺滑侧滑漂移，绝不搓胎刹停
    rollDrag: 0.0045,
    airMult: 1.0,
    rimColor: 0xd7dce4,
  },
  ceramic: {
    id: 'ceramic',
    name: '陶瓷刀锋轮',
    radius: 0.34,
    width: 0.18,
    restLen: 0.22,
    stiffness: 360,
    damping: 20,
    latGrip: 0.10,     // 极低侧向滑动阻力，弯道丝滑大漂移
    rollDrag: 0.0010,
    airMult: 0.85,
    rimColor: 0xf47248,
  },
  monster: {
    id: 'monster',
    name: '大脚稳控轮',
    radius: 0.48,
    width: 0.38,
    restLen: 0.40,
    stiffness: 210,
    damping: 30,
    latGrip: 0.48,     // 相对抓地更稳，但高速依然允许自然侧滑
    rollDrag: 0.0085,
    airMult: 1.18,
    rimColor: 0xe8b944,
  },
};

export const MODS = {
  none: {
    id: 'none',
    name: '无改装',
    extraMass: 0,
    airMult: 1.0,
    downforce: 0,
  },
  spoiler: {
    id: 'spoiler',
    name: '晶体GT尾翼',
    extraMass: 0.4,
    airMult: 0.70,
    downforce: 0.065,
    pitchStab: 3.5,
  },
  soap: {
    id: 'soap',
    name: '洗洁精涂层',
    extraMass: 0.3,
    airMult: 0.94,
    downforce: 0,
    soapSlide: true, // 车身与护栏/路面摩擦接近 0
  },
  ice: {
    id: 'ice',
    name: '融化冰晶',
    extraMass: 5.0,
    meltSec: 5.5,
    airMult: 1.02,
    downforce: 0,
  },
  spring: {
    id: 'spring',
    name: '定时推进器',
    extraMass: 0.5,
    airMult: 1.0,
    downforce: 0,
    triggerSec: 2.0,
    boostImpulse: 120,
  },
  magnet: {
    id: 'magnet',
    name: '磁力吸轨',
    extraMass: 0.8,
    airMult: 1.0,
    downforce: 0,
    magForce: 42,
  },
};
