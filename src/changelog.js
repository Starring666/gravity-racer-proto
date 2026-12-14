export const LATEST_BUILD = {
  version: 'v0.53',
  time: '2026-12-14 15:47',
  title: '根治第二辆车“一顿一顿不连贯”（关闭双车 CCD TOI 卡顿）',
  notes: [
    '在 120Hz 高频物理步下关闭 Rapier3D 的双车 CCD（此前两车高速并排接近时 Rapier 的 CCD 碰撞时间截断会频繁把另一辆车冻住微步，导致肉眼可见的“一顿一顿”）',
    '插值快照改为严格串联 prevPos.copy(currPos)，并在掉帧时清零多余累加器，双车高速并行丝滑连贯',
  ],
};
