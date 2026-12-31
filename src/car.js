import {fitSkin} from './skinRace.js?v=274';
import {raceTray} from './shellTray.js?v=274';
import {skinPlans,readShellCut} from './shellCutData.js?v=274';
import {prepareShell,splitShell,disposeCutGeometry} from './shellCut.js?v=274';
import * as scale from './scale.js?v=237';
import {STRIDE,makeAero} from './aero.js?v=232';
import {strokeLimiter,deployment,powerScale} from './deployment.js?v=248';
import {panelRail} from './panelRail.js?v=248';
import {makeUndertray} from './undertray.js?v=233';
import {hasActionDoor} from './actionData.js?v=225';
import {mountContacts,updatePads,railTips} from './partContact.js?v=244';
import {harvest,assistedKick,panelTime} from './harvest.js?v=248';
import {doorDuration,doorFraction,pulse} from './actionRig.js?v=244';
import {bumper,signalBumper,contactSensors} from './actionContact.js?v=244';
import { wakeAtDistance, maxDragReduction, padSpeedBonus, towAcceleration } from './slipstream.js?v=224';
import { tyreSeverity } from './tyreWear.js?v=222';
import {mechanism} from './mechanism.js?v=244';
import {sheetMesh} from './sheetMesh.js?v=244';
import { compounds } from './compounds.js?v=182';
import * as THREE from 'three';
import { createDraftFlow } from './draftFlow.js?v=220';
import { WHEELS, MODS } from './parts.js?v=232';
import { getContactShadowTexture, attachUnicornWallWings } from './fx.js?v=180';
import { computeBuildPhysics, hasCustomWorkbenchBuild } from './workbenchData.js?v=274';
import { buildExternalPartMesh } from './workbenchExternalsMesh.js?v=274';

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
 * Industry-Standard Hard-Surface Angle-Adaptive Bevel (max 4cm) + All-Quad Corner Patch + Face-Area² Weighted Normals:
 * - C-bevel width adapts dynamically to the real dihedral bend angle between adjacent faces (0°->0cm, 90°+->4.0cm max!)
 * - Flat main panels stay 100% crisp & flat; 4-segment bevels + 2x2 All-Quad corners + welded Area² weighted normals!
 */
function buildFlatPanelG2BevelCar(baseVerts, baseFaces, maxBevelWidth = 0.04, preserveWinding = false) {
  const verts = baseVerts.map((v) => new THREE.Vector3(v[0], v[1], v[2]));
  const interior = new THREE.Vector3(0, 0.08, 0);
  const eKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  // Welded vertex pool (quantized to 0.1mm so every adjacent face & bevel shares exact vertices!)
  const weldedPos = [];
  const weldedMap = new Map();
  const getWeldedIdx = (p) => {
    const k = `${Math.round(p.x * 10000)}_${Math.round(p.y * 10000)}_${Math.round(p.z * 10000)}`;
    if (weldedMap.has(k)) return weldedMap.get(k);
    const idx = weldedPos.length;
    weldedPos.push(p.clone());
    weldedMap.set(k, idx);
    return idx;
  };

  const tris = [];
  const addTri = (matIdx, p0, p1, p2, refN) => {
    const e1 = new THREE.Vector3().subVectors(p1, p0);
    const e2 = new THREE.Vector3().subVectors(p2, p0);
    const fn = new THREE.Vector3().crossVectors(e1, e2);
    if (fn.lengthSq() < 1e-10) return;
    const i0 = getWeldedIdx(p0);
    const i1 = getWeldedIdx(p1);
    const i2 = getWeldedIdx(p2);
    if (i0 === i1 || i1 === i2 || i2 === i0) return;
    if (fn.dot(refN) >= 0) {
      tris.push({ i0, i1, i2, matIdx });
    } else {
      tris.push({ i0, i1: i2, i2: i1, matIdx });
    }
  };

  const addQuad = (matIdx, p0, p1, p2, p3, refN) => {
    addTri(matIdx, p0, p1, p2, refN);
    addTri(matIdx, p0, p2, p3, refN);
  };

  // Pre-pass: compute outward face normals & dihedral bend angle for every edge -> adaptive C-bevel width (<= 4cm)!
  const faceNormals = [];
  const faceCenters = [];
  const edgeFaceList = new Map();

  for (let fi = 0; fi < baseFaces.length; fi++) {
    const { indices } = baseFaces[fi];
    const pts = indices.map((idx) => verts[idx]);
    const center = new THREE.Vector3();
    for (const p of pts) center.add(p);
    center.divideScalar(pts.length);

    const e1 = new THREE.Vector3().subVectors(pts[1], pts[0]);
    const e2 = new THREE.Vector3().subVectors(pts[2], pts[0]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    if (!preserveWinding && n.dot(center.clone().sub(interior)) < 0) n.negate();

    faceNormals.push(n);
    faceCenters.push(center);

    for (let i = 0; i < indices.length; i++) {
      const k = eKey(indices[i], indices[(i + 1) % indices.length]);
      if (!edgeFaceList.has(k)) edgeFaceList.set(k, []);
      edgeFaceList.get(k).push(fi);
    }
  }

  // Adaptive C-bevel width per edge: proportional to real bend angle theta (90° -> maxBevelWidth 4cm, shallow -> finer!)
  const edgeBevelWidth = new Map();
  for (const [k, fList] of edgeFaceList.entries()) {
    if (fList.length === 2) {
      const dot = THREE.MathUtils.clamp(faceNormals[fList[0]].dot(faceNormals[fList[1]]), -1, 1);
      const theta = Math.acos(dot); // radians
      const w = maxBevelWidth * Math.min(1.0, theta / (Math.PI * 0.5));
      edgeBevelWidth.set(k, Math.max(0.005, w));
    } else {
      edgeBevelWidth.set(k, maxBevelWidth * 0.5);
    }
  }

  const edgeMap = new Map();
  const vertexCorners = new Map();

  // 1. Inset flat main panels using each vertex's angle-adaptive C-bevel width (max 4cm)
  for (let fi = 0; fi < baseFaces.length; fi++) {
    const { indices, matIdx } = baseFaces[fi];
    const pts = indices.map((idx) => verts[idx]);
    const n = faceNormals[fi];
    const center = faceCenters[fi];

    const insetPts = pts.map((p, i) => {
      const vi = indices[i];
      const vPrev = indices[(i - 1 + indices.length) % indices.length];
      const vNext = indices[(i + 1) % indices.length];
      const wPrev = edgeBevelWidth.get(eKey(vPrev, vi)) || maxBevelWidth;
      const wNext = edgeBevelWidth.get(eKey(vi, vNext)) || maxBevelWidth;
      const localBevel = Math.min(maxBevelWidth, (wPrev + wNext) * 0.5);

      const toC = new THREE.Vector3().subVectors(center, p);
      const d = toC.length();
      const shift = Math.min(localBevel, d * 0.26);
      return p.clone().addScaledVector(toC.normalize(), shift);
    });

    for (let i = 1; i < insetPts.length - 1; i++) {
      addTri(matIdx, insetPts[0], insetPts[i], insetPts[i + 1], n);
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
        vi, vj,
        pA: insetPts[i], pB: insetPts[next],
        origA: verts[vi], origB: verts[vj],
        n, matIdx,
      });
    }
  }

  // Smooth circular-like Bezier profile (profile = 0.55 matches Blender Bevel Modifier default!)
  const evalBevel = (p0, origV, p3, u) => {
    const p1 = new THREE.Vector3().lerpVectors(p0, origV, 0.55);
    const p2 = new THREE.Vector3().lerpVectors(p3, origV, 0.55);
    const t = 1 - u;
    return new THREE.Vector3()
      .addScaledVector(p0, t * t * t)
      .addScaledVector(p1, 3 * t * t * u)
      .addScaledVector(p2, 3 * t * u * u)
      .addScaledVector(p3, u * u * u);
  };

  // 2. Clean 4-segment bevel strips (even segment count pairs 1:1 with All-Quad Corner Patches!)
  const SEGS = 4;
  for (const list of edgeMap.values()) {
    if (list.length !== 2) continue;
    const e0 = list[0], e1 = list[1];
    const sameDir = e0.vi === e1.vi;
    const a0 = e0.pA, b0 = e0.pB;
    const a1 = sameDir ? e1.pA : e1.pB;
    const b1 = sameDir ? e1.pB : e1.pA;
    const origA = e0.origA, origB = e0.origB;

    const nMid = new THREE.Vector3().addVectors(e0.n, e1.n);
    if (nMid.lengthSq() < 1e-4) nMid.copy(e0.n);
    else nMid.normalize();

    for (let s = 0; s < SEGS; s++) {
      const u0 = s / SEGS, u1 = (s + 1) / SEGS;
      const A0 = evalBevel(a0, origA, a1, u0);
      const A1 = evalBevel(a0, origA, a1, u1);
      const B0 = evalBevel(b0, origB, b1, u0);
      const B1 = evalBevel(b0, origB, b1, u1);
      const matIdx = s < SEGS / 2 ? e0.matIdx : e1.matIdx;
      addQuad(matIdx, A0, B0, B1, A1, nMid);
    }
  }

  // 3. Blender-Style ALL-QUAD CORNER PATCH (eliminates high-valence triangle-fan poles completely!)
  // Partitions any k-way corner into k balanced 2x2 smooth quad grids connecting each corner vertex c_i
  // to its two adjacent bevel midpoints M_{i-1}, M_i and the low-valence corner center C!
  for (const [vi, corners] of vertexCorners.entries()) {
    if (corners.length < 3) continue;
    const origV = verts[vi];
    const avgN = new THREE.Vector3();
    const avgP = new THREE.Vector3();
    for (const c of corners) { avgN.add(c.n); avgP.add(c.pt); }
    if (avgN.lengthSq() < 1e-4) continue;
    avgN.normalize();
    avgP.divideScalar(corners.length);

    const ref = Math.abs(avgN.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tanX = new THREE.Vector3().crossVectors(ref, avgN).normalize();
    const tanY = new THREE.Vector3().crossVectors(avgN, tanX).normalize();

    const sorted = corners
      .map((c) => {
        const d = new THREE.Vector3().subVectors(c.pt, avgP);
        return { ...c, ang: Math.atan2(d.dot(tanY), d.dot(tanX)) };
      })
      .sort((a, b) => a.ang - b.ang);

    const k = sorted.length;
    // Exact boundary points matching the 4-segment bevel strips (u = 0, 0.25, 0.5, 0.75, 1.0)
    const edgeMidPts = [];
    const edgeQ1Pts = [];
    const edgeQ3Pts = [];
    for (let i = 0; i < k; i++) {
      const c0 = sorted[i].pt;
      const c1 = sorted[(i + 1) % k].pt;
      edgeQ1Pts.push(evalBevel(c0, origV, c1, 0.25));
      edgeMidPts.push(evalBevel(c0, origV, c1, 0.50));
      edgeQ3Pts.push(evalBevel(c0, origV, c1, 0.75));
    }

    // Smooth corner center C computed as average of bevel midpoints, gently domed toward origV
    const centerC = new THREE.Vector3();
    for (const m of edgeMidPts) centerC.add(m);
    centerC.divideScalar(k).lerp(origV, 0.22);

    // For each of the k corner sectors, build a clean 2x2 ALL-QUAD patch (zero triangle fan!)
    for (let i = 0; i < k; i++) {
      const prev = (i - 1 + k) % k;
      const matIdx = sorted[i].matIdx;

      // 3x3 control grid for sector i:
      // P00 = sorted[i].pt (outer corner touching flat face i)
      // P10 = edgeQ1Pts[i], P20 = edgeMidPts[i] (along bevel i)
      // P01 = edgeQ3Pts[prev], P02 = edgeMidPts[prev] (along bevel prev)
      // P22 = centerC (low-valence corner center)
      const P00 = sorted[i].pt;
      const P10 = edgeQ1Pts[i];
      const P20 = edgeMidPts[i];
      const P01 = edgeQ3Pts[prev];
      const P02 = edgeMidPts[prev];
      const P22 = centerC;

      // Smooth Coons-patch interior points (exact bilinear blend + dome lift!)
      const P21 = new THREE.Vector3().lerpVectors(P20, P22, 0.5).lerp(origV, 0.08);
      const P12 = new THREE.Vector3().lerpVectors(P02, P22, 0.5).lerp(origV, 0.08);
      const P11 = new THREE.Vector3()
        .add(P10).add(P01).add(P21).add(P12)
        .multiplyScalar(0.25)
        .lerp(origV, 0.08);

      // 4 clean uniform quads (no skinny triangles, no high-valence pole!)
      addQuad(matIdx, P00, P10, P11, P01, avgN);
      addQuad(matIdx, P10, P20, P21, P11, avgN);
      addQuad(matIdx, P01, P11, P12, P02, avgN);
      addQuad(matIdx, P11, P21, P22, P12, avgN);
    }
  }

  // 4. TRUE FACE-AREA² WEIGHTED NORMALS (Blender Weighted Normal Modifier!)
  // Every vertex normal is the exact geometric sum of (faceNormal * faceArea^2) over all incident triangles!
  const weightedN = Array.from({ length: weldedPos.length }, () => new THREE.Vector3());
  for (const t of tris) {
    const p0 = weldedPos[t.i0], p1 = weldedPos[t.i1], p2 = weldedPos[t.i2];
    const cross = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0));
    const area2 = cross.length(); // 2 * triangle area
    if (area2 < 1e-9) continue;
    // Area^2 weighting: large flat panels dominate seam vertices cleanly, bevel interior vertices stay purely geometric!
    const weight = area2 * area2;
    cross.multiplyScalar(weight / area2); // = unitNormal * area2^2
    weightedN[t.i0].add(cross);
    weightedN[t.i1].add(cross);
    weightedN[t.i2].add(cross);
  }
  for (const n of weightedN) {
    if (n.lengthSq() > 1e-10) n.normalize();
  }

  // 5. Emit 3 material BufferGeometries using the exact welded geometric Face-Area² Weighted Normals
  const buckets = [
    { pos: [], norm: [] },
    { pos: [], norm: [] },
    { pos: [], norm: [] },
  ];
  for (const t of tris) {
    const b = buckets[t.matIdx];
    const p0 = weldedPos[t.i0], p1 = weldedPos[t.i1], p2 = weldedPos[t.i2];
    const n0 = weightedN[t.i0], n1 = weightedN[t.i1], n2 = weightedN[t.i2];
    b.pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    b.norm.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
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
export function createSupercarVisual(isGhost = false, paintColor = 0xc80e0c, livery = null) {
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
        color: paintColor,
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

  // 1) 隔离赛道照明 6 盏 PointLight，不干扰车身反光
  // 2) 盒投影视差修正环境贴图 (Box-Projected / Parallax-Corrected IBL)：赋予展厅天顶与侧墙真实有限空间尺寸，
  //    哪怕直道平推行驶，灯带反光也会按真实物理视差从车头丝滑掠过车尾，彻底消除“反光焊死在车上”！
  if (!isGhost) {
    const envBoxMin = new THREE.Vector3(-120, -40, -140);
    const envBoxMax = new THREE.Vector3(220, 540, 180);
    const envRoomPos = new THREE.Vector3(50, 220, 20);

    const applyCarReflectionShader = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uEnvBoxMin = { value: envBoxMin };
        shader.uniforms.uEnvBoxMax = { value: envBoxMax };
        shader.uniforms.uEnvRoomPos = { value: envRoomPos };

        shader.vertexShader =
          `varying vec3 vCarWorldPos;\n` +
          shader.vertexShader.replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>\nvCarWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`
          );

        const patchedEnvChunk = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
          'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
          `reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
          {
            vec3 _sd = sign( reflectVec ) * max( abs( reflectVec ), vec3( 1e-5 ) );
            vec3 _rbmax = ( uEnvBoxMax - vCarWorldPos ) / _sd;
            vec3 _rbmin = ( uEnvBoxMin - vCarWorldPos ) / _sd;
            vec3 _rb = max( _rbmax, _rbmin );
            float _fa = min( min( _rb.x, _rb.y ), _rb.z );
            reflectVec = normalize( ( vCarWorldPos + reflectVec * _fa ) - uEnvRoomPos );
          }`
        );

        shader.fragmentShader =
          `varying vec3 vCarWorldPos;\nuniform vec3 uEnvBoxMin;\nuniform vec3 uEnvBoxMax;\nuniform vec3 uEnvRoomPos;\n` +
          shader.fragmentShader
            .replace('#include <envmap_physical_pars_fragment>', patchedEnvChunk);
      };
      mat.customProgramCacheKey = () => 'car-bpcem-with-pointlights-v2';
    };
    applyCarReflectionShader(paintMat);
    applyCarReflectionShader(glassMat);
    applyCarReflectionShader(carbonMat);
  }

  // 100% 平直主面板 + 按二面角自适应 C 面倒角（最大 4cm）+ 全四边形角点补片
  const [paintGeo, glassGeo, carbonGeo] = buildFlatPanelG2BevelCar(baseVerts, baseFaces, isGhost ? 0.01 : 0.04);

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

  // 2027 Mercedes-AMG W17 Silver-Grey & Petronas Teal-Green Alternating Livery!
  if (!isGhost && livery === 'w17') {
    const tealMat = new THREE.MeshPhysicalMaterial({
      color: 0x00d2be, // 梅赛德斯马石油标志性青绿
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.85,
    });
    // 两侧车身灰绿交替马石油空气动力学饰条 + 车头与车顶青绿交替拉花
    for (const side of [-1, 1]) {
      const sideMain = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.075, 0.04), tealMat);
      sideMain.position.set(-0.08, 0.08, side * 0.725);
      sideMain.rotation.z = -0.04;
      const sideUpper = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.04), tealMat);
      sideUpper.position.set(-0.48, 0.25, side * 0.69);
      sideUpper.rotation.z = 0.05;
      const noseChev = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.032, 0.14), tealMat);
      noseChev.position.set(1.06, 0.165, side * 0.28);
      noseChev.rotation.z = -0.17;
      noseChev.rotation.y = -side * 0.16;
      group.add(sideMain, sideUpper, noseChev);
    }
    // 车头中脊与车尾青绿交替块
    const hoodCenter = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.025, 0.18), tealMat);
    hoodCenter.position.set(0.88, 0.215, 0);
    hoodCenter.rotation.z = -0.14;
    const rearBand = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.025, 0.88), tealMat);
    rearBand.position.set(-1.12, 0.37, 0);
    rearBand.rotation.z = 0.15;
    group.add(hoodCenter, rearBand);
  }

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
 * Museum-Grade Feature-Line Sculpted Crystal Ferrari F40 (~540 Pure Optically Flat Crystal Triangles, ZERO Rectangles!):
 * - Learned from real faceted/crystal automotive art: NO uniform grid ring-loft! Every edge follows real Pininfarina feature lines
 *   (low wedge nose, recessed central radiator grille, forward-facing lower bumper clear-cover driving/turn lights,
 *    semicircular 7-point wheel arch flares hugging bold pure-matte-black wheels, horizontal black Pininfarina waist rub-strip,
 *    muscular flared rear haunches, twin flying buttresses flanking sloped dark Lexan engine deck, roof-height integrated high rear wing,
 *    and flat recessed black rear transom with quad round faceted taillights & triple center exhaust).
 * - True Ferrari F40 proportions (3.44m × 1.56m × 0.90m, ultra-low width/height = 1.73!)
 * - Pure flat-faceted gemstone shading (`flatShading: true`) + Box-Projected Studio Environment Map reflections so every triangle flashes like a cut ruby!
 */
export function createFerrariF40Visual(isGhost = false, paintColor = 0xd40e0e, livery = null) {
  const group = new THREE.Group();
  const isW17 = !isGhost && livery === 'w17';
  const M_ACC = isW17 ? 7 : 0; // W17 银灰-马石油绿直接融入车身原生三角晶面，零外挂绿条！

  const verts = [];
  const tris = []; // { a, b, c, mat }
  // mat: 0=paint, 1=glass, 2=carbon, 3=whiteLamp, 4=amberLamp, 5=redLamp, 6=chrome, 7=w17TealCrystal

  const V = (x, y, z) => {
    verts.push([x, y, z]);
    return verts.length - 1;
  };
  const T = (a, b, c, mat = 0) => tris.push({ a, b, c, mat });

  const mirrorCache = new Map();
  const M = (idx) => {
    if (mirrorCache.has(idx)) return mirrorCache.get(idx);
    const [x, y, z] = verts[idx];
    if (Math.abs(z) < 1e-6) {
      mirrorCache.set(idx, idx);
      return idx;
    }
    const mi = V(x, y, -z);
    mirrorCache.set(idx, mi);
    mirrorCache.set(mi, idx);
    return mi;
  };

  const TS = (a, b, c, mat = 0) => {
    T(a, b, c, mat);
    const ma = M(a), mb = M(b), mc = M(c);
    if (!(ma === a && mb === b && mc === c)) {
      T(ma, mc, mb, mat);
    }
  };

  // Deliberate crystal quad split: either 2 feature-aligned triangles or 4 crowned gemstone triangles (ZERO rectangles!)
  const QS = (a, b, c, d, mat = 0, diag = 0, crown = 0.0) => {
    if (Math.abs(crown) > 1e-6) {
      const pa = verts[a], pb = verts[b], pc = verts[c], pd = verts[d];
      const cx = (pa[0] + pb[0] + pc[0] + pd[0]) * 0.25;
      const cy = (pa[1] + pb[1] + pc[1] + pd[1]) * 0.25;
      const cz = (pa[2] + pb[2] + pc[2] + pd[2]) * 0.25;
      const ux = pc[0] - pa[0], uy = pc[1] - pa[1], uz = pc[2] - pa[2];
      const vx = pd[0] - pb[0], vy = pd[1] - pb[1], vz = pd[2] - pb[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1.0;
      nx /= nl; ny /= nl; nz /= nl;
      const m = V(cx + nx * crown, cy + ny * crown, cz + nz * crown);
      TS(a, b, m, mat);
      TS(b, c, m, mat);
      TS(c, d, m, mat);
      TS(d, a, m, mat);
    } else if (diag === 0) {
      TS(a, b, c, mat);
      TS(a, c, d, mat);
    } else {
      TS(a, b, d, mat);
      TS(b, c, d, mat);
    }
  };

  // 1. CENTERLINE SPINE (z = 0) — Authentic ultra-low Ferrari F40 silhouette!
  const c_chin   = V( 1.75, -0.135, 0.0);
  const c_grille = V( 1.73, -0.025, 0.0);
  const c_nose   = V( 1.71,  0.065, 0.0);
  const c_hood1  = V( 1.38,  0.155, 0.0);
  const c_hood2  = V( 1.00,  0.220, 0.0);
  const c_cowl   = V( 0.60,  0.275, 0.0);
  const c_wmid   = V( 0.34,  0.440, 0.0);
  const c_rfrt   = V( 0.08,  0.565, 0.0);
  const c_rmid   = V(-0.16,  0.575, 0.0);
  const c_rrear  = V(-0.40,  0.545, 0.0);
  const c_lex1   = V(-0.84,  0.445, 0.0);
  const c_lex2   = V(-1.26,  0.355, 0.0);
  const c_tailT  = V(-1.67,  0.305, 0.0);
  const c_tailM  = V(-1.66,  0.155, 0.0);
  const c_tailB  = V(-1.67, -0.035, 0.0);
  const c_diff   = V(-1.58, -0.140, 0.0);

  // 2. INNER CREST LINE (Hood ridge / A-pillar / Roof side / Flying Buttress inner edge)
  const i_chin   = V( 1.72, -0.135, 0.34);
  const i_grille = V( 1.70, -0.025, 0.34);
  const i_nose   = V( 1.68,  0.075, 0.34);
  const i_hood1  = V( 1.36,  0.175, 0.35);
  const i_hood2  = V( 1.00,  0.245, 0.35);
  const i_cowl   = V( 0.58,  0.290, 0.39);
  const i_wmid   = V( 0.33,  0.435, 0.40);
  const i_rfrt   = V( 0.07,  0.545, 0.38);
  const i_rmid   = V(-0.17,  0.555, 0.38);
  const i_rrear  = V(-0.41,  0.525, 0.39);
  const i_lex1   = V(-0.84,  0.425, 0.40);
  const i_lex2   = V(-1.26,  0.335, 0.41);
  const i_tailT  = V(-1.66,  0.295, 0.42);

  // 3. OUTER SHOULDER / FENDER CREST & FLYING BUTTRESS RIDGE
  const s_chin   = V( 1.60, -0.135, 0.66);
  const s_bumper = V( 1.62, -0.025, 0.67);
  const s_nose   = V( 1.60,  0.075, 0.66);
  const s_fendF  = V( 1.36,  0.265, 0.69);
  const s_fendM  = V( 1.00,  0.390, 0.72);
  const s_fendR  = V( 0.62,  0.325, 0.71);
  const s_doorF  = V( 0.34,  0.295, 0.71);
  const s_doorM  = V(-0.10,  0.305, 0.71);
  const s_haunchF= V(-0.54,  0.380, 0.74);
  const s_haunchM= V(-0.92,  0.435, 0.77);
  const s_haunchR= V(-1.32,  0.385, 0.76);
  const s_tailO  = V(-1.66,  0.335, 0.72);

  const fb_top   = V(-0.43,  0.515, 0.49);
  const fb_mid   = V(-0.88,  0.435, 0.62);
  const fb_rear  = V(-1.34,  0.375, 0.68);

  // 4. PININFARINA HORIZONTAL WAIST CREASE & LOWER SKIRT
  const w_bumper = V( 1.56,  0.025, 0.725);
  const k_bumper = V( 1.51, -0.140, 0.710);

  const w_midF   = V( 0.56,  0.110, 0.760);
  const w_midC   = V( 0.04,  0.110, 0.750);
  const w_midR   = V(-0.48,  0.145, 0.770);

  const k_midF   = V( 0.56, -0.150, 0.740);
  const k_midC   = V( 0.04, -0.150, 0.730);
  const k_midR   = V(-0.48, -0.150, 0.750);

  const w_rear   = V(-1.44,  0.145, 0.750);
  const k_rear   = V(-1.44, -0.125, 0.715);
  const t_outU   = V(-1.67,  0.305, 0.685);
  const t_outM   = V(-1.67,  0.155, 0.700);
  const t_outL   = V(-1.67, -0.035, 0.675);
  const t_diffO  = V(-1.58, -0.135, 0.625);

  // 5. TRUE SEMICIRCULAR CRYSTAL WHEEL ARCHES (concentric with bold r=0.255..0.295m pure-black concave wheels!)
  const makeArch = (cx, cy, rArch, zLip, zIn, maxTubY) => {
    const lip = [], tub = [];
    const degs = [-38, -6, 36, 90, 144, 186, 218];
    for (const d of degs) {
      const ang = (d * Math.PI) / 180;
      const px = cx + Math.cos(ang) * rArch;
      const py = Math.max(-0.15, cy + Math.sin(ang) * rArch);
      const zL = zLip + 0.022 * Math.max(0, Math.sin(ang));
      lip.push(V(px, py, zL));
      tub.push(V(px * 0.96 + cx * 0.04, Math.min(maxTubY, py * 0.92 + cy * 0.08), zIn));
    }
    return [lip, tub];
  };

  const [fLip, fTub] = makeArch(1.00, 0.065, 0.285, 0.750, 0.42, 0.220);
  const [rLip, rTub] = makeArch(-0.92, 0.070, 0.295, 0.775, 0.42, 0.295);

  // 6. STITCH ALL FEATURE-LINE ZONES INTO OPTICALLY FLAT CRYSTAL TRIANGLES!
  // A. Front Chin Grille, Nose & Sweeping Crystal Hood
  QS(c_chin, i_chin, i_grille, c_grille, 2, 0);
  QS(i_chin, s_chin, s_bumper, i_grille, M_ACC, 1);
  QS(c_grille, i_grille, i_nose, c_nose, M_ACC, 0);
  QS(i_grille, s_bumper, s_nose, i_nose, 0, 1);

  QS(c_nose,  i_nose,  i_hood1, c_hood1, 0, 0,  0.008);
  QS(c_hood1, i_hood1, i_hood2, c_hood2, M_ACC, 1, -0.012); // recessed NACA valley (W17 teal crystal inset!)
  QS(c_hood2, i_hood2, i_cowl,  c_cowl,  0, 0,  0.008);

  QS(i_nose,  s_nose,  s_fendF, i_hood1, 0, 0,  0.014);
  QS(i_hood1, s_fendF, s_fendM, i_hood2, 0, 1,  0.015);
  QS(i_hood2, s_fendM, s_fendR, i_cowl,  0, 0,  0.012);

  // B. Wraparound Windshield, Roof & Side Canopy Glass
  QS(c_cowl, i_cowl, i_wmid, c_wmid, 1, 0, 0.014);
  QS(c_wmid, i_wmid, i_rfrt, c_rfrt, 1, 1, 0.012);
  QS(c_rfrt, i_rfrt, i_rmid, c_rmid, 0, 0, 0.010);
  QS(c_rmid, i_rmid, i_rrear, c_rrear, 0, 1, 0.010);

  TS(i_cowl, s_fendR, s_doorF, 0);
  TS(i_cowl, s_doorF, i_wmid,  1);
  QS(i_wmid, s_doorF, s_doorM, i_rfrt, 1, 0, 0.010);
  TS(i_rfrt, s_doorM, i_rmid,  1);
  TS(i_rmid, s_doorM, fb_top,  1);
  TS(i_rmid, fb_top,  i_rrear, 0);
  TS(s_doorM, s_haunchF, fb_top, 0);

  // C. Sloped Lexan Engine Cover & Twin Flying Buttresses
  QS(c_rrear, i_rrear, i_lex1, c_lex1, 1, 0, -0.006);
  QS(c_lex1,  i_lex1,  i_lex2, c_lex2, 1, 1, -0.006);
  QS(c_lex2,  i_lex2,  i_tailT, c_tailT, 1, 0);

  QS(i_rrear, fb_top,  fb_mid,  i_lex1,  M_ACC, 0, 0.008);
  QS(i_lex1,  fb_mid,  fb_rear, i_lex2,  0, 1, 0.008);
  QS(i_lex2,  fb_rear, s_tailO, i_tailT, M_ACC, 0, 0.006);

  QS(fb_top,  s_haunchF, s_haunchM, fb_mid,  0, 0, 0.016);
  QS(fb_mid,  s_haunchM, s_haunchR, fb_rear, 0, 1, 0.014);
  TS(fb_rear, s_haunchR, s_tailO, 0);

  // D. Front Bumper Cheek & Radial Front Wheel Arch Fan
  TS(s_chin, k_bumper, w_bumper, 0);
  TS(s_chin, w_bumper, s_bumper, 0);
  TS(s_bumper, w_bumper, s_nose, 0);
  TS(s_nose, w_bumper, s_fendF,  0);
  TS(k_bumper, fLip[0], w_bumper, 0);
  TS(w_bumper, fLip[0], fLip[1],  0);
  TS(w_bumper, fLip[1], s_fendF,  0);
  TS(s_fendF,  fLip[1], fLip[2],  0);
  TS(s_fendF,  fLip[2], s_fendM,  0);
  TS(s_fendM,  fLip[2], fLip[3],  0);
  TS(s_fendM,  fLip[3], fLip[4],  0);
  TS(s_fendM,  fLip[4], s_fendR,  0);
  TS(s_fendR,  fLip[4], fLip[5],  0);
  TS(s_fendR,  fLip[5], w_midF,   0);
  TS(w_midF,   fLip[5], fLip[6],  0);
  TS(w_midF,   fLip[6], k_midF,   0);

  const fTubC = V(1.00, 0.00, 0.42);
  for (let k = 0; k < 6; k++) {
    QS(fLip[k], fTub[k], fTub[k + 1], fLip[k + 1], 2, 0);
    TS(fTub[k], fTubC, fTub[k + 1], 2);
  }

  // E. Mid-Body Doors, Pininfarina Waist Crease & Side Intake Scoop
  QS(s_fendR, w_midF, w_midC, s_doorF, 0, 0, 0.012);
  TS(s_doorF, w_midC, s_doorM, 0);
  QS(s_doorM, w_midC, w_midR, s_haunchF, M_ACC, 1, -0.014);
  QS(w_midF, k_midF, k_midC, w_midC, M_ACC, 1, 0.008);
  QS(w_midC, k_midC, k_midR, w_midR, 0, 0, 0.008);

  // F. Radial Rear Wheel Arch Fan & Rear Quarter
  TS(k_midR,    rLip[0], w_midR,    0);
  TS(w_midR,    rLip[0], rLip[1],   0);
  TS(w_midR,    rLip[1], s_haunchF, 0);
  TS(s_haunchF, rLip[1], rLip[2],   0);
  TS(s_haunchF, rLip[2], s_haunchM, 0);
  TS(s_haunchM, rLip[2], rLip[3],   0);
  TS(s_haunchM, rLip[3], rLip[4],   0);
  TS(s_haunchM, rLip[4], s_haunchR, 0);
  TS(s_haunchR, rLip[4], rLip[5],   0);
  TS(s_haunchR, rLip[5], w_rear,    0);
  TS(w_rear,    rLip[5], rLip[6],   0);
  TS(w_rear,    rLip[6], k_rear,    0);

  const rTubC = V(-0.92, 0.01, 0.42);
  for (let k = 0; k < 6; k++) {
    QS(rLip[k], rTub[k], rTub[k + 1], rLip[k + 1], 2, 0);
    TS(rTub[k], rTubC, rTub[k + 1], 2);
  }

  QS(s_haunchR, w_rear, t_outM, s_tailO, 0, 0, 0.010);
  TS(s_tailO, t_outM, t_outU, 0);
  QS(w_rear, k_rear, t_outL, t_outM, 0, 1, 0.006);
  TS(k_rear, t_diffO, t_outL, 2);

  // G. Tall Recessed Black Rear Transom & Diffuser
  TS(c_tailT, i_tailT, c_tailM, 2);
  TS(i_tailT, t_outU,  c_tailM, 2);
  TS(t_outU,  t_outM,  c_tailM, 2);
  TS(t_outM,  t_outL,  c_tailM, 2);
  TS(t_outL,  c_tailB, c_tailM, 2);
  QS(c_tailB, t_outL, t_diffO, c_diff, 2, 0);

  // H. Watertight Crystal Underbody Floor
  const floorStart=tris.length;
  const c_uF = V( 1.00, -0.155, 0.0);
  const c_uM = V( 0.04, -0.155, 0.0);
  const c_uR = V(-0.92, -0.155, 0.0);
  TS(c_chin, c_uF, i_chin, 2);
  TS(i_chin, c_uF, s_chin, 2);
  TS(s_chin, c_uF, k_bumper, 2);
  TS(k_bumper, c_uF, fLip[0], 2);
  TS(fLip[0], c_uF, fTub[0], 2);
  TS(fTub[0], c_uF, fTub[6], 2);
  TS(fTub[6], c_uF, fLip[6], 2);
  TS(fLip[6], c_uF, k_midF, 2);
  QS(c_uF, c_uM, k_midC, k_midF, 2, 0);
  QS(c_uM, c_uR, k_midR, k_midC, 2, 0);
  TS(k_midR, c_uR, rLip[0], 2);
  TS(rLip[0], c_uR, rTub[0], 2);
  TS(rTub[0], c_uR, rTub[6], 2);
  TS(rTub[6], c_uR, rLip[6], 2);
  TS(rLip[6], c_uR, k_rear, 2);
  TS(k_rear, c_uR, t_diffO, 2);
  TS(t_diffO, c_uR, c_diff, 2);

  const floorEnd=tris.length;

  // 7. ICONIC INTEGRATED F40 HIGH REAR WING (Roof-height y=0.58, swept crystal endplates!)
  const e0 = V(-1.26, 0.365, 0.745);
  const e1 = V(-1.66, 0.325, 0.715);
  const e2 = V(-1.40, 0.590, 0.740);
  const e3 = V(-1.69, 0.580, 0.715);
  const eO = V(-1.51, 0.470, 0.768);
  const eI = V(-1.51, 0.470, 0.702);
  for (const [a, b, c, m] of [
    [e0, e1, eO, 0], [e1, e3, eO, M_ACC], [e3, e2, eO, 0], [e2, e0, eO, M_ACC],
    [e1, e0, eI, 0], [e3, e1, eI, M_ACC], [e2, e3, eI, 0], [e0, e2, eI, M_ACC],
  ]) TS(a, b, c, m);

  const wZ = [0.0, 0.38, 0.725];
  const wRing = wZ.map((z) => {
    const sw = z * 0.025;
    return [
      V(-1.39 - sw, 0.578, z),
      V(-1.53 - sw, 0.605, z),
      V(-1.69,      0.582, z),
      V(-1.53 - sw, 0.558, z),
    ];
  });
  for (let s = 0; s < wZ.length - 1; s++) {
    const a = wRing[s], b = wRing[s + 1];
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      const wMat = (k === 1 || k === 3) ? M_ACC : 0;
      QS(a[k], b[k], b[kn], a[kn], wMat, (s + k) % 2);
    }
  }

  // 8. AUTHENTIC FERRARI F40 FORWARD-FACING LOWER BUMPER DRIVING/TURN LIGHTS, WAIST RUB-STRIP, QUAD TAILLIGHTS & TRIPLE EXHAUST!
  if (!isGhost) {
    // 8a) Forward-facing lower front nose clear-cover driving & turn lights (beside central grille!)
    const fl_inB  = V(1.706, -0.015, 0.365);
    const fl_midB = V(1.676, -0.015, 0.505);
    const fl_outB = V(1.632, -0.015, 0.625);
    const fl_inT  = V(1.692,  0.055, 0.365);
    const fl_midT = V(1.662,  0.052, 0.505);
    const fl_outT = V(1.618,  0.048, 0.625);
    QS(fl_inB,  fl_midB, fl_midT, fl_inT,  3, 0, 0.006); // inner warm-white driving lamp
    QS(fl_midB, fl_outB, fl_outT, fl_midT, 4, 0, 0.006); // outer amber turn signal

    // 8b) Iconic Pininfarina black horizontal side rub-strip
    const rs0 = V( 0.56, 0.108, 0.768);
    const rs1 = V( 0.04, 0.108, 0.758);
    const rs2 = V(-0.48, 0.143, 0.778);
    const rs3 = V(-0.48, 0.123, 0.778);
    const rs4 = V( 0.04, 0.088, 0.758);
    const rs5 = V( 0.56, 0.088, 0.768);
    QS(rs0, rs5, rs4, rs1, 2);
    QS(rs1, rs4, rs3, rs2, 2);

    // 8c) Iconic F40 quad round 10-faceted crystal taillights (recessed cleanly on black rear transom!)
    const addRoundLamp = (cx, cy, cz, rad, matId) => {
      const cIdx = V(cx - 0.016, cy, cz);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2;
        ring.push(V(cx, cy + Math.cos(ang) * rad, cz + Math.sin(ang) * rad));
      }
      for (let k = 0; k < 10; k++) {
        TS(cIdx, ring[(k + 1) % 10], ring[k], matId);
      }
    };
    addRoundLamp(-1.674, 0.160, 0.53, 0.068, 5); // outer ruby red
    addRoundLamp(-1.674, 0.160, 0.36, 0.064, 4); // inner amber

    // 8d) Iconic F40 triple center hexagonal exhaust pipes
    for (const ez of [-0.095, 0.0, 0.095]) {
      const cIdx = V(-1.69, -0.045, ez);
      const ring = [];
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        ring.push(V(-1.665, -0.045 + Math.cos(ang) * 0.036, ez + Math.sin(ang) * 0.036));
      }
      for (let k = 0; k < 6; k++) {
        T(cIdx, ring[(k + 1) % 6], ring[k], 6);
      }
    }
  }

  // Build crisp non-indexed optically flat crystal BufferGeometries per material!
  const matCount = 8;
  const buckets = Array.from({ length: matCount }, () => []);
  const floorFaces=Array.from({length:matCount},()=>[]);
  for (const [i,{ a, b, c, mat }] of tris.entries()) {
    if(i>=floorStart&&i<floorEnd)floorFaces[mat].push(buckets[mat].length/9);
    const p0 = verts[a], p1 = verts[b], p2 = verts[c];
    buckets[mat].push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  }

  const paintMat = isGhost
    ? new THREE.MeshBasicMaterial({ color: 0x2f7ae5, transparent: true, opacity: 0.24, wireframe: true })
    : new THREE.MeshPhysicalMaterial({
        color: paintColor,
        roughness: 0.045,
        metalness: 0.30,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.05,
        flatShading: true,
        side: THREE.DoubleSide,
      });

  const glassMat = isGhost
    ? new THREE.MeshBasicMaterial({ color: 0x2f7ae5, transparent: true, opacity: 0.14 })
    : new THREE.MeshPhysicalMaterial({
        color: 0x0a0e18,
        roughness: 0.03,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.015,
        envMapIntensity: 1.10,
        flatShading: true,
        side: THREE.DoubleSide,
      });

  const carbonMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x13151b,
        roughness: 0.34,
        metalness: 0.26,
        clearcoat: 0.35,
        envMapIntensity: 0.45,
        flatShading: true,
        side: THREE.DoubleSide,
      });

  const whiteLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ea, emissive: 0xfff0cc, emissiveIntensity: 1.8, roughness: 0.08, flatShading: true, side: THREE.DoubleSide,
  });
  const amberLampMat = new THREE.MeshStandardMaterial({
    color: 0xff9e14, emissive: 0xff7800, emissiveIntensity: 2.0, roughness: 0.10, flatShading: true, side: THREE.DoubleSide,
  });
  const redLampMat = new THREE.MeshStandardMaterial({
    color: 0xff2210, emissive: 0xff1608, emissiveIntensity: 3.0, roughness: 0.10, flatShading: true, side: THREE.DoubleSide,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd2dc, roughness: 0.20, metalness: 0.92, flatShading: true, side: THREE.DoubleSide,
  });
  const tealMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x00d2be, // 2027 梅赛德斯 W17 马石油青绿原生晶面
        roughness: 0.045,
        metalness: 0.30,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.05,
        flatShading: true,
        side: THREE.DoubleSide,
      });

  if (!isGhost) {
    const envBoxMin = new THREE.Vector3(-120, -40, -140);
    const envBoxMax = new THREE.Vector3(220, 540, 180);
    const envRoomPos = new THREE.Vector3(45, 36, 0);
    const applyCarReflectionShader = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uEnvBoxMin = { value: envBoxMin };
        shader.uniforms.uEnvBoxMax = { value: envBoxMax };
        shader.uniforms.uEnvRoomPos = { value: envRoomPos };
        shader.vertexShader =
          'varying vec3 vCarWorldPos;\n' +
          shader.vertexShader.replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>\n  vCarWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`
          );
        const patchedEnvChunk = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
          'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
          `reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
          {
            vec3 _sd = sign( reflectVec ) * max( abs( reflectVec ), vec3( 1e-5 ) );
            vec3 _rbmax = ( uEnvBoxMax - vCarWorldPos ) / _sd;
            vec3 _rbmin = ( uEnvBoxMin - vCarWorldPos ) / _sd;
            vec3 _rb = max( _rbmax, _rbmin );
            float _fa = min( min( _rb.x, _rb.y ), _rb.z );
            reflectVec = normalize( ( vCarWorldPos + reflectVec * _fa ) - uEnvRoomPos );
          }`
        );
        shader.fragmentShader =
          `varying vec3 vCarWorldPos;\nuniform vec3 uEnvBoxMin;\nuniform vec3 uEnvBoxMax;\nuniform vec3 uEnvRoomPos;\n` +
          shader.fragmentShader
            .replace('#include <envmap_physical_pars_fragment>', patchedEnvChunk);
      };
      mat.customProgramCacheKey = () => 'car-bpcem-with-pointlights-v2';
    };
    applyCarReflectionShader(paintMat);
    applyCarReflectionShader(glassMat);
    applyCarReflectionShader(carbonMat);
    applyCarReflectionShader(tealMat);
  }

  const mats = [paintMat, glassMat, carbonMat, whiteLampMat, amberLampMat, redLampMat, chromeMat, tealMat];
  for (let m = 0; m < matCount; m++) {
    if (buckets[m].length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(buckets[m], 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats[m]);
    if(floorFaces[m].length)mesh.userData.floorFaces=floorFaces[m];
    if (!isGhost && (m <= 2 || m === 7)) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    group.add(mesh);
  }

  return { group, paintMat, carbonMat };
}

/**
 * Universal Car-Model Normalizer:
 * Scales & centers ANY imported 3D car model (GLB / OBJ / photo-to-3D mesh) to standard Hot Wheels scale
 * (length ~3.4m, bottom skirt resting at y = -0.16m) so it drops straight into the physics engine!
 */
export function normalizeCarMesh(rootGroup, targetLength = 3.44, targetBottomY = -0.16) {
  rootGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rootGroup);
  if (box.isEmpty()) return rootGroup;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const curLen = Math.max(0.01, size.x);
  const scale = targetLength / curLen;
  rootGroup.scale.multiplyScalar(scale);
  rootGroup.position.set(
    -center.x * scale,
    targetBottomY - box.min.y * scale,
    -center.z * scale
  );
  rootGroup.updateMatrixWorld(true);
  return rootGroup;
}

/**
 * Universal Physics Profile Auto-Extractor:
 * Automatically derives ALL physics dimensions directly from ANY 3D car mesh's real vertices:
 * - Full-hull rounded capsule collider (mainCol & cabinCol)
 * - 8 widest perimeter points for zero-clipping curved guardrail contact (cornerOffsets)
 * - 4 bottom nose/tail skid-plate points for smooth 360° loop bottoming (skidPts)
 * - 4 wheel arch anchor positions tucked cleanly inside body width (wheelAnchors)
 * - Physically accurate yaw moment of inertia (baseIy)
 */
export function extractCarPhysicsProfile(rootGroup, wheelSpec, options = {}) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const v = new THREE.Vector3();
  const allPts = [];

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes.position) return;
    const posAttr = obj.geometry.attributes.position;
    const toLocal = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(toLocal);
      allPts.push(v.x, v.y, v.z);
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  });

  // Fallback defaults if mesh is somehow empty
  if (!isFinite(minX)) {
    minX = -1.66; maxX = 1.78; minY = -0.16; maxY = 0.68; minZ = -0.78; maxZ = 0.78;
  }

  const length = Math.max(1.2, maxX - minX);
  const height = Math.max(0.35, maxY - minY);
  const width = Math.max(0.6, maxZ - minZ);
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const halfL = length * 0.5;
  const halfW = width * 0.5;

  // 1) Auto-sample 12 widest outer perimeter points across 6 longitudinal bands (extreme tail -> hip -> mid -> fender -> extreme nose)
  //    Using 6 bands guarantees the extreme rear tail corners (-1.58m) are ALWAYS captured and never skipped by wider hips!
  const bandCount = 6;
  const bands = Array.from({ length: bandCount }, (_, bi) => ({
    minZ: Infinity, maxZ: -Infinity,
    minZX: minX + ((bi + 0.5) / bandCount) * length,
    maxZX: minX + ((bi + 0.5) / bandCount) * length,
  }));

  for (let i = 0; i < allPts.length; i += 3) {
    const px = allPts[i], pz = allPts[i + 2];
    const bi = Math.min(bandCount - 1, Math.max(0, Math.floor(((px - minX) / length) * bandCount)));
    bands[bi].top = Math.max(bands[bi].top ?? minY, allPts[i+1]);
    if (pz < bands[bi].minZ) { bands[bi].minZ = pz; bands[bi].minZX = px; }
    if (pz > bands[bi].maxZ) { bands[bi].maxZ = pz; bands[bi].maxZX = px; }
  }

  const cornerOffsets = [];
  for (const b of bands) {
    if (isFinite(b.minZ) && isFinite(b.maxZ)) {
      cornerOffsets.push({ x: b.minZX, z: b.minZ - 0.025 });
      cornerOffsets.push({ x: b.maxZX, z: b.maxZ + 0.025 });
    }
  }
  if (cornerOffsets.length === 0) {
    cornerOffsets.push(
      { x: maxX - 0.15, z: minZ }, { x: maxX - 0.15, z: maxZ },
      { x: minX + 0.15, z: minZ }, { x: minX + 0.15, z: maxZ }
    );
  }

  // 2) Auto-derive 5-point cross (+) underbody skid-plate (nose, tail, center, left rocker, right rocker):
  //    Protects bottoming-out in ALL orientations (0°, 45°, or 90° sideways at high-G 360° loop exits!)
  const skidY = minY + 0.09;
  const frontSkidX = maxX - Math.min(0.22, length * 0.07);
  const rearSkidX = minX + Math.min(0.18, length * 0.06);
  const sideSkidOff = Math.max(0.25, halfW - 0.12);
  const skidPts = [
    { x: frontSkidX, y: skidY, z: centerZ },
    { x: rearSkidX,  y: skidY, z: centerZ },
    { x: centerX,    y: skidY, z: centerZ },
    { x: centerX,    y: skidY, z: centerZ - sideSkidOff },
    { x: centerX,    y: skidY, z: centerZ + sideSkidOff },
  ];

  // 3) Auto-derive full-hull smooth capsule collider for ANY 3D car model:
  //    Automatically rounds ALL corners & edges proportionally to model width (borderR up to 16cm)
  //    so sharp corners are completely eliminated while keeping CoM ultra-low & planted!
  const borderR = Math.min(0.16, halfW * 0.22);
  const mainHalfX = Math.max(0.25, halfL - borderR - 0.14);
  const mainHalfZ = Math.max(0.20, halfW - borderR - 0.02);
  const mainHalfY = 0.04;
  const mainY = minY + 0.15 + borderR + mainHalfY; // low CoM + 100% smooth rounded edges, zero sharp corners!

  const cabinHalfX = Math.max(0.22, halfL * 0.28);
  const cabinHalfZ = Math.max(0.18, halfW * 0.44);
  const cabinHalfY = Math.max(0.08, height * 0.17);
  const cabinY = minY + height * 0.60;

  // 4) Auto-derive 4 wheel anchor positions (tucked cleanly inside real body half-width; F40 sits flush inside open arches while staying >= 4.8cm inside fender & >= 7.3cm inside guardrail hull!)
  const wheelBaseHalf = Math.max(0.45, halfL * 0.56);
  const wheelInset = options.wheelInset !== undefined ? options.wheelInset : 0.14;
  const effWheelW = options.wheelWidthOverride !== undefined ? options.wheelWidthOverride : wheelSpec.width;
  const wheelZ = Math.max(0.24, (halfW - wheelInset) - effWheelW * 0.5);
  const wheelAnchorY = minY + 0.18;
  const wheelAnchors = [
    new THREE.Vector3(centerX + wheelBaseHalf, wheelAnchorY, centerZ - wheelZ), // FL
    new THREE.Vector3(centerX + wheelBaseHalf, wheelAnchorY, centerZ + wheelZ), // FR
    new THREE.Vector3(centerX - wheelBaseHalf, wheelAnchorY, centerZ - wheelZ), // RL
    new THREE.Vector3(centerX - wheelBaseHalf, wheelAnchorY, centerZ + wheelZ), // RR
  ];

  // 5) Physically scaled yaw moment of inertia
  const baseIy = Math.max(1.2, (3.6 / 12) * (length * length + width * width) * 0.45);

  return {
    length, width, height, centerX, centerZ, minY, maxY,
    cornerOffsets,
    skidPts,
    wheelAnchors,
    baseIy,
    mainColSpec: { hx: mainHalfX, hy: mainHalfY, hz: mainHalfZ, r: borderR, x: centerX, y: mainY, z: centerZ },
    cabinColSpec: { hx: cabinHalfX, hy: cabinHalfY, hz: cabinHalfZ, r: Math.min(0.10, cabinHalfZ * 0.3), x: centerX - halfL * 0.10, y: cabinY, z: centerZ },
  };
}

/**
 * Builds the full 6-DOF Rapier3D Rigid-Body Car with:
 * - Universal Auto-Adapted Physics Profile (works with ANY 3D car model / GLB / photo-to-3D mesh!)
 * - Arbitrary 3D Center-of-Mass (X, Y, Z) movable weight block
 * - 4-Wheel Smooth Analytical Suspension + Inelastic Split-Impulse Guardrail & Skid-Plate
 */
export function buildRapierCar(config, startFrame, scene, world, RAPIER, trackColliderHandle, options = {}) {
  const real=!!config.realPhysics;
  let wheelSpec = WHEELS[config.wheel] || WHEELS.standard;
  const initialWheel = wheelSpec.id;
  // 支持同时安装最多 3 个改装配件（兼容旧单选 config.mod 与新多选 config.mods 数组；支持进站热切换！）
  const actionDoor=hasActionDoor(config.workbenchBuild);
  const customDoor=actionDoor||config.workbenchBuild?.externals?.some(p=>p.type==='spring_paddle');
  const compatibleMods = mods => mods.filter(id =>
    id && id !== 'none' && MODS[id] && !(id === 'doors' && customDoor)).slice(0, 3);
  let activeMods = compatibleMods(Array.isArray(config.mods) ? config.mods : [config.mod]);
  const hasMod = id => activeMods.includes(id);
  let nonIceModMass = activeMods.reduce((acc, id) => acc + (id === 'ice' ? 0 : (MODS[id].extraMass || 0)), 0);
  let curWeightMass = config.weightMass;
  let curComX = config.comX;
  let curComY = config.comY;
  let curComZ = config.comZ;
  let curWheelId = wheelSpec.id;
  let iceOriginTime = 0;
  let springOriginTime = 0;
  const paintColor = options.paintColor !== undefined ? options.paintColor : 0xc80e0c;
  const lateralOffset = options.lateralOffset || 0;

  // --- THREE.JS VISUALS (built FIRST so physics colliders & contact hulls auto-adapt to ANY 3D model!) ---
  let rootGroup, paintMat, carbonMat;
  const facet = options.facetCar?.instantiate();
  if (facet || options.customModelGroup) {
    rootGroup = facet ? new THREE.Group().add(facet.body) : normalizeCarMesh(options.customModelGroup);
    paintMat = new THREE.MeshPhysicalMaterial({ color: paintColor, roughness: 0.08, metalness: 0.3, clearcoat: 1.0 });
    carbonMat = new THREE.MeshPhysicalMaterial({ color: 0x161920, roughness: 0.16, metalness: 0.45, clearcoat: 0.9 });
  } else if (options.model === 'f40') {
    const built = createFerrariF40Visual(false, paintColor, options.livery || null);
    rootGroup = built.group;
    paintMat = built.paintMat;
    carbonMat = built.carbonMat;
  } else {
    const built = createSupercarVisual(false, paintColor, options.livery || null);
    rootGroup = built.group;
    paintMat = built.paintMat;
    carbonMat = built.carbonMat;
  }
  const isF40 = !facet && options.model === 'f40';
  const f40WheelW = Math.min(0.26, wheelSpec.width * 1.80);
  const profileRoot = facet ? new THREE.Group().add(options.facetCar.hull.clone()) : rootGroup;
  const profile = extractCarPhysicsProfile(profileRoot, wheelSpec, {
    wheelInset: isF40 ? 0.048 : 0.14,
    wheelWidthOverride: isF40 ? f40WheelW : undefined,
  });
  const { cornerOffsets, skidPts, wheelAnchors, baseIy, mainColSpec, cabinColSpec } = profile;
  if (facet) wheelAnchors.forEach((anchor, i) => anchor.copy(options.facetCar.mounts[i]));

  const shellParts=facet ? [] : rootGroup.children.slice();
  const originalShell=rootGroup.children.slice();
  const shellSupported=!facet||facet.radii.every(radius=>radius>0);
  function prepareCut(){
    if(!shellSupported)return null;
    return prepareShell(rootGroup,wheelAnchors,originalShell);
  }
  const designs=skinPlans(config.workbenchBuild?.skin);
  const skins=designs.length?fitSkin(prepareCut(),designs,rootGroup,scene,world,RAPIER,readShellCut(config.workbenchBuild?.shellCut)):null;
  const cutPlan=readShellCut(config.workbenchBuild?.shellCut);
  const cutSource=!skins&&cutPlan&&prepareCut();
  const cut=cutSource&&splitShell(cutSource,cutPlan);
  const removedMass=cut?Math.min(.9,2.4*cut.ratio):0;
  let shellRemoved=!!cut&&cutPlan.mode==='remove',physicallyReleased=false;
  let debrisBody=null,debrisCollider=null,debrisAge=0,debrisS=0,debrisHalf;
  const debrisCenter=new THREE.Vector3();
  const debrisOffset=new THREE.Vector3();
  const debrisRotation=new THREE.Quaternion();
  if(cut){
    rootGroup.add(cut.keep,cut.piece);
    cut.piece.visible=false;
    cut.keep.visible=shellRemoved;
    if(shellRemoved)cutSource.meshes.forEach(mesh=>mesh.visible=false);
  }
  const rideH = wheelSpec.radius + wheelSpec.restLen * 0.65;
  const wbActive = hasCustomWorkbenchBuild(config.workbenchBuild);
  const bayFit={x:profile.length/3.32,z:profile.width/1.56};
  const wbPhys = wbActive ? computeBuildPhysics(config.workbenchBuild,bayFit) : null;
  const interior=(cut||skins)?raceTray(config.workbenchBuild,wbPhys??computeBuildPhysics(config.workbenchBuild,bayFit),
    bayFit,wheelAnchors.map(p=>new THREE.Vector3(p.x,wheelSpec.radius-rideH,p.z))):null;
  if(interior){
    interior.visible=shellRemoved||!!skins?.loss;
    rootGroup.add(interior);
  }
  // Even when most of the shell is gone, the chassis still has a footprint.
  const trimmedProfile=cut?extractCarPhysicsProfile(new THREE.Group().add(cut.keep.clone(),interior.clone()),wheelSpec):null;
  let skinLoss=skins?.loss||0;
  function skinProfile(){return extractCarPhysicsProfile(skins.shell().add(interior.clone()),wheelSpec)}
  const skinInitial=skinLoss?skinProfile():null;
  const installedMain=skinInitial?skinInitial.mainColSpec:shellRemoved?trimmedProfile.mainColSpec:mainColSpec;
  const roof=skinInitial?skinInitial.cabinColSpec:shellRemoved?trimmedProfile.cabinColSpec:cabinColSpec;
  let isSoap = hasMod('soap');
  // 赛车游戏标准“抹油”技巧（Grease Trick）：车壳与车壳/护栏保持极低摩擦与零弹性（restitution=0），
  // 两车贴身挤兑时丝滑错车，彻底消除多体碰撞高频黏滑抽搐与乒乓弹跳！
  let chassisFriction = isSoap ? 0.001 : 0.008;
  // 极致低趴超跑离地间隙（侧裙距离路面仅约 2~3cm！）

  // Initial world pose aligned to starting ramp frame (T, U, R)
  const startPos = startFrame.pos.clone()
    .addScaledVector(startFrame.U, rideH)
    .addScaledVector(startFrame.R, lateralOffset);
  const rotMat = new THREE.Matrix4().makeBasis(startFrame.T, startFrame.U, startFrame.R);
  const startQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

  // 6-DOF Dynamic RigidBody (120Hz 固定步长下关闭双车 CCD，彻底消除 Rapier3D 双车高速并排擦碰时的 CCD TOI 顿挫卡顿！)
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(startPos.x, startPos.y, startPos.z)
    .setRotation({ x: startQuat.x, y: startQuat.y, z: startQuat.z, w: startQuat.w })
    .setCcdEnabled(false)
    .setLinearDamping(0.0)
    .setAngularDamping(0.35);

  const body = world.createRigidBody(bodyDesc);

  // Auto-Adapted Full-Hull Capsule Collider (derived 100% from real 3D mesh Box3!)
  const mainCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(installedMain.hx, installedMain.hy, installedMain.hz, installedMain.r)
      .setTranslation(installedMain.x, installedMain.y, installedMain.z)
      .setMass(3.6-skinLoss-(shellRemoved?removedMass:0))
      .setFriction(chassisFriction)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body
  );

  if(cut && cutPlan.mode==='release' && !options.windTunnel){
    const box=new THREE.Box3().setFromObject(cut.piece);
    box.getCenter(debrisCenter).sub(rootGroup.position);
    const half=box.getSize(new THREE.Vector3()).multiplyScalar(.44);
    debrisHalf=half;
    debrisBody=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setLinearDamping(1.15).setAngularDamping(1.5).setCcdEnabled(true));
    debrisCollider=world.createCollider(RAPIER.ColliderDesc.cuboid(
      Math.max(.015,half.x),Math.max(.015,half.y),Math.max(.015,half.z)
    ).setMass(Math.max(.001,removedMass)).setFriction(.5).setCollisionGroups(0),debrisBody);
    debrisBody.setEnabled(false);
  }

  // Auto-Adapted Upper Cabin/Roof Collider (real high scraping friction 0.42 when flipped upside down,
  // unless Soap Coating mod is equipped! Separated from mainCol's low side-door rubbing friction!)
  const roofFriction = isSoap ? 0.003 : 0.42;
  const cabinCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(roof.hx, roof.hy, roof.hz, roof.r)
      .setTranslation(roof.x, roof.y, roof.z)
      .setMass(0.8)
      .setFriction(roofFriction)
      .setFrictionCombineRule(isSoap ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Max)
      .setRestitution(0.0)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body
  );

  // Pre-create lightweight mass-only colliders (collisionGroups = 0) so mid-race Pit-Stop Re-Tuning NEVER creates/destroys Rapier colliders!
  const linkedParts=[];
  const pads=[];
  const aeroMeshes=new Map();
  const wheelMassDelta=real ? (wbPhys?.baseGrams??38)/scale.grams-4.4 : (wbPhys ? wbPhys.baseGrams-38 : 0)*.14;
  const inertia=real?wheelAnchors.map((_,i)=>scale.wheelInertia(wbPhys?.wheelCraft[i])):null;
  if(wheelMassDelta) mainCol.setMass(3.6+wheelMassDelta-skinLoss-(shellRemoved?removedMass:0));
  const wbHasMassParts = !!(wbPhys && (wbPhys.resolvedParts.length > 0 || wbPhys.resolvedExternals.some(e=>e.type!=='sheet')));
  const wbDryIceItems = [];  // { col, initMass, meltSec }
  const wbDampers = [];      // { localPos, sliderMass, stroke, zRel, vRel, prevUpVel, hasPrev }
  const wbPaddleVisuals = []; // { pivot, side, ext }
  const wearFactor=wbPhys?wbPhys.wheelCraft.reduce((sum,w)=>sum+w.wearMult,0)/4:1;
  let wbPaddleCooldown = 0;
  let wbPaddleTimer = 0;
  let wbPaddleDir = 1;
  let wbTimedPaddleFired = false;
  let wbStaticMassSum = 0;
  let wbDryIceInitMassSum = 0;

  // Phase 2: Apply 3-Wheel Lift physically to front wheel anchors so lifted wheel does not touch flat track!
  if(wbHasMassParts) {
    curWeightMass=wbPhys.rapierBallastMass;
    curComX=wbPhys.com.x; curComY=wbPhys.com.y; curComZ=wbPhys.com.z;
  }
  if (wbPhys && wbPhys.wheelCraft) {
    for (let i = 0; i < 4; i++) {
      if (wheelAnchors[i]) {
        wheelAnchors[i].y += wbPhys.wheelCraft[i].liftUnits;
      }
    }
  }

  const weightCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.15, 0.12, 0.15)
      .setTranslation(curComX, curComY, curComZ)
      .setMass(wbHasMassParts ? 0.001 : Math.max(0.001, curWeightMass))
      .setCollisionGroups(0),
    body
  );
  const iceCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.22, 0.18, 0.22)
      .setTranslation(-0.35, 0.52, 0)
      .setMass(hasMod('ice') ? MODS.ice.extraMass : 0.001)
      .setCollisionGroups(0),
    body
  );
  const modMassCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.18, 0.12, 0.18)
      .setTranslation(-0.20, 0.28, 0)
      .setMass(Math.max(0.001, nonIceModMass))
      .setCollisionGroups(0),
    body
  );

  // Real physical internal & external Workbench components: each placed block gets its own child mass collider
  // so Rapier3D computes exact composite mass, exact 3D CoM, and true 3x3 rotational inertia tensor!
  if (wbPhys) {
    for (const rp of wbPhys.resolvedParts) {
      const m = Math.max(0.01, rp.rapierMass);
      const col = world.createCollider(
        RAPIER.ColliderDesc.cuboid(rp.wx * 0.5, rp.wy * 0.5, rp.wz * 0.5)
          .setTranslation(rp.x, rp.y, rp.z)
          .setMass(m)
          .setCollisionGroups(0),
        body
      );
      if (rp.type === 'dry_ice') {
        wbDryIceItems.push({ col, initMass: m, meltSec: rp.meltSec || 6.5 });
        wbDryIceInitMassSum += m;
      } else {
        wbStaticMassSum += m;
      }
      if (rp.type === 'damper') {
        wbDampers.push({
          localPos: new THREE.Vector3(rp.x, rp.y, rp.z),
          sliderMass: Math.max(0.05, rp.sliderRapierMass || m * 0.72),
          stroke: rp.stroke || 0.088,
          zRel: -(rp.stroke || 0.088) * 0.85,
          vRel: 0,
          prevUpVel: 0,
          hasPrev: false,
        });
      }
    }
    // Phase 3 Custom Fabricated External Parts: real mass colliders + live 3D meshes mounted on the race car!
    for (const re of wbPhys.resolvedExternals || []) {
      if(re.type==='sheet'){
        const visual=sheetMesh(re,paintMat);
        const cols=mountContacts(world,body,RAPIER,re,visual,pads);
        rootGroup.add(visual);
        linkedParts.push({part:re,mesh:visual,col:cols[0],cols});
        wbStaticMassSum+=re.rapierMass;
        continue;
      }
      const m = Math.max(0.005, re.rapierMass);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.12, 0.06, 0.12)
          .setTranslation(re.x, re.y, re.z)
          .setMass(m)
          .setCollisionGroups(0),
        body
      );
      wbStaticMassSum += m;

      const extMesh = buildExternalPartMesh(re, { showSpringHousing: false, previewOpen: false });
      if (extMesh) {
        mountContacts(world,body,RAPIER,re,extMesh,pads);
        rootGroup.add(extMesh);
        aeroMeshes.set(re,extMesh);
        if (re.type === 'spring_paddle' && extMesh.userData.paddlePivot) {
          wbPaddleVisuals.push({ pivot: extMesh.userData.paddlePivot, side: extMesh.userData.side || 1, ext: re });
        }
      }
    }
  }

  const hasRig=config.workbenchBuild?.links?.length||linkedParts.some(e=>e.part.sheet.action||e.part.sheet.mount);
  const mechanismRig=hasRig?mechanism(config.workbenchBuild,linkedParts,rootGroup):null;
  const bumperDoors=mechanismRig?.actuators.filter(m=>{
    const {a}=m;
    m.bumper=(a.trigger==='front'||a.trigger==='rear')&&a.motion==='swing'&&
      !a.reverse&&Math.abs(m.j.child.part.sheet.n[2])>.55;
    return m.bumper;
  })||[];
  const bumperActions=mechanismRig?.actuators.filter(m=>!m.bumper&&
    (m.a.trigger==='front'||m.a.trigger==='rear'))||[];
  const bank=harvest(config.workbenchBuild?.parts,mechanismRig,!real);
  const events=bank?{}:null;
  let braking=false;
  const bankReadout=bank?.cells.map(({type})=>({type,energy:0,active:false}));
  const senseActions=mechanismRig?.actuators.length?contactSensors(world,body,[mainCol,cabinCol],mechanismRig):null;
  const stroke=mechanismRig?.joints.length&&strokeLimiter(world,body,mechanismRig,RAPIER,pads);
  const deploy=mechanismRig?.actuators.length&&deployment(body,mechanismRig);

  // --- Special Mod Visuals (attached to auto-adapted rootGroup!) ---
  const modVisuals = {};

  // Helper: rounded C-bevel box geometry for machined special mods
  function makeBeveledBox(w, h, d, bev = 0.025) {
    const sh = new THREE.Shape();
    const hw = Math.max(0.01, w * 0.5 - bev);
    const hh = Math.max(0.01, h * 0.5 - bev);
    sh.moveTo(-hw, -hh);
    sh.lineTo(hw, -hh);
    sh.lineTo(hw, hh);
    sh.lineTo(-hw, hh);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.01, d - bev * 2),
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 3,
    });
    geo.translate(0, 0, -(d - bev * 2) * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  // Visible Machined Gold Weight Ingot removed from car body (CoM is now shown on the Top-Down Telemetry UI!)
  const ingot = new THREE.Object3D();
  ingot.visible = false;
  modVisuals.ingot = ingot;

  // Pre-build all 6 Special Mod Visuals (toggled cleanly by .visible so mid-race Pit-Stop Mod Swaps have ZERO GPU allocs!)
  const spoilerGroup = new THREE.Group();
  const pylonGeo = makeBeveledBox(0.14, 0.44, 0.07, 0.012);
  for (const side of [-0.34, 0.34]) {
    const p = new THREE.Mesh(pylonGeo, carbonMat);
    p.position.set(-1.32, 0.52, side);
    p.rotation.z = 0.28;
    spoilerGroup.add(p);
  }
  const wing = new THREE.Mesh(makeBeveledBox(0.36, 0.065, 1.68, 0.018), paintMat);
  wing.position.set(-1.46, 0.76, 0);
  wing.rotation.z = -0.14; // Low leading edge, raised trailing edge.
  wing.castShadow = true;
  spoilerGroup.add(wing);
  rootGroup.add(spoilerGroup);
  modVisuals.spoilerGroup = spoilerGroup;

  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x8be2ff,
    roughness: 0.08,
    metalness: 0.0,
    transmission: 0.65,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
  });
  const iceMesh = new THREE.Mesh(makeBeveledBox(0.72, 0.54, 0.68, 0.06), iceMat);
  iceMesh.position.set(-0.42, 0.86, 0);
  iceMesh.castShadow = true;
  rootGroup.add(iceMesh);
  modVisuals.iceMesh = iceMesh;

  const springMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.72 });
  const pistonGroup = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.46, 24), springMat);
  rod.rotation.z = Math.PI / 2;
  const cap = new THREE.Mesh(makeBeveledBox(0.10, 0.30, 0.52, 0.022), carbonMat);
  cap.position.set(-0.24, 0, 0);
  pistonGroup.add(rod, cap);
  pistonGroup.position.set(-1.74, 0.10, 0);
  rootGroup.add(pistonGroup);
  modVisuals.piston = pistonGroup;

  const soapMat = new THREE.MeshPhysicalMaterial({
    color: 0x5eead4,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  const soapPlate = new THREE.Mesh(makeBeveledBox(2.75, 0.08, 1.36, 0.022), soapMat);
  soapPlate.position.set(0, -0.18, 0);
  rootGroup.add(soapPlate);
  modVisuals.soapPlate = soapPlate;

  const magMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32, metalness: 0.58 });
  const magnetBar = new THREE.Mesh(makeBeveledBox(0.92, 0.10, 0.90, 0.022), magMat);
  magnetBar.position.set(0, -0.19, 0);
  rootGroup.add(magnetBar);
  modVisuals.magnetBar = magnetBar;

  const doorsGroup = new THREE.Group();
  const doorGeo = makeBeveledBox(1.16, 0.34, 0.085, 0.018);
  const trimGeo = makeBeveledBox(1.10, 0.055, 0.095, 0.012);
  const doorPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.54, 0.19, side * 0.72);
    const panel = new THREE.Mesh(doorGeo, paintMat);
    panel.position.set(-0.56, 0, side * 0.02);
    panel.castShadow = true;
    const trim = new THREE.Mesh(trimGeo, carbonMat);
    trim.position.set(-0.56, -0.10, side * 0.03);
    pivot.add(panel, trim);
    doorsGroup.add(pivot);
    doorPivots.push({ pivot, side });
  }
  rootGroup.add(doorsGroup);
  modVisuals.doorsGroup = doorsGroup;
  modVisuals.doorPivots = doorPivots;

  function syncModVisualsVisibility() {
    // 重心不再以实体金色方块出现在车身上，改由俯视重心仪表实时呈现
    if (modVisuals.ingot) modVisuals.ingot.visible = false;
    if (modVisuals.spoilerGroup) modVisuals.spoilerGroup.visible = hasMod('spoiler');
    if (modVisuals.iceMesh) {
      modVisuals.iceMesh.visible = hasMod('ice');
      if (hasMod('ice')) modVisuals.iceMesh.scale.set(1, 1, 1);
    }
    if (modVisuals.piston) {
      modVisuals.piston.visible = hasMod('spring');
      modVisuals.piston.position.x = -1.74;
    }
    if(facet){
      const floor=-wheelSpec.radius-wheelSpec.restLen*.65;
      soapPlate.position.y=floor+.06;
      magnetBar.position.y=floor+.07;
    }
    if (modVisuals.soapPlate) modVisuals.soapPlate.visible = hasMod('soap');
    if (modVisuals.magnetBar) modVisuals.magnetBar.visible = hasMod('magnet');
    if (modVisuals.doorsGroup) modVisuals.doorsGroup.visible = false;
  }
  syncModVisualsVisibility();
  // The tunnel opens the same doors that deploy on track.
  const tunnelDoors=[];
  if (options.windTunnel) {
    ingot.visible = doorsGroup.visible = false;
    if(hasMod('doors'))tunnelDoors.push({name:'弹射超车门',angle:1.18,set(value){
      doorsGroup.visible=value>0;
      for(const {pivot,side} of doorPivots)pivot.rotation.y=side*value*1.18;
    }});
    if(!actionDoor)for(const {pivot,side,ext} of wbPaddleVisuals){
      const angle=(ext.angleDeg||32)*Math.PI/180;
      tunnelDoors.push({name:side>0?'右弹簧门':'左弹簧门',angle,set(value){pivot.rotation.y=side*(.05+value*angle)}});
    }
  }

  let updateDraft = options.enableDraft ? createDraftFlow(rootGroup, profile, options.carIdx) : null;
  let draftStrength = 0;
  let trackEnd = 0, travelEnd = 1;

  // Soft Underbody Contact AO Shadow (1 lightweight quad per car -> instant planted weight on desktop & mobile!)
  const contactShadowGeo = new THREE.PlaneGeometry(profile.length * 1.12, profile.width * 1.24);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.renderOrder = 2;
  scene.add(contactShadowMesh);
  let smoothShadowOpacity = 0.76;

  // Gundam Unicorn NT-D Awakened Psycho-Frame Side Wings (unfold from scraping side on wall rub!)
  const unicornWings = attachUnicornWallWings(rootGroup);

  scene.add(rootGroup);

  // --- 4 Perfectly Round 48-Segment Slammed Wheels (auto-positioned inside real body width by extractCarPhysicsProfile!) ---
  // Keep the tool sockets and the tyre geometry on the same dimensions.
  function wheelSize(i, id) {
    const spec = WHEELS[id] || wheelSpec;
    if (facet) return { radius: facet.radii[i] || 0.29, half: facet.widths[i] / 2 };
    return isF40
      ? { radius: Math.min(0.27, spec.radius * 1.10 + 0.079), half: Math.min(0.13, spec.width * 0.9) }
      : { radius: spec.radius, half: spec.width / 2 };
  }

  const wheelMeshes = [];

  let wheelVisualLift = 0;
  if (facet) {
    for (const wheel of facet.wheels) {
      scene.add(wheel);
      wheelMeshes.push(wheel);
    }
  } else {
    // 磨砂哑光轮胎（F40 采用纯正深黑雕塑感材质 + 两段式内凹深碟轮毂，零灰色发白、零杂乱辐条）
    const tireMat = new THREE.MeshStandardMaterial({
      color: isF40 ? 0x050608 : 0x202328,
      roughness: isF40 ? 0.58 : 0.94,
      metalness: isF40 ? 0.14 : 0.0,
      envMapIntensity: isF40 ? 0.28 : 0.12,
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
    // F40: keep the wider H tyre inside the 0.285 m front arch.
    // + 2-stage deep-dish concave monoblock wheel profile: outer tire sidewall -> stepped inward lip -> diagonal concave dish cone!
    const { radius: r, half: hw } = wheelSize(0, initialWheel);
    wheelVisualLift = r - wheelSpec.radius;

    const cBev = Math.min(0.055, hw * 0.35);
    const stepIn = Math.min(0.042, hw * 0.42);
    const dishDepth = Math.min(0.095, hw * 0.86);
    const tireProfile = isF40
      ? [
          // Left face (-hw): deep center hub -> diagonal concave dish -> stepped inner lip -> outer tire sidewall
          new THREE.Vector2(0.001,     -hw + dishDepth),
          new THREE.Vector2(r * 0.16,  -hw + dishDepth),
          new THREE.Vector2(r * 0.64,  -hw + stepIn),
          new THREE.Vector2(r * 0.69,  -hw + stepIn),
          new THREE.Vector2(r * 0.70,  -hw),
          new THREE.Vector2(r - cBev,  -hw),
          new THREE.Vector2(r - cBev * 0.3, -hw + cBev * 0.25),
          new THREE.Vector2(r, -hw + cBev),
          // Tire tread across width
          new THREE.Vector2(r,  hw - cBev),
          new THREE.Vector2(r - cBev * 0.3,  hw - cBev * 0.25),
          new THREE.Vector2(r - cBev,  hw),
          // Right face (+hw): outer tire sidewall -> stepped inner lip -> diagonal concave dish -> deep center hub
          new THREE.Vector2(r * 0.70,   hw),
          new THREE.Vector2(r * 0.69,   hw - stepIn),
          new THREE.Vector2(r * 0.64,   hw - stepIn),
          new THREE.Vector2(r * 0.16,   hw - dishDepth),
          new THREE.Vector2(0.001,      hw - dishDepth),
        ]
      : [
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

      if (!isF40) {
        const rimGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.62, wheelSpec.radius * 0.62, wheelSpec.width + 0.012, 48);
        rimGeo.rotateX(Math.PI / 2);
        wGroup.add(new THREE.Mesh(rimGeo, rimMat));

        const hubGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.22, wheelSpec.radius * 0.22, wheelSpec.width + 0.022, 24);
        hubGeo.rotateX(Math.PI / 2);
        wGroup.add(new THREE.Mesh(hubGeo, hubMat));
      }

      scene.add(wGroup);
      wheelMeshes.push(wGroup);
    }
  }

  // A sidewall marking travels with each wheel, including the spare on the
  // pit spindle. Per-car materials keep simultaneous swaps independent.
  const inks = new Map();
  function bandMaterial(id) {
    if (!inks.has(id)) inks.set(id, new THREE.MeshBasicMaterial({
      color: compounds[id].color, toneMapped: false, side: THREE.DoubleSide,
    }));
    return inks.get(id);
  }
  const bands = wheelMeshes.map((wheel,i) => {
    const { radius, half } = wheelSize(i, initialWheel);
    const side = Math.sign(wheelAnchors[i].z);
    const baked = facet && !facet.radii[i];
    const outer = facet ? 0.90 : 0.79;
    const band = new THREE.Mesh(new THREE.RingGeometry(outer-0.062, outer, 64),bandMaterial(initialWheel));
    band.name = 'CompoundBand';
    band.scale.setScalar(radius);
    band.position.z = side * ((facet ? facet.bandOffsets[i] : half)+0.003);
    if (baked) {
      // There is no measured sidewall on a merged import. A generic ring
      // would float beside the body or cross its wheel arches.
      band.visible = false;
      band.position.add(wheelAnchors[i]);
      band.position.y = radius;
      facet.body.add(band);
    } else wheel.add(band);
    return band;
  });

  const wheelState = [
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
  ];
  let wheelSpin = 0;
  const baseSizes = wheelMeshes.map((_, i) => wheelSize(i, initialWheel));
  let mountedSizes = baseSizes;
  // Imports are authored on the floor. The chassis origin is above it.
  // Use the same settled pose in the display and in the pressure grid.
  function settleImport(model, wheels, floor) {
    model.position.y=floor;
    for(let i=0;i<wheels.length;i++){
      if(!facet.radii[i])continue;
      const craft=wbPhys?.wheelCraft[i];
      const wheel=wheels[i];
      wheel.position.copy(wheelAnchors[i]);
      wheel.position.y+=floor+facet.radii[i]*(craft?.diameterScale??1);
      fitWheel(i,craft,new THREE.Quaternion(),0,wheel);
    }
  }
  // Reuse the settled wheel pose in the tunnel and geometry projection.
  const wheelIdentity=new THREE.Quaternion();
  let belt;
  function settleWheel(mesh,i){
    const craft=wbPhys?.wheelCraft[i];
    mesh.position.copy(wheelAnchors[i]);
    mesh.position.y=belt+mountedSizes[i].radius*(craft?.diameterScale??1)+(craft?.liftUnits||0);
    fitWheel(i,craft,wheelIdentity,0,mesh);
  }
  function buildProjection(draw,align){
    belt=-(wheelSpec.radius+wheelSpec.restLen*.65);
    if(!facet)belt+=wheelAnchors[0].y-(wbPhys?.wheelCraft[0].liftUnits||0);
    align(belt);
    if(shellRemoved||skins){
      const shell=skins?skins.shell():cut.keep.clone();
      shell.add(interior.clone());
      if(facet)shell.position.y=belt;
      draw(shell);
      for(let i=0;i<4;i++){
        const wheel=wheelMeshes[i].clone();
        settleWheel(wheel,i);
        draw(wheel);
      }
    }else if(facet){
      const model=options.facetCar.instantiate();
      settleImport(model.body,model.wheels,belt);
      draw(model.body);
      for(const wheel of model.wheels)draw(wheel);
    }else{
      for(const piece of shellParts)draw(piece);
      for(let i=0;i<4;i++){
        const mesh=wheelMeshes[i].clone();
        settleWheel(mesh,i);
        draw(mesh);
      }
    }
    for(const part of [spoilerGroup,soapPlate,magnetBar])if(part.visible)draw(part);
    return belt;
  }
  const projection=makeAero({
    build:buildProjection,rig:mechanismRig,doors:doorsGroup,paddles:wbPaddleVisuals,ice:iceMesh,piston:pistonGroup,
    panels:[...linkedParts,...Array.from(aeroMeshes,([part,mesh])=>({part,mesh}))]
  });
  projection.read();
  const aero={};
  function measureAero(v,groundFactor=1,pressureFactor=1,airspeed=Math.abs(v)) {
    const data=projection.read(),sign=v<0?-1:1,i=sign<0?1+STRIDE:1;
    const pressure=.6125*(real?scale.airRatio:1);
    const k=pressure*data[i],q=pressure*v*v*pressureFactor;
    const com=body.localCom();
    aero.area=data[0]*(real?scale.areaRatio:1);aero.cd=data[i]/Math.max(.00001,data[0]);aero.dragK=k;
    aero.x=data[i+1];aero.y=data[i+2]-belt;aero.z=data[i+3]-profile.centerZ;
    aero.drag=k*airspeed*airspeed*pressureFactor;
    const drag=sign*q*data[i];
    aero.yaw=-(data[i+3]-com.z)*drag;
    aero.down=(data[i+4]+groundFactor*data[i+7])*q;
    aero.pitch=(data[i+5]+groundFactor*data[i+8])*q-com.x*aero.down-(data[i+2]-com.y)*drag;
    aero.roll=(data[i+6]+groundFactor*data[i+9])*q-com.z*aero.down;
    aero.front=(aero.pitch+(com.x-wheelAnchors[2].x)*aero.down)/(wheelAnchors[0].x-wheelAnchors[2].x);
    aero.rear=aero.down-aero.front;
    return aero;
  }
  // Local X is forward. Positive toe points inward and positive camber
  // tilts the top outward. Roll is last so neither setting spins with the rim.
  function fitWheel(i, craft, rotation, spin=0, wheel=wheelMeshes[i]) {
    const side=i%2 ? 1 : -1;
    const base=baseSizes[i], size=mountedSizes[i];
    const diameter=craft?.diameterScale ?? 1;
    const radial=size.radius/base.radius*diameter;
    wheel.scale.set(radial,radial,size.half/base.half*(craft?.treadWidth ?? 1));
    wheel.quaternion.copy(rotation);
    if(craft) {
      wheel.rotateY(side*craft.toeRad);
      wheel.rotateX(side*craft.camberRad);
    }
    wheel.rotateZ(-spin * wheelSpec.radius/(size.radius*diameter));
  }

  // Sub-frame interpolation + AAA visual anti-jitter decoupling state (works for player car AND all opponent cars!)
  const prevPos = startPos.clone();
  const prevQuat = startQuat.clone();
  const currPos = startPos.clone();
  const currQuat = startQuat.clone();
  const interpPos = startPos.clone();
  const interpQuat = startQuat.clone();
  const visualPos = startPos.clone();
  const visualQuat = startQuat.clone();
  const visErr = new THREE.Vector3();

  function capturePrevPose() {
    // 严格串联上一物理步的 currPos -> prevPos，保证跨步亚帧插值 100% 连续无断层！
    prevPos.copy(currPos);
    prevQuat.copy(currQuat);
  }

  let doorTimer = 0;       // 0..0.55s 弹射超车门展开/收回动画与变道计时器
  let doorCooldown = 0;    // 冷却计时器
  let queuedDoor=null,doorPower=1,doorAssist=0;
  let doorOvertakeDir = 1; // +1 向右变道 / -1 向左变道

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
  // Zero-allocation scratch pools for 120Hz physics hot loop (prevents mobile GC / OOM freeze on long races!)
  const comVec = new THREE.Vector3();
  const relW = new THREE.Vector3();
  const relCenter = new THREE.Vector3();
  const cWorld = new THREE.Vector3();
  const rollerAxis = new THREE.Vector3();
  const cRel = new THREE.Vector3();
  const cForcePt = new THREE.Vector3();
  const tmpCross = new THREE.Vector3();
  const sWorld = new THREE.Vector3();
  const relS = new THREE.Vector3();
  const rSkid = new THREE.Vector3();
  const toLead = new THREE.Vector3();
  const maxPenNormal = new THREE.Vector3();
  const maxSkidUp = new THREE.Vector3();
  const _tmpVecA = new THREE.Vector3();
  const _tmpVecB = new THREE.Vector3();
  const _tmpVecC = new THREE.Vector3();
  const makeScratchFrame = () => ({
    s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
    T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
  });
  const _wheelFr = makeScratchFrame();
  const _cornerFr = makeScratchFrame();
  const _skidFr = makeScratchFrame();
  const railResponse = panelRail(linkedParts,mechanismRig,body,_cornerFr);
  const undertray = makeUndertray(null,mechanismRig,_skidFr,pads);
  const collectTips=pads.length?railTips(pads):null;
  const contactPool = Array.from({ length: Math.max(16, cornerOffsets.length+4*pads.length) }, () => ({
    rHoriz: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    up: new THREE.Vector3(),
    rCrossN: 0,
    pen: 0,
    mEff: 0,
  }));
  const _telOut = {
    groundedCount: 0, isFlipped: false, rubbingWall: 0, draftFactor: 0,
    iceRemain: 1, magnetActive: false, doorActive: false, boostActive: false, speedKmh: 0,
    tireWear: 1.0, pitState: 'none', pitRequested: false, pitStopRemain: 0,
    pos: new THREE.Vector3(), quat: new THREE.Quaternion(),
    fwd: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(),
  };
  const _reusableRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  // Pre-computed exact base mass in pure JS (eliminates 600+/sec WASM body.mass() calls that trigger iOS Safari WebKit unreachable traps!)
  let staticBodyMass = 3.6 - skinLoss - (shellRemoved?removedMass:0) + wheelMassDelta + 0.8 + wbStaticMassSum + (wbHasMassParts ? 0.001 : Math.max(0.001, curWeightMass)) + Math.max(0.001, nonIceModMass);
  let cachedTotalMass = staticBodyMass + wbDryIceInitMassSum + (hasMod('ice') ? MODS.ice.extraMass : 0.001);

  const originalCorners=cornerOffsets.slice(),originalSkids=skidPts.slice();
  function setShellState(removed){
    shellRemoved=removed;
    cutSource.meshes.forEach(mesh=>mesh.visible=!removed);
    cut.keep.visible=removed;
    interior.visible=removed;
    cornerOffsets.splice(0,cornerOffsets.length,...(removed?trimmedProfile.cornerOffsets:originalCorners));
    skidPts.splice(0,skidPts.length,...(removed?trimmedProfile.skidPts:originalSkids));
  }
  if(shellRemoved)setShellState(true);

  function updateSkin(){
    const current=skins.loss,delta=skinLoss-current;
    skinLoss=current;cachedTotalMass+=delta;staticBodyMass+=delta;interior.visible=current>0;
    const prof=current?skinProfile():profile;
    cornerOffsets.splice(0,cornerOffsets.length,...(current?prof.cornerOffsets:originalCorners));
    skidPts.splice(0,skidPts.length,...(current?prof.skidPts:originalSkids));
    for(const [collider,spec,mass] of [[mainCol,prof.mainColSpec,3.6+wheelMassDelta-current],[cabinCol,prof.cabinColSpec,.8]]){
      collider.setShape(new RAPIER.RoundCuboid(spec.hx,spec.hy,spec.hz,spec.r));
      collider.setTranslationWrtParent({x:spec.x,y:spec.y,z:spec.z});collider.setMass(mass);
    }
    projection.reset();
  }
  if(skinLoss)updateSkin();
  function updateShellPhysics(){
    const spec=shellRemoved?trimmedProfile.mainColSpec:mainColSpec;
    mainCol.setShape(new RAPIER.RoundCuboid(spec.hx,spec.hy,spec.hz,spec.r));
    mainCol.setTranslationWrtParent({x:spec.x,y:spec.y,z:spec.z});
    mainCol.setMass(3.6+wheelMassDelta-skinLoss-(shellRemoved?removedMass:0));
    const cabin=shellRemoved?trimmedProfile.cabinColSpec:cabinColSpec;
    cabinCol.setShape(new RAPIER.RoundCuboid(cabin.hx,cabin.hy,cabin.hz,cabin.r));
    cabinCol.setTranslationWrtParent({x:cabin.x,y:cabin.y,z:cabin.z});
    cabinCol.setMass(.8);
    const change=shellRemoved?-removedMass:removedMass;
    staticBodyMass+=change;
    cachedTotalMass+=change;
    projection.reset();
  }

  function releaseShell(remote=false){
    if(!cut || shellRemoved)return;
    setShellState(true);
    if(remote)return;
    physicallyReleased=true;
    updateShellPhysics();
    if(!debrisBody)return;
    debrisRotation.copy(body.rotation());
    debrisOffset.copy(debrisCenter).applyQuaternion(debrisRotation).add(body.translation());
    debrisBody.setEnabled(true);
    debrisCollider.setCollisionGroups(0);
    debrisBody.setTranslation(debrisOffset,true);
    debrisBody.setRotation(debrisRotation,true);
    // Separate the released panel from the body before it meets the track.
    const outward=cut.direction.clone().applyQuaternion(debrisRotation);
    const spin=new THREE.Vector3().copy(body.angvel());
    const lever=debrisOffset.clone().sub(body.worldCom());
    const velocity=spin.clone().cross(lever).add(body.linvel()).addScaledVector(outward,2.8);
    velocity.add(new THREE.Vector3(0,1.8,0).applyQuaternion(debrisRotation));
    debrisBody.setLinvel(velocity,true);
    debrisBody.setAngvel(spin.add(new THREE.Vector3(1.2,1.7,-3.2).applyQuaternion(debrisRotation)),true);
    debrisAge=0;
    scene.add(cut.piece);
    cut.piece.visible=true;
  }

  // Rails are analytic, separate from the Rapier deck. Track the loose
  // shell on its own spline segment, even after the car has left the bend.
  function stepFragment(dt,spline,halfWidth,railHeight){
    if(debrisBody.isSleeping()||!debrisBody.isEnabled())return;
    if(debrisAge<.075&&debrisAge+dt>=.075)debrisCollider.setCollisionGroups(0xffffffff);
    debrisAge+=dt;
    if(!spline)return;
    const pos=debrisOffset.copy(debrisBody.translation());
    const q=debrisRotation.copy(debrisBody.rotation()).invert();
    const support=axis=>{
      const n=axis.clone().applyQuaternion(q);
      return Math.abs(n.x)*debrisHalf.x+Math.abs(n.y)*debrisHalf.y+Math.abs(n.z)*debrisHalf.z;
    };
    const floor=spline.minY-6+support(new THREE.Vector3(0,1,0));
    if(pos.y<floor){
      pos.y=floor;
      debrisBody.setTranslation(pos,true);
      debrisBody.sleep();
      return;
    }
    debrisS=spline.findNearestS(pos,debrisS);
    const frame=spline.sampleInto?spline.sampleInto(debrisS,_skidFr):spline.sample(debrisS);
    if(frame.isGap)return;
    const delta=pos.clone().sub(frame.pos);
    const height=delta.dot(frame.U),lat=delta.dot(frame.R);
    if(height<-.4||height>railHeight+support(frame.U))return;
    const penetration=Math.abs(lat)+support(frame.R)-halfWidth*(frame.widthMult||1);
    if(penetration<=0||penetration>1.3)return;
    const normal=frame.R.clone().multiplyScalar(Math.sign(lat));
    const vel=new THREE.Vector3().copy(debrisBody.linvel());
    debrisBody.setTranslation(pos.addScaledVector(normal,-penetration),true);
    if(vel.dot(normal)>0)debrisBody.setLinvel(vel.addScaledVector(normal,-1.22*vel.dot(normal)),true);
  }

  function restoreShell(){
    if(!cut||cutPlan.mode!=='release'||!shellRemoved)return;
    setShellState(false);
    if(physicallyReleased)updateShellPhysics();
    physicallyReleased=false;
    cut.piece.visible=false;
    rootGroup.add(cut.piece);
    cut.piece.position.set(0,0,0);
    cut.piece.quaternion.identity();
    debrisBody?.setEnabled(false);
    debrisCollider?.setCollisionGroups(0);
  }

  // Next pit-stop live re-tuning & tire/mod-swap config (tire compound swap = 0s extra; weight/CoM/mods = +1.0s)
  let nextPitSetup = null;
  let pitSwapJustDone = null; // null | 'tire' | 'setup'

  const installedCom = {comX:config.comX,comY:config.comY,comZ:config.comZ};
  let servicePlan = null;
  function installedSetup(){
    return {...installedCom,weightMass:curWeightMass,mods:activeMods.slice(),wheel:curWheelId};
  }
  function planService(setup = nextPitSetup){
    const changes=[], patch={};
    if(setup?.enabled){
      if(setup.wheel && WHEELS[setup.wheel]) patch.wheel=setup.wheel;
      if(Number.isFinite(setup.weightMass) && Math.abs(setup.weightMass-curWeightMass)>1e-3){
        changes.push('配重');patch.weightMass=setup.weightMass;
      }
      for(const key of Object.keys(installedCom)){
        if(Number.isFinite(setup[key]) && Math.abs(setup[key]-installedCom[key])>1e-3){
          if(!changes.includes('重心')) changes.push('重心');
          patch[key]=setup[key];
        }
      }
      if(Array.isArray(setup.mods)){
        const mods=compatibleMods(setup.mods);
        if([...mods].sort().join()!==[...activeMods].sort().join()){
          changes.push('改装件');patch.mods=mods;
        }
      }
    }
    return {setup,patch,changes,extra:changes.length?1:0};
  }

  function applyLiveSetup(setup, curRaceTime, springRefObj) {
    if (!setup) return;
    if (setup.weightMass !== undefined) curWeightMass = setup.weightMass;
    if (setup.comX !== undefined) curComX = setup.comX;
    if (setup.comY !== undefined) curComY = setup.comY;
    if (setup.comZ !== undefined) curComZ = setup.comZ;
    if (setup.wheel && WHEELS[setup.wheel]) {
      wheelSpec = WHEELS[setup.wheel];
      curWheelId = wheelSpec.id;
      mountedSizes = wheelMeshes.map((_, i) => wheelSize(i, curWheelId));
      for (const band of bands) band.material = bandMaterial(curWheelId);
      compoundWearRate = curWheelId === 'ceramic' ? 1.35 : curWheelId === 'monster' ? 0.65 : 1.0;
      if (!facet) {
        const base = wheelSize(0, initialWheel);
        const { radius, half } = wheelSize(0, curWheelId);
        wheelVisualLift = radius - wheelSpec.radius;
        wheelMeshes.forEach(mesh => mesh.scale.set(radius / base.radius, radius / base.radius, half / base.half));
      }
    }
    if (Array.isArray(setup.mods)) {
      activeMods = compatibleMods(setup.mods);
      nonIceModMass = activeMods.reduce((acc, id) => acc + (id === 'ice' ? 0 : (MODS[id].extraMass || 0)), 0);
      isSoap = hasMod('soap');
      chassisFriction = isSoap ? 0.001 : 0.008;
      const newRoofFric = isSoap ? 0.003 : 0.42;
      try {
        mainCol.setFriction(chassisFriction);
        cabinCol.setFriction(newRoofFric);
      } catch {}
    }
    try {
      if (!wbHasMassParts) {
        weightCol.setTranslationWrtParent({ x: curComX, y: curComY, z: curComZ });
        weightCol.setMass(Math.max(0.001, curWeightMass));
      }
      modMassCol.setMass(Math.max(0.001, nonIceModMass));
      iceCol.setMass(hasMod('ice') ? MODS.ice.extraMass : 0.001);
    } catch {}
    staticBodyMass = 3.6 - skinLoss - (shellRemoved?removedMass:0) + wheelMassDelta + 0.8 + wbStaticMassSum + (wbHasMassParts ? 0.001 : Math.max(0.001, curWeightMass)) + Math.max(0.001, nonIceModMass);
    cachedTotalMass = staticBodyMass + wbDryIceInitMassSum + (hasMod('ice') ? MODS.ice.extraMass : 0.001);
    iceOriginTime = curRaceTime || 0;
    springOriginTime = curRaceTime || 0;
    if (springRefObj && hasMod('spring')) springRefObj.fired = false;
    syncModVisualsVisibility();
    projection.reset();
  }

  // F1 Tire Wear & 2-Lane Multi-Box Pit Lane State Machine
  const carIdx = options.carIdx !== undefined ? options.carIdx : 0;
  let tireWear = 1.0;        // 1.0 = 100% fresh tires, 0.0 = completely worn
  let pitRequested = false;  // toggled by BOX button for this car
  let pitState = 'none';     // 'none' | 'entering' | 'in_pit' | 'pulling_in' | 'stopping' | 'pulling_out' | 'exiting'
  let pitStopDuration = 0;
  let pitStopTimer = 0;      // countdown while serviced in Pit Box
  let pitPhaseTimer = 0;     // safety watchdog so a car can NEVER hang in any pit phase!
  let pitHoldTimer = 0;      // F1 Safe Release lollipop hold timer (max 0.40s so it never stalls!)
  let cleanAirTime = 0; // tyre cooling only
  // 刀锋轮(ceramic)=软胎高耐磨消耗(1.35x)，大脚轮(monster)=硬胎超耐用(0.65x)，标准胎=中性(1.0x)
  let compoundWearRate = config.wheel === 'ceramic' ? 1.35 : config.wheel === 'monster' ? 0.65 : 1.0;

  function syncPose(alpha = 1.0, dt = 1 / 60) {
    mechanismRig?.draw();
    interpPos.lerpVectors(prevPos, currPos, alpha);
    interpQuat.slerpQuaternions(prevQuat, currQuat, alpha);

    // 视觉车身防抖解耦（3A 多人赛车标准方案）：
    // - 沿真实运动速度方向 velDir（而非车头朝向 fwdW！）100% 零滞后直锁：
    //   无论正开、侧滑漂移还是 90° 横着高速疾驰，都绝不会产生速度方向滞后而反复触发 2m 瞬移回弹抽搐！
    // - 仅对垂直于运动方向的高频微抽与姿态微振做极速滤波（~40ms）
    const smLat = 1 - Math.exp(-22.0 * dt);
    const smRot = 1 - Math.exp(-18.0 * dt);

    fwdW.subVectors(currPos, prevPos);
    if (fwdW.lengthSq() > 1e-6) {
      fwdW.normalize();
    } else {
      fwdW.set(1, 0, 0).applyQuaternion(interpQuat);
    }
    visErr.subVectors(interpPos, visualPos);
    if (visErr.lengthSq() > 4.0) {
      visualPos.copy(interpPos);
      visualQuat.copy(interpQuat);
    } else {
      const velErr = visErr.dot(fwdW);
      visualPos.addScaledVector(fwdW, velErr);
      visErr.addScaledVector(fwdW, -velErr);
      visualPos.addScaledVector(visErr, smLat);
      visualQuat.slerp(interpQuat, smRot);
    }

    rootGroup.position.copy(visualPos);
    rootGroup.quaternion.copy(visualQuat);
    skins?.sync();
    if(debrisBody&&cut.piece.visible){
      cut.piece.quaternion.copy(debrisBody.rotation());
      cut.piece.position.copy(debrisCenter).applyQuaternion(cut.piece.quaternion).negate().add(debrisBody.translation());
    }
    updateDraft?.(dt, draftStrength, _telOut.speedKmh, travelEnd);

    upW.set(0, 1, 0).applyQuaternion(visualQuat);

    for (let i = 0; i < 4; i++) {
      wheelState[i].smoothDist += (wheelState[i].dist - wheelState[i].smoothDist) * 0.45;
      anchorW.copy(wheelAnchors[i]).applyQuaternion(visualQuat).add(visualPos);
      const lift = facet ? facet.radii[i] - wheelSpec.radius : wheelVisualLift;
      wheelMeshes[i].position.copy(anchorW).addScaledVector(upW, -wheelState[i].smoothDist + lift);
      const craft=wbPhys?.wheelCraft[i];
      if(craft) wheelMeshes[i].position.addScaledVector(upW,lift*(craft.diameterScale-1));
      fitWheel(i,craft,visualQuat,wheelSpin);
    }

    // Update soft underbody contact AO shadow right beneath the tires (fades smoothly when airborne!)
    const gCnt = _telOut.groundedCount || 0;
    const targetShOp = gCnt >= 2 ? 0.78 : gCnt === 1 ? 0.44 : 0.08;
    smoothShadowOpacity += (targetShOp - smoothShadowOpacity) * Math.min(1, dt * 14.0);
    contactShadowMat.opacity = smoothShadowOpacity;
    const avgDrop = (wheelState[0].smoothDist + wheelState[1].smoothDist + wheelState[2].smoothDist + wheelState[3].smoothDist) * 0.25;
    if (facet) facet.body.position.y = -wheelSpec.radius - (facet.radii[0] ? wheelSpec.restLen * 0.65 : avgDrop);
    const shadowOffset = Math.max(0.12, avgDrop + wheelSpec.radius - 0.19);
    contactShadowMesh.position.copy(visualPos).addScaledVector(upW, -shadowOffset);
    contactShadowMesh.quaternion.copy(visualQuat);

    // Update Gundam Unicorn Psycho-Frame Side Wing deploy & flowing circuit energy!
    unicornWings.update(dt, _telOut.rubbingWall || 0, _telOut.speedKmh || 0, _telOut.wallPressNorm || 0);
  }

  // --- Client-Side Smooth Remote Interpolation (Paddock Link Multiplayer) ---
  let remoteHasTarget = false;
  const remoteTargetPos = new THREE.Vector3();
  const remoteTargetQuat = new THREE.Quaternion();
  const remoteVel = new THREE.Vector3();
  let remotePredAge = 0;

  function applyRemoteSnapshot(s) {
    if (!s || !Array.isArray(s.p) || !Array.isArray(s.q)) return;
    mechanismRig?.receive(s.joints);
    remoteTargetPos.set(s.p[0], s.p[1], s.p[2]);
    remoteTargetQuat.set(s.q[0], s.q[1], s.q[2], s.q[3]).normalize();
    if (Array.isArray(s.v)) remoteVel.set(s.v[0], s.v[1], s.v[2]);
    else remoteVel.set(0, 0, 0);
    remotePredAge = 0;

    if (!remoteHasTarget) {
      remoteHasTarget = true;
      visualPos.copy(remoteTargetPos);
      visualQuat.copy(remoteTargetQuat);
      prevPos.copy(remoteTargetPos);
      currPos.copy(remoteTargetPos);
      prevQuat.copy(remoteTargetQuat);
      currQuat.copy(remoteTargetQuat);
    }

    if(skins?.remote(s.skin))updateSkin();
    if(s.cut===true)releaseShell(true);
    else if(shellRemoved&&cutPlan?.mode==='release')restoreShell();
    if(cut&&s.fragment?.length===7&&s.fragment.every(Number.isFinite)){
      if(!cut.piece.visible)scene.add(cut.piece);
      cut.piece.visible=true;
      cut.piece.position.fromArray(s.fragment);
      cut.piece.quaternion.fromArray(s.fragment,3).normalize();
    }
    if (typeof s.w === 'number') tireWear = s.w;
    if (typeof s.ps === 'string') pitState = s.ps;
    if (typeof s.pr === 'boolean') pitRequested = s.pr;
    if (typeof s.pd === 'number') pitStopDuration = s.pd;
    if (typeof s.pt === 'number') pitStopTimer = s.pt;
    if (typeof s.df === 'number') draftStrength = s.df;
    if (typeof s.ca === 'number') cleanAirTime = s.ca;
    if (s.wh && s.wh !== curWheelId && WHEELS[s.wh]) {
      applyLiveSetup({ wheel: s.wh }, 0, null);
    }

    _telOut.speedKmh = typeof s.spd === 'number' ? s.spd : remoteVel.length() * 3.6;
    _telOut.groundedCount = typeof s.gc === 'number' ? s.gc : 4;
    _telOut.tireWear = tireWear;
    _telOut.pitState = pitState;
    _telOut.pitRequested = pitRequested;
    _telOut.pitStopRemain = Math.max(0, pitStopTimer);
    _telOut.draftFactor = draftStrength;
    _telOut.cleanAirTime = cleanAirTime;
    _telOut.comX = curComX;
    _telOut.comY = curComY;
    _telOut.comZ = curComZ;
  }

  function syncRemotePose(dt = 1 / 60) {
    if (!remoteHasTarget) return _telOut;
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    // Gently extrapolate up to 80ms between 30Hz snapshots so 60/120Hz motion stays razor-smooth
    if (remotePredAge < 0.08 && remoteVel.lengthSq() > 0.01) {
      const predStep = Math.min(stepDt, 0.08 - remotePredAge);
      remoteTargetPos.addScaledVector(remoteVel, predStep);
      remotePredAge += predStep;
    }

    const distSq = visualPos.distanceToSquared(remoteTargetPos);
    if (distSq > 144) {
      visualPos.copy(remoteTargetPos);
      visualQuat.copy(remoteTargetQuat);
    } else {
      const smPos = 1 - Math.exp(-22.0 * stepDt);
      const smRot = 1 - Math.exp(-20.0 * stepDt);
      visualPos.lerp(remoteTargetPos, smPos);
      visualQuat.slerp(remoteTargetQuat, smRot);
    }

    mechanismRig?.draw();
    rootGroup.position.copy(visualPos);
    rootGroup.quaternion.copy(visualQuat);


    fwdW.set(1, 0, 0).applyQuaternion(visualQuat);
    upW.set(0, 1, 0).applyQuaternion(visualQuat);
    rightW.set(0, 0, 1).applyQuaternion(visualQuat);

    const remoteAlong = remoteVel.dot(fwdW);
    if (Math.abs(remoteAlong) > .5) travelEnd = Math.sign(remoteAlong);
    updateDraft?.(stepDt, draftStrength, _telOut.speedKmh, travelEnd);
    const spdMs = travelEnd * (_telOut.speedKmh || 0) / 3.6;
    wheelSpin += (spdMs / Math.max(0.15, wheelSpec.radius)) * stepDt;
    const targetDrop = (_telOut.groundedCount || 0) >= 2 ? wheelSpec.restLen * 0.65 : wheelSpec.restLen;

    for (let i = 0; i < 4; i++) {
      wheelState[i].dist = targetDrop;
      wheelState[i].smoothDist += (targetDrop - wheelState[i].smoothDist) * 0.35;
      anchorW.copy(wheelAnchors[i]).applyQuaternion(visualQuat).add(visualPos);
      const lift = facet ? facet.radii[i] - wheelSpec.radius : wheelVisualLift;
      wheelMeshes[i].position.copy(anchorW).addScaledVector(upW, -wheelState[i].smoothDist + lift);
      const craft=wbPhys?.wheelCraft[i];
      if(craft) wheelMeshes[i].position.addScaledVector(upW,lift*(craft.diameterScale-1));
      fitWheel(i,craft,visualQuat,wheelSpin);
    }

    const gCnt = _telOut.groundedCount || 0;
    const targetShOp = gCnt >= 2 ? 0.78 : gCnt === 1 ? 0.44 : 0.08;
    smoothShadowOpacity += (targetShOp - smoothShadowOpacity) * Math.min(1, stepDt * 14.0);
    contactShadowMat.opacity = smoothShadowOpacity;
    const avgDrop = (wheelState[0].smoothDist + wheelState[1].smoothDist + wheelState[2].smoothDist + wheelState[3].smoothDist) * 0.25;
    if (facet) facet.body.position.y = -wheelSpec.radius - (facet.radii[0] ? wheelSpec.restLen * 0.65 : avgDrop);
    const shadowOffset = Math.max(0.12, avgDrop + wheelSpec.radius - 0.19);
    contactShadowMesh.position.copy(visualPos).addScaledVector(upW, -shadowOffset);
    contactShadowMesh.quaternion.copy(visualQuat);

    _telOut.pos.copy(visualPos);
    _telOut.quat.copy(visualQuat);
    _telOut.fwd.copy(fwdW);
    _telOut.up.copy(upW);
    _telOut.right.copy(rightW);
    return _telOut;
  }

  /**
   * 4-Wheel Independent Raycast Suspension + Aerodynamics + AAA Smooth Analytical Wall-Slide
   */
  function applyForces(dt, raceTime, springFiredRef, trackFrame, trackHalfWidth, trackRailH, trackSpline, motion, otherList, isFinished) {
    if(events)events.spring=events.damper=events.guide_roller=false;
    const pitBeforeStep=pitState;
    const effTrackHW = trackHalfWidth ? trackHalfWidth * (trackFrame?.widthMult || 1.0) : 0;
    // CRITICAL in Rapier3D: addForce / addForceAtPoint persist across steps unless reset each tick!
    body.resetForces(true);
    body.resetTorques(true);

    const t = motion.position;
    const r = body.rotation();
    const lv = motion.velocity;
    const av = body.angvel();
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z) || !Number.isFinite(lv.x)) {
      return _telOut;
    }

    if(skins?.advance(dt,raceTime*(real?scale.second:1),Math.hypot(lv.x,lv.y,lv.z)*3.6*(real?scale.velocity:1),
      !isFinished&&pitState==='none'&&raceTime>0&&trackFrame,body,trackSpline?.minY-6))updateSkin();
    if(cut && !shellRemoved && cutPlan.mode==='release' && !isFinished && pitState==='none' && raceTime>0 && trackFrame){
      const value=cutPlan.trigger==='speed'
        ? Math.hypot(lv.x,lv.y,lv.z)*3.6*(real?scale.velocity:1)
        : raceTime*(real?scale.second:1);
      if(value>=cutPlan.threshold){debrisS=trackFrame.s;releaseShell()}
    }
    if(debrisBody&&physicallyReleased)stepFragment(dt,trackSpline,trackHalfWidth,trackRailH);
    pThree.set(t.x, t.y, t.z);
    qThree.set(r.x, r.y, r.z, r.w);
    vLin.set(lv.x, lv.y, lv.z);
    vAng.set(av.x, av.y, av.z);

    fwdW.set(1, 0, 0).applyQuaternion(qThree);
    upW.set(0, 1, 0).applyQuaternion(qThree);
    rightW.set(0, 0, 1).applyQuaternion(qThree);

    if(senseActions&&dt>0)senseActions(trackFrame,_telOut,pitState==='none'&&!isFinished&&raceTime>0);
    if(bank&&dt>0&&raceTime>0&&pitState==='none'&&!isFinished)bank.begin();
    if(mechanismRig&&dt>0){
      const limit=stroke&&stroke(pThree,qThree,trackFrame,pitState==='none'?effTrackHW:0,trackRailH,otherList.length,trackSpline);
      mechanismRig.race(dt,vLin,qThree,limit);
    }
    if(pads.length)updatePads(pads,mechanismRig);
    // 1. Melting Ice Mass Update (both legacy mod & individual Workbench Dry Ice blocks!)
    let iceRemain = 1;
    let dynIceTotal = 0;
    if (hasMod('ice') && iceCol) {
      iceRemain = Math.max(0, 1 - Math.max(0, raceTime - iceOriginTime) / MODS.ice.meltSec);
      const newIceMass = Math.max(0.05, MODS.ice.extraMass * iceRemain);
      iceCol.setMass(newIceMass);
      dynIceTotal += newIceMass;
      if (modVisuals.iceMesh) {
        const sc = Math.max(0.02, Math.cbrt(iceRemain));
        modVisuals.iceMesh.scale.set(sc, sc, sc);
        modVisuals.iceMesh.visible = iceRemain > 0.03;
      }
    }
    if (wbDryIceItems.length > 0) {
      const elapsedIce = Math.max(0, raceTime - iceOriginTime);
      let avgRem = 0;
      for (const item of wbDryIceItems) {
        const rem = Math.max(0.02, 1 - elapsedIce / item.meltSec);
        const mNow = Math.max(0.03, item.initMass * rem);
        item.col.setMass(mNow);
        dynIceTotal += mNow;
        avgRem += rem;
      }
      if (!hasMod('ice')) iceRemain = avgRem / wbDryIceItems.length;
    }
    if (hasMod('ice') || wbDryIceItems.length > 0) {
      cachedTotalMass = staticBodyMass + dynIceTotal;
    }

    // 1b. Workbench Physical Anti-Phase Mass Dampers (Tamiya Mini 4WD inertia landing stabilization!)
    if (wbDampers.length > 0 && dt > 1e-4 && dt < 0.05) {
      for (const dm of wbDampers) {
        // Damper world pin position & instantaneous vertical velocity along chassis upW
        const rW = _tmpVecA.copy(dm.localPos).applyQuaternion(qThree);
        const pinVel = _tmpVecB.crossVectors(vAng, rW).add(vLin);
        const curUpVel = pinVel.dot(upW);
        if (!dm.hasPrev) {
          dm.prevUpVel = curUpVel;
          dm.hasPrev = true;
          continue;
        }
        const pinUpAccel = THREE.MathUtils.clamp((curUpVel - dm.prevUpVel) / dt, -140, 140);
        dm.prevUpVel = curUpVel;
        // Relative acceleration of loose sliding brass weight along steel guide pin
        const gProj = -9.81 * upW.y;
        const aRel = gProj - pinUpAccel - dm.vRel * 1.8;
        dm.vRel += aRel * dt;
        dm.zRel += dm.vRel * dt;

        // End-stop anti-phase impulse transfer directly at damper's real world lever arm!
        if (dm.zRel < -dm.stroke) {
          dm.zRel = -dm.stroke;
          if (dm.vRel < -0.35) {
            if(events)events.damper=true;
            const jMag = Math.min(cachedTotalMass * 2.2, dm.sliderMass * (-dm.vRel) * 1.35);
            const ptW = _tmpVecC.copy(pThree).add(rW);
            body.applyImpulseAtPoint(
              { x: -upW.x * jMag, y: -upW.y * jMag, z: -upW.z * jMag },
              { x: ptW.x, y: ptW.y, z: ptW.z },
              true
            );
          }
          dm.vRel = -dm.vRel * 0.08;
        } else if (dm.zRel > dm.stroke) {
          dm.zRel = dm.stroke;
          if (dm.vRel > 0.35) {
            if(events)events.damper=true;
            const jMag = Math.min(cachedTotalMass * 2.2, dm.sliderMass * dm.vRel * 1.35);
            const ptW = _tmpVecC.copy(pThree).add(rW);
            body.applyImpulseAtPoint(
              { x: upW.x * jMag, y: upW.y * jMag, z: upW.z * jMag },
              { x: ptW.x, y: ptW.y, z: ptW.z },
              true
            );
          }
          dm.vRel = -dm.vRel * 0.08;
        }
      }
    }

    const mass = cachedTotalMass;
    const speed = vLin.length();
    // Nearest end along the track, with a narrow deadband at broadside.
    // Actual airflow can be reversed independently (rolling back uphill).
    const along = vLin.dot(fwdW);
    const facing = trackFrame ? fwdW.dot(trackFrame.T) : along / Math.max(speed, .01);
    if (!trackEnd || Math.abs(facing) > .05) trackEnd = facing < 0 ? -1 : 1;
    if (Math.abs(along) > Math.max(.35, speed * .05)) travelEnd = Math.sign(along);
    else if (speed < .35) travelEnd = trackEnd;
    const downDir = { x: -upW.x, y: -upW.y, z: -upW.z };


    // 2. Timed Spring Booster
    if (hasMod('spring') && !springFiredRef.fired && (raceTime - springOriginTime) >= MODS.spring.triggerSec) {
      springFiredRef.fired = true;
      if(events)events.spring=true;
      body.applyImpulse(
        {
          x: fwdW.x * MODS.spring.boostImpulse,
          y: fwdW.y * MODS.spring.boostImpulse,
          z: fwdW.z * MODS.spring.boostImpulse,
        },
        true
      );
      if (modVisuals.piston) modVisuals.piston.position.x = -2.18;
    }

    // 3. Four-Wheel Independent Smooth Analytical Spline Suspension (zero trimesh polygon seam stutter!)
    const wearLoss = tyreSeverity(tireWear);
    let groundedCount = 0, groundProximity = 0, rotatingMass=0, rollingForce=0;
    const comW = body.worldCom();
    comVec.set(comW.x, comW.y, comW.z);
    const excludeDynFlag = RAPIER.QueryFilterFlags ? RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC : 4;

    for (let i = 0; i < 4; i++) {
      const tyreRadius=wheelSpec.radius*(wbPhys?.wheelCraft[i].diameterScale ?? 1);
      const maxRay=wheelSpec.restLen+tyreRadius;
      anchorW.copy(wheelAnchors[i]).applyQuaternion(qThree).add(pThree);

      let hasHit = false;
      let toi = Infinity;

      if (trackSpline && trackFrame && trackHalfWidth) {
        const sW = trackSpline.findNearestS(anchorW, trackFrame.s);
        const wFr = trackSpline.sampleInto ? trackSpline.sampleInto(sW, _wheelFr) : trackSpline.sample(sW);
        if (!wFr.isGap) {
          relW.subVectors(anchorW, wFr.pos);
          const latW = relW.dot(wFr.R);
          const hW = relW.dot(wFr.U);
          const cosTilt = upW.dot(wFr.U);
          const wHW = trackHalfWidth * (wFr.widthMult || 1.0);
          const wPitExtra = (pitState !== 'none' && trackSpline.getPitExtraWidth) ? trackSpline.getPitExtraWidth(wFr.s) : 0;
          if (latW >= -wHW - 0.18 && latW <= wHW + wPitExtra + 0.18 && cosTilt >= 0.35 && hW > -0.45) {
            const dRay = hW / cosTilt;
            // Fade floor suction continuously across crests and jumps.
            // A deliberately lifted wheel does not raise the chassis.
            const lift=wbPhys?.wheelCraft[i].liftUnits||0;
            const separation=dRay-lift-wheelSpec.radius-wheelSpec.restLen*.65;
            groundProximity+=.25*THREE.MathUtils.clamp(1-separation/.28,0,1);
            if (dRay <= maxRay) {
              hasHit = true;
              toi = Math.max(0.01, dRay);
              hitN.copy(wFr.U);
            }
          }
        }
      } else {
        _reusableRay.origin.x = anchorW.x; _reusableRay.origin.y = anchorW.y; _reusableRay.origin.z = anchorW.z;
        _reusableRay.dir.x = downDir.x; _reusableRay.dir.y = downDir.y; _reusableRay.dir.z = downDir.z;
        const hit = world.castRayAndGetNormal(_reusableRay, maxRay, false, excludeDynFlag);
        const rawToi = hit ? (hit.timeOfImpact !== undefined ? hit.timeOfImpact : hit.toi) : Infinity;
        const isTrack = hit && (!trackColliderHandle || !hit.collider || hit.collider.handle === trackColliderHandle);
        if (isTrack && rawToi > 0.02 && rawToi <= maxRay) {
          hitN.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
          if (hitN.dot(upW) >= 0.35) {
            hasHit = true;
            toi = rawToi;
          }
        }
      }

      if (hasHit) {
        groundedCount++;
        wheelState[i].grounded = true;
        wheelState[i].dist = Math.max(0.01, toi - tyreRadius);

        // 压缩量严格限制在真实悬架行程 restLen 内，单轮最大支撑力按车重合理限幅，彻底杜绝弹簧过冲变弹射器！
        const compression = Math.min(wheelSpec.restLen, Math.max(0, maxRay - toi));

        // Exact 3D contact point & point velocity (v_lin + omega × r)
        contactW.copy(anchorW).addScaledVector(upW, -toi);
        rVec.copy(contactW).sub(comVec);
        ptVel.copy(vAng).cross(rVec).add(vLin);

        const vn = ptVel.dot(hitN);
        // 真实赛车非对称避震阻尼：落地压缩时全阻尼吸震不崩飞，回弹时降低至 35% 阻尼，保留清脆自然的落地回弹呼吸感！
        const effDamp = vn < 0 ? wheelSpec.damping : wheelSpec.damping * 0.35;
        const maxWheelFn = mass * 65;
        const Fn = Math.min(maxWheelFn, Math.max(0, wheelSpec.stiffness * compression - effDamp * vn));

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

        // 行进方向后方的车轴提供更强的侧向稳定性，倒滚时前桥承担这一作用。
        // 压低重心 (comY -> -0.10) 降低侧倾力矩，提升轮胎贴地抓地与抗侧滑稳定性（与配重质量成正比）
        const ballastRatio = Math.min(1.0, curWeightMass / 6.0);
        const lowCgBonus = 1.0 + ballastRatio * THREE.MathUtils.clamp((0.20 - curComY) * 0.42, -0.10, 0.14);
        const wCraft = wbPhys?.wheelCraft?.[i] || null;
        const craftGripMult = wCraft ? wCraft.latGripMult : 1.0;
        const gripMult = (hasMod('magnet') ? 1.8 : 1.0) * ((i >= 2) === (travelEnd > 0) ? 1.35 : 0.85) * (1.0 - wearLoss * 0.76) * lowCgBonus * craftGripMult;
        const slideMu = isSoap ? 0.02 : wheelSpec.latGrip * gripMult;
        const maxLatF = Fn * slideMu;
        // Phase 2: Real Rail-Riding Steer (front axle toe smoothly guides car onto chosen wall!)
        const railSteerF = (wCraft && i < 2 && Math.abs(wCraft.toeRad) > 0.003 && pitState === 'none')
          ? THREE.MathUtils.clamp((i===0?1:-1)*Fn * Math.sin(wCraft.toeRad) * 0.45, -maxLatF * 0.6, maxLatF * 0.6)
          : 0;
        // On the bowl, resist lateral wheel slip up to the actual contact
        // load. A deployed wing can raise that limit as the car leans.
        const bowlGrip = trackSpline?.id === 'wallgp' && trackFrame?.bank < -.3;
        const lateralDamping = bowlGrip ? mass / (4 * Math.max(dt,.025)) : 14 * slideMu;
        const fLat = THREE.MathUtils.clamp(-vLat * lateralDamping + railSteerF, -maxLatF, maxLatF);
        // Phase 2: Real axle polish + lube (graphite break-in vs oil dust decay) + camber hub-scrub + shaved tread roll drag
        let craftRollMult = 1.0;
        if (wCraft) {
          const dustFactor = Math.max(0.86, 1.0 + wCraft.dustDecay * Math.min(1.0, raceTime / 28.0));
          craftRollMult = wCraft.rollDragMult * dustFactor;
        }
        const effRollDrag = wheelSpec.rollDrag * craftRollMult * (1.0 + wearLoss * 4.5 + wearLoss * wearLoss * 4.0);
        const fRoll = Math.abs(vFwd) > 0.08 ? -Math.sign(vFwd) * effRollDrag * Fn : 0;

        if(real){
          rotatingMass+=inertia[i];
          rollingForce+=fRoll;
        }
        totalForce.set(0, 0, 0)
          .addScaledVector(rightProj, fLat)
          .addScaledVector(fwdProj, fRoll);

        // 水平方向保持真实轮胎接触点力臂（提供真实偏航回正），仅将垂向施力高度贴近质心防侧翻（零分配）
        relW.subVectors(contactW, comVec);
        const vertOff = relW.dot(upW);
        cForcePt.copy(contactW).addScaledVector(upW, -vertOff * 0.86);

        body.addForceAtPoint(
          { x: totalForce.x, y: totalForce.y, z: totalForce.z },
          { x: cForcePt.x, y: cForcePt.y, z: cForcePt.z },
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

    // 临界阻尼防倾杆（只要车还在赛道通道低空内、未翻车，即使一侧车轮被挤离地 2cm 也持续抵抗侧翻！
    // 飞跃断桥或冲出赛道后自动关闭，保留完整 6-DOF 空中翻滚）
    if (trackFrame && !trackFrame.isGap && effTrackHW) {
      relCenter.subVectors(pThree, trackFrame.pos);
      const hDeck = relCenter.dot(trackFrame.U);
      const latC = Math.abs(relCenter.dot(trackFrame.R));
      if (hDeck > -0.1 && hDeck < 0.85 && latC < effTrackHW + 0.25 && upW.dot(trackFrame.U) > 0.20) {
        const rollSin = rightW.dot(trackFrame.U); // >0 表示右侧翘起
        const rollRate = vAng.dot(fwdW);
        const arbTorque = THREE.MathUtils.clamp(rollSin * 75.0 - rollRate * 8.5, -70, 70);
        body.addTorque(
          { x: fwdW.x * arbTorque, y: fwdW.y * arbTorque, z: fwdW.z * arbTorque },
          true
        );
      }
    }

    // --- 真实牛顿力学四角护栏碰撞（前轮/车头先蹭到护栏 -> 在前角施加向内推力 -> 自然产生 τ = r × F 回正力矩！） ---
    // 方案 A 专属电磁道岔：仅对预约/正在进站的本车放开右侧维修道走廊，非进站车右侧护栏严格保持 +cHW 绝不误进！
    let rubbingWall = 0;
    let wallImpulseSum = 0; // 仅用于计算向墙面的真实挤压力大小（只作用于胎耗，完全不改变车速！）
    let wallPenDepth = 0;
    const pz = trackSpline ? trackSpline.pitZone : null;
    const carExtraPitW = (pz && pitState !== 'none' && trackSpline.getPitExtraWidth) ? trackSpline.getPitExtraWidth(trackFrame ? trackFrame.s : 0) : 0;
    if (trackFrame && !trackFrame.isGap && effTrackHW) {
      relCenter.subVectors(pThree, trackFrame.pos);
      const heightAboveDeck = relCenter.dot(trackFrame.U);

      const latCenter = relCenter.dot(trackFrame.R);
      // 仅当车身质心真正处于赛道通道内部（未飞出赛道外）且在护栏高度范围内，才执行护栏与护板接触！
      if (heightAboveDeck > -0.05 && heightAboveDeck < trackRailH + 0.35 && latCenter > -(effTrackHW + 0.35) && latCenter < (effTrackHW + carExtraPitW + 0.35)) {
        const invMass = 1.0 / Math.max(0.5, mass);
        const trueIy = baseIy + curWeightMass * (curComX * curComX + curComZ * curComZ);
        const invInertiaY = 1.0 / Math.max(1.2, trueIy);
        let contactCount = 0;
        let maxPen = 0;
        let hasMaxPenNormal = false;

        const extra=collectTips?.(qThree,trackFrame,latCenter,heightAboveDeck,effTrackHW,trackRailH,carExtraPitW,pitState!=='none');
        for (let ci = 0; ci < cornerOffsets.length+(extra?.count||0); ci++) {
          const c=cornerOffsets[ci],tip=c?null:extra.tips[ci-cornerOffsets.length];
          if(tip)cWorld.copy(tip.point).add(pThree);
          else cWorld.set(c.x, 0.0, c.z).applyQuaternion(qThree).add(pThree);
          // 对每个角点单独采样其真实所在的弯道护栏截面与动态局部宽度 cHW！（零分配 sampleInto！）
          const cFr = trackSpline
            ? (trackSpline.sampleInto ? trackSpline.sampleInto(trackSpline.findNearestS(cWorld, trackFrame.s), _cornerFr) : trackSpline.sample(trackSpline.findNearestS(cWorld, trackFrame.s)))
            : trackFrame;
          if (cFr.isGap) continue;
          const cHW = trackHalfWidth * (cFr.widthMult || 1.0);
          const cPitExtra = (pz && pitState !== 'none' && trackSpline.getPitExtraWidth) ? trackSpline.getPitExtraWidth(cFr.s) : 0;
          const inPitLaneBound = (pitState === 'in_pit' || pitState === 'pulling_in' || pitState === 'stopping' || pitState === 'pulling_out');
          const leftBound = inPitLaneBound ? (cHW + 0.35) : -cHW;
          const rightBound = cHW + cPitExtra;

          cRel.subVectors(cWorld, cFr.pos);
          if(tip&&(cRel.dot(cFr.U)<-.04||cRel.dot(cFr.U)>trackRailH+.025))continue;
          const latC = cRel.dot(cFr.R);
          let wallSign = 0;
          let pen = 0;
          if (latC < leftBound + 0.025 && latC > leftBound - 2.2) {
            wallSign = -1;
            pen = Math.max(0, leftBound - latC);
          } else if (latC > rightBound - 0.025 && latC < rightBound + 2.2) {
            wallSign = 1;
            pen = Math.max(0, latC - rightBound);
          }
          if (wallSign !== 0 && contactCount < contactPool.length) {
            rubbingWall = wallSign;
            const ct = contactPool[contactCount++];
            ct.pad=tip?.pad;
            const roller=ct.pad?.part.sheet?.roller;
            if(events&&roller)events.guide_roller=true;
            ct.normal.copy(cFr.R).multiplyScalar(-wallSign); // 指向赛道内侧的护栏法线
            ct.tangent.copy(cFr.T);
            ct.up.copy(cFr.U);
            if(roller){
              const {part,node}=ct.pad;
              rollerAxis.fromArray(part.n);
              if(part.mirror)rollerAxis.z*=-1;
              if(node)rollerAxis.applyQuaternion(node.rot);
              rollerAxis.applyQuaternion(qThree);
              // Only the component rolling along the rail earns bearing friction.
              const vertical=rollerAxis.dot(ct.up);
              ct.rolling=vertical*vertical;
              ct.thrust=vertical*rollerAxis.dot(ct.tangent);
            }else ct.rolling=ct.thrust=0;

            // 施力点垂直对齐质心，保留完整水平力臂 r 用于真实偏航冲量 τ = r × J
            cRel.subVectors(cWorld, comVec);
            cForcePt.copy(cWorld).addScaledVector(upW, -cRel.dot(upW));
            ct.rHoriz.subVectors(cForcePt, comVec);
            if(ct.pad?.driven)ct.rHoriz.set(0,0,0);
            ct.rCrossN = tmpCross.crossVectors(ct.rHoriz, ct.normal).dot(cFr.U);
            // 0.72 欠松弛系数确保单轮冲量严格耗散动能（ΔE ≤ 0），数学上绝不可能过冲反弹或把车炸飞！
            ct.mEff = 0.72 / (invMass + ct.rCrossN * ct.rCrossN * invInertiaY);
            ct.pen = pen;

            if (pen > maxPen) {
              maxPen = pen;
              maxPenNormal.copy(ct.normal);
              hasMaxPenNormal = true;
            }
          }
        }

        // Split-Impulse（速度冲量与位置修正彻底分离）：
        // 1) 速度冲量只抵消真实撞墙速度 vInto（不掺入 Baumgarte 虚拟速度），3 轮迭代将撞墙速度从正侧单调归零（零反弹！）
        if (contactCount > 0) {
          // Phase 3: Check if custom Tamiya Mini 4WD Guide Rollers / PTFE side skids are mounted on the rubbing wall side!
          let wbWallRoller = null;
          if (wbPhys && wbPhys.totalRollerCount > 0 && rubbingWall !== 0) {
            for (const re of wbPhys.resolvedExternals) {
              if (re.type === 'guide_roller' && re.side === rubbingWall) {
                if (!wbWallRoller || re.x > wbWallRoller.x) wbWallRoller = re; // prioritize front roller for downthrust
              }
            }
          }
          if(events&&wbWallRoller)events.guide_roller=true;
          const muWall = isSoap ? 0.0005 : (wbWallRoller ? wbWallRoller.wallFric : wheelSpec.rollDrag);
          for (let iter = 0; iter < 3; iter++) {
            const curLv = body.linvel();
            const curAv = body.angvel();
            vLin.set(curLv.x, curLv.y, curLv.z);
            vAng.set(curAv.x, curAv.y, curAv.z);

            for (let k = 0; k < contactCount; k++) {
              const ct = contactPool[k];
              ptVel.copy(vAng).cross(ct.rHoriz).add(vLin);
              const vInto = -ptVel.dot(ct.normal); // >0 表示正在往墙里撞
              if (vInto > 0.001) {
                const jn = Math.min(mass * 32, ct.mEff * vInto);
                wallImpulseSum += jn;
                const vTan = ptVel.dot(ct.tangent);
                const surface=ct.pad?.material.wall??muWall;
                const mu=isSoap?muWall:ct.pad?.part.sheet?.roller
                  ?surface*ct.rolling+wheelSpec.rollDrag*(1-ct.rolling):surface;
                const jt = Math.abs(vTan) > 0.1 ? -Math.sign(vTan) * Math.min(mu*jn,mass*Math.abs(vTan)) : 0;

                // Phase 3: Genuine Guide Roller Downthrust! Tilted front roller converts wall impact into downward nose press!
                const thrust=ct.pad?.part.sheet?.roller
                  ?Math.max(0,Math.min(.18,ct.thrust*Math.sign(vTan)))
                  :Math.max(0,wbWallRoller?.downthrustTan||0);
                const jDown=Math.min(mass*6,jn*thrust*.85);

                // 将护栏冲量精确分解为“平面内线冲量”+“纯偏航回正角冲量 (r × J)·U”：
                // 100% 保留前轮蹭墙自然回正，同时从数学上彻底消除倾斜弯道护栏产生寄生抬头/滚转把车弹飞的可能！
                body.applyImpulse(
                  {
                    x: ct.normal.x * jn + ct.tangent.x * jt - ct.up.x * jDown,
                    y: ct.normal.y * jn + ct.tangent.y * jt - ct.up.y * jDown,
                    z: ct.normal.z * jn + ct.tangent.z * jt - ct.up.z * jDown,
                  },
                  true
                );
                const yawImpulse = ct.rCrossN * jn;
                body.applyTorqueImpulse(
                  {
                    x: ct.up.x * yawImpulse,
                    y: ct.up.y * yawImpulse,
                    z: ct.up.z * yawImpulse,
                  },
                  true
                );

                // 立即刷新速度供同轮后续接触点使用（Gauss-Seidel 相互收敛）
                const nLv = body.linvel();
                const nAv = body.angvel();
                vLin.set(nLv.x, nLv.y, nLv.z);
                vAng.set(nAv.x, nAv.y, nAv.z);
              }
            }
          }

          // 2) 纯位置防穿模修正：严格沿车身质心所在截面的平行路面方向 trackFrame.R 推回（绝不沿车尾倾斜法线把底盘硬按进路面 Trimesh 炸飞！）
          if (maxPen > 0.002 && hasMaxPenNormal) {
            wallPenDepth = maxPen;
            const rawPush = maxPen > 0.02 ? (maxPen - 0.012) : (maxPen - 0.002) * 0.22;
            const push = Math.min(0.06, rawPush);
            const pushDir = Math.sign(maxPenNormal.dot(trackFrame.R)) || 1;
            pThree.addScaledVector(trackFrame.R, pushDir * push);
            body.setTranslation({ x: pThree.x, y: pThree.y, z: pThree.z }, true);
          }

          // 横着顶墙时，让更接近赛道前方的一端转向赛道切线。
          const fwdDotT = trackEnd * facing;
          if (fwdDotT < 0.72) {
            const noseSide = trackEnd * fwdW.dot(trackFrame.R);
            const alignSign = Math.abs(noseSide) > 0.08 ? Math.sign(noseSide) : (rubbingWall || 1);
            const wedgeFactor = THREE.MathUtils.clamp((0.72 - fwdDotT) / 0.72, 0.15, 1.0);
            const yawRateU = vAng.dot(trackFrame.U);
            const unwedgeTorque = THREE.MathUtils.clamp(
              (alignSign * 42.0 * wedgeFactor - yawRateU * 5.0) * mass,
              -mass * 45,
              mass * 45
            );
            body.addTorque(
              {
                x: trackFrame.U.x * unwedgeTorque,
                y: trackFrame.U.y * unwedgeTorque,
                z: trackFrame.U.z * unwedgeTorque,
              },
              true
            );
            // 轻微向赛道内侧与前进方向解脱，避免车头死顶在护栏角点上
            const awayWall = -(rubbingWall || alignSign);
            body.addForce(
              {
                x: (trackFrame.R.x * awayWall * 8.0 + trackFrame.T.x * 10.0) * mass * wedgeFactor,
                y: (trackFrame.R.y * awayWall * 8.0 + trackFrame.T.y * 10.0) * mass * wedgeFactor,
                z: (trackFrame.R.z * awayWall * 8.0 + trackFrame.T.z * 10.0) * mass * wedgeFactor,
              },
              true
            );
          }
        }

        // --- 解析平滑车头/车底护板接触（自动采用 extractCarPhysicsProfile 提取的 skidPts 与 baseIy，零分配！）---
        if (trackSpline) {
          const skidInvMass = 1.0 / Math.max(0.5, mass);
          const skidInvPitchI = 1.0 / Math.max(1.2, baseIy + curWeightMass * curComX * curComX);
          const skidMu = isSoap ? 0.002 : 0.015;
          let maxSkidPen = 0;
          let hasMaxSkidUp = false;

          for (let iter = 0; iter < 2; iter++) {
            const curLv = body.linvel();
            const curAv = body.angvel();
            vLin.set(curLv.x, curLv.y, curLv.z);
            vAng.set(curAv.x, curAv.y, curAv.z);

            for (let si = 0; si < skidPts.length; si++) {
              const sp = skidPts[si];
              sWorld.set(sp.x, sp.y, sp.z).applyQuaternion(qThree).add(pThree);
              const sFr = trackSpline.sampleInto
                ? trackSpline.sampleInto(trackSpline.findNearestS(sWorld, trackFrame.s), _skidFr)
                : trackSpline.sample(trackSpline.findNearestS(sWorld, trackFrame.s));
              if (sFr.isGap || upW.dot(sFr.U) < 0.35) continue;
              relS.subVectors(sWorld, sFr.pos);
              if (Math.abs(relS.dot(sFr.R)) > trackHalfWidth + 0.22) continue;

              const hS = relS.dot(sFr.U);
              if (hS > -0.45 && hS < 0.055) {
                const pen = Math.max(0, 0.045 - hS);
                if (pen > maxSkidPen) {
                  maxSkidPen = pen;
                  maxSkidUp.copy(sFr.U);
                  hasMaxSkidUp = true;
                }
                rSkid.subVectors(sWorld, comVec);
                ptVel.copy(vAng).cross(rSkid).add(vLin);
                const vInto = -ptVel.dot(sFr.U);
                if (vInto > 0.001) {
                  const rCrossN = tmpCross.crossVectors(rSkid, sFr.U).dot(sFr.R);
                  const mEff = 0.72 / (skidInvMass + rCrossN * rCrossN * skidInvPitchI);
                  const jn = Math.min(mass * 36, mEff * vInto);
                  const vTan = ptVel.dot(sFr.T);
                  const jt = Math.abs(vTan) > 0.1 ? -Math.sign(vTan) * skidMu * jn : 0;

                  // 精确分解为纯法向/切向线冲量 + 沿赛道横向轴 sFr.R 的纯俯仰角冲量（零侧翻力矩！横车过 360° 环底也绝不翻滚弹飞）
                  body.applyImpulse(
                    {
                      x: sFr.U.x * jn + sFr.T.x * jt,
                      y: sFr.U.y * jn + sFr.T.y * jt,
                      z: sFr.U.z * jn + sFr.T.z * jt,
                    },
                    true
                  );
                  const pitchImpulse = rCrossN * jn;
                  body.applyTorqueImpulse(
                    {
                      x: sFr.R.x * pitchImpulse,
                      y: sFr.R.y * pitchImpulse,
                      z: sFr.R.z * pitchImpulse,
                    },
                    true
                  );

                  const nLv = body.linvel();
                  const nAv = body.angvel();
                  vLin.set(nLv.x, nLv.y, nLv.z);
                  vAng.set(nAv.x, nAv.y, nAv.z);
                }
              }
            }
          }

          if (maxSkidPen > 0.004 && hasMaxSkidUp) {
            const lift = Math.min(0.07, maxSkidPen * 0.55);
            pThree.addScaledVector(maxSkidUp, lift);
            body.setTranslation({ x: pThree.x, y: pThree.y, z: pThree.z }, true);
          }
        }
      }
    }

    if(deploy&&dt>0){
      const cost=deploy(dt,trackFrame,effTrackHW,profile.width*.5,groundedCount,
        pitState==='none'&&!isFinished&&raceTime>0,qThree,vLin);
      if(cost){
        if(trackSpline?.isLoop)tireWear=Math.max(0,tireWear-cost);
        vLin.copy(body.linvel());
      }
    }
    if(railResponse){
      const hit=railResponse(dt,trackSpline,trackFrame,pThree,qThree,trackHalfWidth,trackRailH,rubbingWall,
        dt>0&&raceTime>0&&!isFinished&&pitState==='none'&&groundedCount>=2&&speed>1&&effTrackHW>0);
      if(hit){
        rubbingWall=hit;
        vLin.copy(body.linvel());
      }
    }

    // Compliant trim can support the chassis even after all wheels unload.
    if(undertray&&dt>0&&trackSpline&&trackFrame&&!trackFrame.isGap&&upW.dot(trackFrame.U)>.35){
      undertray(trackSpline,trackFrame,pThree,qThree,trackHalfWidth,carExtraPitW);
      undertray.resolve(body,comVec,vLin,vAng,mass,dt,isSoap);
    }

    // Wheel spin consumes potential energy downhill and returns it uphill.
    // Project on the road tangent so this correction cannot lift the car.
    if(rotatingMass>0&&trackFrame&&!trackFrame.isGap){
      fwdProj.copy(fwdW).addScaledVector(trackFrame.U,-fwdW.dot(trackFrame.U)).normalize();
      const drive=-scale.gravity*mass*fwdProj.y+rollingForce;
      body.addForce(fwdProj.multiplyScalar(-drive*rotatingMass/(mass+rotatingMass)),true);
    }

    // 4. Aerodynamic Drag, Slipstream Drafting (尾流效应! 支持多车任意前车尾流) & High-Speed Weathervane Stability
    let draftFactor = 0;
    let effDraftFactor = 0;
    // 必须至少 3 轮着地且车距 > 3.8m（严格在前车车尾后方留出真实空气间隔），彻底杜绝骑在前车车顶被尾流吸住不下来！
    // Both cars must be moving along the chase direction. Use the slower
    // speed once, so two cars at 75 km/h get a 50% ramp, not 25%.
    const forwardSpeed = travelEnd * along;
    if (otherList.length && forwardSpeed > 50 / 3.6 && groundedCount >= 3) {
      for (let oi = 0; oi < otherList.length; oi++) {
        toLead.subVectors(otherList[oi].position, pThree);
        const distAhead = travelEnd * toLead.dot(fwdW);
        const latGap = Math.abs(toLead.dot(rightW));
        const vertGap = Math.abs(toLead.dot(upW));
        if (distAhead > 3.8 && distAhead < 52.0 && latGap < 2.6 && vertGap < 2.0) {
          const leadSpeed = travelEnd * otherList[oi].velocity.dot(fwdW);
          const speedGain = THREE.MathUtils.smoothstep(Math.min(forwardSpeed, leadSpeed), 50 / 3.6, 100 / 3.6);
          if (!speedGain) continue;
          const longF = wakeAtDistance(distAhead);
          const latF = Math.cos((latGap / 2.6) * Math.PI * 0.5);
          const df = speedGain * longF * Math.pow(latF, 0.75);
          if (df > draftFactor) draftFactor = df;
        }
      }
    }

    if (speed > 0.05) {
      effDraftFactor=draftFactor;
      const dragMult=1-maxDragReduction*effDraftFactor;
      // Slipstream changes dynamic pressure for the whole vehicle.
      const proximity=trackSpline&&trackFrame&&trackHalfWidth ? groundProximity : groundedCount*.25;
      measureAero(along,proximity,dragMult,speed);
      const wearScrubF = (groundedCount >= 2 && pitState === 'none') ? (wearLoss * wearLoss * mass * 4.2) : 0;
      const fDrag = Math.min(mass * 300, aero.drag + wearScrubF);
      body.addForce(
        { x: (-vLin.x / speed) * fDrag, y: (-vLin.y / speed) * fDrag, z: (-vLin.z / speed) * fDrag },
        true
      );

      // Normal force is perpendicular to travel. The pressure integrals
      // already include the lever arms, including opposing axle loads.
      fwdProj.copy(vLin).divideScalar(speed);
      rightProj.copy(upW).negate();
      rightProj.addScaledVector(fwdProj,-rightProj.dot(fwdProj));
      if(rightProj.lengthSq()>1e-5){
        body.addForce(rightProj.normalize().multiplyScalar(aero.down),true);
        _tmpVecA.copy(upW).multiplyScalar(aero.yaw)
          .addScaledVector(rightW,-aero.pitch).addScaledVector(fwdW,aero.roll);
        body.addTorque(_tmpVecA,true);
      }

      if (!real && effDraftFactor > 0) {
        const draftBoostF = travelEnd * mass * towAcceleration(speed, mass, effDraftFactor);
        body.addForce(
          { x: fwdW.x * draftBoostF, y: fwdW.y * draftBoostF, z: fwdW.z * draftBoostF },
          true
        );
      }

      // 高速顺流自稳定力矩（随胎耗同步衰减最多 55%，残胎高速更易甩尾失稳！）
      if (speed > 6.0 && groundedCount > 0) {
        const velLat = vLin.dot(rightW) / speed; // sin(侧滑角)
        const yawRate = vAng.dot(upW);
        const wearStabMult = 1.0 - wearLoss * 0.55;
        const aeroYawTorque = THREE.MathUtils.clamp(
          (-travelEnd * velLat * speed * 0.42 - yawRate * 3.8) * wearStabMult,
          -45,
          45
        );
        body.addTorque(
          { x: upW.x * aeroYawTorque, y: upW.y * aeroYawTorque, z: upW.z * aeroYawTorque },
          true
        );
      }

      // 360° 垂直大回环全程方向稳定（覆盖爬升、最高点倒立与过顶后高速俯冲改出段 U.y < 0.85）：
      // 按质量比例缩放偏航回正与侧滑阻尼（即使车轮在最高点短暂减载也持续生效，彻底稳住过顶后下坠段的方向！）
      if (trackSpline?.id !== 'wallgp' && trackFrame && !trackFrame.isGap && trackHalfWidth && trackFrame.U.y < 0.85 && speed > 10.0) {
        relCenter.subVectors(pThree, trackFrame.pos);
        const hLoop = relCenter.dot(trackFrame.U);
        const latLoop = Math.abs(relCenter.dot(trackFrame.R));
        if (hLoop > -0.15 && hLoop < 1.25 && latLoop < trackHalfWidth + 0.35 && upW.dot(trackFrame.U) > 0.35) {
          const loopFactor = THREE.MathUtils.clamp((0.85 - trackFrame.U.y) / 0.55, 0, 1);
          const yawErr = trackEnd * fwdW.dot(trackFrame.R); // >0 表示车头偏右，右手系 +U 力矩回正向左
          const loopYawRate = vAng.dot(trackFrame.U);
          const loopYawTorque = THREE.MathUtils.clamp(
            (yawErr * 32.0 - loopYawRate * 7.5) * mass * loopFactor,
            -mass * 28,
            mass * 28
          );
          body.addTorque(
            {
              x: trackFrame.U.x * loopYawTorque,
              y: trackFrame.U.y * loopYawTorque,
              z: trackFrame.U.z * loopYawTorque,
            },
            true
          );
          const vLatLoop = vLin.dot(trackFrame.R);
          const fLatStab = THREE.MathUtils.clamp(-vLatLoop * mass * 6.5 * loopFactor, -mass * 32, mass * 32);
          body.addForce(
            {
              x: trackFrame.R.x * fLatStab,
              y: trackFrame.R.y * fLatStab,
              z: trackFrame.R.z * fLatStab,
            },
            true
          );
        }
      }
    }

    // 5c. Phase 2 Shaved Wheel Rotational Inertia Advantage (mgh = 1/2 m v^2 + 1/2 I w^2 on downhill slopes!)
    if (wbPhys && groundedCount >= 2 && trackFrame && !trackFrame.isGap && trackFrame.slope < -0.04 && pitState === 'none' && !isFinished) {
      const inertiaSave = THREE.MathUtils.clamp(1.0 - wbPhys.avgRotInertiaMult, -0.25, 0.55);
      if (Math.abs(inertiaSave) > 0.02) {
        const accelBonus = travelEnd * mass * (-trackFrame.slope) * 3.8 * inertiaSave;
        body.addForce({ x: fwdW.x * accelBonus, y: fwdW.y * accelBonus, z: fwdW.z * accelBonus }, true);
      }
    }

    // 6. Magnet Track Attraction (legacy mod OR Phase 3 Underbody Neodymium Magnets!)
    let magnetActive = false;
    const wbMagPull = wbPhys ? wbPhys.magnetStrength : 0;
    if (hasMod('magnet') || wbMagPull > 0) {
      const effMagF = (hasMod('magnet') ? MODS.magnet.magForce * 0.22 : 0) + wbMagPull * 0.14;
      if (trackFrame && !trackFrame.isGap) {
        relCenter.subVectors(pThree, trackFrame.pos);
        const hM = relCenter.dot(trackFrame.U);
        if (hM > -0.2 && hM < (hasMod('magnet') ? 2.8 : 1.7) && Math.abs(relCenter.dot(trackFrame.R)) < (effTrackHW || 2.5) + 0.6) {
          magnetActive = true;
          const mf = effMagF * mass;
          body.addForce({ x: -trackFrame.U.x * mf, y: -trackFrame.U.y * mf, z: -trackFrame.U.z * mf }, true);
        }
      } else if (hasMod('magnet')) {
        _reusableRay.origin.x = pThree.x; _reusableRay.origin.y = pThree.y; _reusableRay.origin.z = pThree.z;
        _reusableRay.dir.x = downDir.x; _reusableRay.dir.y = downDir.y; _reusableRay.dir.z = downDir.z;
        const mHit = world.castRayAndGetNormal(_reusableRay, 2.8, false, excludeDynFlag);
        if (mHit) {
          magnetActive = true;
          const mf = MODS.magnet.magForce * mass * 0.22;
          body.addForce({ x: -mHit.normal.x * mf, y: -mHit.normal.y * mf, z: -mHit.normal.z * mf }, true);
        }
      }
    }

    let brakeNow=false;
    // 6b. Phase 3 Rear Slope Brake Sponge (Tamiya Mini 4WD jump-ramp speed control: 0 drag on flat, engages on steep pitch-up!)
    if (wbPhys && wbPhys.slopeBrakeSpec && groundedCount >= 1 && trackFrame && !trackFrame.isGap && speed > 5.0 && pitState === 'none') {
      const sb = wbPhys.slopeBrakeSpec;
      const pitchUp = fwdW.y - (trackFrame.T ? trackFrame.T.y : 0);
      const slopeTrigger = (trackFrame.slope || 0) + Math.max(0, pitchUp) * 0.8;
      // Lower gapMm engages earlier on gentler ramps; higher gapMm only bites on steep jump takeoffs!
      const engageThreshold = 0.04 + ((sb.gapMm || 2.0) - 1.0) * 0.055;
      if (slopeTrigger > engageThreshold) {
        brakeNow=true;
        const bite = THREE.MathUtils.clamp((slopeTrigger - engageThreshold) * 4.5, 0, 1);
        const fBrake = Math.min(mass * 28, mass * 16.0 * (sb.brakeMu || 0.5) * (sb.width || 0.85) * bite);
        body.addForce({ x: (-vLin.x / speed) * fBrake, y: (-vLin.y / speed) * fBrake, z: (-vLin.z / speed) * fBrake }, true);
      }
    }

    // 6c. Phase 3 Custom Fabricated Spring-Loaded Overtake Paddles (sculpted length/preload/trigger!)
    if (!actionDoor && wbPaddleVisuals.length > 0) {
      if (wbPaddleCooldown > 0) wbPaddleCooldown = Math.max(0, wbPaddleCooldown - dt);
      const primaryPaddle = wbPaddleVisuals[0].ext;
      const power=wbPaddleVisuals.length===2
        ? (primaryPaddle.impulsePower+wbPaddleVisuals[1].ext.impulsePower)/2 : primaryPaddle.impulsePower;
      const trig = primaryPaddle.trigger || 'draft';

      if (trig === 'timed' && !wbTimedPaddleFired && raceTime >= 2.5 && pitState === 'none' && groundedCount >= 2) {
        wbTimedPaddleFired = true;
        wbPaddleTimer = 0.55;
        const fwdImp = Math.min(mass * 16, power * 1.15);
        body.applyImpulse({ x: fwdW.x * fwdImp, y: fwdW.y * fwdImp, z: fwdW.z * fwdImp }, true);
      } else if (trig !== 'timed' && pitState === 'none' && wbPaddleTimer <= 0 && wbPaddleCooldown <= 0 && otherList.length > 0 && trackFrame && !trackFrame.isGap && groundedCount >= 2 && speed > 4.0) {
        for (let oi = 0; oi < otherList.length; oi++) {
          const otherPos = otherList[oi].position;
          toLead.subVectors(otherPos, motion.position);
          const distAhead = (trig === 'draft' ? travelEnd : 1) * toLead.dot(fwdW);
          const latDiff = Math.abs(toLead.dot(rightW));
          const vertDiff = Math.abs(toLead.dot(upW));
          if (trig==='contact' ? bumper(motion,otherList[oi],toLead,fwdW,upW,rightW)==='front' :
              distAhead>2.2&&distAhead<5.2&&latDiff<.95&&vertDiff<.65) {
            relCenter.subVectors(otherPos, trackFrame.pos);
            const leadLat = relCenter.dot(trackFrame.R);
            const spaceLeft = (trackHalfWidth || 2.0) + leadLat;
            const spaceRight = (trackHalfWidth || 2.0) - leadLat;
            wbPaddleDir = spaceRight >= spaceLeft ? 1 : -1;
            wbPaddleTimer = 0.55;
            wbPaddleCooldown = 3.8;
            const latImp = wbPaddleDir * Math.min(mass * 14.5, (power || 48) * 0.24 * mass);
            body.applyImpulse({ x: trackFrame.R.x * latImp, y: trackFrame.R.y * latImp, z: trackFrame.R.z * latImp }, true);
            break;
          }
        }
      }

      if (wbPaddleTimer > 0) {
        wbPaddleTimer = Math.max(0, wbPaddleTimer - dt);
        const el = 0.55 - wbPaddleTimer;
        const frac = el < 0.14 ? (el / 0.14) : el < 0.32 ? 1.0 : Math.max(0, (0.55 - el) / 0.23);
        for (const pv of wbPaddleVisuals) {
          const maxAng = ((pv.ext.angleDeg || 32) * Math.PI) / 180;
          pv.pivot.rotation.y = pv.side * (0.05 + maxAng * frac);
        }
      } else {
        for (const pv of wbPaddleVisuals) pv.pivot.rotation.y = pv.side * 0.05;
      }
    }

    // 7. Stock and fabricated bumper doors share one lane-change controller.
    // Read the same pre-step motion snapshots for every car, before Rapier
    // contact resolution can change the impact speed or the bumper position.
    let doorActive = false;
    const stockDoor=hasMod('doors');
    if (stockDoor||bumperDoors.length||bumperActions.length) {
      doorCooldown=Math.max(0,doorCooldown-dt);
      const ready=pitState==='none'&&!isFinished&&trackFrame&&!trackFrame.isGap&&groundedCount>=2&&speed>4;
      if(!ready&&queuedDoor){
        queuedDoor=null;
        for(const m of bumperDoors)if(m.bumperCycle&&m.elapsed<m.a.delay){
          m.elapsed=-1;m.bumperCycle=false;
        }
      }
      if(ready&&otherList.length){
        for(const other of otherList){
          toLead.subVectors(other.position,motion.position);
          const end=bumper(motion,other,toLead,fwdW,upW,rightW);
          if(!end)continue;
          const impact=Math.abs(motion.velocity.dot(fwdW)-other.velocity.dot(fwdW))*3.6;
          for(const m of bumperActions)signalBumper(m,end,impact,toLead,fwdW,upW,rightW);
          if(queuedDoor||doorTimer>0||doorCooldown>0)continue;
          let driver=null;
          if(stockDoor){
            if(end!=='front')continue;
          }else{
            for(const m of bumperDoors){
              if(m.a.trigger!==end||impact<m.a.impact||!pulse(m))continue;
              m.bumperCycle=true;
              // Mirrored actuators open together but only one spring drives the chassis.
              if(!driver||m.a.delay<driver.a.delay||
                 (m.a.delay===driver.a.delay&&m.a.power>driver.a.power))driver=m;
            }
            if(!driver)continue;
          }
          const leadLat=relCenter.subVectors(other.position,trackFrame.pos).dot(trackFrame.R);
          doorOvertakeDir=leadLat<=0?1:-1;
          if(driver)bank?.bumper(driver);
          doorPower=driver?powerScale(driver.a.power):1;
          queuedDoor={driver};
        }
      }
      if(queuedDoor&&(!queuedDoor.driver||queuedDoor.driver.elapsed>=queuedDoor.driver.a.delay)){
        const kick=12.5*doorPower;
        doorAssist=(assistedKick(queuedDoor.driver,kick,mass,doorOvertakeDir*vLin.dot(trackFrame.R))-kick)/panelTime;
        queuedDoor=null;
        doorTimer=doorDuration;
        doorCooldown=MODS.doors.doorCooldown;
        body.applyImpulse(_tmpVecA.copy(trackFrame.R).multiplyScalar(doorOvertakeDir*mass*kick),true);
        if(trackSpline?.isLoop)tireWear=Math.max(0,tireWear-.02*Math.min(1,doorPower*doorPower));
      }
      let doorOpenAngle=0;
      if(doorTimer>0){
        doorActive=true;
        const elapsed=doorDuration-doorTimer;
        doorTimer=Math.max(0,doorTimer-dt);
        if(stockDoor)doorOpenAngle=1.18*doorFraction(elapsed);

        if (trackFrame && !trackFrame.isGap) {
          if (elapsed < 0.24) {
            // The default spring (65) reproduces the stock lateral thrust.
            const latF = doorOvertakeDir * mass * (68.0 * doorPower+doorAssist*Math.min(1,(panelTime-elapsed)/dt));
            body.addForce(
              {
                x: trackFrame.R.x * latF,
                y: trackFrame.R.y * latF,
                z: trackFrame.R.z * latF,
              },
              true
            );
          } else {
            // 阶段 2：收回车门同时干脆刹住横向滑移速度，稳稳锁定在新超车道直行！
            const vLatNow = vLin.dot(trackFrame.R);
            const dampF = THREE.MathUtils.clamp(-vLatNow * mass * 14.0, -mass * 48, mass * 48);
            body.addForce(
              { x: trackFrame.R.x * dampF, y: trackFrame.R.y * dampF, z: trackFrame.R.z * dampF },
              true
            );
          }
          // 变道期间保持车头顺直对齐赛道切线 T，绝不打转甩尾
          const yawErrD = trackEnd * fwdW.dot(trackFrame.R);
          const yawRateD = vAng.dot(trackFrame.U);
          const stabT = THREE.MathUtils.clamp((yawErrD * 28.0 - yawRateD * 6.5) * mass, -mass * 26, mass * 26);
          body.addTorque(
            { x: trackFrame.U.x * stabT, y: trackFrame.U.y * stabT, z: trackFrame.U.z * stabT },
            true
          );
        }
      }

      doorsGroup.visible=doorOpenAngle>0;
      if (modVisuals.doorPivots) {
        for (const dp of modVisuals.doorPivots) {
          dp.pivot.rotation.y = dp.side * doorOpenAngle;
        }
      }
    }

    // 8. Closed-Loop F1 Speed Booster Pads (仅在未完赛且未进站时激活加速带；跑满圈数完赛后自动关闭并平滑减速停稳！)
    // 加速带上限叠加「有效尾流增益 (+12 km/h)」，彻底消除原先统一限速把前后车强行拉平、吞掉尾流超车的问题！
    let boostActive = false;
    if (trackFrame && trackSpline && trackSpline.isLoop && trackSpline.boostZones && !isFinished && pitState === 'none' && groundedCount >= 2) {
      for (const bz of trackSpline.boostZones) {
        if (trackFrame.s >= bz.a && trackFrame.s <= bz.b) {
          const vAlongT = vLin.dot(trackFrame.T);
          const effTargetSpd = bz.targetSpeed + (real?0:effDraftFactor * padSpeedBonus);
          if (vAlongT < effTargetSpd) {
            boostActive = true;
            const deficit = Math.min(1.0, (effTargetSpd - vAlongT) / 14.0);
            const fBoost = mass * bz.accel * (0.45 + 0.55 * deficit);
            body.addForce(
              {
                x: trackFrame.T.x * fBoost,
                y: trackFrame.T.y * fBoost,
                z: trackFrame.T.z * fBoost,
              },
              true
            );
          }
          break;
        }
      }
    }

    // 8.5 F1 Tire Wear & 2-Lane Multi-Box Pit Lane State Machine (Fast Lane 过车道 + Working Lane 专属车位精确停正!)
    if (trackFrame && trackSpline && trackSpline.isLoop && !isFinished) {
      // 1) 轮胎磨损累计（行驶里程 + 左右转弯横向载荷 + 横移侧滑重点额外扣胎耗 + 蹭护栏；车前新鲜空气时胎耗降低 20%！）
      if (groundedCount >= 2 && speed > 1.5 && pitState === 'none') {
        const vLatAbs = Math.abs(vLin.dot(rightW));
        const slipRatio = vLatAbs / Math.max(4.0, speed);
        const turnLoad = Math.abs(vAng.dot(upW)) + Math.abs(trackFrame.curvature || 0) * speed * 0.45;
        const turnPenalty = Math.min(0.65, turnLoad * 0.24);
        const slidePenalty = vLatAbs > 0.6 ? Math.min(2.4, vLatAbs * 0.14 + slipRatio * 1.65) : 0.0;
        // 向墙面挤压力大小（完全不影响速度，仅作用于胎耗！）：
        // 综合 1) 真实护栏法向冲量 wallImpulseSum/(mass*dt)、2) 持续压墙深度 wallPenDepth、3) 旁车夹击压迫力度
        let wallPenalty = 0.0;
        if (rubbingWall !== 0) {
          const wallNormalAcc = wallImpulseSum / Math.max(1e-4, mass * dt);
          const penPressure = Math.min(1.0, wallPenDepth / 0.045);
          let wallPressure = Math.min(2.2, wallNormalAcc / 45.0 + penPressure * 0.75);
          // 若另一侧紧贴着并行的车把本车死死夹压在墙上，按贴近挤压程度叠加额外夹击压迫力！
          if (otherList.length > 0) {
            let maxPinch = 0.0;
            for (let oi = 0; oi < otherList.length; oi++) {
              toLead.subVectors(otherList[oi].position, pThree);
              const longD = Math.abs(toLead.dot(trackFrame.T));
              if (longD < 3.5) {
                // rubbingWall = +1 (压右墙) 时，旁车在左侧 (toLead·R < 0)；rubbingWall = -1 (压左墙) 时，旁车在右侧 (toLead·R > 0)
                const latSide = toLead.dot(trackFrame.R);
                if (latSide * rubbingWall < 0) {
                  const sideDist = Math.abs(latSide);
                  if (sideDist < 2.15) {
                    const p = THREE.MathUtils.clamp((2.15 - sideDist) / 0.65, 0, 1);
                    if (p > maxPinch) maxPinch = p;
                  }
                }
              }
            }
            wallPressure += maxPinch * 1.15;
          }
          // 轻蹭墙约 +40%，高速重压墙约 +120%，被旁车死死夹在墙上最高 +270%（纯胎耗惩罚，零减速影响！）
          wallPenalty = 0.35 + Math.min(2.75, wallPressure) * 0.85;
        }
        // 干净空气只影响轮胎磨损，8 秒达到最大省胎效果。
        if (draftFactor < 0.05) {
          cleanAirTime = Math.min(8.0, cleanAirTime + dt);
        } else {
          cleanAirTime = Math.max(0.0, cleanAirTime - dt * 5.0);
        }
        const cleanAirBonus = Math.min(1.0, cleanAirTime / 8.0); // 0..1
        const freshAirWearMult = draftFactor < 0.05 ? (0.80 - 0.10 * cleanAirBonus) : 1.0;
        const wearDelta = speed * dt * 0.000145 * wearFactor * compoundWearRate * freshAirWearMult * (1.0 + turnPenalty + slidePenalty + wallPenalty);
        tireWear = Math.max(0.0, tireWear - wearDelta);
      }

      // 2) 双车道多车位 F1 维修区状态机（Fast Lane 过车 -> 临近自己车位斜切入 Working Lane -> 厘米级精确锁停中心 -> 切回 Fast Lane 出站）
      if (pz && effTrackHW) {
        const sCur = trackFrame.s;
        relCenter.subVectors(pThree, trackFrame.pos);
        const curLat = relCenter.dot(trackFrame.R);
        const fastLaneLat = effTrackHW + pz.fastLaneOffset;
        const boxLaneLat = effTrackHW + pz.boxLaneOffset;
        // 找到本车专属的 Pit Box 中心坐标 myBoxS
        const myBox = (pz.boxes && pz.boxes.find((b) => b.carIdx === carIdx)) || (pz.boxes && pz.boxes[0]);
        const myBoxS = myBox ? myBox.centerS : 563.0;
        const distToBox = myBoxS - sCur;

        // 严格入口判定线：只有在经过维修区入口线之前 (sCur <= pz.entryStart + 2.0) 已预约 BOX 才切入！
        // 若已错过入口才点 BOX，本圈绝不穿墙，保留预约至下一圈进站！
        if (pitState === 'none' && pitRequested && sCur >= pz.guideStart && sCur <= pz.entryStart + 2.0) {
          pitState = 'entering';
          pitPhaseTimer = 0;
        } else if (pitState !== 'none' && sCur < 40) {
          // 越过发车线即强制退出任何维修区状态，绝不卡死在主道上！
          pitState = 'none';
          pitPhaseTimer = 0;
        } else if (pitState === 'entering' && sCur >= pz.laneStart && sCur <= pz.laneEnd) {
          pitState = 'in_pit';
          pitPhaseTimer = 0;
        } else if (pitState === 'in_pit' && distToBox <= 5.2) {
          pitState = 'pulling_in';
          pitPhaseTimer = 0;
        } else if (pitState === 'pulling_in' && (distToBox <= 0.55 || pitPhaseTimer > 2.0)) {
          pitState = 'stopping';
          // 仅更换轮胎种类不额外加时；改动配重/质心/改装件才额外 +1.0s！
          servicePlan = planService();
          const extraSwapTime = servicePlan.extra;
          pitStopDuration = pz.stopDur + extraSwapTime;
          pitStopTimer = pitStopDuration;
          pitPhaseTimer = 0;
          pitHoldTimer = 0;
        } else if (pitState === 'pulling_out' && sCur >= pz.laneEnd) {
          pitState = 'exiting';
          pitPhaseTimer = 0;
        } else if (pitState === 'exiting' && ((sCur >= pz.exitEnd - 0.8 && curLat < effTrackHW - 0.65) || sCur < 40)) {
          pitState = 'none';
          pitPhaseTimer = 0;
        }

        if (pitState !== 'none') {
          pitPhaseTimer += dt;
          const vAlongT = vLin.dot(trackFrame.T);
          const vAlongR = vLin.dot(trackFrame.R);
          // 精确坡度重力前馈补偿（彻底消除 F1 重力环道 +0.34 上坡重力把进站车拉停卡死的 Bug！）
          const slopeGravityFF = 42.0 * trackFrame.T.y * mass;
          let targetLat = fastLaneLat;
          let targetSpd = 28.0; // 干脆利落的 100 km/h 维修区过车道限速
          let desiredSlopeR = 0.0; // 真实切线转向角 tan(theta) = dLat/ds（彻底告别难看的平移！）

          if (pitState === 'entering') {
            // 真实 F1 斜向切入 Fast Lane：车身沿余弦路径切线自然右转 ~22°，入道后平滑回正
            const uEnt = THREE.MathUtils.clamp((sCur - pz.entryStart) / Math.max(1, pz.laneStart - pz.entryStart), 0, 1);
            const startLatE = effTrackHW - 0.65;
            if (sCur < pz.entryStart) {
              targetLat = startLatE;
              desiredSlopeR = THREE.MathUtils.clamp((startLatE - curLat) * 0.08, -0.30, 0.30);
            } else {
              const smoothE = 0.5 * (1.0 - Math.cos(Math.PI * uEnt));
              targetLat = startLatE + (fastLaneLat - startLatE) * smoothE;
              const dLatDs = ((fastLaneLat - startLatE) * Math.PI * 0.5 / Math.max(1, pz.laneStart - pz.entryStart)) * Math.sin(Math.PI * uEnt);
              desiredSlopeR = THREE.MathUtils.clamp(dLatDs, -0.45, 0.45);
            }
            targetSpd = 32.0;
          } else if (pitState === 'in_pit') {
            targetLat = fastLaneLat;
            desiredSlopeR = THREE.MathUtils.clamp((fastLaneLat - curLat) * 0.12, -0.25, 0.25);
            targetSpd = 28.0;
          } else if (pitState === 'pulling_in') {
            // 真实 F1 右转切入车位：车身自然右转 ~32° 切入 Working Lane，临近停靠线平滑回正至 0°！
            const pullLen = 5.8;
            const uIn = THREE.MathUtils.clamp(1.0 - distToBox / pullLen, 0, 1);
            const smoothIn = 0.5 * (1.0 - Math.cos(Math.PI * uIn));
            targetLat = fastLaneLat + (boxLaneLat - fastLaneLat) * smoothIn;
            const dLatDs = ((boxLaneLat - fastLaneLat) * Math.PI * 0.5 / pullLen) * Math.sin(Math.PI * uIn);
            desiredSlopeR = THREE.MathUtils.clamp(dLatDs, -0.62, 0.62);
            targetSpd = THREE.MathUtils.clamp(distToBox * 3.2, 4.5, 22.0);
          } else if (pitState === 'stopping') {
            // 定时换胎 + 厘米级精确锁停在专属 Pit Box 正中心 (myBoxS, boxLaneLat, 航向 0° 回正)！
            const sErr = myBoxS - sCur;
            const latErrBox = boxLaneLat - curLat;
            // 仅当车身已停稳在专属车位范围内（或超过 0.55s 防卡死兜底）才开始换胎倒计时，绝不在车位外换胎！
            if ((Math.abs(sErr) < 1.35 && Math.abs(latErrBox) < 0.95) || pitPhaseTimer > 0.55) {
              pitStopTimer -= dt;
            }
            const fLongLock = slopeGravityFF + THREE.MathUtils.clamp((sErr * 64.0 - vAlongT * 22.0) * mass, -mass * 125, mass * 125);
            const fLatLock = THREE.MathUtils.clamp((latErrBox * 64.0 - vAlongR * 22.0) * mass, -mass * 125, mass * 125);
            body.addForce(
              {
                x: trackFrame.T.x * fLongLock + trackFrame.R.x * fLatLock,
                y: trackFrame.T.y * fLongLock + trackFrame.R.y * fLatLock,
                z: trackFrame.T.z * fLongLock + trackFrame.R.z * fLatLock,
              },
              true
            );
            if (Math.abs(sErr) < 0.08 && Math.abs(latErrBox) < 0.08 && speed < 0.8) {
              body.setLinvel({ x: vLin.x * 0.45, y: vLin.y, z: vLin.z * 0.45 }, true);
            }
            const yawErrS = fwdW.dot(trackFrame.R);
            const yawRateS = vAng.dot(trackFrame.U);
            const lockT = THREE.MathUtils.clamp((yawErrS * 38.0 - yawRateS * 9.5) * mass, -mass * 34, mass * 34);
            body.addTorque(
              { x: trackFrame.U.x * lockT, y: trackFrame.U.y * lockT, z: trackFrame.U.z * lockT },
              true
            );

            if (pitStopTimer <= 0) {
              tireWear = 1.0;       // 换上 100% 全新轮胎！
              cleanAirTime = 0;     // 进站换胎后重置干净空气散热
              pitRequested = false; // 清除进站预约
              pitStopTimer = 0;
              // 若开启了进站预配（仅换胎 0s 加时 / 改配重或改装件 +1.0s），在此瞬间热切换（零 WASM 碰撞体增删！）
              // Freeze the work order at box entry. Edits made during
              // service are for the next stop and cannot change this bill.
              if (servicePlan?.setup?.enabled) {
                const {setup,patch,extra}=servicePlan;
                const wheelChanged=patch.wheel && patch.wheel!==curWheelId;
                for(const key of Object.keys(installedCom)) if(key in patch) installedCom[key]=patch[key];
                if(extra || wheelChanged) applyLiveSetup(patch, raceTime, springFiredRef);
                if(nextPitSetup===setup) nextPitSetup.enabled=false;
                pitSwapJustDone=extra?'setup':wheelChanged?'tire':'renew';
              }
              servicePlan=null;

              // F1 真实「安全放行（Safe Release）」棒棒糖检测：
              // 收紧为真正会侧面相撞的 (-7.5m..+3.8m) 窗口、最长按住 0.40s，既防硬插又绝不人为拉开大差距！
              let fastLaneBusy = false;
              if (otherList.length > 0 && pitHoldTimer < 0.40) {
                for (let oi = 0; oi < otherList.length; oi++) {
                  const oPos = otherList[oi].position;
                  toLead.subVectors(oPos, pThree);
                  const longOff = toLead.dot(trackFrame.T);
                  if (longOff > -7.5 && longOff < 3.8) {
                    relCenter.subVectors(oPos, trackFrame.pos);
                    const oLat = relCenter.dot(trackFrame.R);
                    if (oLat > effTrackHW - 0.25 && oLat < effTrackHW + pz.dividerOffset + 0.45) {
                      fastLaneBusy = true;
                      break;
                    }
                  }
                }
              }
              if (fastLaneBusy) {
                pitHoldTimer += dt;
              } else {
                pitPhaseTimer = 0;
                pitHoldTimer = 0;
                pitState = 'pulling_out';
              }
            }
          } else if (pitState === 'pulling_out') {
            // 真实 F1 左转出位：车身自然左转 ~30° 驶出车位汇入 Fast Lane，汇入后平滑回正！
            const outLen = 5.4;
            const distOut = Math.max(0, sCur - myBoxS);
            const uOut = THREE.MathUtils.clamp(distOut / outLen, 0, 1);
            const smoothOut = 0.5 * (1.0 - Math.cos(Math.PI * uOut));
            targetLat = boxLaneLat + (fastLaneLat - boxLaneLat) * smoothOut;
            const dLatDs = ((fastLaneLat - boxLaneLat) * Math.PI * 0.5 / outLen) * Math.sin(Math.PI * uOut);
            desiredSlopeR = THREE.MathUtils.clamp(dLatDs, -0.58, 0.58);
            targetSpd = 28.0;
          } else if (pitState === 'exiting') {
            // 提前 3.5m 完成左转汇入主道（在灰色外墙收口前就稳稳回到主道内侧，彻底杜绝出站撞墙翻飞！）
            const mergeLen = Math.max(4.0, (pz.exitEnd - 3.5) - pz.laneEnd);
            const uExit = THREE.MathUtils.clamp((sCur - pz.laneEnd) / mergeLen, 0, 1);
            const smoothEx = 0.5 * (1.0 - Math.cos(Math.PI * uExit));
            const mainTargetLat = Math.max(0.0, effTrackHW * 0.35);
            targetLat = fastLaneLat + (mainTargetLat - fastLaneLat) * smoothEx;
            const dLatDs = uExit < 1.0
              ? ((mainTargetLat - fastLaneLat) * Math.PI * 0.5 / mergeLen) * Math.sin(Math.PI * uExit)
              : 0.0;
            desiredSlopeR = THREE.MathUtils.clamp(dLatDs, -0.45, 0.45);
            targetSpd = 40.0;
          }

          // 进出站全流程单列队列与过车道避让（entering / in_pit / pulling_out / exiting）：
          // 1) 进站/过车道 (entering / in_pit)：若前车正右转入位则主动靠过车道左侧贴边绕过；若同道紧跟则平滑控距排成单列，绝不追尾把 1 号位前车顶飞！
          // 2) 出站/汇出 (pulling_out / exiting)：微调纵距排成高速一字纵队依次汇入主道，彻底杜绝并排挤飞！
          if ((pitState === 'entering' || pitState === 'in_pit' || pitState === 'pulling_out' || pitState === 'exiting') && otherList.length > 0) {
            const isEntryPhase = pitState === 'entering' || pitState === 'in_pit';
            const scanDist = isEntryPhase ? 8.5 : 7.5;
            let minAheadDist = Infinity;
            let aheadTurningRightIntoBox = false;
            for (let oi = 0; oi < otherList.length; oi++) {
              const oPos = otherList[oi].position;
              toLead.subVectors(oPos, pThree);
              const longAhead = toLead.dot(trackFrame.T);
              if (longAhead > 0.10 && longAhead < scanDist) {
                relCenter.subVectors(oPos, trackFrame.pos);
                const oLat = relCenter.dot(trackFrame.R);
                // 进站过车道前方若有车正往右侧工位切入 (oLat 偏向 dividerOffset 右侧)，后车可借加宽的 3.51m 过车道靠左丝滑绕行！
                if (pitState === 'in_pit' && oLat > effTrackHW + pz.dividerOffset - 0.65 && oLat < effTrackHW + pz.boxLaneOffset + 0.5) {
                  aheadTurningRightIntoBox = true;
                }
                const nearSameCorridor = Math.abs(oLat - targetLat) < 2.25 || Math.abs(oLat - curLat) < 2.05;
                if (oLat > effTrackHW - 1.4 && nearSameCorridor && longAhead < minAheadDist) {
                  minAheadDist = longAhead;
                }
              }
            }
            if (aheadTurningRightIntoBox && pitState === 'in_pit') {
              // 主动靠加宽过车道最左侧 (fastLaneLat - 0.60m) 绕过正在入位的前车，零刮蹭、不减速！
              targetLat = Math.max(effTrackHW + 1.05, fastLaneLat - 0.60);
              desiredSlopeR = THREE.MathUtils.clamp((targetLat - curLat) * 0.14, -0.25, 0.25);
            }
            const followThreshold = isEntryPhase ? 7.2 : 5.2;
            if (minAheadDist < followThreshold) {
              // 进站阶段留足减速余量；出站阶段采用紧密车头贴车尾队列（最低保持 74%~82% 速度，绝不暴降到 17m/s 人为拉大出站差距！）
              const gapScale = isEntryPhase
                ? THREE.MathUtils.clamp((minAheadDist - 3.6) / 3.6, 0.35, 1.0)
                : THREE.MathUtils.clamp(0.76 + ((minAheadDist - 3.6) / 1.6) * 0.24, 0.74, 1.0);
              targetSpd *= gapScale;
              // 若出位时过车道正有前车贴身，略缓切入过车道，顺滑排到前车正后方
              if (pitState === 'pulling_out' && minAheadDist < 4.4 && curLat > effTrackHW + pz.dividerOffset - 0.1) {
                targetLat = Math.max(targetLat, effTrackHW + pz.dividerOffset + 0.25);
              }
            }
          }

          if (pitState !== 'stopping') {
            // 按真实转向角构造目标朝向 desiredFwd = normalize(T + desiredSlopeR * R)，车头真正转向而不是螃蟹平移！
            const normInv = 1.0 / Math.hypot(1.0, desiredSlopeR);
            const desFwdT = normInv;
            const desFwdR = desiredSlopeR * normInv;
            // 计算当前车头 fwdW 相对目标朝向 desiredFwd 的偏航角正弦误差（右手系 +U 转左、-U 转右）
            const curFwdT = fwdW.dot(trackFrame.T);
            const curFwdR = fwdW.dot(trackFrame.R);
            const yawErrTurn = curFwdR * desFwdT - curFwdT * desFwdR;
            const yawRateP = vAng.dot(trackFrame.U);
            const pitStabT = THREE.MathUtils.clamp((yawErrTurn * 46.0 - yawRateP * 9.5) * mass, -mass * 42, mass * 42);
            body.addTorque(
              { x: trackFrame.U.x * pitStabT, y: trackFrame.U.y * pitStabT, z: trackFrame.U.z * pitStabT },
              true
            );

            // 横向轨迹精准跟踪（沿真实速度切线配合横向阻尼，自然顺着车头滚动过弯，绝不发飘或撞墙）
            const latErr = targetLat - curLat;
            const targetLatVel = vAlongT * desiredSlopeR;
            const fLatGuide = THREE.MathUtils.clamp((latErr * 28.0 + (targetLatVel - vAlongR) * 11.0) * mass, -mass * 85, mass * 85);
            const spdErr = targetSpd - vAlongT;
            const fLongCtrl = slopeGravityFF + THREE.MathUtils.clamp(spdErr * 11.0 * mass, -mass * 105, mass * 95);
            body.addForce(
              {
                x: trackFrame.R.x * fLatGuide + trackFrame.T.x * fLongCtrl,
                y: trackFrame.R.y * fLatGuide + trackFrame.T.y * fLongCtrl,
                z: trackFrame.R.z * fLatGuide + trackFrame.T.z * fLongCtrl,
              },
              true
            );
          }
        }
      }
    }

    if(bank){
      events.doors=doorActive;
      events.spring_paddle=wbPaddleTimer>0;
      events.slope_brake=braking&&!brakeNow;
      braking=brakeNow;
      events.magnet=magnetActive;
      events.ice=hasMod('ice')&&iceRemain<=0;
      bank.step(dt,pitState==='none'&&pitBeforeStep==='none'&&!isFinished&&raceTime>0,
        body,mass,fwdW,groundedCount,trackFrame,events);
      for(let i=0;i<bank.cells.length;i++){
        bankReadout[i].energy=bank.cells[i].energy;
        bankReadout[i].active=bank.cells[i].remaining>0&&!bank.cells[i].delay;
      }
      _telOut.stores=bankReadout;
    }
    // 9. Finish Braking (单程赛道冲线进停车区 OR F1 环道跑满圈数完赛后，平滑强力减速直至完全停稳)
    const shouldBrake = isFinished || (trackFrame && trackSpline && !trackSpline.isLoop && trackFrame.s > trackSpline.finishS);
    if (shouldBrake && speed > 0.05) {
      const brakeAcc = isFinished ? (15.0 + speed * 1.45) : (18.0 + speed * 2.2);
      const fBrake = Math.min(mass * 140, mass * brakeAcc);
      body.addForce(
        {
          x: (-vLin.x / speed) * fBrake,
          y: 0,
          z: (-vLin.z / speed) * fBrake,
        },
        true
      );
      if (speed < 1.2 && groundedCount >= 2) {
        body.setLinvel({ x: vLin.x * 0.85, y: vLin.y, z: vLin.z * 0.85 }, true);
        body.setAngvel({ x: av.x * 0.8, y: av.y * 0.8, z: av.z * 0.8 }, true);
      }
    }

    // 发车或进站设定的配重偏移持续影响走线与空中姿态。
    if (curWeightMass > 0.15 && pitState === 'none' && !isFinished) {
      const bScale = Math.min(1.0, curWeightMass / 6.0);
      if (groundedCount >= 2 && speed > 4.0) {
        const speedFac = Math.min(1.0, speed / 26.0);
        const latCarve = curComZ * bScale * speedFac * mass * 6.8;
        if (Math.abs(latCarve) > 0.01) {
          body.addForce({ x: rightW.x * latCarve, y: rightW.y * latCarve, z: rightW.z * latCarve }, true);
        }
        const pitchTrim = -curComX * bScale * speedFac * mass * 2.2;
        if (Math.abs(pitchTrim) > 0.01) {
          body.addTorque({ x: rightW.x * pitchTrim, y: rightW.y * pitchTrim, z: rightW.z * pitchTrim }, true);
        }
      } else if (groundedCount === 0) {
        const airPitchT = -curComX * bScale * mass * 3.8;
        const airRollT = -curComZ * bScale * mass * 2.6;
        body.addTorque(
          {
            x: rightW.x * airPitchT + fwdW.x * airRollT,
            y: rightW.y * airPitchT + fwdW.y * airRollT,
            z: rightW.z * airPitchT + fwdW.z * airRollT,
          },
          true
        );
      }
    }

    // 相对当前赛道法线判断是否真正翻车（360° 过山车倒立过环时 upW 与 trackFrame.U 同向，不算翻车！）
    _telOut.groundedCount = groundedCount;
    _telOut.comX = curComX;
    _telOut.comY = curComY;
    _telOut.comZ = curComZ;
    _telOut.isFlipped = trackFrame ? upW.dot(trackFrame.U) < 0.2 : upW.y < 0.2;
    _telOut.rubbingWall = rubbingWall;
    _telOut.wallPressNorm = rubbingWall !== 0
      ? Math.min(2.2, 0.7 + (wallImpulseSum / Math.max(1e-4, mass * dt)) / 42.0 + wallPenDepth * 16.0)
      : 0;
    draftStrength = effDraftFactor;
    _telOut.draftFactor = draftFactor;
    _telOut.cleanAirTime = cleanAirTime;
    _telOut.iceRemain = iceRemain;
    _telOut.magnetActive = magnetActive;
    _telOut.doorActive = doorActive;
    _telOut.boostActive = boostActive;
    _telOut.speedKmh = speed * 3.6;
    _telOut.tireWear = tireWear;
    _telOut.pitState = pitState;
    _telOut.pitRequested = pitRequested;
    _telOut.pitStopRemain = Math.max(0, pitStopTimer);
    _telOut.pos.copy(pThree);
    _telOut.quat.copy(qThree);
    _telOut.fwd.copy(fwdW);
    _telOut.up.copy(upW);
    _telOut.right.copy(rightW);
    return _telOut;
  }

  syncPose(1.0);
  if(options.windTunnel){
    rootGroup.position.y=-belt;
    if(facet)settleImport(facet.body,wheelMeshes,belt);
    else wheelMeshes.forEach(settleWheel);
    for(const wheel of wheelMeshes)wheel.position.y-=belt;
  }

  return {
    body,
    // Garage edits only. Never carry a running car's wear or pit state
    // into a new race. Align all interpolation samples before the next draw.
    placeOnGrid(frame,offset,roadHandle,multi){
      restoreShell();if(skins){skins.reset();updateSkin()}
      trackColliderHandle=roadHandle;
      if(multi&&!updateDraft)updateDraft=createDraftFlow(rootGroup,profile,carIdx);
      startPos.copy(frame.pos).addScaledVector(frame.U,rideH).addScaledVector(frame.R,offset);
      startQuat.setFromRotationMatrix(rotMat.makeBasis(frame.T,frame.U,frame.R));
      body.setTranslation(startPos,true);
      body.setRotation(startQuat,true);
      for(const pos of [prevPos,currPos,interpPos,visualPos])pos.copy(startPos);
      for(const quat of [prevQuat,currQuat,interpQuat,visualQuat])quat.copy(startQuat);
      syncPose(1);
    },
    previewGrid(from,amount){
      prevPos.lerpVectors(from.position,startPos,amount);
      prevQuat.slerpQuaternions(from.rotation,startQuat,amount);
      currPos.copy(prevPos);visualPos.copy(prevPos);
      currQuat.copy(prevQuat);visualQuat.copy(prevQuat);
      syncPose(1);
    },
    rootGroup,paintMat,mechanismRig,
    get skinSnapshot(){return skins?.snapshot()},
    get fragment(){
      return cut?.piece.visible?[...cut.piece.position.toArray(),...cut.piece.quaternion.toArray()]:undefined;
    },
    tunnelDoors,measureAero,prepareCut, get shellRemoved(){return shellRemoved||skinLoss>0},
    wheelMeshes,
    wheelAnchors, wheelSize, fitWheel, bayFit, bandMaterial, contactShadowMesh,
    detachable: !facet || facet.radii.every(r => r > 0),
    get pitDuration() { return pitStopDuration; },
    get pitRemaining() { return pitStopTimer; },
    serviceHeight(id) {
      const spec = facet ? wheelSpec : WHEELS[id] || wheelSpec;
      return spec.radius + spec.restLen * 0.65;
    },
    halfW: profile.width * 0.5,
    halfL: profile.length * 0.5,
    capturePrevPose,
    captureCurrPose,
    syncPose,
    applyRemoteSnapshot,
    syncRemotePose,
    applyForces,
    requestPit(flag) {
      if (pitState === 'none') pitRequested = !!flag;
    },
    isPitRequested: () => pitRequested,
    getPitState: () => pitState,
    isPitting: () => pitState !== 'none',
    getTireWear: () => tireWear,
    getWheelType: () => curWheelId,
    getActiveMods: () => activeMods.slice(),
    getCurrentSetup: () => ({
      weightMass: curWeightMass, comX: curComX, comY: curComY, comZ: curComZ,
      wheel: curWheelId, mods: activeMods.slice(),
    }),
    setNextPitSetup(setup) {
      if (!setup) {
        nextPitSetup = null;
        return;
      }
      const next = { ...setup };
      if (Array.isArray(setup.mods)) next.mods = [...setup.mods];
      nextPitSetup = next;
    },
    getNextPitSetup: () => servicePlan ? servicePlan.setup : nextPitSetup,
    getInstalledSetup: installedSetup,
    getPitPlan: planService,
    hasPendingSetup: () => !!nextPitSetup?.enabled,
    syncInstalledSetup(setup){
      for(const key of Object.keys(installedCom)) installedCom[key]=setup[key];
      applyLiveSetup(setup,0,null);
    },
    consumePitSwapFlag() {
      const f = pitSwapJustDone;
      pitSwapJustDone = null;
      return f;
    },
    getMass: () => cachedTotalMass,
    retireVisualAndSleep() {
      // DNF 时仅隐藏 3D 模型并休眠禁用刚体，不在比赛过程中调用 world.removeRigidBody 破坏 Rapier WASM 内部 Arena！
      rootGroup.visible = false;
      contactShadowMesh.visible = false;
      wheelMeshes.forEach((m) => { m.visible = false; });
      try {
        body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        body.setTranslation({ x: 0, y: -999, z: 0 }, false);
        if (typeof body.setEnabled === 'function') body.setEnabled(false);
      } catch {}
    },
    dispose() {
      mechanismRig?.dispose();
      const disposeObj = (obj) => {
        obj.traverse((child) => {
          if (child.isMesh && !child.userData.facetShared) {
            if (child.geometry) child.geometry.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m && m.dispose());
            } else if (child.material) {
              child.material.dispose();
            }
          }
        });
      };
      for (const band of bands) {
        band.removeFromParent();
        band.geometry.dispose();
      }
      for (const ink of inks.values()) ink.dispose();
      skins?.dispose();
      if(cut)disposeCutGeometry(cut.keep,cut.piece);
      if(debrisBody)world.removeRigidBody(debrisBody);
      scene.remove(rootGroup);
      disposeObj(rootGroup);
      if(facet){paintMat.dispose();carbonMat.dispose()}
      scene.remove(contactShadowMesh);
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      wheelMeshes.forEach((m) => {
        scene.remove(m);
        disposeObj(m);
      });
      try {
        world.removeRigidBody(body);
      } catch {
        // ignore if WASM world was already freed or poisoned
      }
    },
  };
}

/**
 * Post-step Car-to-Car Non-Overlap Resolver:
 * Guarantees two cars squeezed side-by-side between guardrails (or during high-force lane changes)
 * NEVER clip/interpenetrate each other, while respecting guardrail walls and zero-bounce smoothness!
 */
const _sepPosA = new THREE.Vector3();
const _sepPosB = new THREE.Vector3();
const _sepMid = new THREE.Vector3();
const _sepDelta = new THREE.Vector3();
const _sepVelA = new THREE.Vector3();
const _sepVelB = new THREE.Vector3();
const _sepFr = {
  s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
  T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
};
export function resolveCarPairSeparation(carA, carB, trackSpline, trackHw, sHint) {
  if (!carA || !carB || !trackSpline) return;
  // 正在进出维修区的车辆与主道车辆互不横向阻挡，防止 5 车混战时把进站车死死夹在主道进不去！
  if ((carA.isPitting && carA.isPitting()) !== (carB.isPitting && carB.isPitting())) return;
  const tA = carA.body.translation();
  const tB = carB.body.translation();
  _sepPosA.set(tA.x, tA.y, tA.z);
  _sepPosB.set(tB.x, tB.y, tB.z);
  _sepDelta.subVectors(_sepPosB, _sepPosA);
  // Fast broad-phase reject
  if (_sepDelta.lengthSq() > 16.0) return;

  _sepMid.set((tA.x + tB.x) * 0.5, (tA.y + tB.y) * 0.5, (tA.z + tB.z) * 0.5);
  const sMid = trackSpline.findNearestS(_sepMid, sHint);
  const fr = trackSpline.sampleInto ? trackSpline.sampleInto(sMid, _sepFr) : trackSpline.sample(sMid);
  if (fr.isGap) return;

  const dT = _sepDelta.dot(fr.T);
  const dR = _sepDelta.dot(fr.R);
  const dU = _sepDelta.dot(fr.U);

  const halfWA = carA.halfW || 0.75;
  const halfWB = carB.halfW || 0.75;
  const halfLA = carA.halfL || 1.72;
  const halfLB = carB.halfL || 1.72;

  // Only resolve TRUE side-by-side squeezes (Minimum Translation Vector must be lateral: penR < penT)!
  // Prevents rear-end bumper collisions (small penT, huge penR ~1.5m) from teleporting cars sideways like a fake lane-change!
  if (Math.abs(dU) > 0.80) return;
  const minLong = halfLA + halfLB - 0.10;
  const absT = Math.abs(dT);
  const minLat = halfWA + halfWB + 0.04;
  const absR = Math.abs(dR);

  if (Math.abs(dU) > 0.76) return;
  if (absT >= minLong) return;
  if (absR >= minLat) return;

  const penT = minLong - absT;
  const penR = minLat - absR;
  if (penR >= penT || penR > 0.65) return;
  const dirR = dR >= 0 ? 1 : -1; // direction from A to B along fr.R

  const mA = Math.max(0.5, carA.getMass ? carA.getMass() : 4.4);
  const mB = Math.max(0.5, carB.getMass ? carB.getMass() : 4.4);
  const invA = 1.0 / mA;
  const invB = 1.0 / mB;
  const invSum = invA + invB;

  // 1) Inelastic relative lateral velocity cancellation (e = 0, zero bounce/jitter!)
  const lvA = carA.body.linvel();
  const lvB = carB.body.linvel();
  _sepVelA.set(lvA.x, lvA.y, lvA.z);
  _sepVelB.set(lvB.x, lvB.y, lvB.z);
  const vRelR = (_sepVelB.dot(fr.R) - _sepVelA.dot(fr.R)) * dirR; // < 0 means squeezing toward each other
  if (vRelR < -0.005) {
    const jn = (-vRelR) / invSum;
    const jVecX = fr.R.x * dirR * jn;
    const jVecY = fr.R.y * dirR * jn;
    const jVecZ = fr.R.z * dirR * jn;
    carA.body.applyImpulse({ x: -jVecX, y: -jVecY, z: -jVecZ }, true);
    carB.body.applyImpulse({ x:  jVecX, y:  jVecY, z:  jVecZ }, true);
  }

  // 2) Guardrail-aware Split-Impulse position separation (never pushes either car through its guardrail!)
  _sepVelA.subVectors(_sepPosA, fr.pos);
  _sepVelB.subVectors(_sepPosB, fr.pos);
  const latA = _sepVelA.dot(fr.R);
  const latB = _sepVelB.dot(fr.R);
  const effHw = trackHw * (fr.widthMult || 1.0);
  const wallLimitA = Math.max(0, effHw - halfWA);
  const wallLimitB = Math.max(0, effHw - halfWB);
  // Available room for A to move along -dirR, and for B to move along +dirR
  const availA = Math.max(0, dirR > 0 ? (latA + wallLimitA) : (wallLimitA - latA));
  const availB = Math.max(0, dirR > 0 ? (wallLimitB - latB) : (latB + wallLimitB));

  let pushA = penR * (invA / invSum);
  let pushB = penR * (invB / invSum);
  if (pushA > availA) {
    const overflow = pushA - availA;
    pushA = availA;
    pushB = Math.min(availB, pushB + overflow);
  }
  if (pushB > availB) {
    const overflow = pushB - availB;
    pushB = availB;
    pushA = Math.min(availA, pushA + overflow);
  }

  if (pushA > 1e-4) {
    _sepPosA.addScaledVector(fr.R, -dirR * pushA);
    carA.body.setTranslation({ x: _sepPosA.x, y: _sepPosA.y, z: _sepPosA.z }, true);
  }
  if (pushB > 1e-4) {
    _sepPosB.addScaledVector(fr.R, dirR * pushB);
    carB.body.setTranslation({ x: _sepPosB.x, y: _sepPosB.y, z: _sepPosB.z }, true);
  }

  // If track is physically narrower than 2 car widths so both are pinned against walls,
  // gently stagger the trailing car back along -T instead of allowing visual clipping!
  const remPen = penR - (pushA + pushB);
  if (remPen > 0.01) {
    const stagger = Math.min(0.08, remPen * 0.6);
    if (dT >= 0) {
      // A is trailing B -> nudge A slightly back
      _sepPosA.addScaledVector(fr.T, -stagger);
      carA.body.setTranslation({ x: _sepPosA.x, y: _sepPosA.y, z: _sepPosA.z }, true);
    } else {
      // B is trailing A -> nudge B slightly back
      _sepPosB.addScaledVector(fr.T, -stagger);
      carB.body.setTranslation({ x: _sepPosB.x, y: _sepPosB.y, z: _sepPosB.z }, true);
    }
  }
}
