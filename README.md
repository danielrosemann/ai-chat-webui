# AI Chat WebUI

Chat with a local AI model in your browser, privately: a workspace with projects, tasks, memory and multiple chats, accounts on your own self-hosted Supabase, and Ollama doing the inference on your 
hardware. No framework, pure JavaScript, zero npm dependencies.

![AI chat UI](docs/screenshots/ui.png)

*The chat UI, local run.*


**What you need:** Ollama with a model (`ollama pull gemma3:4b`), Docker with Compose for the Supabase backend, and an SMTP account for confirmation mails (or autoconfirm for local development only).

**Run it:**

```bash
git clone https://github.com/danielrosemann/ai-chat-webui.git && cd ai-chat-webui
cp supabase/.env.example supabase/.env   # replace the secrets!
docker compose --env-file supabase/.env -f supabase/docker-compose.yml up -d db auth rest gateway
cp .env.example .env                     # SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET
npm start                                # open http://localhost:3000
```

Then create an account and chat. Opening `index.html` directly does not work: the app sends session tokens to `/api/generate`, so `npm start` is the only supported way.

**What actually runs today:** all 8 workspace phases are implemented (see `docs/WORKSPACE.md`), with row-level security per user and a two-user RLS proof in `docs/RLS_PROOF.md`. Deliberately not included: cloud auth, home-grown password hashing, prompt policing (your model, your decision), calendar/mail integrations.

## Start here (beginners)

1. Install Ollama and pull a small model.
2. Start the backend with the commands above; details, backup/restore and production (reverse proxy, TLS) are in `supabase/README.md`.
3. Start the app, register, and send your first message.

## Configuration

App (`.env`): `PORT`, `OLLAMA_API_URL`, `OLLAMA_MODEL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET` (identical to `JWT_SECRET` in the stack), `ALLOWED_ORIGIN`, optional `SITE_URL`/`APP_PUBLIC_URL`, `NODE_ENV`. In the UI settings: display name, theme, default model, data export, demo-data cleanup, delete all your data.

## Why this exists

Daniel's old mindset: rather burn a $5 VPS at 100% CPU than pay an inference provider a few cents. Today: cloud for most things, local 4B models for what is truly private — sensitive notes that never go to OpenAI & Co, offline work on a train, low-latency model tests without API keys. For the rest, cloud is cheaper and faster.

## History

Started 2026-03-14 as `super-fast-ai-chat` with three files (`README.md`, `index.html`, `index.js`). It grew into a workspace with accounts so chats, projects and tasks survive across devices.

## Licence

MIT since 2026-10-24, see [LICENSE](LICENSE). Older states were GNU GPLv3.

## Resources

- [Ollama](https://github.com/jmorganca/ollama) · [LangChain](https://github.com/hwchase17/langchain)
- [Security policy](SECURITY.md) · [Contributing](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)
- [Cheat sheet](cheat-sheet.md)
