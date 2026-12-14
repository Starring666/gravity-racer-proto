export const LATEST_BUILD = {
  version: 'v0.60',
  time: '2026-12-14 18:01',
  title: '上线「任意 3D 车型自动物理适配层」',
  notes: [
    '新增 normalizeCarMesh 与 extractCarPhysicsProfile：不再写死任何车型尺寸，直接从任意 3D 模型的真实顶点自动计算包围盒、主/座舱碰撞盒、8 个最宽护栏轮廓点、4 个车底防铲地护板点、四轮轮拱锚点与真实转动惯量',
    '当前超跑已全面切至该自动适配层实时运行，后续接入“拍照生成 3D 极简车”或导入任意 GLB 车型均可即插即跑',
  ],
};
