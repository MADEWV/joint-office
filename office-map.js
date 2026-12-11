/* ─────────────────────────────────────────────────────────────
   office-map.js · 합동 비서실 2D 탑뷰 오피스 맵 엔진 (회사형 배치)
   - HTML5 Canvas, 월드 좌표 기준
     · wide   가로 배치 1000×800   (데스크톱)
     · square 정사각   1000×960
     · tall   세로 배치  780×1040  (모바일)
   - 배치: 대표실 1(서호 님) · 후추 전용 데스크 1(넓은 팀장 책상) ·
           칸막이(파티션)로 나뉜 개별 큐비클 좌석(뮤즈·키링·배추 등)
   - 라운지·자유 AI 좌석·회의실 이동은 없다. 모든 멤버는 자기 의자에 고정.
     책상은 언제나 의자 아래(앞)에 있고, 캐릭터는 그 책상·모니터를 내려다본다.
     상태(working/idle/meeting/rest/offline)는 말풍선·상태등·표정으로만 표현한다.
   - 기존 members/{id} 스키마(zone·status·message)와 호환:
     은퇴한 구역(flex·lounge·meeting …)이 들어와도 자리를 잃거나 움직이지 않는다.
   ───────────────────────────────────────────────────────────── */

const CELL = 10;
const WALL_T = 12;
const PART_T = 7;
const CHAIR_INSET = 38;

export const ZONE_LABELS = {
  ceo: "대표실",
  huchu: "후추 데스크",
  muse: "뮤즈 자리",
  cubicle: "큐비클 좌석"
};
const ZONE_ACCENT = {
  ceo: "#e4572e", huchu: "#2f9e8f", muse: "#8b5cf6", cubicle: "#7b8794"
};
const ZONE_IDS = Object.keys(ZONE_LABELS);

/* ── 배치도 ───────────────────────────────────────────────────
   areas : 바닥 구역(대표실·후추 데스크·오픈 오피스). open:true 는 벽 없이 트인 구역
   doors : [구역, 면, 위치(0~1), 폭]
   glass : 유리벽으로 마감할 면
   cubicles : 칸막이 큐비클 상자 (책상은 항상 상자 아래쪽, 의자는 그 위——
              모두 책상·모니터를 마주 보고 앉는다)
   nook / strip : 복사·비품 코너, 창가 수납 가구 띠              */
const LAYOUTS = {
  wide: {
    w: 1000, h: 800,
    areas: [
      { id: "ceo",   label: "대표실",     x: 0,   y: 0,   w: 590,  h: 300, floor: "woodDark" },
      { id: "huchu", label: "후추 데스크", x: 590, y: 0,   w: 410,  h: 300, floor: "wood" },
      { id: "open",  label: "오픈 오피스", x: 0,   y: 300, w: 1000, h: 500, floor: "carpet", open: true }
    ],
    doors: [
      ["ceo", "bottom", 0.50, 80],
      ["huchu", "bottom", 0.62, 96]
    ],
    glass: [["ceo", "bottom"], ["huchu", "bottom"]],
    windows: [
      ["ceo", "top", 0.18, 0.82], ["ceo", "left", 0.24, 0.74],
      ["huchu", "top", 0.08, 0.44], ["huchu", "top", 0.52, 0.90], ["huchu", "right", 0.26, 0.78],
      ["open", "bottom", 0.05, 0.30], ["open", "bottom", 0.36, 0.64], ["open", "bottom", 0.70, 0.95],
      ["open", "left", 0.32, 0.80], ["open", "right", 0.32, 0.80]
    ],
    cubicles: [
      { zone: "muse",    x: 8,   y: 412, w: 322, h: 132, desk: "top" },
      { zone: "cubicle", x: 338, y: 412, w: 322, h: 132, desk: "top" },
      { zone: "cubicle", x: 668, y: 412, w: 322, h: 132, desk: "top" },
      { zone: "cubicle", x: 8,   y: 658, w: 322, h: 132, desk: "bottom" },
      { zone: "cubicle", x: 338, y: 658, w: 322, h: 132, desk: "bottom" }
    ],
    nook: { x: 668, y: 658, w: 322, h: 132 }
  },
  square: {
    w: 1000, h: 960,
    areas: [
      { id: "ceo",   label: "대표실",     x: 0,   y: 0,   w: 590,  h: 330, floor: "woodDark" },
      { id: "huchu", label: "후추 데스크", x: 590, y: 0,   w: 410,  h: 330, floor: "wood" },
      { id: "open",  label: "오픈 오피스", x: 0,   y: 330, w: 1000, h: 630, floor: "carpet", open: true }
    ],
    doors: [
      ["ceo", "bottom", 0.50, 80],
      ["huchu", "bottom", 0.62, 96]
    ],
    glass: [["ceo", "bottom"], ["huchu", "bottom"]],
    windows: [
      ["ceo", "top", 0.18, 0.82], ["ceo", "left", 0.24, 0.74],
      ["huchu", "top", 0.08, 0.44], ["huchu", "top", 0.52, 0.90], ["huchu", "right", 0.26, 0.78],
      ["open", "bottom", 0.05, 0.30], ["open", "bottom", 0.36, 0.64], ["open", "bottom", 0.70, 0.95],
      ["open", "left", 0.30, 0.82], ["open", "right", 0.30, 0.82]
    ],
    cubicles: [
      { zone: "muse",    x: 8,   y: 452, w: 322, h: 136, desk: "top" },
      { zone: "cubicle", x: 338, y: 452, w: 322, h: 136, desk: "top" },
      { zone: "cubicle", x: 668, y: 452, w: 322, h: 136, desk: "top" },
      { zone: "cubicle", x: 8,   y: 712, w: 322, h: 136, desk: "bottom" },
      { zone: "cubicle", x: 338, y: 712, w: 322, h: 136, desk: "bottom" }
    ],
    nook: { x: 668, y: 712, w: 322, h: 136 },
    strip: { x: 0, y: 872, w: 1000, h: 88 }
  },
  tall: {
    w: 780, h: 1040,
    areas: [
      { id: "ceo",   label: "대표실",     x: 0, y: 0,   w: 780, h: 330, floor: "woodDark" },
      { id: "huchu", label: "후추 데스크", x: 0, y: 330, w: 780, h: 240, floor: "wood" },
      { id: "open",  label: "오픈 오피스", x: 0, y: 570, w: 780, h: 470, floor: "carpet", open: true }
    ],
    doors: [
      ["ceo", "bottom", 0.50, 84],
      ["huchu", "bottom", 0.50, 96]
    ],
    glass: [["ceo", "bottom"], ["huchu", "bottom"]],
    windows: [
      ["ceo", "top", 0.16, 0.84], ["ceo", "left", 0.22, 0.78], ["ceo", "right", 0.22, 0.78],
      ["open", "bottom", 0.06, 0.42], ["open", "bottom", 0.52, 0.94],
      ["open", "left", 0.34, 0.80], ["open", "right", 0.34, 0.80]
    ],
    cubicles: [
      { zone: "muse",    x: 6,   y: 628, w: 378, h: 136, desk: "top" },
      { zone: "cubicle", x: 390, y: 628, w: 384, h: 136, desk: "top" },
      { zone: "cubicle", x: 6,   y: 828, w: 250, h: 136, desk: "bottom" },
      { zone: "cubicle", x: 262, y: 828, w: 250, h: 136, desk: "bottom" },
      { zone: "cubicle", x: 518, y: 828, w: 256, h: 136, desk: "bottom" }
    ],
    strip: { x: 0, y: 976, w: 780, h: 64 }
  }
};

/* ── 색 ───────────────────────────────────────────────────── */
const C = {
  woodA: "#e8cda4", woodB: "#e2c69a", woodLine: "#d2b183",
  carpetA: "#efe5d2", carpetB: "#e9deca",
  wallTop: "#ddcab0", wallBody: "#bda184", wallEdge: "#96805f", wallShadow: "rgba(96,74,50,.18)",
  deskTop1: "#e3bc8c", deskTop2: "#cfa774", deskEdge: "#a97e4f",
  deskLight1: "#f5f2ea", deskLight2: "#e4dfd3", deskLightEdge: "#b4ab99",
  chair: "#8f93a3",
  partA: "#cdc2b1", partB: "#a99e8c", partEdge: "#877c6b", partTop: "#ded5c6",
  plant: "#4f8f5d", pot: "#cf8b62",
  rug: "#f2e2c8", rugEdge: "#e2caa6"
};

/* ── 작은 유틸 ─────────────────────────────────────────────── */
function rrPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
function fillRR(ctx, x, y, w, h, r, fill, stroke, lw = 1) {
  rrPath(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function shade(hex, amt) {
  const h = String(hex || "#888888").replace("#", "");
  const n = h.length === 3 ? h.split("").map(c => c + c).join("") : h.padEnd(6, "8").slice(0, 6);
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rgba(hex, a) {
  const h = String(hex || "#888888").replace("#", "");
  const n = h.length === 3 ? h.split("").map(c => c + c).join("") : h.padEnd(6, "8").slice(0, 6);
  return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a})`;
}

/* 가구 그리기 프리미티브 ------------------------------------- */
function drawDesk(ctx, x, y, w, h, tone = "wood") {
  const light = tone === "white";
  const exec = tone === "exec";
  fillRR(ctx, x + 2, y + 5, w, h, 6, "rgba(80,58,36,.15)");
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (exec) { g.addColorStop(0, "#b1855a"); g.addColorStop(1, "#8f6742"); }
  else { g.addColorStop(0, light ? C.deskLight1 : C.deskTop1); g.addColorStop(1, light ? C.deskLight2 : C.deskTop2); }
  fillRR(ctx, x, y, w, h, 6, g, exec ? "#6f4d30" : (light ? C.deskLightEdge : C.deskEdge), 1.3);
  ctx.fillStyle = "rgba(255,255,255,.30)";
  ctx.fillRect(x + 4, y + 2.5, w - 8, 2);
  ctx.fillStyle = exec ? "rgba(60,40,24,.35)" : (light ? "rgba(150,143,128,.22)" : "rgba(150,110,66,.30)");
  ctx.fillRect(x + 4, y + h - 3.5, w - 8, 2);
}
function drawMonitor(ctx, x, y, w, h) {
  fillRR(ctx, x + w / 2 - 3.5, y + h * 0.55, 7, h * 0.4, 2.5, "rgba(70,55,40,.35)");
  fillRR(ctx, x, y, w, h, 3, "#3b3f49", "#2b2e36", 1);
  fillRR(ctx, x + 2, y + 2, w - 4, h - 4, 2, "#5ea9d0");
  ctx.fillStyle = "rgba(255,255,255,.55)";
  ctx.fillRect(x + 3, y + 3, w - 6, 1.6);
  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.fillRect(x + 3, y + h - 4.5, w - 6, 1.4);
}
function drawChair(ctx, cx, cy, s, color, facing) {
  const w = s, h = s * 0.9;
  fillRR(ctx, cx - w / 2 + 1, cy - h / 2 + 3, w, h, 6, "rgba(70,55,40,.14)");
  fillRR(ctx, cx - w / 2, cy - h / 2, w, h, 6, color, shade(color, -0.4), 1);
  fillRR(ctx, cx - w / 2 + 3, cy - h / 2 + 3, w - 6, h - 6, 4, shade(color, 0.2));
  const t = 3.6;
  const back = shade(color, -0.22);
  if (facing === "up") fillRR(ctx, cx - w / 2, cy + h / 2 - t + 1, w, t, 2, back);
  else if (facing === "left") fillRR(ctx, cx + w / 2 - t + 1, cy - h / 2, t, h, 2, back);
  else if (facing === "right") fillRR(ctx, cx - w / 2 - 1, cy - h / 2, t, h, 2, back);
  else fillRR(ctx, cx - w / 2, cy - h / 2 - 1, w, t, 2, back);
}
function drawPlant(ctx, cx, cy, r) {
  ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.45, r * 0.95, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(70,55,40,.14)"; ctx.fill();
  for (let i = 0; i < 7; i++) {
    const ang = -Math.PI / 2 + (i - 3) * 0.44;
    const len = r * (0.82 + (i % 3) * 0.13);
    const ex = cx + Math.cos(ang) * len, ey = cy + Math.sin(ang) * len * 0.95;
    ctx.beginPath();
    ctx.ellipse((cx + ex) / 2, (cy + ey) / 2, len * 0.4, len * 0.24, ang, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? C.plant : "#437d51";
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = C.pot; ctx.fill();
  ctx.strokeStyle = "#a96b47"; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "#7a4a30"; ctx.fill();
}
function drawShelf(ctx, x, y, w, h) {
  fillRR(ctx, x + 2, y + 4, w, h, 4, "rgba(70,55,40,.13)");
  fillRR(ctx, x, y, w, h, 4, "#b98a5c", "#8e6540", 1.2);
  fillRR(ctx, x + 3, y + 3, w - 6, h - 6, 2, "#e9d7bd");
  const books = ["#c8553d", "#4f7d8c", "#d9a441", "#7a9e6a", "#8b6fb0", "#cf7a52"];
  if (h >= w) {
    let yy = y + 5;
    while (yy < y + h - 7) {
      const bh = Math.min(h - (yy - y) - 6, 8);
      ctx.fillStyle = books[Math.floor(yy) % books.length];
      ctx.fillRect(x + 4.5, yy, w - 9, bh - 1.4);
      yy += 9;
    }
  } else {
    let xx = x + 5;
    while (xx < x + w - 7) {
      const bw = Math.min(w - (xx - x) - 6, 7);
      ctx.fillStyle = books[Math.floor(xx) % books.length];
      ctx.fillRect(xx, y + 4.5, bw - 1.4, h - 9);
      xx += 8;
    }
  }
}
function drawCatTower(ctx, cx, cy, r) {
  ctx.beginPath(); ctx.ellipse(cx + 1, cy + 3, r * 0.98, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(70,55,40,.14)"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.92, r * 0.74, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#e2c096"; ctx.fill();
  ctx.strokeStyle = "#b78f62"; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = "#cda87c"; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = "#7a5a3c"; ctx.fill();
  // 고양이 장난감 공
  ctx.beginPath(); ctx.arc(cx + r * 0.78, cy - r * 0.55, r * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = "#e4572e"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx - r * 0.7, cy + r * 0.55, r * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = "#5b8ec9"; ctx.fill();
}
function drawPrinter(ctx, x, y, w, h) {
  fillRR(ctx, x + 2, y + 4, w, h, 3, "rgba(70,55,40,.13)");
  fillRR(ctx, x, y, w, h, 3, "#dcd8d0", "#a8a49c", 1);
  fillRR(ctx, x + 3, y + 3, w - 6, h * 0.36, 1, "#c3bfb7");
  ctx.fillStyle = "#fbfaf7"; ctx.fillRect(x + w * 0.3, y + h * 0.12, w * 0.4, h * 0.22);
  ctx.fillStyle = "#8f938f";
  ctx.fillRect(x + w * 0.18, y + h * 0.62, w * 0.16, 3);
  ctx.fillStyle = "#4fbf7a";
  ctx.beginPath(); ctx.arc(x + w * 0.82, y + h * 0.7, 2, 0, 7); ctx.fill();
}
function drawCabinet(ctx, x, y, w, h) {
  fillRR(ctx, x + 2, y + 4, w, h, 3, "rgba(70,55,40,.13)");
  fillRR(ctx, x, y, w, h, 3, "#cfc7b8", "#a79d8c", 1);
  fillRR(ctx, x + 3, y + 3, w - 6, h - 6, 2, "#eae4d8");
  ctx.strokeStyle = "rgba(160,150,134,.6)"; ctx.lineWidth = 0.9;
  const rows = h >= w ? 3 : 2;
  for (let i = 1; i < rows; i++) {
    const yy = y + (h * i) / rows;
    ctx.beginPath(); ctx.moveTo(x + 5, yy); ctx.lineTo(x + w - 5, yy); ctx.stroke();
  }
  ctx.fillStyle = "rgba(120,110,96,.55)";
  for (let i = 0; i < rows; i++) {
    ctx.fillRect(x + w * 0.42, y + (h * (i + 0.5)) / rows - 1, w * 0.16, 2);
  }
}
function drawPartition(ctx, x, y, w, h) {
  const vertical = h > w;
  fillRR(ctx, x + 1.5, y + 2.5, w, h, 2.5, "rgba(70,55,40,.13)");
  fillRR(ctx, x, y, w, h, 2.5, C.partB, C.partEdge, 1);
  ctx.fillStyle = C.partTop;
  if (vertical) ctx.fillRect(x + 1.6, y + 1.6, Math.max(1.8, w * 0.42), h - 3.2);
  else ctx.fillRect(x + 1.6, y + 1.6, w - 3.2, Math.max(1.8, h * 0.42));
  // 패브릭 결
  ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 0.8;
  if (vertical) {
    for (let yy = y + 8; yy < y + h - 4; yy += 12) {
      ctx.beginPath(); ctx.moveTo(x + 1.5, yy); ctx.lineTo(x + w - 1.5, yy); ctx.stroke();
    }
  } else {
    for (let xx = x + 10; xx < x + w - 4; xx += 14) {
      ctx.beginPath(); ctx.moveTo(xx, y + 1.5); ctx.lineTo(xx, y + h - 1.5); ctx.stroke();
    }
  }
}
function drawPalette(ctx, x, y, s) {
  ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.66, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = "#e7cba4"; ctx.fill();
  ctx.strokeStyle = "#b78a56"; ctx.lineWidth = 1; ctx.stroke();
  const dots = ["#e4572e", "#e8a13c", "#5b8ec9", "#6f9e6a", "#8b5cf6"];
  dots.forEach((c, i) => {
    const a = -2.4 + i * 0.5;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.36, s * 0.14, 0, 7);
    ctx.fillStyle = c; ctx.fill();
  });
}
function drawBrushCup(ctx, x, y, s) {
  ctx.beginPath(); ctx.arc(x, y, s * 0.5, 0, 7);
  ctx.fillStyle = "#cfd6db"; ctx.fill();
  ctx.strokeStyle = "#a7aeb3"; ctx.stroke();
  const cols = ["#b9743f", "#4f6d8c", "#8a5f9e"];
  cols.forEach((c, i) => {
    ctx.strokeStyle = c; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.16 + i * s * 0.16, y + s * 0.1);
    ctx.lineTo(x - s * 0.1 + i * s * 0.16, y - s * 0.5);
    ctx.stroke();
  });
}
function drawMug(ctx, x, y, s) {
  ctx.beginPath(); ctx.arc(x, y, s, 0, 7);
  ctx.fillStyle = "#f7f2e8"; ctx.fill();
  ctx.strokeStyle = "#cabfa9"; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, 7);
  ctx.fillStyle = "#6d4a33"; ctx.fill();
}
function drawKeyboard(ctx, x, y, w, h) {
  fillRR(ctx, x, y, w, h, 2, "#e9e4dc", "#bdb6aa", 0.8);
  ctx.fillStyle = "rgba(150,144,134,.55)";
  for (let i = 0; i < 3; i++) ctx.fillRect(x + 2, y + 2 + i * (h - 4) / 3, w - 4, 1);
}
function drawCooler(ctx, x, y, w, h) {
  fillRR(ctx, x + 2, y + 4, w, h, 3, "rgba(70,55,40,.13)");
  fillRR(ctx, x, y, w, h, 3, "#eef2f4", "#b7c2c8", 1);
  fillRR(ctx, x + 3, y + h * 0.45, w - 6, h * 0.5, 2, "#f7fafb");
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h * 0.24, w * 0.36, h * 0.19, 0, 0, 7);
  ctx.fillStyle = "#bfe0ef"; ctx.fill();
  ctx.strokeStyle = "#94b9cb"; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h * 0.24, w * 0.20, h * 0.10, 0, 0, 7);
  ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.fill();
  ctx.fillStyle = "#8aa7b5";
  ctx.fillRect(x + w * 0.30, y + h * 0.62, w * 0.16, 3);
  ctx.fillRect(x + w * 0.56, y + h * 0.62, w * 0.16, 3);
}

/* ── 맵 클래스 ─────────────────────────────────────────────── */
export class OfficeMap {
  constructor({ canvas, wrap, onSelect, getMyId, statuses }) {
    this.canvas = canvas;
    this.wrap = wrap;
    this.ctx = canvas.getContext("2d");
    this.onSelect = onSelect || (() => {});
    this.getMyId = getMyId || (() => null);
    this.statusMap = {};
    (statuses || []).forEach(s => { this.statusMap[s.id] = s.color; });

    this.actors = new Map();
    this.layoutName = null;
    this.world = { w: 1000, h: 800 };
    this.sx = 1; this.sy = 1;
    this.offsetX = 0; this.offsetY = 0;
    this.dpr = 1; this.cssW = 0; this.cssH = 0;
    this.hover = null;
    this._wrapCache = new Map();
    this._last = 0;
    this._now = performance.now();

    this._bindPointer();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.wrap);
    window.addEventListener("resize", () => this.resize());
    this.resize();
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  /* ── 크기 / 배치 ───────────────────────────────────────── */
  resize() {
    const w = this.wrap.clientWidth, h = this.wrap.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const aspect = w / h;
    const name = aspect < 0.97 ? "tall" : aspect < 1.16 ? "square" : "wide";
    const sizeChanged = Math.abs(w - this.cssW) > 1 || Math.abs(h - this.cssH) > 1 || dpr !== this.dpr;
    if (name === this.layoutName && !sizeChanged) return;
    this.dpr = dpr; this.cssW = w; this.cssH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.setLayout(name);
  }

  setLayout(name) {
    this.layoutName = name;
    const L = LAYOUTS[name] || LAYOUTS.wide;
    this.L = L;
    this.world = { w: L.w, h: L.h };
    this.areas = L.areas.map(a => ({ ...a }));
    this.areaById = {};
    this.areas.forEach(a => { this.areaById[a.id] = a; });

    this.seats = {};
    ZONE_IDS.forEach(z => { this.seats[z] = []; });
    this.solids = [];
    this.items = [];
    this.decals = [];
    this.walls = [];
    this.doors = [];
    this.windows = [];
    this.glass = [];

    this.buildFurniture();
    this.buildWalls();
    this.buildWindows();
    this.buildGrid();
    this.validateSeats();

    const pad = 0.985;
    const rawX = (this.cssW / this.world.w) * pad;
    const rawY = (this.cssH / this.world.h) * pad;
    const fit = Math.min(rawX, rawY) / Math.max(rawX, rawY);
    if (fit >= 0.9) {
      // 거의 맞으면 남는 자리를 채운다(최대 10% 늘어남 — 눈에 띄지 않음)
      this.sx = rawX; this.sy = rawY;
    } else {
      this.sx = this.sy = Math.min(rawX, rawY);
    }
    this.offsetX = (this.cssW - this.world.w * this.sx) / 2;
    this.offsetY = (this.cssH - this.world.h * this.sy) / 2;
    this.renderBackground();
    this._wrapCache.clear();

    // 배치가 바뀌면 각자의 의자로 다시 앉힌다 (움직이지 않고 즉시)
    this.reassignSeats();
  }

  /* ── 가구 배치 ─────────────────────────────────────────── */
  buildFurniture() {
    for (const a of this.areas) {
      if (a.id === "ceo") this.furnCeo(a);
      else if (a.id === "huchu") this.furnHuchu(a);
      else if (a.id === "open") this.furnOpen(a);
    }
  }

  addItem(fn) { this.items.push({ draw: fn }); }
  addSolid(x, y, w, h) { this.solids.push({ x, y, w, h }); }
  addSeat(zone, x, y, face, key, plate, led) {
    if (!this.seats[zone]) this.seats[zone] = [];
    const s = { x, y, face, key, zone, sit: true, plate: plate || null, led: led || null };
    this.seats[zone].push(s);
    return s;
  }

  /* 대표실 — 서호 님 전용 (후추 데스크보다 확실히 큰 방·책상·러그) */
  furnCeo(R) {
    const cx = R.x + R.w * 0.5;
    // 의자가 위(창가 쪽), 책상이 그 아래 — 앉아서 모니터를 내려다보는 구도
    const chairY = R.y + R.h * 0.34;
    const dw = Math.min(R.w * 0.68, 420);
    const dh = Math.min(R.h * 0.25, 78);
    const dx = cx - dw / 2;
    const dy = chairY + CHAIR_INSET;

    // 큰 사각 러그 + 이중 테두리 (격식 있는 대표실)
    const rugW = Math.min(R.w * 0.86, dw + 120), rugH = R.h * 0.60;
    const rugX = cx - rugW / 2, rugY = R.y + R.h * 0.24;
    this.decals.push({ draw: ctx => {
      fillRR(ctx, rugX, rugY, rugW, rugH, 12, C.rug, C.rugEdge, 1.6);
      fillRR(ctx, rugX + 7, rugY + 7, rugW - 14, rugH - 14, 9,
        "rgba(255,255,255,.30)", "rgba(214,186,148,.55)", 1);
      fillRR(ctx, rugX + 13, rugY + 13, rugW - 26, rugH - 26, 7, "rgba(244,231,210,.55)");
    }});

    this.addItem(ctx => {
      drawDesk(ctx, dx, dy, dw, dh, "exec");
      // 가죽 책상 패드 위에 듀얼 모니터·키보드
      fillRR(ctx, cx - dw * 0.40, dy + dh * 0.30, dw * 0.80, dh * 0.62, 4,
        "rgba(58,72,64,.26)", "rgba(40,52,46,.30)", 1);
      drawMonitor(ctx, dx + dw * 0.12, dy + dh * 0.56, dw * 0.28, dh * 0.40);
      drawMonitor(ctx, dx + dw * 0.60, dy + dh * 0.56, dw * 0.28, dh * 0.40);
      drawKeyboard(ctx, cx - dw * 0.16, dy + dh * 0.14, dw * 0.32, dh * 0.15);
      drawMug(ctx, dx + dw * 0.07, dy + dh * 0.16, Math.min(7, dh * 0.13));
      // 서류 트레이
      fillRR(ctx, dx + dw * 0.86, dy + dh * 0.14, dw * 0.09, dh * 0.26, 1.5,
        "#f6ecd9", "#d5c3a2", 0.8);
    });
    this.addSolid(dx, dy, dw, dh);

    // 대표 의자 — 큰 가죽 의자 (책상을 마주 봄)
    this.addItem(ctx => drawChair(ctx, cx, chairY, Math.min(32, R.w * 0.09), "#6f5a45", "down"));
    this.addSeat("ceo", cx, chairY, "down", "ceo-chair",
      { x: dx + dw - 78, y: dy + dh - 15, w: 68, h: 11 },
      { x: cx + 21, y: chairY - 10 });

    // 책장 · 화분 · 방문객 의자 2 · 사이드 테이블
    const sw = Math.min(32, R.w * 0.10), sh = R.h * 0.36;
    this.addItem(ctx => drawShelf(ctx, R.x + 16, R.y + R.h * 0.26, sw, sh));
    this.addSolid(R.x + 16, R.y + R.h * 0.26, sw, sh);

    const gs = Math.min(22, R.w * 0.07);
    const gy = R.y + R.h * 0.88;
    this.addItem(ctx => {
      drawPlant(ctx, R.x + R.w - 28, R.y + R.h - 34, Math.min(17, R.w * 0.05) + 4);
      // 방문객 의자 2개 — 대표 책상을 마주 보도록(등받이가 아래쪽)
      drawChair(ctx, R.x + R.w * 0.30, gy, gs, "#a9a294", "up");
      drawChair(ctx, R.x + R.w * 0.44, gy, gs, "#a9a294", "up");
      // 사이드 테이블
      const tx = R.x + R.w * 0.79, ty = gy + 2;
      ctx.beginPath(); ctx.ellipse(tx, ty, 13, 11, 0, 0, 7);
      ctx.fillStyle = "rgba(70,55,40,.13)"; ctx.fill();
      ctx.beginPath(); ctx.ellipse(tx, ty - 1, 12, 10, 0, 0, 7);
      ctx.fillStyle = "#c9a87c"; ctx.fill();
      ctx.strokeStyle = "#9c7a52"; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(tx, ty - 1, 5, 4, 0, 0, 7);
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fill();
    });
    this.addSolid(R.x + R.w - 40, R.y + R.h - 46, 26, 26);
    this.addSolid(R.x + R.w * 0.79 - 14, gy - 10, 28, 24);
  }

  /* 후추 데스크 — 팀장급 책상 + 캣타워 (대표실보다 작게) */
  furnHuchu(R) {
    const cx = R.x + R.w * 0.46;
    const dw = Math.min(R.w * 0.56, 300);
    const dh = Math.min(R.h * 0.27, 80);
    // 방이 낮으면(모바일 tall) 책상을 방 아래쪽에 붙여 캐릭터·말풍선 자리를 확보
    const chairY = R.h < 270
      ? R.y + R.h - dh - CHAIR_INSET - 20
      : R.y + R.h * 0.40;
    const dx = cx - dw / 2;
    const dy = chairY + CHAIR_INSET;

    this.decals.push({ draw: ctx => {
      fillRR(ctx, dx - 22, chairY - 26, dw + 44, dh + 82, 11, "#eef6f1", "#d5e7dd", 1.2);
      fillRR(ctx, dx - 15, chairY - 19, dw + 30, dh + 68, 7, "rgba(255,255,255,.34)");
    }});

    this.addItem(ctx => {
      drawDesk(ctx, dx, dy, dw, dh, "wood");
      drawMonitor(ctx, dx + dw * 0.07, dy + dh * 0.52, dw * 0.26, dh * 0.40);
      drawMonitor(ctx, dx + dw * 0.37, dy + dh * 0.52, dw * 0.26, dh * 0.40);
      drawKeyboard(ctx, cx - dw * 0.14, dy + dh * 0.12, dw * 0.28, dh * 0.15);
      drawMug(ctx, dx + dw * 0.90, dy + dh * 0.14, Math.min(8, dh * 0.14));
      // 서류 트레이
      fillRR(ctx, dx + dw * 0.68, dy + dh * 0.10, dw * 0.14, dh * 0.24, 1.5, "#f3e6cf", "#d3c1a2", 0.8);
      // 후추 스티커
      ctx.font = "700 9px 'Noto Sans KR',sans-serif";
      ctx.fillStyle = "#2f9e8f";
      ctx.fillText("🐾", dx + dw * 0.06, dy + dh * 0.36);
    });
    this.addSolid(dx, dy, dw, dh);

    this.addItem(ctx => drawChair(ctx, cx, chairY, Math.min(28, R.w * 0.045), "#87a9a2", "down"));
    this.addSeat("huchu", cx, chairY, "down", "huchu-chair",
      { x: dx + dw - 74, y: dy + dh - 15, w: 58, h: 11 },
      { x: cx + 19, y: chairY - 9 });

    // 옆 서랍장 — 방 오른쪽 위 (캣타워와 겹치지 않게)
    const cw = Math.min(52, R.w * 0.09), chh = Math.min(96, R.h * 0.32);
    this.addItem(ctx => drawCabinet(ctx, R.x + R.w - 28 - cw, R.y + 16, cw, chh));
    this.addSolid(R.x + R.w - 28 - cw, R.y + 16, cw, chh);

    // 왼쪽 벽 책장
    const sw = Math.min(28, R.w * 0.045), sh = R.h * 0.40;
    this.addItem(ctx => drawShelf(ctx, R.x + 16, R.y + R.h * 0.20, sw, sh));
    this.addSolid(R.x + 16, R.y + R.h * 0.20, sw, sh);

    // 캣타워 · 캣베드 · 밥그릇 코너
    const tx = R.x + R.w - 68, ty = R.y + R.h - 58;
    this.addItem(ctx => {
      ctx.beginPath(); ctx.ellipse(tx - 58, ty + 16, 26, 16, 0, 0, 7);
      ctx.fillStyle = "rgba(232,205,176,.55)"; ctx.fill();
      ctx.strokeStyle = "rgba(200,168,135,.5)"; ctx.lineWidth = 1.2; ctx.stroke();
      drawCatTower(ctx, tx, ty, Math.min(30, R.w * 0.045));
      // 캣베드
      ctx.beginPath(); ctx.ellipse(tx - 58, ty + 16, 17, 10, 0, 0, 7);
      ctx.fillStyle = "#f6e7d6"; ctx.fill();
      ctx.strokeStyle = "#d8bfa4"; ctx.lineWidth = 1; ctx.stroke();
      // 밥그릇 · 물그릇
      [0, 1].forEach(i => {
        ctx.beginPath();
        ctx.arc(tx + 30 + i * 16, ty + 34, 6, 0, 7);
        ctx.fillStyle = i ? "#cfe3ec" : "#e8d6bd";
        ctx.fill();
        ctx.strokeStyle = "rgba(150,130,105,.5)"; ctx.lineWidth = 0.8; ctx.stroke();
      });
    });
    this.addSolid(tx - 26, ty - 26, 52, 52);

    // 화분
    this.addItem(ctx => drawPlant(ctx, R.x + R.w * 0.14, R.y + R.h - 30, Math.min(15, R.w * 0.03) + 4));
    this.addSolid(R.x + R.w * 0.14 - 14, R.y + R.h - 44, 28, 28);
  }

  /* 오픈 오피스 — 칸막이 큐비클 + 복사 코너 */
  furnOpen(R) {
    const rugH = Math.min(38, R.h * 0.10);
    this.decals.push({ draw: ctx => {
      fillRR(ctx, R.x + R.w * 0.04, R.y + 16, R.w * 0.92, rugH, 8, "rgba(214,170,124,.26)");
      ctx.strokeStyle = "rgba(184,140,96,.32)"; ctx.lineWidth = 1.6;
      rrPath(ctx, R.x + R.w * 0.04 + 5, R.y + 21, R.w * 0.92 - 10, rugH - 10, 5);
      ctx.stroke();
    }});

    for (const c of (this.L.cubicles || [])) this.addCubicle(c);
    if (this.L.nook) this.furnNook(this.L.nook);
    if (this.L.strip) this.furnStrip(this.L.strip);

    // 큐비클 줄 사이 통로 소품
    const tops = (this.L.cubicles || []).filter(c => c.desk === "top");
    const bots = (this.L.cubicles || []).filter(c => c.desk === "bottom");
    if (tops.length && bots.length) {
      const aY = Math.max(...tops.map(c => c.y + c.h));
      const bY = Math.min(...bots.map(c => c.y));
      const midY = (aY + bY) / 2;
      this.addItem(ctx => {
        drawPlant(ctx, R.x + 36, midY, 15);
        drawPlant(ctx, R.x + R.w - 36, midY, 15);
      });
      this.addSolid(R.x + 22, midY - 14, 28, 28);
      this.addSolid(R.x + R.w - 50, midY - 14, 28, 28);
      // 통로가 넉넉하면 정수기 자리
      if (bY - aY >= 92) {
        const cw2 = 34, ch2 = 58;
        const cxx = R.x + R.w * 0.5 - cw2 / 2;
        const cyy = midY - ch2 / 2;
        this.addItem(ctx => drawCooler(ctx, cxx, cyy, cw2, ch2));
        this.addSolid(cxx, cyy, cw2, ch2);
      }
    }

    // 복도 끝 화분
    this.addItem(ctx => {
      drawPlant(ctx, R.x + 34, R.y + 74, 15);
      drawPlant(ctx, R.x + R.w - 34, R.y + 74, 15);
    });
    this.addSolid(R.x + 20, R.y + 60, 28, 28);
    this.addSolid(R.x + R.w - 48, R.y + 60, 28, 28);
  }

  addCubicle(c) {
    const t = PART_T;
    const dx = c.x + 10;
    const dw = c.w - 20;
    const dh = 48;
    const dy = c.y + c.h - 12 - dh;          // 책상은 칸의 아래쪽(복도 쪽)
    const cx = c.x + c.w / 2;
    const chairY = dy - CHAIR_INSET;        // 의자는 책상 위 — 앉아서 모니터를 내려다본다
    const face = "down";
    const museDesk = c.zone === "muse";

    // 칸막이: 뒤쪽(위) + 양옆 (앞쪽은 복도로 트여 있다)
    this.addItem(ctx => {
      drawPartition(ctx, c.x, c.y, c.w, t);
      drawPartition(ctx, c.x, c.y, t, c.h);
      drawPartition(ctx, c.x + c.w - t, c.y, t, c.h);
    });
    this.addSolid(c.x, c.y, t, c.h);
    this.addSolid(c.x + c.w - t, c.y, t, c.h);
    this.addSolid(c.x, c.y, c.w, t);

    // 책상(화이트 톤) + 모니터 + 소품
    this.addItem(ctx => {
      drawDesk(ctx, dx, dy, dw, dh, "white");
      const mw = Math.min(46, dw * 0.26), mh = 16;
      drawMonitor(ctx, cx - mw / 2, dy + dh - mh - 4, mw, mh);
      if (museDesk) {
        drawPalette(ctx, dx + dw * 0.80, dy + dh * 0.52, Math.min(12, dw * 0.06));
        drawBrushCup(ctx, dx + dw * 0.93, dy + dh * 0.36, 8);
      } else {
        drawKeyboard(ctx, cx - 25, dy + 6, 50, 9);
        drawMug(ctx, dx + dw * 0.90, dy + dh * 0.5, 6);
        fillRR(ctx, dx + 9, dy + 5, 22, 13, 1.5, "#fdfbf5", "#ddd6c6", 0.8);
        ctx.fillStyle = "rgba(120,150,170,.45)";
        ctx.fillRect(dx + 12, dy + 9, 15, 1.4);
        ctx.fillRect(dx + 12, dy + 13, 11, 1.4);
        if (dw > 280) drawPlant(ctx, dx + dw * 0.12, dy + dh * 0.5, 7);
        // 칸막이에 붙인 메모
        ctx.fillStyle = "#f5d76e";
        ctx.fillRect(dx + dw * 0.30, c.y + 2, 7, 5);
      }
    });
    this.addSolid(dx, dy, dw, dh);

    // 의자 + 자리 이름표 + 상태등
    this.addItem(ctx => drawChair(ctx, cx, chairY, Math.min(24, c.w * 0.09), "#8f97a5", face));
    this.addSeat(c.zone, cx, chairY, face, `cube-${c.x}-${c.y}`,
      { x: dx + dw - 62, y: dy + dh - 15, w: 52, h: 11 },
      { x: cx + 19, y: chairY - 9 });

    // 큐비클 개성: 뮤즈는 칸막이에 작은 캔버스
    if (museDesk) {
      this.addItem(ctx => {
        const px = c.x + c.w - t - 30, py = c.y + 16;
        fillRR(ctx, px, py, 22, 16, 1.5, "#fffdf6", "#d7c9b2", 0.9);
        ctx.fillStyle = "#8fbfd6"; ctx.fillRect(px + 2.5, py + 2.5, 8, 6);
        ctx.fillStyle = "#e8a13c"; ctx.beginPath(); ctx.arc(px + 14, py + 9, 3, 0, 7); ctx.fill();
        ctx.fillStyle = "#c8553d"; ctx.beginPath(); ctx.arc(px + 8, py + 12, 2.4, 0, 7); ctx.fill();
      });
    }
  }

  /* 복사·비품 코너 */
  furnNook(n) {
    const pw = Math.min(n.w * 0.28, 58), ph = Math.min(n.h * 0.24, 32);
    const px = n.x + 22, py = n.y + 22;
    this.addItem(ctx => drawPrinter(ctx, px, py, pw, ph));
    this.addSolid(px, py, pw, ph);

    const cw = Math.min(n.w * 0.34, 76), ch = Math.min(n.h * 0.34, 46);
    const cxx = n.x + 22, cyy = n.y + n.h - 22 - ch;
    this.addItem(ctx => {
      drawPrinter(ctx, cxx, cyy, cw, ch);
      ctx.fillStyle = "rgba(255,255,255,.55)";
      ctx.fillRect(cxx + cw * 0.18, cyy + ch * 0.7, cw * 0.64, 1.6);
    });
    this.addSolid(cxx, cyy, cw, ch);

    // 서류 캐비닛 2단
    const fw = Math.min(n.w * 0.16, 36), fh = Math.min(n.h * 0.3, 40);
    const fx = n.x + n.w - 22 - fw;
    this.addItem(ctx => {
      drawCabinet(ctx, fx, n.y + 22, fw, fh);
      drawCabinet(ctx, fx, n.y + 22 + fh + 10, fw, fh);
      drawPlant(ctx, n.x + n.w - 42, n.y + n.h - 34, 14);
    });
    this.addSolid(fx, n.y + 22, fw, fh * 2 + 10);
    this.addSolid(n.x + n.w - 56, n.y + n.h - 48, 28, 28);
  }

  /* 창가 수납 가구 띠 */
  furnStrip(s) {
    const ch = Math.min(s.h * 0.52, 36);
    const y = s.y + (s.h - ch) / 2 - 4;
    const cw = Math.min(s.w * 0.22, 150);
    this.addItem(ctx => {
      let x = s.x + 20;
      for (let i = 0; i < 3; i++) drawCabinet(ctx, x + i * (cw + 16), y, cw, ch);
      drawPlant(ctx, s.x + s.w - 40, y + ch / 2 + 4, 16);
      drawPlant(ctx, s.x + s.w * 0.5 + 40, y + ch / 2 + 4, 15);
    });
    for (let i = 0; i < 3; i++) this.addSolid(s.x + 20 + i * (cw + 16), y, cw, ch);
    this.addSolid(s.x + s.w - 56, y - 4, 32, 32);
  }

  /* ── 벽 · 문 · 창 ──────────────────────────────────────── */
  buildWalls() {
    const segs = new Map();
    const addSeg = (x1, y1, x2, y2) => {
      if (Math.abs(x1 - x2) < 0.5 && Math.abs(y1 - y2) < 0.5) return;
      const key = (y1 === y2)
        ? `h${y1}|${Math.min(x1, x2)}-${Math.max(x1, x2)}`
        : `v${x1}|${Math.min(y1, y2)}-${Math.max(y1, y2)}`;
      if (!segs.has(key)) segs.set(key, { x1, y1, x2, y2 });
    };

    // 방 벽 (오픈 구역은 벽 없이 트여 있다)
    for (const r of this.areas) {
      if (r.open) continue;
      addSeg(r.x, r.y, r.x + r.w, r.y);
      addSeg(r.x, r.y + r.h, r.x + r.w, r.y + r.h);
      addSeg(r.x, r.y, r.x, r.y + r.h);
      addSeg(r.x + r.w, r.y, r.x + r.w, r.y + r.h);
    }

    // 바깥 테두리 — 방 벽이 이미 덮지 않은 구간만 채운다
    const edges = [
      { h: true, pos: 0, from: 0, to: this.world.w },
      { h: true, pos: this.world.h, from: 0, to: this.world.w },
      { h: false, pos: 0, from: 0, to: this.world.h },
      { h: false, pos: this.world.w, from: 0, to: this.world.h }
    ];
    const base = [...segs.values()];
    for (const e of edges) {
      const cover = [];
      for (const s of base) {
        const horiz = s.y1 === s.y2;
        if (horiz !== e.h) continue;
        const pos = horiz ? s.y1 : s.x1;
        if (Math.abs(pos - e.pos) > 0.6) continue;
        const a = horiz ? Math.min(s.x1, s.x2) : Math.min(s.y1, s.y2);
        const b = horiz ? Math.max(s.x1, s.x2) : Math.max(s.y1, s.y2);
        cover.push([a, b]);
      }
      cover.sort((p, q) => p[0] - q[0]);
      let cur = e.from;
      for (const [a, b] of cover) {
        if (b <= cur) continue;
        if (a > cur) {
          if (e.h) addSeg(cur, e.pos, a, e.pos);
          else addSeg(e.pos, cur, e.pos, a);
        }
        cur = Math.max(cur, b);
      }
      if (cur < e.to) {
        if (e.h) addSeg(cur, e.pos, e.to, e.pos);
        else addSeg(e.pos, cur, e.pos, e.to);
      }
    }

    // 문(벽의 빈 구간)
    const gaps = [];
    for (const [areaId, side, at, w] of (this.L.doors || [])) {
      const r = this.areaById[areaId]; if (!r) continue;
      let g;
      if (side === "bottom" || side === "top") {
        const y = side === "bottom" ? r.y + r.h : r.y;
        const a = r.x + r.w * at - w / 2, b = a + w;
        g = { orient: "h", pos: y, a, b };
        this.doors.push({ orient: "h", x: a, y: y - WALL_T / 2, w, h: WALL_T });
      } else {
        const x = side === "right" ? r.x + r.w : r.x;
        const a = r.y + r.h * at - w / 2, b = a + w;
        g = { orient: "v", pos: x, a, b };
        this.doors.push({ orient: "v", x: x - WALL_T / 2, y: a, w: WALL_T, h: w });
      }
      gaps.push(g);
    }
    for (const s of segs.values()) {
      const horizontal = s.y1 === s.y2;
      const pos = horizontal ? s.y1 : s.x1;
      const a0 = horizontal ? Math.min(s.x1, s.x2) : Math.min(s.y1, s.y2);
      const b0 = horizontal ? Math.max(s.x1, s.x2) : Math.max(s.y1, s.y2);
      const cuts = gaps
        .filter(g => (g.orient === "h") === horizontal && Math.abs(g.pos - pos) < 0.5)
        .map(g => [Math.max(a0, g.a), Math.min(b0, g.b)])
        .filter(([p, q]) => q > p)
        .sort((p, q) => p[0] - q[0]);
      let cur = a0;
      for (const [p, q] of cuts) {
        if (p > cur) this.walls.push(horizontal
          ? { x1: cur, y1: pos, x2: p, y2: pos }
          : { x1: pos, y1: cur, x2: pos, y2: p });
        cur = Math.max(cur, q);
      }
      if (cur < b0) this.walls.push(horizontal
        ? { x1: cur, y1: pos, x2: b0, y2: pos }
        : { x1: pos, y1: cur, x2: pos, y2: b0 });
    }
  }

  sideSpans(r, side) {
    const horizontal = side === "top" || side === "bottom";
    const from = horizontal ? r.x : r.y;
    const to = horizontal ? r.x + r.w : r.y + r.h;
    const cuts = (this.L.doors || [])
      .filter(d => d[0] === r.id && d[1] === side)
      .map(d => {
        const c = horizontal ? r.x + r.w * d[2] : r.y + r.h * d[2];
        return [c - d[3] / 2, c + d[3] / 2];
      })
      .sort((p, q) => p[0] - q[0]);
    const out = [];
    let cur = from;
    for (const [a, b] of cuts) {
      if (a > cur) out.push([cur, a]);
      cur = Math.max(cur, b);
    }
    if (cur < to) out.push([cur, to]);
    return out;
  }

  buildWindows() {
    for (const [areaId, side, f0, f1] of (this.L.windows || [])) {
      const r = this.areaById[areaId]; if (!r) continue;
      let x, y, w, h;
      if (side === "top" || side === "bottom") {
        const yy = side === "top" ? r.y : r.y + r.h;
        x = r.x + r.w * f0; w = r.w * (f1 - f0); y = yy - WALL_T / 2; h = WALL_T;
      } else {
        const xx = side === "left" ? r.x : r.x + r.w;
        y = r.y + r.h * f0; h = r.h * (f1 - f0); x = xx - WALL_T / 2; w = WALL_T;
      }
      this.windows.push({ x, y, w, h, orient: (side === "top" || side === "bottom") ? "h" : "v" });
    }
    // 유리벽 (대표실·후추 데스크 앞면)
    for (const [areaId, side] of (this.L.glass || [])) {
      const r = this.areaById[areaId]; if (!r) continue;
      for (const [a, b] of this.sideSpans(r, side)) {
        if (side === "top" || side === "bottom") {
          const y = side === "top" ? r.y : r.y + r.h;
          this.glass.push({ x: a, y: y - WALL_T / 2, w: b - a, h: WALL_T, orient: "h" });
        } else {
          const x = side === "left" ? r.x : r.x + r.w;
          this.glass.push({ x: x - WALL_T / 2, y: a, w: WALL_T, h: b - a, orient: "v" });
        }
      }
    }
  }

  /* ── 격자 (의자 자리가 가구에 파묻히지 않았는지 확인용) ──── */
  buildGrid() {
    const cols = Math.ceil(this.world.w / CELL);
    const rows = Math.ceil(this.world.h / CELL);
    const blocked = new Uint8Array(cols * rows);
    const markRect = (x, y, w, h, pad = 0) => {
      const x0 = Math.max(0, Math.floor((x - pad) / CELL));
      const y0 = Math.max(0, Math.floor((y - pad) / CELL));
      const x1 = Math.min(cols - 1, Math.floor((x + w + pad) / CELL));
      const y1 = Math.min(rows - 1, Math.floor((y + h + pad) / CELL));
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const cx = gx * CELL, cy = gy * CELL;
          if (cx < x + w + pad && cx + CELL > x - pad && cy < y + h + pad && cy + CELL > y - pad) {
            blocked[gy * cols + gx] = 1;
          }
        }
      }
    };
    for (const s of this.walls) {
      if (s.y1 === s.y2) markRect(Math.min(s.x1, s.x2), s.y1 - WALL_T / 2, Math.abs(s.x2 - s.x1), WALL_T, 1);
      else markRect(s.x1 - WALL_T / 2, Math.min(s.y1, s.y2), WALL_T, Math.abs(s.y2 - s.y1), 1);
    }
    for (const s of this.solids) markRect(s.x, s.y, s.w, s.h, 2);
    this.grid = { cols, rows, blocked };
  }

  isFree(x, y) {
    const g = this.grid; if (!g) return false;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return false;
    return !g.blocked[cy * g.cols + cx];
  }

  nearestFree(x, y) {
    if (this.isFree(x, y)) return { x, y };
    const g = this.grid;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const gx = cx + dx, gy = cy + dy;
          if (gx < 0 || gy < 0 || gx >= g.cols || gy >= g.rows) continue;
          if (!g.blocked[gy * g.cols + gx]) {
            return { x: gx * CELL + CELL / 2, y: gy * CELL + CELL / 2 };
          }
        }
      }
    }
    return null;
  }

  validateSeats() {
    for (const zone of Object.keys(this.seats)) {
      for (const s of this.seats[zone]) {
        const f = this.nearestFree(s.x, s.y);
        if (f) { s.x = f.x; s.y = f.y; }
      }
    }
  }

  /* ── 좌석 배정 ─────────────────────────────────────────── */
  pickSeat(actor, zone) {
    const taken = new Set();
    for (const o of this.actors.values()) {
      if (o === actor) continue;
      if (o.anchor) taken.add(o.anchor.key);
    }
    const order = [zone, "cubicle", "muse", "huchu", "ceo"];
    for (const z of order) {
      for (const s of (this.seats[z] || [])) if (!taken.has(s.key)) return s;
    }
    const list = this.seats[zone] || this.seats.cubicle || [];
    return list[0] || { x: this.world.w / 2, y: this.world.h / 2, face: "down", key: "fallback", zone };
  }

  sitAt(a) {
    if (!a.anchor) return;
    a.x = a.anchor.x;
    a.y = a.anchor.y;
    a.facing = a.anchor.face || "down";
    a.seated = true;
    a.zone = a.anchor.zone || a.zone;
  }

  reassignSeats() {
    const list = [...this.actors.values()]
      .sort((p, q) => (p.order || 99) - (q.order || 99) || String(p.id).localeCompare(String(q.id)));
    for (const a of list) a.anchor = null;
    for (const a of list) {
      const z = ZONE_IDS.includes(a.zone) ? a.zone : "cubicle";
      a.anchor = this.pickSeat(a, z);
      this.sitAt(a);
    }
  }

  /* ── 멤버 동기화 ──────────────────────────────────────── */
  /* zone 값이 은퇴한 구역(flex·lounge·meeting …)이나 알 수 없는 값이면
     기존 멤버는 지금 의자를 그대로 지킨다. 새 멤버만 빈 큐비클로 앉힌다. */
  resolveZone(raw, prev, isNew) {
    const z = String(raw || "").trim();
    if (ZONE_IDS.includes(z)) return z;
    if (!isNew && prev) return prev;
    return "cubicle";
  }

  normStatus(s) {
    return ["working", "idle", "meeting", "rest", "offline"].includes(s) ? s : "idle";
  }

  sync(members) {
    const list = Object.entries(members || {})
      .filter(([, m]) => m && typeof m === "object")
      .sort((a, b) => (Number(a[1].order) || 99) - (Number(b[1].order) || 99));

    for (const [id, m] of list) {
      let a = this.actors.get(id);
      if (!a) {
        a = {
          id, x: 0, y: 0, seated: true, facing: "down", phase: Math.random() * 6,
          alpha: 0, alphaTarget: 1, status: "idle", zone: "cubicle",
          name: id, emoji: "🙂", color: "#8d8f9c", message: "", order: 99, anchor: null
        };
        this.actors.set(id, a);
        a.zone = this.resolveZone(m.zone, null, true);
        a.anchor = this.pickSeat(a, a.zone);
        this.sitAt(a);
      }
      a.member = m;
      const prevZone = a.zone;
      const z = this.resolveZone(m.zone, prevZone, false);
      if (z !== prevZone) {
        a.zone = z;
        a.anchor = this.pickSeat(a, z);
        this.sitAt(a);
      } else {
        a.zone = prevZone;
      }
      a.status = this.normStatus(m.status);
      a.name = String(m.name || id);
      a.emoji = m.emoji || "🙂";
      a.color = /^#[0-9a-f]{3,8}$/i.test(m.color || "") ? m.color : "#8d8f9c";
      a.message = String(m.message || "");
      a.order = Number(m.order) || 99;
      a.alphaTarget = a.status === "offline" ? 0.55 : 1;
      // 좌표는 언제나 제 의자 위 — 상태가 바뀌어도 자리를 뜨지 않는다
      if (a.anchor && (a.x !== a.anchor.x || a.y !== a.anchor.y)) this.sitAt(a);
    }
    // 사라진 멤버 정리
    for (const id of [...this.actors.keys()]) {
      if (!members || !members[id]) this.actors.delete(id);
    }
  }

  /* ── 프레임 루프 ───────────────────────────────────────── */
  _frame(ts) {
    requestAnimationFrame(this._frame);
    const now = performance.now();
    const dt = Math.min(0.06, Math.max(0, (now - (this._last || now)) / 1000));
    this._last = now;
    this._now = now;
    if (!this.layoutName) return;
    if (document.hidden) return;
    if (!this.wrap.clientHeight) return;      // 모바일 대화방 탭 등 숨김 상태
    this.update(dt, now);
    this.draw(now);
  }

  update(dt, now) {
    for (const a of this.actors.values()) {
      if (a.alphaTarget > a.alpha) a.alpha = Math.min(a.alphaTarget, a.alpha + dt * 2.2);
      else if (a.alphaTarget < a.alpha) a.alpha = Math.max(a.alphaTarget, a.alpha - dt * 2.2);
      // 숨쉬기 정도의 아주 작은 표정 변화만 (좌표는 고정)
      a.phase += dt * 1.6;
    }
  }

  /* ── 그리기 ───────────────────────────────────────────── */
  renderBackground() {
    const sX = this.sx * this.dpr, sY = this.sy * this.dpr;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(this.world.w * sX));
    cv.height = Math.max(1, Math.round(this.world.h * sY));
    const ctx = cv.getContext("2d");
    ctx.setTransform(sX, 0, 0, sY, 0, 0);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // 바닥
    for (const r of this.areas) this.drawFloor(ctx, r);

    // 러그
    for (const d of this.decals) d.draw(ctx);
    // 가구
    for (const it of this.items) it.draw(ctx);
    // 벽
    for (const s2 of this.walls) this.drawWall(ctx, s2);
    // 문턱
    for (const d of this.doors) this.drawDoor(ctx, d);
    // 유리벽
    for (const g of this.glass) this.drawGlass(ctx, g);
    // 창문
    for (const w of this.windows) this.drawWindow(ctx, w);
    // 구역마다 은은한 조명
    for (const r of this.areas) {
      const g = ctx.createRadialGradient(
        r.x + r.w * 0.5, r.y + r.h * 0.45, 12,
        r.x + r.w * 0.5, r.y + r.h * 0.5, Math.max(r.w, r.h) * 0.72);
      g.addColorStop(0, "rgba(255,246,226,.28)");
      g.addColorStop(1, "rgba(255,246,226,0)");
      ctx.fillStyle = g;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    // 바깥 테두리 그림자
    ctx.save();
    ctx.strokeStyle = "rgba(120,96,68,.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, this.world.w - 3, this.world.h - 3);
    ctx.restore();

    this.bg = cv;
  }

  drawFloor(ctx, r) {
    const carpet = r.floor === "carpet";
    const dark = r.floor === "woodDark";
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    if (!carpet) {
      ctx.fillStyle = dark ? "#cba273" : C.woodA; ctx.fillRect(r.x, r.y, r.w, r.h);
      const ph = 26;
      let i = 0;
      for (let y = r.y; y < r.y + r.h; y += ph, i++) {
        ctx.fillStyle = i % 2 ? "rgba(255,255,255,.055)" : (dark ? "rgba(96,62,28,.08)" : "rgba(133,96,52,.05)");
        ctx.fillRect(r.x, y, r.w, ph);
        ctx.strokeStyle = dark ? "rgba(122,84,44,.30)" : "rgba(150,112,64,.20)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(r.x, y + 0.5); ctx.lineTo(r.x + r.w, y + 0.5); ctx.stroke();
        const off = (i * 137) % 190;
        for (let x = r.x + off; x < r.x + r.w; x += 190) {
          ctx.beginPath(); ctx.moveTo(x + 0.5, y); ctx.lineTo(x + 0.5, y + ph); ctx.stroke();
        }
      }
    } else {
      ctx.fillStyle = C.carpetA; ctx.fillRect(r.x, r.y, r.w, r.h);
      const t = 34;
      for (let y = r.y, j = 0; y < r.y + r.h; y += t, j++) {
        for (let x = r.x, k = 0; x < r.x + r.w; x += t, k++) {
          ctx.fillStyle = ((j + k) % 2) ? "rgba(210,196,172,.30)" : "rgba(255,255,255,.26)";
          ctx.fillRect(x, y, t, t);
        }
      }
      ctx.fillStyle = "rgba(255,255,255,.10)";
      for (let k = 0; k < 40; k++) {
        const x = r.x + ((k * 97) % r.w), y = r.y + ((k * 173) % r.h);
        ctx.fillRect(x, y, 1.4, 1.4);
      }
    }
    ctx.restore();
  }

  drawWall(ctx, s) {
    const horizontal = s.y1 === s.y2;
    const x = horizontal ? Math.min(s.x1, s.x2) : s.x1 - WALL_T / 2;
    const y = horizontal ? s.y1 - WALL_T / 2 : Math.min(s.y1, s.y2);
    const w = horizontal ? Math.abs(s.x2 - s.x1) : WALL_T;
    const h = horizontal ? WALL_T : Math.abs(s.y2 - s.y1);
    ctx.fillStyle = C.wallShadow;
    if (horizontal) ctx.fillRect(x + 1, y + 3, w + 1, h);
    else ctx.fillRect(x + 3, y + 1, w, h + 1);
    ctx.fillStyle = C.wallBody;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.wallTop;
    if (horizontal) ctx.fillRect(x, y, w, 4.5);
    else ctx.fillRect(x, y, 4.5, h);
    ctx.strokeStyle = C.wallEdge; ctx.lineWidth = 1;
    if (horizontal) {
      ctx.beginPath(); ctx.moveTo(x, y + h - 0.5); ctx.lineTo(x + w, y + h - 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + 0.5); ctx.lineTo(x + w, y + 0.5); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(x + w - 0.5, y); ctx.lineTo(x + w - 0.5, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 0.5, y); ctx.lineTo(x + 0.5, y + h); ctx.stroke();
    }
  }

  drawDoor(ctx, d) {
    if (d.orient === "h") {
      fillRR(ctx, d.x, d.y + 1, d.w, d.h - 2, 2, "#f4e6cf");
      ctx.strokeStyle = "rgba(180,150,110,.55)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(d.x, d.y + d.h / 2); ctx.lineTo(d.x + d.w, d.y + d.h / 2); ctx.stroke();
      ctx.fillStyle = "rgba(120,96,70,.35)";
      ctx.fillRect(d.x - 1, d.y + 2, 2, d.h - 4);
      ctx.fillRect(d.x + d.w - 1, d.y + 2, 2, d.h - 4);
    } else {
      fillRR(ctx, d.x + 1, d.y, d.w - 2, d.h, 2, "#f4e6cf");
      ctx.strokeStyle = "rgba(180,150,110,.55)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(d.x + d.w / 2, d.y); ctx.lineTo(d.x + d.w / 2, d.y + d.h); ctx.stroke();
      ctx.fillStyle = "rgba(120,96,70,.35)";
      ctx.fillRect(d.x + 2, d.y - 1, d.w - 4, 2);
      ctx.fillRect(d.x + 2, d.y + d.h - 1, d.w - 4, 2);
    }
  }

  drawGlass(ctx, g) {
    fillRR(ctx, g.x, g.y, g.w, g.h, 2, "rgba(178,224,236,.40)");
    ctx.strokeStyle = "rgba(255,255,255,.78)"; ctx.lineWidth = 1.1;
    if (g.orient === "h") {
      for (let x = g.x + 14; x < g.x + g.w - 4; x += 26) {
        ctx.beginPath(); ctx.moveTo(x, g.y + 1); ctx.lineTo(x + 5, g.y + g.h - 1); ctx.stroke();
      }
    } else {
      for (let y = g.y + 14; y < g.y + g.h - 4; y += 26) {
        ctx.beginPath(); ctx.moveTo(g.x + 1, y); ctx.lineTo(g.x + g.w - 1, y + 5); ctx.stroke();
      }
    }
    ctx.strokeStyle = "rgba(140,190,205,.6)"; ctx.lineWidth = 1;
    ctx.strokeRect(g.x, g.y, g.w, g.h);
  }

  drawWindow(ctx, w) {
    fillRR(ctx, w.x, w.y, w.w, w.h, 2, "#cfe9ef", "rgba(160,190,200,.8)", 1);
    ctx.fillStyle = "rgba(255,255,255,.72)";
    if (w.orient === "h") {
      ctx.fillRect(w.x + 4, w.y + w.h * 0.5 - 1, w.w - 8, 1.6);
      ctx.fillRect(w.x + w.w * 0.5 - 1, w.y + 1, 1.6, w.h - 2);
    } else {
      ctx.fillRect(w.x + w.w * 0.5 - 1, w.y + 4, 1.6, w.h - 8);
      ctx.fillRect(w.x + 1, w.y + w.h * 0.5 - 1, w.w - 2, 1.6);
    }
  }

  /* 화면 좌표 변환 */
  toScreen(x, y) {
    return { x: this.offsetX + x * this.sx, y: this.offsetY + y * this.sy };
  }
  toWorld(x, y) {
    return { x: (x - this.offsetX) / this.sx, y: (y - this.offsetY) / this.sy };
  }

  draw(now) {
    this.frames = (this.frames || 0) + 1;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const W = this.cssW, H = this.cssH;
    // 바깥 배경 (책상 위 도면 느낌)
    ctx.fillStyle = "#f3ecdf";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(160,138,108,.16)";
    const step = 26;
    for (let y = 6; y < H; y += step) {
      for (let x = 6; x < W; x += step) {
        ctx.fillRect(x, y, 1.4, 1.4);
      }
    }
    if (this.bg) {
      ctx.drawImage(this.bg, this.offsetX, this.offsetY,
        this.world.w * this.sx, this.world.h * this.sy);
    }

    // 캐릭터 (월드 좌표)
    ctx.save();
    ctx.setTransform(this.dpr * this.sx, 0, 0, this.dpr * this.sy,
      this.dpr * this.offsetX, this.dpr * this.offsetY);
    this.drawNamePlates(ctx);
    const actors = [...this.actors.values()].filter(a => a.alpha > 0.01);
    actors.sort((p, q) => p.y - q.y);
    for (const a of actors) this.drawActorWorld(ctx, a);
    ctx.restore();

    // 라벨 · 말풍선 (화면 좌표: 어느 화면에서나 읽히는 크기)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawRoomLabels(ctx);
    this.drawActorLabels(ctx, actors);
  }

  /* 자리 이름표 — 책상 위 작은 명패 (확대된 화면에서만) */
  drawNamePlates(ctx) {
    if (this.sx < 0.72) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const a of this.actors.values()) {
      const p = a.anchor && a.anchor.plate;
      if (!p) continue;
      fillRR(ctx, p.x, p.y, p.w, p.h, 2, "rgba(255,252,244,.94)", "rgba(150,135,110,.5)", 0.8);
      ctx.fillStyle = a.status === "offline" ? "#9a938a" : "#5b5348";
      ctx.font = "700 7px 'Noto Sans KR',sans-serif";
      ctx.fillText(a.name, p.x + p.w / 2, p.y + p.h / 2 + 0.3, p.w - 6);
    }
    ctx.textAlign = "left";
    ctx.restore();
  }

  drawActorWorld(ctx, a) {
    const color = a.color || "#8d8f9c";
    const footY = a.y;
    // d = 캐릭터가 바라보는 방향 (책상·모니터 쪽). -1 = 화면 위, +1 = 화면 아래
    const d = a.facing === "down" ? 1 : -1;
    const L = v => footY + d * v;      // 의자 중심에서 앞쪽 v 만큼 떨어진 화면 y
    const bodyW = 19;
    const bodyD = 14;
    const headR = 9.2;
    const headY = L(24);
    const stColor = this.statusMap[a.status] || "#9aa0a6";

    ctx.save();
    ctx.globalAlpha = a.alpha;
    // 캐릭터를 발끝 기준으로 키운다 (가구·방 대비 잘 보이도록)
    const S = 1.35;
    ctx.translate(a.x, footY);
    ctx.scale(S, S);
    ctx.translate(-a.x, -footY);

    // 의자 상태등 (앉은 자리 옆 LED)
    const led = a.anchor && a.anchor.led;
    if (led) {
      ctx.beginPath();
      ctx.arc(led.x, led.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = rgba(stColor, a.status === "offline" ? 0.08 : 0.16);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(led.x, led.y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = a.status === "offline" ? "#b9bec3" : stColor;
      ctx.fill();
    }

    // 그림자
    ctx.beginPath();
    ctx.ellipse(a.x, footY + 1.5, 10.5, 4.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(58,42,28,.20)";
    ctx.fill();

    // 호버 링
    if (this.hover === a.id) {
      ctx.beginPath();
      ctx.ellipse(a.x, footY - 1, 15, 8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(228,87,46,.8)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(a.x, footY - 1, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,.7)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 팔 (아주 살짝 숨쉬는 정도) — 어깨 쪽(머리 쪽)에 붙인다
    const swing = Math.sin(a.phase) * 0.5;
    const armC = L(13.2), armH = 8.4;
    fillRR(ctx, a.x - bodyW / 2 - 2.6, armC - armH / 2 - swing, 4.6, armH, 2.3, shade(color, -0.14));
    fillRR(ctx, a.x + bodyW / 2 - 2.0, armC - armH / 2 + swing, 4.6, armH, 2.3, shade(color, -0.14));

    // 몸통 — 의자에서 책상 쪽으로 기운 상체
    const bodyTop = Math.min(L(3), L(17));
    const g = ctx.createLinearGradient(0, L(3), 0, L(17));
    g.addColorStop(d < 0 ? 0 : 1, shade(color, 0.22));
    g.addColorStop(d < 0 ? 1 : 0, shade(color, -0.06));
    // 밝은 바닥 위에서도 또렷하게: 흰 테두리 한 겹
    fillRR(ctx, a.x - bodyW / 2 - 1.4, bodyTop - 1.4, bodyW + 2.8, bodyD + 2.8, 8, "rgba(255,255,255,.82)");
    fillRR(ctx, a.x - bodyW / 2, bodyTop, bodyW, bodyD, 7, g, shade(color, -0.32), 1);

    // 목/칼라 (머리 쪽 몸통 끝)
    fillRR(ctx, a.x - 4.4, Math.min(L(16.4), L(19.8)), 8.8, 3.4, 1.7, "rgba(255,255,255,.62)");

    // 머리
    ctx.beginPath();
    ctx.arc(a.x, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe3c9";
    ctx.fill();
    ctx.strokeStyle = "rgba(122,88,60,.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.x, headY, headR + 1.2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 머리카락 — 뒤통수(의자 쪽)만 덮는 머리, 얼굴은 책상 쪽을 향한다
    const hairCut = 0.62;                        // 가마 경계(머리 중심에서 뒤쪽으로) 비율
    const th = Math.acos(hairCut);               // 가마 경계 각
    const hairR = headR - 0.3;
    ctx.beginPath();
    ctx.arc(a.x, headY, hairR, d < 0 ? Math.PI / 2 - th : 1.5 * Math.PI - th,
      d < 0 ? Math.PI / 2 + th : 1.5 * Math.PI + th, false);
    ctx.closePath();
    ctx.fillStyle = "#4a3b30";
    ctx.fill();
    ctx.strokeStyle = "#33291f";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // 머리카락 결 (가마 경계를 부드럽게)
    ctx.beginPath();
    ctx.moveTo(a.x - hairR * Math.sin(th), L(24 - hairR * hairCut));
    ctx.quadraticCurveTo(a.x, L(24 - hairR * (hairCut + 0.55)),
      a.x + hairR * Math.sin(th), L(24 - hairR * hairCut));
    ctx.strokeStyle = "#3b2f25";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 표정 — 상태에 따라 눈·입만 바뀐다 (얼굴은 책상 쪽을 향한다)
    const ex = a.facing === "left" ? -1.4 : a.facing === "right" ? 1.4 : 0;
    const eyeY = L(26.4);
    const mouthY = L(28.7);
    const resting = a.status === "rest" || a.status === "offline";
    if (resting) {
      // 감은 눈
      ctx.strokeStyle = "#3a3230";
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(a.x - 3.1 + ex, eyeY - d * 0.6, 1.8, Math.PI * (d < 0 ? 0.12 : 1.12), Math.PI * (d < 0 ? 0.88 : 1.88)); ctx.stroke();
      ctx.beginPath(); ctx.arc(a.x + 3.1 + ex, eyeY - d * 0.6, 1.8, Math.PI * (d < 0 ? 0.12 : 1.12), Math.PI * (d < 0 ? 0.88 : 1.88)); ctx.stroke();
    } else {
      ctx.fillStyle = "#3a3230";
      ctx.beginPath(); ctx.arc(a.x - 3.1 + ex, eyeY, 1.15, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(a.x + 3.1 + ex, eyeY, 1.15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = "rgba(90,60,50,.65)";
    ctx.lineWidth = 1;
    if (a.status === "idle") {
      ctx.beginPath();
      ctx.moveTo(a.x - 1.6 + ex, mouthY);
      ctx.lineTo(a.x + 1.6 + ex, mouthY);
      ctx.stroke();
    } else if (a.status === "meeting") {
      ctx.beginPath();
      ctx.arc(a.x + ex * 0.8, mouthY, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(90,60,50,.55)";
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(a.x + ex * 0.8, mouthY, 2.0,
        d < 0 ? Math.PI * 1.18 : Math.PI * 0.18, d < 0 ? Math.PI * 1.82 : Math.PI * 0.82);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(240,140,130,.28)";
    ctx.beginPath(); ctx.arc(a.x - 5.2 + ex, eyeY + d * 0.4, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(a.x + 5.2 + ex, eyeY + d * 0.4, 1.5, 0, Math.PI * 2); ctx.fill();

    // 휴식·오프라인 수면 표시
    if (resting) {
      ctx.globalAlpha = a.alpha * 0.9;
      ctx.fillStyle = "#6b7a8c";
      ctx.font = "700 9px 'Noto Sans KR',sans-serif";
      ctx.fillText("z", a.x + 9, L(15));
      ctx.fillText("z", a.x + 14, L(9));
    }
    ctx.restore();
  }

  drawRoomLabels(ctx) {
    ctx.save();
    ctx.font = "700 10px 'Noto Sans KR',system-ui,sans-serif";
    ctx.textBaseline = "middle";
    for (const r of this.areas) {
      if (!r.label) continue;
      const p = this.toScreen(r.x + 10, r.y + 11);
      const text = r.label;
      const w = ctx.measureText(text).width + 14;
      fillRR(ctx, p.x, p.y - 8, w, 16, 8, "rgba(255,253,248,.74)", "rgba(140,120,96,.18)", 1);
      ctx.fillStyle = "rgba(105,96,86,.92)";
      ctx.fillText(text, p.x + 7, p.y + 0.5);
      // 구역 색 점
      ctx.beginPath();
      ctx.arc(p.x + w - 6.5, p.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = ZONE_ACCENT[r.id] || "#999";
      ctx.fill();
    }
    ctx.restore();
  }

  wrapBubble(ctx, text, maxW) {
    const key = text + "|" + Math.round(maxW);
    if (this._wrapCache.has(key)) return this._wrapCache.get(key);
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    const pushLine = () => { if (cur) { lines.push(cur); cur = ""; } };
    for (let word of words) {
      // 한 단어가 너무 길면 글자 단위로 쪼갠다 (한글 대응)
      while (ctx.measureText(word).width > maxW) {
        let i = 1;
        while (i < word.length && ctx.measureText(word.slice(0, i + 1)).width <= maxW) i++;
        if (cur) { pushLine(); }
        lines.push(word.slice(0, i));
        word = word.slice(i);
        if (!word) break;
      }
      if (!word) continue;
      const test = cur ? cur + " " + word : word;
      if (ctx.measureText(test).width <= maxW) cur = test;
      else { pushLine(); cur = word; }
      if (lines.length >= 2) break;
    }
    pushLine();
    let trimmed = false;
    if (lines.length > 2) { lines.length = 2; trimmed = true; }
    const res = { lines: lines.slice(0, 2), trimmed };
    if (this._wrapCache.size > 300) this._wrapCache.clear();
    this._wrapCache.set(key, res);
    return res;
  }

  drawActorLabels(ctx, actors) {
    const myId = this.getMyId();
    const placed = [];
    const order = [...actors].sort((a, b) => a.y - b.y);
    const CVPAD = 3;
    ctx.textBaseline = "middle";

    const overlaps = (r, q) =>
      r.x < q.x + q.w + 3 && r.x + r.w + 3 > q.x &&
      r.y < q.y + q.h + 2 && r.y + r.h + 2 > q.y;

    for (const a of order) {
      const p = this.toScreen(a.x, a.y);
      // 이름표·말풍선은 의자(머리 위쪽) 바로 위에 붙인다 — 캐릭터가 책상 쪽을 보므로
      const headTop = p.y - 22 * this.sy;
      const name = a.name;
      const offline = a.status === "offline";

      ctx.font = "800 10.5px 'Noto Sans KR',system-ui,sans-serif";
      const nameW = ctx.measureText(name).width;
      const emoji = a.emoji || "🙂";
      const emojiW = ctx.measureText(emoji).width + 2;
      const pillW = 8 + 6 + emojiW + nameW + 7;
      const pillH = 15.5;

      // 말풍선 (좁은 화면에서는 폭을 줄인다)
      let bubble = null;
      if (a.message) {
        ctx.font = "600 10px 'Noto Sans KR',system-ui,sans-serif";
        const maxW = Math.max(92, Math.min(140, this.cssW * 0.28));
        const wrapped = this.wrapBubble(ctx, a.message, maxW - 14);
        const tw = Math.max(...wrapped.lines.map(l => ctx.measureText(l).width), 10);
        const bw = Math.min(maxW, tw + 14);
        const bh = wrapped.lines.length * 12.5 + 8;
        bubble = { w: bw, h: bh, lines: wrapped.lines, trimmed: wrapped.trimmed };
      }

      const groupW = Math.max(pillW, bubble ? bubble.w : 0);
      const groupH = pillH + (bubble ? bubble.h + 4 : 0);
      const baseTop = headTop - 2 - groupH;

      // 겹치지 않는 자리 찾기: 위로 → 살짝 좌우 → 자리 아래
      const below = 54 * this.sy + groupH + 6;   // 자리 아래(책상 쪽)에 두는 후보
      const tries = [];
      const belowTries = [{ dx: 0, dy: below }, { dx: 26, dy: below }, { dx: -26, dy: below }];
      tries.push({ dx: 0, dy: 0 });
      for (let k = 1; k <= 3; k++) tries.push({ dx: 0, dy: -k * 8 });
      for (let k = 1; k <= 3; k++) {
        tries.push({ dx: 30 * k, dy: -6 }, { dx: -30 * k, dy: -6 });
      }
      tries.push(...belowTries);
      for (let k = 1; k <= 2; k++) {
        tries.push({ dx: 16 * k, dy: -24 * k }, { dx: -16 * k, dy: -24 * k });
      }
      let box = null;
      for (const t of tries) {
        // 맵 위쪽이 좁으면 위 벽에 살짝 걸치고, 캐릭터 몸 위로는 내려오지 않게 한다
        const cand = { x: p.x - groupW / 2 + t.dx, y: Math.max(CVPAD, baseTop + t.dy), w: groupW, h: groupH };
        if (cand.x < CVPAD || cand.x + cand.w > this.cssW - CVPAD) continue;
        if (placed.some(q => overlaps(cand, q))) continue;
        box = cand;
        break;
      }
      if (!box) {
        box = {
          x: Math.max(CVPAD, Math.min(this.cssW - CVPAD - groupW, p.x - groupW / 2)),
          y: Math.max(CVPAD, baseTop), w: groupW, h: groupH
        };
      }
      placed.push(box);

      const pillX = box.x + (groupW - pillW) / 2;
      const pillY = box.y + (groupH - pillH);
      const bx = box.x + (groupW - (bubble ? bubble.w : 0)) / 2;
      const by = box.y;

      // 말풍선
      if (bubble) {
        ctx.save();
        ctx.shadowColor = "rgba(74,58,42,.16)";
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        fillRR(ctx, bx, by, bubble.w, bubble.h, 8, "rgba(255,254,250,.97)", "rgba(190,172,148,.55)", 1);
        ctx.restore();
        // 꼬리 (캐릭터 쪽을 향해)
        const tailX = Math.max(bx + 9, Math.min(bx + bubble.w - 9, p.x));
        ctx.beginPath();
        ctx.moveTo(tailX - 4.5, by + bubble.h - 0.5);
        ctx.lineTo(tailX, by + bubble.h + 5.5);
        ctx.lineTo(tailX + 4.5, by + bubble.h - 0.5);
        ctx.closePath();
        ctx.fillStyle = "rgba(255,254,250,.97)";
        ctx.fill();
        ctx.strokeStyle = "rgba(190,172,148,.55)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#5c564f";
        ctx.font = "600 10px 'Noto Sans KR',system-ui,sans-serif";
        bubble.lines.forEach((line, i) => {
          ctx.fillText(line + (bubble.trimmed && i === bubble.lines.length - 1 ? "…" : ""),
            bx + 7, by + 7.5 + i * 12.5);
        });
      }

      // 이름표
      const stColor = this.statusMap[a.status] || "#9aa0a6";
      ctx.save();
      if (a.id === myId) {
        ctx.shadowColor = "rgba(228,87,46,.4)";
        ctx.shadowBlur = 8;
      }
      fillRR(ctx, pillX, pillY, pillW, pillH, 8,
        a.id === myId ? "rgba(255,246,240,.98)" : "rgba(255,253,248,.94)",
        a.id === myId ? "rgba(228,87,46,.65)" : "rgba(180,162,138,.45)", 1);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(pillX + 8, pillY + pillH / 2, offline ? 2.4 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = stColor;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#3b3630";
      ctx.font = "700 10.5px 'Noto Sans KR',system-ui,sans-serif";
      ctx.fillText(emoji, pillX + 13, pillY + pillH / 2 + 0.5);
      ctx.font = "800 10.5px 'Noto Sans KR',system-ui,sans-serif";
      ctx.fillStyle = offline ? "#8b8b8b" : "#2c2a28";
      ctx.fillText(name, pillX + 13 + emojiW, pillY + pillH / 2 + 0.5);

      // 이름표가 캐릭터에서 멀어졌으면 가는 선으로 이어 준다
      const gapX = Math.abs(pillX + pillW / 2 - p.x);
      const aboveGap = headTop - (pillY + pillH);
      if (aboveGap > 10 || (gapX > 12 && pillY < p.y - 4)) {
        ctx.save();
        ctx.strokeStyle = "rgba(150,130,104,.42)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pillX + pillW / 2, pillY + pillH + 1);
        ctx.lineTo(p.x, headTop + 1);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* ── 입력 ─────────────────────────────────────────────── */
  _bindPointer() {
    const cv = this.canvas;
    const local = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    cv.addEventListener("pointermove", (e) => {
      const p = local(e);
      const hit = this.hitTest(p.x, p.y);
      this.hover = hit ? hit.id : null;
      cv.style.cursor = hit ? "pointer" : "default";
    });
    cv.addEventListener("pointerleave", () => { this.hover = null; });
    // 모두 제자리에 고정된 오피스 — 빈 바닥을 눌러도 아무도 움직이지 않는다.
    cv.addEventListener("click", (e) => {
      const p = local(e);
      const hit = this.hitTest(p.x, p.y);
      if (hit) this.onSelect(hit.id);
    });
  }

  hitTest(px, py) {
    const list = [...this.actors.values()].filter(a => a.alpha > 0.3);
    list.sort((a, b) => b.y - a.y);
    for (const a of list) {
      const p = this.toScreen(a.x, a.y);
      const w = Math.max(15, 20 * this.sx);
      const top = p.y - Math.max(40, 62 * this.sy);
      if (px >= p.x - w && px <= p.x + w && py >= top && py <= p.y + 6) return a;
    }
    return null;
  }

  getPositions() {
    const out = {};
    for (const [id, a] of this.actors) {
      out[id] = {
        x: Math.round(a.x * 10) / 10,
        y: Math.round(a.y * 10) / 10,
        zone: a.zone, status: a.status, seated: a.seated, moving: false,
        path: 0,
        anchor: a.anchor ? a.anchor.key : null
      };
    }
    return out;
  }

  get layoutInfo() {
    return {
      name: this.layoutName, world: this.world, sx: this.sx, sy: this.sy,
      rooms: this.areas.map(a => a.id)
    };
  }
}
