export const WHEELS = {
  standard: {
    id: 'standard',
    name: '超跑低趴胎',
    radius: 0.16,      // 缩小至原尺寸 60%，极致低趴贴地
    width: 0.12,
    restLen: 0.08,     // 超短行程硬核低趴悬架
    stiffness: 1850,
    damping: 78,
    latGrip: 0.24,
    rollDrag: 0.0045,
    rimColor: 0xd7dce4,
  },
  ceramic: {
    id: 'ceramic',
    name: '陶瓷刀锋轮',
    radius: 0.15,
    width: 0.09,
    restLen: 0.07,
    stiffness: 2100,
    damping: 72,
    latGrip: 0.10,
    rollDrag: 0.0032,
    rimColor: 0xf47248,
  },
  monster: {
    id: 'monster',
    name: '稳控宽胎',
    radius: 0.20,
    width: 0.15,
    restLen: 0.10,
    stiffness: 1450,
    damping: 74,
    latGrip: 0.48,
    rollDrag: 0.0059,
    rimColor: 0xe8b944,
  },
};

export const MODS = {
  none: {
    id: 'none',
    name: '无改装',
    extraMass: 0,
  },
  spoiler: {
    id: 'spoiler',
    name: '晶体GT尾翼',
    extraMass: 0.4,
  },
  soap: {
    id: 'soap',
    name: '洗洁精涂层',
    extraMass: 0.3,
    soapSlide: true, // 车身与护栏/路面摩擦接近 0
  },
  ice: {
    id: 'ice',
    name: '融化冰晶',
    extraMass: 5.0,
    meltSec: 5.5,
  },
  spring: {
    id: 'spring',
    name: '定时推进器',
    extraMass: 0.5,
    triggerSec: 2.0,
    boostImpulse: 120,
  },
  magnet: {
    id: 'magnet',
    name: '磁力吸轨',
    extraMass: 0.8,
    magForce: 42,
  },
  doors: {
    id: 'doors',
    name: '弹射超车门',
    extraMass: 0.45,
    doorCooldown: 4.0,
  },
};
