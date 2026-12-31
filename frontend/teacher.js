"use strict";

const tg = window.Telegram?.WebApp;
if (tg) {
  try { tg.ready(); tg.expand(); tg.setHeaderColor?.("#10131a"); tg.setBackgroundColor?.("#10131a"); } catch (e) { /* ignore */ }
}

const $ = id => document.getElementById(id);
const TOKEN_KEY = "teacher_token";

// توکن فقط در sessionStorage (با بستن تب پاک می‌شود)
const store = {
  get() { try { return sessionStorage.getItem(TOKEN_KEY); } catch (e) { return null; } },
  set(v) { try { sessionStorage.setItem(TOKEN_KEY, v); } catch (e) { /* ignore */ } },
  clear() { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } }
};

const telegramTeacherAuth = Boolean(tg?.initData);
let token = store.get();
// In Telegram, prefer signed initData over any stale password session from an older visit.
if (telegramTeacherAuth) { token = null; store.clear(); }
let openSessionId = null;
let refreshTimer = null;
let displayCodeTimer = null;

function authorizationValue() {
  // When logged in via password, use the bearer token. Otherwise use Telegram's signed initData.
  if (token) return "Bearer " + token;
  if (tg?.initData) return "tma " + tg.initData;
  return null;
}

// ---------------------------------------------------------------- کمکی‌ها
function errMessage(data, status) {
  const d = data?.detail;
  if (d && typeof d === "object" && !Array.isArray(d)) return d.message || "خطا";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return "اطلاعات واردشده معتبر نیست.";
  return "خطای سرور (" + status + ")";
}

async function rawApi(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const auth = authorizationValue();
  if (auth) headers["Authorization"] = auth;
  let res;
  try {
    res = await fetch("/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new Error("اتصال به سرور برقرار نشد.");
  }
  if (res.status === 401 && token) {
    logout(false);
    throw new Error("نشست منقضی شد؛ دوباره وارد شو.");
  }
  return res;
}

async function api(path, opts) {
  const res = await rawApi(path, opts);
  let data = null;
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) throw new Error(errMessage(data, res.status));
  return data;
}

// ساخت عنصر بدون innerHTML (جلوگیری از XSS از نام‌ها)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

function show(id, visible) { $(id).classList.toggle("hidden", !visible); }
function say(id, msg) { const n = $(id); n.textContent = msg; n.classList.remove("hidden"); }

function normNum(s) {
  return (s || "").trim()
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace("٫", ".").replace("،", ".");
}

function fmtRemaining(sec) {
  const m = Math.floor(sec / 60);
  return m >= 1 ? "حدود " + m + " دقیقه" : sec + " ثانیه";
}

// ---------------------------------------------------------------- ورود / خروج
$("loginBtn").addEventListener("click", async () => {
  $("loginBtn").disabled = true;
  try {
    const res = await fetch("/api/teacher/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: $("username").value.trim(), password: $("password").value })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(errMessage(data, res.status));
    token = data.token;
    store.set(token);
    $("password").value = "";
    $("who").textContent = "👤 " + data.username;
    await enterPanel();
  } catch (e) {
    say("loginStatus", e.message);
  } finally {
    $("loginBtn").disabled = false;
  }
});

$("password").addEventListener("keydown", e => { if (e.key === "Enter") $("loginBtn").click(); });

function logout(callServer = true) {
  if (callServer && token) rawApi("/teacher/logout", { method: "POST" }).catch(() => {});
  token = null;
  store.clear();
  clearInterval(refreshTimer);
  clearInterval(displayCodeTimer);
  openSessionId = null;
  show("panel", false);
  show("loginBox", true);
}

$("logoutBtn").addEventListener("click", () => {
  if (telegramTeacherAuth && !token) {
    try { tg.close(); } catch (e) { /* ignore */ }
    return;
  }
  logout(true);
});

async function enterPanel() {
  const me = await api("/teacher/me");
  show("loginBox", false);
  show("panel", true);
  show("adminPanel", !!me.is_admin);
  if (me.is_admin) await loadAdminPanel();
  await Promise.all([loadCourses(), loadSessions()]);
}

// ---------------------------------------------------------------- درس‌ها
async function loadCourses() {
  const courses = await api("/teacher/courses");
  for (const id of ["courseSelect","channelCourseSelect","featureCourseSelect"]) {
    const sel=$(id); if(!sel) continue;
    const previous=sel.value; sel.replaceChildren();
    if (!courses.length) sel.append(el("option", { value: "" }, "ابتدا یک درس اضافه کن"));
    for (const c of courses) sel.append(el("option", { value: c.id }, c.name + " (" + c.course_code + ")"));
    if(previous && courses.some(c=>String(c.id)===previous)) sel.value=previous;
  }
  await Promise.all([loadCourseChannel().catch(()=>{}), loadCourseFeatureSettings().catch(()=>{})]);
}

$("addCourse").addEventListener("click", async () => {
  try {
    await api("/teacher/courses", {
      method: "POST",
      body: { course_code: $("courseCode").value, name: $("courseName").value }
    });
    $("courseCode").value = "";
    $("courseName").value = "";
    $("courseStatus").textContent = "✓ درس اضافه شد.";
    await loadCourses();
  } catch (e) {
    $("courseStatus").textContent = e.message;
  }
});

// ---------------------------------------------------------------- کانال اختصاصی هر درس
async function loadCourseChannel(){
  const id=$("channelCourseSelect")?.value;
  if(!id){$("courseChannelId").value="";$("courseChannelTitle").value="";return}
  try{const x=await api("/teacher/courses/"+id+"/channel");$("courseChannelId").value=x.chat_id||"";$("courseChannelTitle").value=x.title||"";}catch(e){$("courseChannelStatus").textContent=e.message}
}
$("channelCourseSelect")?.addEventListener("change",loadCourseChannel);
$("saveCourseChannel")?.addEventListener("click",async()=>{
  const id=$("channelCourseSelect").value;if(!id){$("courseChannelStatus").textContent="ابتدا درس را انتخاب کن.";return}
  try{await api("/teacher/courses/"+id+"/channel",{method:"PUT",body:{chat_id:$("courseChannelId").value.trim()||null,title:$("courseChannelTitle").value.trim()||null}});$("courseChannelStatus").textContent="کانال اختصاصی این درس ذخیره شد؛ عکس‌های محیط کلاس و گزارش‌های این درس از این کانال استفاده می‌کنند.";}catch(e){$("courseChannelStatus").textContent=e.message}
});

$("sendCourseChannelMessage")?.addEventListener("click",async()=>{
  const id=$("channelCourseSelect").value;const body=$("courseChannelMessage").value.trim();
  if(!id){$("courseChannelStatus").textContent="ابتدا درس را انتخاب کن.";return}
  if(!body){$("courseChannelStatus").textContent="متن پیام را وارد کن.";return}
  try{await api("/teacher/courses/"+id+"/channel/message",{method:"POST",body:{body}});$("courseChannelStatus").textContent="پیام به کانال درس ارسال شد.";$("courseChannelMessage").value=""}catch(e){$("courseChannelStatus").textContent=e.message}
});

async function loadCourseFeatureSettings() {
  const id=$("featureCourseSelect")?.value;
  if(!id) return;
  try {
    const items=await api("/teacher/courses/"+id+"/feature-settings");
    const rotating=items.find(x=>x.key==="rotating_code");
    if(rotating){
      $("rotatingCodeEnabled").checked=!!rotating.settings.enabled;
      $("rotatingCodeInterval").value=rotating.settings.interval_seconds||45;
      $("courseFeaturesStatus").textContent="تنظیمات فعلی بارگذاری شد. کد چرخشی به‌صورت پیش‌فرض غیرفعال است.";
    }
  } catch(e) { $("courseFeaturesStatus").textContent=e.message; }
}
$("featureCourseSelect")?.addEventListener("change",loadCourseFeatureSettings);
$("saveCourseFeatures")?.addEventListener("click",async()=>{
  const id=$("featureCourseSelect").value;
  const interval=Number(normNum($("rotatingCodeInterval").value));
  if(!id){$("courseFeaturesStatus").textContent="ابتدا درس را انتخاب کن.";return;}
  if(!Number.isInteger(interval)||interval<30||interval>60){$("courseFeaturesStatus").textContent="بازه چرخش باید عدد صحیح بین ۳۰ تا ۶۰ ثانیه باشد.";return;}
  try {
    const result=await api("/teacher/courses/"+id+"/feature-settings/rotating_code",{method:"PATCH",body:{settings:{enabled:$("rotatingCodeEnabled").checked,interval_seconds:interval}}});
    $("courseFeaturesStatus").textContent="تنظیمات این درس ذخیره شد.";
    if(openSessionId) await loadDisplayCode().catch(()=>{});
  } catch(e) { $("courseFeaturesStatus").textContent=e.message; }
});

// ---------------------------------------------------------------- جلسه جدید
$("useMyLocation").addEventListener("click", () => {
  $("locStatus").textContent = "در حال گرفتن موقعیت...";
  if (!navigator.geolocation) { $("locStatus").textContent = "مرورگر موقعیت‌یابی ندارد."; return; }
  navigator.geolocation.getCurrentPosition(
    p => {
      $("lat").value = p.coords.latitude.toFixed(6);
      $("lon").value = p.coords.longitude.toFixed(6);
      $("locStatus").textContent = "✓ موقعیت ثبت شد (دقت ±" + Math.round(p.coords.accuracy) + " متر).";
    },
    () => { $("locStatus").textContent = "دریافت موقعیت ناموفق بود؛ اجازه دسترسی را بررسی کن یا مختصات را دستی وارد کن."; },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
  );
});

$("createSession").addEventListener("click", async () => {
  const lat = parseFloat(normNum($("lat").value));
  const lon = parseFloat(normNum($("lon").value));
  const courseId = parseInt($("courseSelect").value, 10);
  if (!courseId) return say("createStatus", "ابتدا یک درس انتخاب کن.");
  const gpsRequired = $("gpsRequired").checked;
  if (gpsRequired && (!Number.isFinite(lat) || !Number.isFinite(lon))) return say("createStatus", "برای GPS اجباری، مختصات کلاس را وارد کن یا موقعیت فعلی را بگیر.");

  $("createSession").disabled = true;
  try {
    const res = await api("/teacher/sessions", {
      method: "POST",
      body: {
        course_id: courseId,
        gps_required: gpsRequired,
        gps_skip_allowed: $("gpsSkipAllowed").checked,
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lon) ? lon : null,
        radius: parseFloat(normNum($("radius").value)),
        duration_minutes: parseInt(normNum($("duration").value), 10)
      }
    });
    say("createStatus", "✓ جلسه ساخته شد. کد حضور: " + res.session_code);
    await loadSessions();
    await openDetail(res.id);
  } catch (e) {
    say("createStatus", e.message);
  } finally {
    $("createSession").disabled = false;
  }
});

// ---------------------------------------------------------------- فهرست جلسه‌ها
async function loadSessions() {
  const list = await api("/teacher/sessions");
  const box = $("sessionList");
  box.replaceChildren();
  if (!list.length) { box.textContent = "هنوز جلسه‌ای نساخته‌ای."; return; }

  const wrap = el("div", { class: "tablewrap" });
  const table = el("table");
  table.append(el("thead", {}, el("tr", {},
    ...["درس", "شروع", "کد", "حاضر", "وضعیت", ""].map(h => el("th", {}, h)))));
  const body = el("tbody");
  for (const s of list) {
    body.append(el("tr", {},
      el("td", {}, s.course_name),
      el("td", {}, s.start),
      el("td", { dir: "ltr" }, s.session_code),
      el("td", {}, s.present_count),
      el("td", {}, el("span", { class: "tag " + (s.active ? "on" : "off") }, s.active ? "فعال" : "پایان‌یافته")),
      el("td", {}, el("button", { class: "small", onclick: () => openDetail(s.id) }, "مشاهده"))
    ));
  }
  table.append(body);
  wrap.append(table);
  box.append(wrap);
}

// ---------------------------------------------------------------- جزئیات جلسه
async function openDetail(id) {
  openSessionId = id;
  show("detail", true);
  await refreshDetail();
  await loadSummaries().catch(() => {});
  clearInterval(refreshTimer);
  clearInterval(displayCodeTimer);
  refreshTimer = setInterval(() => { if (openSessionId) refreshDetail().catch(() => {}); }, 10000);
  displayCodeTimer = setInterval(() => { if (openSessionId) loadDisplayCode().catch(() => {}); }, 2500);
  $("detail").scrollIntoView({ behavior: "smooth" });
}

async function refreshDetail() {
  if (!openSessionId) return;
  const d = await api("/teacher/sessions/" + openSessionId);
  const s = d.session;

  $("detailTitle").textContent = s.course_name;
  $("detailCode").textContent = s.session_code;
  $("detailCount").textContent = d.count;
  $("detailMeta").textContent = "شروع: " + s.start + " | شعاع مجاز: " + s.radius + " متر | " +
    (s.active ? "فعال — باقی‌مانده: " + fmtRemaining(s.remaining_seconds) : "پایان‌یافته");
  $("endBtn").classList.toggle("hidden", !s.active);

  const rows = $("presentRows");
  rows.replaceChildren();
  if (!d.present.length) rows.append(el("tr", {}, el("td", { colspan: 8, class: "small" }, "هنوز رکوردی در دفتر این جلسه نیست.")));
  const statusFa={present:"حاضر",late:"تأخیر",absent:"غایب",excused_absence:"غیبت موجه"};
  for (const p of d.present) {
    const manage=el("div",{class:"row2"});
    if(p.student_id) manage.append(el("button", { class: "small danger", onclick: async () => { const reason=prompt("دلیل مسدودسازی (شماره دانشجویی برای ثبت‌نام مجدد آزاد می‌شود):"); if(reason===null)return; try{await api("/teacher/students/"+p.student_id+"/ban",{method:"POST",body:{banned:true,reason}});alert("حساب مسدود شد.");}catch(e){alert(e.message)} } }, "مسدودسازی"));
    manage.append(el("button",{class:"small secondary",onclick:()=>{$("manualStudentNumber").value=p.student_number;$("manualStatus").value=p.status;$("manualReason").value="اصلاح دستی وضعیت";$("manualStudentNumber").scrollIntoView({behavior:"smooth"})}} ,"اصلاح"));
    rows.append(el("tr", {},
      el("td", { dir: "ltr" }, p.student_number),
      el("td", {}, p.name),
      el("td", {}, (p.time||"—").length>10 ? (p.time||"—").slice(11) : (p.time||"—")),
      el("td", {}, statusFa[p.status]||p.status),
      el("td", {}, p.distance == null ? "—" : p.distance + " m"),
      el("td", {}, p.similarity == null ? "—" : p.similarity),
      el("td", {}, p.has_photo && p.student_id
        ? el("button", { class: "small secondary", onclick: () => showPhoto(s.id, p.student_id) }, "عکس")
        : "—"),
      el("td", {}, manage)
    ));
  }
  loadCourseRoster(s.course_id).catch(()=>{});

  const att = $("attemptRows");
  att.replaceChildren();
  if (!d.attempts.length) att.append(el("tr", {}, el("td", { colspan: 5, class: "small" }, "تلاش ناموفقی ثبت نشده است.")));
  for (const a of d.attempts) {
    const extra = [];
    if (a.similarity !== null) extra.push("چهره " + a.similarity);
    if (a.distance !== null) extra.push("فاصله " + a.distance + " m");
    att.append(el("tr", {},
      el("td", { dir: "ltr" }, a.student_number),
      el("td", {}, a.name),
      el("td", {}, a.time.slice(11)),
      el("td", { class: "bad" }, a.reason),
      el("td", { class: "small" }, extra.join(" | ") || "—")
    ));
  }
}

$("closeDetail").addEventListener("click", () => {
  openSessionId = null;
  clearInterval(refreshTimer);
  clearInterval(displayCodeTimer);
  show("detail", false);
  loadSessions().catch(() => {});
});

$("endBtn").addEventListener("click", async () => {
  if (!confirm("جلسه پایان یابد؟ دانشجوها دیگر نمی‌توانند ثبت حضور کنند.")) return;
  try {
    await api("/teacher/sessions/" + openSessionId + "/end", { method: "POST" });
    await refreshDetail();
    await loadSessions();
  } catch (e) {
    alert(e.message);
  }
});

// دانلود CSV با هدر Authorization (لینک ساده نمی‌تواند توکن بفرستد)
$("csvBtn").addEventListener("click", async () => {
  try {
    const res = await rawApi("/teacher/sessions/" + openSessionId + "/export.csv");
    if (!res.ok) throw new Error("دانلود ناموفق بود.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: "attendance_session_" + openSessionId + ".csv" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) {
    alert(e.message);
  }
});

$("xlsxBtn").addEventListener("click", async () => {
  try {
    const res = await rawApi("/teacher/sessions/" + openSessionId + "/export.xlsx");
    if (!res.ok) throw new Error("دانلود Excel ناموفق بود.");
    const blob = await res.blob(); const url = URL.createObjectURL(blob);
    const a = el("a", {href:url,download:"attendance_session_"+openSessionId+".xlsx"});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  } catch(e) { alert(e.message); }
});

// ---------------------------------------------------------------- عکس کلاس دانشجو
async function showPhoto(sessionId, studentId) {
  try {
    const res = await rawApi("/teacher/sessions/" + sessionId + "/photo/" + studentId);
    if (!res.ok) throw new Error("عکس در دسترس نیست (ممکن است پاک‌سازی شده باشد).");
    const blob = await res.blob();
    const old = $("photoImg").src;
    $("photoImg").src = URL.createObjectURL(blob);
    if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
    show("photoModal", true);
    $("photoModal").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    alert(e.message);
  }
}


$("photoClose").addEventListener("click", () => show("photoModal", false));

// ---------------------------------------------------------------- پنل مدیریتی (پس از ورود همان فرم ورود)
async function loadAdminPanel(){
  try{const counts=await api("/admin/overview");$("adminStats").textContent=`استادها: ${counts.teachers} | دانشجویان: ${counts.students} | درس‌ها: ${counts.courses} | جلسه‌ها: ${counts.sessions}`;}catch(e){$("adminStats").textContent=e.message}
  await Promise.all([loadAdminTeachers(),loadAdminStudents()]);
}
async function loadAdminTeachers(){
  const box=$("adminTeacherRows");if(!box)return;
  try{const list=await api("/admin/teachers");box.replaceChildren();if(!list.length){box.textContent="حساب استادی وجود ندارد.";return}
    const wrap=el("div",{class:"tablewrap"}),table=el("table"),body=el("tbody");table.append(el("thead",{},el("tr",{},...["نام کاربری","وضعیت","درس‌ها","مدیریت"].map(t=>el("th",{},t)))));
    for(const t of list){const controls=el("div",{class:"row2"},el("button",{class:"small secondary",onclick:async()=>{await api("/admin/teachers/"+t.id,{method:"PATCH",body:{active:!t.is_active}});await loadAdminTeachers();}},t.is_active?"غیرفعال‌کردن":"فعال‌کردن"),el("button",{class:"small danger",onclick:async()=>{if(!confirm("حذف حساب استاد و درس‌های متعلق به او؟"))return;try{await api("/admin/teachers/"+t.id,{method:"DELETE"});await loadAdminTeachers();await loadAdminPanel()}catch(e){alert(e.message)}}},"حذف"));body.append(el("tr",{},el("td",{},t.username),el("td",{},t.is_active?"فعال":"غیرفعال"),el("td",{},t.course_count),el("td",{},controls)))}
    table.append(body);wrap.append(table);box.append(wrap);
  }catch(e){box.textContent=e.message}
}
$("createTeacherAccount")?.addEventListener("click",async()=>{
  try{await api("/admin/teachers",{method:"POST",body:{username:$("newTeacherUsername").value.trim(),password:$("newTeacherPassword").value}});$("adminTeacherStatus").textContent="حساب استاد ساخته شد.";$("newTeacherUsername").value="";$("newTeacherPassword").value="";await loadAdminPanel()}catch(e){$("adminTeacherStatus").textContent=e.message}
});
async function loadAdminStudents(){
  const box=$("adminStudentRows");if(!box)return;
  try{const q=$("adminStudentSearch").value.trim();const list=await api("/admin/students"+(q?"?q="+encodeURIComponent(q):""));box.replaceChildren();if(!list.length){box.textContent="دانشجویی پیدا نشد.";return}
    const wrap=el("div",{class:"tablewrap"}),table=el("table"),body=el("tbody");table.append(el("thead",{},el("tr",{},...["شماره دانشجویی","نام","وضعیت","مدیریت"].map(t=>el("th",{},t)))));
    for(const st of list){const actions=el("div",{class:"row2"},el("button",{class:"small secondary",onclick:async()=>{const first_name=prompt("نام",st.first_name);if(first_name===null)return;const last_name=prompt("نام خانوادگی",st.last_name);if(last_name===null)return;const student_number=prompt("شماره دانشجویی",st.display_student_number||st.student_number);if(student_number===null)return;try{await api("/admin/students/"+st.id,{method:"PATCH",body:{first_name,last_name,student_number}});await loadAdminStudents()}catch(e){alert(e.message)}}},"ویرایش"),el("button",{class:"small secondary",onclick:async()=>{const reason=prompt("دلیل تغییر وضعیت",st.ban_reason||"");if(reason===null)return;try{await api("/admin/students/"+st.id+"/ban",{method:"POST",body:{banned:!st.is_banned,reason}});await loadAdminPanel()}catch(e){alert(e.message)}}},st.is_banned?"رفع مسدودی":"مسدودسازی"),el("button",{class:"small danger",onclick:async()=>{if(!confirm("حذف کامل دانشجو و سابقه حضورهای او؟ این کار برگشت‌پذیر نیست."))return;try{await api("/admin/students/"+st.id,{method:"DELETE"});await loadAdminPanel()}catch(e){alert(e.message)}}},"حذف کامل"));body.append(el("tr",{},el("td",{dir:"ltr"},st.display_student_number||st.student_number),el("td",{},st.first_name+" "+st.last_name),el("td",{},st.is_banned?"مسدود":"فعال"),el("td",{},actions)))}
    table.append(body);wrap.append(table);box.append(wrap);
  }catch(e){box.textContent=e.message}
}
$("refreshAdminStudents")?.addEventListener("click",loadAdminStudents);
$("adminStudentSearch")?.addEventListener("keydown",e=>{if(e.key==="Enter")loadAdminStudents()});

// ---------------------------------------------------------------- شروع
(async function boot() {
  if (!token && !telegramTeacherAuth) return;
  try {
    await enterPanel();
    const displayName = tg?.initDataUnsafe?.user?.first_name || "استاد";
    $("who").textContent = "👤 " + displayName;
  } catch (e) {
    show("panel", false);
    show("loginBox", true);
    say("loginStatus", telegramTeacherAuth ? e.message : "نشست قبلی منقضی شده؛ دوباره وارد شو.");
    if (token) logout(false);
  }
})();


// Per-session options and review tools for the added modules.
async function loadSessionSettings() {
  if (!openSessionId) return;
  const x=await api("/teacher/sessions/"+openSessionId+"/settings");
  const map={setGpsRequired:"gps_required",setVoiceMessage:"voice_message_enabled",setSummaryEnabled:"summary_enabled",setPublishAudio:"publish_audio"};
  for(const [id,key] of Object.entries(map)) if($(id)) $(id).checked=!!x[key];
  if($("setGpsSkipAllowed")) $("setGpsSkipAllowed").checked=!!x.gps_skip_allowed;
  if($("setGpsLatitude")) $("setGpsLatitude").value=x.latitude||"";
  if($("setGpsLongitude")) $("setGpsLongitude").value=x.longitude||"";
  if($("setRadius")) $("setRadius").value=x.radius||100;
  if($("setPublishMode")) $("setPublishMode").value=x.publish_mode||"each";
  if($("setRetention")) $("setRetention").value=x.retention_days||30;
}
$("saveSessionSettings")?.addEventListener("click",async()=>{
  if(!openSessionId)return;
  try{await api("/teacher/sessions/"+openSessionId+"/settings",{method:"PATCH",body:{gps_required:$("setGpsRequired").checked,gps_skip_allowed:$("setGpsSkipAllowed").checked,latitude:$("setGpsLatitude").value.trim()?Number(normNum($("setGpsLatitude").value)):null,longitude:$("setGpsLongitude").value.trim()?Number(normNum($("setGpsLongitude").value)):null,radius:Number(normNum($("setRadius").value||"100")),voice_message_enabled:$("setVoiceMessage").checked,summary_enabled:$("setSummaryEnabled").checked,publish_audio:$("setPublishAudio").checked,publish_mode:$("setPublishMode").value,retention_days:Number($("setRetention").value)}});$("settingsStatus").textContent="تنظیمات ذخیره شد."}catch(e){$("settingsStatus").textContent=e.message}
});
$("saveManualAttendance")?.addEventListener("click",async()=>{
  if(!openSessionId)return;
  const student_number=normNum($("manualStudentNumber").value).replace(/[^0-9]/g,"");
  const reason=$("manualReason").value.trim();
  if(!student_number){$("manualAttendanceStatus").textContent="شماره دانشجویی لازم است.";return}
  if(reason.length<3){$("manualAttendanceStatus").textContent="دلیل ثبت یا اصلاح دستی را وارد کن.";return}
  try{await api("/teacher/sessions/"+openSessionId+"/manual-attendance",{method:"POST",body:{student_number,status:$("manualStatus").value,reason}});$("manualAttendanceStatus").textContent="وضعیت با دلیل ثبت شد.";await refreshDetail();await loadSessions();}catch(e){$("manualAttendanceStatus").textContent=e.message}
});
async function loadCourseRoster(courseId){
  const box=$("rosterRows"); if(!box||!courseId)return;
  try{const list=await api("/teacher/courses/"+courseId+"/roster");box.replaceChildren();if(!list.length){box.textContent="دفتر این درس خالی است.";return}
    const wrap=el("div",{class:"tablewrap"}),table=el("table"),body=el("tbody");table.append(el("thead",{},el("tr",{},...["شماره دانشجویی","نام","وضعیت ثبت در برنامه"].map(t=>el("th",{},t)))));for(const r of list){body.append(el("tr",{},el("td",{dir:"ltr"},r.student_number),el("td",{},r.first_name+" "+r.last_name),el("td",{},r.telegram_id?"متصل به تلگرام":"بدون ثبت‌نام")))}table.append(body);wrap.append(table);box.append(wrap);
  }catch(e){box.textContent=e.message}
}
$("addRosterStudent")?.addEventListener("click",async()=>{
  if(!openSessionId)return;const detail=await api("/teacher/sessions/"+openSessionId);const student_number=normNum($("rosterNumber").value).replace(/[^0-9]/g,"");const first_name=$("rosterFirstName").value.trim();const last_name=$("rosterLastName").value.trim();
  if(!student_number||!first_name||!last_name){$("rosterStatus").textContent="شماره دانشجویی، نام و نام خانوادگی را کامل کن.";return}
  try{await api("/teacher/courses/"+detail.session.course_id+"/roster",{method:"POST",body:{student_number,first_name,last_name}});$("rosterStatus").textContent="دانشجو به دفتر درس اضافه شد.";$("rosterNumber").value="";$("rosterFirstName").value="";$("rosterLastName").value="";await loadCourseRoster(detail.session.course_id);await refreshDetail()}catch(e){$("rosterStatus").textContent=e.message}
});

$("uploadBoardPhoto")?.addEventListener("click",async()=>{
  const f=$("boardPhotoFile").files?.[0]; if(!f||!openSessionId){$("boardPhotoStatus").textContent="ابتدا عکس و جلسه را انتخاب کن.";return}
  const form=new FormData();form.append("file",f,f.name);
  try{const r=await fetch("/api/teacher/sessions/"+openSessionId+"/board-photo",{method:"POST",headers:{Authorization:authorizationValue()},body:form});const d=await r.json();if(!r.ok)throw new Error(d?.detail?.message||d?.detail||"خطا");$("boardPhotoStatus").textContent="عکس تخته ذخیره شد."}catch(e){$("boardPhotoStatus").textContent=e.message}
});
$("refreshVoices")?.addEventListener("click",async()=>{
  if(!openSessionId)return; const box=$("voiceSubmissions");box.textContent="در حال بارگذاری…";
  try{const list=await api("/teacher/sessions/"+openSessionId+"/voice-submissions");box.replaceChildren();if(!list.length){box.textContent="ویسی برای بررسی وجود ندارد.";return}
    for(const v of list){const div=el("div",{class:"card"},el("p",{},`${v.first_name} ${v.last_name} — ${v.student_number} — ${v.kind} — ${v.status}`));const audio=el("audio",{controls:true,preload:"none"});const btn=el("button",{class:"secondary small",onclick:async()=>{const r=await rawApi("/teacher/voice/"+v.id+"/audio");if(!r.ok){alert("دریافت ویس ناموفق بود");return}audio.src=URL.createObjectURL(await r.blob())}},"بارگذاری ویس");const approve=el("button",{class:"small",onclick:async()=>{const reason=prompt("دلیل تأیید حضور:","تأیید دستی استاد");if(!reason)return;await api("/teacher/voice/"+v.id+"/review",{method:"POST",body:{status:"reviewed",review_note:reason}});$("refreshVoices").click()}},"بررسی شد");const reject=el("button",{class:"danger small",onclick:async()=>{const reason=prompt("دلیل رد ویس:","تأیید نشد");if(!reason)return;await api("/teacher/voice/"+v.id+"/review",{method:"POST",body:{status:"rejected",review_note:reason}});$("refreshVoices").click()}},"رد");div.append(btn,audio,approve,reject);box.append(div)}
  }catch(e){box.textContent=e.message}
});
$("sendStudentMessage")?.addEventListener("click",async()=>{try{await api("/teacher/students/by-number/"+encodeURIComponent($("messageStudentNumber").value.trim())+"/message",{method:"POST",body:{body:$("studentMessage").value}});$("messageStatus").textContent="پیام ارسال شد."}catch(e){$("messageStatus").textContent=e.message}});
const _oldRefreshDetail=refreshDetail;
refreshDetail=async function(){await _oldRefreshDetail();await Promise.all([loadSessionSettings().catch(()=>{}),loadDisplayCode().catch(()=>{}),loadAbsenceExcuses().catch(()=>{})]);};


// کد نمایشی؛ هنگام فعال بودن، هر چند ثانیه تازه می‌شود و کد قبلی نیز نمایش داده می‌شود.
async function loadDisplayCode() {
  if(!openSessionId || !$("displayCodeMeta")) return;
  const data=await api("/teacher/sessions/"+openSessionId+"/display-code");
  $("detailCode").textContent=data.current_code;
  if(data.rotation_enabled){
    $("displayCodeMeta").textContent=`کد چرخشی فعال — هر ${data.interval_seconds} ثانیه عوض می‌شود. کد قبلی ${data.previous_code} نیز تا یک بازه پذیرفته می‌شود. تغییر بعدی حدود ${data.seconds_until_rotation} ثانیه دیگر.`;
  } else {
    $("displayCodeMeta").textContent="کد ثابت جلسه؛ کد چرخشی برای این درس خاموش است.";
  }
}
$("refreshDisplayCode")?.addEventListener("click",()=>loadDisplayCode().catch(e=>$("displayCodeMeta").textContent=e.message));

async function loadAbsenceExcuses() {
  if(!openSessionId || !$("absenceExcuses")) return;
  const box=$("absenceExcuses"); box.textContent="در حال بارگذاری درخواست‌ها…";
  try {
    const rows=await api("/teacher/sessions/"+openSessionId+"/absence-excuses"); box.replaceChildren();
    if(!rows.length){box.textContent="درخواستی برای غیبت موجه ثبت نشده است.";return;}
    const labels={pending:"در انتظار بررسی",approved:"تأیید شد",rejected:"رد شد"};
    for(const item of rows){
      const card=el("div",{class:"card"},
        el("strong",{},`${item.first_name} ${item.last_name} — ${item.student_number}`),
        el("p",{class:"small"},`${labels[item.status]||item.status} | ${item.created||""}`),
        el("p",{},item.reason));
      if(item.review_note) card.append(el("p",{class:"small"},"یادداشت استاد: "+item.review_note));
      if(item.status==="pending"){
        const note=el("textarea",{rows:"2",maxlength:"1000",placeholder:"پاسخ استاد (اختیاری)"});
        const actions=el("div",{class:"row2"});
        const approve=el("button",{class:"small",onclick:async()=>{await reviewExcuse(item.id,"approved",note.value,approve);}} ,"تأیید غیبت موجه");
        const reject=el("button",{class:"small danger",onclick:async()=>{await reviewExcuse(item.id,"rejected",note.value,reject);}} ,"رد درخواست");
        actions.append(approve,reject);card.append(note,actions);
      }
      box.append(card);
    }
  } catch(e){box.textContent=e.message;}
}
async function reviewExcuse(id,status,review_note,button){
  button.disabled=true;
  try{await api("/teacher/absence-excuses/"+id+"/review",{method:"POST",body:{status,review_note}});await loadAbsenceExcuses();await refreshDetail();}
  catch(e){alert(e.message);button.disabled=false;}
}
$("refreshExcuses")?.addEventListener("click",()=>loadAbsenceExcuses());

// متن‌های خلاصه ارسالی دانشجویان؛ دسترسی همواره محدود به جلسه‌های همین استاد است.
async function loadSummaries() {
  if (!openSessionId || !$("studentSummaries")) return;
  const box = $("studentSummaries");
  box.textContent = "در حال بارگذاری خلاصه‌ها…";
  try {
    const summaries = await api("/teacher/sessions/" + openSessionId + "/summaries");
    box.replaceChildren();
    if (!summaries.length) { box.textContent = "هنوز خلاصه‌ای برای این جلسه ارسال نشده است."; return; }
    const faStatus = { pending: "در انتظار بررسی", reviewed: "بررسی شد", needs_revision: "نیازمند بازبینی" };
    for (const item of summaries) {
      const card = el("div", { class: "card" });
      card.append(
        el("strong", {}, `${item.first_name} ${item.last_name} — ${item.student_number}`),
        el("p", { class: "small" }, `${faStatus[item.status] || item.status} | ${item.created || ""}`),
        el("p", {}, item.body)
      );
      if (item.review_note) card.append(el("p", { class: "small" }, "یادداشت قبلی استاد: " + item.review_note));
      const note = el("textarea", { rows: "2", maxlength: "1000", placeholder: "یادداشت یا بازخورد استاد (اختیاری)" });
      if (item.review_note) note.value = item.review_note;
      const actions = el("div", { class: "row2" });
      const reviewed = el("button", { class: "small", onclick: async () => {
        await saveSummaryReview(item.id, "reviewed", note.value, reviewed);
      } }, "بررسی شد");
      const revise = el("button", { class: "small secondary", onclick: async () => {
        await saveSummaryReview(item.id, "needs_revision", note.value, revise);
      } }, "نیازمند بازبینی");
      actions.append(reviewed, revise); card.append(note, actions); box.append(card);
    }
  } catch (e) { box.textContent = e.message; }
}

async function saveSummaryReview(id, status, review_note, button) {
  button.disabled = true;
  try {
    await api("/teacher/summaries/" + id + "/review", { method: "POST", body: { status, review_note } });
    await loadSummaries();
  } catch (e) { alert(e.message); }
  finally { button.disabled = false; }
}

$("refreshSummaries")?.addEventListener("click", loadSummaries);
