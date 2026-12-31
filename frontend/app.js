"use strict";

// =====================================================================
// تنظیمات آزمون زنده چهره
// =====================================================================
const YAW_THRESHOLD = 15;          // حداقل تغییر زاویه سر (درجه)
const FINGER_STABLE_FRAMES = 4;    // فریم‌های متوالی لازم برای تأیید انگشت‌ها
const YAW_STABLE_FRAMES = 3;       // فریم‌های متوالی لازم برای تأیید چرخش سر
// اگر چپ و راست برعکس تشخیص داده شد، علامت را عوض کن (+1 یا -1).
const YAW_SIGN_LEFT = 1;
const GPS_MAX_AGE_MS = 60 * 1000;  // موقعیت قدیمی‌تر از این، قبل از ثبت دوباره گرفته می‌شود

const HUMAN_LOCAL = { js: "/human/human.js", models: "/human/models/" };
const MEDIAPIPE_HANDS = "/mediapipe/hands/";

// =====================================================================
// تلگرام و ارتباط با API
// =====================================================================
const tg = window.Telegram?.WebApp;
if (tg) {
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();   // کشیدن به پایین وسط آزمون برنامه را نبندد
    tg.setHeaderColor?.("#10131a");
    tg.setBackgroundColor?.("#10131a");
  } catch (e) { /* نسخه‌های قدیمی تلگرام */ }
}

const $ = id => document.getElementById(id);
const DEV_ID = new URLSearchParams(location.search).get("dev"); // فقط تست محلی

function authHeader() {
  if (tg?.initData) return "tma " + tg.initData;
  if (DEV_ID) return "dev " + DEV_ID;
  return null;
}

function parseError(data, status) {
  const d = data?.detail;
  if (d && typeof d === "object" && !Array.isArray(d)) {
    return { message: d.message || "خطا", code: d.code, retry: !!d.retry };
  }
  if (typeof d === "string") return { message: d };
  if (Array.isArray(d)) return { message: "اطلاعات واردشده معتبر نیست؛ فرم را بررسی کن." };
  return { message: "خطای سرور (" + status + ")" };
}

async function api(path, { method = "GET", body } = {}) {
  const auth = authHeader();
  if (!auth) throw new Error("این برنامه را از داخل تلگرام باز کن.");
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json", "Authorization": auth },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) {
    throw new Error("اتصال به سرور برقرار نشد. اینترنت را بررسی کن.");
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* بدنه خالی */ }
  if (!res.ok) {
    const p = parseError(data, res.status);
    const err = new Error(p.message);
    err.status = res.status;
    err.code = p.code;
    err.retry = p.retry;
    throw err;
  }
  return data;
}

function normDigits(s) {
  return (s || "").trim()
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
}

const setText = (el, msg) => { el.textContent = msg; };
const setLocked = (id, locked) => $(id).classList.toggle("locked", locked);
const setDone = (id, done) => $(id).classList.toggle("done", done);

function showScreen(name) {
  for (const id of ["screenLoading", "screenRegister", "screenAttend", "screenDone"]) {
    $(id).classList.toggle("hidden", id !== name);
  }
}

// =====================================================================
// وضعیت برنامه
// =====================================================================
const state = {
  human: null,
  humanPromise: null,
  hands: null,
  handsPromise: null,
  latestFingerCount: null,
  me: null,
  referenceEmbeddings: [],
  faceModel: "arcface-mobilefacenet-w600k-v1",
  faceThreshold: 0.40,
  localFaceSimilarity: null,

  session: null,        // {code, course_name, ...}
  gps: null,            // {latitude, longitude, accuracy, at}
  gpsOk: false,
  gpsRequired: false,
  gpsSkipAllowed: false,
  gpsSkipped: false,
  voiceMessageEnabled: false,
  voiceSubmitted: false,
  classPhoto: null,     // data URL (jpeg)
  challenge: null,      // {id, fingers, direction}
  deadline: 0,          // زمان پایان مهلت چالش (ms)

  rearStream: null,
  frontStream: null,
  running: false,
  busy: false,
  stage: "idle",
  rafId: null,
  fingerStreak: 0,
  yawStreak: 0,
  baselineYaw: [],
  faceFrame: null,
  liveEmbedding: null
};

// =====================================================================
// بارگذاری Human.js فقط از سرور خود سامانه
// =====================================================================
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("بارگذاری ناموفق: " + src));
    document.head.appendChild(s);
  });
}

async function initHuman() {
  await loadScript(HUMAN_LOCAL.js);
  setText($("sysStatus"), "در حال بارگذاری مدل تشخیص چهره...");
  const human = new Human.Human({
    backend: "webgl",
    modelBasePath: HUMAN_LOCAL.models,
    debug: false,
    face: {
      enabled: true,
      detector: { enabled: true, rotation: true, maxDetected: 3, minConfidence: 0.45 },
      mesh: { enabled: true }, description: { enabled: false },
      iris: { enabled: false }, emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false }
    },
    hand: { enabled: false }, body: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }
  });
  await human.load();
  state.human = human;
  setText($("sysStatus"), "مدل تشخیص چهره آماده است.");
  return human;
}

async function ensureHuman() {
  try {
    return await state.humanPromise;
  } catch (e) {
    console.error(e);
    throw new Error("بارگذاری مدل‌های تشخیص چهره ناموفق بود. صفحه را دوباره باز کن.");
  }
}

// =====================================================================
// توابع عمومی دوربین و تصویر
// =====================================================================
function stopStream(stream) {
  if (stream) stream.getTracks().forEach(t => t.stop());
}

function stopRearCamera() {
  stopStream(state.rearStream);
  state.rearStream = null;
  $("rearVideo").srcObject = null;
  $("rearVideo").classList.add("hidden");
  $("captureClass").disabled = true;
  $("captureClass").classList.add("hidden");
}

function stopFrontCamera() {
  stopStream(state.frontStream);
  state.frontStream = null;
  $("frontVideo").srcObject = null;
  $("frontVideo").classList.add("hidden");
}

window.addEventListener("pagehide", () => { stopRearCamera(); stopFrontCamera(); });

function captureFrame(video, maxSide) {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("تصویر دوربین هنوز آماده نیست.");
  }
  const scale = maxSide ? Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight)) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function startCamera(video, facingMode) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("دوربین در دسترس نیست (به HTTPS و اجازه دوربین نیاز دارد).");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }
  });
  video.classList.remove("hidden");
  video.srcObject = stream;
  await video.play();
  return stream;
}

function fileToCanvas(file, maxSide) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("خواندن عکس ناموفق بود.")); };
    img.src = url;
  });
}

async function getSingleFaceEmbedding(input) {
  const human = await ensureHuman();
  if (!window.FaceEngine) throw new Error("موتور ArcFace بارگذاری نشده است؛ صفحه را تازه کن.");
  return await window.FaceEngine.extract(input, human);
}

async function initMediaPipeHands() {
  if (state.hands) return state.hands;
  if (state.handsPromise) return state.handsPromise;
  state.handsPromise = (async () => {
    await loadScript(MEDIAPIPE_HANDS + "hands.js");
    if (!window.Hands) throw new Error("کتابخانهٔ محلی MediaPipe Hands آماده نشد.");
    const hands = new Hands({ locateFile: file => MEDIAPIPE_HANDS + file });
    hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.55, minTrackingConfidence: 0.50 });
    hands.onResults(results => {
      const all = results.multiHandLandmarks || [];
      state.latestFingerCount = all.length === 1 ? countExtendedFingers(all[0]) : null;
    });
    if (typeof hands.initialize === "function") await hands.initialize();
    state.hands = hands;
    return hands;
  })().catch(error => { state.handsPromise = null; throw error; });
  return state.handsPromise;
}

function distanceFromWrist(a, wrist) {
  const dx = a.x - wrist.x, dy = a.y - wrist.y, dz = (a.z || 0) - (wrist.z || 0);
  return Math.sqrt(dx*dx + dy*dy + dz*dz);
}

// MediaPipe Hands provides 21 normalized keypoints. A finger is extended when its tip is farther from the wrist than its PIP/IP joint.
function countExtendedFingers(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length !== 21) return null;
  const wrist = landmarks[0];
  const pairs = [[4,3],[8,6],[12,10],[16,14],[20,18]];
  let count = 0;
  for (const [tipIndex, jointIndex] of pairs) {
    const tipDistance = distanceFromWrist(landmarks[tipIndex], wrist);
    const jointDistance = distanceFromWrist(landmarks[jointIndex], wrist);
    if (tipDistance > jointDistance * 1.08) count++;
  }
  return count;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) {
    throw new Error("بردارهای چهره قابل مقایسه نیستند؛ ثبت‌نام مرجع را بررسی کن.");
  }
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (!na || !nb) throw new Error("بردار چهره معتبر نیست.");
  return Math.max(-1, Math.min(1, dot / (Math.sqrt(na) * Math.sqrt(nb))));
}

// =====================================================================
// ثبت‌نام اولیه
// =====================================================================
let regSamples = []; // { canvas, embedding, model_name, dimensions, quality }
let faceReenrollMode = false;
let currentStudent = null;

function updateRegButton() {
  const count=regSamples.length;
  $("regSampleCount").textContent = `${count} نمونه از ۳ تا ۵ نمونه آماده است.`;
  $("regSubmit").disabled = !(count >= 3 && count <= 5 && normDigits($("regNumber").value) && $("regFirst").value.trim() && $("regLast").value.trim() && $("regConsent").checked);
  $("regPhoto").disabled = count >= 5;
}

for (const id of ["regNumber", "regFirst", "regLast", "regConsent"]) {
  $(id).addEventListener("input", updateRegButton);
  $(id).addEventListener("change", updateRegButton);
}

function renderRegSamples() {
  const root=$("regSamples"); root.replaceChildren();
  regSamples.forEach((sample,index)=>{
    const box=document.createElement("div"); box.className="row2";
    const img=document.createElement("img"); img.className="preview"; img.alt=`نمونه چهره ${index+1}`; img.src=sample.canvas.toDataURL("image/jpeg",0.82);
    const info=document.createElement("span"); info.className="small"; info.textContent=`نمونه ${index+1}: کیفیت مناسب، ${sample.dimensions} بُعد`;
    const remove=document.createElement("button"); remove.type="button"; remove.className="secondary small"; remove.textContent="حذف";
    remove.onclick=()=>{regSamples.splice(index,1);renderRegSamples();updateRegButton();};
    box.append(img,info,remove); root.append(box);
  });
}

$("regPhoto").addEventListener("change", async () => {
  const files=Array.from($("regPhoto").files||[]); $("regPhoto").value="";
  if(!files.length)return;
  if(regSamples.length>=5){showReg("حداکثر پنج نمونه مجاز است؛ ابتدا یکی را حذف کن.");return;}
  for(const file of files){
    if(regSamples.length>=5){showReg("حداکثر پنج نمونه مرجع پذیرفته می‌شود.");break;}
    try{
      showReg(`در حال بررسی کیفیت نمونه ${regSamples.length+1}...`);
      const canvas=await fileToCanvas(file,1600);
      const result=await getSingleFaceEmbedding(canvas);
      regSamples.push({canvas,embedding:result.embedding,model_name:result.model_name,dimensions:result.dimensions,quality:result.quality});
      renderRegSamples(); updateRegButton();
      showReg(`نمونه ${regSamples.length} پذیرفته شد. ${result.quality.issues.length?result.quality.issues.join(" "):"کیفیت مناسب است."}`);
    }catch(error){showReg("این نمونه پذیرفته نشد: "+error.message);}
  }
  updateRegButton();
});
function showReg(msg) {
  const box = $("regStatus");
  box.classList.remove("hidden");
  setText(box, msg);
}

$("regSubmit").addEventListener("click", async () => {
  if(regSamples.length<3||regSamples.length>5){showReg("برای ثبت چهره باید ۳ تا ۵ نمونهٔ باکیفیت داشته باشی.");return;}
  const button=$("regSubmit");button.disabled=true;
  try{
    const models=new Set(regSamples.map(x=>x.model_name));
    const dimensions=new Set(regSamples.map(x=>x.dimensions));
    if(models.size!==1||dimensions.size!==1)throw new Error("نمونه‌ها با نسخه یا ابعاد مدل یکسان نیستند؛ نمونه‌ها را دوباره بگیر.");
    const face_embeddings=regSamples.map(x=>x.embedding);
    if(faceReenrollMode){
      await api("/face-reference",{method:"POST",body:{consent:$("regConsent").checked,face_model:regSamples[0].model_name,face_embeddings}});
      faceReenrollMode=false;
      regSamples=[];renderRegSamples();
      await enterAttendance();
    }else{
      await api("/register",{method:"POST",body:{student_number:normDigits($("regNumber").value),first_name:$("regFirst").value.trim(),last_name:$("regLast").value.trim(),consent:$("regConsent").checked,face_model:regSamples[0].model_name,face_embeddings}});
      regSamples=[];renderRegSamples();
      await enterAttendance();
    }
  }catch(error){showReg(error.message);updateRegButton();}
});

// =====================================================================
// مرحله ۱: کد جلسه
// =====================================================================
function resetDownstreamFromCode() {
  state.gps = null;
  state.gpsOk = false;
  state.gpsRequired = false;
  state.gpsSkipAllowed = false;
  state.gpsSkipped = false;
  $("skipGps").classList.add("hidden");
  $("stepGps").classList.remove("hidden");
  $("getGps").classList.remove("hidden");
  restartFromClassPhoto();
  setText($("gpsStatus"), "هنوز موقعیت گرفته نشده است.");
  setDone("stepGps", false);
  setLocked("stepGps", true);
  setLocked("stepClass", true);
}

$("checkCode").addEventListener("click", async () => {
  const code = normDigits($("sessionCode").value);
  if (!/^\d{4,12}$/.test(code)) {
    setText($("codeStatus"), "کد جلسه باید فقط عدد باشد.");
    return;
  }
  $("checkCode").disabled = true;
  try {
    const info = await api("/session/" + encodeURIComponent(code));
    if (info.already_attended) {
      setText($("codeStatus"), "حضور تو در جلسه «" + info.course_name + "» قبلاً ثبت شده است.");
      return;
    }
    resetDownstreamFromCode();
    state.session = { code, ...info };
    state.gpsRequired = Boolean(info.gps_required);
    state.gpsSkipAllowed = Boolean(info.gps_skip_allowed);
    state.gpsSkipped = false;
    state.voiceMessageEnabled = Boolean(info.voice_message_enabled);
    state.voiceSubmitted = false;
    state.gpsOk = !state.gpsRequired;
    $("skipGps").classList.toggle("hidden", !(state.gpsRequired && state.gpsSkipAllowed));
    $("stepGps").classList.toggle("hidden", !state.gpsRequired);
    $("getGps").classList.toggle("hidden", !state.gpsRequired);
    if (!state.gpsRequired) setText($("gpsStatus"), "GPS برای این جلسه غیرفعال است؛ موقعیت مکانی دریافت یا ذخیره نمی‌شود.");
    setDone("stepGps", !state.gpsRequired);
    setLocked("stepClass", !state.gpsOk);
    $("voiceTools").classList.toggle("hidden", !state.voiceMessageEnabled);
    $("voiceMessageBtn").classList.toggle("hidden", !state.voiceMessageEnabled);
    $("voiceMessageBtn").disabled = !state.voiceMessageEnabled;
    $("summaryTools").classList.toggle("hidden", !info.summary_enabled);
    if (info.summary_enabled) setText($("summaryStatus"), "خلاصه این جلسه را می‌توانی بنویسی و برای استاد بفرستی.");
    setText($("voiceStatus"), state.voiceMessageEnabled
      ? "ارسال توضیح صوتی اختیاری است و در نتیجه حضور نقشی ندارد. برای ارسال، رضایت جداگانه داده می‌شود."
      : "ارسال ویس توضیحی برای این جلسه فعال نیست.");
    const minutes = Math.ceil(info.remaining_seconds / 60);
    const rotationHint = info.rotating_code_enabled ? " کد روی پروژکتور ممکن است دوره‌ای عوض شود؛ کد فعلی را وارد کن." : "";
    setText($("codeStatus"), "✓ درس: " + info.course_name + "\nزمان باقی‌مانده جلسه: حدود " + minutes + " دقیقه." + rotationHint);
    setDone("stepCode", true);
    setLocked("stepGps", !state.gpsRequired);
    await loadStudentMessages().catch(() => {});
  } catch (e) {
    state.session = null;
    setDone("stepCode", false);
    setText($("codeStatus"), e.message);
  } finally {
    $("checkCode").disabled = false;
  }
});

$("skipGps")?.addEventListener("click", () => {
  if (!state.session || !state.gpsRequired || !state.gpsSkipAllowed) return;
  state.gpsSkipped = true; state.gpsOk = true; state.gps = null;
  setText($("gpsStatus"), "GPS به دلیل اختلال رد شد؛ این موضوع در سابقه ثبت حضور مشخص می‌شود.");
  setDone("stepGps", true); setLocked("stepClass", false); updateSubmitButton();
});

// =====================================================================
// مرحله ۲: GPS
// =====================================================================
function geoMessage(err) {
  if (err?.code === 1) return "اجازه دسترسی به موقعیت داده نشد. در تنظیمات گوشی برای تلگرام موقعیت را فعال کن.";
  if (err?.code === 2) return "موقعیت در دسترس نیست. GPS گوشی را روشن کن.";
  if (err?.code === 3) return "دریافت موقعیت بیش از حد طول کشید. نزدیک پنجره برو و دوباره امتحان کن.";
  return "دریافت موقعیت ناموفق بود.";
}

function getPosition() {
  const viaBrowser = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("مرورگر از موقعیت‌یابی پشتیبانی نمی‌کند."));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => reject(new Error(geoMessage(e))),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });

  const lm = tg?.LocationManager;
  if (!lm) return viaBrowser();

  // مدیر موقعیت تلگرام (روی iOS و اندروید قابل‌اعتمادتر است)؛ در صورت مشکل به مرورگر برمی‌گردیم
  return new Promise(resolve => {
    let settled = false;
    const finish = fn => { if (!settled) { settled = true; resolve(fn()); } };
    setTimeout(() => finish(viaBrowser), 15000);
    try {
      lm.init(() => {
        if (!lm.isInited || !lm.isLocationAvailable) return finish(viaBrowser);
        lm.getLocation(loc => {
          if (!loc || loc.horizontal_accuracy == null) return finish(viaBrowser);
          finish(() => Promise.resolve({
            latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.horizontal_accuracy
          }));
        });
      });
    } catch (e) {
      finish(viaBrowser);
    }
  });
}

async function refreshGps() {
  const pos = await getPosition();
  state.gps = { ...pos, at: Date.now() };
  return state.gps;
}

$("getGps").addEventListener("click", async () => {
  if (!state.session) return;
  $("getGps").disabled = true;
  setText($("gpsStatus"), "در حال گرفتن موقعیت (چند ثانیه صبر کن)...");
  try {
    const gps = await refreshGps();
    const check = await api("/location-check", {
      method: "POST",
      body: {
        session_code: state.session.code,
        latitude: gps.latitude, longitude: gps.longitude, accuracy: gps.accuracy
      }
    });
    const acc = Math.round(gps.accuracy);
    if (!check.accuracy_ok) {
      state.gpsOk = false;
      setText($("gpsStatus"),
        "دقت GPS کافی نیست (±" + acc + " متر؛ حداکثر مجاز " + check.max_accuracy + ").\n" +
        "نزدیک پنجره برو یا چند ثانیه صبر کن و دوباره بزن.");
    } else if (!check.within) {
      state.gpsOk = false;
      setText($("gpsStatus"), "به‌نظر می‌رسد داخل محدوده کلاس نیستی (دقت ±" + acc + " متر).");
    } else {
      state.gpsOk = true;
      setText($("gpsStatus"), "✓ موقعیت داخل محدوده کلاس است (دقت ±" + acc + " متر).");
    }
    setDone("stepGps", state.gpsOk);
    setLocked("stepClass", !state.gpsOk);
    updateSubmitButton();
  } catch (e) {
    state.gpsOk = false;
    setText($("gpsStatus"), e.message);
  } finally {
    $("getGps").disabled = false;
  }
});

// =====================================================================
// مرحله ۳: دریافت چالش آزمون زنده از سرور
// =====================================================================
function canvasToCompressedJpeg(canvas, maxBytes = 540000) {
  let current = canvas;
  for (let resize = 0; resize < 4; resize++) {
    for (const quality of [0.72, 0.62, 0.52, 0.42]) {
      const dataUrl = current.toDataURL("image/jpeg", quality);
      if (Math.floor(dataUrl.length * 0.75) <= maxBytes) return dataUrl;
    }
    const scaled = document.createElement("canvas");
    scaled.width = Math.max(320, Math.round(current.width * 0.78));
    scaled.height = Math.max(240, Math.round(current.height * 0.78));
    scaled.getContext("2d").drawImage(current, 0, 0, scaled.width, scaled.height);
    current = scaled;
  }
  throw new Error("حجم عکس محیط کلاس زیاد است؛ عکس را با کادر کوچک‌تر دوباره بگیر.");
}

$("startRear").addEventListener("click", async () => {
  if (!state.session) { setText($("classStatus"), "ابتدا کد جلسه را بررسی کن."); return; }
  if (!state.gpsOk) { setText($("classStatus"), "ابتدا مرحله موقعیت مکانی را تکمیل کن یا با اجازه استاد آن را رد کن."); return; }
  if (state.running) return;
  $("startRear").disabled = true;
  try {
    state.classPhoto = null;
    state.challenge = null;
    state.liveEmbedding = null;
    state.faceFrame = null;
    $("startFront").disabled = true;
    setDone("stepLive", false);
    setLocked("stepLive", true);
    setLocked("stepSubmit", true);
    $("classPreview").classList.add("hidden");
    $("classPreview").removeAttribute("src");
    stopRearCamera();
    setText($("classStatus"), "در حال فعال‌کردن دوربین پشت...");
    state.rearStream = await startCamera($("rearVideo"), "environment");
    $("captureClass").classList.remove("hidden");
    $("captureClass").disabled = false;
    setText($("classStatus"), "محیط کلاس یا تخته را در کادر بگیر و عکس را ثبت کن.");
  } catch (e) {
    setText($("classStatus"), e.message || "فعال‌کردن دوربین پشت ناموفق بود.");
  } finally {
    $("startRear").disabled = false;
  }
});

$("captureClass").addEventListener("click", async () => {
  $("captureClass").disabled = true;
  try {
    const frame = captureFrame($("rearVideo"), 1024);
    state.classPhoto = canvasToCompressedJpeg(frame);
    $("classPreview").src = state.classPhoto;
    $("classPreview").classList.remove("hidden");
    stopRearCamera();
    setText($("classStatus"), "عکس محیط کلاس ثبت شد؛ دوربین پشت بسته شد. در حال آماده‌سازی آزمون چهره...");
    const ch = await api("/challenge", { method: "POST", body: { session_code: state.session.code } });
    state.challenge = { id: ch.challenge_id, fingers: ch.fingers, direction: ch.direction };
    state.deadline = Date.now() + ch.ttl * 1000 - 3000;
    setText($("fingerChallenge"), String(ch.fingers));
    setText($("fingerStatus"), "در تصویر زنده، دقیقاً همین تعداد انگشت را باز نگه دار.");
    setText($("headChallenge"), ch.direction === "left" ? "چپ" : "راست");
    setText($("headStatus"), "بعد از تأیید انگشت‌ها، سر را به این سمت بچرخان.");
    setText($("classStatus"), "✓ عکس محیط کلاس آماده است. دوربین پشت بسته شده و می‌توانی آزمون زنده را با دوربین جلو انجام بدهی.");
    $("startRear").textContent = "گرفتن دوباره عکس محیط کلاس";
    setDone("stepClass", true);
    setLocked("stepLive", false);
    setDone("stepLive", false);
    $("startFront").disabled = false;
    updateSubmitButton();
  } catch (e) {
    state.classPhoto = null;
    state.challenge = null;
    setText($("classStatus"), e.message || "ثبت عکس یا آماده‌سازی آزمون ناموفق بود.");
    $("captureClass").classList.add("hidden");
    $("startRear").textContent = "تلاش دوباره برای عکس محیط کلاس";
  } finally {
    $("captureClass").disabled = false;
  }
});

// =====================================================================
// مرحله ۴: آزمون زنده (انگشت‌ها + چرخش سر)
// =====================================================================
function getFaceYaw(result) {
  if (!result.face || result.face.length !== 1) return null;
  const angle = result.face[0].rotation?.angle;
  if (!angle) return null;
  const yaw = angle.yaw;
  if (!Number.isFinite(yaw)) return null;
  // بسته به نسخه مدل ممکن است رادیان باشد
  return Math.abs(yaw) <= 3.2 ? yaw * 180 / Math.PI : yaw;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function startLiveTest() {
  if (!state.challenge) throw new Error("ابتدا آزمون زنده را شروع کن.");
  await ensureHuman();
  await initMediaPipeHands();
  if (Date.now() > state.deadline) {
    throw new Error("مهلت آزمون تمام شد؛ آزمون زنده را دوباره شروع کن.");
  }

  state.liveEmbedding = null;
  state.faceFrame = null;
  state.latestFingerCount = null;
  state.confirmedFingerCount = null;
  state.confirmedHeadDirection = null;
  updateSubmitButton();

  stopRearCamera();
  state.frontStream = await startCamera($("frontVideo"), "user");
  state.running = true;
  state.busy = false;
  state.stage = "fingers";
  state.fingerStreak = 0;
  state.yawStreak = 0;
  state.baselineYaw = [];

  $("startFront").disabled = true;
  $("stopTest").disabled = false;
  setText($("liveStatus"), "دست را در کادر نگه دار؛ در حال شمارش زنده...");
  setText($("headStatus"), "هنوز چرخش سر شروع نشده است.");

  state.rafId = requestAnimationFrame(liveLoop);
}

$("startFront").addEventListener("click", async () => {
  try {
    await startLiveTest();
  } catch (e) {
    setText($("liveStatus"), e.message);
    $("stopTest").disabled = true;
  }
});

async function liveLoop() {
  if (!state.running || state.busy) return;

  if (Date.now() > state.deadline) {
    return failTest("مهلت آزمون تمام شد؛ آزمون زنده را دوباره شروع کن.", true);
  }

  state.busy = true;
  try {
    const human = state.human;
    const result = await human.detect($("frontVideo"));
    await state.hands.send({ image: $("frontVideo") });
    const count = state.latestFingerCount;
    const yaw = getFaceYaw(result);
    const ch = state.challenge;

    setText($("liveDebug"),
      "مرحله: " + state.stage +
      " | انگشت: " + (count === null ? "نامشخص" : count) +
      " | yaw: " + (yaw === null ? "نامشخص" : yaw.toFixed(1) + "°") +
      " | زمان باقی‌مانده: " + Math.max(0, Math.round((state.deadline - Date.now()) / 1000)) + "s");

    if (state.stage === "fingers") {
      state.fingerStreak = count === ch.fingers ? state.fingerStreak + 1 : 0;
      setText($("liveStatus"),
        "انگشت‌های تشخیص‌داده‌شده: " + (count === null ? "نامشخص" : count) + " از " + ch.fingers +
        " | فریم‌های پایدار: " + state.fingerStreak + "/" + FINGER_STABLE_FRAMES);

      if (state.fingerStreak >= FINGER_STABLE_FRAMES) {
        state.confirmedFingerCount = count;
        state.stage = "baseline";
        setText($("fingerStatus"), "✓ تعداد انگشت‌ها تأیید شد.");
        setText($("headStatus"), "دستت را پایین بیاور و سرت را مستقیم روبه‌روی دوربین نگه دار.");
      }
    } else if (state.stage === "baseline") {
      if (yaw !== null) {
        state.baselineYaw.push(yaw);
        if (state.baselineYaw.length > 8) state.baselineYaw.shift();

        // یک فریم روبه‌رو ذخیره می‌شود؛ بردار ArcFace از همین فریم در انتهای چالش ساخته می‌شود.
        if (Math.abs(yaw) <= 15 && result.face?.length === 1 && !state.faceFrame) {
          state.faceFrame = captureFrame($("frontVideo"), 1600);
        }
      }
      if (state.baselineYaw.length >= 5) {
        state.stage = "turn";
        setText($("headStatus"),
          "حالا سرت را به سمت " + (ch.direction === "left" ? "چپ" : "راست") +
          " بچرخان و حدود یک ثانیه نگه دار.");
        setText($("liveStatus"), "در حال بررسی تغییر زاویه سر...");
      }
    } else if (state.stage === "turn") {
      if (yaw === null || state.baselineYaw.length < 5) {
        state.yawStreak = 0;
      } else {
        const delta = yaw - median(state.baselineYaw);
        const expectedSign = ch.direction === "left" ? -YAW_SIGN_LEFT : YAW_SIGN_LEFT;
        const ok = delta * expectedSign > 0 && Math.abs(delta) >= YAW_THRESHOLD;
        state.yawStreak = ok ? state.yawStreak + 1 : 0;

        setText($("liveStatus"),
          "تغییر زاویه نسبت به حالت مستقیم: " + delta.toFixed(1) + "° | فریم‌های تأیید: " +
          state.yawStreak + "/" + YAW_STABLE_FRAMES);

        if (state.yawStreak >= YAW_STABLE_FRAMES) {
          state.confirmedHeadDirection = ch.direction;
          state.stage = "complete";
          state.busy = false;
          return completeTest();
        }
      }
    }
  } catch (e) {
    console.error(e);
    setText($("liveStatus"), "تحلیل این فریم ناموفق بود؛ صورت و دست را واضح‌تر در کادر بگیر.");
  } finally {
    state.busy = false;
  }

  if (state.running) state.rafId = requestAnimationFrame(liveLoop);
}

async function completeTest() {
  state.running = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);

  try {
    setText($("headStatus"), "✓ چرخش سر تأیید شد.");
    setText($("liveStatus"), "آزمون زنده پایان یافت؛ در حال آماده‌سازی تطبیق چهره...");

    if (!state.faceFrame) throw new Error("فریم واضح از حالت روبه‌رو پیدا نشد؛ آزمون را دوباره انجام بده.");
    const faceResult = await getSingleFaceEmbedding(state.faceFrame);
    const embedding = faceResult.embedding;
    if (faceResult.model_name !== state.faceModel) {
      throw new Error("مدل چهره تغییر کرده است؛ ابتدا چهره‌ات را دوباره ثبت کن.");
    }
    if (!state.referenceEmbeddings.length) throw new Error("نمونه‌های مرجع چهره در دسترس نیست؛ ثبت چهره را بررسی کن.");
    const similarities = state.referenceEmbeddings.map(ref => cosineSimilarity(ref, embedding));
    const localSimilarity = Math.max(...similarities);
    state.localFaceSimilarity = localSimilarity;
    if (localSimilarity < state.faceThreshold) {
      state.liveEmbedding = null;
      setText($("liveStatus"), `شباهت چهره روی دستگاه کافی نبود (${localSimilarity.toFixed(3)}). نور را بهتر کن و آزمون را دوباره انجام بده.`);
      $("retryAll").classList.remove("hidden");
      setLocked("stepSubmit", true);
      stopFrontCamera();
      $("stopTest").disabled = true;
      $("startFront").disabled = !state.challenge;
      updateSubmitButton();
      return;
    }
    state.liveEmbedding = embedding;
    setDone("stepLive", true);
    setLocked("stepSubmit", false);
  } catch (e) {
    state.liveEmbedding = null;
    setText($("liveStatus"), "آماده‌سازی بردار چهره ناموفق بود: " + e.message + "\nآزمون را دوباره شروع کن.");
  }

  stopFrontCamera();
  $("stopTest").disabled = true;
  $("startFront").disabled = !state.challenge;
  updateSubmitButton();
}

function failTest(message, needNewChallenge) {
  state.running = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  stopFrontCamera();
  setText($("liveStatus"), message);
  $("stopTest").disabled = true;
  $("startFront").disabled = needNewChallenge;
  if (needNewChallenge) {
    $("retryAll").classList.remove("hidden");
    setLocked("stepSubmit", false);
  }
}

$("stopTest").addEventListener("click", () => {
  state.running = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  stopFrontCamera();
  state.stage = "idle";
  setText($("liveStatus"), "آزمون متوقف شد.");
  $("stopTest").disabled = true;
  $("startFront").disabled = !state.challenge;
});

// =====================================================================
// مرحله ۵: ثبت حضور
// =====================================================================
function updateSubmitButton() {
  $("submitAttendance").disabled = !(
    state.session && state.challenge && state.classPhoto && state.liveEmbedding && (!state.gpsRequired || state.gpsOk)
  );
}

function restartFromClassPhoto() {
  state.running = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  stopRearCamera();
  stopFrontCamera();

  state.challenge = null;
  state.classPhoto = null;
  state.liveEmbedding = null;
  state.faceFrame = null;
  state.confirmedFingerCount = null;
  state.confirmedHeadDirection = null;
  state.stage = "idle";

  $("classPreview").classList.add("hidden");
  $("classPreview").removeAttribute("src");
  $("startRear").textContent = "فعال‌کردن دوربین پشت";
  $("startRear").disabled = false;
  $("captureClass").classList.add("hidden");
  $("captureClass").disabled = true;
  setText($("classStatus"), "آزمون زنده هنوز شروع نشده است.");
  setText($("fingerChallenge"), "؟");
  setText($("headChallenge"), "؟");
  setText($("fingerStatus"), "ابتدا آزمون زنده را شروع کن.");
  setText($("headStatus"), "پس از تأیید انگشت‌ها نمایش داده می‌شود.");
  setText($("liveStatus"), "دوربین زنده هنوز فعال نیست.");
  setText($("liveDebug"), "");
  setText($("submitStatus"), "بعد از موفقیت در مراحل بالا فعال می‌شود.");

  setDone("stepClass", false);
  setDone("stepLive", false);
  setLocked("stepLive", true);
  setLocked("stepSubmit", true);
  $("startFront").disabled = true;
  $("stopTest").disabled = true;
  $("retryAll").classList.add("hidden");
  updateSubmitButton();
}

$("retryAll").addEventListener("click", () => {
  restartFromClassPhoto();
  setLocked("stepClass", !state.gpsOk);
});

$("submitAttendance").addEventListener("click", async () => {
  $("submitAttendance").disabled = true;
  setText($("submitStatus"), "در حال ثبت حضور...");
  try {
    // موقعیت تازه برای لحظه ثبت
    if (state.gpsRequired && !state.gpsSkipped && (!state.gps || Date.now() - state.gps.at > GPS_MAX_AGE_MS)) {
      setText($("submitStatus"), "در حال به‌روزرسانی موقعیت...");
      await refreshGps();
    }
    const res = await api("/attendance", {
      method: "POST",
      body: {
        challenge_id: state.challenge.id,
        fingers_count: state.confirmedFingerCount,
        head_direction: state.confirmedHeadDirection,
        latitude: state.gpsRequired && !state.gpsSkipped ? state.gps?.latitude ?? null : null,
        longitude: state.gpsRequired && !state.gpsSkipped ? state.gps?.longitude ?? null : null,
        accuracy: state.gpsRequired && !state.gpsSkipped ? state.gps?.accuracy ?? null : null,
        face_embedding: state.liveEmbedding,
        face_model: state.faceModel,
        class_photo: state.classPhoto,
        gps_skip: Boolean(state.gpsSkipped)
      }
    });
    showDone(res);
  } catch (e) {
    setText($("submitStatus"), e.message);
    if (e.retry) {
      // خطای موقعیت: همان چالش معتبر است؛ فقط موقعیت را تازه کن و دوباره بزن
      if (state.gps) state.gps.at = 0;
      $("submitAttendance").disabled = false;
      setText($("submitStatus"), e.message + "\nدوباره «ثبت حضور» را بزن تا موقعیت تازه گرفته شود.");
    } else if (e.status === 409) {
      $("submitAttendance").disabled = true;
    } else {
      $("retryAll").classList.remove("hidden");
    }
  }
});

function showDone(res) {
  setText($("doneInfo"),
    "درس: " + res.class_name + "\nزمان: " + res.time +
    (res.gps_skipped ? "\nGPS: به دلیل اختلال و با اجازه استاد رد شد" : (res.distance == null ? "\nGPS: در این جلسه الزامی نبود" : "\nفاصله از مرکز کلاس: " + res.distance + " متر")) +
    "\nامتیاز شباهت چهره: " + res.similarity);
  showScreen("screenDone");
  try { tg?.HapticFeedback?.notificationOccurred("success"); } catch (e) { /* ignore */ }
}

$("closeApp").addEventListener("click", () => {
  if (tg?.close) tg.close(); else location.reload();
});

// =====================================================================
// راه‌اندازی
// =====================================================================
async function loadActiveSessions() {
  const box = $("activeSessions");
  if (!box) return;
  box.replaceChildren();
  try {
    const sessions = await api("/my-classes");
    if (!sessions.length) {
      box.textContent = "هنوز کلاسی برای حساب تو ثبت نشده است. کد جلسه را می‌توانی دستی وارد کنی.";
      return;
    }
    for (const item of sessions) {
      const row = document.createElement("div");
      row.className = "result";
      const title = document.createElement("strong");
      title.textContent = item.course_name + " — " + (item.course_code || "");
      const meta = document.createElement("div");
      meta.className = "small";
      meta.textContent = item.session_active
        ? (item.rotating_code_enabled ? "جلسه فعال است؛ کد فعلی روی پروژکتور را وارد کن." : "کد جلسه: " + (item.session_code || "—")) + " | وضعیت ثبت: " + ({present:"حاضر",late:"تأخیر",absent:"غایب",excused_absence:"غیبت موجه",not_marked:"ثبت نشده"}[item.status] || item.status)
        : "هنوز جلسه فعالی برای این درس وجود ندارد.";
      const btn = document.createElement("button");
      btn.className = "small";
      btn.type = "button";
      btn.textContent = item.session_active ? (item.status !== "not_marked" ? "ثبت حضور این جلسه انجام شده" : (item.rotating_code_enabled ? "واردکردن کد روی پروژکتور" : "ورود به جلسه")) : "درس من";
      btn.disabled = !item.session_active || item.status !== "not_marked";
      btn.addEventListener("click", () => {
        $("sessionCode").value = item.rotating_code_enabled ? "" : (item.session_code || "");
        if (item.rotating_code_enabled) setText($("codeStatus"), "کد فعلی را از روی پروژکتور وارد کن.");
        $("sessionCode").focus();
      });
      row.append(title, meta, btn);
      box.append(row);
    }
  } catch (e) {
    box.textContent = "بارگیری جلسه‌ها ناموفق بود: " + e.message;
  }
}

$("refreshSessions")?.addEventListener("click", () => loadActiveSessions());

$("deleteMyData")?.addEventListener("click", async () => {
  const ok = confirm("تمام اطلاعات ثبت‌نام، بردار چهره، حضورها و عکس‌های ذخیره‌شده برای حساب تو حذف شود؟ این کار قابل بازگشت نیست.");
  if (!ok) return;
  const button = $("deleteMyData");
  button.disabled = true;
  try {
    await api("/profile", { method: "DELETE" });
    alert("اطلاعات حساب حذف شد. برای استفاده دوباره باید ثبت‌نام کنی.");
    location.reload();
  } catch (e) {
    alert(e.message);
    button.disabled = false;
  }
});

async function enterAttendance() {
  state.me = await api("/me");
  const reference = await api("/face-reference");
  const s = state.me.student;
  if (reference.requires_reregistration) {
    faceReenrollMode = true;
    currentStudent = s;
    regSamples = [];
    renderRegSamples();
    $("regNumber").value = s.student_number;
    $("regFirst").value = s.first_name;
    $("regLast").value = s.last_name;
    for (const id of ["regNumber","regFirst","regLast"]) $(id).disabled = true;
    $("regConsent").checked = false;
    $("regIntro").textContent = "نسخه مدل تشخیص چهره تغییر کرده یا نمونه مرجع معتبر نیست. برای ادامه، با رضایت خودت ۳ تا ۵ نمونه تازه ثبت کن. تا آن زمان امکان ثبت حضور وجود ندارد.";
    showScreen("screenRegister");
    showReg("ثبت دوبارهٔ چهره برای مدل فعلی الزامی است. نمونه‌های باکیفیت بگیر و رضایت را تأیید کن.");
    updateRegButton();
    return;
  }
  faceReenrollMode = false;
  for (const id of ["regNumber","regFirst","regLast"]) $(id).disabled = false;
  state.referenceEmbeddings = Array.isArray(reference.face_embeddings) ? reference.face_embeddings : [];
  state.faceModel = reference.face_model;
  state.faceThreshold = Number(reference.threshold) || 0.40;
  setText($("hello"), "👤 " + s.first_name + " " + s.last_name + " — شماره دانشجویی " + s.student_number);
  showScreen("screenAttend");
  await loadActiveSessions();
  await loadStudentMessages().catch(() => {});
}

async function boot() {
  if (!authHeader()) {
    setText($("loadingText"),
      "این برنامه فقط داخل تلگرام کار می‌کند.\nربات را در تلگرام باز کن و دکمه «ثبت حضور» را بزن.");
    return;
  }

  state.humanPromise = initHuman();
  state.humanPromise.catch(e => {
    console.error(e);
    setText($("sysStatus"), "بارگذاری مدل‌ها ناموفق بود: " + e.message);
  });

  try {
    const me = await api("/me");
    if (me.registered) {
      await enterAttendance();
    } else {
      setText($("hello"), "سلام " + (me.telegram_name || "") + "!");
      showScreen("screenRegister");
    }
  } catch (e) {
    setText($("loadingText"), e.message);
  }
}

boot();


// Optional explanatory voice messages only; no voice identity enrollment or similarity matching.
async function recordAndUploadVoice(url) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    throw new Error("ضبط صدا در این مرورگر در دسترس نیست؛ دسترسی میکروفون و نسخه تلگرام را بررسی کن.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let recorder;
  try {
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    throw new Error("شروع ضبط صدا ناموفق بود.");
  }
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
  const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = reject; });
  recorder.start();
  setText($("voiceStatus"), "در حال ضبط؛ عبارت «حاضر هستم» را واضح بگو، سپس «پایان ضبط و ارسال» را بزن.");
  await new Promise(resolve => {
    const stopButton = document.createElement("button");
    stopButton.textContent = "پایان ضبط و ارسال"; stopButton.className = "secondary"; stopButton.type = "button";
    stopButton.onclick = () => { stopButton.remove(); resolve(); };
    $("voiceStatus").appendChild(stopButton);
  });
  recorder.stop(); stream.getTracks().forEach(t => t.stop()); await stopped;
  const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
  const code = $("sessionCode")?.value?.trim();
  if (url.includes("/voice/submit/") && !code) throw new Error("ابتدا کد جلسه را وارد کن.");
  const form = new FormData();
  form.append("file", blob, "voice.webm");
  // Send the affirmative consent explicitly; the API rejects audio uploads without it.
  form.append("consent", "true");
  const response = await fetch("/api" + url.replace("{code}", encodeURIComponent(code)), {
    method: "POST", headers: { Authorization: authHeader() }, body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.detail?.message || data?.detail || "ارسال صدا ناموفق بود.");
  return data;
}

$("voiceMessageBtn")?.addEventListener("click", async () => {
  if (!confirm("با ارسال این ویس برای بررسی استاد موافقی؟ در صورت فعال‌بودن انتشار، ممکن است ویس همراه نام و شماره دانشجویی به کانال درس ارسال شود.")) return;
  const button = $("voiceMessageBtn"); button.disabled = true;
  try {
    const result = await recordAndUploadVoice("/voice/submit/{code}");
    state.voiceSubmitted = true;
    setText($("voiceStatus"), result.message || "ویس برای بررسی استاد ارسال شد.");
    updateSubmitButton();
  } catch (e) {
    setText($("voiceStatus"), e.message);
  } finally {
    button.disabled = false;
  }
});

async function loadStudentMessages() {
  const root = $("messagesList");
  if (!root) return;
  root.replaceChildren();
  const messages = await api("/messages");
  if (!messages.length) { root.textContent = "پیامی وجود ندارد."; return; }
  for (const message of messages) {
    const card = document.createElement("article"); card.className = "card";
    const body = document.createElement("p"); body.textContent = message.body || "پیام";
    const meta = document.createElement("div"); meta.className = "small";
    meta.textContent = message.created_at ? new Date(message.created_at * 1000).toLocaleString("fa-IR") : "";
    card.append(body, meta);
    if (message.source === "notification" && message.kind === "absence_excuse_prompt" && message.session_id) {
      const request=message.excuse_request;
      if(request){
        const statusText={pending:"درخواست غیبت موجه ارسال شده و منتظر بررسی استاد است.",approved:"درخواست غیبت موجه تأیید شده است.",rejected:"درخواست غیبت موجه رد شده است."};
        card.append(document.createTextNode(statusText[request.status]||"برای این جلسه درخواست ثبت شده است."));
        if(request.reason){const sentReason=document.createElement("p");sentReason.textContent="دلیل ارسال‌شده: "+request.reason;card.append(sentReason);}
      } else {
        const reason = document.createElement("textarea"); reason.rows = 3; reason.maxLength = 3000;
        reason.placeholder = "دلیل غیبت را توضیح بده (حداقل ۱۰ نویسه)...";
        const send = document.createElement("button"); send.type = "button"; send.className = "secondary small"; send.textContent = "ارسال درخواست غیبت موجه";
        send.addEventListener("click", async () => {
          send.disabled = true;
          try {
            const result = await api(`/absences/${message.session_id}/excuse`, { method: "POST", body: { reason: reason.value.trim() } });
            body.textContent = result.message || "درخواست غیبت موجه ثبت شد و منتظر بررسی استاد است.";
            await loadStudentMessages();
          } catch (error) { alert(error.message); send.disabled = false; }
        });
        card.append(reason, send);
      }
    }
    if (message.source === "notification" && message.id && !message.read_at) {
      api(`/messages/${message.id}/read`, { method: "POST" }).catch(() => {});
    }
    root.append(card);
  }
}

$("refreshMessages")?.addEventListener("click", async () => {
  try { await loadStudentMessages(); }
  catch (error) { $("messagesList").textContent = "بارگذاری پیام‌ها ناموفق بود: " + error.message; }
});

$("submitSummary")?.addEventListener("click", async () => {
  if (!state.session?.code) { setText($("summaryStatus"), "ابتدا کد جلسه را بررسی کن."); return; }
  const body = $("studentSummary").value.trim();
  if (body.length < 10) { setText($("summaryStatus"), "خلاصه باید حداقل ۱۰ نویسه داشته باشد."); return; }
  const button = $("submitSummary"); button.disabled = true;
  try {
    const result = await api("/summary/submit/" + encodeURIComponent(state.session.code), { method: "POST", body: { body } });
    setText($("summaryStatus"), result.message || "خلاصه برای استاد ارسال شد.");
  } catch (e) {
    setText($("summaryStatus"), e.message);
  } finally {
    button.disabled = false;
  }
});
