import * as THREE from 'three';
import { WHEELS, MODS } from './parts.js';

/**
 * Helper to create a flat-shaded angular BufferGeometry from a list of triangle/quad vertex arrays
 */
function buildFacetedGeometry(faces) {
  const pos = [];
  for (const f of faces) {
    if (f.length === 3) {
      pos.push(...f[0], ...f[1], ...f[2]);
    } else if (f.length === 4) {
      pos.push(...f[0], ...f[1], ...f[2], ...f[0], ...f[2], ...f[3]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Catmull-Clark Subdivision Surface with Pixar Semi-Sharp Creases (DeRose–Kass–Truong):
 * Industry-standard Class-A automotive / Pixar one-piece molded G2 (C²) curvature-continuous surfacing!
 * - Keeps the exact original Lamborghini faceted wedge silhouette via semi-sharp edge crease weights
 * - Automatically blends shallow-angle faces seamlessly into one unified shell
 * - Handles BOTH convex ridges AND concave creases (e.g. hood↔windshield) with true G2 smooth curvature
 * - Welds smooth vertex normals across the entire one-piece surface so clearcoat reflections NEVER break!
 */
function buildCatmullClarkSupercar(baseVerts, baseFaces, iterations = 3) {
  let verts = baseVerts.map((v) => new THREE.Vector3(v[0], v[1], v[2]));
  let faces = baseFaces.map((f) => ({ indices: [...f.indices], matIdx: f.matIdx }));

  const eKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  // Ensure consistent outward face winding on the closed manifold cage
  const interior = new THREE.Vector3(0, 0.08, 0);
  const faceNormals = faces.map((f) => {
    const c = new THREE.Vector3();
    for (const idx of f.indices) c.add(verts[idx]);
    c.divideScalar(f.indices.length);
    const e1 = new THREE.Vector3().subVectors(verts[f.indices[1]], verts[f.indices[0]]);
    const e2 = new THREE.Vector3().subVectors(verts[f.indices[2]], verts[f.indices[0]]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    if (n.dot(c.clone().sub(interior)) < 0) {
      f.indices.reverse();
      n.negate();
    }
    return n;
  });

  // Assign semi-sharp crease weights automatically from real dihedral angles between adjacent faces:
  // - Shallow angles (< 22°): crease = 0 -> blends completely smoothly into one unified Class-A panel
  // - Character creases (>= 22°): crease = 1.35..1.85 -> holds crisp Lamborghini silhouette,
  //   then smooths on final iterations into a fine, mathematically G2-continuous curved C-bevel!
  let edgeSharpness = new Map();
  const adjFacesForEdge = new Map();
  faces.forEach((f, fi) => {
    const len = f.indices.length;
    for (let i = 0; i < len; i++) {
      const k = eKey(f.indices[i], f.indices[(i + 1) % len]);
      if (!adjFacesForEdge.has(k)) adjFacesForEdge.set(k, []);
      adjFacesForEdge.get(k).push(fi);
    }
  });

  for (const [k, fList] of adjFacesForEdge.entries()) {
    if (fList.length === 2) {
      const f0 = faces[fList[0]], f1 = faces[fList[1]];
      const dot = THREE.MathUtils.clamp(faceNormals[fList[0]].dot(faceNormals[fList[1]]), -1, 1);
      const deg = (Math.acos(dot) * 180) / Math.PI;
      const matBoundary = f0.matIdx !== f1.matIdx;
      if (deg >= 22 || matBoundary) {
        // Sharper folds get tighter G2 bevels (1.55~1.85); moderate folds get silky G2 transitions (1.15~1.55)
        const sharp = THREE.MathUtils.clamp(0.95 + (deg / 90) * 0.9, 1.25, 1.85);
        edgeSharpness.set(k, matBoundary ? Math.max(sharp, 1.6) : sharp);
      } else {
        edgeSharpness.set(k, 0.0);
      }
    } else {
      edgeSharpness.set(k, 1.5);
    }
  }

  // Run Catmull-Clark subdivision iterations
  for (let iter = 0; iter < iterations; iter++) {
    const nVerts = verts.length;

    // 1. Face Points
    const facePts = faces.map((f) => {
      const p = new THREE.Vector3();
      for (const idx of f.indices) p.add(verts[idx]);
      return p.divideScalar(f.indices.length);
    });

    // Build edge adjacency & vertex adjacency
    const edges = new Map(); // eKey -> { a, b, fIds: [], sharp, idx }
    const vertFaces = Array.from({ length: nVerts }, () => []);
    const vertEdges = Array.from({ length: nVerts }, () => []);

    faces.forEach((f, fi) => {
      const len = f.indices.length;
      for (let i = 0; i < len; i++) {
        const a = f.indices[i];
        const b = f.indices[(i + 1) % len];
        vertFaces[a].push(fi);
        const k = eKey(a, b);
        if (!edges.has(k)) {
          const eObj = { a: Math.min(a, b), b: Math.max(a, b), fIds: [], sharp: edgeSharpness.get(k) || 0, idx: -1 };
          edges.set(k, eObj);
          vertEdges[a].push(eObj);
          vertEdges[b].push(eObj);
        }
        edges.get(k).fIds.push(fi);
      }
    });

    const newVerts = [];

    // 2. Updated Original Vertices (Catmull-Clark + DeRose-Kass-Truong Semi-Sharp Crease Rules)
    for (let vi = 0; vi < nVerts; vi++) {
      const P = verts[vi];
      const incF = vertFaces[vi];
      const incE = vertEdges[vi];
      const n = incF.length;

      // Standard smooth Catmull-Clark position
      const Q = new THREE.Vector3();
      for (const fi of incF) Q.add(facePts[fi]);
      Q.divideScalar(n);

      const R = new THREE.Vector3();
      for (const e of incE) {
        R.add(verts[e.a]).add(verts[e.b]).multiplyScalar(1); // sum endpoints, divide by 2*incE.length below
      }
      R.divideScalar(incE.length * 2);

      const vSmooth = new THREE.Vector3()
        .addScaledVector(Q, 1 / n)
        .addScaledVector(R, 2 / n)
        .addScaledVector(P, (n - 3) / n);

      const sharpEdges = incE.filter((e) => e.sharp > 0);
      if (sharpEdges.length === 2) {
        // Crease vertex rule: (P_a + 6*P + P_b) / 8 blended by average crease sharpness
        const e0 = sharpEdges[0], e1 = sharpEdges[1];
        const nb0 = e0.a === vi ? verts[e0.b] : verts[e0.a];
        const nb1 = e1.a === vi ? verts[e1.b] : verts[e1.a];
        const vCrease = new THREE.Vector3()
          .add(nb0)
          .addScaledVector(P, 6)
          .add(nb1)
          .divideScalar(8);
        const w = Math.min(1, (e0.sharp + e1.sharp) * 0.5);
        newVerts.push(vSmooth.lerp(vCrease, w));
      } else if (sharpEdges.length >= 3) {
        // Corner vertex rule: pin toward P blended by average sharpness
        let sSum = 0;
        for (const e of sharpEdges) sSum += e.sharp;
        const w = Math.min(1, sSum / sharpEdges.length);
        newVerts.push(vSmooth.lerp(P, w));
      } else {
        newVerts.push(vSmooth);
      }
    }

    // 3. Add Face Points to newVerts
    const facePtStart = newVerts.length;
    for (const fp of facePts) newVerts.push(fp);

    // 4. Add Edge Points to newVerts
    for (const e of edges.values()) {
      e.idx = newVerts.length;
      const eSharp = new THREE.Vector3().addVectors(verts[e.a], verts[e.b]).multiplyScalar(0.5);
      if (e.fIds.length === 2) {
        const eSmooth = new THREE.Vector3()
          .add(verts[e.a])
          .add(verts[e.b])
          .add(facePts[e.fIds[0]])
          .add(facePts[e.fIds[1]])
          .multiplyScalar(0.25);
        const w = Math.min(1, e.sharp);
        newVerts.push(eSmooth.lerp(eSharp, w));
      } else {
        newVerts.push(eSharp);
      }
    }

    // 5. Build Child Quads & Decay Edge Sharpness by 1.0
    const newFaces = [];
    const nextSharpness = new Map();

    faces.forEach((f, fi) => {
      const len = f.indices.length;
      const fIdx = facePtStart + fi;
      for (let i = 0; i < len; i++) {
        const vCur = f.indices[i];
        const vNext = f.indices[(i + 1) % len];
        const vPrev = f.indices[(i - 1 + len) % len];
        const eNext = edges.get(eKey(vCur, vNext));
        const ePrev = edges.get(eKey(vPrev, vCur));

        newFaces.push({
          indices: [vCur, eNext.idx, fIdx, ePrev.idx],
          matIdx: f.matIdx,
        });

        const sNext = Math.max(0, eNext.sharp - 1.0);
        const sPrev = Math.max(0, ePrev.sharp - 1.0);
        if (sNext > 0) nextSharpness.set(eKey(vCur, eNext.idx), sNext);
        if (sPrev > 0) nextSharpness.set(eKey(vCur, ePrev.idx), sPrev);
      }
    });

    verts = newVerts;
    faces = newFaces;
    edgeSharpness = nextSharpness;
  }

  // 6. Compute Unified Welded Face-Area-Weighted G2 Vertex Normals across the ENTIRE one-piece car!
  const weldedNormals = Array.from({ length: verts.length }, () => new THREE.Vector3());
  for (const f of faces) {
    const [i0, i1, i2, i3] = f.indices;
    // Area-weighted normal via cross product (unnormalized cross = 2 * triangle area!)
    const nA = new THREE.Vector3()
      .subVectors(verts[i1], verts[i0])
      .cross(new THREE.Vector3().subVectors(verts[i2], verts[i0]));
    const nB = new THREE.Vector3()
      .subVectors(verts[i2], verts[i0])
      .cross(new THREE.Vector3().subVectors(verts[i3], verts[i0]));
    const fN = nA.add(nB);
    weldedNormals[i0].add(fN);
    weldedNormals[i1].add(fN);
    weldedNormals[i2].add(fN);
    weldedNormals[i3].add(fN);
  }
  for (const n of weldedNormals) {
    if (n.lengthSq() > 1e-8) n.normalize();
  }

  // 7. Split into 3 material BufferGeometries sharing the exact welded G2 positions & normals
  const buckets = [
    { pos: [], norm: [] },
    { pos: [], norm: [] },
    { pos: [], norm: [] },
  ];

  for (const f of faces) {
    const b = buckets[f.matIdx];
    const [i0, i1, i2, i3] = f.indices;
    const tris = [
      [i0, i1, i2],
      [i0, i2, i3],
    ];
    for (const [a, c, d] of tris) {
      b.pos.push(verts[a].x, verts[a].y, verts[a].z, verts[c].x, verts[c].y, verts[c].z, verts[d].x, verts[d].y, verts[d].z);
      b.norm.push(
        weldedNormals[a].x, weldedNormals[a].y, weldedNormals[a].z,
        weldedNormals[c].x, weldedNormals[c].y, weldedNormals[c].z,
        weldedNormals[d].x, weldedNormals[d].y, weldedNormals[d].z
      );
    }
  }

  return buckets.map((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    return geo;
  });
}

/**
 * Flat-Panel + True G2 Quintic Bezier Edge-Beveler:
 * - Every main body panel stays 100% DEAD FLAT (zero ballooning / zero pillowing!)
 * - Only the narrow face-to-face edges (2.2cm) are shaved into a 5-segment flush G2 curve
 * - Uses the exact original sharp ridge point V for Bezier control points (a0 -> V <- a1),
 *   so BOTH convex ridges AND concave creases (hood↔windshield) are 100% flush & NEVER sunken in!
 * - Uses Quintic G2 Smoothstep (6u⁵ - 15u⁴ + 10u³) for normals so curvature eases 0 -> peak -> 0
 *   with ZERO G1 transition crease where the flat panel meets the bevel!
 */
function buildFlatPanelG2BevelCar(baseVerts, baseFaces, bevelWidth = 0.022) {
  const buckets = [
    { pos: [], norm: [] },
    { pos: [], norm: [] },
    { pos: [], norm: [] },
  ];

  const pushTri = (matIdx, p0, p1, p2, n0, n1, n2) => {
    const b = buckets[matIdx];
    b.pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    b.norm.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
  };

  const pushOrientedQuad = (matIdx, p0, p1, p2, p3, n0, n1, n2, n3, refN) => {
    const e1 = new THREE.Vector3().subVectors(p1, p0);
    const e2 = new THREE.Vector3().subVectors(p2, p0);
    const faceN = new THREE.Vector3().crossVectors(e1, e2);
    if (faceN.dot(refN) >= 0) {
      pushTri(matIdx, p0, p1, p2, n0, n1, n2);
      pushTri(matIdx, p0, p2, p3, n0, n2, n3);
    } else {
      pushTri(matIdx, p0, p2, p1, n0, n2, n1);
      pushTri(matIdx, p0, p3, p2, n0, n3, n2);
    }
  };

  const verts = baseVerts.map((v) => new THREE.Vector3(v[0], v[1], v[2]));
  const interior = new THREE.Vector3(0, 0.08, 0);
  const eKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const edgeMap = new Map();
  const vertexCorners = new Map();

  for (let fi = 0; fi < baseFaces.length; fi++) {
    const { indices, matIdx } = baseFaces[fi];
    const pts = indices.map((idx) => verts[idx]);

    const center = new THREE.Vector3();
    for (const p of pts) center.add(p);
    center.divideScalar(pts.length);

    const e1 = new THREE.Vector3().subVectors(pts[1], pts[0]);
    const e2 = new THREE.Vector3().subVectors(pts[2], pts[0]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    if (n.dot(center.clone().sub(interior)) < 0) n.negate();

    const insetPts = pts.map((p) => {
      const toC = new THREE.Vector3().subVectors(center, p);
      const d = toC.length();
      const shift = Math.min(bevelWidth, d * 0.28);
      return p.clone().addScaledVector(toC.normalize(), shift);
    });

    // 100% FLAT main panel with uniform outward face normal n
    for (let i = 1; i < insetPts.length - 1; i++) {
      const triN = new THREE.Vector3()
        .subVectors(insetPts[i], insetPts[0])
        .cross(new THREE.Vector3().subVectors(insetPts[i + 1], insetPts[0]));
      if (triN.dot(n) >= 0) {
        pushTri(matIdx, insetPts[0], insetPts[i], insetPts[i + 1], n, n, n);
      } else {
        pushTri(matIdx, insetPts[0], insetPts[i + 1], insetPts[i], n, n, n);
      }
    }

    for (let i = 0; i < indices.length; i++) {
      const vi = indices[i];
      if (!vertexCorners.has(vi)) vertexCorners.set(vi, []);
      vertexCorners.get(vi).push({ pt: insetPts[i], n, matIdx });

      const next = (i + 1) % indices.length;
      const vj = indices[next];
      const k = eKey(vi, vj);
      if (!edgeMap.has(k)) edgeMap.set(k, []);
      edgeMap.get(k).push({
        vi,
        vj,
        pA: insetPts[i],
        pB: insetPts[next],
        origA: verts[vi],
        origB: verts[vj],
        n,
        matIdx,
      });
    }
  }

  // Quintic G2 Smoothstep: s(0)=0, s(1)=1, s'(0)=s'(1)=0, s''(0)=s''(1)=0
  const quintic = (u) => u * u * u * (u * (u * 6 - 15) + 10);

  // Cubic Bezier anchored to the exact original sharp ridge point V (works for BOTH convex & concave!)
  const evalBezier = (p0, origV, p3, u) => {
    const p1 = new THREE.Vector3().lerpVectors(p0, origV, 0.66);
    const p2 = new THREE.Vector3().lerpVectors(p3, origV, 0.66);
    const t = 1 - u;
    return new THREE.Vector3()
      .addScaledVector(p0, t * t * t)
      .addScaledVector(p1, 3 * t * t * u)
      .addScaledVector(p2, 3 * t * u * u)
      .addScaledVector(p3, u * u * u);
  };

  const SEGS = 5;
  for (const list of edgeMap.values()) {
    if (list.length !== 2) continue;
    const e0 = list[0], e1 = list[1];
    const sameDir = e0.vi === e1.vi;
    const a0 = e0.pA, b0 = e0.pB;
    const a1 = sameDir ? e1.pA : e1.pB;
    const b1 = sameDir ? e1.pB : e1.pA;
    const origA = e0.origA;
    const origB = e0.origB;

    const n0 = e0.n, n1 = e1.n;
    const nMid = new THREE.Vector3().addVectors(n0, n1);
    if (nMid.lengthSq() < 1e-4) nMid.copy(n0);
    else nMid.normalize();

    // 治本修复：之前整条直棱两端的法线完全一致(N0===N0)，导致无穷远环境贴图反光时整条C面一起死亮！
    // 加入极细微的“沿棱长方向自然法线弧度”（仅在C面中段生效，u=0/1处严格归零，主平面仍100%平直），
    // 让高光在C面上自然形成有起有落的局部亮点与明暗渐变！
    const edgeDir = new THREE.Vector3().subVectors(origB, origA);
    const edgeLen = edgeDir.length();
    if (edgeLen > 1e-4) edgeDir.divideScalar(edgeLen);
    const crownAmt = Math.min(0.22, edgeLen * 0.14);

    for (let s = 0; s < SEGS; s++) {
      const u0 = s / SEGS;
      const u1 = (s + 1) / SEGS;
      const w0 = quintic(u0);
      const w1 = quintic(u1);

      const A0 = evalBezier(a0, origA, a1, u0);
      const A1 = evalBezier(a0, origA, a1, u1);
      const B0 = evalBezier(b0, origB, b1, u0);
      const B1 = evalBezier(b0, origB, b1, u1);

      const baseN0 = new THREE.Vector3().lerpVectors(n0, n1, w0).normalize();
      const baseN1 = new THREE.Vector3().lerpVectors(n0, n1, w1).normalize();

      // Bell curve peaking at bevel center (u=0.5), strictly 0 at flat-panel seams (u=0 & u=1)
      const bell0 = Math.sin(Math.PI * u0);
      const bell1 = Math.sin(Math.PI * u1);
      const NA0 = baseN0.clone().addScaledVector(edgeDir, -crownAmt * bell0).normalize();
      const NB0 = baseN0.clone().addScaledVector(edgeDir,  crownAmt * bell0).normalize();
      const NA1 = baseN1.clone().addScaledVector(edgeDir, -crownAmt * bell1).normalize();
      const NB1 = baseN1.clone().addScaledVector(edgeDir,  crownAmt * bell1).normalize();

      const matIdx = s < SEGS / 2 ? e0.matIdx : e1.matIdx;
      pushOrientedQuad(matIdx, A0, B0, B1, A1, NA0, NB0, NB1, NA1, nMid);
    }
  }

  // 3. Smooth G2 Domed Corner Patches (shares exact 5-segment Bezier boundary & normals with adjacent C-bevels!)
  for (const [vi, corners] of vertexCorners.entries()) {
    if (corners.length < 3) continue;
    const origV = verts[vi];
    const avgN = new THREE.Vector3();
    const avgP = new THREE.Vector3();
    for (const c of corners) {
      avgN.add(c.n);
      avgP.add(c.pt);
    }
    if (avgN.lengthSq() < 1e-4) continue;
    avgN.normalize();
    avgP.divideScalar(corners.length);
    // Smooth domed corner apex bowed cleanly toward origV (matches Bezier height!)
    const apex = new THREE.Vector3().lerpVectors(avgP, origV, 0.50);

    const ref = Math.abs(avgN.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tanX = new THREE.Vector3().crossVectors(ref, avgN).normalize();
    const tanY = new THREE.Vector3().crossVectors(avgN, tanX).normalize();

    const sorted = corners
      .map((c) => {
        const d = new THREE.Vector3().subVectors(c.pt, avgP);
        return { ...c, ang: Math.atan2(d.dot(tanY), d.dot(tanX)) };
      })
      .sort((a, b) => a.ang - b.ang);

    for (let i = 0; i < sorted.length; i++) {
      const c0 = sorted[i];
      const c1 = sorted[(i + 1) % sorted.length];

      // Subdivide corner boundary with the EXACT same 5-segment Bezier & Quintic G2 normals as the C-bevel strip!
      for (let s = 0; s < SEGS; s++) {
        const u0 = s / SEGS;
        const u1 = (s + 1) / SEGS;
        const w0 = quintic(u0);
        const w1 = quintic(u1);

        const B0 = evalBezier(c0.pt, origV, c1.pt, u0);
        const B1 = evalBezier(c0.pt, origV, c1.pt, u1);
        const NB0 = new THREE.Vector3().lerpVectors(c0.n, c1.n, w0).normalize();
        const NB1 = new THREE.Vector3().lerpVectors(c0.n, c1.n, w1).normalize();

        // Intermediate dome ring at 50% between apex and Bezier boundary for silky curved corner shading
        const M0 = new THREE.Vector3().lerpVectors(apex, B0, 0.5).lerp(origV, 0.12);
        const M1 = new THREE.Vector3().lerpVectors(apex, B1, 0.5).lerp(origV, 0.12);
        const NM0 = new THREE.Vector3().lerpVectors(avgN, NB0, 0.5).normalize();
        const NM1 = new THREE.Vector3().lerpVectors(avgN, NB1, 0.5).normalize();

        // Material boundary aligns 100% cleanly with the adjacent C-bevel strip!
        const matIdx = s < SEGS / 2 ? c0.matIdx : c1.matIdx;

        // Inner triangle (apex -> M0 -> M1)
        const tN = new THREE.Vector3().subVectors(M0, apex).cross(new THREE.Vector3().subVectors(M1, apex));
        if (tN.dot(avgN) >= 0) {
          pushTri(matIdx, apex, M0, M1, avgN, NM0, NM1);
        } else {
          pushTri(matIdx, apex, M1, M0, avgN, NM1, NM0);
        }
        // Outer curved quad (M0 -> B0 -> B1 -> M1)
        pushOrientedQuad(matIdx, M0, B0, B1, M1, NM0, NB0, NB1, NM1, avgN);
      }
    }
  }

  return buckets.map((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    return geo;
  });
}

/**
 * Builds the EXACT original flat-panel Lamborghini wedge supercar with fine G2 edge bevels!
 */
export function createSupercarVisual(isGhost = false) {
  const group = new THREE.Group();

  const vertNames = [
    'noseTip', 'noseL', 'noseR', 'hoodMid',
    'fendFL', 'fendFR', 'skirtFL', 'skirtFR',
    'windTopL', 'windTopR', 'roofMid', 'roofRL', 'roofRR',
    'hipL', 'hipR', 'skirtRL', 'skirtRR',
    'tailTopL', 'tailTopR', 'tailMid', 'tailBotL', 'tailBotR', 'diffMid',
  ];
  const V = {
    noseTip:  [ 1.78, -0.08,  0.00],
    noseL:    [ 1.48, -0.06, -0.58],
    noseR:    [ 1.48, -0.06,  0.58],
    hoodMid:  [ 0.85,  0.22,  0.00],
    fendFL:   [ 0.78,  0.24, -0.74],
    fendFR:   [ 0.78,  0.24,  0.74],
    skirtFL:  [ 0.82, -0.16, -0.72],
    skirtFR:  [ 0.82, -0.16,  0.72],
    windTopL: [ 0.08,  0.64, -0.44],
    windTopR: [ 0.08,  0.64,  0.44],
    roofMid:  [-0.22,  0.68,  0.00],
    roofRL:   [-0.62,  0.58, -0.42],
    roofRR:   [-0.62,  0.58,  0.42],
    hipL:     [-0.78,  0.34, -0.78],
    hipR:     [-0.78,  0.34,  0.78],
    skirtRL:  [-0.92, -0.16, -0.74],
    skirtRR:  [-0.92, -0.16,  0.74],
    tailTopL: [-1.58,  0.36, -0.66],
    tailTopR: [-1.58,  0.36,  0.66],
    tailMid:  [-1.66,  0.32,  0.00],
    tailBotL: [-1.54, -0.12, -0.62],
    tailBotR: [-1.54, -0.12,  0.62],
    diffMid:  [-1.60, -0.15,  0.00],
  };

  const vIdx = Object.fromEntries(vertNames.map((name, i) => [name, i]));
  const baseVerts = vertNames.map((name) => V[name]);
  const F = (names, matIdx) => ({ indices: names.map((n) => vIdx[n]), matIdx });

  // Closed watertight 2-manifold base cage (31 faces, exact original Lamborghini silhouette!)
  const baseFaces = [
    // 0: Paint Body
    F(['noseTip', 'noseL', 'hoodMid'], 0),
    F(['noseTip', 'hoodMid', 'noseR'], 0),
    F(['noseL', 'fendFL', 'hoodMid'], 0),
    F(['noseR', 'hoodMid', 'fendFR'], 0),
    F(['noseL', 'skirtFL', 'fendFL'], 0),
    F(['noseR', 'fendFR', 'skirtFR'], 0),
    F(['windTopL', 'roofRL', 'roofMid'], 0),
    F(['windTopR', 'roofMid', 'roofRR'], 0),
    F(['windTopL', 'roofMid', 'windTopR'], 0),
    F(['fendFL', 'skirtFL', 'skirtRL', 'hipL'], 0),
    F(['fendFR', 'hipR', 'skirtRR', 'skirtFR'], 0),
    F(['hipL', 'tailTopL', 'roofRL'], 0),
    F(['hipR', 'roofRR', 'tailTopR'], 0),
    F(['hipL', 'skirtRL', 'tailBotL', 'tailTopL'], 0),
    F(['hipR', 'tailTopR', 'tailBotR', 'skirtRR'], 0),
    // 1: Glass Canopy
    F(['hoodMid', 'fendFL', 'windTopL'], 1),
    F(['hoodMid', 'windTopR', 'fendFR'], 1),
    F(['hoodMid', 'windTopL', 'windTopR'], 1),
    F(['fendFL', 'hipL', 'windTopL'], 1),
    F(['windTopL', 'hipL', 'roofRL'], 1),
    F(['fendFR', 'windTopR', 'hipR'], 1),
    F(['windTopR', 'roofRR', 'hipR'], 1),
    // 2: Carbon Rear Deck, Diffuser & Watertight Underbody
    F(['roofRL', 'tailTopL', 'tailMid', 'roofMid'], 2),
    F(['roofRR', 'roofMid', 'tailMid', 'tailTopR'], 2),
    F(['tailTopL', 'tailBotL', 'diffMid', 'tailMid'], 2),
    F(['tailTopR', 'tailMid', 'diffMid', 'tailBotR'], 2),
    F(['noseTip', 'skirtFL', 'noseL'], 2),
    F(['noseTip', 'noseR', 'skirtFR'], 2),
    F(['noseTip', 'skirtFR', 'skirtFL'], 2),
    F(['skirtFL', 'skirtFR', 'skirtRR', 'skirtRL'], 2),
    F(['skirtRL', 'skirtRR', 'tailBotR', 'diffMid', 'tailBotL'], 2),
  ];

  const paintMat = isGhost
    ? new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.34,
        roughness: 0.2,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xc80e0c,
        roughness: 0.06,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.008,
        ior: 1.8,
        reflectivity: 1.0,
        envMapIntensity: 2.6,
      });

  const glassMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x050912,
        roughness: 0.02,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.005,
        envMapIntensity: 3.0,
      });

  const carbonMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x161920,
        roughness: 0.16,
        metalness: 0.45,
        clearcoat: 0.9,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.8,
      });

  // 100% 平直主面板 + 5cm 五次 G2 贝塞尔细倒角 + 同构平滑球面角点补片
  const [paintGeo, glassGeo, carbonGeo] = buildFlatPanelG2BevelCar(baseVerts, baseFaces, isGhost ? 0.01 : 0.05);

  const paintMesh = new THREE.Mesh(paintGeo, paintMat);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  const carbonMesh = new THREE.Mesh(carbonGeo, carbonMat);

  if (!isGhost) {
    paintMesh.castShadow = true;
    paintMesh.receiveShadow = true;
    glassMesh.castShadow = true;
    carbonMesh.castShadow = true;
  }

  group.add(paintMesh, glassMesh, carbonMesh);

  // Glowing Y-Blade LED Taillights
  if (!isGhost) {
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff3b24,
      emissive: 0xff2a14,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const ledGeo = new THREE.BoxGeometry(0.05, 0.07, 0.40);
    const ledL = new THREE.Mesh(ledGeo, ledMat);
    ledL.position.set(-1.58, 0.19, -0.37);
    const ledR = new THREE.Mesh(ledGeo, ledMat);
    ledR.position.set(-1.58, 0.19, 0.37);
    group.add(ledL, ledR);
  }

  return { group, paintMat, carbonMat };
}

/**
 * Builds the full 6-DOF Rapier3D Rigid-Body Car with:
 * - Continuous Collision Detection (CCD)
 * - Arbitrary 3D Center-of-Mass (X, Y, Z) movable weight block
 * - 4-Wheel Independent Raycast Suspension
 * - 48-Segment Perfectly Round 3D Wheels
 */
export function buildRapierCar(config, startFrame, scene, world, RAPIER, trackColliderHandle) {
  const wheelSpec = WHEELS[config.wheel] || WHEELS.standard;
  const modSpec = MODS[config.mod] || MODS.none;

  const isSoap = !!modSpec.soapSlide;
  // 低摩擦光滑碰撞体：车轮抓地力由四轮射线悬架独立计算，车身碰撞体只负责护栏滑擦，绝不死卡！
  const chassisFriction = isSoap ? 0.002 : 0.045;
  const rideH = wheelSpec.radius + wheelSpec.restLen * 0.85 + 0.18;

  // Initial world pose aligned to starting ramp frame (T, U, R)
  const startPos = startFrame.pos.clone().addScaledVector(startFrame.U, rideH);
  const rotMat = new THREE.Matrix4().makeBasis(startFrame.T, startFrame.U, startFrame.R);
  const startQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

  // 6-DOF Dynamic RigidBody with CCD enabled (prevents high-speed tunneling through Hot Wheels rails!)
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(startPos.x, startPos.y, startPos.z)
    .setRotation({ x: startQuat.x, y: startQuat.y, z: startQuat.z, w: startQuat.w })
    .setCcdEnabled(true)
    .setLinearDamping(0.0)
    .setAngularDamping(0.35);

  const body = world.createRigidBody(bodyDesc);

  // Smooth Rounded-Corner Chassis Collider (zero restitution so it hugs guardrails instead of bouncing!)
  const mainCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(1.26, 0.12, 0.48, 0.18)
      .setTranslation(0.02, 0.04, 0)
      .setMass(3.6)
      .setFriction(chassisFriction)
      .setRestitution(0.0),
    body
  );

  // Rounded Roof/Cabin Collider
  const cabinCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(0.46, 0.12, 0.34, 0.12)
      .setTranslation(-0.18, 0.44, 0)
      .setMass(0.8)
      .setFriction(chassisFriction)
      .setRestitution(0.0),
    body
  );

  // Movable 3D Weight Block Collider (shifts TRUE 3D Center-of-Mass & Inertia Tensor in X, Y, Z!)
  let weightCol = null;
  if (config.weightMass > 0.05) {
    weightCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.15, 0.12, 0.15)
        .setTranslation(config.comX, config.comY, config.comZ)
        .setMass(config.weightMass)
        .setFriction(chassisFriction)
        .setRestitution(0.05),
      body
    );
  }

  // Extra Mod Mass Collider (especially Melting Ice!)
  let iceCol = null;
  if (modSpec.extraMass > 0.05) {
    iceCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.22, 0.18, 0.22)
        .setTranslation(-0.35, 0.52, 0)
        .setMass(modSpec.extraMass)
        .setFriction(chassisFriction),
      body
    );
  }

  // --- THREE.JS VISUALS ---
  const { group: rootGroup, paintMat, carbonMat } = createSupercarVisual(false);
  const modVisuals = {};

  // Visible Gold Weight Prism at exact 3D (comX, comY, comZ)
  if (config.weightMass > 0.05) {
    const s = 0.55 + (config.weightMass / 6.0) * 0.65;
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8b93c,
      roughness: 0.18,
      metalness: 0.92,
      envMapIntensity: 1.6,
    });
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * s, 0), goldMat);
    prism.scale.set(1.3, 0.85, 1.0);
    prism.position.set(config.comX, Math.max(0.22, config.comY + 0.35), config.comZ);
    prism.castShadow = true;
    rootGroup.add(prism);
  }

  // Special Mod Visuals
  if (config.mod === 'spoiler') {
    const pylonGeo = new THREE.BoxGeometry(0.14, 0.44, 0.07);
    for (const side of [-0.34, 0.34]) {
      const p = new THREE.Mesh(pylonGeo, carbonMat);
      p.position.set(-1.32, 0.52, side);
      p.rotation.z = 0.28;
      rootGroup.add(p);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 1.68), paintMat);
    wing.position.set(-1.46, 0.76, 0);
    wing.rotation.z = 0.14;
    wing.castShadow = true;
    rootGroup.add(wing);
  } else if (config.mod === 'ice') {
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0x8be2ff,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.65,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
    });
    const iceMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), iceMat);
    iceMesh.position.set(-0.42, 0.86, 0);
    iceMesh.castShadow = true;
    rootGroup.add(iceMesh);
    modVisuals.iceMesh = iceMesh;
  } else if (config.mod === 'spring') {
    const springMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.75 });
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.52, 16), springMat);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(-1.76, 0.10, 0);
    rootGroup.add(piston);
    modVisuals.piston = piston;
  } else if (config.mod === 'soap') {
    const soapMat = new THREE.MeshPhysicalMaterial({
      color: 0x5eead4,
      roughness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.75,
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.38), soapMat);
    plate.position.set(0, -0.18, 0);
    rootGroup.add(plate);
  } else if (config.mod === 'magnet') {
    const magMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.6 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.10, 0.9), magMat);
    bar.position.set(0, -0.19, 0);
    rootGroup.add(bar);
  }

  scene.add(rootGroup);

  // --- 4 Perfectly Round 48-Segment 3D Wheels ---
  const wheelMeshes = [];
  const wheelAnchors = [
    new THREE.Vector3( 0.98, -0.04, -0.68), // FL
    new THREE.Vector3( 0.98, -0.04,  0.68), // FR
    new THREE.Vector3(-0.98, -0.04, -0.68), // RL
    new THREE.Vector3(-0.98, -0.04,  0.68), // RR
  ];

  // 磨砂哑光轮胎与磨砂喷砂轮毂（无刺眼反光）
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x202328,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: wheelSpec.rimColor,
    roughness: 0.72,
    metalness: 0.25,
    envMapIntensity: 0.28,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x1d2026,
    roughness: 0.82,
    metalness: 0.18,
    envMapIntensity: 0.2,
  });

  // 48-segment perfectly round tire with curved C-bevel shoulders (LatheGeometry!)
  const r = wheelSpec.radius;
  const hw = wheelSpec.width * 0.5;
  const cBev = Math.min(0.055, hw * 0.35);
  const tireProfile = [
    new THREE.Vector2(r * 0.56, -hw),
    new THREE.Vector2(r - cBev, -hw),
    new THREE.Vector2(r - cBev * 0.3, -hw + cBev * 0.25),
    new THREE.Vector2(r, -hw + cBev),
    new THREE.Vector2(r,  hw - cBev),
    new THREE.Vector2(r - cBev * 0.3,  hw - cBev * 0.25),
    new THREE.Vector2(r - cBev,  hw),
    new THREE.Vector2(r * 0.56,  hw),
  ];
  const roundedTireGeo = new THREE.LatheGeometry(tireProfile, 48);
  roundedTireGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 4; i++) {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(roundedTireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    wGroup.add(tire);

    const rimGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.62, wheelSpec.radius * 0.62, wheelSpec.width + 0.012, 48);
    rimGeo.rotateX(Math.PI / 2);
    wGroup.add(new THREE.Mesh(rimGeo, rimMat));

    const hubGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.22, wheelSpec.radius * 0.22, wheelSpec.width + 0.022, 24);
    hubGeo.rotateX(Math.PI / 2);
    wGroup.add(new THREE.Mesh(hubGeo, hubMat));

    scene.add(wGroup);
    wheelMeshes.push(wGroup);
  }

  const wheelState = [
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
  ];
  let wheelSpin = 0;

  // Sub-frame interpolation state (eliminates fixed-timestep micro-jitter completely!)
  const prevPos = startPos.clone();
  const prevQuat = startQuat.clone();
  const currPos = startPos.clone();
  const currQuat = startQuat.clone();
  const interpPos = startPos.clone();
  const interpQuat = startQuat.clone();

  function capturePrevPose() {
    const t = body.translation();
    const r = body.rotation();
    prevPos.set(t.x, t.y, t.z);
    prevQuat.set(r.x, r.y, r.z, r.w);
  }

  function captureCurrPose() {
    const t = body.translation();
    const r = body.rotation();
    currPos.set(t.x, t.y, t.z);
    currQuat.set(r.x, r.y, r.z, r.w);
  }

  // Reusable scratch vectors (zero GC churn per frame)
  const qThree = new THREE.Quaternion();
  const pThree = new THREE.Vector3();
  const vLin = new THREE.Vector3();
  const vAng = new THREE.Vector3();
  const fwdW = new THREE.Vector3();
  const upW = new THREE.Vector3();
  const rightW = new THREE.Vector3();
  const anchorW = new THREE.Vector3();
  const contactW = new THREE.Vector3();
  const rVec = new THREE.Vector3();
  const ptVel = new THREE.Vector3();
  const hitN = new THREE.Vector3();
  const fwdProj = new THREE.Vector3();
  const rightProj = new THREE.Vector3();
  const totalForce = new THREE.Vector3();

  function syncPose(alpha = 1.0) {
    interpPos.lerpVectors(prevPos, currPos, alpha);
    interpQuat.slerpQuaternions(prevQuat, currQuat, alpha);

    rootGroup.position.copy(interpPos);
    rootGroup.quaternion.copy(interpQuat);

    upW.set(0, 1, 0).applyQuaternion(interpQuat);

    for (let i = 0; i < 4; i++) {
      wheelState[i].smoothDist += (wheelState[i].dist - wheelState[i].smoothDist) * 0.45;
      anchorW.copy(wheelAnchors[i]).applyQuaternion(interpQuat).add(interpPos);
      wheelMeshes[i].position.copy(anchorW).addScaledVector(upW, -wheelState[i].smoothDist);
      wheelMeshes[i].quaternion.copy(interpQuat);
      wheelMeshes[i].rotateZ(-wheelSpin);
    }
  }

  /**
   * 4-Wheel Independent Raycast Suspension + Aerodynamics + AAA Smooth Analytical Wall-Slide
   */
  function applyForces(dt, raceTime, springFiredRef, trackFrame, trackHalfWidth) {
    // CRITICAL in Rapier3D: addForce / addForceAtPoint persist across steps unless reset each tick!
    body.resetForces(true);
    body.resetTorques(true);

    const t = body.translation();
    const r = body.rotation();
    const lv = body.linvel();
    const av = body.angvel();

    pThree.set(t.x, t.y, t.z);
    qThree.set(r.x, r.y, r.z, r.w);
    vLin.set(lv.x, lv.y, lv.z);
    vAng.set(av.x, av.y, av.z);

    fwdW.set(1, 0, 0).applyQuaternion(qThree);
    upW.set(0, 1, 0).applyQuaternion(qThree);
    rightW.set(0, 0, 1).applyQuaternion(qThree);

    const mass = body.mass();
    const speed = vLin.length();
    const downDir = { x: -upW.x, y: -upW.y, z: -upW.z };
    const maxRay = wheelSpec.restLen + wheelSpec.radius;

    // 1. Melting Ice Mass Update
    let iceRemain = 1;
    if (config.mod === 'ice' && iceCol) {
      iceRemain = Math.max(0, 1 - raceTime / modSpec.meltSec);
      const newIceMass = Math.max(0.05, modSpec.extraMass * iceRemain);
      iceCol.setMass(newIceMass);
      if (modVisuals.iceMesh) {
        const sc = Math.max(0.02, Math.cbrt(iceRemain));
        modVisuals.iceMesh.scale.set(sc, sc, sc);
        modVisuals.iceMesh.visible = iceRemain > 0.03;
      }
    }

    // 2. Timed Spring Booster
    if (config.mod === 'spring' && !springFiredRef.fired && raceTime >= modSpec.triggerSec) {
      springFiredRef.fired = true;
      body.applyImpulse(
        {
          x: fwdW.x * modSpec.boostImpulse,
          y: fwdW.y * modSpec.boostImpulse,
          z: fwdW.z * modSpec.boostImpulse,
        },
        true
      );
      if (modVisuals.piston) modVisuals.piston.position.x = -2.18;
    }

    // 3. Four-Wheel Independent Raycast Suspension!
    let groundedCount = 0;
    const comW = body.worldCom();
    const comVec = new THREE.Vector3(comW.x, comW.y, comW.z);
    const excludeDynFlag = RAPIER.QueryFilterFlags ? RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC : 4;

    for (let i = 0; i < 4; i++) {
      anchorW.copy(wheelAnchors[i]).applyQuaternion(qThree).add(pThree);
      const ray = new RAPIER.Ray({ x: anchorW.x, y: anchorW.y, z: anchorW.z }, downDir);
      // solid=false + EXCLUDE_DYNAMIC guarantees wheel rays ONLY hit the fixed 3D track trimesh!
      const hit = world.castRayAndGetNormal(ray, maxRay, false, excludeDynFlag);

      const toi = hit ? (hit.timeOfImpact !== undefined ? hit.timeOfImpact : hit.toi) : Infinity;
      const isTrack = hit && (!trackColliderHandle || !hit.collider || hit.collider.handle === trackColliderHandle);
      if (isTrack && toi > 0.02 && toi <= maxRay) {
        hitN.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
        // Only treat surfaces facing upward relative to the car as drivable road (prevents wall/underside kick!)
        if (hitN.dot(upW) < 0.35) {
          wheelState[i].grounded = false;
          wheelState[i].dist = wheelSpec.restLen;
          continue;
        }

        groundedCount++;
        wheelState[i].grounded = true;
        wheelState[i].dist = Math.max(0.04, toi - wheelSpec.radius);

        const compression = maxRay - toi;

        // Exact 3D contact point & point velocity (v_lin + omega × r)
        contactW.copy(anchorW).addScaledVector(upW, -toi);
        rVec.copy(contactW).sub(comVec);
        ptVel.copy(vAng).cross(rVec).add(vLin);

        const vn = ptVel.dot(hitN);
        const Fn = Math.min(280, Math.max(0, wheelSpec.stiffness * compression - wheelSpec.damping * vn));

        // Apply spring-damper normal force at the strut mount (anchorW) for crisp, stable pitch & roll!
        body.addForceAtPoint(
          { x: hitN.x * Fn, y: hitN.y * Fn, z: hitN.z * Fn },
          { x: anchorW.x, y: anchorW.y, z: anchorW.z },
          true
        );

        // Project car forward & right onto road tangent plane
        fwdProj.copy(fwdW).addScaledVector(hitN, -fwdW.dot(hitN));
        if (fwdProj.lengthSq() > 1e-5) fwdProj.normalize();
        rightProj.copy(rightW).addScaledVector(hitN, -rightW.dot(hitN));
        if (rightProj.lengthSq() > 1e-5) rightProj.normalize();

        const vFwd = ptVel.dot(fwdProj);
        const vLat = ptVel.dot(rightProj);

        // 玩具硬胎真实滑动物理：车轮既能沿前向低阻滚动，也能相对地面以极低滑动阻力侧滑/甩尾，不再死抓地刹停！
        const gripMult = config.mod === 'magnet' ? 1.8 : 1.0;
        const slideMu = isSoap ? 0.015 : wheelSpec.latGrip * gripMult;
        const maxLatF = Fn * slideMu;
        const fLat = THREE.MathUtils.clamp(-vLat * 3.2 * slideMu, -maxLatF, maxLatF);
        const fRoll = Math.abs(vFwd) > 0.08 ? -Math.sign(vFwd) * wheelSpec.rollDrag * Fn : 0;

        totalForce.set(0, 0, 0)
          .addScaledVector(rightProj, fLat)
          .addScaledVector(fwdProj, fRoll);

        const gripPtX = comVec.x + (contactW.x - comVec.x) * 0.14;
        const gripPtY = comVec.y + (contactW.y - comVec.y) * 0.14;
        const gripPtZ = comVec.z + (contactW.z - comVec.z) * 0.14;

        body.addForceAtPoint(
          { x: totalForce.x, y: totalForce.y, z: totalForce.z },
          { x: gripPtX, y: gripPtY, z: gripPtZ },
          true
        );
      } else {
        wheelState[i].grounded = false;
        wheelState[i].dist = wheelSpec.restLen;
      }
    }

    if (groundedCount > 0) {
      const fwdSpeed = vLin.dot(fwdW);
      wheelSpin += (fwdSpeed / wheelSpec.radius) * dt;
    }

    // --- 真实牛顿力学四角护栏碰撞（前轮/车头先蹭到护栏 -> 在前角施加向内推力 -> 自然产生 τ = r × F 回正力矩！） ---
    let rubbingWall = 0;
    if (trackFrame && !trackFrame.isGap && trackHalfWidth) {
      const relCenter = pThree.clone().sub(trackFrame.pos);
      const heightAboveDeck = relCenter.dot(trackFrame.U);

      if (heightAboveDeck > -0.45 && heightAboveDeck < 2.2) {
        // 检测车身四个外角（左前轮、右前轮、左后轮、右后轮）相对风火轮左右护栏的真实穿透
        const cornerOffsets = [
          { x:  1.15, z: -0.74 }, // 前左
          { x:  1.15, z:  0.74 }, // 前右
          { x: -1.15, z: -0.74 }, // 后左
          { x: -1.15, z:  0.74 }, // 后右
        ];

        for (const c of cornerOffsets) {
          const cWorld = new THREE.Vector3(c.x, 0.0, c.z).applyQuaternion(qThree).add(pThree);
          const latC = cWorld.clone().sub(trackFrame.pos).dot(trackFrame.R);
          if (Math.abs(latC) > trackHalfWidth) {
            const wallSign = Math.sign(latC);
            rubbingWall = wallSign;
            const pen = Math.abs(latC) - trackHalfWidth;

            // 计算该角点的真实速度 (v_lin + omega × r)
            rVec.copy(cWorld).sub(comVec);
            ptVel.copy(vAng).cross(rVec).add(vLin);
            const vOut = ptVel.dot(trackFrame.R) * wallSign;

            // 在该触墙角点施加向内法向力（弹性 + 阻尼）：
            // 前轮先蹭到墙时，r 在质心前方，τ = r × F 会纯物理地把车头自然推回直道，绝不靠作弊改旋转！
            const wallF = Math.min(320, Math.max(0, pen * 420 + Math.max(0, vOut) * 28));
            body.addForceAtPoint(
              {
                x: -wallSign * trackFrame.R.x * wallF,
                y: -wallSign * trackFrame.R.y * wallF,
                z: -wallSign * trackFrame.R.z * wallF,
              },
              { x: cWorld.x, y: cWorld.y, z: cWorld.z },
              true
            );
          }
        }

        // 兜底硬边界：防止极高速下车身质心穿透出护栏外侧，同时保持弯道动能守恒
        const latCenter = relCenter.dot(trackFrame.R);
        const maxCenterLat = Math.max(0.06, trackHalfWidth - 0.68);
        if (Math.abs(latCenter) > maxCenterLat) {
          const wallSign = Math.sign(latCenter);
          rubbingWall = wallSign;
          const excess = Math.abs(latCenter) - maxCenterLat;
          pThree.addScaledVector(trackFrame.R, -wallSign * excess);
          body.setTranslation({ x: pThree.x, y: pThree.y, z: pThree.z }, true);

          const vT = vLin.dot(trackFrame.T);
          const vR = vLin.dot(trackFrame.R);
          const vU = vLin.dot(trackFrame.U);
          if (vR * wallSign > 0) {
            const planarSpeed = Math.hypot(Math.max(0, vT), vR);
            const wallDecel = (isSoap ? 0.0005 : wheelSpec.rollDrag) * 22.0;
            const keptSpeed = Math.max(0, planarSpeed - wallDecel * dt);
            vLin.set(0, 0, 0)
              .addScaledVector(trackFrame.T, keptSpeed)
              .addScaledVector(trackFrame.U, vU);
            body.setLinvel({ x: vLin.x, y: vLin.y, z: vLin.z }, true);
          }
        }
      }
    }

    // 4. Aerodynamic Drag (independent of mass => heavier cars punch through air faster!)
    if (speed > 0.05) {
      const cAir = 0.0055 * wheelSpec.airMult * (modSpec.airMult || 1.0);
      const fDrag = cAir * speed * speed;
      body.addForce(
        { x: (-vLin.x / speed) * fDrag, y: (-vLin.y / speed) * fDrag, z: (-vLin.z / speed) * fDrag },
        true
      );
    }

    // 5. Spoiler Downforce & Mid-Air Stabilization
    if (config.mod === 'spoiler') {
      const df = modSpec.downforce * speed * speed;
      body.addForce({ x: -upW.x * df, y: -upW.y * df, z: -upW.z * df }, true);
      if (groundedCount === 0) {
        body.setAngvel(
          {
            x: av.x * Math.max(0, 1 - modSpec.pitchStab * dt),
            y: av.y * Math.max(0, 1 - modSpec.pitchStab * dt),
            z: av.z * Math.max(0, 1 - modSpec.pitchStab * dt),
          },
          true
        );
      }
    }

    // 6. Magnet Track Attraction (casts a center ray downward to pull car toward track surface!)
    let magnetActive = false;
    if (config.mod === 'magnet') {
      const mRay = new RAPIER.Ray({ x: pThree.x, y: pThree.y, z: pThree.z }, downDir);
      const mHit = world.castRayAndGetNormal(mRay, 2.8, false, excludeDynFlag);
      if (mHit) {
        magnetActive = true;
        const mf = modSpec.magForce * mass * 0.22;
        body.addForce({ x: -mHit.normal.x * mf, y: -mHit.normal.y * mf, z: -mHit.normal.z * mf }, true);
      }
    }

    const isFlipped = upW.y < 0.2;
    return { groundedCount, isFlipped, rubbingWall, iceRemain, magnetActive, speedKmh: speed * 3.6, pos: pThree.clone(), quat: qThree.clone(), fwd: fwdW.clone(), up: upW.clone(), right: rightW.clone() };
  }

  syncPose(1.0);

  return {
    body,
    rootGroup,
    wheelMeshes,
    capturePrevPose,
    captureCurrPose,
    syncPose,
    applyForces,
    dispose() {
      scene.remove(rootGroup);
      wheelMeshes.forEach((m) => scene.remove(m));
      world.removeRigidBody(body);
    },
  };
}
