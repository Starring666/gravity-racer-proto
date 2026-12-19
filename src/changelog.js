export const LATEST_BUILD = {
  version: 'v1.26',
  time: '2026-12-20 00:47',
  title: '根治截图中 body.mass() WASM unreachable 异常（纯 JS 质量缓存 + DNF 无损休眠不破坏 Arena）',
  notes: [
    '精准根治截图报错 RuntimeError: Unreachable code should not be executed (evaluating body.mass())：彻底移除 120Hz 物理循环内所有跨 WASM 的 body.mass() 调用，改为纯 JS 实时维护精确质量；',
    'DNF 淘汰改为「隐藏 3D 模型 + 禁用休眠刚体（body.setEnabled(false)）」，不再在比赛途中调用 world.removeRigidBody 破坏 Rapier3D 内部刚体 Arena 索引表（重置回车间时统一释放）！',
  ],
};
