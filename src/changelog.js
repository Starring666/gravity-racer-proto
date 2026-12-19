export const LATEST_BUILD = {
  version: 'v1.20',
  time: '2026-12-19 22:54',
  title: '根治 iOS Safari 物理 WASM 崩停：升级 Rapier3D 0.14 → 0.21.0 + 物理世界异常自愈重建 + 赛道显存释放',
  notes: [
    '精准定位 iOS Safari 卡死根因（车冻结、视角可切、改调校赛道消失）：是旧版 Rapier3D 0.14.0 的 WASM 物理世界在 iOS WebKit 长时间运行后触发 Rust Panic 导致整个 world 实例中毒，后续 step/removeRigidBody 全部抛错！',
    '核心升级：将物理引擎从 @dimforge/rapier3d-compat@0.14.0 升级至最新稳定版 0.21.0（包含两年来的 WASM 内存管理、求解器与 Safari WebKit 稳定性修复）；',
    '加入物理世界异常捕获与自愈机制（recreatePhysicsWorld + world.free + 赛道/车辆完整显存释放）：万一发生极端异常，会直接显示精确报错且双击/调校自动重建全新物理世界，绝不再出现赛道消失或必须刷新页面！',
  ],
};
