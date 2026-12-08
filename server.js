'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');
const { parse } = require('url');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 80;
const MAX_PER_ROOM = 2;
const RATE_LIMIT = 150;
const PING_INTERVAL = 20000;
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const UPLOAD_TOKEN = process.env.UPLOAD_TOKEN || '';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 单文件上传上限 5MB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.ico':  'image/x-icon',
  '.md':   'text/plain; charset=utf-8'
};

if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const rooms = new Map();

const server = http.createServer((req, res) => {
  const u = parse(req.url, true);

  // 健康检查接口（供 Render 等云平台探测服务存活）
  if (req.method === 'GET' && u.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  // 文件上传接口：仅在配置了环境变量 UPLOAD_TOKEN 时启用
  if (req.method === 'POST' && u.pathname === '/upload') {
    if (!UPLOAD_TOKEN || u.query.token !== UPLOAD_TOKEN) { res.writeHead(403); res.end('forbidden'); return; }
    const fname = path.basename(u.query.file || 'file.html');
    const dest = path.resolve(PUBLIC_DIR, fname);
    if (!dest.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(400); res.end('bad filename'); return; }
    const chunks = [];
    let total = 0, aborted = false;
    req.on('data', c => {
      total += c.length;
      if (total > MAX_UPLOAD_BYTES) {
        aborted = true;
        res.writeHead(413); res.end('payload too large');
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      fs.writeFile(dest, Buffer.concat(chunks), err => {
        if (err) { res.writeHead(500); res.end('error'); }
        else { res.writeHead(200); res.end('ok:' + fname); }
      });
    });
    return;
  }

  // 静态文件服务（防路径穿越）
  const reqRel = (u.pathname === '/' ? 'index.html' : u.pathname).replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, reqRel);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); res.end('forbidden'); return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // 找不到就返回 index.html（单页应用兜底）
      fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); res.end('not found'); }
        else { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(d2); }
      });
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

// WebSocket：挂在同一个 HTTP server 上，通过 Upgrade 头区分
const wss = new WebSocketServer({ server });

function notifyRoom(room, roomId) {
  const payload = JSON.stringify({ type: 'room', room: roomId, count: room.size, max: MAX_PER_ROOM });
  for (const peer of room) {
    if (peer.readyState === 1) {
      try { peer.send(payload); } catch (e) {}
    }
  }
}

wss.on('connection', (ws, req) => {
  const { query } = parse(req.url, true);
  const roomId = String(query.room || 'g1').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'g1';

  if (!rooms.has(roomId)) rooms.set(roomId, new Set());
  const room = rooms.get(roomId);

  if (room.size >= MAX_PER_ROOM) { ws.close(1008, 'room full'); return; }
  room.add(ws);
  notifyRoom(room, roomId);

  ws._msgCount = 0; ws._rateReset = Date.now() + 1000; ws._alive = true;

  const ping = setInterval(() => {
    if (!ws._alive) { ws.terminate(); return; }
    ws._alive = false; ws.ping();
  }, PING_INTERVAL);

  ws.on('pong', () => { ws._alive = true; });
  ws.on('message', (data, isBinary) => {
    const now = Date.now();
    if (now > ws._rateReset) { ws._msgCount = 0; ws._rateReset = now + 1000; }
    if (++ws._msgCount > RATE_LIMIT || data.length > 4096) return;
    const text = isBinary ? data : data.toString('utf8');
    for (const peer of room) {
      if (peer !== ws && peer.readyState === 1) {
        try { peer.send(text); } catch (e) {}
      }
    }
  });
  ws.on('close', () => {
    clearInterval(ping);
    room.delete(ws);
    if (room.size === 0) rooms.delete(roomId);
    else notifyRoom(room, roomId);
  });
  ws.on('error', () => {});
});

server.listen(PORT, () => console.log('Server on port ' + PORT + ', public dir: ' + PUBLIC_DIR));
