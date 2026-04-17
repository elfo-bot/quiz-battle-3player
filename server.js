const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static('public'));

// Get local IP
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// Game State
let gameState = {
  players: [],
  status: 'waiting', // waiting, playing, scored
  currentQuestion: 0,
  scores: {}
};

const questions = [
  { q: 'How many letters in "CAT"?', a: '3', options: ['2', '3', '4', '5'] },
  { q: 'What is 2 + 3?', a: '5', options: ['4', '5', '6', '7'] },
  { q: 'Which is a fruit?', a: 'Apple', options: ['Car', 'Apple', 'Table', 'Chair'] },
  { q: 'How many days in a week?', a: '7', options: ['5', '6', '7', '8'] },
  { q: 'What color is the sky?', a: 'Blue', options: ['Green', 'Blue', 'Red', 'Yellow'] }
];

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  // Join game
  socket.on('join', (name) => {
    if (gameState.players.length >= 3) {
      socket.emit('full', 'Game is full!');
      return;
    }
    
    const player = { id: socket.id, name: name || `Player ${gameState.players.length + 1}` };
    gameState.players.push(player);
    gameState.scores[socket.id] = 0;
    
    io.emit('players', gameState.players.map(p => ({ ...p, score: gameState.scores[p.id] })));
    
    // Start game if 3 players
    if (gameState.players.length === 3) {
      setTimeout(() => startGame(), 3000);
    }
  });

  // Answer question
  socket.on('answer', (answer) => {
    if (gameState.status !== 'playing') return;
    if (gameState.currentPlayer !== socket.id) return;
    
    const q = questions[gameState.currentQuestion];
    const correct = answer === q.a;
    
    if (correct) {
      gameState.scores[socket.id] = (gameState.scores[socket.id] || 0) + 10;
    }
    
    // Next question or end game
    gameState.currentQuestion++;
    io.emit('answered', { player: socket.id, correct, score: gameState.scores[socket.id] });
    
    if (gameState.currentQuestion >= questions.length) {
      endGame();
    } else {
      gameState.currentPlayer = gameState.players[(gameState.currentQuestion) % 3].id;
      io.emit('question', { 
        q: questions[gameState.currentQuestion].q,
        options: questions[gameState.currentQuestion].options
      });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    gameState.players = gameState.players.filter(p => p.id !== socket.id);
    delete gameState.scores[socket.id];
    io.emit('players', gameState.players);
    if (gameState.players.length < 3) {
      gameState.status = 'waiting';
    }
  });
});

function startGame() {
  gameState.status = 'playing';
  gameState.currentQuestion = 0;
  gameState.currentPlayer = gameState.players[0].id;
  
  io.emit('question', { 
    q: questions[0].q,
    options: questions[0].options
  });
}

function endGame() {
  gameState.status = 'scored';
  const leaderboard = Object.entries(gameState.scores)
    .sort((a, b) => b[1] - a[1])
    .map(([id, score], i) => ({
      rank: i + 1,
      player: gameState.players.find(p => p.id === id)?.name,
      score
    }));
  
  io.emit('gameover', leaderboard);
}

const PORT = 3000;
const IP = getLocalIP();
server.listen(PORT, () => {
  console.log(`\n🎮 Multiplayer Quiz Game`);
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   Network: http://${IP}:${PORT}`);
  console.log(`\n📱 Join from phones on same WiFi!`);
});