
const WebSocket = require("ws");

const URL = "ws://localhost:3000";

function connect() {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(URL);

        socket.on("open", () => resolve(socket));
        socket.on("error", reject);
    });
}

function waitFor(socket, type) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            socket.off("message", handler);
            reject(new Error("Timeout waiting for: " + type));
        }, 5000);

        function handler(raw) {
            const data = JSON.parse(raw.toString());

            if (data.type === type) {
                clearTimeout(timeout);
                socket.off("message", handler);
                resolve(data);
            }
        }

        socket.on("message", handler);
    });
}

async function main() {
    const player1 = await connect();
    const player2 = await connect();

    console.log("Two players connected");

    const registered1 = waitFor(player1, "registered");
    const registered2 = waitFor(player2, "registered");

    player1.send(JSON.stringify({
        type: "register",
        name: "Player X"
    }));

    player2.send(JSON.stringify({
        type: "register",
        name: "Player O"
    }));

    const p1 = await registered1;
    const p2 = await registered2;

    console.log("Both players registered");

    const challengeReceived = waitFor(
        player2,
        "challenge_received"
    );

    player1.send(JSON.stringify({
        type: "challenge",
        targetId: p2.userId
    }));

    const challenge = await challengeReceived;

    console.log("Challenge received");

    const gameStarted1 = waitFor(player1, "game_started");
    const gameStarted2 = waitFor(player2, "game_started");

    player2.send(JSON.stringify({
        type: "accept_challenge",
        challengeId: challenge.challengeId
    }));

    const game1 = await gameStarted1;
    const game2 = await gameStarted2;

    console.log("Game started");
    console.log("Player 1 symbol:", game1.symbol);
    console.log("Player 2 symbol:", game2.symbol);

    async function move(socket, cell) {
        const update1 = waitFor(player1, "game_updated");
        const update2 = waitFor(player2, "game_updated");

        socket.send(JSON.stringify({
            type: "make_move",
            gameId: game1.gameId,
            cell
        }));

        await Promise.all([update1, update2]);
    }

    await move(player1, 0);
    await move(player2, 3);
    await move(player1, 1);
    await move(player2, 4);

    const result1 = waitFor(player1, "game_over");
    const result2 = waitFor(player2, "game_over");

    await move(player1, 2);

    const [end1, end2] = await Promise.all([
        result1,
        result2
    ]);

    console.log("\nGame test completed!");
    console.log("Player 1 result:", end1.result);
    console.log("Winner ID matches:", end1.winnerId === p1.userId);
    console.log("Player 2 received same result:", end2.result);
    // Test rematch
const rematchChallenge = waitFor(player2, "challenge_received");

player1.send(JSON.stringify({
    type: "challenge",
    targetId: p2.userId
}));

const newChallenge = await rematchChallenge;

const rematch1 = waitFor(player1, "game_started");
const rematch2 = waitFor(player2, "game_started");

player2.send(JSON.stringify({
    type: "accept_challenge",
    challengeId: newChallenge.challengeId
}));

await Promise.all([rematch1, rematch2]);

console.log("Rematch started successfully!");

    player1.close();
    player2.close();
}

main().catch(error => {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
});
