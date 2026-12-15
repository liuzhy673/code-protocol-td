/* CODE: PROTOCOL — 零外部依赖原生 Node.js HTTP + RFC 6455 WebSocket 双人联机服务器 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

const PORT = Number(process.env.PORT) || 8766;
const ROOT = __dirname;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ico": "image/x-icon",
};

/* ===== Minimal RFC 6455 WebSocket Framing ===== */
function encodeWsFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function attachWsClient(socket, onMessage, onClose) {
  let buf = Buffer.alloc(0);
  let closed = false;

  const client = {
    socket,
    roomCode: null,
    role: null, // 1 (Host) | 2 (Guest)
    send(obj) {
      if (closed || socket.destroyed) return;
      try {
        socket.write(encodeWsFrame(JSON.stringify(obj)));
      } catch {}
    },
    close() {
      if (closed) return;
      closed = true;
      try { socket.end(); } catch {}
    },
  };

  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      const totalLen = offset + maskBytes + payloadLen;
      if (buf.length < totalLen) return;

      const payload = Buffer.alloc(payloadLen);
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        const data = buf.subarray(offset + 4, totalLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = data[i] ^ mask[i % 4];
        }
      } else {
        buf.copy(payload, 0, offset, totalLen);
      }
      buf = buf.subarray(totalLen);

      if (opcode === 0x8) {
        // Close frame
        client.close();
        if (onClose) onClose(client);
        return;
      } else if (opcode === 0x9) {
        // Ping -> Pong
        try {
          const pong = Buffer.alloc(2);
          pong[0] = 0x8a;
          pong[1] = 0;
          socket.write(pong);
        } catch {}
      } else if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString("utf8"));
          onMessage(client, msg);
        } catch {}
      }
    }
  });

  const handleEnd = () => {
    if (closed) return;
    closed = true;
    if (onClose) onClose(client);
  };
  socket.on("close", handleEnd);
  socket.on("error", handleEnd);
  return client;
}

/* ===== Room Manager (2-Player Co-op Rooms) ===== */
const rooms = new Map(); // code -> { code, stageIdx, host, guest }

function genRoomCode() {
  for (let i = 0; i < 40; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function leaveRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  const oldRole = client.role;
  client.role = null;
  if (!room) return;

  if (oldRole === 1) {
    if (room.guest) {
      room.guest.send({ type: "peer_left", reason: "HOST_DISCONNECTED" });
      room.guest.roomCode = null;
      room.guest.role = null;
    }
    rooms.delete(room.code);
  } else if (oldRole === 2) {
    room.guest = null;
    if (room.host) {
      room.host.send({ type: "peer_left", reason: "ALLY_DISCONNECTED" });
    }
  }
}

function handleWsMessage(client, msg) {
  if (!msg || typeof msg.type !== "string") return;

  if (msg.type === "create_room") {
    leaveRoom(client);
    const code = genRoomCode();
    const stageIdx = Number.isInteger(msg.stageIdx) ? msg.stageIdx : 5;
    const room = { code, stageIdx, host: client, guest: null };
    rooms.set(code, room);
    client.roomCode = code;
    client.role = 1;
    client.send({ type: "room_created", code, role: 1, stageIdx });
    return;
  }

  if (msg.type === "join_room") {
    const code = String(msg.code || "").trim();
    const room = rooms.get(code);
    if (!room) {
      client.send({ type: "room_error", message: "房间号不存在" });
      return;
    }
    if (room.guest) {
      client.send({ type: "room_error", message: "房间已满 (2/2)" });
      return;
    }
    leaveRoom(client);
    room.guest = client;
    client.roomCode = code;
    client.role = 2;
    client.send({ type: "room_joined", code, role: 2, stageIdx: room.stageIdx });
    room.host.send({ type: "peer_joined", code, stageIdx: room.stageIdx });
    return;
  }

  if (msg.type === "leave_room") {
    leaveRoom(client);
    return;
  }

  // Relay all gameplay messages between Host(1) and Guest(2) inside the same room
  const room = client.roomCode ? rooms.get(client.roomCode) : null;
  if (!room) return;
  if (msg.type === "change_stage" && client.role === 1 && Number.isInteger(msg.stageIdx)) {
    room.stageIdx = msg.stageIdx;
  }
  const peer = client.role === 1 ? room.guest : room.host;
  if (peer) {
    peer.send({ ...msg, from: client.role });
  }
}

/* ===== HTTP Static Server + WS Upgrade ===== */
const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let relPath = urlPath === "/" ? "/index.html" : decodeURIComponent(urlPath);
  const fullPath = path.normalize(path.join(ROOT, relPath));

  // Prevent path traversal outside workspace
  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
});

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");

  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  attachWsClient(socket, handleWsMessage, leaveRoom);
});

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === "IPv4" && !ni.internal) ips.push(ni.address);
    }
  }
  return ips;
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`CODE: PROTOCOL Co-op Server running on:`);
  console.log(`  Local: http://127.0.0.1:${PORT}/`);
  getLanIps().forEach((ip) => console.log(`  LAN:   http://${ip}:${PORT}/`));
});
