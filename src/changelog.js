export const LATEST_BUILD = {
  version: 'v1.61',
  time: '2026-12-20 20:38',
  title: '暂时关闭并保留蹭墙羽翼特效（保留车底阴影与赛道微糙纹理）',
  notes: [
    '通过 ENABLE_WALL_RUB_WINGS = false 开关暂时关闭蹭墙羽翼特效，回归之前的清爽蹭墙表现（零渲染与加载开销）；',
    'v1.60 的独角兽精抠贴图与动态碎片 Shader 代码已完整保留在 src/fx.js 与 assets/unicorn_wing.png 中，日后随时可一键恢复或继续打磨；',
    '车底实时阴影、柔和 Contact AO 与赛道细腻微糙度/凹凸纹理继续生效。',
  ],
};
