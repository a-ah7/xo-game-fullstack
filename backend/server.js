
const WebSocket = require("ws");

const PORT = 3000;

const server = new WebSocket.Server({ port: PORT });

console.log(`XO Game Server running on port ${PORT}`);

server.on("connection", (socket) => {
    console.log("New player connected!");

    socket.send(JSON.stringify({
        type: "welcome",
        message: "Welcome to XO Game!"
    }));

    socket.on("message", (message) => {
        console.log("Received:", message.toString());
    });

    socket.on("close", () => {
        console.log("Player disconnected!");
    });
});
