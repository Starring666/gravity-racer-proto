export const LATEST_BUILD = {
  version: 'v0.31',
  time: '2026-12-14 13:01',
  title: '根治起步加速 & 120Hz 高刷屏微小抽搐',
  notes: [
    '修复 120Hz 高刷屏（如 MacBook ProMotion）隔帧无物理步时相机 FOV 误读最高时速、且未用插值坐标更新镜头导致的起步微抽',
    '四轮悬架升级为基于 25cm 高精度连续样条的解析接触计算，彻底告别多边形 Trimesh 三角接缝导致的射线漏检与法线跳变微抖',
    '物理赛道 Trimesh 顶点全部焊接合并，碰撞面无缝隙更稳定',
  ],
};
