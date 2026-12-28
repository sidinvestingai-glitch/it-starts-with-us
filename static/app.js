'use strict';

/* ==========================================================================
   It Starts With Us — browser app
   ========================================================================== */

const PACKS = [
  { id: 'mixed', name: 'A bit of everything', desc: 'Deep, playful, nostalgic, and dreamy — all in one.', emoji: '✨' },
  { id: 'deep', name: 'Deep talks', desc: 'Gentle questions that bring you closer.', emoji: '🌙' },
  { id: 'intimate', name: 'Close & intimate', desc: 'Tender, flirty questions for when it is just the two of you.', emoji: '💋' },
  { id: 'playful', name: 'Playful & silly', desc: 'Silly scenarios and laughs for long calls.', emoji: '🎈' },
  { id: 'memories', name: 'Our memories', desc: 'Revisit the moments that made you, you two.', emoji: '📷' },
  { id: 'future', name: 'Dreams ahead', desc: 'Dream a little about what comes next.', emoji: '🧭' },
  { id: 'littlethings', name: 'Little things I love', desc: 'Tiny things about you that I notice.', emoji: '🌷' },
  { id: 'adventures', name: 'Dates & adventures', desc: 'Plan the next fun thing we will do together.', emoji: '🗺️' },
  { id: 'custom', name: 'Our own questions', desc: 'Questions you wrote for each other.', emoji: '💌' },
];
const PACK_NAMES = Object.fromEntries(PACKS.map((p) => [p.id, p.name]));
const PACK_EMOJI = Object.fromEntries(PACKS.map((p) => [p.id, p.emoji]));
const GAME_KINDS = [
  { id: 'questions', name: 'Question night', desc: 'Warm questions to know each other more.', emoji: '💬' },
  { id: 'puzzles', name: 'Puzzle night', desc: 'Riddles, word scrambles, and brain teasers.', emoji: '🧩' },
  { id: 'thisorthat', name: 'This or That', desc: 'Quick picks — see how alike you are.', emoji: '⚡' },
  { id: 'knowme', name: 'How well do you know me?', desc: 'One answers, the other guesses.', emoji: '🫶' },
  { id: 'finish', name: 'Finish the line', desc: 'Fill in the blanks — then see how differently you two think.', emoji: '✍️' },
];
const GAME_NAMES = Object.fromEntries(GAME_KINDS.map((g) => [g.id, g.name]));
const GAME_EMOJI = Object.fromEntries(GAME_KINDS.map((g) => [g.id, g.emoji]));

function roundUnit(kind) {
  return kind === 'puzzles' ? 'puzzle' : kind === 'thisorthat' ? 'pick' : kind === 'finish' ? 'line' : 'question';
}
const ROUND_CHOICES = [5, 8, 10];
const SAVED_KEY = 'betweenus.savedRooms.v1';
const POLL_MS = 1200;

const $ = (id) => document.getElementById(id);

const S = {
  creds: null,
  state: null,
  screen: 'home',
  sessionId: 0,
  pollTimer: null,
  polling: false,
  renderKey: '',
  lastCtx: '',
  answerDraft: '',
  customDraft: '',
  dailyDraft: '',
  noteDraft: '',
  memoryDraft: '',
  dateDraft: '',
  twentyQuestion: '',
  twentyGuess: '',
  drawGuess: '',
  drawPending: [],
  drawQueue: null,
  puzzleSel: null,
  extraKey: '',
  animateStage: false,
  clockOffset: 0,
  busy: false,
};

let savedRooms = loadSavedRooms();
let toastTimer = null;
let lastRemindAt = 0;

/* ------------------------------ small helpers ------------------------------ */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function icon(name, extra = '') {
  return `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function initial(name) {
  const chars = Array.from(String(name || '?').trim());
  return chars.length ? chars[0].toUpperCase() : '?';
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function normalizeCode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function inviteLink(code) {
  return `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}`;
}

/* ------------------------------ remind partner ------------------------------ */

const REMIND_COOLDOWN_MS = 12000;

function remindRow(partnerName, hint, extraClass = '') {
  if (!partnerName) return '';
  const note = hint === undefined
    ? `Closed their tab? Send ${esc(partnerName)} a nudge with the room link.`
    : hint;
  return `
    <div class="remind-row ${extraClass}">
      <button type="button" class="btn btn-secondary btn-small remind-btn" data-action="remind">${icon('bell')} Remind ${esc(partnerName)}</button>
      ${note ? `<span class="fine">${note}</span>` : ''}
    </div>`;
}

async function remindPartner() {
  if (!S.state || !S.state.partner) return;
  const partnerName = S.state.partner.name || 'your person';
  const url = inviteLink(S.state.code);
  if (Date.now() - lastRemindAt < REMIND_COOLDOWN_MS) {
    toast(`You just reminded ${partnerName}. Give them a moment.`);
    return;
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'It Starts With Us',
        text: `${partnerName}, it’s your turn in It Starts With Us 💞 Open our room and pick up where we left off:`,
        url,
      });
      lastRemindAt = Date.now();
      toast(`Reminder sent to ${partnerName}.`);
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyText(`${partnerName}, it’s your turn in It Starts With Us 💞 Open our room and pick up where we left off: ${url}`);
  if (ok) lastRemindAt = Date.now();
  toast(
    ok
      ? `Reminder copied. Paste it to ${partnerName} in any chat.`
      : `Could not copy the reminder. Send ${partnerName} the room code ${S.state.code}.`,
    ok ? '' : 'error',
  );
}

/* ------------------------------ saved rooms ------------------------------ */

function loadSavedRooms() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}');
    const now = Date.now();
    const clean = {};
    if (raw && typeof raw === 'object') {
      Object.entries(raw).forEach(([code, entry]) => {
        if (!entry || typeof entry !== 'object') return;
        if (!entry.token || !entry.playerId) return;
        if (now - (entry.savedAt || 0) > 30 * 24 * 3600 * 1000) return;
        clean[normalizeCode(code)] = entry;
      });
    }
    return clean;
  } catch (error) {
    return {};
  }
}

function persistSavedRooms() {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(savedRooms));
  } catch (error) {
    /* Storage may be blocked in private mode. The room still works in this tab. */
  }
}

function saveCreds(creds, partnerName = '') {
  const existing = savedRooms[creds.code];
  savedRooms[creds.code] = {
    token: creds.token,
    playerId: creds.playerId,
    name: creds.name,
    partnerName: partnerName || (existing && existing.partnerName) || '',
    savedAt: Date.now(),
  };
  persistSavedRooms();
}

function removeSavedRoom(code) {
  if (code && Object.prototype.hasOwnProperty.call(savedRooms, code)) {
    delete savedRooms[code];
    persistSavedRooms();
  }
}

function renderSavedRooms() {
  const wrap = $('saved-rooms');
  const listEl = $('resume-list');
  const list = Object.entries(savedRooms)
    .map(([code, entry]) => ({ code, ...entry }))
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  if (!list.length) {
    wrap.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }
  wrap.classList.remove('hidden');
  listEl.innerHTML = list.slice(0, 4).map((room) => `
    <button type="button" class="resume-item" data-action="resume" data-code="${esc(room.code)}">
      <span class="resume-heart">${icon('heart')}</span>
      <span class="resume-text">
        <b>Continue room ${esc(room.code)}</b>
        <small>${room.partnerName ? `with ${esc(room.partnerName)}` : 'Waiting for your person'}</small>
      </span>
      <span class="resume-arrow">${icon('arrow')}</span>
    </button>
  `).join('');
}

/* ------------------------------ screens & toast ------------------------------ */

function showScreen(name) {
  S.screen = name;
  $('screen-home').classList.toggle('hidden', name !== 'home');
  $('screen-room').classList.toggle('hidden', name !== 'room');
}

function showBoot(subtitle) {
  $('boot-sub').textContent = subtitle || 'Opening your room…';
  $('boot').classList.remove('hidden');
}

function hideBoot() {
  $('boot').classList.add('hidden');
}

function setConnection(ok) {
  const banner = $('net-banner');
  if (banner) banner.classList.toggle('hidden', Boolean(ok));
}

function toast(message, kind = '') {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('is-error');
  if (kind === 'error') el.classList.add('is-error');
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2800);
}

/* ------------------------------ home screen ------------------------------ */

function switchTab(tab) {
  const activeTab = tab === 'join' ? 'join' : 'create';
  document.querySelectorAll('.entry-tab').forEach((button) => {
    const active = button.dataset.tab === activeTab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  $('create-form').classList.toggle('hidden', activeTab !== 'create');
  $('join-form').classList.toggle('hidden', activeTab !== 'join');
  setFormError('create-error', '');
  setFormError('join-error', '');
}

function setFormError(id, message) {
  const el = $(id);
  if (!el) return;
  if (!message) {
    el.textContent = '';
    el.classList.add('hidden');
  } else {
    el.textContent = message;
    el.classList.remove('hidden');
  }
}

function setFormBusy(form, busy, label) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (busy) {
    button.dataset.original = button.innerHTML;
    button.disabled = true;
    button.textContent = label || 'One moment…';
  } else {
    button.disabled = false;
    if (button.dataset.original) {
      button.innerHTML = button.dataset.original;
      delete button.dataset.original;
    }
  }
}

function showHome(options = {}) {
  stopPolling();
  S.sessionId += 1;
  S.creds = null;
  S.state = null;
  S.renderKey = '';
  S.lastCtx = '';
  S.answerDraft = '';
  S.customDraft = '';
  S.dailyDraft = '';
  S.noteDraft = '';
  S.memoryDraft = '';
  S.dateDraft = '';
  S.twentyQuestion = '';
  S.twentyGuess = '';
  S.drawGuess = '';
  S.drawPending = [];
  S.drawQueue = null;
  S.puzzleSel = null;
  S.extraKey = '';
  S.polling = false;
  S.busy = false;
  S.clockOffset = 0;
  try {
    history.replaceState(null, '', location.pathname);
  } catch (error) { /* ignore */ }
  showScreen('home');
  setConnection(true);
  hideBoot();
  renderSavedRooms();
  const tab = options.tab === 'join' ? 'join' : 'create';
  switchTab(tab);
  if (tab === 'join' && options.code) {
    $('join-code').value = normalizeCode(options.code);
  }
  if (options.scrollTop !== false) window.scrollTo(0, 0);
}

async function startCreateRoom(form) {
  if (S.busy) return;
  setFormError('create-error', '');
  const nameInput = form.elements.name;
  const name = (nameInput.value || '').trim();
  if (!name) {
    setFormError('create-error', 'Please tell us your name first.');
    nameInput.focus();
    return;
  }
  S.busy = true;
  setFormBusy(form, true, 'Opening your room…');
  try {
    let timezone = 'UTC';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (error) { /* keep UTC */ }
    const data = await api('POST', '/api/rooms', { name, timezone });
    const creds = { code: data.code, playerId: data.player_id, token: data.token, name: data.name };
    form.reset();
    enterRoom(creds, data.state);
  } catch (error) {
    setFormError('create-error', error.message || 'Could not create the room. Please try again.');
  } finally {
    S.busy = false;
    setFormBusy(form, false);
  }
}

async function startJoinRoom(form) {
  if (S.busy) return;
  setFormError('join-error', '');
  const codeInput = form.elements.code;
  const nameInput = form.elements.name;
  const code = normalizeCode(codeInput.value);
  codeInput.value = code;
  const name = (nameInput.value || '').trim();
  if (!code) {
    setFormError('join-error', 'Enter the six-letter room code first.');
    codeInput.focus();
    return;
  }
  if (code.length !== 6) {
    setFormError('join-error', 'A room code has six letters and numbers.');
    codeInput.focus();
    return;
  }
  if (!name) {
    setFormError('join-error', 'Please tell us your name first.');
    nameInput.focus();
    return;
  }
  S.busy = true;
  setFormBusy(form, true, 'Joining your person…');
  try {
    const data = await api('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { name });
    const creds = { code: data.code, playerId: data.player_id, token: data.token, name: data.name };
    form.reset();
    enterRoom(creds, data.state);
  } catch (error) {
    setFormError('join-error', error.message || 'Could not join the room. Please try again.');
  } finally {
    S.busy = false;
    setFormBusy(form, false);
  }
}

async function resumeSavedRoom(code) {
  const normalized = normalizeCode(code);
  const saved = savedRooms[normalized];
  if (!saved) {
    showHome({ tab: 'join', code: normalized });
    return;
  }
  showBoot(`Opening room ${normalized}…`);
  try {
    const state = await api(
      'GET',
      `/api/rooms/${encodeURIComponent(normalized)}/state`,
      null,
      saved.token,
    );
    enterRoom(
      { code: normalized, playerId: saved.playerId, token: saved.token, name: saved.name },
      state,
    );
  } catch (error) {
    hideBoot();
    if (error.status === 404) {
      removeSavedRoom(normalized);
      showHome({ tab: 'create' });
      openNotice(
        'That room has ended',
        'It was closed by your partner or expired after 30 quiet days. Start a new room whenever you are ready.',
      );
    } else if (error.status === 401) {
      removeSavedRoom(normalized);
      showHome({ tab: 'join', code: normalized });
      setFormError('join-error', 'That saved seat is no longer valid. Enter your name to join the room again.');
    } else {
      showHome({ tab: 'create' });
      toast(error.message || 'Could not reach the room. Please try again.', 'error');
    }
  }
}

function handleRoomLost(error) {
  const code = (S.creds && S.creds.code) || '';
  if (error && error.status === 401) {
    removeSavedRoom(code);
    showHome({ tab: 'join', code });
    setFormError('join-error', 'Your saved seat is no longer valid. Enter your name to join the room again.');
    return;
  }
  removeSavedRoom(code);
  showHome({ tab: 'create' });
  openNotice(
    'This room has ended',
    'Your partner closed the room, or it expired after 30 quiet days. Start a new one whenever you are ready.',
  );
}

/* ------------------------------ API ------------------------------ */

async function api(method, path, body = null, token = null) {
  const headers = { Accept: 'application/json' };
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers['X-Player-Token'] = token;
  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch (error) {
    const networkError = new Error('Could not reach the server. Check your connection and try again.');
    networkError.status = 0;
    throw networkError;
  }
  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try { data = await response.json(); } catch (error) { data = null; }
  }
  if (!response.ok) {
    const apiError = new Error((data && data.error) || 'Something went wrong. Please try again.');
    apiError.status = response.status;
    throw apiError;
  }
  return data;
}

async function postForm(path, formData, token) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { Accept: 'application/json', 'X-Player-Token': token },
      body: formData,
      cache: 'no-store',
    });
  } catch (error) {
    const networkError = new Error('Could not reach the server. Check your connection and try again.');
    networkError.status = 0;
    throw networkError;
  }
  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try { data = await response.json(); } catch (error) { data = null; }
  }
  if (!response.ok) {
    const apiError = new Error((data && data.error) || 'Could not upload. Please try again.');
    apiError.status = response.status;
    throw apiError;
  }
  return data;
}

/* ------------------------------ room entry & polling ------------------------------ */

function enterRoom(creds, initialState) {
  stopPolling();
  S.sessionId += 1;
  S.creds = { code: creds.code, playerId: creds.playerId, token: creds.token, name: creds.name };
  S.state = null;
  S.renderKey = '';
  S.lastCtx = '';
  S.answerDraft = '';
  S.customDraft = '';
  S.dailyDraft = '';
  S.noteDraft = '';
  S.memoryDraft = '';
  S.dateDraft = '';
  S.twentyQuestion = '';
  S.twentyGuess = '';
  S.drawGuess = '';
  S.drawPending = [];
  S.drawQueue = null;
  S.puzzleSel = null;
  S.extraKey = '';
  S.animateStage = true;
  S.busy = false;
  S.polling = false;
  saveCreds(S.creds, (initialState && initialState.partner && initialState.partner.name) || '');
  try {
    history.replaceState(null, '', `?room=${encodeURIComponent(creds.code)}`);
  } catch (error) { /* ignore */ }
  showScreen('room');
  hideBoot();
  setConnection(true);
  window.scrollTo(0, 0);
  if (initialState) onState(initialState, true);
  schedulePoll(900);
}

function stopPolling() {
  clearTimeout(S.pollTimer);
  S.pollTimer = null;
}

function schedulePoll(delay = POLL_MS) {
  stopPolling();
  if (!S.creds) return;
  S.pollTimer = setTimeout(async () => {
    if (!S.creds) return;
    await pollOnce();
    if (S.creds) schedulePoll(POLL_MS);
  }, delay);
}

async function pollOnce() {
  if (!S.creds || S.polling) return;
  const sid = S.sessionId;
  S.polling = true;
  try {
    const state = await api(
      'GET',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/state`,
      null,
      S.creds.token,
    );
    if (sid !== S.sessionId) return;
    setConnection(true);
    onState(state);
  } catch (error) {
    if (sid !== S.sessionId) return;
    if (error.status === 404 || error.status === 401) {
      handleRoomLost(error);
      return;
    }
    setConnection(false);
  } finally {
    if (sid === S.sessionId) S.polling = false;
  }
}

function ctxKey(state) {
  if (!state) return 'none';
  if (state.status === 'playing' && state.round) {
    return `playing:${state.round.index}:${state.round.state}`;
  }
  return state.status;
}

function onState(state, force = false) {
  const newCtx = ctxKey(state);
  const ctxChanged = force || S.lastCtx !== newCtx;
  if (S.lastCtx !== newCtx) S.answerDraft = '';
  if (state.status !== 'lobby') S.customDraft = '';
  S.lastCtx = newCtx;
  if (ctxChanged) S.animateStage = newCtx.indexOf('playing:') === 0;
  S.state = state;
  const offset = Date.parse(state.server_now) - Date.now();
  S.clockOffset = Number.isFinite(offset) ? offset : 0;

  if (S.creds && state.partner) {
    const saved = savedRooms[state.code];
    if (saved && saved.partnerName !== state.partner.name) {
      saved.partnerName = state.partner.name;
      saved.savedAt = Date.now();
      persistSavedRooms();
    }
  }

  const key = JSON.stringify([
    state.status,
    state.is_host,
    state.you && state.you.name,
    state.partner ? [state.partner.name, state.partner.online] : null,
    state.pack,
    state.question_count,
    state.pack_counts,
    state.custom_questions.map((q) => [q.id, q.text, q.mine, q.author_name]),
    state.meeting,
    state.streak,
    state.total_games,
    state.scores,
    state.round,
    state.recap,
    state.game_kind,
    state.choice_counts,
  ]);
  if (ctxChanged || key !== S.renderKey) {
    S.renderKey = key;
    renderRoom(state);
  }
  if (ctxChanged && !force) window.scrollTo(0, 0);
  renderExtras(state);
  updateCountdown();
}

/* ------------------------------ rendering: shared pieces ------------------------------ */

function captureFocus() {
  const el = document.activeElement;
  const view = $('screen-room');
  if (!el || !view || !view.contains(el) || !el.id) return null;
  const info = { id: el.id };
  try {
    if (typeof el.selectionStart === 'number') {
      info.start = el.selectionStart;
      info.end = el.selectionEnd;
    }
  } catch (error) { /* ignore */ }
  return info;
}

function restoreFocus(info) {
  if (!info) return;
  const el = $(info.id);
  const view = $('screen-room');
  if (!el || !view || !view.contains(el)) return;
  try {
    el.focus({ preventScroll: true });
    if (typeof info.start === 'number' && typeof el.setSelectionRange === 'function') {
      el.setSelectionRange(info.start, info.end);
    }
  } catch (error) { /* ignore */ }
}

function updateBar(state) {
  $('bar-code').textContent = state.code;
  $('bar-streak-num').textContent = String(state.streak);
  const exit = $('bar-exit');
  if (state.is_host) {
    exit.textContent = 'Close room';
    exit.title = 'Close this room for both of you';
  } else {
    exit.textContent = 'Leave';
    exit.title = 'Go back home. Your room will wait for you.';
  }
}

function renderRoom(state) {
  const focus = captureFocus();
  updateBar(state);
  const view = $('room-view');
  if (state.status === 'lobby') {
    view.innerHTML = renderLobby(state);
  } else if (state.status === 'playing') {
    view.innerHTML = renderGame(state);
  } else if (state.status === 'finished') {
    view.innerHTML = renderFinished(state);
  } else {
    view.innerHTML = '';
  }
  const answerInput = $('answer-input');
  if (answerInput) {
    answerInput.value = S.answerDraft;
    updateAnswerCounter();
  }
  const customInput = $('custom-input');
  if (customInput) customInput.value = S.customDraft;
  updateCountdown();
  restoreFocus(focus);
  const shouldFocusAnswer = S.animateStage
    && state.status === 'playing'
    && state.round
    && state.round.state === 'answering'
    && !state.round.my_answer
    && !document.querySelector('dialog[open]')
    && window.matchMedia('(min-width: 760px) and (hover: hover)').matches;
  S.animateStage = false;
  if (shouldFocusAnswer && answerInput) answerInput.focus({ preventScroll: true });
}

function countdownCard(state) {
  const meeting = state.meeting || {};
  const head = `
    <div class="card-head">
      <div>
        <p class="eyebrow">Something to look forward to</p>
        <h3 class="card-title">Countdown to our next hug</h3>
      </div>
    </div>`;
  if (!meeting.at) {
    return `
      <section class="card countdown-card">
        ${head}
        <div class="cd-empty">
          <div class="cd-icon">${icon('calendar')}</div>
          <p>Set your next meeting date and watch the days get smaller.</p>
          <button type="button" class="btn btn-secondary btn-small" data-action="open-meeting">${icon('calendar')} Set a date</button>
        </div>
      </section>`;
  }
  return `
    <section class="card countdown-card">
      ${head}
      <div class="countdown" data-countdown data-at="${esc(meeting.at)}">
        <div class="cd-top">
          <span class="cd-label">${esc(meeting.label || "Next time we’re together")}</span>
          <button type="button" class="link-btn" data-action="open-meeting">${icon('edit')} Edit</button>
        </div>
        <div class="cd-date" data-cd-date></div>
        <div class="cd-grid" aria-label="Time until you meet">
          <div><b data-cd="days">00</b><span>days</span></div>
          <div><b data-cd="hours">00</b><span>hours</span></div>
          <div><b data-cd="minutes">00</b><span>mins</span></div>
          <div><b data-cd="seconds">00</b><span>secs</span></div>
        </div>
        <p class="cd-note" data-cd-note></p>
      </div>
    </section>`;
}

/* ------------------------------ rendering: lobby ------------------------------ */

function personChips(state) {
  const you = `
    <div class="person">
      <span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span>
      <div class="person-text"><b>${esc(state.you.name)}</b><small>You</small></div>
    </div>`;
  let partner;
  if (state.partner) {
    const online = state.partner.online;
    partner = `
      <div class="person">
        <span class="avatar avatar-partner" aria-hidden="true">${esc(initial(state.partner.name))}</span>
        <div class="person-text">
          <b>${esc(state.partner.name)}</b>
          <small><span class="presence-text"><span class="presence-dot ${online ? 'is-online' : ''}"></span>${online ? 'Here now' : 'Away right now'}</span></small>
        </div>
      </div>`;
  } else {
    partner = `
      <div class="person is-waiting">
        <span class="avatar avatar-wait" aria-hidden="true">+</span>
        <div class="person-text"><b>Your person</b><small>Waiting to join</small></div>
      </div>`;
  }
  return you + partner;
}

function renderLobby(state) {
  const kind = state.game_kind || 'questions';
  const isQuestions = kind === 'questions';
  const unit = roundUnit(kind);
  const available = isQuestions
    ? (state.pack_counts[state.pack] || 0)
    : ((state.choice_counts && state.choice_counts[kind]) || 0);
  const rounds = Math.min(state.question_count, available);
  const canStart = Boolean(state.partner) && available > 0;
  let help;
  if (!state.partner) {
    help = 'Waiting for your person to join with the room code. You can set things up while you wait.';
  } else if (available === 0) {
    help = isQuestions ? 'Add at least one of your own questions below, then start.' : 'This game has no rounds right now. Pick another game.';
  } else if (isQuestions && rounds < state.question_count) {
    help = `You have ${plural(available, 'question')} of your own, so you’ll play ${plural(available, 'round')}. Add ${state.question_count - available} more for a full ${state.question_count}-question game.`;
  } else {
    help = `About ${rounds * 2} minutes for ${plural(rounds, unit)}. Take your time — there is no timer.`;
  }
  const startLabel = !state.partner
    ? 'Waiting for your person…'
    : available === 0
      ? (isQuestions ? 'Add a question to start' : 'Pick another game')
      : 'Start our game';

  const inviteBox = !state.partner ? `
    <div class="invite-box">
      <div class="invite-copy">
        <p class="eyebrow">Your room code</p>
        <div class="invite-code" id="invite-code">${esc(state.code)}</div>
        <p class="subtle">Share this code or send the link. It works for just the two of you.</p>
      </div>
      <div class="invite-actions">
        <button type="button" class="btn btn-primary" data-action="copy-code">${icon('copy')} Copy code</button>
        <button type="button" class="btn btn-secondary" data-action="copy-link">${icon('link')} Copy invite link</button>
        ${typeof navigator.share === 'function' ? `<button type="button" class="btn btn-secondary" data-action="share-link">${icon('share')} Share</button>` : ''}
      </div>
    </div>` : '';

  const packTiles = PACKS.map((pack) => {
    const count = state.pack_counts[pack.id] || 0;
    const selected = state.pack === pack.id;
    return `
      <button type="button" class="pack-tile ${selected ? 'is-selected' : ''}" data-action="pick-pack" data-pack="${pack.id}" aria-pressed="${selected}">
        <span class="pack-icon pack-icon-${pack.id}" aria-hidden="true">${pack.emoji}</span>
        <span class="pack-info">
          <span class="pack-name">${esc(pack.name)}</span>
          <span class="pack-desc">${esc(pack.desc)}</span>
          <span class="pack-count">${plural(count, 'question')}</span>
        </span>
        <span class="pack-check">${icon('check')}</span>
      </button>`;
  }).join('');

  const kindTiles = GAME_KINDS.map((game) => {
    const selected = kind === game.id;
    const count = game.id === 'questions'
      ? (state.pack_counts.mixed || 0)
      : ((state.choice_counts && state.choice_counts[game.id]) || 0);
    return `
      <button type="button" class="pack-tile kind-tile ${selected ? 'is-selected' : ''}" data-action="pick-kind" data-kind="${game.id}" aria-pressed="${selected}">
        <span class="pack-icon pack-icon-${game.id}" aria-hidden="true">${game.emoji}</span>
        <span class="pack-info">
          <span class="pack-name">${esc(game.name)}</span>
          <span class="pack-desc">${esc(game.desc)}</span>
          <span class="pack-count">${plural(count, roundUnit(game.id))}</span>
        </span>
        <span class="pack-check">${icon('check')}</span>
      </button>`;
  }).join('');

  const countWord = isQuestions ? 'questions' : kind === 'puzzles' ? 'puzzles' : kind === 'finish' ? 'lines' : 'picks';
  const countTitle = isQuestions ? 'How many questions?' : kind === 'puzzles' ? 'How many puzzles?' : kind === 'finish' ? 'How many lines?' : 'How many picks?';
  const countButtons = ROUND_CHOICES.map((count) => {
    const selected = state.question_count === count;
    return `
      <button type="button" class="seg-btn ${selected ? 'is-selected' : ''}" data-action="pick-count" data-count="${count}" aria-pressed="${selected}">
        <b>${count}</b><span>${countWord}</span>
      </button>`;
  }).join('');

  const customItems = state.custom_questions || [];
  const customList = customItems.length ? `
    <ul class="custom-list">
      ${customItems.map((q) => `
        <li class="custom-item">
          <span class="custom-q">${esc(q.text)}</span>
          <span class="custom-meta">
            <span>${q.mine ? 'Added by you' : `Added by ${esc(q.author_name)}`}</span>
            ${q.mine ? `<button type="button" class="icon-btn" data-action="delete-question" data-id="${esc(q.id)}" aria-label="Remove question" title="Remove your question">${icon('trash')}</button>` : ''}
          </span>
        </li>`).join('')}
    </ul>` : `
    <div class="empty-note">
      ${icon('heart')}
      <span>No custom questions yet. The first one can be sweet or silly.</span>
    </div>`;

  const title = state.partner
    ? 'You’re both here.'
    : `Your room is ready, ${esc(state.you.name)}.`;
  const subtitle = state.partner
    ? 'Pick a game, set the rounds, and start whenever you’re ready. Either of you can choose.'
    : 'Send the code to your person. Once they join, you can start your first game.';

  return `
    <div class="lobby-grid">
      <section class="card card-pad">
        <div class="lobby-top">
          <div class="lobby-heading">
            <p class="eyebrow">The waiting room</p>
            <h2 class="section-title">${title}</h2>
            <p class="subtle">${subtitle}</p>
          </div>
          <div class="people">${personChips(state)}</div>
        </div>
        ${inviteBox}

        <div class="lobby-section">
          <div class="block-head">
            <h3 class="block-title">Main games</h3>
            <span class="block-hint">Either of you can pick</span>
          </div>
          <div class="kind-grid">${kindTiles}</div>
          <p class="lobby-jump">
            <span class="lobby-jump-label">Want something shorter?</span>
            <button type="button" class="jump-link" data-action="jump" data-target="quick-games">${icon('spark')} Quick games</button>
            <button type="button" class="jump-link" data-action="jump" data-target="keepsakes">${icon('heart')} Keepsakes</button>
          </p>
        </div>

        ${isQuestions ? `
        <div class="lobby-section">
          <div class="block-head">
            <h3 class="block-title">Choose your mood</h3>
            <span class="block-hint">Either of you can pick</span>
          </div>
          <div class="pack-grid">${packTiles}</div>
        </div>` : ''}

        <div class="lobby-section">
          <div class="block-head">
            <h3 class="block-title">${countTitle}</h3>
            <span class="block-hint">No timer, no rush</span>
          </div>
          <div class="segmented" role="group" aria-label="${countTitle}">${countButtons}</div>
        </div>

        <div class="lobby-start">
          <button type="button" class="btn btn-primary btn-lg" data-action="start" ${canStart ? '' : 'disabled'}>
            ${esc(startLabel)} ${canStart ? icon('arrow') : ''}
          </button>
          <p class="start-help">${help}</p>
        </div>
      </section>

      <aside class="lobby-side">
        ${countdownCard(state)}
        <section class="card custom-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">Make it yours</p>
              <h3 class="card-title">Our own questions <span class="count-badge">${customItems.length}</span></h3>
            </div>
          </div>
          <p class="subtle">Write something you’ve been meaning to ask. Choose <b>Our own questions</b> to play them.</p>
          <form id="custom-form" class="custom-form" autocomplete="off">
            <label class="sr-only" for="custom-input">Add your own question</label>
            <input id="custom-input" name="text" type="text" maxlength="180" placeholder="Type a question for your person…" value="${esc(S.customDraft)}">
            <button type="submit" class="btn btn-primary btn-square" aria-label="Add question" title="Add question">${icon('plus')}</button>
          </form>
          ${customList}
        </section>
      </aside>
    </div>`;
}

/* ------------------------------ rendering: game ------------------------------ */

function scorePill(name, role, value, online, isYou) {
  return `
    <div class="score score-${role}">
      <span class="avatar avatar-${role}" aria-hidden="true">${esc(initial(name))}</span>
      <div class="score-text">
        <span class="score-name">${isYou ? 'You' : esc(name)}${isYou || online === null ? '' : `<span class="presence-dot ${online ? 'is-online' : ''}" title="${online ? 'Here now' : 'Away right now'}"></span>`}</span>
        <span class="score-value">${icon('spark')} ${value} <small>sparks</small></span>
      </div>
    </div>`;
}

function puzzleHeading(question) {
  return `
    <h2 class="question">${esc(question.text)}</h2>
    <div class="puzzle-display">${esc(question.display)}</div>
    ${question.clue ? `<p class="puzzle-clue">${icon('spark')} ${esc(question.clue)}</p>` : ''}`;
}

function choiceCards(question) {
  return `
    <div class="choice-grid" role="group" aria-label="Pick one">
      <button type="button" class="choice-btn" data-action="pick-choice" data-choice="A">
        <span class="choice-letter">A</span><b>${esc(question.a)}</b>
      </button>
      <button type="button" class="choice-btn" data-action="pick-choice" data-choice="B">
        <span class="choice-letter">B</span><b>${esc(question.b)}</b>
      </button>
    </div>`;
}

function renderGame(state) {
  const round = state.round;
  if (!round) {
    return '<div class="card card-pad"><p class="subtle">Setting up your round…</p></div>';
  }
  const kind = state.game_kind || 'questions';
  const partner = state.partner || { name: 'Your person', online: false };
  const question = round.question;
  const percent = Math.round((round.number / round.total) * 100);
  const packName = kind === 'questions' ? (PACK_NAMES[state.pack] || 'Our game') : (GAME_NAMES[kind] || 'Our game');
  const packEmoji = kind === 'questions' ? (PACK_EMOJI[state.pack] || '💞') : (GAME_EMOJI[kind] || '💞');
  const unit = roundUnit(kind);
  const miniCountdown = state.meeting && state.meeting.at
    ? `<span class="mini-cd" data-countdown-mini data-at="${esc(state.meeting.at)}"></span>`
    : '';
  const authorNote = question.category === 'custom' && question.author_name
    ? `<span class="q-custom-by">Written by ${question.author_id === state.you.id ? 'you' : esc(question.author_name)}</span>`
    : '';

  let heading;
  if (kind === 'puzzles') heading = puzzleHeading(question);
  else if (kind === 'thisorthat') heading = '<h2 class="question">Which one is more you?</h2>';
  else heading = `<h2 class="question">${esc(question.text)}</h2>`;

  const readyNote = round.partner_answered
    ? `<div class="partner-ready-note">${icon('check')} <span>${esc(partner.name)} has locked in an answer. Yours stays hidden until you submit.</span></div>`
    : '';
  const nextLabel = round.you_ready
    ? `${icon('check')} Waiting for ${esc(partner.name)}…`
    : round.is_last
      ? `See our results ${icon('heart')}`
      : `Next ${unit} ${icon('arrow')}`;
  const nextFoot = round.you_ready
    ? `<p class="fine">${esc(partner.name)} is still reading. You’ll move on together.</p>${remindRow(partner.name)}`
    : '';

  let body = '';
  if (round.state === 'answering') {
    if (round.my_answer) {
      const shown = kind === 'thisorthat' ? (round.my_answer.label || '') : round.my_answer.text;
      body = `
        <div class="locked-panel">
          <span class="locked-badge">${icon('check')} Answer locked in</span>
          <blockquote class="locked-quote">${esc(shown)}</blockquote>
          <div class="waiting-row">
            <span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            Waiting for ${esc(partner.name)} to lock in their answer
          </div>
          <p class="fine">Their answer will appear the moment they lock it in.</p>
          ${remindRow(partner.name)}
        </div>`;
    } else if (kind === 'thisorthat') {
      body = `${readyNote}${choiceCards(question)}`;
    } else if (kind === 'puzzles') {
      body = `
        ${readyNote}
        <form id="answer-form" class="answer-form">
          <label class="sr-only" for="answer-input">Your answer</label>
          <input id="answer-input" name="text" type="text" maxlength="80" class="puzzle-input" placeholder="Type your answer…" value="${esc(S.answerDraft)}" autocomplete="off" spellcheck="false">
          <div class="answer-foot">
            <span class="fine">Only ${esc(partner.name)} will see this, after they answer too.</span>
            <button type="submit" class="btn btn-primary">Lock in my answer ${icon('lock')}</button>
          </div>
        </form>`;
    } else if (kind === 'knowme') {
      const isSubject = round.role === 'subject';
      const otherName = isSubject ? round.guesser_name : round.subject_name;
      body = `
        ${readyNote}
        <div class="knowme-hint">${icon('heart')} ${isSubject
          ? `${esc(round.guesser_name)} will guess what you answer`
          : `Guess what ${esc(round.subject_name)} would say`}</div>
        <form id="answer-form" class="answer-form">
          <label class="sr-only" for="answer-input">${isSubject ? 'Your real answer' : 'Your guess'}</label>
          <textarea id="answer-input" name="text" rows="3" maxlength="300" placeholder="${isSubject ? 'The real answer…' : 'Your guess…'}">${esc(S.answerDraft)}</textarea>
          <div class="answer-foot">
            <span class="fine"><span id="answer-count">${S.answerDraft.length}</span>/300 · Only ${esc(otherName)} will see this, after they answer too.</span>
            <button type="submit" class="btn btn-primary">Lock in my answer ${icon('lock')}</button>
          </div>
        </form>`;
    } else {
      body = `
        ${readyNote}
        <form id="answer-form" class="answer-form">
          <label class="sr-only" for="answer-input">Your answer</label>
          <textarea id="answer-input" name="text" rows="4" maxlength="300" placeholder="${kind === 'finish' ? 'Finish the line…' : 'Write from the heart…'}">${esc(S.answerDraft)}</textarea>
          <div class="answer-foot">
            <span class="fine"><span id="answer-count">${S.answerDraft.length}</span>/300 · Only ${esc(partner.name)} will see this, after they answer too.</span>
            <button type="submit" class="btn btn-primary">Lock in my answer ${icon('lock')}</button>
          </div>
        </form>`;
    }
  } else if (kind === 'thisorthat') {
    const mine = round.answers.you || {};
    const theirs = round.answers.partner || {};
    body = `
      <div class="match-note ${round.matched ? 'is-match' : ''}">
        ${round.matched
          ? `${icon('heart')} You both picked the same! +10 sparks each`
          : `${icon('spark')} Different picks this time — that’s what makes you two, you two.`}
      </div>
      <div class="answers-grid">
        <div class="answer-card answer-mine">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span><b>You</b></span>
          </div>
          <p class="answer-text answer-choice">${esc(mine.label || '')}</p>
          <div class="answer-foot-note">Your pick</div>
        </div>
        <div class="answer-card answer-theirs">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-partner" aria-hidden="true">${esc(initial(partner.name))}</span><b>${esc(partner.name)}</b></span>
          </div>
          <p class="answer-text answer-choice">${esc(theirs.label || '')}</p>
          <div class="answer-foot-note">${esc(partner.name)}’s pick</div>
        </div>
      </div>
      <div class="reveal-foot">
        <p class="fine">${round.is_last ? 'Last one! Ready to see how you did?' : 'Compare your picks, then move on together.'}</p>
        <button type="button" class="btn btn-primary btn-lg btn-wide" data-action="next" ${round.you_ready ? 'disabled' : ''}>${nextLabel}</button>
        ${nextFoot}
      </div>`;
  } else if (kind === 'puzzles') {
    const mine = round.answers.you || {};
    const theirs = round.answers.partner || {};
    const mineOk = Boolean(mine.correct);
    const theirsOk = Boolean(theirs.correct);
    body = `
      <div class="puzzle-reveal">${icon('spark')} The answer is <b>${esc(question.answer || '')}</b></div>
      <div class="answers-grid">
        <div class="answer-card answer-mine">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span><b>You</b></span>
            <span class="result-tag ${mineOk ? 'is-correct' : 'is-wrong'}">${mineOk ? 'Correct +10' : 'Not quite'}</span>
          </div>
          <p class="answer-text">${esc(mine.text || '')}</p>
          <div class="answer-foot-note">Your answer</div>
        </div>
        <div class="answer-card answer-theirs">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-partner" aria-hidden="true">${esc(initial(partner.name))}</span><b>${esc(partner.name)}</b></span>
            <span class="result-tag ${theirsOk ? 'is-correct' : 'is-wrong'}">${theirsOk ? 'Correct +10' : 'Not quite'}</span>
          </div>
          <p class="answer-text">${esc(theirs.text || '')}</p>
          <div class="answer-foot-note">${esc(partner.name)}’s answer</div>
        </div>
      </div>
      <div class="reveal-foot">
        <p class="fine">${round.is_last ? 'Last one! Ready to see how you did?' : 'Compare your answers, then move on together.'}</p>
        <button type="button" class="btn btn-primary btn-lg btn-wide" data-action="next" ${round.you_ready ? 'disabled' : ''}>${nextLabel}</button>
        ${nextFoot}
      </div>`;
  } else if (kind === 'knowme') {
    const mine = round.answers.you || {};
    const theirs = round.answers.partner || {};
    const mineIsSubject = round.subject_id === state.you.id;
    const guesserIsMe = !mineIsSubject;
    body = `
      <div class="match-note ${round.guesser_correct ? 'is-match' : ''}">
        ${round.guesser_correct
          ? `${icon('heart')} ${guesserIsMe ? 'You' : esc(partner.name)} guessed right! +10 sparks`
          : `${icon('spark')} Not quite this time — now you know each other a little better.`}
      </div>
      <div class="answers-grid">
        <div class="answer-card answer-mine">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span><b>You</b></span>
            <span class="result-tag ${mineIsSubject ? 'is-correct' : 'is-neutral'}">${mineIsSubject ? 'Real answer' : 'Guess'}</span>
          </div>
          <p class="answer-text">${esc(mine.text || '')}</p>
          <div class="answer-foot-note">${mineIsSubject ? 'Your real answer' : 'Your guess'}</div>
        </div>
        <div class="answer-card answer-theirs">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-partner" aria-hidden="true">${esc(initial(partner.name))}</span><b>${esc(partner.name)}</b></span>
            <span class="result-tag ${mineIsSubject ? 'is-neutral' : 'is-correct'}">${mineIsSubject ? 'Guess' : 'Real answer'}</span>
          </div>
          <p class="answer-text">${esc(theirs.text || '')}</p>
          <div class="answer-foot-note">${mineIsSubject ? `${esc(partner.name)}’s guess` : `${esc(partner.name)}’s real answer`}</div>
        </div>
      </div>
      <div class="reveal-foot">
        <p class="fine">${round.is_last ? 'Last one! Ready to see how you did?' : 'See how close you were, then move on together.'}</p>
        <button type="button" class="btn btn-primary btn-lg btn-wide" data-action="next" ${round.you_ready ? 'disabled' : ''}>${nextLabel}</button>
        ${nextFoot}
      </div>`;
  } else {
    const mine = round.answers.you || { text: '', hearted_by_other: false };
    const theirs = round.answers.partner || { text: '', hearted_by_other: false };
    const heartedByMe = Boolean(theirs.hearted_by_other);
    const heartedByThem = Boolean(mine.hearted_by_other);
    body = `
      <div class="answers-grid">
        <div class="answer-card answer-mine">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span><b>You</b></span>
            ${heartedByThem ? `<span class="heart-note">${icon('heart')} Hearted by ${esc(partner.name)}</span>` : ''}
          </div>
          <p class="answer-text">${esc(mine.text)}</p>
          <div class="answer-foot-note ${heartedByThem ? 'is-heart' : ''}">${heartedByThem ? '+5 sparks · loved by your person' : 'Your answer'}</div>
        </div>
        <div class="answer-card answer-theirs ${heartedByMe ? 'is-hearted' : ''}">
          <div class="answer-head">
            <span class="answer-who"><span class="avatar avatar-partner" aria-hidden="true">${esc(initial(partner.name))}</span><b>${esc(partner.name)}</b></span>
          </div>
          <p class="answer-text">${esc(theirs.text)}</p>
          <div class="answer-actions">
            <button type="button" class="heart-btn ${heartedByMe ? 'is-hearted' : ''}" data-action="heart" aria-pressed="${heartedByMe}" title="${heartedByMe ? 'Tap to take your heart back' : `Send a heart and +5 sparks to ${esc(partner.name)}`}">
              ${icon('heart')} <span>${heartedByMe ? 'Hearted' : 'Send a heart'}</span>${heartedByMe ? '<small>+5 sparks</small>' : ''}
            </button>
          </div>
        </div>
      </div>
      <div class="reveal-foot">
        <p class="fine">${round.is_last ? 'Last one! Ready to see how you did?' : 'Take a moment to read each other’s answers.'}</p>
        <button type="button" class="btn btn-primary btn-lg btn-wide" data-action="next" ${round.you_ready ? 'disabled' : ''}>${nextLabel}</button>
        ${nextFoot}
      </div>`;
  }

  const footnote = kind === 'questions' || kind === 'finish'
    ? '10 sparks for each answer · a heart gives your person 5 extra · just for fun'
    : kind === 'puzzles'
      ? '10 sparks for a correct answer · just for fun'
      : kind === 'knowme'
        ? '10 sparks each · a correct guess gives 10 extra · just for fun'
        : '10 sparks each when you both pick the same · just for fun';
  const roundWord = unit === 'question' ? 'Question' : unit === 'puzzle' ? 'Puzzle' : unit === 'line' ? 'Line' : 'Pick';

  return `
    <div class="game-wrap">
      <div class="game-topline">
        <div class="game-topline-left">
          <span class="pill pill-pack">${packEmoji} ${esc(packName)}</span>
          <span class="pill">${roundWord} ${round.number} of ${round.total}</span>
        </div>
        ${miniCountdown}
      </div>
      <div class="progress-track" role="progressbar" aria-valuemin="1" aria-valuemax="${round.total}" aria-valuenow="${round.number}" aria-label="Game progress">
        <div class="progress-fill" style="width: ${percent}%"></div>
      </div>

      <div class="scoreboard" aria-label="Sparks">
        ${scorePill(state.you.name, 'you', state.scores.you, true, true)}
        <span class="score-amp" aria-hidden="true">&amp;</span>
        ${scorePill(partner.name, 'partner', state.scores.partner, Boolean(partner.online), false)}
      </div>

      <article class="stage card ${S.animateStage ? 'stage-enter' : ''}">
        <div class="stage-top">
          <span class="q-badge q-badge-${esc(question.category)}">${esc(question.category_label || 'Question')}</span>
          ${authorNote}
        </div>
        ${heading}
        ${body}
      </article>
      <p class="game-footnote">${footnote}</p>
    </div>`;
}

function updateAnswerCounter() {
  const input = $('answer-input');
  const count = $('answer-count');
  if (input && count) count.textContent = String(input.value.length);
}

/* ------------------------------ rendering: finished ------------------------------ */

function renderFinished(state) {
  const partner = state.partner || { name: 'Your person' };
  const recap = state.recap || [];
  const youScore = state.scores.you;
  const partnerScore = state.scores.partner;
  let resultLine;
  if (youScore === partnerScore) {
    resultLine = 'A perfect tie of hearts.';
  } else if (youScore > partnerScore) {
    resultLine = 'You take the spark crown this time — softly competitive.';
  } else {
    resultLine = `${esc(partner.name)} takes the spark crown this time — softly competitive.`;
  }
  const streakLine = state.streak <= 1
    ? 'You started a streak today. Play again tomorrow to keep it glowing.'
    : `${plural(state.streak, 'day')} in a row and counting. Come back tomorrow to keep it glowing.`;

  const recapHtml = recap.map((item) => {
    const q = item.question;
    const qKind = q.kind || 'question';
    const mine = item.you || { text: '', hearted_by_other: false };
    const theirs = item.partner || { text: '', hearted_by_other: false };
    const author = q.category === 'custom' && q.author_name
      ? ` · written by ${q.author_id === state.you.id ? 'you' : esc(q.author_name)}`
      : '';
    const mineText = qKind === 'thisorthat' ? (mine.label || '') : mine.text;
    const theirsText = qKind === 'thisorthat' ? (theirs.label || '') : theirs.text;
    const mineRole = qKind === 'knowme' ? (item.subject_id === state.you.id ? 'Real answer' : 'Guess') : '';
    const theirsRole = (qKind === 'knowme' && state.partner) ? (item.subject_id === state.partner.id ? 'Real answer' : 'Guess') : '';
    const tag = (side) => {
      if (qKind === 'puzzle') return `<span class="result-tag ${side.correct ? 'is-correct' : 'is-wrong'}">${side.correct ? 'Correct +10' : 'Not quite'}</span>`;
      if (qKind === 'thisorthat' && item.matched) return '<span class="result-tag is-correct">Same pick</span>';
      return '';
    };
    let summaryText;
    if (qKind === 'thisorthat') summaryText = `${esc(q.a)} <span class="recap-or">or</span> ${esc(q.b)}`;
    else if (qKind === 'puzzle') summaryText = `${esc(q.text)} <span class="recap-or">·</span> ${esc(q.display)}`;
    else summaryText = esc(q.text);
    let extra = '';
    if (qKind === 'puzzle' && q.answer) extra = ` · answer: ${esc(q.answer)}`;
    else if (qKind === 'thisorthat' && item.matched) extra = ' · you matched!';
    else if (qKind === 'knowme') extra = ` · ${item.subject_id === state.you.id ? esc(partner.name) : 'you'} guessed ${item.guesser_correct ? 'right' : 'wrong'}`;
    return `
      <details class="recap-item" open>
        <summary>
          <span class="recap-num">${item.number}</span>
          <span class="recap-q">${summaryText}<span class="q-custom-by">${author}${extra}</span></span>
          ${icon('chevron')}
        </summary>
        <div class="recap-answers">
          <div class="recap-answer mine">
            <div class="recap-who">
              <span class="avatar avatar-you" aria-hidden="true">${esc(initial(state.you.name))}</span><b>You</b>
              ${mine.hearted_by_other ? `<span class="heart-note">${icon('heart')} hearted by ${esc(partner.name)}</span>` : ''}
              ${mineRole ? `<span class="role-tag">${mineRole}</span>` : ''}
              ${tag(mine)}
            </div>
            <p>${esc(mineText)}</p>
          </div>
          <div class="recap-answer theirs">
            <div class="recap-who">
              <span class="avatar avatar-partner" aria-hidden="true">${esc(initial(partner.name))}</span><b>${esc(partner.name)}</b>
              ${theirs.hearted_by_other ? `<span class="heart-note">${icon('heart')} hearted by you</span>` : ''}
              ${theirsRole ? `<span class="role-tag">${theirsRole}</span>` : ''}
              ${tag(theirs)}
            </div>
            <p>${esc(theirsText)}</p>
          </div>
        </div>
      </details>`;
  }).join('');

  return `
    <div class="finished-wrap">
      <section class="card finish-hero stage-enter">
        <div class="finish-hearts" aria-hidden="true"><span>♥</span><span>♥</span><span>♥</span></div>
        <p class="eyebrow">Game complete</p>
        <h2 class="finish-title">That was a good one.</h2>
        <p class="subtle">You two just finished ${plural(recap.length, 'round')}. A little more room for each other, a little less distance.</p>

        <div class="finish-scores">
          <div class="finish-score finish-score-you">
            <span class="fs-who">You</span>
            <span class="fs-val">${icon('spark')} ${youScore}</span>
            <span class="fs-unit">sparks</span>
          </div>
          <span class="finish-amp" aria-hidden="true">&amp;</span>
          <div class="finish-score finish-score-partner">
            <span class="fs-who">${esc(partner.name)}</span>
            <span class="fs-val">${icon('spark')} ${partnerScore}</span>
            <span class="fs-unit">sparks</span>
          </div>
        </div>
        <p class="finish-note">${resultLine} Sparks are just for fun. The real win is knowing each other a little better.</p>

        <div class="streak-banner">
          ${icon('flame')}
          <div><b>${state.streak}-day streak</b><span>${streakLine}</span></div>
        </div>

        <div class="finish-actions">
          <button type="button" class="btn btn-primary btn-lg" data-action="rematch">Play another round ${icon('heart')}</button>
          <p class="fine">This brings both of you back to the waiting room.</p>
        </div>
      </section>

      <div class="finish-grid">
        <section class="card recap-card">
          <div class="card-head">
            <div>
              <p class="eyebrow">A little keepsake</p>
              <h3 class="card-title">Tonight’s conversation</h3>
            </div>
          </div>
          <div class="recap-list">${recapHtml}</div>
        </section>
        <aside class="finish-side">
          ${countdownCard(state)}
        </aside>
      </div>
    </div>`;
}

/* ------------------------------ extras: daily, notes, memory wall ------------------------------ */

function formatDay(day) {
  const date = new Date(`${day}T12:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  try {
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date);
  } catch (error) {
    return day;
  }
}

function formatWhen(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
  } catch (error) {
    return '';
  }
}

function dailyCard(state) {
  const daily = state.daily;
  if (!daily) return '';
  const partner = state.partner || { name: 'Your person' };
  const history = daily.history || [];
  let answers = '';
  if (daily.you) {
    answers += `<div class="mini-answer mine"><b>You</b><p>${esc(daily.you.text)}</p></div>`;
  }
  if (daily.partner) {
    answers += `<div class="mini-answer theirs"><b>${esc(partner.name)}</b><p>${esc(daily.partner.text)}</p></div>`;
  }
  let action = '';
  if (!daily.you) {
    const nudge = (daily.partner_answered && state.partner)
      ? `<p class="daily-wait">${esc(partner.name)} already answered. Add yours to unlock both.</p>`
      : '';
    action = `
      ${nudge}
      <form id="daily-form" class="daily-form" autocomplete="off">
        <label class="sr-only" for="daily-input">Your answer to today’s question</label>
        <textarea id="daily-input" name="text" rows="3" maxlength="300" placeholder="Your answer…">${esc(S.dailyDraft)}</textarea>
        <button type="submit" class="btn btn-primary btn-small">${icon('heart')} Save my answer</button>
      </form>`;
  } else if (!state.partner) {
    action = '<p class="daily-wait">Send your person the room code so they can answer too.</p>';
  } else if (!daily.partner) {
    action = `<p class="daily-wait">Waiting for ${esc(partner.name)} to answer. Come back later to see it.</p>`;
  }
  const historyHtml = history.length ? `
    <details class="daily-history">
      <summary>Earlier questions (${history.length})</summary>
      <div class="daily-history-list">
        ${history.map((entry) => `
          <div class="history-item">
            <div class="history-day">${esc(formatDay(entry.day))}</div>
            <p class="history-q">${esc(entry.question.text)}</p>
            <p class="history-a"><b>You:</b> ${esc(entry.you)}</p>
            <p class="history-a"><b>${esc(partner.name)}:</b> ${esc(entry.partner)}</p>
          </div>`).join('')}
      </div>
    </details>` : '';
  return `
    <section class="card extra-card daily-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Question of the day · ${esc(formatDay(daily.day))}</p>
          <h3 class="card-title">A small daily check-in</h3>
        </div>
      </div>
      <p class="daily-q">${esc(daily.question.text)}</p>
      ${answers ? `<div class="mini-answers">${answers}</div>` : ''}
      ${action}
      ${historyHtml}
    </section>`;
}

function notesCard(state) {
  const notes = state.notes || [];
  const list = notes.length ? `
    <ul class="note-list">
      ${notes.map((note) => `
        <li class="note-item ${note.mine ? 'is-mine' : ''}">
          <span class="note-heart">${icon('heart')}</span>
          <div class="note-body">
            <p class="note-text">${esc(note.text)}</p>
            <span class="note-meta">${note.mine ? 'You' : esc(note.author_name)} · ${esc(formatWhen(note.created_at))}</span>
          </div>
          ${note.mine ? `<button type="button" class="icon-btn" data-action="delete-note" data-id="${esc(note.id)}" aria-label="Remove note" title="Remove note">${icon('trash')}</button>` : ''}
        </li>`).join('')}
    </ul>` : `
    <div class="empty-note">${icon('heart')}<span>No notes yet. Leave the first little message for your person.</span></div>`;
  return `
    <section class="card extra-card notes-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Little messages</p>
          <h3 class="card-title">Notes for each other <span class="count-badge">${notes.length}</span></h3>
        </div>
      </div>
      <p class="subtle">A short “thinking of you” to find when you next open the room.</p>
      <form id="note-form" class="custom-form" autocomplete="off">
        <label class="sr-only" for="note-input">Write a little note</label>
        <input id="note-input" name="text" type="text" maxlength="200" placeholder="Write a little note…" value="${esc(S.noteDraft)}">
        <button type="submit" class="btn btn-primary btn-square" aria-label="Add note" title="Add note">${icon('plus')}</button>
      </form>
      ${list}
    </section>`;
}

function memoriesCard(state) {
  const memories = state.memories || [];
  const wall = memories.length ? `
    <ul class="memory-grid">
      ${memories.map((memory) => `
        <li class="memory-item ${memory.image_url ? 'has-img' : 'has-text'}">
          ${memory.image_url ? `<img class="memory-img" src="${esc(memory.image_url)}" alt="${esc(memory.caption || 'Our memory')}" loading="lazy">` : ''}
          <div class="memory-body">
            ${memory.caption ? `<p class="memory-caption">${esc(memory.caption)}</p>` : ''}
            <span class="note-meta">${memory.mine ? 'You' : esc(memory.author_name)} · ${esc(formatWhen(memory.created_at))}</span>
          </div>
          ${memory.mine ? `<button type="button" class="icon-btn memory-del" data-action="delete-memory" data-id="${esc(memory.id)}" aria-label="Remove memory" title="Remove memory">${icon('trash')}</button>` : ''}
        </li>`).join('')}
    </ul>` : `
    <div class="empty-note">${icon('heart')}<span>No memories yet. Add a photo or a line about a moment you both love.</span></div>`;
  return `
    <section class="card extra-card memory-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Our memory wall</p>
          <h3 class="card-title">Moments we keep <span class="count-badge">${memories.length}</span></h3>
        </div>
      </div>
      <form id="memory-form" class="memory-form" enctype="multipart/form-data" autocomplete="off">
        <label class="sr-only" for="memory-caption">Caption</label>
        <input id="memory-caption" name="caption" type="text" maxlength="160" placeholder="A caption or a small memory…" value="${esc(S.memoryDraft)}">
        <label class="file-pick" for="memory-image">Add a photo</label>
        <input id="memory-image" name="image" class="memory-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp">
        <button type="submit" class="btn btn-primary">${icon('plus')} Add memory</button>
      </form>
      <p class="fine">Photos can be up to 3 MB. They stay on your room’s server.</p>
      ${wall}
    </section>`;
}

function scoreLine(state, game) {
  const partner = state.partner || { name: 'Your partner' };
  return `
    <div class="score-line">
      <span>You <b>${game.your_wins || 0}</b></span>
      <span>${esc(partner.name)} <b>${game.partner_wins || 0}</b></span>
    </div>`;
}

function tttCard(state) {
  const ttt = state.ttt;
  if (!ttt) return '';
  const partner = state.partner || { name: 'Your partner' };
  const board = ttt.board || [];
  const partnerMark = ttt.your_mark === 'X' ? 'O' : 'X';
  let status;
  if (!state.partner) status = 'Your person needs to join before you can play.';
  else if (ttt.winner === 'draw') status = 'It’s a draw. Run it back?';
  else if (ttt.winner) status = ttt.winner === ttt.your_mark ? 'You win this board!' : `${esc(partner.name)} wins this board.`;
  else if (ttt.your_turn) status = `Your turn — you are ${ttt.your_mark}.`;
  else status = `Waiting for ${esc(partner.name)} (${partnerMark})…`;
  const cells = board.map((value, index) => {
    const playable = Boolean(ttt.can_play && ttt.your_turn && !ttt.winner && !value);
    return `<button type="button" class="ttt-cell ${value ? 'is-filled' : ''} ${value === 'X' ? 'is-x' : value === 'O' ? 'is-o' : ''}" data-action="ttt-move" data-cell="${index}" ${playable ? '' : 'disabled'} aria-label="Square ${index + 1}${value ? `, ${value}` : ''}">${esc(value)}</button>`;
  }).join('');
  return `
    <section class="card extra-card ttt-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Tic-tac-toe</p>
          <h3 class="card-title">Three in a row</h3>
        </div>
        ${scoreLine(state, ttt)}
      </div>
      <p class="ttt-status ${ttt.winner ? 'is-over' : ''}">${status}</p>
      ${state.partner && !ttt.winner && !ttt.your_turn ? remindRow(partner.name, '', 'is-start') : ''}
      <div class="ttt-board" role="group" aria-label="Tic-tac-toe board">${cells}</div>
      <button type="button" class="btn btn-secondary btn-small ttt-reset" data-action="ttt-reset">New board</button>
    </section>`;
}

function todCard(state) {
  const tod = state.tod;
  const current = tod ? `
    <div class="tod-prompt">
      <span class="tod-type">${tod.type === 'truth' ? 'Truth' : 'Dare'}</span>
      <p class="tod-text">${esc(tod.text)}</p>
      <span class="tod-who">For ${tod.mine ? 'you' : esc(tod.who)}</span>
    </div>` : `
    <div class="empty-note">${icon('heart')}<span>Pick Truth or Dare when you are ready for a little spark.</span></div>`;
  return `
    <section class="card extra-card tod-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Truth or Dare</p>
          <h3 class="card-title">A little spark</h3>
        </div>
      </div>
      ${current}
      <div class="tod-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="tod" data-type="truth">${icon('heart')} Give me a truth</button>
        <button type="button" class="btn btn-secondary btn-small" data-action="tod" data-type="dare">${icon('spark')} Give me a dare</button>
      </div>
      <p class="fine">The prompt shows on both screens. Pick again to skip it.</p>
    </section>`;
}

function dateCard(state) {
  const ideas = state.date_ideas || [];
  const pick = state.date_pick;
  const list = ideas.length ? `
    <ul class="date-list">
      ${ideas.map((idea) => `
        <li class="date-item">
          <span class="date-body">
            <span class="date-text">${esc(idea.text)}</span>
            <span class="note-meta">${idea.mine ? 'You' : esc(idea.author_name)}</span>
          </span>
          ${idea.mine ? `<button type="button" class="icon-btn" data-action="delete-date" data-id="${esc(idea.id)}" aria-label="Remove date idea" title="Remove date idea">${icon('trash')}</button>` : ''}
        </li>`).join('')}
    </ul>` : `
    <div class="empty-note">${icon('heart')}<span>Add a date idea or two, then let the jar choose for you.</span></div>`;
  return `
    <section class="card extra-card date-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Date jar</p>
          <h3 class="card-title">Pick our next date <span class="count-badge">${ideas.length}</span></h3>
        </div>
      </div>
      ${pick ? `<div class="date-pick-result">${icon('heart')}<div><b>Next date: ${esc(pick.text)}</b><span class="note-meta">Picked for you two · ${esc(formatWhen(pick.at))}</span></div></div>` : ''}
      <form id="date-form" class="custom-form" autocomplete="off">
        <label class="sr-only" for="date-input">Add a date idea</label>
        <input id="date-input" name="text" type="text" maxlength="90" placeholder="A date idea, big or small…" value="${esc(S.dateDraft)}">
        <button type="submit" class="btn btn-primary btn-square" aria-label="Add date idea" title="Add date idea">${icon('plus')}</button>
      </form>
      <div class="date-actions">
        <button type="button" class="btn btn-secondary btn-small" data-action="date-pick" ${ideas.length ? '' : 'disabled'}>${icon('spark')} Pick one for us</button>
      </div>
      ${list}
    </section>`;
}

function twentyCard(state) {
  const game = state.twenty;
  if (!game) return '';
  let body = '';
  const partnerName = state.partner ? state.partner.name : '';
  let waitingForPartner = false;
  if (!game.started) {
    body = `
      <div class="empty-note">${icon('heart')}<span>One of you gets a secret word. The other asks up to 20 yes-or-no questions and tries to guess it.</span></div>
      <div class="twenty-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="twenty-start" ${game.can_play ? '' : 'disabled'}>${game.can_play ? 'Start 20 Questions' : 'Waiting for your person…'}</button>
      </div>`;
  } else {
    const isPicker = Boolean(game.you_are_picker);
    const active = game.status === 'asking' || game.status === 'answering';
    let statusText = '';
    let controls = '';
    if (game.status === 'asking') {
      if (isPicker) {
        statusText = `Waiting for ${esc(game.guesser_name)} to ask a yes-or-no question.`;
        waitingForPartner = true;
      } else {
        statusText = `Ask a yes-or-no question, or make a guess. ${plural(game.left, 'question')} left.`;
        controls = `
          <form id="twenty-ask-form" class="custom-form" autocomplete="off">
            <label class="sr-only" for="twenty-ask-input">Your yes or no question</label>
            <input id="twenty-ask-input" name="text" type="text" maxlength="160" placeholder="Is it an animal? Is it bigger than a car?" value="${esc(S.twentyQuestion)}">
            <button type="submit" class="btn btn-primary btn-small">Ask</button>
          </form>
          <form id="twenty-guess-form" class="custom-form twenty-guess-form" autocomplete="off">
            <label class="sr-only" for="twenty-guess-input">Your guess</label>
            <input id="twenty-guess-input" name="text" type="text" maxlength="80" placeholder="I think it is…" value="${esc(S.twentyGuess)}">
            <button type="submit" class="btn btn-secondary btn-small">Guess</button>
          </form>`;
      }
    } else if (game.status === 'answering') {
      if (isPicker) {
        statusText = `Answer ${esc(game.guesser_name)}’s question. ${plural(game.left, 'question')} left after this one.`;
        controls = `
          <div class="twenty-question">${esc(game.pending || '')}</div>
          <div class="twenty-answer-btns" role="group" aria-label="Answer the question">
            <button type="button" class="btn btn-primary btn-small" data-action="twenty-answer" data-answer="Yes">Yes</button>
            <button type="button" class="btn btn-secondary btn-small" data-action="twenty-answer" data-answer="No">No</button>
            <button type="button" class="btn btn-secondary btn-small" data-action="twenty-answer" data-answer="Kind of">Kind of</button>
          </div>`;
      } else {
        statusText = `Waiting for ${esc(game.picker_name)} to answer your question…`;
        waitingForPartner = true;
      }
    } else {
      let result;
      if (game.status === 'won') {
        result = game.winner === 'you' ? 'You guessed it!' : `${esc(game.guesser_name)} guessed it!`;
      } else {
        result = game.winner === 'you' ? 'Out of questions — you stumped them!' : `Out of questions! ${esc(game.picker_name)} wins this round.`;
      }
      controls = `
        <div class="game-result">
          <b>${result}</b>
          <span class="twenty-secret">The word was <em>${esc(game.secret || '—')}</em>.</span>
          <button type="button" class="btn btn-primary btn-small" data-action="twenty-start">Play again ${icon('arrow')}</button>
        </div>`;
    }
    const log = (game.log || []).slice().reverse().map((entry) => {
      if (entry.kind === 'q') {
        return `<li class="twenty-log-item is-q"><span class="twenty-log-who">${entry.mine ? 'You' : esc(entry.who_name)} asked</span><p>${esc(entry.text)}</p></li>`;
      }
      if (entry.kind === 'a') {
        return `<li class="twenty-log-item is-a"><span class="twenty-log-who">${entry.mine ? 'You' : esc(entry.who_name)} answered</span><p>${esc(entry.text)}</p></li>`;
      }
      return `<li class="twenty-log-item is-note"><p>${esc(entry.text)}</p></li>`;
    }).join('');
    body = `
      ${isPicker && active ? `<div class="twenty-secret-box">${icon('lock')} Your secret word: <b>${esc(game.secret)}</b></div>` : ''}
      ${statusText ? `<p class="twenty-status">${statusText}</p>` : ''}
      ${waitingForPartner ? remindRow(partnerName, '', 'is-start') : ''}
      ${controls}
      ${log ? `<ul class="twenty-log">${log}</ul>` : ''}`;
  }
  return `
    <section class="card extra-card twenty-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">20 Questions</p>
          <h3 class="card-title">Guess my secret</h3>
        </div>
        ${scoreLine(state, game)}
      </div>
      ${body}
    </section>`;
}

function paintStrokes(ctx, strokes, width, height) {
  ctx.strokeStyle = '#3b2230';
  ctx.fillStyle = '#3b2230';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  (strokes || []).forEach((stroke) => {
    if (!Array.isArray(stroke) || !stroke.length) return;
    if (stroke.length === 1) {
      const x = (Number(stroke[0][0]) / 1000) * width;
      const y = (Number(stroke[0][1]) / 1000) * height;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    stroke.forEach((point, index) => {
      const x = (Number(point[0]) / 1000) * width;
      const y = (Number(point[1]) / 1000) * height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
}

function initDrawCanvas(state) {
  const canvas = $('draw-canvas');
  const draw = state && state.draw;
  if (!canvas || !draw || !draw.started) return;
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  if (!width || !height) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const pending = (draw.status === 'drawing' && draw.you_are_drawer) ? (S.drawPending || []) : [];
  paintStrokes(ctx, (draw.strokes || []).concat(pending), width, height);
  const editable = Boolean(draw.you_are_drawer && draw.status === 'drawing' && draw.can_add);
  canvas.classList.toggle('is-editable', editable);
  if (!editable) return;

  const toPoint = (event) => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 1000;
    const y = ((event.clientY - box.top) / box.height) * 1000;
    return [
      Math.round(Math.max(0, Math.min(1000, x)) * 10) / 10,
      Math.round(Math.max(0, Math.min(1000, y)) * 10) / 10,
    ];
  };

  if (canvas.drawListeners) canvas.drawListeners.abort();
  canvas.drawListeners = new AbortController();
  const { signal } = canvas.drawListeners;

  let active = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (S.busy || active) return;
    event.preventDefault();
    try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
    active = { pointerId: event.pointerId, points: [toPoint(event)] };
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();
    if (active.points.length >= 120) return;
    const point = toPoint(event);
    const last = active.points[active.points.length - 1];
    const box = canvas.getBoundingClientRect();
    const distance = Math.hypot(
      ((point[0] - last[0]) / 1000) * box.width,
      ((point[1] - last[1]) / 1000) * box.height,
    );
    if (distance < 2.5) return;
    active.points.push(point);
    ctx.beginPath();
    ctx.moveTo((last[0] / 1000) * width, (last[1] / 1000) * height);
    ctx.lineTo((point[0] / 1000) * width, (point[1] / 1000) * height);
    ctx.stroke();
  }, { signal });
  const finish = (event) => {
    if (!active || event.pointerId !== active.pointerId) return;
    const stroke = active;
    active = null;
    const points = stroke.points.slice();
    if (points.length === 1) {
      points.push([Math.min(1000, points[0][0] + 0.2), Math.min(1000, points[0][1] + 0.2)]);
    }
    sendDrawStroke(points);
  };
  canvas.addEventListener('pointerup', finish, { signal });
  canvas.addEventListener('pointercancel', () => { active = null; }, { signal });
}

function sendDrawStroke(points) {
  if (!S.creds) return;
  const code = S.creds.code;
  const token = S.creds.token;
  S.drawPending = [...(S.drawPending || []), points];
  S.drawQueue = (S.drawQueue || Promise.resolve()).then(async () => {
    try {
      const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/draw`, { action: 'stroke', points }, token);
      S.drawPending = (S.drawPending || []).filter((stroke) => stroke !== points);
      if (S.creds && S.creds.code === code) onState(state);
    } catch (error) {
      S.drawPending = (S.drawPending || []).filter((stroke) => stroke !== points);
      if (S.creds && S.creds.code === code) {
        handleActionError(error);
        if (S.state) {
          S.extraKey = '';
          onState(S.state);
        }
      }
    }
  });
}

function drawCard(state) {
  const game = state.draw;
  if (!game) return '';
  let body = '';
  if (!game.started) {
    body = `
      <div class="empty-note">${icon('heart')}<span>One of you draws a secret word, the other guesses. Then you swap.</span></div>
      <div class="draw-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="draw-start" ${game.can_play ? '' : 'disabled'}>${game.can_play ? 'Start drawing' : 'Waiting for your person…'}</button>
      </div>`;
  } else {
    const isDrawer = Boolean(game.you_are_drawer);
    const drawing = game.status === 'drawing';
    let header;
    if (isDrawer) {
      header = drawing
        ? `<div class="draw-word">${icon('edit')} Draw this: <b>${esc(game.word)}</b></div>`
        : `<div class="draw-word is-done">${icon('check')} The word was <b>${esc(game.word)}</b></div>`;
    } else if (drawing) {
      header = `<div class="draw-word">${icon('heart')} ${esc(game.drawer_name)} is drawing. Guess the word! <span class="draw-len">${game.word_len} letters</span></div>`;
    } else {
      header = `<div class="draw-word is-done">${icon('check')} The word was <b>${esc(game.word)}</b></div>`;
    }
    let controls = '';
    if (drawing && isDrawer) {
      controls = `
        <div class="draw-tools">
          <button type="button" class="btn btn-secondary btn-small" data-action="draw-undo">Undo</button>
          <button type="button" class="btn btn-secondary btn-small" data-action="draw-clear">Clear</button>
          <button type="button" class="btn btn-secondary btn-small" data-action="draw-skip">New word</button>
        </div>
        ${game.full ? '<p class="fine">The canvas is full. Clear it to draw more.</p>' : ''}`;
    } else if (drawing && !isDrawer) {
      controls = `
        <form id="draw-guess-form" class="custom-form" autocomplete="off">
          <label class="sr-only" for="draw-guess-input">Your guess</label>
          <input id="draw-guess-input" name="text" type="text" maxlength="80" placeholder="What is it?" value="${esc(S.drawGuess)}">
          <button type="submit" class="btn btn-primary btn-small">Guess</button>
        </form>`;
    } else if (!drawing) {
      let result;
      if (game.winner === 'you') result = isDrawer ? 'You stumped them! Nice drawing.' : 'You guessed it!';
      else result = isDrawer ? `${esc(game.guesser_name)} guessed your drawing.` : `${esc(game.drawer_name)} drew it — nice try!`;
      controls = `
        <div class="game-result">
          <b>${result}</b>
          <button type="button" class="btn btn-primary btn-small" data-action="draw-start">Next picture ${icon('arrow')}</button>
        </div>`;
    }
    const guesses = (game.guesses || []).slice().reverse();
    const guessList = guesses.length ? `
      <ul class="draw-guesses">
        ${guesses.map((guess) => `<li class="${guess.ok ? 'is-right' : ''}"><b>${guess.mine ? 'You' : esc(guess.who_name)}:</b> ${esc(guess.text)}${guess.ok ? ` ${icon('heart')}` : ''}</li>`).join('')}
      </ul>` : '';
    body = `
      ${header}
      <canvas id="draw-canvas" class="draw-canvas" aria-label="${isDrawer ? 'Your drawing canvas' : 'Your partner’s drawing'}"></canvas>
      ${controls}
      ${guessList}`;
  }
  return `
    <section class="card extra-card draw-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">Draw &amp; guess</p>
          <h3 class="card-title">Doodle duel</h3>
        </div>
        ${scoreLine(state, game)}
      </div>
      ${body}
    </section>`;
}

function photoPuzzleCard(state) {
  const photos = (state.memories || []).filter((m) => m.image_url);
  const puzzle = state.photo_puzzle || null;
  const head = `
    <div class="card-head">
      <div>
        <p class="eyebrow">Photo puzzle</p>
        <h3 class="card-title">Our photo, in pieces</h3>
      </div>
    </div>`;

  const photoButtons = (className, currentId) => photos.map((m) => `
    <button type="button" class="${className} ${m.id === currentId ? 'is-current' : ''}" data-action="pz-photo" data-id="${esc(m.id)}" title="${esc(m.caption || 'Make this a puzzle')}">
      <img src="${esc(m.image_url)}" alt="${esc(m.caption || 'Our photo')}" loading="lazy">
      ${className === 'pz-photo' ? `<span class="pz-photo-cap">${esc(m.caption || 'Make this a puzzle')}</span>` : ''}
    </button>`).join('');

  const picker = (currentId) => photos.length > 1
    ? `<details class="pz-picker"><summary>Choose another photo</summary><div class="pz-thumbs">${photoButtons('pz-thumb', currentId)}</div></details>`
    : '';

  if (puzzle) {
    const size = puzzle.size || 3;
    const total = size * size;
    const caption = puzzle.caption || '';
    const shuffleBtn = `<button type="button" class="btn btn-secondary btn-small" data-action="pz-new">${icon('spark')} Shuffle again</button>`;
    if (puzzle.solved) {
      return `
        <section class="card extra-card pz-card">
          ${head}
          <div class="pz-result">
            <img class="pz-result-img" src="${esc(puzzle.image_url)}" alt="${esc(caption || 'Our photo')}">
            <span class="pz-solved-badge">Puzzle solved in ${plural(puzzle.moves, 'move')}!</span>
          </div>
          <div class="pz-actions">${shuffleBtn}</div>
          ${picker(puzzle.memory_id)}
        </section>`;
    }
    const selected = Number.isInteger(S.puzzleSel) && S.puzzleSel >= 0 && S.puzzleSel < total ? S.puzzleSel : null;
    const tiles = (puzzle.order || []).map((piece, pos) => {
      const col = piece % size;
      const row = Math.floor(piece / size);
      const isSelected = selected === pos;
      return `
        <button type="button" class="pz-tile ${isSelected ? 'is-selected' : ''}" data-action="pz-tile" data-pos="${pos}" aria-pressed="${isSelected}" aria-label="Puzzle piece ${pos + 1}">
          <img src="${esc(puzzle.image_url)}" alt="" draggable="false" style="width:${size * 100}%;height:${size * 100}%;left:-${col * 100}%;top:-${row * 100}%;">
        </button>`;
    }).join('');
    return `
      <section class="card extra-card pz-card">
        ${head}
        <p class="pz-hint">${selected === null ? 'Tap one piece, then tap another to swap them. You can both move the pieces.' : 'Now tap the piece to swap with this one.'}</p>
        <div class="pz-board" style="grid-template-columns: repeat(${size}, minmax(0, 1fr));" role="group" aria-label="Photo puzzle board">${tiles}</div>
        <div class="pz-meta">
          <span class="pz-moves">${plural(puzzle.moves, 'move')}</span>
          ${shuffleBtn}
        </div>
        ${picker(puzzle.memory_id)}
      </section>`;
  }

  const body = photos.length
    ? `<p class="subtle">Tap a photo from your memory wall to turn it into a puzzle.</p><div class="pz-photos">${photoButtons('pz-photo', '')}</div>`
    : `<div class="empty-note">${icon('heart')}<span>Add a photo to your memory wall first. Then you can turn it into a puzzle.</span></div>`;
  return `
    <section class="card extra-card pz-card">
      ${head}
      ${body}
    </section>`;
}

function extrasKey(state) {
  let drawState = state.draw;
  if (drawState && drawState.you_are_drawer && drawState.status === 'drawing') {
    drawState = { ...drawState, strokes: 0 };
  }
  return JSON.stringify([
    state.code,
    state.partner ? state.partner.name : null,
    state.daily,
    state.notes,
    state.memories,
    state.ttt,
    state.tod,
    state.date_ideas,
    state.date_pick,
    state.twenty,
    drawState,
    state.photo_puzzle,
    S.puzzleSel,
  ]);
}

function renderExtras(state) {
  const el = $('room-extra');
  if (!el || !state) return;
  const key = extrasKey(state);
  if (key === S.extraKey) return;
  S.extraKey = key;
  const focus = captureFocus();
  const quickCards = [
    tttCard(state),
    todCard(state),
    twentyCard(state),
    drawCard(state),
    photoPuzzleCard(state),
  ].filter(Boolean);
  const keepsakeCards = [
    dailyCard(state),
    dateCard(state),
    notesCard(state),
    memoriesCard(state),
  ].filter(Boolean);
  el.innerHTML = `
    <nav class="extra-nav" aria-label="Find games and keepsakes">
      <span class="extra-nav-label">Find what you want</span>
      <button type="button" class="jump-link" data-action="jump" data-target="quick-games">${icon('spark')} Quick games <span class="jump-count">${quickCards.length}</span></button>
      <button type="button" class="jump-link" data-action="jump" data-target="keepsakes">${icon('heart')} Keepsakes <span class="jump-count">${keepsakeCards.length}</span></button>
    </nav>
    <section id="quick-games" class="extra-group" aria-labelledby="quick-games-title">
      <div class="extras-head">
        <p class="eyebrow">Quick games</p>
        <h2 class="section-title" id="quick-games-title">Play something short together</h2>
        <p class="extras-sub">Tic-tac-toe, Truth or Dare, 20 Questions, Draw &amp; guess, and your photo puzzle. No setup needed.</p>
      </div>
      <div class="extras-grid">
        ${quickCards.join('')}
      </div>
    </section>
    <section id="keepsakes" class="extra-group" aria-labelledby="keepsakes-title">
      <div class="extras-head">
        <p class="eyebrow">Keepsakes &amp; rituals</p>
        <h2 class="section-title" id="keepsakes-title">Little things to keep for later</h2>
        <p class="extras-sub">A daily question, your date jar, notes for each other, and your memory wall.</p>
      </div>
      <div class="extras-grid">
        ${keepsakeCards.join('')}
      </div>
    </section>`;
  restoreFocus(focus);
  initDrawCanvas(state);
}

/* ------------------------------ countdown ------------------------------ */

function breakdown(isoString, now) {
  const target = Date.parse(isoString);
  if (!Number.isFinite(target)) return null;
  const diff = target - now;
  if (diff <= 0) return { over: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  let total = Math.floor(diff / 1000);
  const days = Math.floor(total / 86400);
  total -= days * 86400;
  const hours = Math.floor(total / 3600);
  total -= hours * 3600;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  return { over: false, days, hours, minutes, seconds };
}

function formatMeetingDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    }).format(date);
  } catch (error) {
    return date.toLocaleString();
  }
}

function toLocalInputValue(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function updateCountdown() {
  const now = Date.now() + (S.clockOffset || 0);
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const info = breakdown(el.dataset.at, now);
    if (!info) return;
    el.classList.toggle('is-over', info.over);
    el.querySelectorAll('[data-cd]').forEach((node) => {
      const value = info[node.dataset.cd];
      node.textContent = String(value).padStart(2, '0');
    });
    const dateEl = el.querySelector('[data-cd-date]');
    if (dateEl) dateEl.textContent = formatMeetingDate(el.dataset.at);
    const note = el.querySelector('[data-cd-note]');
    if (note) {
      note.textContent = info.over
        ? 'It’s together time! Go squeeze each other.'
        : info.days === 0 && info.hours < 6
          ? 'Almost there. Keep the count going.'
          : '';
    }
  });
  document.querySelectorAll('[data-countdown-mini]').forEach((el) => {
    const info = breakdown(el.dataset.at, now);
    if (!info) return;
    if (info.over) {
      el.innerHTML = `${icon('heart')} Together time`;
    } else if (info.days > 0) {
      el.textContent = `Together in ${info.days}d ${String(info.hours).padStart(2, '0')}h ${String(info.minutes).padStart(2, '0')}m`;
    } else if (info.hours > 0) {
      el.textContent = `Together in ${info.hours}h ${String(info.minutes).padStart(2, '0')}m`;
    } else {
      el.textContent = `Together in ${info.minutes}m ${String(info.seconds).padStart(2, '0')}s`;
    }
  });
}

/* ------------------------------ meeting modal ------------------------------ */

function openNotice(title, text) {
  $('notice-title').textContent = title;
  $('notice-text').textContent = text;
  const dialog = $('notice-dialog');
  if (!dialog.open) dialog.showModal();
}

function openMeetingModal() {
  const meeting = (S.state && S.state.meeting) || {};
  $('meeting-label').value = meeting.label || '';
  $('meeting-at').value = meeting.at ? toLocalInputValue(meeting.at) : '';
  setFormError('meeting-error', '');
  $('clear-meeting-btn').classList.toggle('hidden', !meeting.at);
  const dialog = $('meeting-dialog');
  if (!dialog.open) dialog.showModal();
}

async function submitMeeting(event) {
  event.preventDefault();
  if (S.busy || !S.creds) return;
  setFormError('meeting-error', '');
  const label = $('meeting-label').value.trim();
  const raw = $('meeting-at').value;
  if (!raw) {
    setFormError('meeting-error', 'Pick a date and time first.');
    $('meeting-at').focus();
    return;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    setFormError('meeting-error', 'That date does not look right. Please pick it again.');
    $('meeting-at').focus();
    return;
  }
  S.busy = true;
  const saveBtn = $('meeting-save-btn');
  const original = saveBtn.innerHTML;
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';
  try {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/meeting`,
      { at: parsed.toISOString(), label },
      S.creds.token,
    );
    $('meeting-dialog').close();
    onState(state);
    toast('Countdown saved.');
  } catch (error) {
    if (error.status === 404 || error.status === 401) {
      $('meeting-dialog').close();
      handleRoomLost(error);
    } else {
      setFormError('meeting-error', error.message || 'Could not save the date. Please try again.');
    }
  } finally {
    S.busy = false;
    saveBtn.disabled = false;
    saveBtn.innerHTML = original;
  }
}

async function clearMeeting(button) {
  if (S.busy || !S.creds) return;
  setFormError('meeting-error', '');
  S.busy = true;
  button.disabled = true;
  try {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/meeting`,
      { at: null, label: '' },
      S.creds.token,
    );
    $('meeting-dialog').close();
    onState(state);
    toast('Countdown removed.');
  } catch (error) {
    if (error.status === 404 || error.status === 401) {
      $('meeting-dialog').close();
      handleRoomLost(error);
    } else {
      setFormError('meeting-error', error.message || 'Could not remove the countdown. Please try again.');
    }
  } finally {
    S.busy = false;
    button.disabled = false;
  }
}

/* ------------------------------ game actions ------------------------------ */

async function submitCustom(form) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector('#custom-input');
  const text = ((S.customDraft !== '' ? S.customDraft : (input && input.value)) || '').trim();
  if (!text) {
    toast('Write a question first.');
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/questions`,
      { text },
      S.creds.token,
    );
    if ((S.customDraft || '').trim() === text) S.customDraft = '';
    onState(state);
  });
}

async function submitAnswer(form) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector('#answer-input');
  S.answerDraft = input ? input.value : S.answerDraft;
  const text = (S.answerDraft || '').trim();
  if (!text) {
    toast('Write an answer first.');
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/answer`,
      { text },
      S.creds.token,
    );
    if ((S.answerDraft || '').trim() === text) S.answerDraft = '';
    onState(state);
  }, 'Locking it in…');
}

async function submitDaily(form) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector('#daily-input');
  const text = ((input && input.value) || S.dailyDraft || '').trim();
  if (!text) {
    toast('Write an answer first.');
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/daily`,
      { text },
      S.creds.token,
    );
    S.dailyDraft = '';
    onState(state);
    toast('Today’s answer saved.');
  }, 'Saving…');
}

async function submitNote(form) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector('#note-input');
  const text = ((input && input.value) || S.noteDraft || '').trim();
  if (!text) {
    toast('Write a short note first.');
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/notes`,
      { text },
      S.creds.token,
    );
    S.noteDraft = '';
    onState(state);
  });
}

async function submitMemory(form) {
  if (S.busy || !S.creds) return;
  const captionInput = form.querySelector('#memory-caption');
  const fileInput = form.querySelector('#memory-image');
  const caption = ((captionInput && captionInput.value) || S.memoryDraft || '').trim();
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!caption && !file) {
    toast('Add a photo or a caption first.');
    return;
  }
  if (file && file.size > 3 * 1024 * 1024) {
    toast('That photo is too large. Please pick one under 3 MB.', 'error');
    return;
  }
  const formData = new FormData();
  formData.append('caption', caption);
  if (file) formData.append('image', file);
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await postForm(
      `/api/rooms/${encodeURIComponent(S.creds.code)}/memories`,
      formData,
      S.creds.token,
    );
    S.memoryDraft = '';
    onState(state);
    toast('Memory added.');
  }, 'Adding…');
}

async function submitDateIdea(form) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector('#date-input');
  const text = ((input && input.value) || S.dateDraft || '').trim();
  if (!text) {
    toast('Write a date idea first.');
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/dates`,
      { text },
      S.creds.token,
    );
    S.dateDraft = '';
    onState(state);
  });
}

async function submitExtraText(form, { inputId, draft, path, action, empty }) {
  if (S.busy || !S.creds) return;
  const input = form.querySelector(`#${inputId}`);
  const text = ((input && input.value) || S[draft] || '').trim();
  if (!text) {
    toast(empty);
    if (input) input.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  await runAction(button, async () => {
    const state = await api(
      'POST',
      `/api/rooms/${encodeURIComponent(S.creds.code)}/${path}`,
      { action, text },
      S.creds.token,
    );
    S[draft] = '';
    onState(state);
  });
}

async function runAction(button, fn, busyLabel = null) {
  if (S.busy) return;
  S.busy = true;
  let original = null;
  if (button) {
    button.disabled = true;
    button.classList.add('is-busy');
    if (busyLabel) {
      original = button.innerHTML;
      button.textContent = busyLabel;
    }
  }
  try {
    await fn();
  } catch (error) {
    handleActionError(error);
  } finally {
    S.busy = false;
    if (button && button.isConnected) {
      button.disabled = false;
      button.classList.remove('is-busy');
      if (original !== null) button.innerHTML = original;
    }
  }
}

function handleActionError(error) {
  if (error && (error.status === 404 || error.status === 401)) {
    handleRoomLost(error);
    return;
  }
  toast((error && error.message) || 'Something went wrong. Please try again.', 'error');
  if (error && error.status === 409) pollOnce();
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) { /* fall through */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch (error) {
    return false;
  }
}

async function shareInvite() {
  if (!S.state) return;
  const url = inviteLink(S.state.code);
  if (typeof navigator.share !== 'function') {
    const ok = await copyText(url);
    toast(ok ? 'Invite link copied. Send it to your person.' : 'Could not copy the link. Copy the room code instead.', ok ? '' : 'error');
    return;
  }
  try {
    await navigator.share({
      title: 'It Starts With Us',
      text: `Join my room on It Starts With Us. Our code is ${S.state.code}.`,
      url,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    toast('Could not open sharing. Copy the invite link instead.', 'error');
  }
}

async function closeRoomFlow() {
  const state = S.state;
  if (!state || !S.creds || S.busy) return;
  const confirmed = window.confirm(
    'Close this room for both of you?\n\nYour answers, custom questions, countdown, and streak will be deleted.',
  );
  if (!confirmed) return;
  S.busy = true;
  const code = state.code;
  const token = S.creds.token;
  try {
    await api('POST', `/api/rooms/${encodeURIComponent(code)}/close`, {}, token);
    removeSavedRoom(code);
    showHome({ tab: 'create' });
    toast('Room closed.');
  } catch (error) {
    S.busy = false;
    handleActionError(error);
  }
}

/* ------------------------------ delegated events ------------------------------ */

async function handleActionClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'close-modal') {
    const dialog = target.closest('dialog');
    if (dialog) dialog.close();
    return;
  }
  if (action === 'resume') {
    resumeSavedRoom(target.dataset.code);
    return;
  }
  if (action === 'copy-code') {
    if (!S.state) return;
    const ok = await copyText(S.state.code);
    toast(ok ? `Room code ${S.state.code} copied.` : 'Could not copy. Select the code and copy it.', ok ? '' : 'error');
    return;
  }
  if (action === 'copy-link') {
    if (!S.state) return;
    const ok = await copyText(inviteLink(S.state.code));
    toast(ok ? 'Invite link copied. Send it to your person.' : 'Could not copy the link. Copy the room code instead.', ok ? '' : 'error');
    return;
  }
  if (action === 'share-link') {
    shareInvite();
    return;
  }
  if (action === 'remind') {
    remindPartner();
    return;
  }
  if (action === 'jump') {
    const section = document.getElementById(target.dataset.target || '');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (action === 'open-meeting') {
    if (S.state) openMeetingModal();
    return;
  }
  if (action === 'clear-meeting') {
    clearMeeting(target);
    return;
  }
  if (action === 'exit') {
    if (!S.state) return;
    if (S.state.is_host) closeRoomFlow();
    else leaveToHome();
    return;
  }
  if (!S.creds || !S.state) return;
  const code = S.creds.code;

  switch (action) {
    case 'pick-pack': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/settings`, { pack: target.dataset.pack }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'pick-count': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/settings`, { question_count: Number(target.dataset.count) }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'start': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/start`, {}, S.creds.token);
        onState(state);
      }, 'Starting…');
      break;
    }
    case 'delete-question': {
      if (S.busy) return;
      const questionId = target.dataset.id;
      await runAction(target, async () => {
        const state = await api('DELETE', `/api/rooms/${encodeURIComponent(code)}/questions/${encodeURIComponent(questionId)}`, null, S.creds.token);
        onState(state);
        toast('Question removed.');
      });
      break;
    }
    case 'heart': {
      if (S.busy) return;
      target.classList.add('is-heart-pop');
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/heart`, {}, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'next': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/next`, {}, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'rematch': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/rematch`, {}, S.creds.token);
        onState(state);
      }, 'Setting up…');
      break;
    }
    case 'pick-kind': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/mode`, { kind: target.dataset.kind }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'pick-choice': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/answer`, { text: target.dataset.choice }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'delete-note': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('DELETE', `/api/rooms/${encodeURIComponent(code)}/notes/${encodeURIComponent(target.dataset.id)}`, null, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'delete-memory': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('DELETE', `/api/rooms/${encodeURIComponent(code)}/memories/${encodeURIComponent(target.dataset.id)}`, null, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'pz-photo': {
      if (S.busy) return;
      await runAction(target, async () => {
        S.puzzleSel = null;
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/photo-puzzle`, { action: 'start', memory_id: target.dataset.id }, S.creds.token);
        S.extraKey = '';
        onState(state);
      });
      break;
    }
    case 'pz-new': {
      if (S.busy) return;
      await runAction(target, async () => {
        S.puzzleSel = null;
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/photo-puzzle`, { action: 'new' }, S.creds.token);
        S.extraKey = '';
        onState(state);
      });
      break;
    }
    case 'pz-tile': {
      if (S.busy) return;
      const pos = Number(target.dataset.pos);
      const puzzle = S.state.photo_puzzle;
      if (!puzzle || puzzle.solved || !Number.isInteger(pos)) return;
      if (!Number.isInteger(S.puzzleSel)) {
        S.puzzleSel = pos;
        S.extraKey = '';
        renderExtras(S.state);
        return;
      }
      if (S.puzzleSel === pos) {
        S.puzzleSel = null;
        S.extraKey = '';
        renderExtras(S.state);
        return;
      }
      const a = S.puzzleSel;
      S.puzzleSel = null;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/photo-puzzle`, { action: 'swap', a, b: pos }, S.creds.token);
        S.extraKey = '';
        onState(state);
      });
      break;
    }
    case 'ttt-move': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/ttt`, { action: 'move', cell: Number(target.dataset.cell) }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'ttt-reset': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/ttt`, { action: 'reset' }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'tod': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/tod`, { type: target.dataset.type }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'date-pick': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/dates/pick`, {}, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'delete-date': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('DELETE', `/api/rooms/${encodeURIComponent(code)}/dates/${encodeURIComponent(target.dataset.id)}`, null, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'twenty-start': {
      if (S.busy) return;
      await runAction(target, async () => {
        S.twentyQuestion = '';
        S.twentyGuess = '';
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/twenty`, { action: 'start' }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'twenty-answer': {
      if (S.busy) return;
      await runAction(target, async () => {
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/twenty`, { action: 'answer', text: target.dataset.answer }, S.creds.token);
        onState(state);
      });
      break;
    }
    case 'draw-start':
    case 'draw-undo':
    case 'draw-clear':
    case 'draw-skip': {
      if (S.busy) return;
      await runAction(target, async () => {
        S.drawPending = [];
        if (action === 'draw-start') S.drawGuess = '';
        const drawAction = action.slice(5);
        const state = await api('POST', `/api/rooms/${encodeURIComponent(code)}/draw`, { action: drawAction }, S.creds.token);
        S.extraKey = '';
        onState(state);
      });
      break;
    }
    default:
      break;
  }
}

function leaveToHome() {
  showHome({ tab: 'create' });
  toast('Room saved. Come back whenever you like.');
}

async function handleDocumentSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'custom-form') {
    event.preventDefault();
    submitCustom(form);
  } else if (form.id === 'answer-form') {
    event.preventDefault();
    submitAnswer(form);
  } else if (form.id === 'meeting-form') {
    event.preventDefault();
    submitMeeting(event);
  } else if (form.id === 'daily-form') {
    event.preventDefault();
    submitDaily(form);
  } else if (form.id === 'note-form') {
    event.preventDefault();
    submitNote(form);
  } else if (form.id === 'memory-form') {
    event.preventDefault();
    submitMemory(form);
  } else if (form.id === 'date-form') {
    event.preventDefault();
    submitDateIdea(form);
  } else if (form.id === 'twenty-ask-form') {
    event.preventDefault();
    submitExtraText(form, { inputId: 'twenty-ask-input', draft: 'twentyQuestion', path: 'twenty', action: 'ask', empty: 'Write a yes or no question first.' });
  } else if (form.id === 'twenty-guess-form') {
    event.preventDefault();
    submitExtraText(form, { inputId: 'twenty-guess-input', draft: 'twentyGuess', path: 'twenty', action: 'guess', empty: 'Type your guess first.' });
  } else if (form.id === 'draw-guess-form') {
    event.preventDefault();
    submitExtraText(form, { inputId: 'draw-guess-input', draft: 'drawGuess', path: 'draw', action: 'guess', empty: 'Type your guess first.' });
  }
}

function handleDocumentInput(event) {
  const el = event.target;
  if (!(el instanceof HTMLElement)) return;
  if (el.id === 'answer-input') {
    S.answerDraft = el.value;
    updateAnswerCounter();
  } else if (el.id === 'custom-input') {
    S.customDraft = el.value;
  } else if (el.id === 'daily-input') {
    S.dailyDraft = el.value;
  } else if (el.id === 'note-input') {
    S.noteDraft = el.value;
  } else if (el.id === 'memory-caption') {
    S.memoryDraft = el.value;
  } else if (el.id === 'date-input') {
    S.dateDraft = el.value;
  } else if (el.id === 'twenty-ask-input') {
    S.twentyQuestion = el.value;
  } else if (el.id === 'twenty-guess-input') {
    S.twentyGuess = el.value;
  } else if (el.id === 'draw-guess-input') {
    S.drawGuess = el.value;
  }
}

function handleDocumentKeydown(event) {
  const el = event.target;
  if (el instanceof HTMLElement && el.id === 'answer-input' && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    const form = el.closest('form');
    if (form && !S.busy) form.requestSubmit();
  }
}

function bindStaticEvents() {
  document.querySelectorAll('.entry-tab').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });

  $('create-form').addEventListener('submit', (event) => {
    event.preventDefault();
    startCreateRoom(event.currentTarget);
  });
  $('join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    startJoinRoom(event.currentTarget);
  });

  $('join-code').addEventListener('input', (event) => {
    event.target.value = normalizeCode(event.target.value);
    setFormError('join-error', '');
  });
  $('create-name').addEventListener('input', () => setFormError('create-error', ''));
  $('join-name').addEventListener('input', () => setFormError('join-error', ''));

  document.addEventListener('click', handleActionClick);
  document.addEventListener('submit', handleDocumentSubmit);
  document.addEventListener('input', handleDocumentInput);
  document.addEventListener('keydown', handleDocumentKeydown);

  ['meeting-dialog', 'notice-dialog'].forEach((id) => {
    const dialog = $(id);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
  $('meeting-dialog').addEventListener('close', () => setFormError('meeting-error', ''));

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.creds) pollOnce();
  });
  window.addEventListener('online', () => {
    if (S.creds) pollOnce();
  });
  window.addEventListener('resize', () => {
    if (S.state && $('draw-canvas')) initDrawCanvas(S.state);
  });
}

/* ------------------------------ boot ------------------------------ */

function init() {
  bindStaticEvents();
  setInterval(updateCountdown, 1000);
  let room = '';
  try {
    room = normalizeCode(new URLSearchParams(location.search).get('room') || '');
  } catch (error) { /* ignore */ }
  if (room && savedRooms[room]) {
    resumeSavedRoom(room);
  } else {
    showHome({ tab: room ? 'join' : 'create', code: room, scrollTop: false });
  }
}

init();
