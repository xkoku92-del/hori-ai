const models = [
  { id: 'apex', name: 'Hori Apex', tag: 'FLAGSHIP', glyph: '✳', short: 'Apex', desc: 'For the hardest, most layered work', state: 'provider model needed' },
  { id: 'reason', name: 'Hori Think', tag: 'REASONING', glyph: '◉', short: 'Think', desc: 'Careful steps for complex questions', state: 'provider model needed' },
  { id: 'create', name: 'Hori Create', tag: 'CREATIVE', glyph: '✎', short: 'Create', desc: 'Writing, ideas and expression', state: 'provider model needed' },
  { id: 'vision', name: 'Hori Vision', tag: 'VISION', glyph: '◌', short: 'Vision', desc: 'Image understanding when connected', state: 'provider model needed' },
  { id: 'web', name: 'Hori Scout', tag: 'WEB SEARCH', glyph: '⌕', short: 'Scout', desc: 'Look up current information online', state: 'provider model needed' },
  { id: 'local', name: 'Hori Local', tag: 'ON YOUR DEVICE', glyph: '⌂', short: 'Local', desc: 'Private local model through Ollama', state: 'Ollama connection' },
];
const defaultCredits = { limit: 10000, remaining: 8400, unlimitedDemo: false };
const $ = (id) => document.getElementById(id);
const welcome = $('welcome');
const messagesEl = $('messages');
const input = $('messageInput');
const menu = $('modelMenu');
let activeModel = 'apex';
let history = [];
let searchEnabled = false;
let imageMode = false;
let videoMode = false;
let autoMediaMode = '';
let busy = false;
let settingsTab = 'credits';
let credits = loadCredits();
let status = { live: false, local: false, webSearch: false, imageGeneration: false, videoGeneration: false, models: {} };

function loadCredits() {
  try { return { ...defaultCredits, ...JSON.parse(localStorage.getItem('hori.credits') || '{}') }; }
  catch { return { ...defaultCredits }; }
}
function saveCredits() { localStorage.setItem('hori.credits', JSON.stringify(credits)); renderCredits(); }
function currentModel() { return models.find((model) => model.id === activeModel) || models[0]; }
function renderCredits() {
  const remaining = Math.max(0, Number(credits.remaining) || 0);
  const limit = Math.max(1, Number(credits.limit) || defaultCredits.limit);
  const percent = credits.unlimitedDemo ? 100 : Math.min(100, remaining / limit * 100);
  $('creditBar').style.width = `${percent}%`;
  $('creditLabel').textContent = credits.unlimitedDemo ? 'Unlimited demo credits' : `${remaining.toLocaleString()} / ${limit.toLocaleString()}`;
}
function renderModelMenu() {
  menu.innerHTML = `<div class="menu-heading">CHOOSE A HORI MODEL</div>` + models.map((model) => `
    <button class="model-option ${model.id === activeModel ? 'chosen' : ''}" data-model="${model.id}">
      <span class="option-glyph">${model.glyph}</span><span class="option-copy"><b>${model.name}</b><small>${model.desc}</small></span><span class="option-tag">${model.tag}</span>
    </button>`).join('');
}
function setModel(id) {
  activeModel = models.some((item) => item.id === id) ? id : 'apex';
  const model = currentModel();
  $('selectedName').textContent = model.name;
  $('selectedGlyph').textContent = model.glyph;
  $('selectedPill').textContent = model.tag;
  $('composerModelGlyph').textContent = model.glyph;
  $('composerModelName').textContent = model.short;
  renderModelMenu();
}
function openModelMenu(force) {
  const shouldOpen = force ?? menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !shouldOpen);
  $('modelToggle').setAttribute('aria-expanded', String(shouldOpen));
}
function showToast(text) {
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => $('toast').classList.add('hidden'), 2800);
}
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function renderMarkdown(text) {
  const blocks = [];
  let html = escapeHtml(text).replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, language, code) => {
    const index = blocks.push(`<pre><code>${code}</code></pre>`) - 1;
    return `\u0000${index}\u0000`;
  });
  html = html
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1<em>$2</em>')
    .replace(/^(#{1,3})\s+(.+)$/gm, (_, marks, title) => `<strong class="message-heading">${title}</strong>`)
    .replace(/\n/g, '<br>')
    .replace(/\u0000(\d+)\u0000/g, (_, index) => blocks[Number(index)] || '');
  return html;
}
function appendMessage(role, text) {
  const row = document.createElement('article');
  row.className = `message-row ${role}`;
  const author = role === 'assistant' ? 'Hori' : 'You';
  const avatar = role === 'assistant' ? '✳' : 'H';
  row.innerHTML = `<div class="message-avatar">${avatar}</div><div><div class="message-author">${author}</div><div class="message-content">${renderMarkdown(text)}</div></div>`;
  messagesEl.appendChild(row);
  messagesEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
  return row.querySelector('.message-content');
}
function appendImageMessage(imageUrl, prompt) {
  const row = document.createElement('article');
  row.className = 'message-row assistant';
  row.innerHTML = `<div class="message-avatar">✳</div><div><div class="message-author">Hori</div><figure class="message-content generated-image"><img src="${escapeHtml(imageUrl)}" alt="Generated image: ${escapeHtml(prompt)}"><figcaption>Image created · ${escapeHtml(prompt)}</figcaption></figure></div>`;
  messagesEl.appendChild(row);
  messagesEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
function isImageRequest(prompt) {
  return /^(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?(?:make|create|generate|draw|design|paint|illustrate|render)\b[\s\S]{0,220}\b(?:image|picture|illustration|artwork|drawing|logo|poster|wallpaper|cover|icon)\b/i.test(prompt.trim());
}
function isVideoRequest(prompt) {
  return /^(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?(?:make|create|generate|render|animate|produce)\b[\s\S]{0,220}\b(?:video|clip|animation|movie|trailer)\b/i.test(prompt.trim());
}
function appendVideoMessage(url, prompt, filename) {
  const row = document.createElement('article');
  row.className = 'message-row assistant';
  row.innerHTML = `<div class="message-avatar">✳</div><div><div class="message-author">Hori Create · local motion video</div><figure class="message-content generated-video"><video controls playsinline preload="metadata" src="${escapeHtml(url)}"></video><figcaption>12-second Hori storyboard animation · ${escapeHtml(prompt)}</figcaption><a href="${escapeHtml(url)}" download="${escapeHtml(filename)}">Download video</a></figure></div>`;
  messagesEl.appendChild(row);
  messagesEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
function renderMotionVideo(cards) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('This browser does not support local video recording.');
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  const palette = [
    { bg: '#0b1119', mid: '#17302d', accent: '#a5e5d7' },
    { bg: '#11131d', mid: '#28304a', accent: '#c4ccff' },
    { bg: '#11161a', mid: '#25362f', accent: '#f0ce91' },
    { bg: '#0b1119', mid: '#1e3632', accent: '#b5efde' },
  ];
  const stream = canvas.captureStream(24);
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('This browser has no supported WebM encoder.');
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_000_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const finished = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    recorder.onerror = () => reject(new Error('The local video encoder failed.'));
  });
  const started = performance.now();
  const totalMs = 12_000;
  function draw(now) {
    const elapsed = Math.min(now - started, totalMs);
    const sceneIndex = Math.min(cards.length - 1, Math.floor(elapsed / 3000));
    const sceneTime = (elapsed % 3000) / 3000;
    const colors = palette[sceneIndex];
    const card = cards[sceneIndex];
    const fade = Math.min(1, sceneTime / 0.4, (1 - sceneTime) / 0.24);
    const pulse = (Math.sin(elapsed / 1600) + 1) / 2;
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, colors.bg);
    gradient.addColorStop(1, colors.mid);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const glow = ctx.createRadialGradient(640, 345, 20, 640, 345, 400);
    glow.addColorStop(0, `${colors.accent}18`);
    glow.addColorStop(1, `${colors.accent}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.globalAlpha = 0.4 + pulse * 0.22;
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(640, 365, 195 + pulse * 18, 68 + pulse * 8, -0.22 + sceneIndex * 0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(640, 365, 150 + pulse * 12, 49 + pulse * 6, 0.45 - sceneIndex * 0.1, 0, Math.PI * 2);
    ctx.stroke();
    for (let dot = 0; dot < 34; dot += 1) {
      const x = (dot * 173 + elapsed * (7 + dot % 5)) % canvas.width;
      const y = (dot * 97 + (dot % 3) * 47) % canvas.height;
      ctx.globalAlpha = 0.18 + ((dot * 13) % 70) / 100;
      ctx.fillStyle = dot % 4 === 0 ? '#f0ce91' : colors.accent;
      ctx.beginPath();
      ctx.arc(x, y, dot % 7 === 0 ? 2.2 : 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.max(0, fade);
    ctx.fillStyle = '#d6e8e4';
    ctx.font = '600 19px Segoe UI, sans-serif';
    ctx.fillText('H O R I   A I', 640, 255);
    const title = String(card.title || '').slice(0, 44);
    ctx.fillStyle = '#f4f6f7';
    ctx.font = '500 58px Georgia, serif';
    ctx.fillText(title, 640, 355 + Math.sin(sceneTime * Math.PI) * 7);
    ctx.fillStyle = '#b3c1c5';
    ctx.font = '400 22px Segoe UI, sans-serif';
    ctx.fillText(String(card.subtitle || '').slice(0, 78), 640, 410);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#96a6a8';
    ctx.font = '400 13px Segoe UI, sans-serif';
    ctx.fillText(`0${sceneIndex + 1}   /   04`, 640, 630);
    ctx.globalAlpha = 1;
    if (elapsed < totalMs) requestAnimationFrame(draw);
    else recorder.stop();
  }
  recorder.start(250);
  requestAnimationFrame(draw);
  return finished.finally(() => stream.getTracks().forEach((track) => track.stop()));
}
async function sendMessage(text = input.value) {
  const prompt = text.trim();
  if (!prompt || busy) return;
  const asksForImage = isImageRequest(prompt);
  const asksForVideo = isVideoRequest(prompt);
  if (asksForImage && !asksForVideo) {
    imageMode = true;
    videoMode = false;
    autoMediaMode = 'image';
    $('imageToggle').classList.add('on');
    $('videoToggle').classList.remove('on');
  } else if (asksForVideo && !asksForImage && status.localMotionVideo) {
    imageMode = false;
    videoMode = true;
    autoMediaMode = 'video';
    $('videoToggle').classList.add('on');
    $('imageToggle').classList.remove('on');
  }
  const requestedModel = videoMode || imageMode && !status.imageGeneration ? 'create' : searchEnabled && activeModel !== 'local' ? 'web' : activeModel;
  if (!imageMode && !status.models?.[requestedModel]) {
    showToast(status.local ? 'That Hori model is not installed yet. Run setup-local-models.ps1.' : 'No Hori model is connected. Run setup-local-models.ps1 to create your local models.');
    return;
  }
  if (!credits.unlimitedDemo && credits.remaining <= 0) { showToast('Preview credit limit reached. Open Owner settings to adjust it.'); return; }
  busy = true;
  welcome.classList.add('hidden');
  messagesEl.classList.remove('hidden');
  history.push({ role: 'user', content: prompt });
  appendMessage('user', prompt);
  input.value = '';
  input.style.height = 'auto';
  $('sendBtn').disabled = true;
  $('typingIndicator').classList.remove('hidden');
  $('chatScroll').scrollTop = $('chatScroll').scrollHeight;
  let answer = '';
  let assistantBubble = null;
  try {
    if (videoMode) {
      $('typingIndicator').querySelector('i').textContent = 'Hori Create is planning and rendering a local video';
      const storyboardResponse = await fetch('/api/video/storyboard', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) });
      const storyboard = await storyboardResponse.json();
      if (!storyboardResponse.ok) throw new Error(storyboard.error || 'Hori could not make a video storyboard.');
      const blob = await renderMotionVideo(storyboard.cards);
      const saveResponse = await fetch('/api/video/save', { method: 'POST', headers: { 'content-type': 'video/webm' }, body: blob });
      const saved = await saveResponse.json();
      if (!saveResponse.ok) throw new Error(saved.error || 'Could not save Hori’s video.');
      appendVideoMessage(saved.url, prompt, saved.filename);
      answer = `Created a 12-second local motion-graphics video with Hori Create. Hori wrote the title cards and the local renderer animated them. This is a stylized text-and-shape video, not generated live-action footage.`;
    } else if (imageMode) {
      if (!status.imageGeneration) {
        answer = 'I can’t create this image yet because Hori has no image-generation provider configured. Add an image provider API key to the server .env file, then restart Hori; provider usage may cost money.';
        assistantBubble = appendMessage('assistant', answer);
      } else {
        const response = await fetch('/api/image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'The image provider could not create an image.');
        if (!result.imageBase64) throw new Error('The image provider returned no image.');
        appendImageMessage(`data:image/png;base64,${result.imageBase64}`, prompt);
        answer = `Created an image: ${prompt}`;
      }
    } else {
    const response = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: requestedModel, messages: history }) });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || 'The selected model could not respond.');
    }
    if (response.headers.get('content-type')?.includes('application/x-ndjson') && response.body) {
      assistantBubble = appendMessage('assistant', '');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      const acceptEvent = (json) => {
        const event = JSON.parse(json);
        answer += event.message?.content || '';
        if (assistantBubble) assistantBubble.innerHTML = renderMarkdown(answer);
      };
      const drainEvents = () => {
        let depth = 0;
        let start = -1;
        let consumed = 0;
        let inString = false;
        let escaped = false;
        for (let index = 0; index < pending.length; index += 1) {
          const char = pending[index];
          if (start < 0) {
            if (/\s/.test(char)) continue;
            if (char !== '{') throw new Error('The model sent an invalid stream event.');
            start = index;
            depth = 1;
            continue;
          }
          if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
            continue;
          }
          if (char === '"') inString = true;
          else if (char === '{') depth += 1;
          else if (char === '}') {
            depth -= 1;
            if (depth === 0) {
              acceptEvent(pending.slice(start, index + 1));
              consumed = index + 1;
              start = -1;
            }
          }
        }
        if (consumed) pending = pending.slice(consumed);
      };
      while (true) {
        const { value, done } = await reader.read();
        pending += decoder.decode(value || new Uint8Array(), { stream: !done });
        drainEvents();
        if (done) break;
      }
      if (pending.trim()) throw new Error('The model ended with an incomplete response.');
      if (!answer) answer = 'I did not receive a response.';
      if (assistantBubble) assistantBubble.innerHTML = renderMarkdown(answer);
    } else {
      const result = await response.json();
      answer = result.text || 'I did not receive a response.';
      assistantBubble = appendMessage('assistant', answer);
    }
    }
  } catch (error) {
    answer = `Hori couldn't finish this request. ${String(error.message || 'Check the local model server and try again.')}`;
    if (assistantBubble) assistantBubble.innerHTML = renderMarkdown(answer);
    else assistantBubble = appendMessage('assistant', answer);
  }
  $('typingIndicator').classList.add('hidden');
  $('typingIndicator').querySelector('i').textContent = 'Hori is thinking';
  if (autoMediaMode === 'image') { imageMode = false; $('imageToggle').classList.remove('on'); input.placeholder = 'Ask anything, or start with an idea…'; }
  if (autoMediaMode === 'video') { videoMode = false; $('videoToggle').classList.remove('on'); input.placeholder = 'Ask anything, or start with an idea…'; }
  autoMediaMode = '';
  history.push({ role: 'assistant', content: answer });
  if (!credits.unlimitedDemo) { credits.remaining = Math.max(0, credits.remaining - 24); saveCredits(); }
  busy = false;
  $('sendBtn').disabled = false;
  input.focus();
}
function profileList() {
  return `<div class="profile-list">${models.map((model) => { const ready = Boolean(status.models?.[model.id]); const localReady = ready && !status.live; return `<div class="profile-line"><span class="option-glyph">${model.glyph}</span><span><b>${model.name}</b><small>${model.desc}</small></span><span class="profile-state ${ready ? 'connected' : ''}">${ready ? (localReady ? 'Local · ready' : 'Connected') : 'Model needed'}</span></div>`; }).join('')}</div>`;
}
function renderSettings() {
  const panel = $('settingsPanel');
  if (settingsTab === 'credits') {
    panel.innerHTML = `<div class="setting-title">Set the workspace allowance</div><div class="setting-copy">Choose the monthly preview credits you want available. This controls the prototype UI only; a real service must also enforce budgets on the server and pay model-provider charges.</div><div class="budget-box"><div class="budget-top"><span>Monthly preview credits</span><b id="budgetValue">${Number(credits.limit).toLocaleString()}</b></div><input class="budget-control" id="budgetControl" type="range" min="500" max="100000" step="500" value="${Math.min(100000, Math.max(500, credits.limit))}"><div class="budget-foot"><span>500</span><span>100,000</span></div><div class="limit-toggle-row"><span>Unlimited demo for your own preview<small>Does not create free provider usage.</small></span><button class="toggle-switch" id="unlimitedToggle" aria-pressed="${credits.unlimitedDemo}"><i></i></button></div></div><div class="settings-note">Live models have real usage costs. Set a hard server-side budget before inviting users or selling access.</div>`;
    $('budgetControl').addEventListener('input', (event) => {
      credits.limit = Number(event.target.value);
      credits.remaining = Math.min(credits.remaining, credits.limit);
      $('budgetValue').textContent = credits.limit.toLocaleString();
      saveCredits();
    });
    $('unlimitedToggle').addEventListener('click', () => { credits.unlimitedDemo = !credits.unlimitedDemo; saveCredits(); renderSettings(); });
  } else if (settingsTab === 'models') {
    panel.innerHTML = `<div class="setting-title">Six Hori model profiles</div><div class="setting-copy">These are Hori product modes. Connect eligible provider model IDs in the server environment to power the cloud profiles; Hori Local uses an Ollama model installed on your computer.</div>${profileList()}`;
  } else {
    panel.innerHTML = `<div class="about-brand"><span class="brand-mark"><i></i><b></b><em></em></span> hori<span class="brand-ai">.ai</span></div><div class="about-copy"><b>Hori AI is an independent product concept.</b> This preview has no trained Hori foundation model, user accounts, payment processor, or live provider key. The server keeps API keys out of browser code. Before public launch, add sign-in, a database-backed credit ledger, billing, provider agreements, privacy terms, abuse protection, and deployment. Hori is designed to feel calm and capable; it cannot promise perfect answers or unlimited real-world compute.</div>`;
  }
}
function openSettings(tab = 'credits') {
  settingsTab = tab;
  document.querySelectorAll('.settings-tab').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  renderSettings();
  $('modalBackdrop').classList.remove('hidden');
}
function closeSettings() { $('modalBackdrop').classList.add('hidden'); }
async function checkStatus() {
  try {
    const response = await fetch('/api/status');
    status = await response.json();
    if (status.live) { $('statusText').textContent = 'Provider connected'; $('statusText').previousElementSibling.style.background = '#8ed6c4'; }
    else if (status.local) { $('statusText').textContent = status.localMotionVideo ? 'Local models · video ready' : 'Local models ready'; $('statusText').previousElementSibling.style.background = '#8ed6c4'; }
    else $('statusText').textContent = 'No model connected';
  } catch { status = { live: false, local: false, webSearch: false, imageGeneration: false, localImage: false, videoGeneration: false, localMotionVideo: false, models: {} }; $('statusText').textContent = 'No model connected'; }
}
function resetChat() { history = []; messagesEl.innerHTML = ''; messagesEl.classList.add('hidden'); welcome.classList.remove('hidden'); openModelMenu(false); input.focus(); }

renderCredits();
renderModelMenu();
setModel(activeModel);
checkStatus();
$('modelToggle').addEventListener('click', () => openModelMenu());
menu.addEventListener('click', (event) => { const button = event.target.closest('[data-model]'); if (button) { setModel(button.dataset.model); openModelMenu(false); } });
document.addEventListener('click', (event) => { if (!event.target.closest('.model-wrap')) openModelMenu(false); });
$('sendBtn').addEventListener('click', () => sendMessage());
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; });
input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); } });
document.querySelectorAll('[data-prompt]').forEach((button) => button.addEventListener('click', () => sendMessage(button.dataset.prompt)));
$('newChat').addEventListener('click', resetChat);
$('webToggle').addEventListener('click', () => {
  if (!status.webSearch) { showToast('Live web search is not connected. Add a web-enabled provider in the server .env file.'); return; }
  searchEnabled = !searchEnabled;
  $('webToggle').classList.toggle('on', searchEnabled);
  showToast(searchEnabled ? 'Live web search is on. Provider usage may incur charges.' : 'Web search mode is off.');
});
$('imageToggle').addEventListener('click', () => {
  if (!status.imageGeneration) { showToast('Image creation is not connected. Add an image provider API key to the server .env file; usage may cost money.'); return; }
  imageMode = !imageMode;
  if (imageMode) { videoMode = false; $('videoToggle').classList.remove('on'); }
  $('imageToggle').classList.toggle('on', imageMode);
  input.placeholder = imageMode ? 'Describe the image you want…' : 'Ask anything, or start with an idea…';
  showToast(imageMode ? 'Image mode is on. Hori will use the configured image provider.' : 'Image mode is off.');
});
$('videoToggle').addEventListener('click', () => {
  if (!status.localMotionVideo) { showToast('Local video needs the Hori Create model and a browser with WebM recording support.'); return; }
  videoMode = !videoMode;
  if (videoMode) { imageMode = false; $('imageToggle').classList.remove('on'); }
  $('videoToggle').classList.toggle('on', videoMode);
  input.placeholder = videoMode ? 'Describe a short video for Hori to storyboard…' : 'Ask anything, or start with an idea…';
  showToast(videoMode ? 'Local video mode is on. Hori writes the cards; this app renders a short motion graphic.' : 'Local video mode is off.');
});
$('attachBtn').addEventListener('click', () => showToast('File and image uploads are not connected in this preview.'));
$('settingsBtn').addEventListener('click', () => openSettings('credits'));
$('manageCredits').addEventListener('click', () => openSettings('credits'));
$('ownerTop').addEventListener('click', () => openSettings('credits'));
$('aboutBtn').addEventListener('click', () => openSettings('about'));
$('closeModal').addEventListener('click', closeSettings);
$('doneBtn').addEventListener('click', closeSettings);
$('modalBackdrop').addEventListener('click', (event) => { if (event.target === $('modalBackdrop')) closeSettings(); });
document.querySelectorAll('.settings-tab').forEach((button) => button.addEventListener('click', () => { settingsTab = button.dataset.tab; document.querySelectorAll('.settings-tab').forEach((tab) => tab.classList.toggle('active', tab === button)); renderSettings(); }));
$('openSidebar').addEventListener('click', () => $('sidebar').classList.add('open'));
$('closeSidebar').addEventListener('click', () => $('sidebar').classList.remove('open'));
document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => { document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item === button)); $('sidebar').classList.remove('open'); if (button.dataset.view === 'chat') resetChat(); else if (button.dataset.view === 'models') openSettings('models'); else openSettings('about'); }));
document.addEventListener('keydown', (event) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); resetChat(); } if (event.key === 'Escape') { closeSettings(); openModelMenu(false); $('sidebar').classList.remove('open'); } });
