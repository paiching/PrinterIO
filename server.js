/**
 * server.js
 * Socket.IO 印表機服務（TCP 9100 RAW 指令）
 * - 提供 /health HTTP 探活
 * - 提供 socket.io 的 print:request 事件
 * - 內建列印佇列：避免同時多筆列印造成指令交錯
 */

const express = require("express");
const http = require("http");
const net = require("net");
const { Server } = require("socket.io");

// ✅ 建議用 dotenv（PM2 也可以用 env 設定，但 dotenv 對本機測試更方便）
require("dotenv").config();

const app = express();
app.use(express.json());

// === 環境變數 ===
const PRINTER_HOST = process.env.PRINTER_HOST || "192.168.50.115";
const PRINTER_PORT = Number(process.env.PRINTER_PORT || 9100);

const PORT = Number(process.env.PORT || 8080);
const SOCKET_PATH = process.env.SOCKET_PATH || "/socket.io"; // 可選：若你要反代自訂 path
const SOCKET_CORS_ORIGIN = process.env.SOCKET_CORS_ORIGIN || "*"; // 生產建議改成指定網域

// === 指令 ===

function safeText(v) {
  return String(v ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\*/g, " ")
    .trim();
}

function normalizeEpc96(input) {
  let epc = String(input ?? "")
    .trim()
    .replace(/[^0-9a-fA-F]/g, "")
    .toUpperCase();

  if (epc.length === 0) return { ok: false, message: "EPC is empty" };

  // 96-bit EPC = 24 hex chars
  if (epc.length < 24) epc = epc.padStart(24, "0");
  if (epc.length > 24) return { ok: false, message: `EPC length > 24 (got ${epc.length})` };

  return { ok: true, epc };
}

function buildLabelCommand({ rfid, projectName, deviceName, customerName }) {
  const epcRes = normalizeEpc96(rfid);
  if (!epcRes.ok) throw new Error(epcRes.message);

  const epc = epcRes.epc;

  return `~CREATE;APPEXP;X
SCALE;MM


FONT;FACE 92244
ALPHA
8;30;0;0;*${epc}*
STOP

FONT;SYMSET 'UTF8'
FONT;NAME KAIU.TTF
TWOBYTE

16;30;0;0;*${safeText(projectName)}*
23;30;0;0;*${safeText(deviceName)}*
30;30;0;0;*${safeText(customerName)}*

STOP

RFWTAG;96;EPC
96;H;*${epc}*
STOP

END
~EXECUTE;APPEXP
~NORMAL
`;
}


// === TCP 9100 送 raw 指令 ===
function sendToPrinter(command, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);

    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error(`Printer TCP timeout after ${timeoutMs}ms`));
    });

    socket.on("error", (err) => reject(err));

    socket.connect(PRINTER_PORT, PRINTER_HOST, () => {
      // ✅ 全文 CRLF（很重要）
      let payload = command.replace(/\r?\n/g, "\r\n");
      if (!payload.endsWith("\r\n")) payload += "\r\n";

      // ✅ UTF-8 bytes（配合 SYMSET 'UTF8'）
      const bytes = Buffer.from(payload, "utf8");

      socket.write(bytes, () => socket.end());
    });

    socket.on("close", () => resolve(true));
  });
}


// === 列印佇列（避免多筆並發列印互相干擾）===
// 用「promise chain」做最輕量的序列化隊列
let printQueue = Promise.resolve();

// 包一層 enqueue，確保所有列印依序執行
function enqueuePrint(jobFn) {
  // ✅ 不讓前一個 job 的 reject 斷掉整條鏈
  const run = () => Promise.resolve().then(jobFn);
  printQueue = printQueue.then(run, run);
  return printQueue;
}

// === HTTP 探活 ===
app.get("/health", (_, res) => {
  res.json({
    ok: true,
    printer: { host: PRINTER_HOST, port: PRINTER_PORT },
    ts: new Date().toISOString(),
  });
});

// === 建立 HTTP Server + Socket.IO ===
const server = http.createServer(app);

const io = new Server(server, {
  path: SOCKET_PATH,
  cors: {
    origin: SOCKET_CORS_ORIGIN,
    methods: ["GET", "POST"],
    credentials: false,
  },
  // ✅ 讓連線更穩（可選）
  pingTimeout: 20000,
  pingInterval: 25000,
});

// === Socket.IO 事件 ===
io.on("connection", (socket) => {
  console.log(`[socket] connected: ${socket.id} ip=${socket.handshake.address}`);

  socket.on("disconnect", (reason) => {
    console.log(`[socket] disconnected: ${socket.id} reason=${reason}`);
  });

  /**
   * 客戶端呼叫：
   * socket.emit("print:request", payload, (ack) => { ... })
   *
   * payload:
   * { rfid, projectName, deviceName, customerName }
   *
   * ack:
   * { ok: true, jobId, ts }
   * or
   * { ok: false, message, jobId, ts }
   */
  socket.on("print:request", async (payload, ack) => {
    const jobId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const ts = new Date().toISOString();

    try {
      const { rfid, projectName, deviceName, customerName } = payload || {};
      if (!rfid) {
        const resp = { ok: false, message: "missing rfid", jobId, ts };
        if (typeof ack === "function") ack(resp);
        return;
      }

      const cmd = buildLabelCommand({
        rfid: String(rfid).trim(),
        projectName: projectName ?? "",
        deviceName: deviceName ?? "",
        customerName: customerName ?? "",
      });

      // ✅ 丟進佇列序列化列印
      await enqueuePrint(() => sendToPrinter(cmd));

      const resp = { ok: true, jobId, ts };
      if (typeof ack === "function") ack(resp);

      // ✅ 也可以額外 broadcast 給前端（可選）
      socket.emit("print:done", resp);
    } catch (err) {
      const resp = { ok: false, message: err.message, jobId, ts };
      if (typeof ack === "function") ack(resp);
      socket.emit("print:error", resp);
    }
  });

  /**
   * 可選：讓前端查詢目前 printer 設定（Debug 用）
   */
  socket.on("printer:info", (__, ack) => {
    const resp = { ok: true, printer: { host: PRINTER_HOST, port: PRINTER_PORT } };
    if (typeof ack === "function") ack(resp);
  });
});

// === 啟動 ===
server.listen(PORT, () => {
  console.log(`HTTP listening  http://localhost:${PORT}`);
  console.log(`Socket.IO path  ${SOCKET_PATH}`);
  console.log(`Printer target  ${PRINTER_HOST}:${PRINTER_PORT}`);
});
