export const LATEST_BUILD = {
  version: 'v1.64',
  time: '2026-12-22 20:28',
  title: '紧急修复 v1.63 渲染循环 sunVec 未定义导致黑屏/空白的 Bug',
  notes: [
    '修复 src/main.js 中 updateCamera() 误引用已移除变量 sunVec（改为 sunlitGallery.sunDir）导致的首次渲染中断问题；',
    '阳光现代建筑收藏展厅、CC0 真实 HDRI 环境反射与橡木/灰泥 PBR 材质现已正常完整渲染！',
  ],
};
