export const LATEST_BUILD = {
  version: 'v0.97',
  time: '2026-12-14 22:42',
  title: '修复未装超车门时追尾被防穿模求解器横向瞬移的 Bug',
  notes: [
    '修复 resolveCarPairSeparation 最小分离轴（MTV）判定：仅在横向穿透小于纵向穿透（penR < penT 且 penR ≤ 0.65m）的真正并排挤压时才执行横向分离，彻底杜绝普通追尾碰撞被误判为并排穿模而瞬间横移“假变道”',
  ],
};
