
const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, "../frontend");

const players = new Map();
const challenges = new Map();
const games = new Map();

const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".jpg": "image/jpeg",
    ".gif": "image/gif"
};

// HTTP server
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

    const filePath = path.resolve(FRONTEND_DIR, "." + pathname);

    if (!filePath.startsWith(FRONTEND_DIR + path.sep)) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404);
            return res.end("Not Found");
        }

        res.writeHead(200, {
            "Content-Type":
                mimeTypes[path.extname(filePath)] ||
                "application/octet-stream"
        });

        res.end(data);
    });
});

// WebSocket
const wss = new WebSocket.Server({ server });

function send(socket, data) {
    if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(data));
    }
}

function sendPlayer(player, data) {
    send(player?.socket, data);
}

function getPlayerList() {
    return [...players.values()]
        .map(player => ({
            userId: player.id,
            name: player.name,
            inGame: Boolean(player.gameId),
            points: player.points,
            wins: player.wins,
            draws: player.draws,
            losses: player.losses
        }))
        .sort((a, b) =>
            b.points - a.points ||
            b.wins - a.wins ||
            a.losses - b.losses
        );
}

function broadcastPlayers() {
    const list = getPlayerList();

    for (const player of players.values()) {
        sendPlayer(player, {
            type: "players",
            players: list
        });
    }
}

function getGameOpponent(game, playerId) {
    const opponentId = game.players.find(id => id !== playerId);
    return players.get(opponentId);
}

function findWinningSymbol(board) {
    const combinations = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
        [0, 4, 8],
        [2, 4, 6]
    ];

    for (const [a, b, c] of combinations) {
        if (
            board[a] &&
            board[a] === board[b] &&
            board[a] === board[c]
        ) {
            return board[a];
        }
    }

    return null;
}


function endGame(game, result) {
    // Prevent processing the same result twice
    if (game.resultProcessed) return;

    game.resultProcessed = true;
    game.status = "finished";

    for (const playerId of game.players) {
        const player = players.get(playerId);

        if (player) {
            if (result === "draw") {
                player.points += 1;
                player.draws++;
            } else if (result === "win") {
                if (playerId === game.winnerId) {
                    player.points += 3;
                    player.wins++;
                } else {
                    player.losses++;
                }
            }

            player.gameId = null;
        }

        sendPlayer(player, {
            type: "game_over",
            gameId: game.id,
            result,
            winnerId: game.winnerId || null,
            winnerSymbol: game.winnerSymbol || null
        });
    }

    broadcastPlayers();

    // Remove finished game from memory
    games.delete(game.id);
}

function handleRegister(player, message) {
    const name = String(message.name || "").trim();

    if (!name || name.length > 30) {
        return sendPlayer(player, {
            type: "error",
            message: "Username must contain 1-30 characters"
        });
    }

    if (player.name) {
        return sendPlayer(player, {
            type: "error",
            message: "Already registered"
        });
    }

    player.name = name;
    players.set(player.id, player);

    sendPlayer(player, {
        type: "registered",
        userId: player.id,
        name: player.name
    });

    broadcastPlayers();

    console.log("Player registered:", name);
}

function handleChallenge(player, message) {
    const target = players.get(message.targetId);

    if (!player.name) {
        return sendPlayer(player, {
            type: "error",
            message: "Register first"
        });
    }

    if (!target || target.id === player.id) {
        return sendPlayer(player, {
            type: "error",
            message: "Invalid player"
        });
    }

    if (player.gameId || target.gameId) {
        return sendPlayer(player, {
            type: "error",
            message: "A player is already in a game"
        });
    }

    const alreadyPending = [...challenges.values()].some(challenge =>
    challenge.from === player.id ||
    challenge.to === player.id ||
    challenge.from === target.id ||
    challenge.to === target.id
);

if (alreadyPending) {
    return sendPlayer(player, {
        type: "error",
        message: "One of the players already has a pending challenge"
    });
}

    const challenge = {
        id: randomUUID(),
        from: player.id,
        to: target.id
    };

    challenges.set(challenge.id, challenge);

    sendPlayer(target, {
        type: "challenge_received",
        challengeId: challenge.id,
        fromId: player.id,
        fromName: player.name
    });

    sendPlayer(player, {
        type: "challenge_sent",
        challengeId: challenge.id,
        targetName: target.name
    });
}
function handleCancelChallenge(player, message) {
    const challenge = challenges.get(message.challengeId);

    if (!challenge || challenge.from !== player.id) {
        return sendPlayer(player, {
            type: "error",
            message: "Challenge not found"
        });
    }

    challenges.delete(challenge.id);

    const target = players.get(challenge.to);

    if (target) {
        sendPlayer(target, {
            type: "challenge_cancelled",
            fromName: player.name
        });
    }

    sendPlayer(player, {
        type: "challenge_cancelled"
    });

    console.log("Challenge cancelled:", challenge.id);
}
function handleChallengeResponse(player, message, accepted) {
    const challenge = challenges.get(message.challengeId);

    if (!challenge || challenge.to !== player.id) {
        return sendPlayer(player, {
            type: "error",
            message: "Challenge not found"
        });
    }

    challenges.delete(challenge.id);

    const challenger = players.get(challenge.from);

    if (
    !challenger ||
    !challenger.name ||
    !players.has(player.id) ||
    !players.has(challenger.id)
) {
    return sendPlayer(player, {
        type: "error",
        message: "One of the players is no longer online"
    });
}

    if (!accepted) {
        sendPlayer(challenger, {
            type: "challenge_rejected",
            targetName: player.name
        });

        return;
    }

    if (player.gameId || challenger.gameId) {
        return sendPlayer(player, {
            type: "error",
            message: "A player is already in a game"
        });
    }

    const game = {
        id: randomUUID(),
        players: [challenger.id, player.id],
        symbols: {
            [challenger.id]: "X",
            [player.id]: "O"
        },
        board: Array(9).fill(null),
        turn: "X",
        status: "playing",
        winnerId: null,
        winnerSymbol: null
    };

    games.set(game.id, game);

    challenger.gameId = game.id;
    player.gameId = game.id;

    sendPlayer(challenger, {
        type: "game_started",
        gameId: game.id,
        opponent: {
            userId: player.id,
            name: player.name
        },
        symbol: "X",
        board: game.board,
        turn: game.turn
    });

    sendPlayer(player, {
        type: "game_started",
        gameId: game.id,
        opponent: {
            userId: challenger.id,
            name: challenger.name
        },
        symbol: "O",
        board: game.board,
        turn: game.turn
    });

    broadcastPlayers();

    console.log("Game started:", game.id);
}

function handleMove(player, message) {
    const game = games.get(message.gameId);

    if (
        !game ||
        game.status !== "playing" ||
        !game.players.includes(player.id)
    ) {
        return sendPlayer(player, {
            type: "error",
            message: "Invalid game"
        });
    }

    const cell = message.cell;
    const symbol = game.symbols[player.id];

    if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
        return sendPlayer(player, {
            type: "error",
            message: "Invalid cell"
        });
    }

    if (symbol !== game.turn) {
        return sendPlayer(player, {
            type: "error",
            message: "Not your turn"
        });
    }

    if (game.board[cell] !== null) {
        return sendPlayer(player, {
            type: "error",
            message: "Cell is already occupied"
        });
    }

    game.board[cell] = symbol;

    const winner = findWinningSymbol(game.board);

    if (winner) {
        game.winnerSymbol = winner;
        game.winnerId = game.players.find(
            id => game.symbols[id] === winner
        );
    } else if (game.board.every(cell => cell !== null)) {
        game.status = "finished";
    } else {
        game.turn = game.turn === "X" ? "O" : "X";
    }

    for (const playerId of game.players) {
        const recipient = players.get(playerId);

        sendPlayer(recipient, {
            type: "game_updated",
            gameId: game.id,
            board: game.board,
            turn: game.turn,
            lastMove: {
                cell,
                symbol
            }
        });
    }

    if (winner) {
        endGame(game, "win");
    } else if (game.status === "finished") {
        endGame(game, "draw");
    }
}

function handleMessage(player, message) {
    switch (message.type) {
        case "register":
            handleRegister(player, message);
            break;

        case "challenge":
            handleChallenge(player, message);
            break;
        
        case "cancel_challenge":
            handleCancelChallenge(player, message);
            break;

        case "accept_challenge":
            handleChallengeResponse(player, message, true);
            break;

        case "reject_challenge":
            handleChallengeResponse(player, message, false);
            break;

        case "make_move":
            handleMove(player, message);
            break;

        default:
            sendPlayer(player, {
                type: "error",
                message: "Unknown message type"
            });
    }
}


function disconnectPlayer(player) {
    players.delete(player.id);

    for (const [id, challenge] of challenges) {
        if (
            challenge.from === player.id ||
            challenge.to === player.id
        ) {
            challenges.delete(id);

            const otherId =
                challenge.from === player.id
                    ? challenge.to
                    : challenge.from;

            sendPlayer(players.get(otherId), {
                type: "challenge_cancelled"
            });
        }
    }

    if (player.gameId) {
        const game = games.get(player.gameId);

        if (game && game.status === "playing") {
            const opponent = getGameOpponent(game, player.id);

            if (opponent) {
                opponent.points += 3;
                opponent.wins++;
                opponent.gameId = null;

                sendPlayer(opponent, {
                    type: "opponent_disconnected",
                    gameId: game.id
                });

                sendPlayer(opponent, {
                    type: "game_over",
                    gameId: game.id,
                    result: "opponent_disconnected",
                    winnerId: opponent.id,
                    winnerSymbol: game.symbols[opponent.id]
                });
            }

            games.delete(game.id);
        }
    }

    broadcastPlayers();

    console.log("Disconnected:", player.id);
}


wss.on("connection", socket => {
   const player = {
    id: randomUUID(),
    name: null,
    socket,
    gameId: null,
    points: 0,
    wins: 0,
    draws: 0,
    losses: 0
};

    console.log("New connection:", player.id);

    sendPlayer(player, {
        type: "welcome",
        userId: player.id
    });

    socket.on("message", rawMessage => {
        let message;

        try {
            message = JSON.parse(rawMessage.toString());
        } catch {
            return sendPlayer(player, {
                type: "error",
                message: "Invalid JSON"
            });
        }

       if (
    !message ||
    typeof message !== "object" ||
    Array.isArray(message) ||
    typeof message.type !== "string"
) {
    return sendPlayer(player, {
        type: "error",
        message: "Invalid message format"
    });
}

        handleMessage(player, message);
    });

    socket.on("close", () => {
        disconnectPlayer(player);
    });
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`XO Game running on port ${PORT}`);
});
