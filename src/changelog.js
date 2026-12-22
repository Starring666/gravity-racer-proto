export const LATEST_BUILD = {
  version: 'v1.67',
  time: '2026-12-22 21:03',
  title: 'Three.js GroundedSkybox 真照片全景实景环境 + 透明承影地板',
  notes: [
    '改用 Three.js 官方 GroundedSkybox，将 3K 真实实拍日光橡木客厅全景（lebombo_sky.jpg，仅 251 KB）下半球精准压平铺在赛道底面，彻底告别代码手砌建筑的塑料感；',
    '搭配透明 ShadowMaterial 承影地板与 100% 静态全赛道太阳主光（精准对齐照片里落地窗的真实阳光方向），赛道与桥墩的阴影直接落在真照片木地板上；',
    '整套环境仅 2 个 Draw Call，且晶体车身清漆通过同源 32-bit HDRI（lebombo_1k.hdr）与实景反射完全融为一体，手机端更轻更顺滑！',
  ],
};
