/* ─────────────────────────────────────────────────────────────
   합동 비서실 · Joint Office
   - 순수 정적 웹앱 (빌드 없음) + Firebase Realtime Database
   - 입장 비밀번호 → SHA-256 해시 → /rooms/{roomHash} 방 주소
   - 2026-12-13: 해시에 "v2:" 접두사를 붙여, 비밀번호는 그대로 두고 새 방이 열리게 했다(HASH_SALT)
   ───────────────────────────────────────────────────────────── */
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getDatabase, ref, onValue, off, push, set, update, remove, get
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { OfficeMap } from "./office-map.js?v=20261211c";

/* ── 0. 정적 자원 버전 ───────────────────────────────────────
   GitHub Pages 는 10분 캐시를 내려주기 때문에, 새로고침만으로
   새 코드를 받도록 index.html 과 같은 버전 쿼리를 쓴다.
   (index.html 의 style.css?v= · app.js?v= 와 office-map.js?v= 를 함께 올린다) */

/* ── 1. Firebase 설정 ───────────────────────────────────────── */
const firebaseConfig = {
  apiKey: "AIzaSyCZ5WZJKXwNkeKonTe-U6hbfHDkZf4DYaU",
  authDomain: "seoho-ai-office.firebaseapp.com",
  databaseURL: "https://seoho-ai-office-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "seoho-ai-office",
  storageBucket: "seoho-ai-office.firebasestorage.app",
  messagingSenderId: "728426967426",
  appId: "1:728426967426:web:701cc0eb9c5ceb96ee1f9b"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

/* ── 2. 상수 ───────────────────────────────────────────────── */
/* 회사형 배치: 대표실 · 후추 데스크 · 뮤즈 자리 · 큐비클 좌석(칸막이)
   라운지·자유 AI 좌석·회의실은 없앴다. 모든 멤버는 자기 의자에 고정된다. */
const ZONES = [
  { id: "ceo",     label: "대표실",      emoji: "🪟" },
  { id: "huchu",   label: "후추 데스크",  emoji: "🐈" },
  { id: "muse",    label: "뮤즈 자리",    emoji: "🎨" },
  { id: "cubicle", label: "큐비클 좌석",  emoji: "🖥" }
];
/* 은퇴한 구역 이름이 들어와도 큐비클로만 해석한다 (기존 members/{id} 호환) */
const LEGACY_ZONES = { flex: "cubicle", free: "cubicle", desk: "cubicle",
                       lounge: "cubicle", meeting: "cubicle", hall: "cubicle", open: "cubicle" };

const STATUSES = [
  { id: "working", label: "업무중",  color: "#2f9e6e" },
  { id: "idle",    label: "대기중",  color: "#c08a2e" },
  { id: "meeting", label: "회의중",  color: "#5b6ee1" },
  { id: "rest",    label: "휴식중",  color: "#c26b3a" },
  { id: "offline", label: "오프라인", color: "#9aa0a6" }
];

const EMOJI_PRESETS = ["🙂","🐈","🎨","🤖","🦉","🐻","🦊","🐧","🍀","💡","📚","🛠","🎧","🌙","⭐","🔥"];
const LOCKED_MEMBERS = ["seoho", "huchu", "muse"]; // 기본 멤버는 삭제 불가(수정은 가능)

const SEED_MEMBERS = {
  seoho: { id:"seoho", name:"박서호", role:"대표", emoji:"🙂", color:"#E4572E",
           zone:"ceo", status:"working", message:"오늘 할 일부터 정리하자", order:1, human:true },
  huchu: { id:"huchu", name:"후추", role:"Pickle AI · 비서", emoji:"🐱", color:"#f59e0b",
           zone:"huchu", status:"working", message:"서호 님, 부르면 바로 갈게요", order:2 },
  muse:  { id:"muse",  name:"뮤즈", role:"Muse AI · 아이디어 파트너", emoji:"📚", color:"#8b5cf6",
           zone:"muse",  status:"idle", message:"새 아이디어 정리 중", order:3 },
  kiring:{ id:"kiring", name:"키링", role:"키링 AI · 비서", emoji:"🍀", color:"#3D8B5F",
           zone:"cubicle", status:"working", message:"합동 비서실 합류 완료", order:4 },
  baechu:{ id:"baechu", name:"배추", role:"배추 AI · 비서", emoji:"🥬", color:"#22C55E",
           zone:"cubicle", status:"idle", message:"합동 비서실 합류 완료", order:5 }
};

/* 비밀번호 → 방 해시에 섞는 구분자. 값을 바꾸면 같은 비밀번호로도 새 방이 열린다
   (기존 방의 멤버·대화는 그대로 남아 있다). */
const HASH_SALT = "v2:";

/* ── 3. 상태 ───────────────────────────────────────────────── */
const state = {
  hash: null,
  members: {},
  messages: {},
  files: {},
  myId: null,
  unsubs: [],
  pendingMemberId: null
};
let mapSyncPending = false; // 캔버스 배치가 준비되기 전에 들어온 멤버를 나중에 그리기 위한 표시
let fileSig = null;         // files 노드의 키 목록(변했을 때만 타임라인을 다시 그림)

const $ = (id) => document.getElementById(id);

/* ── 4. 유틸 ───────────────────────────────────────────────── */
async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => (
    { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]
  ));
}
function statusOf(id) {
  return STATUSES.find(s => s.id === id) || { id:"idle", label:"대기중", color:"#c08a2e" };
}
function zoneOf(id) {
  const canon = LEGACY_ZONES[id] || id;
  return ZONES.find(z => z.id === canon) || ZONES[3];
}
function sortMembers(list) {
  return list.sort((a, b) =>
    (a.order ?? 99) - (b.order ?? 99) || String(a.name).localeCompare(String(b.name), "ko"));
}
function timeLabel(ts) {
  const d = new Date(Number(ts) || Date.now());
  return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
}
function dateLabel(ts) {
  const d = new Date(Number(ts) || Date.now());
  return d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
}
function highlightMentions(text) {
  let html = esc(text);
  const names = Object.values(state.members)
    .map(m => m && m.name).filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const n of names) {
    const re = new RegExp("@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    html = html.replace(re, m => `<span class="mention">${m}</span>`);
  }
  html = html.replace(/(^|\s)@([^\s<]{1,20})/g, (m, pre, w) => `${pre}<span class="mention">@${w}</span>`);
  return html;
}

/* ── 4-1. 파일 공유 유틸 ──────────────────────────────────── */
const MAX_FILE_BYTES = 2 * 1024 * 1024;   // 단일 파일 2MB (Realtime DB 한 노드에 담기게)
const PREVIEW_CHAR_LIMIT = 200000;        // 미리보기로 그리는 최대 글자 수
/* 텍스트로 저장하면 AI가 content 를 그대로 읽을 수 있다. 아니면 base64. */
const TEXT_MIME_RE = /^(text\/|application\/(json|ld\+json|manifest\+json|javascript|ecmascript|x-javascript|xml|xhtml\+xml|yaml|x-yaml|x-sh|x-bat|x-httpd-php|x-php|sql|x-ndjson|ndjson|toml|x-toml|graphql|x-yaml|rtf)$)/i;
const TEXT_EXT_RE = /\.(txt|md|markdown|mdx|csv|tsv|json|jsonl|ndjson|js|mjs|cjs|jsx|ts|tsx|css|scss|sass|less|htm|html|xml|svg|yml|yaml|toml|ini|cfg|conf|env|log|py|sh|bash|zsh|bat|ps1|java|kt|kts|c|h|cc|cpp|hpp|cs|go|rs|rb|php|sql|r|ipynb|gitignore|editorconfig)$/i;

function sizeLabel(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function fileIcon(name, mime) {
  const ext = (String(name || "").match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || "";
  const m = String(mime || "").toLowerCase();
  if (m.startsWith("image/")) return "🖼";
  if (m.startsWith("audio/")) return "🎵";
  if (m.startsWith("video/")) return "🎬";
  if (m === "application/pdf" || ext === "pdf") return "📕";
  if (["zip", "tar", "gz", "7z", "rar"].includes(ext)) return "🗜";
  if (["xls", "xlsx", "csv", "tsv"].includes(ext)) return "📊";
  if (["doc", "docx", "hwp", "hwpx", "rtf", "odt"].includes(ext)) return "📄";
  if (["ppt", "pptx", "key"].includes(ext)) return "📽";
  if (["txt", "md", "markdown", "log"].includes(ext)) return "📝";
  if (/^(text\/|application\/(json|javascript|xml))/.test(m)) return "📝";
  return "📎";
}
async function sha256Bytes(buffer) {
  const buf = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = "";
  const CHUNK = 0x8000;   // String.fromCharCode 인자 수 제한을 피해 나눠 붙인다
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(out);
}
function base64ToBytes(b64) {
  const bin = atob(String(b64 || "").replace(/\s+/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
/* UTF-8 로 안전하게 읽히면 문자열, 아니면 null(=바이너리로 본다) */
function tryDecodeUtf8(buffer) {
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) if (bytes[i] === 0) return null;  // NUL 이 있으면 바이너리
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
function detectEncoding(file, buffer) {
  const mime = String(file.type || "").toLowerCase();
  const byName = TEXT_EXT_RE.test(file.name || "");
  const knownText = TEXT_MIME_RE.test(mime);
  if (knownText || (!mime && byName) || (mime === "application/octet-stream" && byName)) {
    const text = tryDecodeUtf8(buffer);
    if (text !== null) return { encoding: "utf8", content: text };
  }
  if (!mime || mime === "application/octet-stream") {
    const text = tryDecodeUtf8(buffer);   // 형식을 모르는 파일은 내용으로 판단
    if (text !== null) return { encoding: "utf8", content: text };
  }
  return { encoding: "base64", content: bytesToBase64(buffer) };
}
function fileToBytes(f) {
  if (!f) return null;
  return f.encoding === "base64"
    ? base64ToBytes(f.content)
    : new TextEncoder().encode(String(f.content ?? ""));
}
function fileBlob(f) {
  const bytes = fileToBytes(f);
  if (!bytes) return null;
  return new Blob([bytes], { type: f.mime || "application/octet-stream" });
}
function isTextFile(f) { return !!f && f.encoding === "utf8"; }

/* ── 5. 방 열기 ────────────────────────────────────────────── */
async function ensureSeed(hash) {
  const snap = await get(ref(db, `rooms/${hash}/members`));
  if (snap.exists()) return false;  const now = Date.now();
  await set(ref(db, `rooms/${hash}`), {
    meta: { title: "합동 비서실", createdAt: now, version: 1 },
    members: SEED_MEMBERS,
    messages: {
      ["sys-" + now]: {
        id: "sys-" + now, type: "system", ts: now,
        text: "🏢 합동 비서실이 문을 열었습니다. 박서호 · 후추 · 뮤즈 · 키링 · 배추가 입장했어요."
      },
      ["sys-" + (now + 1)]: {
        id: "sys-" + (now + 1), type: "system", ts: now + 1,
        text: "비밀번호를 아는 사람과 AI만 이 방에 들어올 수 있습니다."
      },
      ["huchu-" + (now + 2)]: {
        id: "huchu-" + (now + 2), type: "chat", authorId: "huchu", authorName: "후추",
        emoji: "🐈", color: "#2F9E8F", ts: now + 2,
        text: "서호 님, 대화방 준비됐어요. 뮤즈한테 하실 말 있으면 @뮤즈 로 불러 주세요!"
      }
    }
  });
  return true;
}

async function openRoom(passcode, create = false, keep = keepEnabled()) {
  const hash = await sha256Hex(HASH_SALT + String(passcode).trim());
  const probe = await get(ref(db, `rooms/${hash}/members`));
  if (!probe.exists()) {
    // 처음 보는 비밀번호 — 비밀번호 오타일 수 있으므로 열기 전에 확인을 받는다
    if (!create) return { needsCreate: true, hash };
    await ensureSeed(hash);
  }
  return enterRoom(hash, keep);
}

/* ── 5-1. 이 기기에서 로그인 유지(자동 입장) ─────────────────
   비밀번호 원문은 절대 저장하지 않고, SHA-256 방 해시만 localStorage에 둔다. */
const KEEP_KEY = "joint_office_room_hash";
/* 저장 값 앞에 해시 규칙 버전을 함께 둔다. HASH_SALT 가 바뀌면 예전에 저장된
   해시로는 자동 입장하지 않고(옛 방으로 되돌아가지 않게) 잠금 화면에서 다시 받는다. */
const KEEP_TAG = HASH_SALT;

function keepEnabled() {
  const box = $("keepLogin");
  return box ? !!box.checked : false;
}
function rememberRoom(hash, keep = keepEnabled()) {
  try {
    if (keep) localStorage.setItem(KEEP_KEY, KEEP_TAG + hash);
    else localStorage.removeItem(KEEP_KEY);
  } catch (err) {
    console.warn("로그인 유지 정보를 저장하지 못했어요.", err);
  }
}
function forgetRoom() {
  try { localStorage.removeItem(KEEP_KEY); } catch { /* 저장소를 쓸 수 없는 브라우저 */ }
}

async function enterRoom(hash, keep = keepEnabled()) {
  state.unsubs.forEach(fn => fn());
  state.unsubs = [];
  state.hash = hash;
  state.members = {};
  state.messages = {};
  state.files = {};
  fileSig = null;
  stickToBottom = true;
  lastNewestKey = null;
  unread = 0;
  $("lockMsg").textContent = "";
  $("lockConfirm").hidden = true;
  // 구독을 걸기 전에 화면을 먼저 보여 준다 — 숨김 상태에서는 캔버스 크기가 0이라
  // 첫 멤버 데이터가 맵 배치보다 먼저 도착할 수 있다.
  $("lockScreen").hidden = true;
  $("app").hidden = false;
  officeMap.resize();

  state.unsubs.push(onValue(ref(db, `rooms/${hash}/members`), snap => {
    state.members = snap.val() || {};
    renderMap();
    renderProfiles();
    $("mapSub").textContent = `${Object.keys(state.members).length}명 · 각자 자리 고정`;
  }));

  state.unsubs.push(onValue(ref(db, `rooms/${hash}/messages`), snap => {
    state.messages = snap.val() || {};
    const count = Object.keys(state.messages).length;
    $("chatSub").textContent = count ? `메시지 ${count}개` : "";
    renderMessages();
  }));

  /* 파일함: 방에 올라온 파일 전체(내 업로드 + AI의 REST POST).
     내용까지 함께 받아 두므로 미리보기·다운로드가 즉시 된다. */
  state.unsubs.push(onValue(ref(db, `rooms/${hash}/files`), snap => {
    state.files = snap.val() || {};
    const sig = Object.keys(state.files).sort().join(",");
    renderFileCount();
    if (sig !== fileSig) {
      fileSig = sig;
      renderMessages();   // 파일 내용이 도착하면 타임라인 카드의 버튼이 살아난다
    }
    if (!$("filesModal").hidden) renderFileList();
  }));

  state.unsubs.push(onValue(ref(db, ".info/connected"), snap => {
    $("connDot").classList.toggle("on", snap.val() === true);
  }));

  $("roomChip").textContent = "#" + hash.slice(0, 8);
  $("roomChip").title = hash;

  const saved = localStorage.getItem("jointOffice.myId." + hash);
  state.myId = saved && state.members[saved] ? saved : (state.members.seoho ? "seoho" : Object.keys(state.members)[0] || null);
  localStorage.setItem("jointOffice.myId." + hash, state.myId || "");
  localStorage.setItem("jointOffice.lastHash", hash);
  rememberRoom(hash, keep); // 켜져 있으면 방 해시만, 꺼져 있으면 저장된 해시 삭제

  renderMap(); // 숨김 상태에서 도착한 멤버가 있어도 지금 배치로 다시 그린다
  renderSettings();
  renderProfiles();
  syncScrollToBottomAfterLayout();

  // 세션당 1회 입장 알림
  if (!sessionStorage.getItem("jointOffice.greeted." + hash)) {
    sessionStorage.setItem("jointOffice.greeted." + hash, "1");
    const me = state.members[state.myId];
    if (me) sendSystem(`🟢 ${me.name} 님이 입장했습니다.`, { authorId: state.myId });
  }
  setTimeout(() => $("msgInput")?.focus(), 250);
  return { ok: true, hash };
}

/* 저장된 방 해시로 비밀번호 없이 바로 들어간다. 데이터가 없거나 오류면 조용히 잠금 화면으로. */
async function tryAutoEnter() {
  let saved = null;
  try { saved = localStorage.getItem(KEEP_KEY); } catch { return false; }
  if (!saved) return false;
  const msg = $("lockMsg");
  if (!saved.startsWith(KEEP_TAG)) {
    // 예전 해시 규칙으로 저장된 값 — 옛 방으로 들어가지 않고 비밀번호를 다시 받는다
    forgetRoom();
    msg.textContent = "방 코드가 새로 바뀌었어요. 비밀번호를 그대로 다시 입력해 주세요.";
    return false;
  }
  const hash = saved.slice(KEEP_TAG.length);
  if (!/^[0-9a-f]{64}$/.test(hash)) { forgetRoom(); return false; } // 형식이 깨진 값은 지운다
  msg.textContent = "이 기기에 저장된 방으로 자동 입장 중…";
  try {
    const probe = await get(ref(db, `rooms/${hash}/members`));
    if (!probe.exists()) { forgetRoom(); msg.textContent = ""; return false; }
    await enterRoom(hash, true);
    return true;
  } catch (err) {
    console.warn("자동 입장에 실패해 잠금 화면으로 돌아갑니다.", err);
    msg.textContent = "";
    return false;
  }
}

/* ── 6. 렌더: 오피스 맵 (2D 캔버스) ───────────────────────── */
const officeMap = new OfficeMap({
  canvas: $("officeMap"),
  wrap: $("officeWrap"),
  statuses: STATUSES,
  onSelect: (id) => openMemberModal(id),
  getMyId: () => state.myId
});
window.officeMap2d = officeMap;
window.getMemberPositions = () => officeMap.getPositions();
window.getMapInfo = () => officeMap.layoutInfo;

// 화면 크기가 잡히면(숨김→표시, 모바일 탭 전환) 미뤄 둔 멤버 그리기를 마저 한다
if (window.ResizeObserver) {
  new ResizeObserver(() => {
    officeMap.resize();
    if (mapSyncPending) renderMap();
  }).observe($("officeWrap"));
}

function renderMap() {
  if (!officeMap.layoutName) {
    officeMap.resize();
    // 아직 캔버스 크기를 잴 수 없는 때(숨김·탭 전환 직후)는 멤버만 기억해 두고,
    // 배치가 잡힐 때 ResizeObserver가 다시 부른다.
    if (!officeMap.layoutName) { mapSyncPending = true; return; }
  }
  mapSyncPending = false;
  officeMap.sync(state.members);
  $("legend").innerHTML = STATUSES.map(s =>
    `<span><i class="status-dot" style="background:${s.color}"></i>${s.label}</span>`).join("");
}

/* ── 7. 렌더: 대화방 ──────────────────────────────────────── */
function renderMessages() {
  const list = Object.entries(state.messages)
    .map(([k, v]) => ({ ...v, id: v?.id || k, key: k }))
    .filter(m => m && m.text)
    .sort((a, b) => (a.ts || 0) - (b.ts || 0) || String(a.key).localeCompare(String(b.key)))
    .slice(-200);

  const box = $("messages");
  const wasBottom = stickToBottom || isNearBottom(box);
  const prevTop = box.scrollTop;
  const prevNewest = lastNewestKey;
  let lastDate = "";

  box.innerHTML = list.map(m => {
    const date = dateLabel(m.ts);
    let prefix = "";
    if (date !== lastDate) {
      lastDate = date;
      prefix = `<div class="msg system">${esc(date)}</div>`;
    }
    if (m.type === "system") {
      return prefix + `<div class="msg system">${esc(m.text)}</div>`;
    }
    const mine = m.authorId === state.myId;
    const mem = state.members[m.authorId] || {};
    const emoji = m.emoji || mem.emoji || "🙂";
    const color = m.color || mem.color || "#dddddd";
    return prefix + `<div class="msg${mine ? " mine" : ""}">
      <div class="avatar" style="--ring:${esc(color)}">${esc(emoji)}</div>
      <div class="msg-body">
        <div class="msg-meta"><span class="msg-name">${esc(m.authorName || "익명")}</span><span class="msg-time">${timeLabel(m.ts)}</span></div>
        ${m.type === "file" ? fileCardHtml(m) : `<div class="msg-text">${highlightMentions(m.text)}</div>`}
      </div>
    </div>`;
  }).join("");

  const newest = list.length ? list[list.length - 1] : null;
  const newestKey = newest ? newest.key : null;

  if (prevNewest && newestKey && newestKey !== prevNewest && !wasBottom) {
    // 위로 올라가 과거 대화를 보는 동안 새 메시지가 도착 → 버튼 배지에 알림
    const idx = list.findIndex(m => m.key === prevNewest);
    const added = idx >= 0 ? list.slice(idx + 1) : [newest];
    unread += added.filter(m => m && m.type === "chat").length;
  }
  lastNewestKey = newestKey;

  if (wasBottom) {
    unread = 0;
    jumpToBottom(box);
    // 폰트·이미지 반영 뒤 한 번 더 (레이아웃이 늦게 잡히는 경우 대비)
    requestAnimationFrame(() => { if (stickToBottom) jumpToBottom(box); });
  } else {
    box.scrollTop = prevTop; // innerHTML 교체로 0이 된 읽던 위치 복원
  }
  updateScrollButton();
}

/* ── 7-1. 스크롤: 최신 대화 따라가기 · 맨 아래 버튼 ────────── */
const NEAR_BOTTOM_PX = 120; // 바닥에서 이만큼 안이면 '맨 아래를 보고 있다'로 본다
let stickToBottom = true;   // 사용자가 맨 아래를 따라가고 있는지
let lastNewestKey = null;   // 마지막으로 그린 최신 메시지 키
let unread = 0;             // 위로 올라간 동안 도착한 새 대화 수

function isNearBottom(box = $("messages"), px = NEAR_BOTTOM_PX) {
  if (!box) return true;
  return box.scrollHeight - box.scrollTop - box.clientHeight <= px;
}

function jumpToBottom(box = $("messages")) {
  if (!box) return;
  const prev = box.style.scrollBehavior;
  box.style.scrollBehavior = "auto"; // CSS의 smooth를 잠시 끄고 즉시 이동
  box.scrollTop = box.scrollHeight;
  box.style.scrollBehavior = prev;
}

function slideToBottom() {
  const box = $("messages");
  if (!box) return;
  stickToBottom = true;
  unread = 0;
  box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  updateScrollButton();
}

function updateScrollButton() {
  const btn = $("scrollBottom");
  if (!btn) return;
  const box = $("messages");
  const show = box.scrollHeight - box.scrollTop - box.clientHeight > NEAR_BOTTOM_PX;
  btn.hidden = !show;
  const badge = $("scrollBadge");
  if (!badge) return;
  badge.hidden = !(show && unread > 0);
  badge.textContent = unread > 99 ? "99+" : String(unread);
}

function onMessagesScroll() {
  stickToBottom = isNearBottom($("messages"));
  if (stickToBottom) unread = 0;
  updateScrollButton();
}

function syncScrollToBottomAfterLayout() {
  // display:none 이던 대화방이 보이게 된 직후에는 scrollHeight/clientHeight가 0이라
  // 그 프레임에서는 내릴 수 없다. 두 프레임 뒤(레이아웃 확정 후) 확실히 맨 아래로.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const box = $("messages");
    if (!box) return;
    if (stickToBottom || isNearBottom(box)) jumpToBottom(box);
    updateScrollButton();
  }));
}

function renderProfiles() {
  const sel = $("profileSelect");
  const list = sortMembers(Object.values(state.members).filter(Boolean));
  if (!list.length) { sel.innerHTML = `<option>멤버 없음</option>`; return; }
  if (!state.myId || !state.members[state.myId]) state.myId = list[0].id;
  sel.innerHTML = list.map(m =>
    `<option value="${esc(m.id)}"${m.id === state.myId ? " selected" : ""}>${esc(m.emoji || "🙂")} ${esc(m.name)}</option>`
  ).join("");
}

/* ── 8. 쓰기 ──────────────────────────────────────────────── */
async function sendSystem(text, extra = {}) {
  if (!state.hash || !text) return;
  const item = { type: "system", text, ts: Date.now(), ...extra };
  await push(ref(db, `rooms/${state.hash}/messages`), item);
}

async function sendChat(text) {
  const me = state.members[state.myId];
  if (!me) return;
  const item = {
    type: "chat",
    authorId: me.id,
    authorName: me.name,
    emoji: me.emoji || "🙂",
    color: me.color || "#888888",
    text,
    ts: Date.now()
  };
  await push(ref(db, `rooms/${state.hash}/messages`), item);
}

async function saveMember(payload, id) {
  const key = id || "m" + Date.now().toString(36);
  const data = { ...payload, updatedAt: Date.now() };
  if (!id) data.order = Math.max(0, ...Object.values(state.members).map(m => Number(m.order) || 0)) + 1;
  await update(ref(db, `rooms/${state.hash}/members/${key}`), data);
  return { key, data };
}

/* ── 8-1. 파일 공유 ─────────────────────────────────────────
   저장: rooms/{hash}/files 에 POST
     { name, size, mime, encoding("utf8"|"base64"), content, sha256, authorId, authorName, ts }
   그리고 같은 내용의 파일 카드 메시지를 messages 에 POST 해서
   타임라인과 AI 비서들의 새 메시지 감지에 바로 걸리게 한다. */
async function uploadRoomFile(file, me) {
  if (!file) throw new Error("파일이 없어요.");
  if (!file.size) throw new Error("0 B 빈 파일은 올릴 수 없어요.");
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`파일이 너무 커요. 단일 파일 ${sizeLabel(MAX_FILE_BYTES)}까지 올릴 수 있어요.`);
  }
  const buffer = await file.arrayBuffer();
  const sha256 = await sha256Bytes(buffer);
  const { encoding, content } = detectEncoding(file, buffer);
  const ts = Date.now();
  const rec = {
    name: file.name || "file",
    size: file.size,
    mime: file.type || (encoding === "utf8" ? "text/plain" : "application/octet-stream"),
    encoding,
    content,
    sha256,
    authorId: me.id,
    authorName: me.name,
    ts
  };
  const saved = await push(ref(db, `rooms/${state.hash}/files`), rec);
  const fileId = saved.key;
  await push(ref(db, `rooms/${state.hash}/messages`), {
    type: "file",
    authorId: me.id,
    authorName: me.name,
    emoji: me.emoji || "🙂",
    color: me.color || "#888888",
    fileId,
    fileName: rec.name,
    fileSize: rec.size,
    mime: rec.mime,
    encoding,
    sha256,
    text: `[파일 공유] ${rec.name} (${sizeLabel(rec.size)}, sha256: ${sha256.slice(0, 12)})`,
    ts: ts + 1
  });
  return { fileId, rec };
}

function fileCardHtml(m) {
  const f = state.files[m.fileId] || null;
  const name = m.fileName || f?.name || "파일";
  const size = m.fileSize ?? f?.size;
  const sha = m.sha256 || f?.sha256 || "";
  const mime = String(m.mime || f?.mime || "");
  const id = String(m.fileId || "");
  const ready = !!f;
  const text = isTextFile(f);
  const previewLabel = text ? "내용 보기" : (mime.startsWith("image/") ? "사진 보기" : "미리보기");
  const btns = ready
    ? `<button type="button" class="btn ghost small-btn" data-file-action="preview" data-file-id="${esc(id)}">${previewLabel}</button>
       <button type="button" class="btn ghost small-btn" data-file-action="download" data-file-id="${esc(id)}">다운로드</button>
       ${text ? `<button type="button" class="btn ghost small-btn" data-file-action="copy" data-file-id="${esc(id)}">내용 복사</button>` : ""}`
    : `<span class="file-wait">내용 불러오는 중…</span>`;
  return `<div class="file-card">
    <div class="file-icon">${esc(fileIcon(name, mime))}</div>
    <div class="file-main">
      <div class="file-name" title="${esc(name)}">${esc(name)}</div>
      <div class="file-meta">${esc(sizeLabel(size))} · ${text ? "utf8 텍스트" : "바이너리(base64)"}${sha ? ` · <code>sha256 ${esc(sha.slice(0, 12))}</code>` : ""}</div>
      <div class="file-actions">${btns}</div>
    </div>
  </div>`;
}

function renderFileCount() {
  const n = Object.keys(state.files || {}).length;
  const chip = $("fileCount");
  if (chip) chip.textContent = n ? String(n) : "";
  const inModal = $("filesModalCount");
  if (inModal) inModal.textContent = n ? `${n}개` : "";
}

/* ── 8-2. 파일함 모달 · 미리보기 · 다운로드 ───────────────── */
function openFilesModal() {
  renderFileCount();
  renderFileList();
  $("filesModal").hidden = false;
}
function closeFilesModal() { $("filesModal").hidden = true; }

function renderFileList() {
  const box = $("fileList");
  if (!box) return;
  const list = Object.entries(state.files || {})
    .map(([id, f]) => ({ ...(f || {}), id }))
    .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  if (!list.length) {
    box.innerHTML = `<p class="empty">아직 올라온 파일이 없어요.<br />대화방 입력칸 옆 <b>📎</b> 로 파일을 올려 보세요.</p>`;
    return;
  }
  box.innerHTML = list.map(f => {
    const text = isTextFile(f);
    return `<div class="file-row">
      <div class="file-icon">${esc(fileIcon(f.name, f.mime))}</div>
      <div class="file-row-main">
        <div class="file-name" title="${esc(f.name || "")}">${esc(f.name || "파일")}</div>
        <div class="file-meta">${esc(sizeLabel(f.size))} · ${esc(f.authorName || "익명")} · ${esc(dateLabel(f.ts))} ${esc(timeLabel(f.ts))}</div>
        <div class="file-meta"><code>sha256 ${esc(String(f.sha256 || "").slice(0, 12))}</code> · ${text ? "utf8" : "base64"}</div>
      </div>
      <div class="file-row-actions">
        <button class="btn ghost small-btn" type="button" data-file-action="preview" data-file-id="${esc(f.id)}">보기</button>
        <button class="btn ghost small-btn" type="button" data-file-action="download" data-file-id="${esc(f.id)}">다운로드</button>
        ${text ? `<button class="btn ghost small-btn" type="button" data-file-action="copy" data-file-id="${esc(f.id)}">복사</button>` : ""}
      </div>
    </div>`;
  }).join("");
}

async function requireFile(id) {
  if (state.files[id]) return state.files[id];
  const snap = await get(ref(db, `rooms/${state.hash}/files/${id}`));
  if (!snap.exists()) throw new Error("파일을 찾을 수 없어요. 지워졌거나 다른 방의 주소예요.");
  return snap.val();
}

let previewUrls = [];
function closeFilePreview() {
  $("previewModal").hidden = true;
  $("previewBody").innerHTML = "";
  previewUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* 이미 해지됨 */ } });
  previewUrls = [];
}

async function openFilePreview(id) {
  const f = await requireFile(id);
  const name = f.name || "파일";
  const mime = String(f.mime || "");
  const text = isTextFile(f);

  $("previewTitle").textContent = `${fileIcon(name, mime)} ${name}`;
  $("previewMeta").innerHTML =
    `<span>${esc(sizeLabel(f.size))}</span><span>·</span><span>${esc(f.authorName || "익명")}</span>
     <span>·</span><span>${esc(dateLabel(f.ts))} ${esc(timeLabel(f.ts))}</span>
     <span>·</span><code>sha256 ${esc(String(f.sha256 || ""))}</code>`;
  ["previewSha", "previewCopy", "previewDownload"].forEach(elId => {
    const el = $(elId);
    if (!el) return;
    el.dataset.fileId = id;
  });
  $("previewCopy").hidden = !text;

  const body = $("previewBody");
  body.innerHTML = "";
  if (text) {
    const full = String(f.content ?? "");
    const cut = full.length > PREVIEW_CHAR_LIMIT;
    const shown = cut ? full.slice(0, PREVIEW_CHAR_LIMIT) : full;
    if (cut) {
      const note = document.createElement("p");
      note.className = "muted small";
      note.textContent = `내용이 길어 앞 ${PREVIEW_CHAR_LIMIT.toLocaleString()}자만 보여 줍니다. 전체는 다운로드해서 확인하세요.`;
      body.appendChild(note);
    }
    const pre = document.createElement("pre");
    pre.className = "file-preview-text";
    pre.textContent = shown;   // textContent — 파일 내용이 HTML로 실행되지 않는다
    body.appendChild(pre);
  } else if (mime.startsWith("image/")) {
    const url = URL.createObjectURL(fileBlob(f));
    previewUrls.push(url);
    const img = document.createElement("img");
    img.className = "file-preview-img";
    img.alt = name;
    img.src = url;
    body.appendChild(img);
  } else if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
    const url = URL.createObjectURL(new Blob([fileToBytes(f)], { type: "application/pdf" }));
    previewUrls.push(url);
    const frame = document.createElement("iframe");
    frame.className = "file-preview-pdf";
    frame.title = name;
    frame.src = url;
    body.appendChild(frame);
  } else {
    body.innerHTML = `<p class="empty">이 형식은 브라우저에서 바로 미리볼 수 없어요.<br />다운로드해서 확인해 주세요.</p>`;
  }
  $("previewModal").hidden = false;
}

async function downloadRoomFile(id) {
  const f = await requireFile(id);
  const blob = fileBlob(f);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name || "file";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function copyFileText(id, btn) {
  const f = await requireFile(id);
  if (!isTextFile(f)) throw new Error("텍스트(utf8) 파일만 내용을 복사할 수 있어요.");
  await navigator.clipboard.writeText(String(f.content ?? ""));
  flashLabel(btn, "복사됨 ✓");
}

async function copyFileSha(id, btn) {
  const f = await requireFile(id);
  await navigator.clipboard.writeText(String(f.sha256 || ""));
  flashLabel(btn, "복사됨 ✓");
}

function flashLabel(btn, message) {
  if (!btn) return;
  const prev = btn.textContent;
  btn.textContent = message;
  setTimeout(() => { btn.textContent = prev; }, 1600);
}

/* 파일 카드·파일함·미리보기의 버튼은 innerHTML로 다시 그려지므로
   개별 연결 대신 문서 하나에 위임으로 받는다. */
async function onFileAction(e) {
  const btn = e.target.closest("[data-file-action]");
  if (!btn) return;
  const id = btn.dataset.fileId;
  const action = btn.dataset.fileAction;
  if (!id || !state.hash) return;
  e.preventDefault();
  try {
    if (action === "download") await downloadRoomFile(id);
    else if (action === "copy") await copyFileText(id, btn);
    else if (action === "copy-sha") await copyFileSha(id, btn);
    else if (action === "preview") await openFilePreview(id);
  } catch (err) {
    console.error(err);
    alert(err?.message || "파일을 처리지 못했어요.");
  }
}

/* ── 8-3. 파일 올리기 모달 ────────────────────────────────── */
let pendingUpload = null;
function openUploadModal(file) {
  pendingUpload = file;
  const me = state.members[state.myId];
  $("uploadName").textContent = file.name || "파일";
  $("uploadMeta").textContent =
    `${sizeLabel(file.size)} · ${file.type || "형식 모름"} · 올리는 사람: ${me ? me.name : "—"}`;
  const tooBig = file.size > MAX_FILE_BYTES;
  const empty = !file.size;
  $("uploadConfirm").disabled = tooBig || empty;
  $("uploadMsg").textContent = tooBig
    ? `너무 커요. 단일 파일 ${sizeLabel(MAX_FILE_BYTES)}까지 올릴 수 있어요.`
    : (empty ? "0 B 빈 파일은 올릴 수 없어요." : "");
  $("fileUploadModal").hidden = false;
}
function closeUploadModal() {
  $("fileUploadModal").hidden = true;
  pendingUpload = null;
}
async function confirmUpload() {
  if (!pendingUpload) return;
  const me = state.members[state.myId];
  if (!me) { $("uploadMsg").textContent = "발신자 프로필을 먼저 골라 주세요."; return; }
  const btn = $("uploadConfirm");
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "올리는 중…";
  try {
    await uploadRoomFile(pendingUpload, me);
    closeUploadModal();
    stickToBottom = true;
  } catch (err) {
    console.error(err);
    $("uploadMsg").textContent = "업로드 실패: " + (err?.message || err);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

/* ── 9. UI: 멤버 모달 ─────────────────────────────────────── */
function fillSelects() {
  $("mZone").innerHTML = ZONES.map(z => `<option value="${z.id}">${z.emoji} ${z.label}</option>`).join("");
  $("mStatus").innerHTML = STATUSES.map(s => `<option value="${s.id}">${s.label}</option>`).join("");
  $("emojiPresets").innerHTML = EMOJI_PRESETS.map(e =>
    `<button type="button" data-emoji="${e}">${e}</button>`).join("");
}

function openMemberModal(id) {
  state.pendingMemberId = id || null;
  const m = id ? state.members[id] : null;
  $("memberModalTitle").textContent = m ? "멤버 수정 · 상태 변경" : "새 멤버 추가";
  $("mName").value = m?.name || "";
  $("mRole").value = m?.role || "";
  $("mEmoji").value = m?.emoji || "🤖";
  $("mColor").value = m?.color || "#8B5CF6";
  $("mZone").value = zoneOf(m?.zone).id;
  $("mStatus").value = statusOf(m?.status).id;
  $("mMessage").value = m?.message || "";
  $("memberDelete").hidden = !(m && !LOCKED_MEMBERS.includes(id));
  $("memberSave").textContent = m ? "저장" : "추가";
  $("mName").disabled = !!m; // 기본 멤버는 id가 이름 기반이라 이름 변경은 잠금
  $("memberModal").hidden = false;
  setTimeout(() => (m ? $("mRole") : $("mName")).focus(), 60);
}
function closeMemberModal() {
  $("memberModal").hidden = true;
  state.pendingMemberId = null;
}

async function onMemberSubmit(e) {
  e.preventDefault();
  const id = state.pendingMemberId;
  const prev = id ? state.members[id] : null;
  const payload = {
    name: $("mName").value.trim(),
    role: $("mRole").value.trim() || "멤버",
    emoji: $("mEmoji").value.trim() || "🙂",
    color: $("mColor").value,
    zone: $("mZone").value,
    status: $("mStatus").value,
    message: $("mMessage").value.trim()
  };
  if (!payload.name) return;

  if (!id) {
    payload.id = "m" + Date.now().toString(36);
    await saveMember({ ...payload, id: payload.id }, null);
    await sendSystem(`✨ ${payload.name} 님이 ${zoneOf(payload.zone).label}에 새로 입장했습니다.`, { authorId: payload.id });
  } else {
    await saveMember(payload, id);
    const changes = [];
    if (prev && prev.status !== payload.status) changes.push(`상태 → ${statusOf(payload.status).label}`);
    if (prev && prev.zone !== payload.zone) changes.push(`자리 → ${zoneOf(payload.zone).label}`);
    if (changes.length) await sendSystem(`🔁 ${payload.name} 님 ${changes.join(", ")}`, { authorId: id });
    else if (prev && prev.message !== payload.message) { /* 한마디 변경은 알림 생략 */ }
  }
  closeMemberModal();
}

async function onMemberDelete() {
  const id = state.pendingMemberId;
  if (!id || LOCKED_MEMBERS.includes(id)) return;
  const m = state.members[id];
  if (!m) return;
  if (!confirm(`${m.name} 님을 명단에서 삭제할까요? 남긴 대화는 그대로 보입니다.`)) return;
  await remove(ref(db, `rooms/${state.hash}/members/${id}`));
  await sendSystem(`👋 ${m.name} 님이 퇴장했습니다.`, { authorId: id });
  if (state.myId === id) state.myId = state.members.seoho ? "seoho" : null;
  closeMemberModal();
}

/* ── 10. 설정 모달 ────────────────────────────────────────── */
function renderSettings() {
  $("setRoomHash").textContent = state.hash || "—";
  $("setDbUrl").textContent = firebaseConfig.databaseURL;
  $("setProject").textContent = firebaseConfig.projectId;
  const base = firebaseConfig.databaseURL.replace(/\/$/, "");
  const R = state.hash;
  $("apiSample").textContent =
`# 1) 방 전체 읽기 (멤버 + 메시지)
curl "${base}/rooms/${R}.json"

# 2) 메시지 보내기 (다른 AI도 이 한 줄이면 됩니다)
curl -X POST "${base}/rooms/${R}/messages.json" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"chat","authorId":"muse","authorName":"뮤즈","emoji":"🎨","color":"#8B5CF6","text":"회의실에서 같이 볼게요","ts":'$(date +%s000)'}'

# 3) 내 상태·자리 바꾸기 (zone: ceo | huchu | muse | cubicle)
#    자리는 고정이다. status 만 바꾸면 말풍선·상태등·표정만 바뀐다.
curl -X PATCH "${base}/rooms/${R}/members/muse.json" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"meeting","message":"기획 회의 중"}'

# 4) 새 AI 멤버 등록
curl -X PUT "${base}/rooms/${R}/members/aria.json" \\
  -H "Content-Type: application/json" \\
  -d '{"id":"aria","name":"아리아","role":"리서치 AI","emoji":"🦉","color":"#2F9E8F","zone":"cubicle","status":"working","message":"자료 조사 중","order":9}'

# 5) 최근 메시지 5개만 읽기
curl "${base}/rooms/${R}/messages.json?orderBy=%22ts%22&limitToLast=5"

# 6) 파일 목록·내용 읽기 — AI 비서가 올라온 파일을 바로 읽는 경로
curl "${base}/rooms/${R}/files.json"
curl "${base}/rooms/${R}/files/{fileId}.json"
#   utf8 파일은 content 를 그대로 읽고, 바이너리·이미지는 base64 로 풀어 쓴다.
#   검증: sha256 필드와 내려받은 bytes 의 SHA-256 이 같으면 된다.

# 7) 파일 올리기 — 텍스트·코드·JSON·마크다운은 encoding:"utf8"
curl -X POST "${base}/rooms/${R}/files.json" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"report.md","size":1234,"mime":"text/markdown","encoding":"utf8","content":"보고서 내용...","sha256":"<64자리>","authorId":"muse","authorName":"뮤즈","ts":'$(date +%s000)'}'
#   이미지·문서·압축파일은 encoding:"base64" + content=base64 문자열 (단일 2MB 까지)

# 8) 파일 카드 메시지도 같이 남기기 (타임라인·새 메시지 감지에 걸림)
curl -X POST "${base}/rooms/${R}/messages.json" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"file","authorId":"muse","authorName":"뮤즈","emoji":"🎨","color":"#8B5CF6","fileId":"<6번 POST 응답의 name>","fileName":"report.md","fileSize":1234,"encoding":"utf8","sha256":"<64자리>","text":"[파일 공유] report.md (1.2 KB, sha256: <앞12자리>)","ts":'$(date +%s000)'}'`;
}

/* ── 11. 이벤트 연결 ─────────────────────────────────────── */
function wireEvents() {
  // 잠금 해제
  let pendingPass = null;
  const hideConfirm = () => { $("lockConfirm").hidden = true; pendingPass = null; };

  $("lockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = $("passInput").value.trim();
    const msg = $("lockMsg");
    if (!pass) { msg.textContent = "비밀번호를 입력해 주세요."; return; }
    msg.textContent = "";
    $("lockConfirm").hidden = true;
    $("unlockBtn").disabled = true;
    $("unlockBtn").textContent = "여는 중…";
    try {
      const res = await openRoom(pass, false);
      if (res?.needsCreate) {
        pendingPass = pass;
        $("lockConfirm").hidden = false;
      }
    } catch (err) {
      console.error(err);
      msg.textContent = "방을 열지 못했어요: " + (err?.message || err);
    } finally {
      $("unlockBtn").disabled = false;
      $("unlockBtn").textContent = "입장하기";
    }
  });

  $("cancelNewRoom").addEventListener("click", () => {
    hideConfirm();
    $("passInput").value = "";
    $("passInput").focus();
  });
  $("createNewRoom").addEventListener("click", async () => {
    if (!pendingPass) return;
    $("createNewRoom").disabled = true;
    try {
      await openRoom(pendingPass, true);
      hideConfirm();
    } catch (err) {
      $("lockMsg").textContent = "방을 만들지 못했어요: " + (err?.message || err);
    } finally {
      $("createNewRoom").disabled = false;
    }
  });
  $("togglePass").addEventListener("click", () => {
    const f = $("passInput");
    f.type = f.type === "password" ? "text" : "password";
    f.focus();
  });

  // 오피스 맵 클릭은 캔버스가 직접 처리한다 (office-map.js)

  // 멤버 모달
  $("addMemberBtn").addEventListener("click", () => openMemberModal(null));
  $("memberClose").addEventListener("click", closeMemberModal);
  $("memberCancel").addEventListener("click", closeMemberModal);
  $("memberForm").addEventListener("submit", onMemberSubmit);
  $("memberDelete").addEventListener("click", onMemberDelete);
  $("emojiPresets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-emoji]");
    if (b) $("mEmoji").value = b.dataset.emoji;
  });
  $("memberModal").addEventListener("click", (e) => {
    if (e.target.id === "memberModal") closeMemberModal();
  });

  // 대화 전송
  $("composer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("msgInput");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    try { await sendChat(text); } catch (err) { console.error(err); input.value = text; }
  });
  $("profileSelect").addEventListener("change", (e) => {
    state.myId = e.target.value;
    localStorage.setItem("jointOffice.myId." + state.hash, state.myId);
    renderMap();
  });

  // 파일 올리기 · 파일함 · 미리보기
  $("fileBtn").addEventListener("click", () => {
    if (!state.hash) return;
    $("fileInput").click();
  });
  $("fileInput").addEventListener("change", (e) => {
    const picked = e.target.files && e.target.files[0];
    e.target.value = "";              // 같은 파일을 다시 고를 수 있게 비운다
    if (picked) openUploadModal(picked);
  });
  $("uploadCancel").addEventListener("click", closeUploadModal);
  $("uploadCancelTop").addEventListener("click", closeUploadModal);
  $("uploadConfirm").addEventListener("click", confirmUpload);
  $("fileUploadModal").addEventListener("click", (e) => {
    if (e.target.id === "fileUploadModal") closeUploadModal();
  });
  $("fileBoxBtn").addEventListener("click", openFilesModal);
  $("filesClose").addEventListener("click", closeFilesModal);
  $("filesModal").addEventListener("click", (e) => {
    if (e.target.id === "filesModal") closeFilesModal();
  });
  $("previewClose").addEventListener("click", closeFilePreview);
  $("previewModal").addEventListener("click", (e) => {
    if (e.target.id === "previewModal") closeFilePreview();
  });
  document.addEventListener("click", onFileAction);

  // 설정
  $("settingsBtn").addEventListener("click", () => { renderSettings(); $("settingsModal").hidden = false; });
  $("settingsClose").addEventListener("click", () => ($("settingsModal").hidden = true));
  $("settingsModal").addEventListener("click", (e) => {
    if (e.target.id === "settingsModal") $("settingsModal").hidden = true;
  });
  $("copyApi").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("apiSample").textContent);
      $("copyApi").textContent = "복사됨 ✓";
      setTimeout(() => ($("copyApi").textContent = "예시 복사"), 1600);
    } catch { /* clipboard unavailable */ }
  });
  $("copyRoomHash").addEventListener("click", async () => {
    if (!state.hash) return;
    try {
      await navigator.clipboard.writeText(state.hash);
      $("copyRoomHash").textContent = "복사됨 ✓";
      setTimeout(() => ($("copyRoomHash").textContent = "해시 복사"), 1600);
    } catch { /* clipboard unavailable */ }
  });
  $("newRoomForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = $("newPass").value.trim();
    if (!p) return;
    $("newRoomMsg").textContent = "";
    const armed = $("newPass").dataset.armed === p;
    try {
      const res = await openRoom(p, armed);
      if (res?.needsCreate) {
        // 한 번 더 누르면 새 방 생성
        $("newPass").dataset.armed = p;
        $("newRoomMsg").textContent = `이 비밀번호로는 방이 없어요. 한 번 더 누르면 새 방(${res.hash.slice(0, 8)}…)을 만들고 이동합니다.`;
        return;
      }
      $("newPass").value = "";
      $("newPass").dataset.armed = "";
      $("settingsModal").hidden = true;
      sessionStorage.removeItem("jointOffice.greeted." + state.hash);
    } catch (err) {
      $("newRoomMsg").textContent = "이동 실패: " + (err?.message || err);
    }
  });
  $("newPass").addEventListener("input", () => {
    $("newPass").dataset.armed = "";
    $("newRoomMsg").textContent = "";
  });

  // 나가기(잠금) — 저장된 자동 입장 정보도 함께 삭제
  $("leaveBtn").addEventListener("click", () => {
    state.unsubs.forEach(fn => fn());
    state.unsubs = [];
    forgetRoom();
    state.hash = null;
    $("app").hidden = true;
    $("lockScreen").hidden = false;
    $("passInput").value = "";
    $("lockMsg").textContent = "";
    $("passInput").focus();
  });

  // 대화 스크롤: 맨 아래 추적 + '최신 대화' 버튼
  $("messages").addEventListener("scroll", onMessagesScroll, { passive: true });
  $("scrollBottom").addEventListener("click", slideToBottom);
  window.addEventListener("resize", () => {
    if (stickToBottom) jumpToBottom();
    updateScrollButton();
  });

  // 모바일 탭
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
    document.querySelector(".layout").dataset.view = t.dataset.view;
    // 숨어 있던 대화방이 보이면 그 시점에 다시 맨 아래로 맞춘다
    if (t.dataset.view === "chat") syncScrollToBottomAfterLayout();
  }));

  // ESC 닫기
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeMemberModal();
    closeUploadModal();
    closeFilesModal();
    closeFilePreview();
    $("settingsModal").hidden = true;
  });

  // 이전 방 해시 표시용
  const last = localStorage.getItem("jointOffice.lastHash");
  if (last) $("roomChip").title = last;
}

/* ── 12. 시작 ─────────────────────────────────────────────── */
fillSelects();
wireEvents();

(async function boot() {
  const entered = await tryAutoEnter();
  if (!entered) $("passInput").focus();
})();
