'use strict';

/* ---------- Config & persistence ---------- */

const DEFAULTS = {
  prepare: 10,
  work: 20,
  rest: 10,
  rounds: 8,
  cycles: 1,
  restBetweenCycles: 60,
  soundMode: 'voice' // 'voice' | 'beep' | 'off'
};

const STORAGE_KEY = 'intervalTimer.config';
const HISTORY_KEY = 'intervalTimer.history';

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveHistory(list) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
}

let config = loadConfig();

/* ---------- Setup screen fields ---------- */

const FIELD_DEFS = [
  { key: 'prepare', label: 'Prepare', sub: 'Countdown before workout starts', min: 0, max: 60, step: 5, unit: 's' },
  { key: 'work', label: 'Work', sub: 'Active interval duration', min: 5, max: 600, step: 5, unit: 's' },
  { key: 'rest', label: 'Rest', sub: 'Rest between rounds', min: 0, max: 300, step: 5, unit: 's' },
  { key: 'rounds', label: 'Rounds', sub: 'Work/rest repeats per cycle', min: 1, max: 50, step: 1, unit: '' },
  { key: 'cycles', label: 'Cycles', sub: 'Sets of rounds', min: 1, max: 20, step: 1, unit: '' },
  { key: 'restBetweenCycles', label: 'Rest Between Cycles', sub: 'Long rest after each cycle', min: 0, max: 600, step: 10, unit: 's' },
];

function fmtTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderSetup() {
  const body = document.getElementById('setup-body');
  body.innerHTML = '';

  const group = document.createElement('div');
  group.className = 'field-group';

  FIELD_DEFS.forEach(def => {
    const row = document.createElement('div');
    row.className = 'field';

    const labelWrap = document.createElement('div');
    labelWrap.innerHTML = `<label>${def.label}</label><span class="sub">${def.sub}</span>`;

    const stepper = document.createElement('div');
    stepper.className = 'stepper';
    const minusBtn = document.createElement('button');
    minusBtn.textContent = '−';
    const val = document.createElement('div');
    val.className = 'val';
    const plusBtn = document.createElement('button');
    plusBtn.textContent = '+';

    function refresh() {
      val.textContent = def.unit === 's' ? fmtTime(config[def.key]) : String(config[def.key]);
    }
    refresh();

    minusBtn.addEventListener('click', () => {
      config[def.key] = Math.max(def.min, config[def.key] - def.step);
      saveConfig(config);
      refresh();
    });
    plusBtn.addEventListener('click', () => {
      config[def.key] = Math.min(def.max, config[def.key] + def.step);
      saveConfig(config);
      refresh();
    });

    stepper.append(minusBtn, val, plusBtn);
    row.append(labelWrap, stepper);
    group.appendChild(row);
  });

  body.appendChild(group);

  // Sound mode row
  const soundGroup = document.createElement('div');
  soundGroup.className = 'field-group';
  const soundRow = document.createElement('div');
  soundRow.className = 'field';
  soundRow.innerHTML = `<div><label>Cues</label><span class="sub">Announce phase changes</span></div>`;
  const soundStepper = document.createElement('div');
  soundStepper.className = 'stepper';
  const soundVal = document.createElement('div');
  soundVal.className = 'val';
  soundVal.style.minWidth = '90px';
  const modes = ['off', 'beep', 'voice'];
  function refreshSound() {
    soundVal.textContent = config.soundMode.charAt(0).toUpperCase() + config.soundMode.slice(1);
  }
  refreshSound();
  const soundMinus = document.createElement('button');
  soundMinus.textContent = '−';
  const soundPlus = document.createElement('button');
  soundPlus.textContent = '+';
  soundMinus.addEventListener('click', () => {
    let i = modes.indexOf(config.soundMode);
    i = (i - 1 + modes.length) % modes.length;
    config.soundMode = modes[i];
    saveConfig(config);
    refreshSound();
  });
  soundPlus.addEventListener('click', () => {
    let i = modes.indexOf(config.soundMode);
    i = (i + 1) % modes.length;
    config.soundMode = modes[i];
    saveConfig(config);
    refreshSound();
  });
  soundStepper.append(soundMinus, soundVal, soundPlus);
  soundRow.appendChild(soundStepper);
  soundGroup.appendChild(soundRow);
  body.appendChild(soundGroup);

  // Total duration summary
  const summary = document.createElement('div');
  summary.style.cssText = 'text-align:center; color:var(--muted); font-size:13px; margin-top:4px;';
  summary.textContent = `Total time: ${fmtTime(computeTotalSeconds(config))}`;
  body.appendChild(summary);
}

function computeTotalSeconds(cfg) {
  const perCycle = cfg.rounds * cfg.work + (cfg.rounds - 1) * cfg.rest;
  const total = cfg.prepare + cfg.cycles * perCycle + (cfg.cycles - 1) * cfg.restBetweenCycles;
  return Math.max(0, total);
}

/* ---------- Audio ---------- */

let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function beep(freq = 880, duration = 0.12, delay = 0) {
  if (config.soundMode !== 'beep') return;
  try {
    const ctx = ensureAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + delay + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  } catch (e) { /* audio unavailable */ }
}

function speak(text) {
  if (config.soundMode !== 'voice') return;
  if (!('speechSynthesis' in window)) return beep();
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    u.volume = 1;
    window.speechSynthesis.speak(u);
  } catch (e) { /* speech unavailable */ }
}

function announce(text, freq) {
  if (config.soundMode === 'voice') speak(text);
  else if (config.soundMode === 'beep') beep(freq);
}

function tickBeep() {
  if (config.soundMode === 'beep') beep(660, 0.08);
  else if (config.soundMode === 'voice') beep(660, 0.06); // short tick even in voice mode, subtle
}

/* ---------- Wake Lock ---------- */

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (e) { /* ignore */ }
}
function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && timerState.running) {
    requestWakeLock();
  }
});

/* ---------- Timer engine ---------- */

// Build a flat sequence of segments: {type, duration, roundIndex, cycleIndex}
function buildSequence(cfg) {
  const seq = [];
  if (cfg.prepare > 0) seq.push({ type: 'prepare', duration: cfg.prepare });
  for (let c = 0; c < cfg.cycles; c++) {
    for (let r = 0; r < cfg.rounds; r++) {
      seq.push({ type: 'work', duration: cfg.work, round: r + 1, cycle: c + 1 });
      const isLastRoundOfCycle = r === cfg.rounds - 1;
      if (!isLastRoundOfCycle && cfg.rest > 0) {
        seq.push({ type: 'rest', duration: cfg.rest, round: r + 1, cycle: c + 1 });
      }
    }
    const isLastCycle = c === cfg.cycles - 1;
    if (!isLastCycle && cfg.restBetweenCycles > 0) {
      seq.push({ type: 'cyclerest', duration: cfg.restBetweenCycles, cycle: c + 1 });
    }
  }
  seq.push({ type: 'done', duration: 0 });
  return seq;
}

const timerState = {
  cfg: null,
  seq: [],
  index: 0,
  segEnd: 0,      // timestamp when current segment ends
  remaining: 0,   // seconds remaining, displayed
  running: false,
  paused: false,
  pausedRemaining: 0,
  rafId: null,
  announcedTick: -1,
  startedAt: null,
};

const PHASE_LABELS = { prepare: 'PREPARE', work: 'WORK', rest: 'REST', cyclerest: 'REST', done: 'DONE' };
const PHASE_COLORS = { prepare: '#8a6b1d', work: '#5c1f16', rest: '#134a2c', cyclerest: '#134a2c', done: '#111' };
const RING_COLORS = { prepare: '#e0a94a', work: '#e8543f', rest: '#2fa365', cyclerest: '#2fa365', done: '#4f8dfd' };

function startWorkout() {
  timerState.cfg = { ...config };
  timerState.seq = buildSequence(timerState.cfg);
  timerState.index = -1;
  timerState.running = true;
  timerState.paused = false;
  timerState.startedAt = Date.now();
  requestWakeLock();
  goToScreen('timer-screen');
  advanceSegment();
  loop();
}

function advanceSegment() {
  timerState.index++;
  const seg = timerState.seq[timerState.index];
  if (!seg) return finishWorkout();
  if (seg.type === 'done') return finishWorkout();

  timerState.remaining = seg.duration;
  timerState.segEnd = Date.now() + seg.duration * 1000;
  timerState.announcedTick = -1;

  const totalRounds = timerState.cfg.rounds;
  const totalCycles = timerState.cfg.cycles;
  document.getElementById('phase-label').textContent = PHASE_LABELS[seg.type];
  document.getElementById('phase-bg').style.backgroundColor = PHASE_COLORS[seg.type];
  document.getElementById('ring-fg').style.stroke = RING_COLORS[seg.type];

  let roundLabel = '';
  if (seg.type === 'prepare') {
    roundLabel = 'Get ready';
  } else if (seg.type === 'cyclerest') {
    roundLabel = totalCycles > 1 ? `Cycle ${seg.cycle} / ${totalCycles} complete` : 'Rest';
  } else {
    roundLabel = totalCycles > 1
      ? `Round ${seg.round}/${totalRounds} · Cycle ${seg.cycle}/${totalCycles}`
      : `Round ${seg.round} / ${totalRounds}`;
  }
  document.getElementById('round-label').textContent = roundLabel;

  const next = timerState.seq[timerState.index + 1];
  document.getElementById('next-up').textContent = next
    ? `Next: ${next.type === 'done' ? 'Finish' : PHASE_LABELS[next.type]}`
    : '';

  // Announce
  if (seg.type === 'prepare') announce('Get ready', 500);
  else if (seg.type === 'work') announce('Work', 880);
  else if (seg.type === 'rest' || seg.type === 'cyclerest') announce('Rest', 440);

  updateDisplay(seg.duration, seg.duration);
}

function updateDisplay(remaining, total) {
  const secs = Math.max(0, Math.ceil(remaining));
  document.getElementById('time-display').textContent = secs;
  const circumference = 2 * Math.PI * 90;
  const frac = total > 0 ? Math.max(0, remaining) / total : 0;
  const ring = document.getElementById('ring-fg');
  ring.style.strokeDasharray = `${circumference}`;
  ring.style.strokeDashoffset = `${circumference * (1 - frac)}`;
}

function loop() {
  if (!timerState.running || timerState.paused) return;
  const seg = timerState.seq[timerState.index];
  if (!seg) return;
  const remainingMs = timerState.segEnd - Date.now();
  const remainingSec = remainingMs / 1000;
  updateDisplay(remainingSec, seg.duration);

  const tickInt = Math.ceil(remainingSec);
  if (tickInt <= 3 && tickInt >= 1 && tickInt !== timerState.announcedTick) {
    timerState.announcedTick = tickInt;
    tickBeep();
  }

  if (remainingMs <= 0) {
    advanceSegment();
  }
  timerState.rafId = requestAnimationFrame(loop);
}

function pauseWorkout() {
  if (!timerState.running || timerState.paused) return;
  timerState.paused = true;
  const seg = timerState.seq[timerState.index];
  timerState.pausedRemaining = (timerState.segEnd - Date.now()) / 1000;
  cancelAnimationFrame(timerState.rafId);
  document.getElementById('pause-btn').innerHTML = '&#9654;';
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function resumeWorkout() {
  if (!timerState.running || !timerState.paused) return;
  timerState.paused = false;
  timerState.segEnd = Date.now() + timerState.pausedRemaining * 1000;
  document.getElementById('pause-btn').innerHTML = '&#10074;&#10074;';
  loop();
}

function togglePause() {
  if (timerState.paused) resumeWorkout();
  else pauseWorkout();
}

function skipSegment() {
  if (!timerState.running) return;
  cancelAnimationFrame(timerState.rafId);
  timerState.paused = false;
  document.getElementById('pause-btn').innerHTML = '&#10074;&#10074;';
  advanceSegment();
  loop();
}

function restartWorkout() {
  if (!timerState.running) return;
  cancelAnimationFrame(timerState.rafId);
  timerState.index = -1;
  timerState.paused = false;
  document.getElementById('pause-btn').innerHTML = '&#10074;&#10074;';
  advanceSegment();
  loop();
}

function stopWorkout(save) {
  timerState.running = false;
  cancelAnimationFrame(timerState.rafId);
  releaseWakeLock();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (save) recordHistory();
  goToScreen('setup-screen');
}

function finishWorkout() {
  announce('Workout complete', 1000);
  recordHistory();
  timerState.running = false;
  releaseWakeLock();
  document.getElementById('phase-label').textContent = 'DONE';
  document.getElementById('round-label').textContent = 'Workout complete';
  document.getElementById('next-up').textContent = '';
  document.getElementById('time-display').textContent = String.fromCodePoint(0x1F389);
  document.getElementById('phase-bg').style.backgroundColor = PHASE_COLORS.done;
  setTimeout(() => goToScreen('setup-screen'), 1800);
}

function recordHistory() {
  const cfg = timerState.cfg;
  const list = loadHistory();
  list.unshift({
    date: new Date().toISOString(),
    duration: computeTotalSeconds(cfg),
    cfg,
  });
  saveHistory(list.slice(0, 50));
  renderHistory();
}

/* ---------- History screen ---------- */

function renderHistory() {
  const container = document.getElementById('history-list');
  const list = loadHistory();
  container.innerHTML = '';
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'No workouts yet. Finish a workout to see it here.';
    container.appendChild(empty);
    return;
  }
  list.forEach((entry, i) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const d = new Date(entry.date);
    const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' +
      d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const c = entry.cfg;
    const sub = `${c.rounds}×${c.work}s work / ${c.rest}s rest${c.cycles > 1 ? ` · ${c.cycles} cycles` : ''} · ${fmtTime(entry.duration)} total`;

    const left = document.createElement('div');
    left.className = 'h-left';
    left.innerHTML = `<span class="h-title">${dateStr}</span><span class="h-sub">${sub}</span>`;

    const actions = document.createElement('div');
    actions.className = 'h-actions';
    const repeatBtn = document.createElement('button');
    repeatBtn.textContent = 'Repeat';
    repeatBtn.addEventListener('click', () => {
      config = { ...c };
      saveConfig(config);
      renderSetup();
      goToScreen('setup-screen');
      setActiveTab('setup-screen');
    });
    const delBtn = document.createElement('button');
    delBtn.textContent = 'Delete';
    delBtn.className = 'danger';
    delBtn.addEventListener('click', () => {
      const l = loadHistory();
      l.splice(i, 1);
      saveHistory(l);
      renderHistory();
    });
    actions.append(repeatBtn, delBtn);
    item.append(left, actions);
    container.appendChild(item);
  });
}

/* ---------- Navigation ---------- */

function goToScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function setActiveTab(id) {
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === id);
  });
}

/* ---------- Wire up ---------- */

document.getElementById('start-btn').addEventListener('click', () => {
  ensureAudioCtx();
  startWorkout();
});

document.getElementById('pause-btn').addEventListener('click', togglePause);
document.getElementById('skip-btn').addEventListener('click', skipSegment);
document.getElementById('restart-btn').addEventListener('click', restartWorkout);
document.getElementById('timer-close-btn').addEventListener('click', () => stopWorkout(false));

document.getElementById('timer-sound-btn').addEventListener('click', () => {
  const modes = ['off', 'beep', 'voice'];
  let i = modes.indexOf(config.soundMode);
  i = (i + 1) % modes.length;
  config.soundMode = modes[i];
  saveConfig(config);
  document.getElementById('timer-sound-btn').innerHTML =
    config.soundMode === 'off' ? '&#128263;' : '&#128266;';
});

document.getElementById('reset-defaults-btn').addEventListener('click', () => {
  config = { ...DEFAULTS };
  saveConfig(config);
  renderSetup();
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    goToScreen(btn.dataset.tab);
    setActiveTab(btn.dataset.tab);
    if (btn.dataset.tab === 'history-screen') renderHistory();
  });
});

// Prevent iOS double-tap zoom / rubber-band scrolling on the whole app
document.addEventListener('touchmove', (e) => {
  if (e.target.closest('.screen.active') && !e.target.closest('.history-list')) {
    // allow scrolling inside setup body and history list, block elsewhere
    if (!e.target.closest('.setup-body') && !e.target.closest('.history-list')) {
      e.preventDefault();
    }
  }
}, { passive: false });

/* ---------- Init ---------- */

renderSetup();
renderHistory();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
