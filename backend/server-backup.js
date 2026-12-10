
const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, "../frontend");

// Connected players
const players = new Map();

const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".jpg": "image/jpeg",
    ".gif": "image/gif"
};

// HTTP server: serves the frontend
const server = http.createServer((req, res) => {
    let pathname;

    try {
        pathname = decodeURIComponent(
            new URL(req.url, "http://localhost").pathname
        );
    } catch {
        res.writeHead(400);
        return res.end("Bad Request");
    }

    if (pathname === "/") pathname = "/index.html";

    const filePath = path.resolve(
        FRONTEND_DIR,
        "." + pathname
    );

    if (!filePath.startsWith(FRONTEND_DIR + path.sep)) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404);
            return res.end("Not Found");
        }

        const contentType =
            mimeTypes[path.extname(filePath)] || "application/octet-stream";

        res.writeHead(200, {
            "Content-Type": contentType
        });

        res.end(data);
    });
});

// WebSocket server
const wss = new WebSocket.Server({ server });

function send(socket, data) {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(data));
    }
}

function broadcastPlayers() {
    const list = [...players.values()].map(player => ({
        userId: player.id,
        name: player.name
    }));

    for (const player of players.values()) {
        send(player.socket, {
            type: "players",
            players: list
        });
    }
}

wss.on("connection", socket => {
    const player = {
        id: randomUUID(),
        name: null,
        socket
    };

    console.log("New connection:", player.id);

    send(socket, {
        type: "welcome",
        userId: player.id
    });

    socket.on("message", rawMessage => {
        let message;

        try {
            message = JSON.parse(rawMessage.toString());
        } catch {
            return send(socket, {
                type: "error",
                message: "Invalid JSON"
            });
        }

        // Register player
        if (message.type === "register") {
            const name = String(message.name || "").trim();

            if (!name || name.length > 30) {
                return send(socket, {
                    type: "error",
                    message: "Username must contain 1-30 characters"
                });
            }

            player.name = name;
            players.set(player.id, player);

            send(socket, {
                type: "registered",
                userId: player.id,
                name: player.name
            });

            broadcastPlayers();

            console.log("Player registered:", name);
        }
    });

    socket.on("close", () => {
        players.delete(player.id);
        broadcastPlayers();

        console.log("Disconnected:", player.id);
    });
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`XO Game running on port ${PORT}`);
});
