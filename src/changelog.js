export const LATEST_BUILD = {
  version: 'v0.24',
  time: '2026-12-14 12:27',
  title: '全四边形角点补片（All-Quad Corner Patch）消除 C 面交叉反光断层',
  notes: [
    '彻底移除 C 面交汇处的三角扇高极点（导致法线捏合与反光断层的元凶）',
    '采用 Blender 硬表面标准「All-Quad Corner Patch」：4 段倒角配合 2×2 全四边形孔斯曲面角点网格 + 面积平方加权法线，让 C 面交叉处的高光平滑连贯流动！',
  ],
};
