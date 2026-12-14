export const WHEELS = {
  standard: {
    id: 'standard',
    name: '超跑低趴胎',
    radius: 0.16,      // 刚性直轴无悬挂，缩小至 60% 极致低趴
    width: 0.12,
    latGrip: 0.24,
    rollDrag: 0.0045,
    airMult: 1.0,
    rimColor: 0xd7dce4,
  },
  ceramic: {
    id: 'ceramic',
    name: '陶瓷刀锋轮',
    radius: 0.15,
    width: 0.09,
    latGrip: 0.10,
    rollDrag: 0.0010,
    airMult: 0.85,
    rimColor: 0xf47248,
  },
  monster: {
    id: 'monster',
    name: '稳控宽胎',
    radius: 0.20,
    width: 0.15,
    latGrip: 0.48,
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
