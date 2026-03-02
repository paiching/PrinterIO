const { io } = require("socket.io-client");

const socket = io("http://127.0.0.1:8080", {
  transports: ["websocket"]
});

socket.on("connect", () => {
  socket.emit("print:request", {
    rfid: "0000000000202511214D5DDA",
    projectName: "校正實驗室RFID標籤",
    deviceName: "測試設備A",
    customerName: "SGS台灣科技檢驗有限公司"
    
  }, (ack) => {
    console.log("ACK:", ack);
    process.exit(0);
  });
});
