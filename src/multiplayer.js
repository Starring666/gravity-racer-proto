/**
 * Paddock Link — Zero-Cost WebRTC Multiplayer Engine (src/multiplayer.js)
 *
 * Host-Authoritative Physics (120Hz Rapier3D on Host) + Smooth 30Hz Snapshot Sync to up to 4 Clients.
 * Empty seats among the 5-car grid are seamlessly filled by AI!
 * Lazy-loads PeerJS 1.5.4 from jsDelivr ONLY when creating/joining a room (0 KB cost in solo mode).
 */

const PEERJS_CDN = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let peerJsPromise = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerJsPromise) return peerJsPromise;
  peerJsPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PEERJS_CDN;
    s.async = true;
    s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS 加载失败')));
    s.onerror = () => {
      peerJsPromise = null;
      reject(new Error('无法连接联机组件 CDN，请检查网络'));
    };
    document.head.appendChild(s);
  });
  return peerJsPromise;
}

function genRoomCode() {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export function createMultiplayerManager(callbacks) {
  let role = 'solo'; // 'solo' | 'host' | 'client'
  let roomCode = '';
  let myPeerId = '';
  let mySlot = 0;
  let myName = '';
  let statusText = '离线 · 单人模式';
  let statusKind = 'idle'; // 'idle' | 'connecting' | 'live' | 'error'

  let peer = null;
  const hostConns = new Map(); // peerId -> DataConnection (Host only)
  let clientConn = null;       // DataConnection to Host (Client only)
  let lastSnapSentMs = 0;
  let lastComSentMs = 0;
  let connectWatchdog = null;

  // Authoritative 5-slot roster
  const slots = Array.from({ length: 5 }, (_, i) => ({
    idx: i,
    peerId: null,
    name: null,
    isHost: false,
    ready: false,
  }));

  function clearSlots() {
    for (let i = 0; i < 5; i++) {
      slots[i].peerId = null;
      slots[i].name = null;
      slots[i].isHost = false;
      slots[i].ready = false;
    }
  }

  function humanCount() {
    let n = 0;
    for (let i = 0; i < 5; i++) if (slots[i].peerId) n++;
    return n;
  }

  function findSlotByPeer(pid) {
    for (let i = 0; i < 5; i++) if (slots[i].peerId === pid) return i;
    return -1;
  }

  function findFirstFreeSlot() {
    for (let i = 0; i < 5; i++) if (!slots[i].peerId) return i;
    return -1;
  }

  function emitUi() {
    callbacks.onStateChange?.({
      role,
      roomCode,
      mySlot,
      myPeerId,
      myName,
      statusText,
      statusKind,
      humanCount: humanCount(),
      slots: slots.map((s) => ({ ...s })),
    });
  }

  function setStatus(text, kind = 'idle') {
    statusText = text;
    statusKind = kind;
    emitUi();
  }

  function broadcastToClients(msg) {
    if (role !== 'host') return;
    for (const conn of hostConns.values()) {
      if (conn && conn.open) {
        try { conn.send(msg); } catch {}
      }
    }
  }

  function sendToHost(msg) {
    if (role !== 'client' || !clientConn || !clientConn.open) return;
    try { clientConn.send(msg); } catch {}
  }

  function broadcastLobby() {
    if (role !== 'host') return;
    const payload = callbacks.getHostLobbyPayload ? callbacks.getHostLobbyPayload() : {};
    broadcastToClients({
      type: 'lobby',
      code: roomCode,
      slots: slots.map((s) => ({ ...s })),
      ...payload,
    });
    emitUi();
  }

  function cleanupPeer() {
    if (connectWatchdog) {
      clearTimeout(connectWatchdog);
      connectWatchdog = null;
    }
    for (const c of hostConns.values()) {
      try { c.close(); } catch {}
    }
    hostConns.clear();
    if (clientConn) {
      try { clientConn.close(); } catch {}
      clientConn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
  }

  function leaveRoom(reasonText = '已退出联机房') {
    const wasOnline = role !== 'solo';
    cleanupPeer();
    role = 'solo';
    roomCode = '';
    myPeerId = '';
    mySlot = 0;
    clearSlots();
    setStatus(wasOnline ? reasonText : '离线 · 单人模式', 'idle');
    if (wasOnline) {
      callbacks.onLeave?.(reasonText);
    }
  }

  async function hostRoom(playerName, attempt = 0) {
    cleanupPeer();
    clearSlots();
    myName = (String(playerName || '').trim() || 'HOST-01').slice(0, 12);
    role = 'host';
    roomCode = genRoomCode();
    setStatus('正在建立加密联机信道…', 'connecting');

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJS();
    } catch (err) {
      role = 'solo';
      roomCode = '';
      setStatus(err.message || '联机模块加载失败', 'error');
      return false;
    }

    return new Promise((resolve) => {
      const targetId = `gl3d-paddock-${roomCode}`;
      const p = new PeerCtor(targetId, { config: { iceServers: ICE_SERVERS } });
      peer = p;

      connectWatchdog = setTimeout(() => {
        if (role === 'host' && statusKind === 'connecting') {
          leaveRoom('信令服务器连接超时，请重试');
          setStatus('信令连接超时，请检查网络后重试', 'error');
          resolve(false);
        }
      }, 12000);

      p.on('open', (id) => {
        if (connectWatchdog) { clearTimeout(connectWatchdog); connectWatchdog = null; }
        myPeerId = id;
        mySlot = 0;
        slots[0].peerId = id;
        slots[0].name = myName;
        slots[0].isHost = true;
        slots[0].ready = true;
        setStatus(`房间 ${roomCode} 已就绪 · 等待车手接入`, 'live');
        callbacks.onHostReady?.(roomCode);
        emitUi();
        resolve(true);
      });

      p.on('connection', (conn) => {
        conn.on('open', () => {
          hostConns.set(conn.peer, conn);
        });
        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          handleHostReceive(conn, msg);
        });
        const onDrop = () => {
          hostConns.delete(conn.peer);
          const sIdx = findSlotByPeer(conn.peer);
          if (sIdx >= 0) {
            const leftName = slots[sIdx].name || '车手';
            slots[sIdx].peerId = null;
            slots[sIdx].name = null;
            slots[sIdx].isHost = false;
            slots[sIdx].ready = false;
            callbacks.onPeerLeftSlot?.(sIdx, leftName);
            broadcastLobby();
          }
        };
        conn.on('close', onDrop);
        conn.on('error', onDrop);
      });

      p.on('error', (err) => {
        if (err && err.type === 'unavailable-id' && attempt < 4) {
          hostRoom(myName, attempt + 1).then(resolve);
          return;
        }
        if (statusKind === 'connecting') {
          leaveRoom('建立房间失败');
          setStatus(`联机失败: ${err?.type || '网络异常'}`, 'error');
          resolve(false);
        } else {
          setStatus(`联机波动: ${err?.type || '连接中断'}`, 'error');
        }
      });
    });
  }

  function handleHostReceive(conn, msg) {
    const pid = conn.peer;
    if (msg.type === 'hello') {
      let sIdx = findSlotByPeer(pid);
      if (sIdx < 0) sIdx = findFirstFreeSlot();
      if (sIdx < 0) {
        try { conn.send({ type: 'full' }); } catch {}
        setTimeout(() => { try { conn.close(); } catch {} }, 120);
        return;
      }
      slots[sIdx].peerId = pid;
      slots[sIdx].name = (String(msg.name || '').trim() || `P${sIdx + 1}`).slice(0, 12);
      slots[sIdx].isHost = false;
      slots[sIdx].ready = false;
      callbacks.onPeerJoinedSlot?.(sIdx, slots[sIdx].name);
      try { conn.send({ type: 'welcome', slot: sIdx, peerId: pid, code: roomCode }); } catch {}
      broadcastLobby();
      return;
    }

    const curSlot = findSlotByPeer(pid);
    if (curSlot < 0) return;

    if (msg.type === 'claim') {
      if (callbacks.canChangeSeat && !callbacks.canChangeSeat()) return;
      const target = Number(msg.slot);
      if (!Number.isInteger(target) || target < 0 || target >= 5) return;
      if (target === curSlot || slots[target].peerId) return;
      slots[target].peerId = pid;
      slots[target].name = slots[curSlot].name;
      slots[target].isHost = false;
      slots[target].ready = false;
      slots[curSlot].peerId = null;
      slots[curSlot].name = null;
      slots[curSlot].isHost = false;
      slots[curSlot].ready = false;
      callbacks.onPeerMovedSlot?.(curSlot, target, slots[target].name);
      try { conn.send({ type: 'welcome', slot: target, peerId: pid, code: roomCode }); } catch {}
      broadcastLobby();
    } else if (msg.type === 'ready') {
      slots[curSlot].ready = !!msg.ready;
      broadcastLobby();
    } else if (msg.type === 'setup' && msg.cfg) {
      callbacks.onRemoteCarSetup?.(curSlot, msg.cfg);
      broadcastLobby();
    } else if (msg.type === 'liveCom') {
      callbacks.onRemoteLiveCom?.(curSlot, msg.x, msg.y, msg.z);
    } else if (msg.type === 'pitReq') {
      callbacks.onRemotePitReq?.(curSlot, !!msg.flag);
    } else if (msg.type === 'pitSetup' && msg.pitSetup) {
      callbacks.onRemotePitSetup?.(curSlot, msg.pitSetup);
    }
  }

  async function joinRoom(codeRaw, playerName) {
    const clean = normalizeCode(codeRaw);
    if (clean.length !== 4) {
      setStatus('请输入 4 位房间码', 'error');
      return false;
    }
    cleanupPeer();
    clearSlots();
    myName = (String(playerName || '').trim() || 'DRIVER').slice(0, 12);
    role = 'client';
    roomCode = clean;
    setStatus(`正在接入房间 ${clean}…`, 'connecting');

    let PeerCtor;
    try {
      PeerCtor = await loadPeerJS();
    } catch (err) {
      role = 'solo';
      roomCode = '';
      setStatus(err.message || '联机模块加载失败', 'error');
      return false;
    }

    return new Promise((resolve) => {
      const p = new PeerCtor({ config: { iceServers: ICE_SERVERS } });
      peer = p;

      connectWatchdog = setTimeout(() => {
        if (role === 'client' && statusKind === 'connecting') {
          leaveRoom('连接房主超时');
          setStatus(`找不到房间 ${clean} 或连接超时`, 'error');
          resolve(false);
        }
      }, 12000);

      p.on('open', (id) => {
        myPeerId = id;
        const conn = p.connect(`gl3d-paddock-${clean}`, { reliable: true });
        clientConn = conn;

        conn.on('open', () => {
          conn.send({ type: 'hello', name: myName });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'full') {
            leaveRoom('该房间 5 个席位已满');
            setStatus('房间已满 (5/5)', 'error');
            resolve(false);
          } else if (msg.type === 'welcome') {
            if (connectWatchdog) { clearTimeout(connectWatchdog); connectWatchdog = null; }
            mySlot = msg.slot;
            setStatus(`已接入房间 ${clean} · ${mySlot + 1} 号席位`, 'live');
            callbacks.onClientWelcome?.(mySlot, clean);
            emitUi();
            resolve(true);
          } else if (msg.type === 'lobby') {
            if (Array.isArray(msg.slots)) {
              for (let i = 0; i < 5; i++) {
                if (msg.slots[i]) Object.assign(slots[i], msg.slots[i]);
              }
              const mine = findSlotByPeer(myPeerId);
              if (mine >= 0) mySlot = mine;
            }
            callbacks.onClientLobbySync?.(msg);
            emitUi();
          } else if (msg.type === 'snap') {
            callbacks.onClientSnapshot?.(msg);
          } else if (msg.type === 'event') {
            callbacks.onClientEvent?.(msg);
          }
        });

        const onClose = () => {
          if (role === 'client') {
            leaveRoom('房主已断开连接，已切回单人模式');
            setStatus('房主已离开或连接断开', 'error');
            resolve(false);
          }
        };
        conn.on('close', onClose);
        conn.on('error', onClose);
      });

      p.on('error', (err) => {
        if (statusKind === 'connecting') {
          leaveRoom('连接失败');
          setStatus(err?.type === 'peer-unavailable' ? `房间 ${clean} 不存在或已关闭` : `连接失败: ${err?.type || '网络异常'}`, 'error');
          resolve(false);
        }
      });
    });
  }

  function claimSlot(targetIdx) {
    if (role === 'solo') return;
    if (callbacks.canChangeSeat && !callbacks.canChangeSeat()) return;
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= 5) return;
    if (slots[targetIdx].peerId) return;
    if (role === 'host') {
      const old = mySlot;
      slots[targetIdx].peerId = myPeerId;
      slots[targetIdx].name = myName;
      slots[targetIdx].isHost = true;
      slots[targetIdx].ready = true;
      slots[old].peerId = null;
      slots[old].name = null;
      slots[old].isHost = false;
      slots[old].ready = false;
      mySlot = targetIdx;
      callbacks.onHostMovedSlot?.(old, targetIdx);
      broadcastLobby();
    } else if (role === 'client') {
      sendToHost({ type: 'claim', slot: targetIdx });
    }
  }

  function toggleReady() {
    if (role !== 'client') return;
    const next = !slots[mySlot]?.ready;
    slots[mySlot].ready = next;
    sendToHost({ type: 'ready', ready: next });
    emitUi();
  }

  function syncMySetup(cfg) {
    if (role === 'host') {
      broadcastLobby();
    } else if (role === 'client') {
      sendToHost({
        type: 'setup',
        cfg: {
          weightMass: cfg.weightMass,
          comX: cfg.comX,
          comY: cfg.comY,
          comZ: cfg.comZ,
          wheel: cfg.wheel,
          mods: Array.isArray(cfg.mods) ? [...cfg.mods] : [],
          workbenchBuild: cfg.workbenchBuild || null,
        },
      });
    }
  }

  function sendLiveCom(x, y, z, force = false) {
    if (role !== 'client') return;
    const now = performance.now();
    if (!force && now - lastComSentMs < 33) return;
    lastComSentMs = now;
    sendToHost({ type: 'liveCom', x, y, z });
  }

  function sendPitRequest(flag) {
    if (role !== 'client') return;
    sendToHost({ type: 'pitReq', flag: !!flag });
  }

  function sendPitSetup(pitSetup) {
    if (role !== 'client') return;
    sendToHost({
      type: 'pitSetup',
      pitSetup: {
        enabled: !!pitSetup.enabled,
        weightMass: pitSetup.weightMass,
        comX: pitSetup.comX,
        comY: pitSetup.comY,
        comZ: pitSetup.comZ,
        wheel: pitSetup.wheel,
        mods: Array.isArray(pitSetup.mods) ? [...pitSetup.mods] : [],
      },
    });
  }

  function broadcastSnapshot(buildSnapFn) {
    if (role !== 'host' || hostConns.size === 0) return;
    const now = performance.now();
    if (now - lastSnapSentMs < 33) return; // 30Hz ultra-lean snapshot stream
    lastSnapSentMs = now;
    const snap = buildSnapFn();
    if (snap) broadcastToClients({ type: 'snap', ...snap });
  }

  function broadcastEvent(kind, data = {}) {
    if (role !== 'host') return;
    broadcastToClients({ type: 'event', kind, ...data });
  }

  function getInviteUrl() {
    if (!roomCode) return window.location.href;
    const u = new URL(window.location.href);
    u.searchParams.set('room', roomCode);
    return u.toString();
  }

  return {
    get role() { return role; },
    get isOnline() { return role !== 'solo'; },
    get isHost() { return role === 'host'; },
    get isClient() { return role === 'client'; },
    get roomCode() { return roomCode; },
    get mySlot() { return mySlot; },
    get slots() { return slots; },
    isHumanSlot: (idx) => !!(slots[idx] && slots[idx].peerId),
    getSlotPlayerName: (idx) => (slots[idx] && slots[idx].peerId ? slots[idx].name : null),
    hostRoom,
    joinRoom,
    leaveRoom,
    claimSlot,
    toggleReady,
    syncMySetup,
    sendLiveCom,
    sendPitRequest,
    sendPitSetup,
    broadcastLobby,
    broadcastSnapshot,
    broadcastEvent,
    getInviteUrl,
  };
}
