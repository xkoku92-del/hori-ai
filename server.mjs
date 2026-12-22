import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
try {
  const envText = await fs.readFile(path.join(root, '.env'), 'utf8');
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {}
const host = process.env.HORI_HOST || '127.0.0.1';
const port = Number(process.env.HORI_PORT || 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm', '.ico': 'image/x-icon' };

const slots = {
  apex: process.env.HORI_MODEL_APEX,
  reason: process.env.HORI_MODEL_REASON,
  create: process.env.HORI_MODEL_CREATE,
  vision: process.env.HORI_MODEL_VISION,
  web: process.env.HORI_MODEL_WEB,
};
const ollamaSlots = {
  apex: process.env.HORI_OLLAMA_APEX || 'hori-apex',
  reason: process.env.HORI_OLLAMA_REASON || 'hori-think',
  create: process.env.HORI_OLLAMA_CREATE || 'hori-create',
  vision: process.env.HORI_OLLAMA_VISION || 'hori-vision',
  web: process.env.HORI_OLLAMA_WEB || 'hori-scout',
  local: process.env.HORI_OLLAMA_LOCAL || 'hori-local',
};

async function ollamaModels() {
  const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  try {
    const response = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload.models) ? payload.models.map((model) => model.name) : [];
  } catch { return []; }
}

function modelIsInstalled(installed, modelName) {
  return installed.some((name) => name === modelName || name === `${modelName}:latest`);
}

async function streamOllama(model, messages, res) {
  const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const options = { num_predict: model === ollamaSlots.apex ? 256 : 384, num_ctx: 4096 };
  const response = await fetch(`${base}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, think: false, options }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || 'The local Hori model did not respond.');
  }
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-content-type-options': 'nosniff', 'x-accel-buffering': 'no' });
  for await (const chunk of response.body) {
    if (res.destroyed) break;
    res.write(chunk);
  }
  res.end();
}

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(typeof data === 'string' ? data : JSON.stringify(data));
}

async function bodyJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('Request is too large.');
  }
  return JSON.parse(raw || '{}');
}

async function bodyBuffer(req, limit = 25_000_000) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new Error('Video is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function sanitizeMessages(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(-24).flatMap((message) => {
    if (!message || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string') return [];
    return [{ role: message.role, content: message.content.slice(0, 12000) }];
  });
}

async function apiChat(req, res) {
  let data;
  try { data = await bodyJson(req); } catch { return send(res, 400, { error: 'Invalid request body.' }); }
  const messages = sanitizeMessages(data.messages);
  const slot = Object.hasOwn(slots, data.model) ? data.model : 'apex';
  if (!messages.some((m) => m.role === 'user')) return send(res, 400, { error: 'Add a message first.' });

  const useCloud = slot !== 'local' && Boolean(process.env.OPENAI_API_KEY && slots[slot]);
  const webAccess = useCloud && slot === 'web'
    ? 'A live web_search tool is available for current web research. You have no file-system, account, device-control, or other external access.'
    : 'You have no live web, file-system, account, or device-control access.';
  const fileAccess = 'This app does not have file upload connected, so ask the user to paste relevant text or connect a file provider; never request passwords or broad screen-sharing access.';
  const imageAccess = process.env.OPENAI_API_KEY
    ? 'Image generation is available only through the configured image provider when the user requests it; do not claim an image exists until generation succeeds.'
    : 'Image generation is not connected in this app. If asked to create an image, explain that the owner must configure an image provider in the server .env file, and that provider usage may cost money. Never claim an image exists before generation succeeds.';
  const videoAccess = 'The app provides a local Video mode: Hori Create writes four title cards and a browser renderer makes a 12-second text-and-shape motion graphic. It does not synthesize footage or audio. No external video-generation provider is connected.';
  const instructions = `You are Hori AI. Be useful and concise. ${webAccess} ${fileAccess} ${imageAccess} ${videoAccess} Mention a missing capability only when it is relevant to the user's request. Ask before consequential changes.`;
  if (!useCloud) {
    try {
      await streamOllama(ollamaSlots[slot], [{ role: 'system', content: instructions }, ...messages], res);
      return;
    } catch (error) {
      if (res.headersSent) { res.end(); return; }
      return send(res, 503, { error: `Hori ${slot} is not ready. Run setup-local-models.ps1 to install the Hori models. ${error.message}` });
    }
  }

  const model = slots[slot];

  const endpoint = process.env.HORI_API_BASE || 'https://api.openai.com/v1/responses';
  const request = { model, input: messages, instructions, store: false };
  if (slot === 'web') request.tools = [{ type: 'web_search' }];
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify(request),
    });
    const payload = await upstream.json();
    if (!upstream.ok) return send(res, 502, { error: payload.error?.message || 'The model provider returned an error.' });
    const text = payload.output_text || (payload.output || []).flatMap((item) => item.content || []).filter((item) => item.type === 'output_text').map((item) => item.text).join('\n');
    return send(res, 200, { text: text || 'The provider returned an empty answer.', provider: 'cloud' });
  } catch {
    return send(res, 502, { error: 'Could not reach the model provider. Check the server connection and provider settings.' });
  }
}

async function apiImage(req, res) {
  let data;
  try { data = await bodyJson(req); } catch { return send(res, 400, { error: 'Invalid image request.' }); }
  const prompt = typeof data.prompt === 'string' ? data.prompt.trim().slice(0, 4000) : '';
  if (!prompt) return send(res, 400, { error: 'Describe the image you want first.' });
  if (!process.env.OPENAI_API_KEY) return send(res, 503, { error: 'Image generation is not connected. Add an API key to the server .env file; provider usage may incur charges.' });
  const endpoint = process.env.HORI_IMAGE_API_BASE || 'https://api.openai.com/v1/images/generations';
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: process.env.HORI_IMAGE_MODEL || 'gpt-image-2.6-flare', prompt, n: 1, size: '1024x1024', quality: 'low' }),
    });
    const payload = await upstream.json();
    if (!upstream.ok) return send(res, 502, { error: payload.error?.message || 'The image provider could not create an image.' });
    const imageBase64 = payload.data?.[0]?.b64_json;
    if (!imageBase64) return send(res, 502, { error: 'The image provider returned no image data.' });
    return send(res, 200, { imageBase64, format: 'png', model: process.env.HORI_IMAGE_MODEL || 'gpt-image-2.6-flare' });
  } catch {
    return send(res, 502, { error: 'Could not reach the image provider. Check the server connection and model settings.' });
  }
}

function promptFallbackCards(prompt) {
  const concept = prompt.replace(/\s+/g, ' ').trim().slice(0, 76) || 'A new idea';
  const title = concept.length <= 38 ? concept : `${concept.slice(0, 35).trimEnd()}…`;
  return [
    { title, subtitle: concept },
    { title: 'Find the focus', subtitle: 'Bring the main idea into view.' },
    { title: 'Shape the details', subtitle: 'Give the story a clear visual rhythm.' },
    { title: 'Made with Hori', subtitle: 'A local motion-graphics preview.' },
  ];
}

async function apiVideoStoryboard(req, res) {
  let data;
  try { data = await bodyJson(req); } catch { return send(res, 400, { error: 'Invalid video prompt.' }); }
  const prompt = typeof data.prompt === 'string' ? data.prompt.trim().slice(0, 1000) : '';
  if (!prompt) return send(res, 400, { error: 'Describe the video first.' });
  const fallback = promptFallbackCards(prompt);
  const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  try {
    const upstream = await fetch(`${base}/api/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({ model: ollamaSlots.create, stream: false, think: false, options: { num_predict: 180, num_ctx: 2048, temperature: 0.7 }, messages: [
        { role: 'system', content: 'Write four short original title cards for a 12-second motion-graphics video based on the user idea. Output exactly four lines in this format: TITLE|SUBTITLE. No markdown, numbering, or extra text. Keep each title under 38 characters and each subtitle under 75 characters.' },
        { role: 'user', content: prompt },
      ] }),
    });
    const payload = await upstream.json().catch(() => ({}));
    const lines = upstream.ok ? String(payload.message?.content || '').split(/\r?\n/).map((line) => line.trim().replace(/^[-*\d.\s]+/, '')).filter((line) => line.includes('|')).slice(0, 4) : [];
    const generated = lines.map((line) => {
      const [title, ...subtitle] = line.split('|');
      return { title: title.trim().slice(0, 80), subtitle: subtitle.join('|').trim().slice(0, 140) };
    }).filter((card) => card.title && card.subtitle);
    const cards = Array.from({ length: 4 }, (_, index) => generated[index] || fallback[index]);
    return send(res, 200, { cards, model: generated.length === 4 ? ollamaSlots.create : 'Hori prompt fallback', durationSeconds: 12, renderer: 'Hori local motion graphics' });
  } catch {
    return send(res, 200, { cards: fallback, model: 'Hori prompt fallback', durationSeconds: 12, renderer: 'Hori local motion graphics' });
  }
}

async function apiSaveVideo(req, res) {
  if (!req.headers['content-type']?.startsWith('video/webm')) return send(res, 415, { error: 'Expected a WebM video.' });
  let video;
  try { video = await bodyBuffer(req); } catch { return send(res, 413, { error: 'Video is too large (25 MB maximum).' }); }
  if (video.length < 1000) return send(res, 400, { error: 'The rendered video is empty.' });
  const filename = `hori-video-${Date.now()}.webm`;
  try {
    await fs.writeFile(path.join(root, 'previews', filename), video, { flag: 'wx' });
    return send(res, 201, { url: `/previews/${filename}`, filename, bytes: video.length });
  } catch { return send(res, 500, { error: 'Could not save the rendered video in Hori previews.' }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/api/status') {
    const installed = await ollamaModels();
    const models = Object.fromEntries(Object.keys(ollamaSlots).map((key) => [key, Boolean((key !== 'local' && process.env.OPENAI_API_KEY && slots[key]) || modelIsInstalled(installed, ollamaSlots[key]))]));
    return send(res, 200, { live: Boolean(process.env.OPENAI_API_KEY), local: installed.length > 0, webSearch: Boolean(process.env.OPENAI_API_KEY && slots.web), imageGeneration: Boolean(process.env.OPENAI_API_KEY), videoGeneration: false, localMotionVideo: modelIsInstalled(installed, ollamaSlots.create), models });
  }
  if (req.method === 'POST' && url.pathname === '/api/chat') return apiChat(req, res);
  if (req.method === 'POST' && url.pathname === '/api/image') return apiImage(req, res);
  if (req.method === 'POST' && url.pathname === '/api/video/storyboard') return apiVideoStoryboard(req, res);
  if (req.method === 'POST' && url.pathname === '/api/video/save') return apiSaveVideo(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });

  let requested;
  try { requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname); } catch { return send(res, 400, 'Bad URL', 'text/plain; charset=utf-8'); }
  const file = path.resolve(root, `.${requested}`);
  if (!file.startsWith(`${root}${path.sep}`) && file !== path.join(root, 'index.html')) return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  try {
    const content = await fs.readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    return req.method === 'HEAD' ? res.end() : res.end(content);
  } catch { return send(res, 404, 'Not found', 'text/plain; charset=utf-8'); }
});

server.listen(port, host, () => console.log(`Hori AI preview: http://${host}:${port}`));
