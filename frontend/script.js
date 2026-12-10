
(function () {
    let socket = null;
    let myId = null;
    let myName = "";
    let opponentId = null;
    let pendingChallengeId = null;
    let gameId = null;
    let mySymbol = null;
    let currentTurn = null;
    let inGame = false;
    let gameMode = "online";
    let localPlayerOne = "";
    let localPlayerTwo = "";
    let localTurn = "X";
    let localBoard = Array(9).fill(null);
    let localGameActive = false;

    const statusEl = document.getElementById("status");
    const listEl = document.getElementById("playersList");
    const usernameEl = document.getElementById("username");
    const cells = document.querySelectorAll(".cell");

    let players = [];

    // Status
    function setStatus(message) {
        statusEl.textContent = message;
    }

    // Modals
    function hideModals() {
        document.querySelectorAll(".modal-overlay").forEach(modal => {
            modal.classList.add("hidden");
        });
    }

    function showModal(id) {
        hideModals();
        document.getElementById(id).classList.remove("hidden");
    }

    // Send messages to server
    function send(data) {
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            setStatus("Not connected to server");
            return false;
        }

        socket.send(JSON.stringify(data));
        return true;
    }

    // Board
    function renderBoard(board) {
        cells.forEach((cell, index) => {
            const symbol = board[index];

            cell.textContent = symbol || "";
            cell.classList.remove("x", "o");
            cell.classList.remove("win-cell");

            if (symbol) {
                cell.classList.add(symbol.toLowerCase());
            }

            cell.disabled =
                !inGame ||
                !symbolIsMyTurn() ||
                Boolean(symbol);
        });
    }

    function symbolIsMyTurn() {
        return mySymbol === currentTurn;
    }

   function clearBoard() {
    cells.forEach(cell => {
        cell.textContent = "";
        cell.classList.remove("x", "o", "win-cell");
        cell.disabled = true;
    });
}

function getWinningLine(board) {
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

    for (const line of combinations) {
        const [a, b, c] = line;

        if (
            board[a] &&
            board[a] === board[b] &&
            board[a] === board[c]
        ) {
            return line;
        }
    }

    return [];
}

function animateWinningLine(line, callback) {
    cells.forEach(cell => {
        cell.disabled = true;
        cell.classList.remove("win-cell");
    });

    line.forEach((index, step) => {
        setTimeout(() => {
            cells[index].classList.add("win-cell");

            if (step === line.length - 1) {
                setTimeout(callback, 500);
            }
        }, step * 350);
    });
}


    function updateTurnStatus() {
        if (!inGame) return;

        setStatus(
            symbolIsMyTurn()
                ? "Your turn (" + mySymbol + ")"
                : "Opponent turn (" + currentTurn + ")"
        );

        cells.forEach(cell => {
            cell.disabled =
                !symbolIsMyTurn() || Boolean(cell.textContent);
        });
    }

    // Player list
   
function renderPlayers(data) {
    if (!Array.isArray(data)) return;

    players = data;
    listEl.innerHTML = "";

    players.forEach((player, index) => {
        const isMe = player.userId === myId;

        const row = document.createElement("div");
        row.className = "player-item " +
            (index < 3 ? "rank-" + (index + 1) : "rank-rest");

        // Rank
        const badge = document.createElement("div");
        badge.className = "rank-badge";
        badge.textContent =
            ["1st", "2nd", "3rd"][index] || (index + 1) + "th";

        // Player information
        const meta = document.createElement("div");
        meta.className = "player-meta";

        const name = document.createElement("div");
        name.className = "name";
        name.textContent = player.name;

        const stats = document.createElement("div");
        stats.className = "stats";
        stats.textContent =
            `${player.inGame ? "In Game" : "Online"} • ${player.wins} Wins • ${player.draws} Draws`;

        const points = document.createElement("div");
        points.className = "pts";
        points.textContent = `${player.points} Points`;

        meta.appendChild(name);
        meta.appendChild(stats);
        meta.appendChild(points);

        // Play button
        const button = document.createElement("button");
        button.type = "button";
        button.className = "play-btn" + (isMe ? " me" : "");
        button.textContent = isMe ? "You" : "Play";

        button.disabled =
            isMe ||
            inGame ||
            player.inGame;

        if (!isMe) {
            button.addEventListener("click", () => {
                challengePlayer(player.userId);
            });
        }

        row.appendChild(badge);
        row.appendChild(meta);
        row.appendChild(button);

        listEl.appendChild(row);
    });
}

    // Registration
    function registerPlayer() {
        const name = usernameEl.value.trim();

        if (!name) {
            alert("Enter a username");
            return;
        }

        if (name.length > 23) {
            alert("Name too long (max 23)");
            return;
        }

        myName = name;

        send({
            type: "register",
            name
        });
    }

    // Challenge
    function challengePlayer(targetId) {
        if (inGame) return;

        if (send({
            type: "challenge",
            targetId
        })) {
            opponentId = targetId;
        }
    }

    function acceptChallenge() {
        const challengeId =
            document.getElementById("acceptBtn").dataset.challengeId;

        if (!challengeId) return;

        send({
            type: "accept_challenge",
            challengeId
        });

        hideModals();
    }

    function rejectChallenge() {
        const challengeId =
            document.getElementById("declineBtn").dataset.challengeId;

        if (!challengeId) return;

        send({
            type: "reject_challenge",
            challengeId
        });

        hideModals();
    }
    function cancelChallenge() {
        if (!pendingChallengeId) return;

        const sent = send({
        type: "cancel_challenge",
        challengeId: pendingChallengeId
    });

    if (sent) {
        pendingChallengeId = null;
        opponentId = null;
        hideModals();
        setStatus("Challenge cancelled");
    }
}
    // Moves
    function makeMove(cell) {
        if (!inGame || !symbolIsMyTurn()) return;

        const index = Number(cell) - 1;

        if (!Number.isInteger(index) || index < 0 || index > 8) {
            return;
        }

        if (send({
            type: "make_move",
            gameId,
            cell: index
        })) {
            // Server will update the board for both players.
        }
    }

    // Server messages
    function processMessage(event) {
        let data;

        try {
            data = JSON.parse(event.data);
        } catch {
            return;
        }

        switch (data.type) {
            case "welcome":
                myId = data.userId;

                if (myName) {
                    send({
                        type: "register",
                        name: myName
                    });
                }
                break;

            case "registered":
                myId = data.userId;
                myName = data.name;
                setStatus("Playing as " + myName);
                break;

            case "players":
                renderPlayers(data.players);
                break;

            case "challenge_sent":
                pendingChallengeId = data.challengeId;
                opponentId = players.find(
                    p => p.userId === data.challengeId
                )?.userId || opponentId;

                showModal("modalWait");
                setStatus("Waiting for " + data.targetName);
                break;

            case "challenge_received":
                opponentId = data.fromId;

                document.getElementById("requestUsername").textContent =
                    data.fromName;

                document.getElementById("acceptBtn")
                    .dataset.challengeId = data.challengeId;

                document.getElementById("declineBtn")
                    .dataset.challengeId = data.challengeId;

                showModal("modalJoin");
                break;

            case "challenge_rejected":
                hideModals();
                setStatus(data.targetName + " declined the challenge");
                break;

            case "challenge_cancelled":
                pendingChallengeId = null;
                opponentId = null;

                hideModals();
                setStatus("Challenge cancelled");
                break;

            case "game_started":
                hideModals();

                gameId = data.gameId;
                opponentId = data.opponent.userId;
                mySymbol = data.symbol;
                currentTurn = data.turn;
                inGame = true;

                renderBoard(data.board);
                updateTurnStatus();

                setStatus(
                    "Playing against " + data.opponent.name +
                    " · You are " + mySymbol
                );
                break;

            case "game_updated":
                if (data.gameId !== gameId) break;

                currentTurn = data.turn;

                renderBoard(data.board);

                if (inGame) {
                    updateTurnStatus();
                }
                break;

           
case "game_over":
    inGame = false;
    currentTurn = null;

    cells.forEach(cell => {
        cell.disabled = true;
    });

    if (data.result === "draw") {
        showModal("modalDraw");
        setStatus("Game ended in a draw");

    } else {
        const board = Array.from(cells, cell =>
            cell.textContent || null
        );

        const winningLine = getWinningLine(board);

        const showResult = () => {
            if (data.winnerId === myId) {
                showModal("modalWin");
                setStatus("You won!");
            } else {
                showModal("modalLose");
                setStatus("You lost!");
            }
        };

        if (winningLine.length > 0) {
            animateWinningLine(winningLine, showResult);
        } else {
            showResult();
        }
    }
    break;

            case "opponent_disconnected":
                inGame = false;
                gameId = null;
                mySymbol = null;
                currentTurn = null;
                clearBoard();
                hideModals();
                setStatus("Opponent disconnected");
                break;

            case "error":
                hideModals();
                setStatus(data.message);
                console.error("Server error:", data.message);
                break;
        }
    }
    function selectMode(mode) {
    gameMode = mode;
    localGameActive = false;
    localBoard = Array(9).fill(null);

    clearBoard();
    hideModals();

    document.getElementById("localMode")
        .classList.toggle("active", mode === "local");

    document.getElementById("onlineMode")
        .classList.toggle("active", mode === "online");

    document.querySelector(".create-username-container")
        .classList.toggle("hidden", mode === "local");

    document.getElementById("localSetup")
        .classList.toggle("hidden", mode !== "local");

    document.getElementById("find-friends")
        .classList.toggle("hidden", mode === "local");

    setStatus(
        mode === "local"
            ? "Local Mode · Enter both players' names"
            : "Online Mode"
    );
}
    function startLocalGame() {
    localPlayerOne = document.getElementById("playerOne").value.trim();
    localPlayerTwo = document.getElementById("playerTwo").value.trim();

    if (!localPlayerOne || !localPlayerTwo) {
        alert("Enter both players' names");
        return;
    }

    if (localPlayerOne === localPlayerTwo) {
        alert("Players must have different names");
        return;
    }

    localBoard = Array(9).fill(null);
    localTurn = "X";
    localGameActive = true;
    inGame = false;

    renderLocalBoard();

    setStatus(localPlayerOne + " (X) starts!");
}

function renderLocalBoard() {
    cells.forEach((cell, index) => {
        const symbol = localBoard[index];

        cell.textContent = symbol || "";
        cell.classList.remove("x", "o");
        cell.classList.remove("win-cell");

        if (symbol) {
            cell.classList.add(symbol.toLowerCase());
        }

        cell.disabled = !localGameActive || Boolean(symbol);
    });
}
    function makeLocalMove(cell) {
    if (!localGameActive) return;

    const index = Number(cell) - 1;

    if (index < 0 || index > 8 || localBoard[index] !== null) {
        return;
    }

    localBoard[index] = localTurn;

    const winner = checkLocalWinner();

  if (winner) {
    localGameActive = false;
    renderLocalBoard();

    const winnerName = winner === "X"
        ? localPlayerOne
        : localPlayerTwo;

    setStatus(winnerName + " wins!");

    const winningLine = getWinningLine(localBoard);

    animateWinningLine(winningLine, () => {
        showModal("modalWin");
    });

    return;
}
    if (localBoard.every(cell => cell !== null)) {
        localGameActive = false;
        renderLocalBoard();
        setStatus("It's a draw!");
        showModal("modalDraw");
        return;
    }

    localTurn = localTurn === "X" ? "O" : "X";

    renderLocalBoard();

    const currentPlayer = localTurn === "X"
        ? localPlayerOne
        : localPlayerTwo;

    setStatus(currentPlayer + "'s turn (" + localTurn + ")");
}

function checkLocalWinner() {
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
            localBoard[a] &&
            localBoard[a] === localBoard[b] &&
            localBoard[a] === localBoard[c]
        ) {
            return localBoard[a];
        }
    }

    return null;
}
    // Connection
    function connect() {
        const protocol =
            location.protocol === "https:" ? "wss:" : "ws:";

        socket = new WebSocket(
            protocol + "//" + location.host
        );

        socket.onopen = () => {
            setStatus("Connected to server");
        };

        socket.onmessage = processMessage;

        socket.onclose = () => {
            inGame = false;
            gameId = null;
            clearBoard();
            setStatus("Disconnected · reconnecting...");

            setTimeout(connect, 2000);
        };

        socket.onerror = () => {
            setStatus("Connection error");
        };
    }

    // Events
    document.getElementById("createBtn")
        .addEventListener("click", registerPlayer);
    document.getElementById("localMode")
        .addEventListener("click", () => selectMode("local"));

    document.getElementById("onlineMode")
        .addEventListener("click", () => selectMode("online"));
    document.getElementById("startLocal")
        .addEventListener("click", startLocalGame);
    usernameEl.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            registerPlayer();
        }
    });

    document.getElementById("acceptBtn")
        .addEventListener("click", acceptChallenge);

    document.getElementById("declineBtn")
        .addEventListener("click", rejectChallenge);
    
    document.getElementById("cancelChallengeBtn")
    .addEventListener("click", cancelChallenge);

    document.querySelectorAll(".closeBtn").forEach(button => {
    button.addEventListener("click", () => {
        hideModals();

        if (gameMode === "local") {
            localBoard = Array(9).fill(null);
            localGameActive = false;
            clearBoard();
        } else {
            clearBoard();
        }
    });
});

   document.querySelectorAll(".againBtn").forEach(button => {
    button.addEventListener("click", () => {
        hideModals();

        if (gameMode === "local") {
            localBoard = Array(9).fill(null);
            localTurn = "X";
            localGameActive = true;

            renderLocalBoard();
            setStatus(localPlayerOne + " (X) starts!");

        } else {
            if (opponentId && !inGame) {
                challengePlayer(opponentId);
            }
        }
    });
});

  cells.forEach(cell => {
    cell.addEventListener("click", () => {
        if (gameMode === "local") {
            makeLocalMove(cell.dataset.cell);
        } else {
            makeMove(cell.dataset.cell);
        }
    });
});
    clearBoard();
    hideModals();
    connect();
})();

