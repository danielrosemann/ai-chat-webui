import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { chatCompleted, sizeBucket, latencyBucket } from './telemetry-producer.js';

try { process.loadEnvFile(); } catch {}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const OLLAMA_API_URL = process.env.OLLAMA_API_URL || 'http://localhost:11434/api/generate';
const OLLAMA_DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET || '';

// Model names are user-chosen. This only rejects characters that can never
// appear in an Ollama model name; availability is checked against /api/tags
// in later phases. This is an injection guard, not quality policing.
const SAFE_MODEL_PATTERN = /^[A-Za-z0-9._:+-]{1,120}$/;

function base64UrlDecode(input) {
    let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) base64 += '=';
    return Buffer.from(base64, 'base64');
}

function verifySupabaseToken(authorizationHeader) {
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
        return { ok: false, status: 401, error: 'Authentication required.' };
    }
    if (!SUPABASE_JWT_SECRET) {
        return { ok: false, status: 500, error: 'Auth is not configured on the server.' };
    }
    const token = authorizationHeader.slice('Bearer '.length).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
        return { ok: false, status: 401, error: 'Invalid session token.' };
    }
    try {
        const signingInput = `${parts[0]}.${parts[1]}`;
        const expected = crypto.createHmac('sha256', SUPABASE_JWT_SECRET).update(signingInput).digest();
        const actual = base64UrlDecode(parts[2]);
        if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
            return { ok: false, status: 401, error: 'Invalid session token.' };
        }
        const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));
        if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
            return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
        }
        if (payload.role !== 'authenticated' && payload.aud !== 'authenticated') {
            return { ok: false, status: 403, error: 'This account is not authorized.' };
        }
        return { ok: true, userId: payload.sub };
    } catch {
        return { ok: false, status: 401, error: 'Invalid session token.' };
    }
}


const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
}
async function readJsonBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (!chunks.length) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || `http://localhost:${process.env.PORT || 3000}`;

const allowedOrigins = [ALLOWED_ORIGIN, process.env.SITE_URL, process.env.APP_PUBLIC_URL].filter(Boolean);

function cors(req, res) {
    const requestOrigin = req.headers.origin;
    // Exact-match allowlist only. Unknown origins get no ACAO header, so
    // browsers will not expose responses cross-origin. Never use "*".
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return true;
    }
    return false;
}

async function serveFile(res, file) {
    try {
        const data = await readFile(file);
        res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
        res.end(data);
    } catch {
        sendJson(res, 404, { error: 'Not found' });
    }
}

// Public runtime config for the browser. Only the public Supabase URL and
// the anon key are exposed here. RLS is what protects user data.
function configJson(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, { supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY });
}

async function generate(req, res) {
    try {
        const auth = verifySupabaseToken(req.headers.authorization);
        if (!auth.ok) {
            return sendJson(res, auth.status, { error: auth.error });
        }

        const requestedModel = typeof req.body.model === 'string' && req.body.model.length > 0
            ? req.body.model
            : OLLAMA_DEFAULT_MODEL;
        if (!SAFE_MODEL_PATTERN.test(requestedModel)) {
            return sendJson(res, 400, { error: 'Invalid model name.' });
        }
        // Availability check only: the model must be installed on the
        // operator's Ollama. If Ollama is down here, the generate call below
        // reports that; a failed tags lookup never blocks a valid request.
        try {
            const installed = await listOllamaModels();
            if (installed.length > 0 && !installed.includes(requestedModel)) {
                return sendJson(res, 400, {
                    error: `Model "${requestedModel}" is not installed on this Ollama server.`
                });
            }
        } catch {
            // Fall through to the generate call, which surfaces the outage.
        }

        const history = Array.isArray(req.body.messages)
            ? req.body.messages.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
            : [];
        const prompt = typeof req.body.prompt === 'string' && req.body.prompt.length > 0
            ? req.body.prompt
            : history.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');

        if (!prompt) {
            throw new Error('No prompt provided');
        }

        const startedAt = Date.now();
        console.log('Sending request to model backend...');

        const response = await fetch(OLLAMA_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: requestedModel,
                prompt,
                stream: false
            })
        });

        console.log('Model backend response status:', response.status);

        if (!response.ok) {
            const errorText = await response.text();
            console.error('Model backend error:', errorText);
            throw new Error(`Model API error: ${response.status}`);
        }

        const data = await response.json();
        console.log('Model response:', {
            model: data.model,
            response_length: data.response?.length
        });

        chatCompleted(data.model || requestedModel,
            sizeBucket(prompt.length + (data.response?.length || 0)),
            latencyBucket(Date.now() - startedAt));
        sendJson(res, 200, { response: data.response, model: data.model });
    } catch (error) {
        console.error('Server error:', error);
        sendJson(res, 500, { error: 'Failed to communicate with model API' });
    }
}

let tagsCache = { at: 0, models: null };

async function listOllamaModels() {
    if (tagsCache.models && Date.now() - tagsCache.at < 60000) {
        return tagsCache.models;
    }
    const base = OLLAMA_API_URL.replace(/\/api\/generate\/?$/, '');
    const response = await fetch(`${base}/api/tags`);
    if (!response.ok) {
        throw new Error(`Ollama tags request failed: ${response.status}`);
    }
    const data = await response.json();
    tagsCache = { at: Date.now(), models: (data.models || []).map((m) => m.name).filter(Boolean) };
    return tagsCache.models;
}

async function models(req, res) {
    const auth = verifySupabaseToken(req.headers.authorization);
    if (!auth.ok) {
        return sendJson(res, auth.status, { error: auth.error });
    }
    try {
        const models = await listOllamaModels();
        sendJson(res, 200, { models, defaultModel: OLLAMA_DEFAULT_MODEL });
    } catch (error) {
        console.error('Ollama tags error:', error);
        sendJson(res, 502, { error: 'Ollama is unreachable. Check OLLAMA_API_URL.' });
    }
}

const server = createServer(async (req, res) => {
    try {
        if (cors(req, res)) return;
        const url = new URL(req.url, 'http://localhost');
        if (req.method === 'GET' && url.pathname === '/') return serveFile(res, join(__dirname, 'index.html'));
        if (req.method === 'GET' && url.pathname === '/config.json') return configJson(req, res);
        if (req.method === 'GET' && url.pathname === '/health') return sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
        if (req.method === 'GET' && url.pathname === '/api/models') return models(req, res);
        if (req.method === 'POST' && url.pathname === '/api/generate') {
            req.body = await readJsonBody(req).catch(() => ({}));
            return generate(req, res);
        }
        const PUBLIC_FILES = new Set(['/index.html', '/app.js', '/auth.js', '/bootstrap.js', '/data.js', '/home.js', '/memory.js', '/models.js', '/projects.js', '/settings.js', '/styles.css', '/supabaseClient.js', '/tasks.js', '/utils.js', '/workspace.js']);
        if (req.method === 'GET' && PUBLIC_FILES.has(url.pathname)) return serveFile(res, join(__dirname, url.pathname));
        return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
        console.error('Global error handler:', err);
        return sendJson(res, 500, { error: 'Internal server error', timestamp: new Date().toISOString() });
    }
});

const PORT = process.env.PORT || 3000;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_JWT_SECRET) {
    console.warn('[security] Supabase is not fully configured (SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_JWT_SECRET). /api/* will reject all requests until it is.');
}
if (process.env.NODE_ENV === 'production' && allowedOrigins.some((o) => o.startsWith('http://localhost') || o.startsWith('http://127.'))) {
    console.warn('[security] NODE_ENV=production but a localhost origin is allowlisted for CORS. Serve over HTTPS and allowlist the public URL only.');
}

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log('Environment:', {
        nodeEnv: process.env.NODE_ENV,
        ollamaApiUrl: OLLAMA_API_URL,
        ollamaModel: OLLAMA_DEFAULT_MODEL,
        supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_JWT_SECRET),
        port: PORT
    });
});
