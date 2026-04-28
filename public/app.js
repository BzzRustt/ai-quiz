/* ── State ── */
const socket = io();

let myName = null;
let questions = [];
let currentQ = 0;
let timerInterval = null;
let timerSeconds = 25;
let answered = false;
let playerData = [];
let myAnswers = [];
let waitingForOthers = false;
let isReviewing = false;   // true when player is on results screen

/* ── Screen helpers ── */
const screens = {
  blocked: document.getElementById('screen-blocked'),
  lobby:   document.getElementById('screen-lobby'),
  game:    document.getElementById('screen-game'),
  results: document.getElementById('screen-results')
};

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.add('hidden'));
  screens[name].classList.remove('hidden');
  isReviewing = (name === 'results');
}

/* ── DOM refs ── */
const nameInput        = document.getElementById('name-input');
const btnRegister      = document.getElementById('btn-register');
const btnStart         = document.getElementById('btn-start');
const registerPanel    = document.getElementById('register-panel');
const waitingPanel     = document.getElementById('waiting-panel');
const registerError    = document.getElementById('register-error');
const playerListEl     = document.getElementById('player-list');
const playerCountEl    = document.getElementById('player-count');
const qNumber          = document.getElementById('q-number');
const timerDisplay     = document.getElementById('timer-display');
const timerBar         = document.getElementById('timer-bar');
const questionText     = document.getElementById('question-text');
const optionsGrid      = document.getElementById('options-grid');
const qBlocks          = document.getElementById('q-blocks');
const rivalsList       = document.getElementById('rivals-list');
const leaderboardEl    = document.getElementById('leaderboard');
const resetCountdown   = document.getElementById('reset-countdown');
const confettiCanvas   = document.getElementById('confetti-canvas');
const btnEndMe         = document.getElementById('btn-end-me');
const btnEndAll        = document.getElementById('btn-end-all');
const waitingOverlay   = document.getElementById('waiting-overlay');
const waitingRivalsEl  = document.getElementById('waiting-rivals');
const endedByBanner    = document.getElementById('ended-by-banner');
const answerReviewEl   = document.getElementById('answer-review');
const btnNewGame       = document.getElementById('btn-new-game');
const newGameNotice    = document.getElementById('new-game-notice');
const btnJoinNew       = document.getElementById('btn-join-new');

/* ── Reset client to clean lobby state ── */
function doClientReset() {
  myName = null;
  questions = [];
  currentQ = 0;
  myAnswers = [];
  waitingForOthers = false;
  isReviewing = false;
  clearTimerInterval();
  waitingOverlay.classList.add('hidden');
  newGameNotice.classList.add('hidden');
  registerPanel.classList.remove('hidden');
  waitingPanel.classList.add('hidden');
  nameInput.value = '';
  showScreen('lobby');
}

/* ── Socket Events ── */
socket.on('phaseSync', ({ phase }) => {
  if (phase === 'lobby') showScreen('lobby');
  else showScreen('blocked');
});

socket.on('blocked', () => showScreen('blocked'));

socket.on('stateReset', () => {
  // If the player is on the results screen reviewing, don't yank them away —
  // show a non-intrusive banner so they can choose to join.
  if (isReviewing) {
    newGameNotice.classList.remove('hidden');
    return;
  }
  doClientReset();
});

socket.on('registered', ({ name }) => {
  myName = name;
  registerPanel.classList.add('hidden');
  waitingPanel.classList.remove('hidden');
});

socket.on('playerList', (players) => {
  playerData = players;
  const count = players.length;
  playerCountEl.textContent = `${count} player${count !== 1 ? 's' : ''} ready`;
  playerListEl.innerHTML = players.map(p => `<li>${escHtml(p.name)}</li>`).join('');
});

socket.on('gameStart', ({ questions: qs }) => {
  questions = qs;
  currentQ = 0;
  myAnswers = new Array(qs.length).fill(null);
  waitingForOthers = false;
  waitingOverlay.classList.add('hidden');
  showScreen('game');
  buildQBlocks();
  loadQuestion(0);
});

socket.on('playerProgress', (players) => {
  playerData = players;
  updateRivals();
  updateQBlocks();
  if (waitingForOthers) updateWaitingRivals();
});

socket.on('showResults', ({ leaderboard, questions: qs, endedBy }) => {
  clearTimerInterval();
  waitingOverlay.classList.add('hidden');
  showScreen('results');   // sets isReviewing = true

  if (endedBy) {
    endedByBanner.textContent = `⚠ Quiz ended early by ${endedBy}`;
    endedByBanner.classList.remove('hidden');
  } else {
    endedByBanner.classList.add('hidden');
  }

  renderLeaderboard(leaderboard);
  renderAnswerReview(qs, leaderboard);
  if (leaderboard.length > 0) launchConfetti();

  let secs = 120;
  resetCountdown.textContent = `Auto-resets in ${secs}s`;
  const cd = setInterval(() => {
    secs--;
    if (secs > 0) {
      resetCountdown.textContent = `Auto-resets in ${secs}s`;
    } else {
      clearInterval(cd);
      resetCountdown.textContent = '';
    }
  }, 1000);
});

/* ── Register ── */
btnRegister.addEventListener('click', registerPlayer);
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') registerPlayer(); });

function registerPlayer() {
  const name = nameInput.value.trim();
  if (!name) { registerError.classList.remove('hidden'); return; }
  registerError.classList.add('hidden');
  socket.emit('register', name);
}

/* ── Lobby: start ── */
btnStart.addEventListener('click', () => socket.emit('startGame'));

/* ── Results: start new game ── */
btnNewGame.addEventListener('click', () => {
  socket.emit('requestNewGame');
  // We triggered it — navigate to lobby immediately
  doClientReset();
});

/* ── Results: join new game from notice banner ── */
btnJoinNew.addEventListener('click', doClientReset);

/* ── End quiz buttons ── */
btnEndMe.addEventListener('click', () => {
  if (waitingForOthers) return;
  if (!confirm('Submit your remaining answers and wait for others to finish?')) return;
  waitingForOthers = true;
  clearTimerInterval();
  answered = true;
  socket.emit('endQuizForMe');
  waitingOverlay.classList.remove('hidden');
  updateWaitingRivals();
});

btnEndAll.addEventListener('click', () => {
  if (!confirm('End the quiz for ALL players right now? This cannot be undone.')) return;
  clearTimerInterval();
  socket.emit('endQuizForAll');
});

/* ── Game: build Q blocks ── */
function buildQBlocks() {
  qBlocks.innerHTML = '';
  for (let i = 0; i < questions.length; i++) {
    const b = document.createElement('div');
    b.className = 'q-block';
    b.id = `qb-${i}`;
    b.textContent = i + 1;
    qBlocks.appendChild(b);
  }
}

function updateQBlocks() {
  for (let i = 0; i < questions.length; i++) {
    const el = document.getElementById(`qb-${i}`);
    if (!el) continue;
    el.className = 'q-block';
    if (i === currentQ && !waitingForOthers) el.classList.add('current');
    else if (i < currentQ || waitingForOthers) el.classList.add(myAnswers[i] !== null ? 'answered' : 'skipped');
  }
}

/* ── Game: load question ── */
function loadQuestion(idx) {
  clearTimerInterval();
  if (idx >= questions.length || waitingForOthers) return;

  currentQ = idx;
  answered = false;

  const q = questions[idx];
  qNumber.textContent = `Question ${idx + 1} of ${questions.length}`;
  questionText.textContent = q.q;

  optionsGrid.innerHTML = '';
  const labels = ['A', 'B', 'C', 'D'];
  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.innerHTML = `<span class="option-label">${labels[i]}</span><span>${escHtml(opt)}</span>`;
    btn.addEventListener('click', () => selectAnswer(i, btn));
    optionsGrid.appendChild(btn);
  });

  updateQBlocks();
  updateRivals();
  startTimer();
}

/* ── Timer ── */
function startTimer() {
  timerSeconds = 25;
  updateTimerUI(25);

  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerUI(timerSeconds);
    if (timerSeconds <= 0) {
      clearTimerInterval();
      if (!answered) submitAnswer(null);
    }
  }, 1000);
}

function updateTimerUI(secs) {
  timerDisplay.textContent = secs;
  timerBar.style.width = ((secs / 25) * 100) + '%';
  timerDisplay.classList.remove('warning', 'danger');
  timerBar.classList.remove('warning', 'danger');
  if (secs <= 5) {
    timerDisplay.classList.add('danger');
    timerBar.classList.add('danger');
  } else if (secs <= 10) {
    timerDisplay.classList.add('warning');
    timerBar.classList.add('warning');
  }
}

function clearTimerInterval() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

/* ── Answer ── */
function selectAnswer(idx, btn) {
  if (answered || waitingForOthers) return;
  answered = true;
  clearTimerInterval();
  btn.classList.add('selected');
  optionsGrid.querySelectorAll('.option-btn').forEach(b => b.classList.add('disabled'));
  myAnswers[currentQ] = idx;
  submitAnswer(idx);
  setTimeout(() => {
    if (!waitingForOthers && currentQ + 1 < questions.length) loadQuestion(currentQ + 1);
  }, 600);
}

function submitAnswer(answerIdx) {
  socket.emit('submitAnswer', { questionIndex: currentQ, answer: answerIdx });
  myAnswers[currentQ] = answerIdx;
  updateQBlocks();
  if (answerIdx === null && !waitingForOthers) {
    setTimeout(() => {
      if (currentQ + 1 < questions.length) loadQuestion(currentQ + 1);
    }, 400);
  }
}

/* ── Rivals panel ── */
function updateRivals() {
  rivalsList.innerHTML = '';
  playerData.forEach(p => {
    const initials = p.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const div = document.createElement('div');
    div.className = 'rival-item' + (p.done ? ' rival-done' : '');
    div.innerHTML = `
      <div class="rival-avatar">${escHtml(initials)}</div>
      <div class="rival-info">
        <div class="rival-name">${escHtml(p.name)}</div>
        <div class="rival-progress">${p.done ? '✓ Done' : `Q${p.currentQ + 1} of ${questions.length}`}</div>
      </div>`;
    rivalsList.appendChild(div);
  });
}

/* ── Waiting overlay rivals ── */
function updateWaitingRivals() {
  waitingRivalsEl.innerHTML = playerData.map(p => `
    <div class="waiting-rival">
      <span class="waiting-rival-name">${escHtml(p.name)}</span>
      <span class="waiting-rival-status ${p.done ? 'done' : ''}">${p.done ? '✓ Finished' : `Q${p.currentQ + 1} of ${questions.length}`}</span>
    </div>`).join('');
}

/* ── Leaderboard ── */
function renderLeaderboard(lb) {
  const medals = ['🥇', '🥈', '🥉'];
  leaderboardEl.innerHTML = lb.map((p, i) => `
    <div class="lb-row ${i < 3 ? 'rank-' + (i + 1) : ''}">
      <div class="lb-rank">${i + 1}</div>
      <div class="lb-badge">${medals[i] || ''}</div>
      <div class="lb-name">${escHtml(p.name)}</div>
      <div class="lb-stats">
        <div class="lb-score">${p.correct}/${p.total}</div>
        <div class="lb-detail">${p.accuracy}% · avg ${p.avgTime}s</div>
      </div>
    </div>`).join('');
}

/* ── Answer review with per-player answers ── */
function renderAnswerReview(qs, leaderboard) {
  if (!qs || qs.length === 0) return;

  const labels = ['A', 'B', 'C', 'D'];
  const totalPlayers = leaderboard.length;

  // Find this player's answers from the leaderboard
  const myEntry = leaderboard.find(p => p.name === myName);
  const myPlayerAnswers = myEntry ? myEntry.answers : null;

  answerReviewEl.innerHTML = qs.map((q, qi) => {
    const correctIdx = q.answer;
    const myAnswer   = myPlayerAnswers ? myPlayerAnswers[qi] : undefined;
    const didntAnswer = myAnswer === null || myAnswer === undefined;
    const gotItRight  = !didntAnswer && myAnswer === correctIdx;
    const gotItWrong  = !didntAnswer && myAnswer !== correctIdx;

    // Item border colour based on outcome
    const itemCls = didntAnswer ? 'ar-not-answered'
                  : gotItRight  ? 'ar-got-right'
                  : 'ar-got-wrong';

    // Result pill
    let resultPill = '';
    if (myPlayerAnswers) {
      if (didntAnswer) resultPill = `<span class="ar-my-result skipped">— Not answered</span>`;
      else if (gotItRight) resultPill = `<span class="ar-my-result correct">✓ Correct</span>`;
      else resultPill = `<span class="ar-my-result wrong">✗ Wrong</span>`;
    }

    const correctCount = leaderboard.filter(p => p.answers && p.answers[qi] === correctIdx).length;

    const optionsHtml = q.options.map((opt, oi) => {
      const isCorrect  = oi === correctIdx;
      const isMyPick   = !didntAnswer && oi === myAnswer;
      const isMyWrong  = isMyPick && !isCorrect;

      let cls = 'ar-option';
      if (isCorrect)  cls += ' ar-correct';
      if (isMyPick)   cls += ' ar-my-pick';
      if (isMyWrong)  cls += ' ar-my-wrong';

      let badge = '';
      if (isCorrect && isMyPick)        badge = `<span class="ar-badge correct-badge">✓ Your answer</span>`;
      else if (isCorrect && !isMyPick)  badge = `<span class="ar-badge correct-badge">✓ Correct</span>`;
      else if (isMyWrong)               badge = `<span class="ar-badge wrong-badge">✗ Your answer</span>`;

      return `
        <div class="${cls}">
          <span class="ar-label">${labels[oi]}</span>
          <span class="ar-opt-text">${escHtml(opt)}</span>
          ${badge}
        </div>`;
    }).join('');

    return `
      <div class="ar-item ${itemCls}">
        <div class="ar-question-header">
          <div class="ar-question">
            <span class="ar-q-num">Q${qi + 1}.</span>${escHtml(q.q)}
          </div>
          ${resultPill}
        </div>
        <div class="ar-options">${optionsHtml}</div>
        <div class="ar-stat">
          <span>✅ ${correctCount} / ${totalPlayers} players got this right</span>
        </div>
      </div>`;
  }).join('');
}

/* ── Confetti ── */
function launchConfetti() {
  const canvas = confettiCanvas;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#7c3aed','#06b6d4','#10b981','#f59e0b','#ef4444','#a78bfa','#38bdf8'];
  const pieces = Array.from({ length: 180 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * -canvas.height,
    w: Math.random() * 10 + 6,
    h: Math.random() * 6 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    vx: (Math.random() - 0.5) * 4,
    vy: Math.random() * 4 + 2,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.2
  }));

  let frame = 0;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
      p.x += p.vx; p.y += p.vy; p.angle += p.spin; p.vy += 0.05;
      if (p.y > canvas.height) { p.y = -20; p.x = Math.random() * canvas.width; }
    });
    frame++;
    if (frame < 300) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  draw();
}

/* ── Utility ── */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
