export const LATEST_BUILD = {
  version: 'v0.75',
  time: '2026-12-14 19:23',
  title: '撤回 v0.74 抬高重心 + 自动消除任意车型碰撞盒尖角',
  notes: [
    '撤回 v0.74 抬高主碰撞盒导致的重心上移，恢复低重心贴地分布',
    '在通用适配层 extractCarPhysicsProfile 中恢复按车宽自适应的大圆角胶囊包络（borderR = min(0.16, halfW × 0.22)），对任何 3D 车型都自动消除所有尖角，配合已修好符号的防倾杆既不绊飞也不易侧立',
  ],
};
