const express = require("express");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");

const app = express();
const PORT = 3000;

app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

let visitCount = 0;
const visitors = new Map();
const spamDB = new Map();
const liveClients = new Set();

const names = []; // {order, name}

const SPAM_TIME = 2000;
const BASE_LOCK = 10 * 1000;
const MAX_LOCK = 10 ** 18;
const UNLOCK_PASS = "KHANHPC";

const hash = s => crypto.createHash("sha256").update(s).digest("hex");
const now = () => Date.now();

/* ================= LIVE (SSE) ================= */
app.get("/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive"
  });
  res.flushHeaders();

  res.write(`data: ${JSON.stringify({ visitCount, names })}\n\n`);
  liveClients.add(res);

  req.on("close", () => liveClients.delete(res));
});

function broadcast() {
  const payload = JSON.stringify({ visitCount, names });
  for (const c of liveClients) {
    c.write(`data: ${payload}\n\n`);
  }
}
/* ============================================== */

function getKey(req) {
  const ip =
    req.headers["x-forwarded-for"]?.split(",")[0] ||
    req.socket.remoteAddress ||
    "unknown";

  let vid = req.cookies.vid;
  if (!vid) {
    vid = crypto.randomUUID();
    req.res.cookie("vid", vid, { maxAge: 1000 * 60 * 60 * 24 * 365 * 5 });
  }
  return hash(ip + (req.headers["user-agent"] || "") + vid);
}

/* ============== ADD NAME ============== */
app.post("/add-name", (req, res) => {
  const { name, order } = req.body;
  if (!name || !order) return res.sendStatus(400);

  if (!names.find(n => n.order === order)) {
      const time = new Date().toLocaleString("vi-VN");
      const ip = req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress;
      const userAgent = req.headers["user-agent"] || "unknown";
      const vid = req.cookies.vid || "unknown";
      
      names.push({ order, name, time, ip, userAgent, vid });
      broadcast();
  }

  res.sendStatus(200);
});

/* ===================================== */
/* ============== UNLOCK ============== */
app.post("/unlock", (req, res) => {
  const { pass } = req.body;
  const key = getKey(req);

  // sai mật khẩu → giữ nguyên trang khoá
  if (pass !== UNLOCK_PASS) {
    const rec = spamDB.get(key);
    return sendLock(res, rec?.lockUntil || Date.now() + 60000, "Sai mật khẩu");
  }

  // đúng mật khẩu → xoá khoá
  spamDB.delete(key);

  // 🔥 QUAN TRỌNG: quay về trang gốc
  res.redirect("/");
});
/* ==================================== */

app.get("/", (req, res) => {
  const key = getKey(req);
  const t = now();
  let rec = spamDB.get(key) || { last: 0, count: 0, lockUntil: 0 };

  if (t < rec.lockUntil) {
    const remain = rec.lockUntil - t;
    rec.lockUntil = t + Math.min(remain * 5, MAX_LOCK);
    spamDB.set(key, rec);
    return sendLock(res, rec.lockUntil);
  }

  if (t - rec.last < SPAM_TIME) {
    rec.count++;
    if (rec.count >= 5) {
      rec.lockUntil = t + Math.min(BASE_LOCK * 10 ** (rec.count - 4), MAX_LOCK);
      spamDB.set(key, rec);
      return sendLock(res, rec.lockUntil);
    }
  } else rec.count = 0;

  rec.last = t;
  spamDB.set(key, rec);

let isNew = false;
let myIndex;

// Nếu key chưa có → mới vào
if (!visitors.has(key)) {
  visitCount++;
  visitors.set(key, visitCount); // lưu số thứ tự
  isNew = true;
  myIndex = visitCount;
  broadcast();
} else {
  // đã vào trước đó → lấy thứ tự cũ
  myIndex = visitors.get(key);
}
app.use(express.static("public"));


  res.send(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Click vô thử</title>
<link rel="icon" type="image/png" href="/icon.png">
<style>
body{
  margin:0;
  background:#0d1117;
  color:#58a6ff;
  font-family:system-ui,monospace;
}
.wrap{
  min-height:100vh;
  display:flex;
  align-items:center;
  justify-content:center;
  flex-direction:column;
  padding:20px;
}
h1{font-size:72px;margin:0}
table{width:100%; border-collapse:collapse; color:#c9d1d9; font-size:14px;}
thead{background:#161b22;}
th, td{padding:6px; text-align:left; border:1px solid #30363d;}

/* popup */
#mask{
  position:fixed; inset:0;
  background:rgba(0,0,0,.7);
  display:none;
  align-items:center;
  justify-content:center;
}
#pop{
  width:360px;
  background:#0b0f17;
  border:1px solid #30363d;
  border-radius:18px;
  padding:22px;
  text-align:center;
  animation:pop .25s ease;
}
@keyframes pop{
  from{transform:scale(.9);opacity:0}
  to{transform:scale(1);opacity:1}
}
#pop h2{margin:0 0 8px}
#pop p{color:#8b949e}
button{
  width:100%;
  height:42px;
  border-radius:12px;
  margin-top:10px;
  font-weight:700;
}
.main{background:#238636;color:#fff;border:none}
.ghost{background:none;border:1px solid #30363d;color:#8b949e}
input {
  width: calc(100% - 24px); /* trừ padding 0 12px */
  box-sizing: border-box;    /* tính padding vào width */
  height:42px;
  border-radius:12px;
  padding:0 12px;
  margin-top:10px;
  background:#0f1720;
  border:1px solid #30363d;
  color:white;
}

</style>
</head>
<body>

<div class="wrap">
  <h1 id="count">${visitCount}</h1>
  <h3>Danh sách số người đã nhập tên</h3>
  <table id="listTable">
    <thead>
      <tr>
        <th>#</th>
        <th>Tên</th>
        <th>Thời gian</th>
        <th>IP</th>
        <th>UA</th>
        <th>VID</th>
      </tr>
    </thead>
    <tbody></tbody>
  </table>
</div>

<div id="mask">
  <div id="pop">
    <div id="step1">
      <h2>🎉 Chào mừng</h2>
      <p>Bạn là người thứ <b id="myIndex">${myIndex}</b></p>
      <button class="main" onclick="toStep2()">Ghi tên</button>
      <button class="ghost" onclick="closePop()">Huỷ</button>
    </div>

    <div id="step2" style="display:none">
      <h2>✍️ Nhập tên</h2>
      <input id="name" placeholder="Tên của bạn">
      <button class="main" onclick="send()">Xác nhận</button>
      <button class="ghost" onclick="closePop()">Huỷ</button>
    </div>
  </div>
</div>

<script>
const mask = document.getElementById("mask");
const step1 = document.getElementById("step1");
const step2 = document.getElementById("step2");
const indexEl = document.getElementById("myIndex");

// localStorage để lưu trạng thái popup
const sentKey = 'sent_name';
const cancelledKey = 'cancelled_name';

let sent = localStorage.getItem(sentKey) === '1';
let cancelled = localStorage.getItem(cancelledKey) === '1';

// SSE live update bảng và số lượt
const es = new EventSource("/events");
es.onmessage = function(e) {
  const d = JSON.parse(e.data);
  document.getElementById("count").innerText = d.visitCount;

  // Cập nhật bảng
  const tbody = document.querySelector("#listTable tbody");
  tbody.innerHTML = "";
  d.names.forEach(function(n){
    const tr = document.createElement("tr");
    ["order","name","time","ip","userAgent","vid"].forEach(key=>{
      const td = document.createElement("td");
      td.textContent = n[key] || "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
};

// Hiển thị popup khi load nếu chưa gửi và chưa huỷ
window.addEventListener("load", () => {
  if(!sent && !cancelled){
    mask.style.display = "flex";
  }
});

function toStep2(){
  step1.style.display = "none";
  step2.style.display = "block";
  document.getElementById("name").focus();
}

function closePop(){
  mask.style.display = "none";
  cancelled = true;
  localStorage.setItem(cancelledKey, '1'); // lưu trạng thái Huỷ
}

function send(){
  if(sent || cancelled) return; // chỉ gửi 1 lần
  const name = document.getElementById("name").value.trim();
  if(!name) return;

  fetch("/add-name", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({name, order: parseInt(indexEl.innerText)})
  }).then(() => {
    sent = true;
    localStorage.setItem(sentKey, '1'); // lưu trạng thái đã gửi
    closePop();
    document.querySelector("#step2 button.main").disabled = true;
  });
}
</script>
</body>
</html>
`);
});

/* ================= LOCK PAGE – GIỮ NGUYÊN CỦA MÀY ================= */
function sendLock(res, until, errorMsg = "") {
res.send(`
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Locked</title>
<link rel="icon" type="image/png" href="/icon.png">
<style>
:root{--h:44px}
html,body{
  margin:0;height:100%;
  background:#000;color:#eee;
  font-family:system-ui,monospace;
}
#wrap{
  height:100%;
  display:flex;
  justify-content:center;
  align-items:center;
}
#card{
  width:min(560px,95vw);
  max-height:90vh;
  background:#0b0b0b;
  border:2px solid #ff5555;
  border-radius:18px;
  padding:20px;
  overflow-y:auto;
}
h1{margin-top:0;color:#ff6666}
#time{margin:8px 0;font-size:16px}

#terms{
  background:#111;
  border:1px solid #333;
  border-radius:10px;
  padding:10px;
  height:140px;
  overflow-y:auto;
  font-size:14px;
  line-height:1.6;
  color:#ccc;
}

label{display:flex;gap:8px;margin-top:10px}

.pass-wrap{
  position:relative;
  margin-top:10px;
}
.pass-wrap span{
  position:absolute;
  left:12px;
  top:50%;
  transform:translateY(-50%);
  opacity:.7;
}
.pass-wrap input{
  height:var(--h);
  width:100%;
  padding:0 12px 0 38px;
  font-size:15px;
  font-weight:700;
  letter-spacing:1.5px;
  background:#0f1720;
  color:#e6edf3;
  border:2px solid #30363d;
  border-radius:12px;
  box-sizing:border-box;
}

button{
  height:var(--h);
  width:100%;
  margin-top:12px;
  font-weight:800;
  border-radius:12px;
}
button:disabled{opacity:.4}

.error{color:#ff4444;margin-top:8px}
</style>
</head>
<body>
<div id="wrap"><div id="card">
<h1>Trang đang bị khoá</h1>
<div id="time"></div>

<div id="terms">
<b>Cam kết sử dụng</b><br><br>
• Trang chỉ ghi nhận truy cập thực.<br>
• Reload không có giá trị thống kê.<br>
• Spam sẽ bị khoá dần theo cấp số nhân.<br>
• Càng cố tình, thời gian chờ càng dài.<br>
• Khoá tự gỡ khi hết thời gian.<br><br>
Vui lòng đọc hết trước khi mở khoá.
</div>

<label>
<input type="checkbox" id="agree" disabled>
Tôi đã đọc và hiểu
</label>

<form method="POST" action="/unlock">
<div class="pass-wrap">
<span>🔑</span>
<input type="password" name="pass" id="pass" placeholder="Mật khẩu gỡ khoá" disabled>
</div>
<button id="btn" disabled>GỠ KHOÁ</button>
${errorMsg ? `<div class="error">${errorMsg}</div>` : ""}
</form>
</div></div>

<script>
const until=${until};
const timeEl=document.getElementById("time");
const agree=document.getElementById("agree");
const pass=document.getElementById("pass");
const btn=document.getElementById("btn");
const terms=document.getElementById("terms");

function fmt(ms){
   if(ms<=0) return "Đã hết thời gian khoá";
  const s=Math.floor(ms/1000),
        m=Math.floor(s/60),
        h=Math.floor(m/60),
        d=Math.floor(h/24),
        y=Math.floor(d/365);
  if(y>0)return y+" năm "+(d%365)+" ngày";
  if(d>0)return d+" ngày "+(h%24)+" giờ";
  if(h>0)return h+" giờ "+(m%60)+" phút";
  if(m>0)return m+" phút "+(s%60)+" giây";
  return s+" giây";
}

setInterval(()=>{
  timeEl.innerText="⏳ Còn lại: "+fmt(until-Date.now());
},300);

terms.addEventListener("scroll",()=>{
  if(terms.scrollTop+terms.clientHeight>=terms.scrollHeight-5)
    agree.disabled=false;
});
agree.onchange=()=>{
  pass.disabled=!agree.checked;
  btn.disabled=!agree.checked;
};

window.onbeforeunload=()=>""; 
document.addEventListener("keydown",e=>{
  if(e.key==="F5"||(e.ctrlKey&&e.key==="r")) e.preventDefault();
});
</script>
</body>
</html>
`);
}

app.listen(PORT,()=>console.log("🔥 http://localhost:"+PORT));
