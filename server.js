// Servidor do Trilho Neon 3D — sem dependências (só Node 16+)
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "ranking.json");
const PUBLIC = path.join(__dirname, "public");
const MAX = 100;
const MAX_SCORE = 1e7;   // limites anti-trapaça básicos
const MAX_NC = 36000;    // segundos

const ADMS = ["adm", "zaroio_oficial", "jw_adm"];
const INFLUENCERS = ["jw_adm"];

const norm = s => String(s || "").trim().toLowerCase();
const clean = s => String(s || "").replace(/[<>&"']/g, "").trim().slice(0, 16);

fs.mkdirSync(DATA_DIR, { recursive: true });
let db = { score: {}, nc: {} }; // { nickMinúsculo: {n, v} }
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, "utf8"))); } catch (e) {}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA_FILE + ".tmp";
    fs.writeFile(tmp, JSON.stringify(db), err => { if (!err) fs.rename(tmp, DATA_FILE, () => {}); });
  }, 300);
}

const top = obj => Object.values(obj).sort((a, b) => b.v - a.v).slice(0, MAX);
const view = () => ({ ok: true, score: top(db.score), nc: top(db.nc), adms: ADMS, influencers: INFLUENCERS });

function submit(kind, nick, val, max) {
  val = Math.floor(Number(val) || 0);
  if (!nick || val <= 0 || val > max) return;
  const k = norm(nick);
  const prev = db[kind][k];
  if (!prev || val > prev.v) db[kind][k] = { n: nick, v: val };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };

function body(req) {
  return new Promise(resolve => {
    let s = "";
    req.on("data", c => { s += c; if (s.length > 1e5) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch (e) { resolve({}); } });
  });
}

function json(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(obj));
}

http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];

  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST" });
    return res.end();
  }

  if (url === "/api/ranking" && req.method === "GET") return json(res, 200, view());

  if (url === "/api/ranking" && req.method === "POST") {
    const b = await body(req);
    const nick = clean(b.nick);
    // Convidados não entram no ranking
    if (nick && norm(nick) !== "convidado") {
      submit("score", nick, b.score, MAX_SCORE);
      submit("nc", nick, b.nc, MAX_NC);
      persist();
    }
    return json(res, 200, view());
  }

  if (url === "/api/ranking/reset" && req.method === "POST") {
    const b = await body(req);
    if (!ADMS.includes(norm(b.user))) return json(res, 403, { ok: false, error: "Sem permissão" });
    db = { score: {}, nc: {} };
    persist();
    return json(res, 200, view());
  }

  if (url === "/health") return json(res, 200, { ok: true });

  // Arquivos estáticos
  // "/" serve public/index.html ou, se a pasta public não existir, index.html ao lado do server.js
  const FLAT = path.join(__dirname, "index.html");
  let file = url === "/" || url === "/index.html"
    ? (fs.existsSync(path.join(PUBLIC, "index.html")) ? path.join(PUBLIC, "index.html") : FLAT)
    : path.normalize(path.join(PUBLIC, url));
  if (file !== FLAT && !file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Não encontrado"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT, () => console.log("Trilho Neon rodando em http://localhost:" + PORT));
