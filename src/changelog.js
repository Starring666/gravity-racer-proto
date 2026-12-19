export const LATEST_BUILD = {
  version: 'v1.32',
  time: '2026-12-20 01:17',
  title: '根治空心赛道 Trimesh 双面夹死车头/车尾（ORIENTED + FIX_INTERNAL_EDGES）',
  notes: [
    '找到车头/车尾扎进赛道后被死死卡住滑行的真正元凶：Rapier3D 默认 Trimesh 是双面空心薄壳，跳桥重落地时车头碰撞箱一旦砸穿顶面，就会被顶面背面反向往下压、底面往上顶，像夹子一样夹死在 30cm 空心桥面里滑行；',
    '为赛道物理网格启用 RAPIER.TriMeshFlags.ORIENTED | FIX_INTERNAL_EDGES（单面外法线 + 消除内边幽灵碰撞），彻底杜绝背面夹死，且 100% 不改变 360° 大回环手感！',
  ],
};
