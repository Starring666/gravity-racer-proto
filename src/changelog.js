export const LATEST_BUILD = {
  version: 'v1.68',
  time: '2026-12-22 21:08',
  title: '还原清爽展厅环境 + 真实风火轮注塑塑料轨道材质升级',
  notes: [
    '将环境还原回清爽的 v1.66 阳光现代展厅（保留 100% 静态全赛道阳光阴影与 2.0s 基础进站）；',
    '彻底重做主赛道材质（src/tracks.js）：从旧版死板的哑光金属感（roughness 0.92 / metalness 0.24 / envMap 0.26）升级为真实风火轮注塑 ABS/PP 玩具塑料（MeshPhysicalMaterial, metalness 0, IOR 1.49, clearcoat 0.65, envMapIntensity 1.25）；',
    '新增 1024×512 真实注塑塑料三通道纹理：每 10m 一道带倒角高光边缘的拼接段缝、纵向挤出细筋与微擦痕粗糙度变化，让阳光与窗光在橙色塑料轨道与弯道护栏上真实流动！',
  ],
};
