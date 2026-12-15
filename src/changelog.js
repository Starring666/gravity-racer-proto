export const LATEST_BUILD = {
  version: 'v1.04',
  time: '2026-12-15 10:50',
  title: '紧急修复法拉利 F40 网格数据结构导致场景未渲染的问题',
  notes: [
    '修复 createFerrariF40Visual 传给 buildFlatPanelG2BevelCar 的顶点数组与索引格式不匹配（现已严格对齐 indices 格式），法拉利 F40 与全部赛道立刻恢复正常渲染',
  ],
};
