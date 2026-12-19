export const LATEST_BUILD = {
  version: 'v1.17',
  time: '2026-12-19 22:25',
  title: '修复移动端多圈（第 6 圈）内存飙升卡死：120Hz 物理零垃圾分配重构 + 显存/WASM 泄漏根治',
  notes: [
    '根治 120Hz 物理热循环内存风暴：新增零分配 sampleInto() 与预分配对象池，将 5 车同场每秒约 25 万次的 THREE.Vector3 / 样条对象临时分配压降至接近 0，彻底消除手机端长时间多圈比赛触发 GC 假死与 OOM 崩溃！',
    '修复 Rapier3D WASM 射线复用与磁力解析吸轨（零 WASM 堆泄漏）、补全车辆销毁时的 GPU Geometry/Material 显存释放、限制影子车录制帧数上限，并加入移动端热降频物理步数上限保护与状态栏 DOM 变更缓存！',
  ],
};
