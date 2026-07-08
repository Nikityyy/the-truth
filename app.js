const TRAITS = ["ego", "empathy", "control", "avoidance", "volatility", "discipline", "envy", "mask", "ambition", "manipulation", "fear"];
const FLAGS = ["desirable", "contradiction", "extreme", "evasive", "ruthless"];
const APP_URL = "nikity.is-a.dev/the-truth";
const STORAGE_KEY = "the-truth-state-v1";
const HISTORY_KEY = "the-truth-history-v1";
const LEGACY_LANGUAGE_KEY = "raw-mirror-lang";
const LANGUAGE_KEY = "the-truth-lang";
const savedLanguage = localStorage.getItem(LANGUAGE_KEY) || localStorage.getItem(LEGACY_LANGUAGE_KEY);
const browserLanguage = (navigator.language || "en").startsWith("de") ? "de" : "en";

const state = {
  lang: savedLanguage || browserLanguage,
  t: null,
  mode: null,
  questions: [],
  index: 0,
  answers: [],
  historySaved: false,
  viewedResult: null
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function get(path, fallback = "") {
  return path.split(".").reduce((obj, key) => obj?.[key], state.t) ?? fallback;
}

function addVector(target, source = {}, multiplier = 1) {
  Object.entries(source).forEach(([key, value]) => {
    target[key] = (target[key] || 0) + value * multiplier;
  });
}

async function loadLanguage(lang) {
  const response = await fetch(`i18n/${lang}.json`, { cache: "no-store" });
  state.t = await response.json();
  state.lang = lang;
  localStorage.setItem(LANGUAGE_KEY, lang);
  document.documentElement.lang = lang;
  document.title = get("meta.title", "The Truth");
  applyTranslations();
  updateLanguageButtons();
  if ($('[data-screen="quiz"]').classList.contains("active")) renderQuestion();
  if ($('[data-screen="results"]').classList.contains("active")) renderResults(state.viewedResult, false);
  if ($("#historyDrawer").classList.contains("open")) renderHistory();
}

function applyTranslations() {
  $$("[data-i18n]").forEach((node) => {
    node.textContent = get(node.dataset.i18n, node.textContent);
  });
}

function updateLanguageButtons() {
  $$("[data-lang]").forEach((button) => {
    button.classList.toggle("active", button.dataset.lang === state.lang);
  });
}

function showScreen(name) {
  $$(".screen").forEach((screen) => screen.classList.toggle("active", screen.dataset.screen === name));
  $("#progressBar").style.width = name === "quiz" ? `${(state.index / state.questions.length) * 100}%` : name === "results" ? "100%" : "0";
  updateResumeButton();
}

function start(mode) {
  state.mode = mode;
  state.questions = state.t.questions.filter((question) => mode === "deep" || question.quick);
  state.index = 0;
  state.answers = [];
  state.historySaved = false;
  state.viewedResult = null;
  saveState();
  renderQuestion();
  showScreen("quiz");
}

function getSavedRun() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function updateResumeButton() {
  const saved = getSavedRun();
  const canResume = saved?.mode && Array.isArray(saved.answers) && saved.answers.length > 0 && !saved.completed;
  $("#resumeButton").hidden = !canResume;
}

function isAnswerComplete(question, answer) {
  if (!question || !answer) return false;
  if (answer.type === "skip") return true;
  if (question.type === "scale") return Number.isFinite(answer.value);
  if (question.type === "choice" || question.type === "scenario") return Boolean(answer.id);
  if (question.type === "rank") return (answer.order || []).length >= (question.options || []).length;
  if (question.type === "mostLeast") return Boolean(answer.most && answer.least);
  return false;
}

function firstIncompleteQuestionIndex(questions, answers, startIndex = 0) {
  const safeStart = Math.max(0, Math.min(startIndex, questions.length - 1));
  for (let index = safeStart; index < questions.length; index += 1) {
    if (!isAnswerComplete(questions[index], answers[index])) return index;
  }
  for (let index = 0; index < safeStart; index += 1) {
    if (!isAnswerComplete(questions[index], answers[index])) return index;
  }
  return questions.length - 1;
}

function previousAnsweredQuestionIndex(fromIndex) {
  for (let index = fromIndex - 1; index >= 0; index -= 1) {
    if (isAnswerComplete(state.questions[index], state.answers[index])) return index;
  }
  return -1;
}

function resumeSavedRun() {
  const saved = getSavedRun();
  if (!saved?.mode || saved.completed) return;
  state.mode = saved.mode;
  state.questions = state.t.questions.filter((question) => state.mode === "deep" || question.quick);
  state.answers = saved.answers || [];
  state.index = firstIncompleteQuestionIndex(state.questions, state.answers, saved.index || 0);
  state.historySaved = false;
  state.viewedResult = null;
  renderQuestion();
  showScreen("quiz");
}

function renderQuestion() {
  const question = state.questions[state.index];
  $("#questionTheme").textContent = question.section;
  $("#questionCount").textContent = `${state.index + 1} / ${state.questions.length}`;
  $("#activeMode").textContent = get(`mode.${state.mode}.title`);
  $("#questionText").textContent = question.text;
  $("#questionNote").textContent = question.note;
  $("#progressBar").style.width = `${(state.index / state.questions.length) * 100}%`;
  $("#backButton").disabled = previousAnsweredQuestionIndex(state.index) < 0;

  const existing = document.querySelector(".answer-area");
  if (existing) existing.remove();
  const area = document.createElement("div");
  area.className = `answer-area answer-${question.type}`;
  $(".quiz-card").insertBefore(area, $(".quiz-footer"));

  if (question.type === "scale") renderScale(area, question);
  if (question.type === "choice" || question.type === "scenario") renderChoice(area, question);
  if (question.type === "rank") renderRank(area, question);
  if (question.type === "mostLeast") renderMostLeast(area, question);
}

function renderScale(area, question) {
  const labels = get("scale");
  [-2, -1, 0, 1, 2].forEach((value, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.value = value;
    button.textContent = [labels.strongNo, labels.no, labels.neutral, labels.yes, labels.strongYes][index];
    button.classList.toggle("selected", state.answers[state.index]?.value === value);
    button.addEventListener("click", () => submitAnswer({ type: "scale", value }));
    area.appendChild(button);
  });
}

function renderChoice(area, question) {
  question.options.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option-card";
    button.textContent = option.label;
    button.classList.toggle("selected", state.answers[state.index]?.id === option.id);
    button.addEventListener("click", () => submitAnswer({ type: question.type, id: option.id }));
    area.appendChild(button);
  });
}

function renderRank(area, question) {
  const intro = document.createElement("p");
  intro.className = "microcopy";
  intro.textContent = get("rank.help");
  area.appendChild(intro);

  const selected = state.answers[state.index]?.order || [];
  question.options.forEach((option) => {
    const button = document.createElement("button");
    const position = selected.indexOf(option.id);
    button.type = "button";
    button.className = "rank-card";
    button.innerHTML = `<span>${position >= 0 ? position + 1 : ""}</span><b>${option.label}</b>`;
    button.classList.toggle("selected", position >= 0);
    button.addEventListener("click", () => {
      const current = state.answers[state.index]?.order ? [...state.answers[state.index].order] : [];
      const existing = current.indexOf(option.id);
      if (existing >= 0) current.splice(existing, 1);
      else current.push(option.id);
      state.answers[state.index] = { type: "rank", order: current.slice(0, question.options.length) };
      saveState();
      renderQuestion();
      if (current.length === question.options.length) setTimeout(next, 180);
    });
    area.appendChild(button);
  });
}

function renderMostLeast(area, question) {
  const answer = state.answers[state.index] || { type: "mostLeast" };
  const columns = document.createElement("div");
  columns.className = "ml-columns";
  ["most", "least"].forEach((kind) => {
    const column = document.createElement("div");
    column.className = "ml-column";
    column.innerHTML = `<h3>${get(`mostLeast.${kind}`)}</h3>`;
    question.options.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option.label;
      button.disabled = kind === "most" ? answer.least === option.id : answer.most === option.id;
      button.classList.toggle("selected", answer[kind] === option.id);
      button.addEventListener("click", () => {
        state.answers[state.index] = { ...answer, type: "mostLeast", [kind]: option.id };
        saveState();
        renderQuestion();
        const updated = state.answers[state.index];
        if (updated.most && updated.least) setTimeout(next, 180);
      });
      column.appendChild(button);
    });
    columns.appendChild(column);
  });
  area.appendChild(columns);
}

function submitAnswer(answer) {
  state.answers[state.index] = answer;
  saveState();
  setTimeout(next, 140);
}

function next() {
  if (state.index < state.questions.length - 1) {
    state.index += 1;
    saveState();
    renderQuestion();
    return;
  }
  renderResults();
  showScreen("results");
}

function back() {
  const previousIndex = previousAnsweredQuestionIndex(state.index);
  if (previousIndex >= 0) {
    state.index = previousIndex;
    saveState();
    renderQuestion();
  }
}

function skip() {
  state.answers[state.index] = { type: "skip" };
  saveState();
  next();
}

function contributionFor(question, answer) {
  const traits = {};
  const flags = {};
  if (!answer || answer.type === "skip") {
    flags.evasive = 1;
    return { traits, flags };
  }

  if (question.type === "scale") {
    addVector(traits, question.vector, answer.value);
    if (answer.value > 0) addVector(flags, question.flags, answer.value / 2);
    if (Math.abs(answer.value) === 2) flags.extreme = 0.35;
    if (answer.value === 0) flags.evasive = 0.35;
  }

  if (question.type === "choice" || question.type === "scenario") {
    const option = question.options.find((item) => item.id === answer.id);
    addVector(traits, option?.vector);
    addVector(flags, option?.flags);
  }

  if (question.type === "rank") {
    const order = answer.order || [];
    order.forEach((id, index) => {
      const option = question.options.find((item) => item.id === id);
      const multiplier = [1.25, 0.65, -0.35, -0.9][index] ?? 0;
      addVector(traits, option?.vector, multiplier);
      addVector(flags, option?.flags, Math.max(multiplier, 0));
    });
    if (order.length < question.options.length) flags.evasive = 0.75;
  }

  if (question.type === "mostLeast") {
    const most = question.options.find((item) => item.id === answer.most);
    const least = question.options.find((item) => item.id === answer.least);
    addVector(traits, most?.vector, 1.25);
    addVector(flags, most?.flags, 1.25);
    addVector(traits, least?.vector, -0.75);
    addVector(flags, least?.flags, -0.25);
  }

  return { traits, flags };
}

function calculateResults() {
  const traitTotals = Object.fromEntries(TRAITS.map((trait) => [trait, 0]));
  const traitCapacity = Object.fromEntries(TRAITS.map((trait) => [trait, 0]));
  const flagTotals = Object.fromEntries(FLAGS.map((flag) => [flag, 0]));

  state.questions.forEach((question, index) => {
    const { traits, flags } = contributionFor(question, state.answers[index]);
    addVector(traitTotals, traits);
    addVector(flagTotals, flags);

    const optionVectors = question.type === "scale" ? [question.vector] : (question.options || []).map((option) => option.vector || {});
    optionVectors.forEach((vector) => {
      Object.entries(vector || {}).forEach(([trait, value]) => {
        traitCapacity[trait] += Math.abs(value);
      });
    });
  });

  const scores = Object.fromEntries(TRAITS.map((trait) => {
    const capacity = Math.max(traitCapacity[trait] * 0.62, 1);
    const normalized = Math.max(-1, Math.min(1, traitTotals[trait] / capacity));
    return [trait, Math.round(((normalized + 1) / 2) * 100)];
  }));

  const contradictions = state.t.contradictions.reduce((count, pair) => {
    const a = scores[pair.a] >= pair.aMin;
    const b = scores[pair.b] >= pair.bMin;
    const c = pair.c ? scores[pair.c] >= pair.cMin : true;
    return count + (a && b && c ? 1 : 0);
  }, 0);
  flagTotals.contradiction += contradictions * 2;

  const answered = state.answers.filter(Boolean).length || 1;
  const flags = Object.fromEntries(FLAGS.map((flag) => [flag, Math.max(0, Math.round((flagTotals[flag] / answered) * 100))]));
  return { scores, flags };
}

function chooseProfile(scores) {
  return [...state.t.profiles].map((profile, profileIndex) => {
    const distance = Object.entries(profile.target).reduce((sum, [trait, target]) => sum + Math.abs((scores[trait] ?? 50) - target), 0);
    return { ...profile, profileIndex, distance };
  }).sort((a, b) => a.distance - b.distance)[0];
}

function flagTextFor(flags = {}) {
  const flag = Object.entries(flags).sort((a, b) => b[1] - a[1])[0];
  return flag && flag[1] >= 8 ? get(`flags.${flag[0]}`) : get("flags.clean");
}

function displayResultFor(snapshot) {
  const scores = snapshot?.scores || {};
  const hasStoredProfileIndex = Number.isInteger(snapshot?.profileIndex) && state.t.profiles[snapshot.profileIndex];
  const profile = hasStoredProfileIndex
    ? { ...state.t.profiles[snapshot.profileIndex], profileIndex: snapshot.profileIndex }
    : chooseProfile(scores);
  return {
    scores,
    profile,
    flagText: snapshot?.flags ? flagTextFor(snapshot.flags) : (snapshot?.flagText || get("flags.clean"))
  };
}

function buildResultSnapshot(existingTimestamp = Date.now()) {
  const { scores, flags } = calculateResults();
  const profile = chooseProfile(scores);
  return {
    id: `${existingTimestamp}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: existingTimestamp,
    lang: state.lang,
    mode: state.mode,
    answers: structuredClone(state.answers),
    scores,
    flags,
    profileIndex: profile.profileIndex,
    profile,
    flagText: flagTextFor(flags)
  };
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveHistoryItem(result) {
  const history = getHistory();
  const fingerprint = JSON.stringify({ mode: result.mode, answers: result.answers });
  const withoutDuplicate = history.filter((item) => JSON.stringify({ mode: item.mode, answers: item.answers }) !== fingerprint);
  withoutDuplicate.unshift(result);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(withoutDuplicate.slice(0, 30)));
}

function deleteHistoryItem(id) {
  const history = getHistory().filter((item) => item.id !== id);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  renderHistory();
}

function renderResults(result = null, persistHistory = true) {
  const isArchivedView = Boolean(result);
  const snapshot = result || buildResultSnapshot();
  const { scores, profile, flagText } = displayResultFor(snapshot);
  state.viewedResult = snapshot;

  $("#resultTitle").textContent = profile.title;
  $("#resultSubtitle").textContent = profile.subtitle;
  $("#resultVerdict").textContent = `${profile.verdict} ${flagText}`;
  $("#resultBlindspot").textContent = profile.blindspot;
  $("#resultModeLabel").textContent = get(`mode.${snapshot.mode}.title`);
  $("#resultDate").textContent = new Intl.DateTimeFormat(state.lang === "de" ? "de-DE" : "en-US").format(new Date(snapshot.timestamp));

  ["ego", "empathy", "control", "avoidance", "volatility", "discipline"].forEach((trait) => {
    const row = $(`.trait-row[data-trait="${trait}"]`);
    row.style.setProperty("--score", `${scores[trait]}%`);
    row.querySelector("i").textContent = `${scores[trait]}%`;
  });

  if (persistHistory && !state.historySaved) {
    saveHistoryItem(snapshot);
    state.historySaved = true;
  }

  if (!isArchivedView) saveState(true);
  else updateResumeButton();
}

function saveState(completed = false) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    lang: state.lang,
    mode: state.mode,
    index: state.index,
    answers: state.answers,
    completed
  }));
}

function reset() {
  localStorage.removeItem(STORAGE_KEY);
  state.mode = null;
  state.questions = [];
  state.index = 0;
  state.answers = [];
  state.historySaved = false;
  state.viewedResult = null;
  showScreen("intro");
}

function goHome() {
  showScreen("intro");
}

function toggleHistory(open = !$("#historyDrawer").classList.contains("open")) {
  $("#historyDrawer").classList.toggle("open", open);
  $("#historyDrawer").setAttribute("aria-hidden", open ? "false" : "true");
  if (open) renderHistory();
}

function formatResultDate(timestamp) {
  return new Intl.DateTimeFormat(state.lang === "de" ? "de-DE" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(timestamp));
}

function renderHistory() {
  const list = $("#historyList");
  const history = getHistory();
  list.innerHTML = "";

  if (!history.length) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = get("history.empty");
    list.appendChild(empty);
    return;
  }

  history.forEach((item) => {
    const { profile } = displayResultFor(item);
    const node = document.createElement("article");
    node.className = "history-item";
    node.innerHTML = `
      <div>
        <h3>${profile.title}</h3>
        <p>${get(`mode.${item.mode}.title`)} · ${formatResultDate(item.timestamp)}</p>
      </div>
      <div class="history-actions">
        <button type="button" data-action="view">${get("actions.view")}</button>
        <button type="button" data-action="save">${get("actions.savePng")}</button>
        <button type="button" data-action="share">${get("actions.sharePng")}</button>
        <button type="button" data-action="delete">${get("actions.delete")}</button>
      </div>
    `;
    node.querySelector('[data-action="view"]').addEventListener("click", () => {
      state.mode = item.mode;
      state.questions = state.t.questions.filter((question) => state.mode === "deep" || question.quick);
      state.index = 0;
      state.answers = item.answers || [];
      state.viewedResult = item;
      renderResults(item, false);
      showScreen("results");
      toggleHistory(false);
    });
    node.querySelector('[data-action="save"]').addEventListener("click", () => savePng(item));
    node.querySelector('[data-action="share"]').addEventListener("click", () => sharePng(item));
    node.querySelector('[data-action="delete"]').addEventListener("click", () => deleteHistoryItem(item.id));
    list.appendChild(node);
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 6) {
  const words = text.split(" ");
  let line = "";
  let lines = 0;
  for (const word of words) {
    const testLine = `${line}${word} `;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line.trim(), x, y);
      line = `${word} `;
      y += lineHeight;
      lines += 1;
      if (lines >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line.trim(), x, y);
}

function textLines(ctx, text, maxWidth, maxLines = 6) {
  const words = String(text).split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const testLine = `${line}${word} `;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lines.push(line.trim());
      line = `${word} `;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line && lines.length < maxLines) lines.push(line.trim());
  return lines;
}

function fitFont(ctx, text, maxWidth, startPx, minPx, weight = 900) {
  let size = startPx;
  while (size > minPx) {
    ctx.font = `${weight} ${size}px Inter, Arial`;
    if (textLines(ctx, text, maxWidth, 3).every((line) => ctx.measureText(line).width <= maxWidth)) break;
    size -= 4;
  }
  return size;
}

async function makePngBlob(result = state.viewedResult) {
  const canvas = $("#exportCanvas");
  const ctx = canvas.getContext("2d");
  const snapshot = result || buildResultSnapshot();
  const { scores, profile, flagText } = displayResultFor(snapshot);
  const width = canvas.width;
  const height = canvas.height;

  ctx.fillStyle = "#f7f4ef";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(21,19,17,0.08)";
  for (let x = 0; x < width; x += 70) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
  for (let y = 0; y < height; y += 70) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }

  ctx.fillStyle = "#151311";
  ctx.fillRect(92, 92, width - 184, 462);
  ctx.fillStyle = "#b43123";
  ctx.fillRect(92, 92, 18, 462);
  ctx.fillStyle = "#fffaf3";
  const titleSize = fitFont(ctx, profile.title, width - 300, 96, 48, 900);
  ctx.font = `900 ${titleSize}px Inter, Arial`;
  textLines(ctx, profile.title, width - 300, 3).forEach((line, index) => {
    ctx.fillText(line, 140, 204 + index * (titleSize * 0.98));
  });
  ctx.font = "600 34px Inter, Arial";
  ctx.fillStyle = "rgba(255,250,243,0.72)";
  wrapText(ctx, profile.subtitle, 140, 452, width - 280, 44, 2);

  ctx.fillStyle = "#151311";
  ctx.font = "900 36px Inter, Arial";
  ctx.fillText(get("results.verdict"), 112, 656);
  ctx.font = "500 29px Inter, Arial";
  ctx.fillStyle = "#5f5850";
  wrapText(ctx, `${profile.verdict} ${flagText}`, 112, 714, width - 224, 43, 7);

  let y = 1068;
  ["ego", "empathy", "control", "avoidance", "volatility", "discipline"].forEach((trait) => {
    ctx.fillStyle = "#151311";
    ctx.font = "800 30px Inter, Arial";
    ctx.fillText(get(`traits.${trait}`), 112, y);
    ctx.fillStyle = "#ece3d7";
    ctx.fillRect(370, y - 24, 760, 22);
    ctx.fillStyle = "#b43123";
    ctx.fillRect(370, y - 24, Math.round(760 * scores[trait] / 100), 22);
    ctx.fillStyle = "#5f5850";
    ctx.font = "800 28px Inter, Arial";
    ctx.fillText(`${scores[trait]}%`, 1160, y);
    y += 82;
  });

  ctx.fillStyle = "#151311";
  ctx.font = "900 44px Inter, Arial";
  ctx.fillText(get("app.name"), 112, height - 130);
  ctx.font = "600 26px Inter, Arial";
  ctx.fillStyle = "#746f68";
  ctx.fillText(`${get(`mode.${snapshot.mode}.title`)} · ${new Date(snapshot.timestamp).toLocaleDateString(state.lang === "de" ? "de-DE" : "en-US")}`, 112, height - 84);
  ctx.textAlign = "right";
  ctx.font = "800 24px Inter, Arial";
  ctx.fillText(APP_URL, width - 112, height - 84);
  ctx.textAlign = "left";

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png", 1));
}

async function savePng(result = state.viewedResult) {
  const snapshot = result || state.viewedResult || buildResultSnapshot();
  const blob = await makePngBlob(snapshot);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `the-truth-${snapshot.mode}-result.png`;
  link.click();
  URL.revokeObjectURL(url);
}

async function sharePng(result = state.viewedResult) {
  const snapshot = result || state.viewedResult || buildResultSnapshot();
  const blob = await makePngBlob(snapshot);
  const file = new File([blob], `the-truth-${snapshot.mode}-result.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: get("app.name"), text: displayResultFor(snapshot).profile.title });
    return;
  }
  if (navigator.clipboard?.write && window.ClipboardItem) {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    alert(get("history.copied"));
    return;
  }
  alert(get("history.shareUnavailable"));
}

async function init() {
  await loadLanguage(state.lang);
  $$("[data-lang]").forEach((button) => button.addEventListener("click", () => loadLanguage(button.dataset.lang)));
  $$(".mode-card").forEach((button) => button.addEventListener("click", () => start(button.dataset.mode)));
  $("#backButton").addEventListener("click", back);
  $("#skipButton").addEventListener("click", skip);
  $("#restartButton").addEventListener("click", reset);
  $("#retakeButton").addEventListener("click", reset);
  $("#homeButton").addEventListener("click", goHome);
  $("#resumeButton").addEventListener("click", resumeSavedRun);
  $("#historyButton").addEventListener("click", () => toggleHistory(true));
  $("#historyCloseButton").addEventListener("click", () => toggleHistory(false));
  $("#historyBackdrop").addEventListener("click", () => toggleHistory(false));
  $("#savePngButton").addEventListener("click", () => savePng());
  $("#sharePngButton").addEventListener("click", () => sharePng());
  updateResumeButton();
}

init();
