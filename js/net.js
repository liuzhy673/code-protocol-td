/* CODE: PROTOCOL — 双模双人联机客户端：
 * 1) 本地局域网运行 node server.js 时，优先直连本地原生 WebSocket (/ws)
 * 2) 部署在 GitHub Pages 等纯静态网页（或未启动本地 server.js）时，自动切换 PeerJS WebRTC P2P 跨网直连，无需任何后端服务器！
 */
(function () {
  const PEERJS_CDNS = [
    "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
    "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js",
  ];

  const ICE_SERVERS = [
    { urls: "stun:stun.miwifi.com:3478" },
    { urls: "stun:stun.qq.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ];

  const ROOM_PREFIX = "code-protocol-td-v1-";
  let peerJsLoadPromise = null;

  function loadPeerJs() {
    if (typeof window.Peer === "function") return Promise.resolve();
    if (peerJsLoadPromise) return peerJsLoadPromise;
    peerJsLoadPromise = new Promise((resolve, reject) => {
      let idx = 0;
      const tryNext = () => {
        if (typeof window.Peer === "function") { resolve(); return; }
        if (idx >= PEERJS_CDNS.length) {
          peerJsLoadPromise = null;
          reject(new Error("无法加载跨网联机组件 PeerJS，请检查网络连接（或本地运行 node server.js 局域网联机）"));
          return;
        }
        const src = PEERJS_CDNS[idx++];
        const s = document.createElement("script");
        s.src = src;
        s.async = true;
        const timer = setTimeout(() => { s.remove(); tryNext(); }, 6000);
        s.onload = () => {
          clearTimeout(timer);
          if (typeof window.Peer === "function") resolve();
          else tryNext();
        };
        s.onerror = () => {
          clearTimeout(timer);
          s.remove();
          tryNext();
        };
        document.head.appendChild(s);
      };
      tryNext();
    });
    return peerJsLoadPromise;
  }

  function isLocalHost() {
    const h = window.location.hostname || "";
    if (!h) return true; // file://
    if (h === "localhost" || h === "127.0.0.1" || h === "::1") return true;
    if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
    return false;
  }

  function randomRoomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  class CoopClient {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.mode = null; // "ws" | "p2p"
      this.ws = null;
      this.peer = null;
      this.conn = null;
      this.connected = false;
      this.roomCode = null;
      this.role = null; // 1 = Host, 2 = Guest
      this.hostStageIdx = 5;
      this._joinTimeout = null;
    }

    getDefaultWsUrl() {
      if (window.location.protocol === "http:" || window.location.protocol === "https:") {
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        return `${proto}//${window.location.host}/ws`;
      }
      return "ws://127.0.0.1:8766/ws";
    }

    connectWs(customUrl, timeoutMs = 1500) {
      return new Promise((resolve, reject) => {
        const url = customUrl || this.getDefaultWsUrl();
        let settled = false;
        try {
          const ws = new WebSocket(url);
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              try { ws.close(); } catch {}
              reject(new Error("本地 WS 未启动"));
            }
          }, timeoutMs);

          ws.onopen = () => {
            clearTimeout(timer);
            this.ws = ws;
            this.mode = "ws";
            this.connected = true;
            if (!settled) { settled = true; resolve(); }
          };

          ws.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data);
              if (msg.type === "room_created") {
                this.roomCode = msg.code;
                this.role = 1;
              } else if (msg.type === "room_joined") {
                this.roomCode = msg.code;
                this.role = 2;
              }
              if (this.handlers.onMessage) this.handlers.onMessage(msg);
            } catch {}
          };

          ws.onerror = () => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              reject(new Error("本地 WS 不可用"));
            }
          };

          ws.onclose = () => {
            const wasConnected = this.connected && this.mode === "ws";
            if (this.ws === ws) this.ws = null;
            if (this.mode === "ws") {
              this.connected = false;
              this.roomCode = null;
              this.role = null;
              this.mode = null;
              if (wasConnected && this.handlers.onDisconnect) {
                this.handlers.onDisconnect();
              }
            }
          };
        } catch (err) {
          reject(err);
        }
      });
    }

    async connect(customUrl) {
      if (this.connected && (this.mode === "ws" || this.mode === "p2p")) return;
      this.disconnect(true);

      // 1) Localhost / LAN: prefer local native WebSocket server first
      if (customUrl || isLocalHost()) {
        try {
          await this.connectWs(customUrl, customUrl ? 3500 : 1200);
          return;
        } catch {
          if (customUrl) throw new Error("无法连接指定 WebSocket 服务器");
          // Fall through seamlessly to WebRTC P2P!
        }
      }

      // 2) Public static hosting (GitHub Pages!) or local without server.js: PeerJS WebRTC P2P
      await loadPeerJs();
      this.mode = "p2p";
      this.connected = true;
    }

    _cleanupPeer() {
      if (this._joinTimeout) { clearTimeout(this._joinTimeout); this._joinTimeout = null; }
      if (this.conn) {
        try { this.conn.removeAllListeners && this.conn.removeAllListeners(); } catch {}
        try { this.conn.close(); } catch {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.removeAllListeners && this.peer.removeAllListeners(); } catch {}
        try { this.peer.destroy(); } catch {}
        this.peer = null;
      }
    }

    _emit(msg) {
      if (this.handlers.onMessage) this.handlers.onMessage(msg);
    }

    createRoom(stageIdx) {
      if (this.mode === "ws") {
        return this.send({ type: "create_room", stageIdx });
      }
      if (this.mode !== "p2p") return false;

      this._cleanupPeer();
      this.hostStageIdx = Number.isInteger(stageIdx) ? stageIdx : 5;
      let retries = 0;

      const tryOpenHost = () => {
        const code = randomRoomCode();
        const peer = new window.Peer(ROOM_PREFIX + code, {
          debug: 0,
          config: { iceServers: ICE_SERVERS },
        });
        this.peer = peer;

        peer.on("open", () => {
          this.roomCode = code;
          this.role = 1;
          this._emit({ type: "room_created", code, role: 1, stageIdx: this.hostStageIdx, transport: "p2p" });
        });

        peer.on("connection", (conn) => {
          if (this.conn && this.conn.open) {
            conn.on("open", () => {
              try { conn.send({ type: "room_error", message: "房间已满 (2/2)" }); } catch {}
              setTimeout(() => { try { conn.close(); } catch {} }, 150);
            });
            return;
          }
          this.conn = conn;
          let handshaked = false;

          const finishJoin = () => {
            if (handshaked) return;
            handshaked = true;
            try {
              conn.send({ type: "room_joined", code: this.roomCode, role: 2, stageIdx: this.hostStageIdx });
            } catch {}
            this._emit({ type: "peer_joined", code: this.roomCode, stageIdx: this.hostStageIdx });
          };

          conn.on("open", finishJoin);
          conn.on("data", (data) => {
            if (!data || typeof data !== "object") return;
            if (data.type === "join_room") { finishJoin(); return; }
            if (data.type === "leave_room") {
              this.conn = null;
              this._emit({ type: "peer_left", reason: "ALLY_DISCONNECTED" });
              return;
            }
            this._emit({ ...data, from: 2 });
          });
          conn.on("close", () => {
            if (this.conn === conn) {
              this.conn = null;
              this._emit({ type: "peer_left", reason: "ALLY_DISCONNECTED" });
            }
          });
          conn.on("error", () => {
            if (this.conn === conn) {
              this.conn = null;
              this._emit({ type: "peer_left", reason: "ALLY_DISCONNECTED" });
            }
          });
        });

        peer.on("error", (err) => {
          if (err && err.type === "unavailable-id" && retries < 6) {
            retries++;
            try { peer.destroy(); } catch {}
            tryOpenHost();
            return;
          }
          this._emit({ type: "room_error", message: `建房失败（${(err && err.type) || "网络受限"}），请重试` });
        });
      };

      tryOpenHost();
      return true;
    }

    joinRoom(code) {
      const cleanCode = String(code || "").trim();
      if (this.mode === "ws") {
        return this.send({ type: "join_room", code: cleanCode });
      }
      if (this.mode !== "p2p") return false;

      this._cleanupPeer();
      const peer = new window.Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      this.peer = peer;
      let joined = false;

      this._joinTimeout = setTimeout(() => {
        if (!joined) {
          this._cleanupPeer();
          this._emit({ type: "room_error", message: "连接超时：请确认房主在线、房间号正确，或双方网络允许 P2P 直连" });
        }
      }, 9500);

      peer.on("open", () => {
        const conn = peer.connect(ROOM_PREFIX + cleanCode, { reliable: true });
        this.conn = conn;

        conn.on("open", () => {
          try { conn.send({ type: "join_room", code: cleanCode }); } catch {}
        });

        conn.on("data", (data) => {
          if (!data || typeof data !== "object") return;
          if (data.type === "room_joined") {
            joined = true;
            if (this._joinTimeout) { clearTimeout(this._joinTimeout); this._joinTimeout = null; }
            this.roomCode = data.code || cleanCode;
            this.role = 2;
            this._emit(data);
            return;
          }
          if (data.type === "room_error") {
            if (this._joinTimeout) { clearTimeout(this._joinTimeout); this._joinTimeout = null; }
            this._cleanupPeer();
            this._emit(data);
            return;
          }
          if (data.type === "leave_room") {
            this._cleanupPeer();
            this._emit({ type: "peer_left", reason: "HOST_DISCONNECTED" });
            return;
          }
          this._emit({ ...data, from: 1 });
        });

        conn.on("close", () => {
          if (joined) {
            this._cleanupPeer();
            this._emit({ type: "peer_left", reason: "HOST_DISCONNECTED" });
          }
        });

        conn.on("error", () => {
          if (!joined) {
            if (this._joinTimeout) { clearTimeout(this._joinTimeout); this._joinTimeout = null; }
            this._cleanupPeer();
            this._emit({ type: "room_error", message: "加入房间失败，请检查房间号或网络" });
          }
        });
      });

      peer.on("error", (err) => {
        if (this._joinTimeout) { clearTimeout(this._joinTimeout); this._joinTimeout = null; }
        const msg = err && err.type === "peer-unavailable"
          ? "房间号不存在或房主已离开"
          : `连接信令服务器失败（${(err && err.type) || "网络异常"}）`;
        this._cleanupPeer();
        this._emit({ type: "room_error", message: msg });
      });

      return true;
    }

    send(obj) {
      if (this.mode === "ws") {
        if (!this.ws || !this.connected) return false;
        try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
      }
      if (this.mode === "p2p") {
        if (!this.conn || !this.conn.open) return false;
        try {
          if (obj.type === "change_stage" && this.role === 1 && Number.isInteger(obj.stageIdx)) {
            this.hostStageIdx = obj.stageIdx;
          }
          this.conn.send({ ...obj, from: this.role });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }

    leaveRoom() {
      if (this.mode === "ws") {
        this.send({ type: "leave_room" });
      } else if (this.mode === "p2p") {
        this.send({ type: "leave_room" });
        this._cleanupPeer();
      }
      this.roomCode = null;
      this.role = null;
    }

    disconnect(silent = false) {
      if (this.ws) {
        if (silent) this.ws.onclose = null;
        try { this.ws.close(); } catch {}
        this.ws = null;
      }
      this._cleanupPeer();
      this.mode = null;
      this.connected = false;
      this.roomCode = null;
      this.role = null;
    }
  }

  window.CoopClient = CoopClient;
})();
