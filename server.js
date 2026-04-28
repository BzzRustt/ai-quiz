const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// ─── Questions ───────────────────────────────────────────────────────────────
const QUESTIONS = [
  {
    q: "Which company created ChatGPT?",
    options: ["Google", "Microsoft", "OpenAI", "Meta"],
    answer: 2
  },
  {
    q: "What does 'GPT' stand for?",
    options: ["General Processing Technology", "Generative Pre-trained Transformer", "Global Prediction Tool", "Graphical Processing Tensor"],
    answer: 1
  },
  {
    q: "What does 'hallucination' mean when an AI chatbot does it?",
    options: ["It generates confident but false information", "It crashes and needs restarting", "It refuses to answer the question", "It asks the user for more context"],
    answer: 0
  },
  {
    q: "Which company developed the Claude AI assistant?",
    options: ["OpenAI", "Google", "Microsoft", "Anthropic"],
    answer: 3
  },
  {
    q: "In AI, what is a 'prompt'?",
    options: ["A reminder notification from the app", "An auto-complete suggestion", "The text instruction or question you give to an AI model", "A type of neural network layer"],
    answer: 2
  },
  {
    q: "Which company developed the Gemini AI model?",
    options: ["Google", "Apple", "Amazon", "Meta"],
    answer: 0
  },
  {
    q: "Which of these best describes 'machine learning'?",
    options: ["Programming robots to operate physical machines", "Systems that improve automatically through experience and data", "Writing software manually for every possible scenario", "A type of computer hardware upgrade"],
    answer: 1
  },
  {
    q: "What does 'RAG' stand for in enterprise AI?",
    options: ["Randomised Activation Graph", "Real-time AI Generation", "Recursive Aggregation Gate", "Retrieval-Augmented Generation"],
    answer: 3
  },
  {
    q: "Which AI system famously defeated world champions at the board game Go in 2016?",
    options: ["Deep Blue", "Watson", "AlphaGo", "GPT-3"],
    answer: 2
  },
  {
    q: "What is the 'Turing Test' designed to assess?",
    options: ["How fast a computer processes data", "Whether a machine can exhibit behaviour indistinguishable from a human", "The accuracy of a speech recognition system", "How well an AI plays strategy games"],
    answer: 1
  },
  {
    q: "In what year did OpenAI launch ChatGPT to the public?",
    options: ["2020", "2021", "2022", "2024"],
    answer: 2
  },
  {
    q: "What does 'fine-tuning' an AI model involve?",
    options: ["Further training a pre-built model on specific data to improve it for a task", "Adjusting the font and layout of an AI application", "Deleting unused parameters to make the model smaller", "Switching the model to a faster server"],
    answer: 0
  },
  {
    q: "Which of these is a well-known AI image generation tool?",
    options: ["Notion", "DALL-E", "Slack", "Figma"],
    answer: 1
  },
  {
    q: "What does 'multimodal AI' mean?",
    options: ["AI that operates in multiple languages only", "AI that has multiple personality modes", "Running multiple AI models in parallel", "AI that can handle inputs like text, images, and audio together"],
    answer: 3
  },
  {
    q: "What is 'prompt engineering'?",
    options: ["Building the hardware infrastructure that runs AI", "A type of supervised machine learning algorithm", "The skill of crafting effective instructions to get the best output from an AI", "Debugging errors in AI source code"],
    answer: 2
  },
  {
    q: "What is the 'context window' of a large language model?",
    options: ["The browser window used to access a chatbot", "The maximum amount of text the model can read and consider in one interaction", "The number of simultaneous users a model supports", "The time limit before a session automatically resets"],
    answer: 1
  },
  {
    q: "Which two organisations co-developed GitHub Copilot, the AI coding assistant?",
    options: ["OpenAI and Microsoft", "Google and Apple", "Meta and Amazon", "IBM and Oracle"],
    answer: 0
  },
  {
    q: "What does it mean for an AI model to be 'open source'?",
    options: ["The AI is only available via a web browser", "The AI has no content restrictions", "The model's code and weights are publicly available for anyone to inspect or use", "The AI is completely free with no usage limits"],
    answer: 2
  },
  {
    q: "What is 'overfitting' in machine learning?",
    options: ["When a model is too large to run on available hardware", "When a model learns training data so closely it performs poorly on new, unseen data", "When too many users access the model at once", "When a model's response time exceeds acceptable limits"],
    answer: 1
  },
  {
    q: "What does the term 'AI alignment' broadly refer to?",
    options: ["Ensuring AI systems behave in accordance with human values and intentions", "Making AI-generated text grammatically correct", "Synchronising multiple AI models to run simultaneously", "Locating AI data centres in the same geographic region"],
    answer: 0
  }
];

// ─── Game State ───────────────────────────────────────────────────────────────
let state = {
  phase: 'lobby',
  players: {},
  startTime: null,
  resetTimer: null,
  endedBy: null
};

function resetState() {
  if (state.resetTimer) clearTimeout(state.resetTimer);
  state = { phase: 'lobby', players: {}, startTime: null, resetTimer: null, endedBy: null };
  io.emit('stateReset');
  console.log('[Server] State reset — ready for new session');
}

function getPublicPlayers() {
  return Object.entries(state.players).map(([id, p]) => ({
    id,
    name: p.name,
    currentQ: p.currentQ,
    done: p.done,
    score: p.answers.filter((a, i) => a !== null && a === QUESTIONS[i].answer).length,
    answers: p.answers,
    totalTime: p.totalTime || 0
  }));
}

function checkAllDone() {
  const players = Object.values(state.players);
  if (players.length === 0) return false;
  return players.every(p => p.done);
}

function buildLeaderboard() {
  return Object.entries(state.players)
    .map(([id, p]) => {
      const correct = p.answers.filter((a, i) => a !== null && a === QUESTIONS[i].answer).length;
      const answered = p.answers.filter(a => a !== null).length;
      const avgTime = answered > 0
        ? p.answerTimes.filter((_, i) => p.answers[i] !== null).reduce((s, t) => s + t, 0) / answered / 1000
        : 0;
      return {
        id,
        name: p.name,
        correct,
        total: QUESTIONS.length,
        accuracy: Math.round((correct / QUESTIONS.length) * 100),
        avgTime: Math.round(avgTime * 10) / 10,
        totalTime: p.totalTime || 0,
        answers: p.answers
      };
    })
    .sort((a, b) => b.correct - a.correct || a.totalTime - b.totalTime);
}

function triggerResults(endedBy = null) {
  state.phase = 'results';
  state.endedBy = endedBy;
  const leaderboard = buildLeaderboard();
  io.emit('showResults', { leaderboard, questions: QUESTIONS, endedBy });
  console.log(`[Game] Results shown${endedBy ? ` (ended early by ${endedBy})` : ''}`);
  state.resetTimer = setTimeout(resetState, 120000);
}

// ─── Socket.io ────────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  socket.emit('phaseSync', { phase: state.phase });
  if (state.phase === 'lobby') socket.emit('playerList', getPublicPlayers());

  socket.on('register', (name) => {
    if (state.phase !== 'lobby') { socket.emit('blocked'); return; }
    const trimmed = String(name).trim().slice(0, 30);
    if (!trimmed) return;

    state.players[socket.id] = {
      name: trimmed,
      answers: new Array(QUESTIONS.length).fill(null),
      answerTimes: new Array(QUESTIONS.length).fill(0),
      currentQ: 0,
      done: false,
      totalTime: 0,
      qStartTime: null
    };

    socket.emit('registered', { name: trimmed });
    io.emit('playerList', getPublicPlayers());
    console.log(`[Register] ${trimmed}`);
  });

  socket.on('startGame', () => {
    if (state.phase !== 'lobby') return;
    if (!state.players[socket.id]) return;
    if (Object.keys(state.players).length < 1) return;

    state.phase = 'game';
    state.startTime = Date.now();
    for (const p of Object.values(state.players)) p.qStartTime = Date.now();

    io.emit('gameStart', { questions: QUESTIONS.map(q => ({ q: q.q, options: q.options })) });
    console.log('[Game] Started');
  });

  socket.on('submitAnswer', ({ questionIndex, answer }) => {
    if (state.phase !== 'game') return;
    const player = state.players[socket.id];
    if (!player || questionIndex !== player.currentQ || player.done) return;

    const elapsed = Date.now() - (player.qStartTime || state.startTime);
    player.answers[questionIndex] = answer;
    player.answerTimes[questionIndex] = elapsed;
    player.totalTime += elapsed;
    player.currentQ = questionIndex + 1;
    player.qStartTime = Date.now();

    if (player.currentQ >= QUESTIONS.length) player.done = true;

    io.emit('playerProgress', getPublicPlayers());
    if (checkAllDone()) triggerResults();
  });

  // End quiz for this player only — fills remaining questions with null
  socket.on('endQuizForMe', () => {
    if (state.phase !== 'game') return;
    const player = state.players[socket.id];
    if (!player || player.done) return;

    for (let i = player.currentQ; i < QUESTIONS.length; i++) {
      player.answers[i] = null;
      player.answerTimes[i] = 0;
    }
    player.currentQ = QUESTIONS.length;
    player.done = true;

    io.emit('playerProgress', getPublicPlayers());
    console.log(`[EndMe] ${player.name} exited early`);
    if (checkAllDone()) triggerResults();
  });

  // End quiz for everyone — fills all remaining answers with null
  socket.on('endQuizForAll', () => {
    if (state.phase !== 'game') return;
    const player = state.players[socket.id];
    if (!player) return;

    const endedByName = player.name;
    for (const p of Object.values(state.players)) {
      if (!p.done) {
        for (let i = p.currentQ; i < QUESTIONS.length; i++) {
          p.answers[i] = null;
          p.answerTimes[i] = 0;
        }
        p.currentQ = QUESTIONS.length;
        p.done = true;
      }
    }

    console.log(`[EndAll] ${endedByName} ended the game for everyone`);
    triggerResults(endedByName);
  });

  // Any player on the results screen can start a fresh lobby
  socket.on('requestNewGame', () => {
    if (state.phase !== 'results') return;
    console.log(`[NewGame] Requested by ${state.players[socket.id]?.name || socket.id}`);
    resetState();
  });

  socket.on('disconnect', () => {
    console.log(`[-] Disconnected: ${socket.id}`);
    if (state.players[socket.id]) {
      const name = state.players[socket.id].name;
      delete state.players[socket.id];

      if (state.phase === 'lobby') {
        io.emit('playerList', getPublicPlayers());
      } else if (state.phase === 'game') {
        io.emit('playerProgress', getPublicPlayers());
        if (checkAllDone()) triggerResults();
      }
      console.log(`[Disconnect] ${name}`);
    }
  });
});

// ─── Static files ─────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

server.listen(PORT, () => {
  console.log(`\n🚀 AI Quiz Game running at http://localhost:${PORT}\n`);
});
