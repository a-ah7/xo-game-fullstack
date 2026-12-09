
const WebSocket = require("ws");

const socket = new WebSocket("ws://localhost:3000");

socket.on("open", () => {
    console.log("Connected to XO Server!");

    socket.send("Hello from player!");
});

socket.on("message", (data) => {
    console.log("Server says:", data.toString());
    socket.close();
});

socket.on("error", (error) => {
    console.log("Connection error:", error.message);
});
