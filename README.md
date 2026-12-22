# Hori AI

A responsive, local-first AI chat workspace with six selectable Hori model profiles, an owner panel for preview credits, and a Node server that can route requests to local Ollama models or an optional cloud provider.

> This repository contains the Hori application and model profile instructions. It does not contain trained model weights or provide a hosted public AI service. Each person runs the app and model on their own computer, or configures their own provider key. See [what works and what is still a preview](#images-video-and-access-requests) before relying on a feature.

## Run Hori locally

Requirements: Windows PowerShell, Node.js 20 or newer, and (for local model responses) [Ollama](https://ollama.com/download).

```powershell
git clone https://github.com/xkoku92-del/hori-ai.git
cd hori-ai
.\setup-local-models.ps1
npm start
```

Open <http://127.0.0.1:4173>. The local setup downloads the Qwen3.5 4B base model (several GB) and creates six named profiles. Without Ollama models or your own cloud API settings, Hori is a UI preview and cannot answer with a live model.

## Create the six Hori local variants

Ollama is installed on the current computer. From PowerShell in this folder, run:

```powershell
.\setup-local-models.ps1
```

The setup script downloads Qwen3.5 4B from the Ollama model library and creates six named Ollama variants from the Hori Modelfiles: `hori-apex`, `hori-think`, `hori-create`, `hori-vision`, `hori-scout`, and `hori-local`. Their system instructions and generation settings differ; they share one base model's weights. These are not six independently trained frontier models.

The Ollama library lists Qwen3.5 4B at about 3.3–4.0 GB, and the Qwen model card lists Apache-2.0. Verify the current license and requirements before commercial distribution. [Ollama Qwen3.5 library](https://ollama.com/library/qwen3.5), [Qwen3.5 4B model card](https://huggingface.co/Qwen/Qwen3.5-4B)

The setup script stores model files under `models/store` in this project. After it completes, start the app:

```powershell
npm start
```

Open <http://127.0.0.1:4173>. No front-end build step or npm packages are required. Hori only sends a prompt to a selected model when that model is detected as installed or connected. It no longer invents sample AI answers when there is no model connection.

To send a short `READY` prompt to each local variant and confirm it returns text, run:

```powershell
.\verify-local-models.ps1
```

For a more demanding one-prompt-per-variant check, run `.\evaluate-hori.ps1`. It saves generated responses in `evaluation-results.csv` for review; this evaluates behavior but does not fine-tune weights.

## Connect cloud models (optional)

Copy `.env.example` to `.env` and add a provider API key and model IDs your account can access:

```env
OPENAI_API_KEY=your-key
HORI_MODEL_APEX=your-available-model-id
HORI_MODEL_REASON=your-available-model-id
HORI_MODEL_CREATE=your-available-model-id
HORI_MODEL_VISION=your-vision-capable-model-id
HORI_MODEL_WEB=your-web-search-capable-model-id
```

The `HORI_MODEL_WEB` cloud slot uses the Responses API built-in `web_search` tool. All cloud keys stay on the Node server; they are never sent to the browser. Confirm model IDs, provider support, terms, and prices in your provider account before enabling them.

## Images, video, and access requests

Hori's **Image** button requires an image provider API key in the server `.env` file. The local text model cannot generate image pixels on its own. Image provider use may be billed separately. The preview has no key configured, so image generation has not been live-tested.

The **Video** button uses Hori Create to write four title cards locally, then a browser Canvas renderer animates them into a 12-second 1280×720 WebM motion graphic and saves it in `previews/`. If the model returns too few cards or is unavailable, the renderer fills the gaps with cards based on the prompt instead of failing. This creates animated text, gradients, and shapes; it does not generate live-action footage or audio. It uses no paid provider. Tested in Chrome on Windows. Hori chat has no access to the user's files, accounts, or computer; when it needs an unavailable capability, its instructions tell it to name the access needed and ask the user instead of claiming it completed the task. This is a chat behavior rule, not an operating-system permission manager.

## Hori model variants

| Hori variant | Intended use | Local model |
| --- | --- | --- |
| Hori Apex | General work | `hori-apex` |
| Hori Think | Hard reasoning | `hori-think` |
| Hori Create | Writing and ideation | `hori-create` |
| Hori Vision | Image understanding | `hori-vision` |
| Hori Scout | Research; local mode does not browse live web | `hori-scout` |
| Hori Local | Everyday on-device tasks | `hori-local` |

The app's image-upload flow is not connected yet, so Hori Vision currently receives text only. Scout's local version does not have live web search; connect a cloud model with web search enabled to use that function. Local model weights do not learn from chats or the internet automatically; update-time facts need live search, and weight training needs a separate dataset and training process.

## Credits and public launch

The owner credit slider and “unlimited demo” switch are saved only in this browser's local storage. They do not enforce user quotas or make cloud inference free. Provider API usage is billed separately. Before selling access or putting this on a public domain, add user sign-in, a database-backed credit ledger, server-side hard limits, payment processing, rate limits, privacy and terms pages, abuse handling, and production hosting. Do not expose `.env` or provider keys to users.

## Model ownership and limits

The Hori name, theme, model variants, Modelfiles, and app code are yours to develop. The local variants use Qwen3.5 4B weights under that base model's license; they are not trained from scratch or fine-tuned. A frontier model still needs substantially more compute, training data, and evaluation than is available in this workspace. Use only data you own or have permission to use for fine-tuning; current web facts are better fetched at answer time.

## Project files

- `index.html`, `styles.css`, `app.js` — Hori web app.
- `server.mjs` — local web server and cloud/Ollama bridge.
- `.env.example` — server-only connection settings template.
- `setup-local-models.ps1`, `verify-local-models.ps1`, `evaluate-hori.ps1`, `models/profiles/` — creates and checks the six local Hori variants.
- `previews/` — Hori app preview images.

## Public repository and hosting

This is the source repository, not a hosted service. GitHub does not run the Node server or Ollama models for visitors. To make a shared online service, deploy the server on a host and configure your own provider credentials there. Do not publish API keys, `.env` files, Ollama model weights, user conversations, or generated private data. This preview has no user accounts, shared database, server-enforced quotas, or production abuse controls.

The Hori application source and profile instructions are licensed under MIT; the separately downloaded Qwen base model has its own license and terms. See [LICENSE](LICENSE).
