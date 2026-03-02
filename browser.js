import { io } from "socket.io-client";

const socket = io("http://你的IPCIP:8080", {
  path: "/socket.io",
  transports: ["websocket"] // ✅ 優先 websocket
});

socket.on("connect", () => console.log("connected", socket.id));

socket.emit(
  "print:request",
  {
    rfid: "0000000000202511214D5DDA",
    projectName: "Demo Project",
    deviceName: "Device A",
    customerName: "Henry"
  },
  (ack) => {
    console.log("print ack:", ack);
  }
);

socket.on("print:done", (msg) => console.log("done:", msg));
socket.on("print:error", (msg) => console.log("error:", msg));
