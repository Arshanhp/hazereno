const API_PREFIX = '/api';
const TOKEN_KEY = 'hazereno_teacher_token';
function telegramInitData() {
    return window.Telegram?.WebApp?.initData || '';
}
function authToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
function saveAuthToken(token) { localStorage.setItem(TOKEN_KEY, token); }
function clearAuthToken() { localStorage.removeItem(TOKEN_KEY); }
function humanError(payload, fallback) {
    if (!payload)
        return fallback;
    if (typeof payload.detail === 'string')
        return payload.detail;
    if (payload.detail && typeof payload.detail.message === 'string')
        return payload.detail.message;
    if (Array.isArray(payload.detail))
        return payload.detail.map((x) => x.msg || '').filter(Boolean).join(' — ') || fallback;
    if (typeof payload.message === 'string')
        return payload.message;
    return fallback;
}
async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = authToken();
    if (token)
        headers.Authorization = `Bearer ${token}`;
    else if (telegramInitData())
        headers.Authorization = `tma ${telegramInitData()}`;
    else if (path === '/teacher/login') { /* public endpoint */ }
    let body = options.body;
    if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
    }
    const response = await fetch(`${API_PREFIX}${path}`, { method: options.method || 'GET', headers, body, signal: options.signal, credentials: 'same-origin' });
    if (response.status === 204)
        return undefined;
    const type = response.headers.get('content-type') || '';
    const payload = type.includes('application/json') ? await response.json().catch(() => null) : await response.text().catch(() => '');
    if (!response.ok) {
        if (response.status === 401 && token && path !== '/teacher/login')
            clearAuthToken();
        const fallback = typeof payload === 'string' ? payload : `درخواست ناموفق بود (${response.status})`;
        throw new Error(humanError(payload, fallback));
    }
    return payload;
}
async function downloadFile(path, filename) {
    const headers = {};
    const token = authToken();
    if (token)
        headers.Authorization = `Bearer ${token}`;
    else if (telegramInitData())
        headers.Authorization = `tma ${telegramInitData()}`;
    const response = await fetch(`${API_PREFIX}${path}`, { headers });
    if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(humanError(payload, 'دریافت فایل ناموفق بود.'));
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}
function fileUpload(path, file, field = 'file') {
    const form = new FormData();
    form.append(field, file);
    return api(path, { method: 'POST', body: form });
}
let humanPromise = null;
function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        const exists = Array.from(document.scripts).find(s => s.src.endsWith(src));
        if (exists) {
            if (exists.dataset.loaded === '1')
                resolve();
            else {
                exists.addEventListener('load', () => resolve(), { once: true });
                exists.addEventListener('error', () => reject(new Error(`بارگذاری ${src} ناموفق بود.`)), { once: true });
            }
            return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => { script.dataset.loaded = '1'; resolve(); };
        script.onerror = () => reject(new Error(`کتابخانهٔ محلی بارگذاری نشد: ${src}`));
        document.head.appendChild(script);
    });
}
async function getHuman() {
    if (humanPromise)
        return humanPromise;
    humanPromise = (async () => {
        if (!window.Human)
            await loadScriptOnce('/human/human.js');
        if (!window.Human?.Human)
            throw new Error('Human.js نصب نیست؛ اسکریپت deploy/fetch_human.sh را اجرا کن.');
        const human = new window.Human.Human({
            backend: 'webgl', modelBasePath: '/human/models/', debug: false,
            face: { enabled: true, detector: { enabled: true, rotation: true, maxDetected: 3, minConfidence: 0.45 }, mesh: { enabled: true }, description: { enabled: false }, iris: { enabled: false }, emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
            hand: { enabled: false }, body: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }
        });
        await human.load();
        return human;
    })().catch(error => { humanPromise = null; throw error; });
    return humanPromise;
}
function imageFileToCanvas(file, maxSide = 1600) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(image.naturalWidth * scale);
            canvas.height = Math.round(image.naturalHeight * scale);
            const context = canvas.getContext('2d');
            if (!context) {
                URL.revokeObjectURL(url);
                reject(new Error('مرورگر امکان پردازش عکس را نمی‌دهد.'));
                return;
            }
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas);
        };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('باز کردن تصویر ناموفق بود.')); };
        image.src = url;
    });
}
async function extractFace(file) {
    if (!window.FaceEngine)
        await loadScriptOnce('/face-engine.js');
    if (!window.FaceEngine?.extract)
        throw new Error('موتور ArcFace در صفحه در دسترس نیست.');
    const [human, canvas] = await Promise.all([getHuman(), imageFileToCanvas(file)]);
    const result = await window.FaceEngine.extract(canvas, human);
    return { embedding: result.embedding, model_name: result.model_name, dimensions: result.dimensions, preview: result.aligned_canvas.toDataURL('image/jpeg', 0.82), quality: result.quality };
}
function cosineSimilarity(a, b) {
    if (!a?.length || a.length !== b?.length)
        throw new Error('ابعاد بردارهای چهره با هم سازگار نیست.');
    let dot = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        aa += a[i] * a[i];
        bb += b[i] * b[i];
    }
    if (!aa || !bb)
        throw new Error('بردار چهره معتبر نیست.');
    return Math.max(-1, Math.min(1, dot / Math.sqrt(aa * bb)));
}
function cameraCanvas(video, maxSide = 1280) {
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx)
        throw new Error('ثبت تصویر دوربین امکان‌پذیر نیست.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
}
function compressedClassPhoto(video, maxBytes = 540000) {
    let canvas = cameraCanvas(video);
    for (let i = 0; i < 4; i++) {
        for (const quality of [0.72, 0.62, 0.52, 0.42]) {
            const data = canvas.toDataURL('image/jpeg', quality);
            if (Math.floor(data.length * 0.75) <= maxBytes)
                return data;
        }
        const smaller = document.createElement('canvas');
        smaller.width = Math.max(320, Math.round(canvas.width * .78));
        smaller.height = Math.max(240, Math.round(canvas.height * .78));
        const context = smaller.getContext('2d');
        if (!context)
            break;
        context.drawImage(canvas, 0, 0, smaller.width, smaller.height);
        canvas = smaller;
    }
    throw new Error('حجم عکس کلاس بیش از حد است؛ دوباره عکس بگیر.');
}
function faceYaw(result) {
    if (!result?.face || result.face.length !== 1)
        return null;
    const yaw = result.face[0]?.rotation?.angle?.yaw;
    if (!Number.isFinite(yaw))
        return null;
    return Math.abs(yaw) <= 3.2 ? yaw * 180 / Math.PI : yaw;
}
function countHandFingers(landmarks) {
    if (!Array.isArray(landmarks) || landmarks.length !== 21)
        return null;
    const wrist = landmarks[0];
    const pairs = [[4, 3], [8, 6], [12, 10], [16, 14], [20, 18]];
    let count = 0;
    for (const [tip, joint] of pairs) {
        const pointDist = (p) => Math.hypot(p.x - wrist.x, p.y - wrist.y, (p.z || 0) - (wrist.z || 0));
        if (pointDist(landmarks[tip]) > pointDist(landmarks[joint]) * 1.08)
            count++;
    }
    return count;
}
function cameraError(error) {
    switch (error?.name) {
        case 'NotAllowedError':
        case 'SecurityError':
            return 'اجازه دوربین داده نشد. در تنظیمات اندروید به تلگرام اجازه دوربین بده و دسترسی دوربین همین Mini App را هم تأیید کن.';
        case 'NotReadableError':
        case 'AbortError':
            return 'دوربین در دسترس نیست. برنامه‌های دیگری که از دوربین استفاده می‌کنند را ببند و دوباره امتحان کن.';
        case 'NotFoundError':
        case 'OverconstrainedError':
            return 'دوربین مناسب پیدا نشد. دسترسی دوربین و تنظیمات دستگاه را بررسی کن.';
        default:
            return error?.message || 'نمایش دوربین ناموفق بود. دوباره امتحان کن.';
    }
}
async function acquireCamera(facing) {
    if (!window.isSecureContext)
        throw new Error('دوربین به اتصال HTTPS نیاز دارد.');
    if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('این WebView از دوربین زنده پشتیبانی نمی‌کند. تلگرام و Android System WebView را به‌روز کن.');
    const requests = [
        { audio: false, video: { facingMode: { exact: facing }, width: { ideal: 960 }, height: { ideal: 720 } } },
        { audio: false, video: { facingMode: { ideal: facing } } },
        { audio: false, video: true }
    ];
    for (let i = 0; i < requests.length; i++) {
        try {
            return await navigator.mediaDevices.getUserMedia(requests[i]);
        }
        catch (error) {
            const name = error?.name;
            if (i === requests.length - 1 || !['OverconstrainedError', 'NotFoundError', 'TypeError'].includes(name)) {
                throw new Error(cameraError(error));
            }
        }
    }
    throw new Error('دوربین باز نشد.');
}
function releaseCamera(stream) {
    stream?.getTracks().forEach(track => track.stop());
}
async function showCamera(video, stream) {
    // Android WebView needs a muted inline video attached to the DOM before playback.
    video.muted = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    if (video.srcObject !== stream)
        video.srcObject = stream;
    let timer;
    let cleanup = () => { };
    try {
        await Promise.race([
            (async () => {
                await video.play();
                if (video.readyState >= 2 && video.videoWidth > 0)
                    return;
                await new Promise((resolve, reject) => {
                    const onFrame = () => { if (video.videoWidth > 0) {
                        cleanup();
                        resolve();
                    } };
                    const onError = () => { cleanup(); reject(new Error('تصویر دوربین دریافت نشد.')); };
                    cleanup = () => {
                        video.removeEventListener('loadeddata', onFrame);
                        video.removeEventListener('error', onError);
                    };
                    video.addEventListener('loadeddata', onFrame);
                    video.addEventListener('error', onError);
                });
            })(),
            new Promise((_, reject) => { timer = window.setTimeout(() => reject(new Error('دوربین روشن شد ولی تصویر دریافت نشد. دوربین را ببند و دوباره فعال کن.')), 12000); })
        ]);
    }
    catch (error) {
        video.srcObject = null;
        releaseCamera(stream);
        throw new Error(cameraError(error));
    }
    finally {
        cleanup();
        window.clearTimeout(timer);
    }
}
/* حاضرینو — React + TypeScript UI. React is served locally from /vendor to keep Telegram WebView independent from CDNs. */
const h = React.createElement;
const statusLabels = {
    present: 'حاضر', late: 'با تأخیر', absent: 'غایب', excused_absence: 'غیبت موجه', not_marked: 'ثبت‌نشده',
    pending: 'در انتظار بررسی', approved: 'تأیید شده', rejected: 'رد شده', reviewed: 'بررسی شد', needs_revision: 'نیازمند بازبینی'
};
const statusClasses = {
    present: 'success', late: 'warning', absent: 'danger', excused_absence: 'info', not_marked: 'neutral',
    pending: 'warning', approved: 'success', rejected: 'danger', reviewed: 'success', needs_revision: 'warning'
};
const navItems = {
    student: [
        { label: 'نمای کلی', icon: 'home' }, { label: 'کلاس‌های من', icon: 'book' }, { label: 'پیام‌ها', icon: 'message' }, { label: 'حساب کاربری', icon: 'user' }
    ],
    teacher: [
        { label: 'نمای کلی', icon: 'home' }, { label: 'درس‌ها', icon: 'book' }, { label: 'جلسه‌ها', icon: 'calendar' }, { label: 'پیام‌رسانی', icon: 'send' }
    ],
    admin: [
        { label: 'نمای کلی', icon: 'home' }, { label: 'استادان', icon: 'graduation' }, { label: 'دانشجویان', icon: 'users' }
    ]
};
function Icon(props) {
    const paths = {
        home: 'M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7',
        book: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 1 4 17.5zM4 16h16M8 6h7M8 10h7',
        message: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z',
        calendar: 'M7 2v4M17 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 13h3M7 17h3M14 13h3',
        users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M23 11h-6M17 21v-2a4 4 0 0 0-3-3.9',
        user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10',
        send: 'm22 2-7 20-4-9-9-4zM22 2 11 13',
        plus: 'M12 5v14M5 12h14',
        search: 'm20 20-4.5-4.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
        bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
        chevron: 'm9 18 6-6-6-6',
        down: 'm6 9 6 6 6-6',
        check: 'm5 12 4 4L19 6',
        close: 'M18 6 6 18M6 6l12 12',
        logout: 'M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7',
        clock: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
        pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0zM12 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
        camera: 'M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
        shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11zM9 12l2 2 4-4',
        graduation: 'm2 10 10-5 10 5-10 5-10-5zM6 12v5c4 3 8 3 12 0v-5M22 10v6',
        file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
        download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
        edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z',
        trash: 'M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v5M14 11v5',
        eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
        spark: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
        chart: 'M3 3v18h18M8 15l4-4 3 3 5-7',
        filter: 'M4 5h16M7 12h10M10 19h4',
        wifi: 'M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01',
        info: 'M12 16v-4M12 8h.01M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0',
        arrow: 'M5 12h14M13 6l6 6-6 6',
        upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
        menu: 'M3 6h18M3 12h18M3 18h18',
        refresh: 'M20 7v5h-5M4 17v-5h5M5.6 9A7 7 0 0 1 17 5l3 2M4 17l3 2a7 7 0 0 0 11.4-4',
        lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
        checkCircle: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
        alert: 'M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
        phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.8a2 2 0 0 1-.6 1.9L7.7 9.7a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.9-.6l2.8.5a2 2 0 0 1 1.7 2.6z'
    };
    return React.createElement("svg", { className: 'icon ' + (props.className || ''), width: props.size || 20, height: props.size || 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
        React.createElement("path", { d: paths[props.name] || paths.spark }));
}
function BrandMark() { return React.createElement("div", { className: "brand-mark" },
    React.createElement("span", null, "\u062D"),
    React.createElement("i", null)); }
function Badge(props) { return React.createElement("span", { className: 'badge ' + (props.className || statusClasses[props.value] || 'neutral') }, statusLabels[props.value] || props.value); }
function Button(props) {
    return React.createElement("button", { type: props.type || 'button', className: `btn ${props.kind || 'primary'} ${props.size || ''} ${props.className || ''}`, disabled: props.disabled, onClick: props.onClick }, props.children);
}
function Field(props) { return React.createElement("label", { className: 'field ' + (props.className || '') },
    React.createElement("span", null, props.label),
    props.children,
    props.hint && React.createElement("small", null, props.hint)); }
function SectionTitle(props) { return React.createElement("div", { className: "section-title" },
    React.createElement("div", null,
        React.createElement("h2", null, props.title),
        props.subtitle && React.createElement("p", null, props.subtitle)),
    props.action); }
function EmptyState(props) { return React.createElement("div", { className: "empty-state" },
    React.createElement("span", { className: "empty-icon" },
        React.createElement(Icon, { name: props.icon || 'file', size: 26 })),
    React.createElement("h3", null, props.title),
    props.description && React.createElement("p", null, props.description),
    props.action); }
function StatCard(props) { return React.createElement("div", { className: 'stat-card ' + (props.tone || '') },
    React.createElement("div", { className: "stat-top" },
        React.createElement("span", null, props.title),
        React.createElement("span", { className: "stat-icon" },
            React.createElement(Icon, { name: props.icon, size: 20 }))),
    React.createElement("strong", null, props.value),
    props.note && React.createElement("small", null, props.note)); }
function StatusBar(props) { if (!props.message)
    return null; return React.createElement("div", { className: 'status-bar ' + (props.kind || 'info') },
    React.createElement(Icon, { name: props.kind === 'error' ? 'alert' : 'info', size: 18 }),
    React.createElement("span", null, props.message),
    props.onClose && React.createElement("button", { onClick: props.onClose, "aria-label": "\u0628\u0633\u062A\u0646" },
        React.createElement(Icon, { name: "close", size: 16 }))); }
function formatNumber(value) { return new Intl.NumberFormat('fa-IR').format(value || 0); }
function digitsOnly(value) { return String(value ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ''); }
function formatRemaining(seconds) { if (!seconds || seconds < 0)
    return 'پایان‌یافته'; const minutes = Math.floor(seconds / 60); const sec = seconds % 60; return minutes ? `${formatNumber(minutes)} دقیقه` : `${formatNumber(sec)} ثانیه`; }
function initials(name) { return (name || 'حاضرینو').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join(''); }
function isLive(session) { return !!session.active && Number(session.remaining_seconds) > 0; }
function useLocalStatus(text) { return text ? React.createElement("span", { className: "status-text" },
    React.createElement("i", null),
    text) : null; }
class App extends React.Component {
    constructor(props) {
        super(props);
        this.codeTimer = null;
        this.searchTimer = null;
        this.setError = (error) => this.setState({ error: typeof error === 'string' ? error : (error?.message || 'خطای ناشناخته') });
        this.flash = (notice, kind = 'success') => this.setState({ notice, noticeKind: kind, error: '' });
        this.clearFlash = () => this.setState({ notice: '', error: '' });
        this.state = {
            booting: true, role: 'guest', page: 'نمای کلی', token: authToken(), actorName: '', telegramName: '',
            student: null, needsFaceRefresh: false, faceReference: null,
            courses: [], sessions: [], classes: [], messages: [], adminOverview: null, adminTeachers: [], adminStudents: [], adminQuery: '', activeFaceModel: null,
            error: '', notice: '', noticeKind: 'success', busy: false, loginBusy: false,
            showCourseForm: false, showSessionForm: false, showTeacherForm: false, showStudentForm: false, showRosterAdd: false,
            selectedCourseId: null, selectedSessionId: null, detail: null, detailSettings: null, displayCode: null, roster: [], excuses: [], summaries: [], voices: [],
            features: [], rotatingEnabled: false, rotatingInterval: 45, channelChat: '', channelTitle: '', courseMessage: '', courseSettingsOpen: false,
            regSamples: [], regNumber: '', regFirst: '', regLast: '', regConsent: false, regBusy: false, refreshMessagesBusy: false, showPassword: false
        };
    }
    componentDidMount() {
        try {
            window.Telegram?.WebApp?.ready?.();
            window.Telegram?.WebApp?.expand?.();
        }
        catch (_) { }
        this.boot();
    }
    componentWillUnmount() { if (this.codeTimer)
        window.clearInterval(this.codeTimer); if (this.searchTimer)
        window.clearTimeout(this.searchTimer); }
    async boot() {
        this.setState({ booting: true, error: '' });
        const token = authToken();
        if (token) {
            try {
                const me = await api('/teacher/me');
                this.setState({ role: me.is_admin ? 'admin' : 'teacher', actorName: me.username, page: 'نمای کلی', token });
                if (me.is_admin)
                    await this.loadAdminData();
                else
                    await this.loadTeacherData();
                this.setState({ booting: false });
                return;
            }
            catch (_) {
                clearAuthToken();
            }
        }
        if (window.Telegram?.WebApp?.initData) {
            try {
                const me = await api('/me');
                if (!me.registered) {
                    this.setState({ role: 'student', telegramName: me.telegram_name || window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name || 'دانشجو', student: null, booting: false });
                    return;
                }
                const student = me.student;
                let faceReference = null;
                try {
                    faceReference = await api('/face-reference');
                }
                catch (_) { }
                this.setState({ role: 'student', student, telegramName: `${student.first_name} ${student.last_name}`, actorName: `${student.first_name} ${student.last_name}`, faceReference, needsFaceRefresh: !!faceReference?.requires_reregistration, regNumber: student.student_number, regFirst: student.first_name, regLast: student.last_name, booting: false });
                await this.loadStudentData();
                return;
            }
            catch (e) {
                this.setState({ role: 'guest', booting: false, error: `اتصال به حساب تلگرام ناموفق بود: ${e.message}` });
                return;
            }
        }
        this.setState({ role: 'guest', booting: false });
    }
    async loadStudentData() {
        const results = await Promise.allSettled([api('/my-classes'), api('/messages')]);
        this.setState({
            classes: results[0].status === 'fulfilled' ? results[0].value : [],
            messages: results[1].status === 'fulfilled' ? results[1].value : []
        });
    }
    async loadTeacherData() {
        const results = await Promise.allSettled([api('/teacher/courses'), api('/teacher/sessions')]);
        this.setState({ courses: results[0].status === 'fulfilled' ? results[0].value : [], sessions: results[1].status === 'fulfilled' ? results[1].value : [] });
    }
    async loadAdminData() {
        const results = await Promise.allSettled([api('/admin/overview'), api('/admin/teachers'), api('/admin/students'), api('/face-model')]);
        this.setState({ adminOverview: results[0].status === 'fulfilled' ? results[0].value : null, adminTeachers: results[1].status === 'fulfilled' ? results[1].value : [], adminStudents: results[2].status === 'fulfilled' ? results[2].value : [], activeFaceModel: results[3].status === 'fulfilled' ? results[3].value : null });
    }
    async login(event) {
        event.preventDefault();
        this.setState({ loginBusy: true, error: '' });
        const data = new FormData(event.currentTarget);
        try {
            const result = await api('/teacher/login', { method: 'POST', body: { username: String(data.get('username') || '').trim(), password: String(data.get('password') || '') } });
            saveAuthToken(result.token);
            this.setState({ token: result.token, actorName: result.username, role: result.is_admin ? 'admin' : 'teacher', page: 'نمای کلی', error: '' });
            if (result.is_admin)
                await this.loadAdminData();
            else
                await this.loadTeacherData();
            this.flash(`خوش آمدی ${result.username}؛ ورود موفق بود.`);
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ loginBusy: false });
        }
    }
    async logout() {
        if (this.state.role === 'student' && window.Telegram?.WebApp?.close) {
            window.Telegram.WebApp.close();
            return;
        }
        try {
            if (authToken())
                await api('/teacher/logout', { method: 'POST' });
        }
        catch (_) { }
        clearAuthToken();
        if (this.codeTimer)
            window.clearInterval(this.codeTimer);
        this.setState({ role: 'guest', token: '', actorName: '', page: 'نمای کلی', error: '', notice: '', detail: null, selectedSessionId: null });
    }
    async refreshCurrent() {
        if (this.state.role === 'student')
            await this.loadStudentData();
        else if (this.state.role === 'teacher')
            await this.loadTeacherData();
        else if (this.state.role === 'admin')
            await this.loadAdminData();
    }
    setPage(page) { this.setState({ page, error: '', notice: '' }); }
    async openSession(sessionId) {
        this.setState({ selectedSessionId: sessionId, detail: null, detailSettings: null, displayCode: null, excuses: [], summaries: [], voices: [], error: '' });
        try {
            const [detail, settings, excuses, summaries, voices, display] = await Promise.all([
                api(`/teacher/sessions/${sessionId}`), api(`/teacher/sessions/${sessionId}/settings`).catch(() => ({})),
                api(`/teacher/sessions/${sessionId}/absence-excuses`).catch(() => []),
                api(`/teacher/sessions/${sessionId}/summaries`).catch(() => []),
                api(`/teacher/sessions/${sessionId}/voice-submissions`).catch(() => []),
                api(`/teacher/sessions/${sessionId}/display-code`).catch(() => null)
            ]);
            this.setState({ detail, detailSettings: settings, excuses, summaries, voices, displayCode: display });
            if (this.codeTimer)
                window.clearInterval(this.codeTimer);
            this.codeTimer = window.setInterval(async () => {
                if (!this.state.selectedSessionId)
                    return;
                try {
                    const displayCode = await api(`/teacher/sessions/${sessionId}/display-code`);
                    this.setState({ displayCode });
                }
                catch (_) { }
            }, 2500);
        }
        catch (e) {
            this.setError(e);
        }
    }
    async refreshSessionData() {
        if (this.state.selectedSessionId)
            await this.openSession(this.state.selectedSessionId);
        await this.loadTeacherData();
    }
    closeSessionDetail() { if (this.codeTimer)
        window.clearInterval(this.codeTimer); this.setState({ selectedSessionId: null, detail: null, displayCode: null }); }
    async createCourse(event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        this.setState({ busy: true, error: '' });
        try {
            await api('/teacher/courses', { method: 'POST', body: { course_code: String(data.get('course_code') || '').trim(), name: String(data.get('name') || '').trim() } });
            this.setState({ showCourseForm: false });
            await this.loadTeacherData();
            this.flash('درس جدید ایجاد شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async createSession(event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const gpsRequired = data.get('gps_required') === 'on';
        const body = { course_id: Number(data.get('course_id')), duration_minutes: Number(data.get('duration_minutes') || 60), gps_required: gpsRequired, gps_skip_allowed: data.get('gps_skip_allowed') === 'on', radius: Number(data.get('radius') || 100) };
        if (gpsRequired) {
            body.latitude = Number(data.get('latitude'));
            body.longitude = Number(data.get('longitude'));
        }
        this.setState({ busy: true, error: '' });
        try {
            const result = await api('/teacher/sessions', { method: 'POST', body });
            this.setState({ showSessionForm: false });
            await this.loadTeacherData();
            await this.openSession(result.id);
            this.flash(`جلسه ساخته شد. کد ثابت جلسه: ${result.session_code}`);
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async loadCourseTools(courseId) {
        this.setState({ selectedCourseId: courseId, roster: [], features: [], channelChat: '', channelTitle: '', courseSettingsOpen: true, error: '' });
        const [roster, features, channel] = await Promise.all([
            api(`/teacher/courses/${courseId}/roster`).catch(() => []),
            api(`/teacher/courses/${courseId}/feature-settings`).catch(() => []),
            api(`/teacher/courses/${courseId}/channel`).catch(() => ({ chat_id: '', title: '' }))
        ]);
        const rotating = features.find(x => x.key === 'rotating_code');
        this.setState({ roster, features, channelChat: channel.chat_id || '', channelTitle: channel.title || '', rotatingEnabled: !!rotating?.settings?.enabled, rotatingInterval: Number(rotating?.settings?.interval_seconds || 45) });
    }
    async saveCourseFeatures() {
        const id = this.state.selectedCourseId;
        if (!id)
            return;
        if (this.state.rotatingInterval < 30 || this.state.rotatingInterval > 60) {
            this.setError('بازه تغییر کد باید بین ۳۰ تا ۶۰ ثانیه باشد.');
            return;
        }
        this.setState({ busy: true });
        try {
            await api(`/teacher/courses/${id}/feature-settings/rotating_code`, { method: 'PATCH', body: { settings: { enabled: this.state.rotatingEnabled, interval_seconds: this.state.rotatingInterval } } });
            this.flash('تنظیم کد چرخشی این درس ذخیره شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async saveChannel(event) {
        event.preventDefault();
        const id = this.state.selectedCourseId;
        if (!id)
            return;
        this.setState({ busy: true });
        try {
            await api(`/teacher/courses/${id}/channel`, { method: 'PUT', body: { chat_id: this.state.channelChat.trim() || null, title: this.state.channelTitle.trim() || null } });
            this.flash('کانال اختصاصی این درس ذخیره شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async addRoster(event) {
        event.preventDefault();
        const id = this.state.selectedCourseId;
        if (!id)
            return;
        const data = new FormData(event.currentTarget);
        const payload = { student_number: String(data.get('student_number') || '').trim(), first_name: String(data.get('first_name') || '').trim(), last_name: String(data.get('last_name') || '').trim() };
        if (String(data.get('telegram_id') || '').trim())
            payload.telegram_id = Number(data.get('telegram_id'));
        this.setState({ busy: true });
        try {
            await api(`/teacher/courses/${id}/roster`, { method: 'POST', body: payload });
            this.setState({ showRosterAdd: false });
            const roster = await api(`/teacher/courses/${id}/roster`);
            this.setState({ roster });
            this.flash('دانشجو به دفتر درس اضافه شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async saveSessionSettings(event) {
        event.preventDefault();
        const id = this.state.selectedSessionId;
        if (!id)
            return;
        const data = new FormData(event.currentTarget);
        const body = {
            gps_required: data.get('gps_required') === 'on', gps_skip_allowed: data.get('gps_skip_allowed') === 'on',
            radius: Number(data.get('radius') || 100), voice_message_enabled: data.get('voice_message_enabled') === 'on',
            summary_enabled: data.get('summary_enabled') === 'on', publish_audio: data.get('publish_audio') === 'on',
            publish_mode: String(data.get('publish_mode') || 'each'), retention_days: Number(data.get('retention_days') || 30)
        };
        if (String(data.get('latitude') || '').trim())
            body.latitude = Number(data.get('latitude'));
        if (String(data.get('longitude') || '').trim())
            body.longitude = Number(data.get('longitude'));
        this.setState({ busy: true });
        try {
            await api(`/teacher/sessions/${id}/settings`, { method: 'PATCH', body });
            await this.openSession(id);
            this.flash('تنظیمات جلسه ذخیره شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async manualAttendance(event) {
        event.preventDefault();
        const id = this.state.selectedSessionId;
        if (!id)
            return;
        const data = new FormData(event.currentTarget);
        this.setState({ busy: true });
        try {
            await api(`/teacher/sessions/${id}/manual-attendance`, { method: 'POST', body: { student_number: String(data.get('student_number') || '').trim(), status: String(data.get('status') || 'present'), reason: String(data.get('reason') || '').trim() } });
            await this.openSession(id);
            this.flash('وضعیت حضور به‌روزرسانی شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async reviewExcuse(id, status) {
        const review_note = window.prompt(status === 'approved' ? 'یادداشت تأیید (اختیاری)' : 'دلیل رد درخواست (اختیاری)', '') || '';
        this.setState({ busy: true });
        try {
            await api(`/teacher/absence-excuses/${id}/review`, { method: 'POST', body: { status, review_note } });
            await this.openSession(this.state.selectedSessionId);
            this.flash(status === 'approved' ? 'غیبت موجه تأیید شد.' : 'درخواست رد شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async reviewSummary(id, status) {
        const review_note = window.prompt(status === 'reviewed' ? 'یادداشت استاد (اختیاری)' : 'توضیح برای بازبینی مجدد', '') || '';
        this.setState({ busy: true });
        try {
            await api(`/teacher/summaries/${id}/review`, { method: 'POST', body: { status, review_note } });
            const summaries = await api(`/teacher/sessions/${this.state.selectedSessionId}/summaries`);
            this.setState({ summaries });
            this.flash('بررسی خلاصه ثبت شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async reviewVoice(id, status) {
        const review_note = window.prompt('یادداشت بازبینی (اختیاری)', '') || '';
        this.setState({ busy: true });
        try {
            await api(`/teacher/voice/${id}/review`, { method: 'POST', body: { status, review_note } });
            const voices = await api(`/teacher/sessions/${this.state.selectedSessionId}/voice-submissions`);
            this.setState({ voices });
            this.flash('وضعیت ویس ثبت شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async endSession() {
        const id = this.state.selectedSessionId;
        if (!id || !window.confirm('جلسه را پایان می‌دهی؟ دانشجویان دفتر درس که رکوردی ندارند غایب می‌شوند و اعلان دریافت می‌کنند.'))
            return;
        this.setState({ busy: true });
        try {
            await api(`/teacher/sessions/${id}/end`, { method: 'POST' });
            await this.openSession(id);
            await this.loadTeacherData();
            this.flash('جلسه پایان یافت و غیبت‌های باقیمانده ثبت شدند.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async uploadBoardPhoto(event) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        const id = this.state.selectedSessionId;
        if (!file || !id)
            return;
        this.setState({ busy: true });
        try {
            await fileUpload(`/teacher/sessions/${id}/board-photo`, file);
            this.flash('عکس تخته ذخیره شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async registerStudent(event) {
        event.preventDefault();
        const { regSamples, regNumber, regFirst, regLast, regConsent, needsFaceRefresh } = this.state;
        if (regSamples.length < 3 || regSamples.length > 5) {
            this.setError('برای ثبت چهره ۳ تا ۵ نمونهٔ باکیفیت لازم است.');
            return;
        }
        if (!regConsent) {
            this.setError('برای ذخیرهٔ بردار ویژگی چهره باید رضایت بدهی.');
            return;
        }
        const models = new Set(regSamples.map(s => s.model_name));
        const dims = new Set(regSamples.map(s => s.dimensions));
        if (models.size !== 1 || dims.size !== 1) {
            this.setError('نمونه‌ها با مدل یکسان نیستند. دوباره ثبت کن.');
            return;
        }
        this.setState({ regBusy: true, error: '' });
        try {
            const payload = { consent: true, face_model: regSamples[0].model_name, face_embeddings: regSamples.map(s => s.embedding) };
            if (needsFaceRefresh)
                await api('/face-reference', { method: 'POST', body: payload });
            else
                await api('/register', { method: 'POST', body: { ...payload, student_number: digitsOnly(regNumber), first_name: regFirst.trim(), last_name: regLast.trim() } });
            const me = await api('/me');
            const faceReference = await api('/face-reference');
            this.setState({ student: me.student, faceReference, needsFaceRefresh: !!faceReference.requires_reregistration, regSamples: [], regConsent: false, page: 'نمای کلی', error: '' });
            await this.loadStudentData();
            this.flash('ثبت چهره و اطلاعات با موفقیت انجام شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ regBusy: false });
        }
    }
    async processRegistrationFiles(event) {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = '';
        if (!files.length)
            return;
        const remaining = 5 - this.state.regSamples.length;
        if (remaining <= 0) {
            this.setError('حداکثر پنج نمونه مجاز است.');
            return;
        }
        this.setState({ regBusy: true, error: '' });
        let samples = [...this.state.regSamples];
        let failures = [];
        for (const file of files.slice(0, remaining)) {
            try {
                const sample = await extractFace(file);
                if (samples.length && (samples[0].model_name !== sample.model_name || samples[0].dimensions !== sample.dimensions))
                    throw new Error('مدل نمونه با قبلی‌ها یکسان نیست.');
                samples.push(sample);
                this.setState({ regSamples: [...samples] });
            }
            catch (e) {
                failures.push(`${file.name}: ${e.message}`);
            }
        }
        this.setState({ regSamples: samples, regBusy: false });
        if (failures.length)
            this.setError(failures.join(' | '));
        else
            this.flash(`${samples.length} نمونهٔ مرجع روی دستگاه آماده شد. عکس خام ارسال نشده است.`);
    }
    async refreshMessages() {
        this.setState({ refreshMessagesBusy: true });
        try {
            const messages = await api('/messages');
            this.setState({ messages });
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ refreshMessagesBusy: false });
        }
    }
    async searchAdminStudents(event) {
        if (event)
            event.preventDefault();
        const q = this.state.adminQuery.trim();
        try {
            const rows = await api(`/admin/students${q ? `?q=${encodeURIComponent(q)}` : ''}`);
            this.setState({ adminStudents: rows });
        }
        catch (e) {
            this.setError(e);
        }
    }
    async createAdminTeacher(event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        this.setState({ busy: true });
        try {
            await api('/admin/teachers', { method: 'POST', body: { username: String(data.get('username') || '').trim(), password: String(data.get('password') || '') } });
            this.setState({ showTeacherForm: false });
            await this.loadAdminData();
            this.flash('حساب استاد ساخته شد.');
        }
        catch (e) {
            this.setError(e);
        }
        finally {
            this.setState({ busy: false });
        }
    }
    async createAdminStudent(event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const number = String(data.get('student_number') || '').trim();
        const student = this.state.adminStudents.find(s => String(s.student_number) === number);
        if (student) {
            this.flash('این دانشجو از قبل وجود دارد؛ از جست‌وجو برای ویرایش یا مسدودسازی استفاده کن.', 'warning');
            return;
        }
        this.flash('دانشجوها از ثبت‌نام تلگرامی یا دفتر درس وارد سامانه می‌شوند. از بخش دفتر درس استاد برای افزودن دانشجوی ثبت‌نام‌نشده استفاده کن.', 'info');
        this.setState({ showStudentForm: false });
    }
    async mutateAdminTeacher(id, action, active) {
        if (action === 'delete' && !window.confirm('حساب این استاد حذف شود؟ درس‌ها و سوابق وابسته را بررسی کن.'))
            return;
        try {
            if (action === 'active')
                await api(`/admin/teachers/${id}`, { method: 'PATCH', body: { active } });
            else
                await api(`/admin/teachers/${id}`, { method: 'DELETE' });
            await this.loadAdminData();
            this.flash('اطلاعات استاد به‌روزرسانی شد.');
        }
        catch (e) {
            this.setError(e);
        }
    }
    async mutateAdminStudent(id, action, current) {
        if (action === 'delete' && !window.confirm('حساب دانشجو و داده‌های وابسته حذف شوند؟ این عمل برگشت‌پذیر نیست.'))
            return;
        try {
            if (action === 'ban')
                await api(`/admin/students/${id}/ban`, { method: 'POST', body: { banned: !current, reason: 'تغییر از پنل مدیریت حاضرینو' } });
            else
                await api(`/admin/students/${id}`, { method: 'DELETE' });
            await this.loadAdminData();
            this.flash('اطلاعات دانشجو به‌روزرسانی شد.');
        }
        catch (e) {
            this.setError(e);
        }
    }
    async submitStudentExcuse(sessionId, event) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        try {
            await api(`/absences/${sessionId}/excuse`, { method: 'POST', body: { reason: String(data.get('reason') || '').trim() } });
            await this.refreshMessages();
            this.flash('درخواست غیبت موجه ثبت شد و برای استاد ارسال شد.');
        }
        catch (e) {
            this.setError(e);
        }
    }
    renderGuest() {
        const tg = !!window.Telegram?.WebApp?.initData;
        return React.createElement("div", { className: "auth-screen" },
            React.createElement("div", { className: "auth-backdrop" }),
            React.createElement("div", { className: "auth-layout" },
                React.createElement("section", { className: "auth-brand-panel" },
                    React.createElement(BrandMark, null),
                    React.createElement("div", { className: "auth-brand-text" },
                        React.createElement("span", { className: "eyebrow" }, "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0647\u0648\u0634\u0645\u0646\u062F \u06A9\u0644\u0627\u0633"),
                        React.createElement("h1", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648"),
                        React.createElement("p", null, "\u062D\u0636\u0648\u0631 \u0648 \u063A\u06CC\u0627\u0628\u060C \u0628\u062F\u0648\u0646 \u067E\u06CC\u0686\u06CC\u062F\u06AF\u06CC\u061B \u0628\u0627 \u062A\u0645\u0631\u06A9\u0632 \u0631\u0648\u06CC \u0622\u0645\u0648\u0632\u0634.")),
                    React.createElement("div", { className: "auth-visual" },
                        React.createElement("div", { className: "visual-ring ring-one" }),
                        React.createElement("div", { className: "visual-ring ring-two" }),
                        React.createElement("div", { className: "visual-orbit" },
                            React.createElement("div", { className: "orbit-dot dot-one" }),
                            React.createElement("div", { className: "orbit-dot dot-two" }),
                            React.createElement("div", { className: "orbit-dot dot-three" })),
                        React.createElement("div", { className: "visual-core" },
                            React.createElement("span", { className: "core-check" },
                                React.createElement(Icon, { name: "check", size: 30 })),
                            React.createElement("strong", null, "\u062D\u0627\u0636\u0631!"),
                            React.createElement("small", null, "\u062B\u0628\u062A \u062D\u0636\u0648\u0631 \u0647\u0648\u0634\u0645\u0646\u062F")),
                        React.createElement("div", { className: "floating-stat floating-one" },
                            React.createElement("span", { className: "floating-icon" },
                                React.createElement(Icon, { name: "shield" })),
                            React.createElement("div", null,
                                React.createElement("b", null, "\u0627\u0645\u0646 \u0648 \u0645\u0637\u0645\u0626\u0646"),
                                React.createElement("small", null, "\u062D\u0641\u0638 \u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC"))),
                        React.createElement("div", { className: "floating-stat floating-two" },
                            React.createElement("span", { className: "floating-icon green" },
                                React.createElement(Icon, { name: "clock" })),
                            React.createElement("div", null,
                                React.createElement("b", null, "\u0633\u0631\u06CC\u0639 \u0648 \u0633\u0627\u062F\u0647"),
                                React.createElement("small", null, "\u0686\u0646\u062F \u0645\u0631\u062D\u0644\u0647 \u062A\u0627 \u062D\u0636\u0648\u0631")))),
                    React.createElement("div", { className: "auth-footnote" },
                        "\u0633\u0627\u062E\u062A\u0647\u200C\u0634\u062F\u0647 \u0628\u0631\u0627\u06CC \u06A9\u0644\u0627\u0633\u200C\u0647\u0627\u06CC \u0645\u0646\u0638\u0645\u200C\u062A\u0631 ",
                        React.createElement("span", null, "\u2726"))),
                React.createElement("section", { className: "auth-form-panel" },
                    React.createElement("div", { className: "mobile-brand" },
                        React.createElement(BrandMark, null),
                        React.createElement("b", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648")),
                    React.createElement("div", { className: "auth-heading" },
                        React.createElement("span", { className: "eyebrow" }, "\u062E\u0648\u0634 \u0628\u0631\u06AF\u0634\u062A\u06CC"),
                        React.createElement("h2", null, "\u0648\u0631\u0648\u062F \u0628\u0647 \u067E\u0646\u0644"),
                        React.createElement("p", null, "\u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647\u060C \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062D\u0633\u0627\u0628 \u0633\u0627\u0632\u0645\u0627\u0646\u06CC \u062E\u0648\u062F\u062A \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646.")),
                    React.createElement(StatusBar, { message: this.state.error, kind: "error" }),
                    React.createElement("form", { className: "form-stack", onSubmit: (e) => this.login(e) },
                        React.createElement(Field, { label: "\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC" },
                            React.createElement("div", { className: "input-icon" },
                                React.createElement(Icon, { name: "user", size: 18 }),
                                React.createElement("input", { required: true, name: "username", autoComplete: "username", placeholder: "\u0645\u062B\u0644\u0627\u064B dr_ahmadi", dir: "ltr" }))),
                        React.createElement(Field, { label: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631" },
                            React.createElement("div", { className: "input-icon" },
                                React.createElement(Icon, { name: "lock", size: 18 }),
                                React.createElement("input", { required: true, name: "password", type: this.state.showPassword ? 'text' : 'password', autoComplete: "current-password", placeholder: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062D\u0633\u0627\u0628", dir: "ltr" }),
                                React.createElement("button", { type: "button", className: "icon-button", onClick: () => this.setState({ showPassword: !this.state.showPassword }) },
                                    React.createElement(Icon, { name: "eye", size: 17 })))),
                        React.createElement("div", { className: "auth-options" },
                            React.createElement("span", null,
                                React.createElement(Icon, { name: "shield", size: 15 }),
                                " \u0627\u062A\u0635\u0627\u0644 \u0627\u0645\u0646"),
                            React.createElement("span", null, "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062D\u062F\u0648\u062F \u0628\u0631 \u0627\u0633\u0627\u0633 \u0646\u0642\u0634")),
                        React.createElement(Button, { type: "submit", disabled: this.state.loginBusy, className: "full auth-submit" },
                            this.state.loginBusy ? React.createElement("span", { className: "spinner" }) : React.createElement(Icon, { name: "arrow", size: 18 }),
                            " \u0648\u0631\u0648\u062F \u0628\u0647 \u062D\u0627\u0636\u0631\u06CC\u0646\u0648")),
                    React.createElement("div", { className: "auth-divider" },
                        React.createElement("span", null, "\u06CC\u0627")),
                    tg ? React.createElement("div", { className: "telegram-notice" },
                        React.createElement(Icon, { name: "phone" }),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u062D\u0633\u0627\u0628 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC"),
                            React.createElement("p", null, "\u0628\u0631\u0627\u06CC \u062D\u0636\u0648\u0631 \u06CC\u0627 \u0645\u0634\u0627\u0647\u062F\u0647 \u06A9\u0644\u0627\u0633\u200C\u0647\u0627\u060C \u0627\u0632 \u0628\u062E\u0634 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u062F\u0627\u062E\u0644 \u0645\u06CC\u0646\u06CC\u200C\u0627\u067E \u062A\u0644\u06AF\u0631\u0627\u0645 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646."))) : React.createElement("div", { className: "telegram-notice" },
                        React.createElement(Icon, { name: "phone" }),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0648\u0631\u0648\u062F \u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627"),
                            React.createElement("p", null, "\u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627 \u0628\u0627 \u0628\u0627\u0632\u06A9\u0631\u062F\u0646 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u0648 \u062A\u0623\u06CC\u06CC\u062F \u0647\u0648\u06CC\u062A \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u062E\u0648\u062F \u0645\u06CC\u200C\u0634\u0648\u0646\u062F."))),
                    React.createElement("p", { className: "auth-legal" }, "\u0628\u0627 \u0648\u0631\u0648\u062F\u060C \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u0633\u0627\u0645\u0627\u0646\u0647 \u0645\u0637\u0627\u0628\u0642 \u0636\u0648\u0627\u0628\u0637 \u062F\u0627\u0646\u0634\u06AF\u0627\u0647 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F."))));
    }
    renderRegistration() {
        const count = this.state.regSamples.length;
        return React.createElement("div", { className: "registration-page" },
            React.createElement("header", { className: "registration-header" },
                React.createElement(BrandMark, null),
                React.createElement("div", null,
                    React.createElement("b", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648"),
                    React.createElement("small", null, "\u062B\u0628\u062A\u200C\u0646\u0627\u0645 \u062F\u0627\u0646\u0634\u062C\u0648")),
                React.createElement("span", { className: "role-chip" },
                    "\u062D\u0633\u0627\u0628 \u062A\u0644\u06AF\u0631\u0627\u0645 \u0645\u062A\u0635\u0644 \u0627\u0633\u062A ",
                    React.createElement(Icon, { name: "checkCircle", size: 15 }))),
            React.createElement("main", { className: "registration-main" },
                React.createElement("div", { className: "registration-copy" },
                    React.createElement("span", { className: "eyebrow" }, "\u0634\u0631\u0648\u0639 \u0633\u0627\u062F\u0647\u060C \u06CC\u06A9\u200C\u0628\u0627\u0631 \u0628\u0631\u0627\u06CC \u0647\u0645\u06CC\u0634\u0647"),
                    React.createElement("h1", null,
                        "\u0628\u0647 \u062D\u0627\u0636\u0631\u06CC\u0646\u0648 \u062E\u0648\u0634 \u0622\u0645\u062F\u06CC\u060C ",
                        React.createElement("em", null,
                            this.state.telegramName || 'دانشجو',
                            "!")),
                    React.createElement("p", null, "\u0627\u0637\u0644\u0627\u0639\u0627\u062A\u062A \u0631\u0627 \u062B\u0628\u062A \u06A9\u0646 \u062A\u0627 \u062D\u0636\u0648\u0631 \u062F\u0631 \u06A9\u0644\u0627\u0633\u200C\u0647\u0627\u06CC \u0628\u0639\u062F\u06CC \u0641\u0642\u0637 \u0686\u0646\u062F \u0645\u0631\u062D\u0644\u0647 \u0632\u0645\u0627\u0646 \u0628\u0628\u0631\u062F."),
                    React.createElement("div", { className: "privacy-note" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "shield", size: 22 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0686\u0647\u0631\u0647 \u0631\u0648\u06CC \u0647\u0645\u06CC\u0646 \u062F\u0633\u062A\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u0632\u0634 \u0645\u06CC\u200C\u0634\u0648\u062F"),
                            React.createElement("p", null, "\u0639\u06A9\u0633 \u062E\u0627\u0645 \u0645\u0631\u062C\u0639 \u0627\u0631\u0633\u0627\u0644 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F\u061B \u0641\u0642\u0637 \u0628\u0631\u062F\u0627\u0631 \u0648\u06CC\u0698\u06AF\u06CC \u0686\u0647\u0631\u0647 \u0628\u0631\u0627\u06CC \u062A\u0637\u0628\u06CC\u0642 \u0630\u062E\u06CC\u0631\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F."))),
                    React.createElement("div", { className: "step-list" },
                        React.createElement("div", { className: "step-line" },
                            React.createElement("b", null, "\u06F1"),
                            React.createElement("div", null,
                                React.createElement("strong", null, "\u062A\u06A9\u0645\u06CC\u0644 \u0645\u0634\u062E\u0635\u0627\u062A"),
                                React.createElement("small", null, "\u0646\u0627\u0645 \u0648 \u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC"))),
                        React.createElement("div", { className: "step-line" },
                            React.createElement("b", null, "\u06F2"),
                            React.createElement("div", null,
                                React.createElement("strong", null, "\u062B\u0628\u062A \u0646\u0645\u0648\u0646\u0647\u200C\u0647\u0627\u06CC \u0686\u0647\u0631\u0647"),
                                React.createElement("small", null, "\u06F3 \u062A\u0627 \u06F5 \u0639\u06A9\u0633 \u0648\u0627\u0636\u062D \u0648 \u0631\u0648\u0628\u0647\u200C\u0631\u0648"))),
                        React.createElement("div", { className: "step-line" },
                            React.createElement("b", null, "\u06F3"),
                            React.createElement("div", null,
                                React.createElement("strong", null, "\u0622\u0645\u0627\u062F\u0647\u0654 \u062D\u0636\u0648\u0631"),
                                React.createElement("small", null, "\u0648\u0631\u0648\u062F \u0628\u0647 \u06A9\u0644\u0627\u0633 \u0628\u0627 \u06A9\u062F \u062C\u0644\u0633\u0647"))))),
                React.createElement("section", { className: "registration-card" },
                    React.createElement("div", { className: "card-heading" },
                        React.createElement("div", null,
                            React.createElement("span", { className: "eyebrow" }, "\u06AF\u0627\u0645 \u0627\u0648\u0644 \u0627\u0632 \u062F\u0648 \u06AF\u0627\u0645"),
                            React.createElement("h2", null, this.state.needsFaceRefresh ? 'به‌روزرسانی چهره' : 'ساخت حساب دانشجویی')),
                        React.createElement("span", { className: "step-pill" },
                            count,
                            "/\u06F5 \u0646\u0645\u0648\u0646\u0647")),
                    this.state.error && React.createElement(StatusBar, { message: this.state.error, kind: "error" }),
                    React.createElement("form", { className: "form-stack", onSubmit: (e) => this.registerStudent(e) },
                        React.createElement("div", { className: "form-grid two" },
                            React.createElement(Field, { label: "\u0646\u0627\u0645" },
                                React.createElement("input", { name: "first", required: true, value: this.state.regFirst, disabled: this.state.needsFaceRefresh, onChange: (e) => this.setState({ regFirst: e.target.value }), placeholder: "\u0646\u0627\u0645" })),
                            React.createElement(Field, { label: "\u0646\u0627\u0645 \u062E\u0627\u0646\u0648\u0627\u062F\u06AF\u06CC" },
                                React.createElement("input", { name: "last", required: true, value: this.state.regLast, disabled: this.state.needsFaceRefresh, onChange: (e) => this.setState({ regLast: e.target.value }), placeholder: "\u0646\u0627\u0645 \u062E\u0627\u0646\u0648\u0627\u062F\u06AF\u06CC" }))),
                        React.createElement(Field, { label: "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC" },
                            React.createElement("div", { className: "input-icon" },
                                React.createElement(Icon, { name: "graduation", size: 18 }),
                                React.createElement("input", { value: this.state.regNumber, disabled: this.state.needsFaceRefresh, onChange: (e) => this.setState({ regNumber: digitsOnly(e.target.value).slice(0, 20) }), required: true, inputMode: "numeric", placeholder: "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC", dir: "ltr" }))),
                        React.createElement("div", { className: "upload-zone" },
                            React.createElement("input", { id: "face-files", className: "file-input-hidden", type: "file", accept: "image/*", capture: "user", multiple: true, disabled: this.state.regBusy || count >= 5, onChange: (e) => this.processRegistrationFiles(e) }),
                            React.createElement("label", { htmlFor: "face-files", className: "upload-label" },
                                React.createElement("span", { className: "upload-icon" },
                                    React.createElement(Icon, { name: "camera", size: 24 })),
                                React.createElement("b", null, this.state.regBusy ? 'در حال پردازش روی دستگاه…' : 'افزودن عکس‌های چهره'),
                                React.createElement("small", null, "JPEG \u06CC\u0627 PNG \u00B7 \u0645\u062C\u0645\u0648\u0639\u0627\u064B \u06F3 \u062A\u0627 \u06F5 \u0646\u0645\u0648\u0646\u0647"),
                                React.createElement("span", { className: "upload-button" },
                                    React.createElement(Icon, { name: "plus", size: 16 }),
                                    " \u0627\u0646\u062A\u062E\u0627\u0628 \u062A\u0635\u0648\u06CC\u0631"))),
                        count > 0 && React.createElement("div", { className: "face-samples-grid" }, this.state.regSamples.map((sample, i) => React.createElement("div", { className: "face-sample", key: i },
                            React.createElement("img", { src: sample.preview }),
                            React.createElement("span", { className: "sample-check" },
                                React.createElement(Icon, { name: "check", size: 13 })),
                            React.createElement("small", null,
                                "\u0646\u0645\u0648\u0646\u0647 ",
                                formatNumber(i + 1)),
                            React.createElement("button", { type: "button", "aria-label": "\u062D\u0630\u0641 \u0646\u0645\u0648\u0646\u0647", onClick: () => this.setState({ regSamples: this.state.regSamples.filter((_, j) => j !== i) }) },
                                React.createElement(Icon, { name: "close", size: 13 }))))),
                        React.createElement("div", { className: "sample-progress" },
                            React.createElement("div", null,
                                React.createElement("span", null, "\u0646\u0645\u0648\u0646\u0647\u200C\u0647\u0627\u06CC \u0622\u0645\u0627\u062F\u0647"),
                                React.createElement("b", null,
                                    formatNumber(count),
                                    " \u0627\u0632 \u06F3 \u062A\u0627 \u06F5")),
                            React.createElement("div", { className: "progress-track" },
                                React.createElement("i", { style: { width: `${Math.min(100, count / 5 * 100)}%` } })),
                            React.createElement("small", null, count < 3 ? 'حداقل سه نمونهٔ باکیفیت لازم است.' : count < 5 ? 'می‌توانی نمونه‌های بیشتری برای پوشش نور و زاویه اضافه کنی.' : 'تعداد نمونه‌ها کامل است.')),
                        React.createElement("label", { className: "consent-check" },
                            React.createElement("input", { type: "checkbox", checked: this.state.regConsent, onChange: (e) => this.setState({ regConsent: e.target.checked }) }),
                            React.createElement("span", null, "\u0628\u0627 \u0630\u062E\u06CC\u0631\u0647\u0654 \u0628\u0631\u062F\u0627\u0631 \u0648\u06CC\u0698\u06AF\u06CC \u0632\u06CC\u0633\u062A\u200C\u0633\u0646\u062C\u06CC \u0686\u0647\u0631\u0647 \u0628\u0631\u0627\u06CC \u0627\u062D\u0631\u0627\u0632 \u062D\u0636\u0648\u0631 \u0645\u0648\u0627\u0641\u0642\u0645. \u0639\u06A9\u0633 \u062E\u0627\u0645 \u0645\u0631\u062C\u0639 \u0628\u0647 \u0633\u0631\u0648\u0631 \u0627\u0631\u0633\u0627\u0644 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F.")),
                        React.createElement(Button, { type: "submit", disabled: this.state.regBusy || count < 3 || !this.state.regConsent || !this.state.regFirst.trim() || !this.state.regLast.trim() || (!this.state.needsFaceRefresh && !this.state.regNumber.trim()), className: "full" },
                            this.state.regBusy ? React.createElement("span", { className: "spinner" }) : null,
                            this.state.needsFaceRefresh ? 'ثبت چهرهٔ جدید' : 'تکمیل ثبت‌نام',
                            " ",
                            React.createElement(Icon, { name: "arrow" }))))),
            React.createElement("footer", { className: "registration-footer" },
                React.createElement("span", null,
                    "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648 ",
                    React.createElement("i", null, "\u00B7"),
                    " \u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u062A\u0648 \u0645\u0647\u0645 \u0627\u0633\u062A"),
                React.createElement("span", null,
                    React.createElement(Icon, { name: "lock", size: 14 }),
                    " \u0627\u062A\u0635\u0627\u0644 \u0627\u0645\u0646 \u062A\u0644\u06AF\u0631\u0627\u0645")));
    }
    renderShell(content) {
        const items = navItems[this.state.role] || [];
        const student = this.state.student;
        const name = this.state.role === 'student' ? `${student?.first_name || ''} ${student?.last_name || ''}`.trim() : this.state.actorName;
        const unread = this.state.messages.filter(m => m.source === 'notification' && !m.read_at).length;
        return React.createElement("div", { className: "app-shell" },
            React.createElement("aside", { className: "sidebar" },
                React.createElement("div", { className: "sidebar-brand" },
                    React.createElement(BrandMark, null),
                    React.createElement("span", null,
                        React.createElement("b", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648"),
                        React.createElement("small", null, "\u0633\u0627\u0645\u0627\u0646\u0647 \u0647\u0648\u0634\u0645\u0646\u062F \u062D\u0636\u0648\u0631"))),
                React.createElement("div", { className: "workspace-switch" },
                    React.createElement("div", { className: "workspace-avatar" }, this.state.role === 'admin' ? React.createElement(Icon, { name: "shield" }) : this.state.role === 'teacher' ? React.createElement(Icon, { name: "graduation" }) : React.createElement(Icon, { name: "user" })),
                    React.createElement("div", null,
                        React.createElement("small", null, "\u0645\u062D\u06CC\u0637 \u06A9\u0627\u0631"),
                        React.createElement("b", null, this.state.role === 'admin' ? 'مدیریت سامانه' : this.state.role === 'teacher' ? 'پنل استاد' : 'پنل دانشجو')),
                    React.createElement(Icon, { name: "down", size: 15 })),
                React.createElement("div", { className: "nav-caption" }, "\u0645\u0646\u0648\u06CC \u0627\u0635\u0644\u06CC"),
                React.createElement("nav", { className: "side-nav" }, items.map(item => React.createElement("button", { key: item.label, "aria-label": item.label, title: item.label, className: 'nav-link ' + (this.state.page === item.label ? 'active' : ''), onClick: () => this.setPage(item.label) },
                    React.createElement(Icon, { name: item.icon, size: 19 }),
                    React.createElement("span", null, item.label),
                    item.label === 'پیام‌ها' && unread > 0 ? React.createElement("em", null, formatNumber(unread)) : null,
                    this.state.page === item.label ? React.createElement("i", null) : null))),
                this.state.role === 'teacher' && React.createElement("div", { className: "sidebar-tip" },
                    React.createElement("div", { className: "tip-glyph" },
                        React.createElement(Icon, { name: "spark", size: 20 })),
                    React.createElement("b", null, "\u0634\u0631\u0648\u0639 \u06CC\u06A9 \u062C\u0644\u0633\u0647\u0654 \u062A\u0627\u0632\u0647"),
                    React.createElement("p", null, "\u06A9\u062F \u062D\u0636\u0648\u0631 \u0628\u0633\u0627\u0632 \u0648 \u06A9\u0644\u0627\u0633 \u0631\u0627 \u0645\u0646\u0638\u0645\u200C\u062A\u0631 \u0634\u0631\u0648\u0639 \u06A9\u0646."),
                    React.createElement("button", { onClick: () => { this.setPage('جلسه‌ها'); this.setState({ showSessionForm: true }); } },
                        React.createElement(Icon, { name: "plus", size: 16 }),
                        " \u0627\u06CC\u062C\u0627\u062F \u062C\u0644\u0633\u0647")),
                React.createElement("div", { className: "sidebar-bottom" },
                    React.createElement("div", { className: "sidebar-help" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "info", size: 17 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0646\u06CC\u0627\u0632 \u0628\u0647 \u0631\u0627\u0647\u0646\u0645\u0627\u06CC\u06CC \u062F\u0627\u0631\u06CC\u061F"),
                            React.createElement("small", null, "\u0631\u0627\u0647\u0646\u0645\u0627\u06CC \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0627\u0632 \u062D\u0627\u0636\u0631\u06CC\u0646\u0648")),
                        React.createElement(Icon, { name: "chevron", size: 15 })),
                    React.createElement("button", { className: "profile-strip", onClick: () => this.setPage(this.state.role === 'student' ? 'حساب کاربری' : 'نمای کلی') },
                        React.createElement("span", { className: "profile-avatar" }, initials(name)),
                        React.createElement("span", { className: "profile-meta" },
                            React.createElement("b", null, name || 'کاربر حاضرینو'),
                            React.createElement("small", null, this.state.role === 'admin' ? 'مدیر سامانه' : this.state.role === 'teacher' ? 'استاد' : 'دانشجو')),
                        React.createElement("button", { className: "logout-mini", title: "\u062E\u0631\u0648\u062C", onClick: (e) => { e.stopPropagation(); this.logout(); } },
                            React.createElement(Icon, { name: "logout", size: 18 }))))),
            React.createElement("div", { className: "main-column" },
                React.createElement("header", { className: "topbar" },
                    React.createElement("div", { className: "topbar-left" },
                        React.createElement("div", { className: "mobile-brand" },
                            React.createElement(BrandMark, null),
                            React.createElement("b", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648")),
                        React.createElement("div", { className: "breadcrumb" },
                            React.createElement("span", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648"),
                            React.createElement(Icon, { name: "chevron", size: 14 }),
                            React.createElement("b", null, this.state.page))),
                    React.createElement("div", { className: "topbar-actions" },
                        React.createElement("button", { className: "top-icon-btn compact-logout", "aria-label": "\u062E\u0631\u0648\u062C \u0627\u0632 \u062D\u0633\u0627\u0628", title: "\u062E\u0631\u0648\u062C \u0627\u0632 \u062D\u0633\u0627\u0628", onClick: () => this.logout() },
                            React.createElement(Icon, { name: "logout", size: 19 })),
                        React.createElement("div", { className: "date-pill" },
                            React.createElement(Icon, { name: "calendar", size: 16 }),
                            React.createElement("span", null, new Date().toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' }))),
                        React.createElement("button", { className: "top-icon-btn", title: "\u0628\u0627\u0632\u062E\u0648\u0627\u0646\u06CC", onClick: () => this.refreshCurrent() },
                            React.createElement(Icon, { name: "refresh", size: 19 })),
                        React.createElement("button", { className: "top-icon-btn notification-btn", title: "\u067E\u06CC\u0627\u0645\u200C\u0647\u0627", onClick: () => this.setPage(this.state.role === 'student' ? 'پیام‌ها' : 'پیام‌رسانی') },
                            React.createElement(Icon, { name: "bell", size: 19 }),
                            unread > 0 ? React.createElement("i", null) : null),
                        React.createElement("div", { className: "top-user" },
                            React.createElement("span", { className: "profile-avatar small" }, initials(name)),
                            React.createElement("div", null,
                                React.createElement("b", null, name || 'کاربر حاضرینو'),
                                React.createElement("small", null, this.state.role === 'admin' ? 'مدیر' : this.state.role === 'teacher' ? 'استاد' : 'دانشجو'))))),
                React.createElement("main", { className: "content-area" },
                    (this.state.notice || this.state.error) && React.createElement(StatusBar, { message: this.state.error || this.state.notice, kind: this.state.error ? 'error' : this.state.noticeKind, onClose: this.clearFlash }),
                    content),
                React.createElement("footer", { className: "app-footer" },
                    React.createElement("span", null,
                        "\u00A9 \u062D\u0627\u0636\u0631\u06CC\u0646\u0648 ",
                        new Date().getFullYear().toLocaleString('fa-IR'),
                        " \u00B7 \u0647\u0645\u0647\u0654 \u062D\u0642\u0648\u0642 \u0645\u062D\u0641\u0648\u0638 \u0627\u0633\u062A."),
                    React.createElement("span", null,
                        React.createElement(Icon, { name: "shield", size: 14 }),
                        " \u062F\u0627\u062F\u0647\u200C\u0647\u0627 \u0641\u0642\u0637 \u0628\u0631\u0627\u06CC \u0645\u062F\u06CC\u0631\u06CC\u062A \u062D\u0636\u0648\u0631 \u0648 \u063A\u06CC\u0627\u0628 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F."))));
    }
    renderStudent() {
        const name = this.state.student?.first_name || this.state.telegramName || 'دانشجو';
        const liveClasses = this.state.classes.filter(c => c.session_active);
        const attended = this.state.classes.filter(c => ['present', 'late', 'excused_absence'].includes(c.status)).length;
        const activeTab = this.state.page;
        const startAttendance = React.createElement(Button, { onClick: () => this.setState({ selectedSessionId: -1 }) },
            React.createElement(Icon, { name: "camera" }),
            " \u062B\u0628\u062A \u062D\u0636\u0648\u0631 \u062C\u062F\u06CC\u062F");
        if (activeTab === 'کلاس‌های من')
            return React.createElement("div", { className: "jsx-fragment" },
                React.createElement(SectionTitle, { title: "\u06A9\u0644\u0627\u0633\u200C\u0647\u0627\u06CC \u0645\u0646", subtitle: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627 \u0648 \u0648\u0636\u0639\u06CC\u062A \u062B\u0628\u062A \u062D\u0636\u0648\u0631 \u062F\u0631\u0633\u200C\u0647\u0627\u06CC\u06CC \u06A9\u0647 \u0639\u0636\u0648 \u0622\u0646\u200C\u0647\u0627 \u0647\u0633\u062A\u06CC.", action: startAttendance }),
                this.state.classes.length === 0 ? React.createElement(EmptyState, { icon: "book", title: "\u0647\u0646\u0648\u0632 \u06A9\u0644\u0627\u0633\u06CC \u0646\u062F\u0627\u0631\u06CC", description: "\u0648\u0642\u062A\u06CC \u0627\u0633\u062A\u0627\u062F \u062A\u0648 \u0631\u0627 \u0628\u0647 \u062F\u0641\u062A\u0631 \u062F\u0631\u0633 \u0627\u0636\u0627\u0641\u0647 \u06A9\u0646\u062F\u060C \u06A9\u0644\u0627\u0633\u200C\u0647\u0627 \u0627\u06CC\u0646\u062C\u0627 \u0646\u0645\u0627\u06CC\u0634 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F." }) : React.createElement("div", { className: "class-grid" }, this.state.classes.map((c, i) => React.createElement(StudentClassCard, { key: `${c.course_id}-${c.session_id}-${i}`, item: c, onJoin: () => this.setState({ selectedSessionId: -1 }) }))));
        if (activeTab === 'پیام‌ها')
            return this.renderMessages();
        if (activeTab === 'حساب کاربری')
            return React.createElement("div", { className: "jsx-fragment" },
                React.createElement(SectionTitle, { title: "\u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC", subtitle: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0648 \u0648\u0636\u0639\u06CC\u062A \u0627\u0645\u0646\u06CC\u062A \u062D\u0633\u0627\u0628 \u062A\u0644\u06AF\u0631\u0627\u0645." }),
                React.createElement("div", { className: "profile-page-card" },
                    React.createElement("div", { className: "profile-large-avatar" }, initials(`${this.state.student?.first_name} ${this.state.student?.last_name}`)),
                    React.createElement("div", { className: "profile-large-info" },
                        React.createElement("h3", null,
                            this.state.student?.first_name,
                            " ",
                            this.state.student?.last_name),
                        React.createElement("p", null,
                            "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC: ",
                            React.createElement("b", { dir: "ltr" }, this.state.student?.student_number)),
                        React.createElement(Badge, { value: this.state.needsFaceRefresh ? 'needs_revision' : 'approved' })),
                    React.createElement("div", { className: "profile-information" },
                        React.createElement("div", null,
                            React.createElement("span", null, "\u0646\u0648\u0639 \u0648\u0631\u0648\u062F"),
                            React.createElement("b", null, "Telegram Mini App")),
                        React.createElement("div", null,
                            React.createElement("span", null, "\u0648\u0636\u0639\u06CC\u062A \u0686\u0647\u0631\u0647"),
                            React.createElement("b", null, this.state.needsFaceRefresh ? 'نیازمند ثبت مجدد' : 'ثبت‌شده')),
                        React.createElement("div", null,
                            React.createElement("span", null, "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0645\u0631\u062A\u0628\u0637"),
                            React.createElement("b", null, formatNumber(new Set(this.state.classes.map(c => c.course_id)).size)))),
                    this.state.needsFaceRefresh && React.createElement(Button, { onClick: () => this.setPage('تکمیل چهره') },
                        React.createElement(Icon, { name: "camera" }),
                        " \u062B\u0628\u062A \u0645\u062C\u062F\u062F \u0686\u0647\u0631\u0647")),
                React.createElement("div", { className: "privacy-note wide" },
                    React.createElement("span", null,
                        React.createElement(Icon, { name: "shield", size: 22 })),
                    React.createElement("div", null,
                        React.createElement("b", null, "\u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0686\u0647\u0631\u0647"),
                        React.createElement("p", null, "\u062A\u0635\u0648\u06CC\u0631 \u062E\u0627\u0645 \u0645\u0631\u062C\u0639 \u062F\u0627\u062E\u0644 \u0645\u0631\u0648\u0631\u06AF\u0631 \u067E\u0631\u062F\u0627\u0632\u0634 \u0645\u06CC\u200C\u0634\u0648\u062F. \u0628\u0631\u062F\u0627\u0631 \u0648\u06CC\u0698\u06AF\u06CC \u0686\u0647\u0631\u0647 \u0628\u0631\u0627\u06CC \u062A\u0637\u0628\u06CC\u0642 \u062F\u0631 \u0633\u0627\u0645\u0627\u0646\u0647 \u0646\u06AF\u0647\u200C\u062F\u0627\u0631\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F. \u062F\u0631 \u0635\u0648\u0631\u062A \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u062D\u0630\u0641 \u062D\u0633\u0627\u0628\u060C \u0628\u0627 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0633\u0627\u0645\u0627\u0646\u0647 \u0647\u0645\u0627\u0647\u0646\u06AF \u06A9\u0646."))));
        if (activeTab === 'تکمیل چهره')
            return this.renderRegistration();
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement("div", { className: "welcome-banner student-welcome" },
                React.createElement("div", { className: "welcome-content" },
                    React.createElement("span", { className: "eyebrow" }, "\u062F\u0627\u0634\u0628\u0648\u0631\u062F \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC"),
                    React.createElement("h1", null,
                        "\u0633\u0644\u0627\u0645 ",
                        name,
                        "\u060C ",
                        React.createElement("span", null, "\u062E\u0648\u0634 \u0627\u0648\u0645\u062F\u06CC!"),
                        " ",
                        React.createElement("span", { className: "wave" }, "\u2726")),
                    React.createElement("p", null, "\u0627\u0645\u0631\u0648\u0632 \u0631\u0648 \u0628\u0627 \u062E\u06CC\u0627\u0644 \u0631\u0627\u062D\u062A \u0634\u0631\u0648\u0639 \u06A9\u0646\u061B \u0648\u0636\u0639\u06CC\u062A \u06A9\u0644\u0627\u0633\u200C\u0647\u0627 \u0648 \u062D\u0636\u0648\u0631\u062A \u0647\u0645\u06CC\u0634\u0647 \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u062A\u0648\u0633\u062A."),
                    React.createElement("div", { className: "welcome-actions" },
                        React.createElement(Button, { onClick: () => this.setState({ selectedSessionId: -1 }) },
                            React.createElement(Icon, { name: "camera" }),
                            " \u062B\u0628\u062A \u062D\u0636\u0648\u0631 \u062F\u0631 \u06A9\u0644\u0627\u0633"),
                        React.createElement("button", { className: "subtle-action", onClick: () => this.setPage('کلاس‌های من') },
                            "\u0645\u0634\u0627\u0647\u062F\u0647\u0654 \u06A9\u0644\u0627\u0633\u200C\u0647\u0627 ",
                            React.createElement(Icon, { name: "arrow", size: 16 })))),
                React.createElement("div", { className: "welcome-art student-art" },
                    React.createElement("div", { className: "art-orbit art-orbit-one" }),
                    React.createElement("div", { className: "art-orbit art-orbit-two" }),
                    React.createElement("div", { className: "art-calendar" },
                        React.createElement("div", { className: "calendar-head" },
                            React.createElement("i", null),
                            React.createElement("i", null),
                            React.createElement("i", null)),
                        React.createElement("div", { className: "calendar-label" }, "\u062D\u0636\u0648\u0631 \u0627\u0645\u0631\u0648\u0632"),
                        React.createElement("div", { className: "calendar-date" }, new Date().getDate().toLocaleString('fa-IR')),
                        React.createElement("div", { className: "calendar-check" },
                            React.createElement(Icon, { name: "check", size: 16 }),
                            " \u0622\u0645\u0627\u062F\u0647\u200C\u0627\u06CC\u061F")),
                    React.createElement("span", { className: "art-float float-check" },
                        React.createElement(Icon, { name: "checkCircle", size: 20 })),
                    React.createElement("span", { className: "art-float float-star" },
                        React.createElement(Icon, { name: "spark", size: 20 })))),
            React.createElement("div", { className: "stat-grid three" },
                React.createElement(StatCard, { title: "\u06A9\u0644\u0627\u0633\u200C\u0647\u0627\u06CC \u0641\u0639\u0627\u0644", value: formatNumber(liveClasses.length), note: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u062F\u0631 \u062C\u0631\u06CC\u0627\u0646", icon: "calendar", tone: "blue" }),
                React.createElement(StatCard, { title: "\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0645\u0646", value: formatNumber(new Set(this.state.classes.map(c => c.course_id)).size), note: "\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0645\u0631\u062A\u0628\u0637 \u0628\u0627 \u062D\u0633\u0627\u0628", icon: "book", tone: "violet" }),
                React.createElement(StatCard, { title: "\u0633\u0648\u0627\u0628\u0642 \u062B\u0628\u062A\u200C\u0634\u062F\u0647", value: formatNumber(attended), note: "\u062D\u0636\u0648\u0631\u060C \u062A\u0623\u062E\u06CC\u0631 \u06CC\u0627 \u063A\u06CC\u0628\u062A \u0645\u0648\u062C\u0647", icon: "checkCircle", tone: "green" })),
            React.createElement("div", { className: "dashboard-grid student-dashboard-grid" },
                React.createElement("section", { className: "panel" },
                    React.createElement(SectionTitle, { title: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u0641\u0639\u0627\u0644", subtitle: "\u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639\u060C \u06A9\u062F \u062C\u0644\u0633\u0647 \u0631\u0627 \u0627\u0632 \u0627\u0633\u062A\u0627\u062F \u0628\u06AF\u06CC\u0631.", action: React.createElement("button", { className: "text-link", onClick: () => this.setPage('کلاس‌های من') },
                            "\u0647\u0645\u0647 \u06A9\u0644\u0627\u0633\u200C\u0647\u0627 ",
                            React.createElement(Icon, { name: "arrow", size: 15 })) }),
                    liveClasses.length === 0 ? React.createElement(EmptyState, { icon: "calendar", title: "\u062C\u0644\u0633\u0647\u0654 \u0641\u0639\u0627\u0644\u06CC \u062F\u06CC\u062F\u0647 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F", description: "\u0627\u06AF\u0631 \u0627\u0633\u062A\u0627\u062F \u062C\u0644\u0633\u0647\u200C\u0627\u06CC \u0628\u0627\u0632 \u06A9\u0646\u062F \u0648 \u0646\u0627\u0645 \u062A\u0648 \u062F\u0631 \u062F\u0641\u062A\u0631 \u062F\u0631\u0633 \u0628\u0627\u0634\u062F\u060C \u0627\u0632 \u0627\u06CC\u0646\u062C\u0627 \u0648\u0627\u0631\u062F \u0645\u06CC\u200C\u0634\u0648\u06CC.", action: React.createElement(Button, { kind: "secondary", onClick: () => this.setState({ selectedSessionId: -1 }) }, "\u0648\u0627\u0631\u062F\u06A9\u0631\u062F\u0646 \u06A9\u062F \u062C\u0644\u0633\u0647") }) : React.createElement("div", { className: "compact-class-list" }, liveClasses.slice(0, 4).map((c, i) => React.createElement(StudentClassRow, { key: `${c.course_id}-${c.session_id}-${i}`, item: c, onJoin: () => this.setState({ selectedSessionId: -1 }) })))),
                React.createElement("section", { className: "panel messages-preview" },
                    React.createElement(SectionTitle, { title: "\u0622\u062E\u0631\u06CC\u0646 \u067E\u06CC\u0627\u0645\u200C\u0647\u0627", subtitle: "\u0627\u0637\u0644\u0627\u0639\u06CC\u0647\u200C\u0647\u0627 \u0648 \u0648\u0636\u0639\u06CC\u062A \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627", action: React.createElement("button", { className: "text-link", onClick: () => this.setPage('پیام‌ها') },
                            "\u0645\u0634\u0627\u0647\u062F\u0647 \u0647\u0645\u0647 ",
                            React.createElement(Icon, { name: "arrow", size: 15 })) }),
                    this.state.messages.length === 0 ? React.createElement(EmptyState, { icon: "message", title: "\u067E\u06CC\u0627\u0645\u06CC \u0646\u062F\u0627\u0631\u06CC", description: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627 \u0648 \u0627\u0637\u0644\u0627\u0639\u06CC\u0647\u200C\u0647\u0627\u06CC \u062F\u0631\u0633 \u0627\u06CC\u0646\u062C\u0627 \u0642\u0631\u0627\u0631 \u0645\u06CC\u200C\u06AF\u06CC\u0631\u0646\u062F." }) : React.createElement("div", { className: "preview-list" }, this.state.messages.slice(0, 3).map(m => React.createElement("div", { className: "preview-message", key: `${m.source}-${m.id}` },
                        React.createElement("span", { className: 'preview-message-icon ' + (m.kind === 'excuse_result' ? 'green' : 'blue') },
                            React.createElement(Icon, { name: m.kind === 'absence_excuse_prompt' ? 'alert' : 'message', size: 18 })),
                        React.createElement("div", null,
                            React.createElement("b", null, m.kind === 'absence_excuse_prompt' ? 'درخواست غیبت موجه' : m.kind === 'excuse_result' ? 'نتیجه درخواست' : 'پیام سامانه'),
                            React.createElement("p", null, m.body),
                            React.createElement("small", null, new Date(m.created_at * 1000).toLocaleDateString('fa-IR')))))))),
            this.state.needsFaceRefresh && React.createElement("div", { className: "warning-panel" },
                React.createElement(Icon, { name: "alert" }),
                React.createElement("div", null,
                    React.createElement("b", null, "\u062B\u0628\u062A \u0686\u0647\u0631\u0647 \u0646\u06CC\u0627\u0632 \u0628\u0647 \u0628\u0647\u200C\u0631\u0648\u0632\u0631\u0633\u0627\u0646\u06CC \u062F\u0627\u0631\u062F"),
                    React.createElement("p", null, "\u0646\u0633\u062E\u0647\u0654 \u0645\u062F\u0644 \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u0631\u062F\u0647 \u0627\u0633\u062A. \u067E\u06CC\u0634 \u0627\u0632 \u062B\u0628\u062A \u062D\u0636\u0648\u0631\u060C \u06F3 \u062A\u0627 \u06F5 \u0646\u0645\u0648\u0646\u0647\u0654 \u062C\u062F\u06CC\u062F \u0627\u0632 \u0686\u0647\u0631\u0647 \u062B\u0628\u062A \u06A9\u0646.")),
                React.createElement(Button, { kind: "secondary", onClick: () => this.setPage('تکمیل چهره') }, "\u062B\u0628\u062A \u0645\u062C\u062F\u062F")));
    }
    renderMessages() {
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement(SectionTitle, { title: "\u067E\u06CC\u0627\u0645\u200C\u0647\u0627 \u0648 \u0627\u0639\u0644\u0627\u0646\u200C\u0647\u0627", subtitle: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u0645\u0631\u0628\u0648\u0637 \u0628\u0647 \u062D\u0636\u0648\u0631\u060C \u067E\u06CC\u0627\u0645 \u0627\u0633\u062A\u0627\u062F \u0648 \u0646\u062A\u06CC\u062C\u0647\u0654 \u0628\u0631\u0631\u0633\u06CC\u200C\u0647\u0627.", action: React.createElement(Button, { kind: "secondary", onClick: () => this.refreshMessages(), disabled: this.state.refreshMessagesBusy },
                    React.createElement(Icon, { name: "refresh" }),
                    " \u0628\u0647\u200C\u0631\u0648\u0632\u0631\u0633\u0627\u0646\u06CC") }),
            this.state.messages.length === 0 ? React.createElement(EmptyState, { icon: "message", title: "\u0635\u0646\u062F\u0648\u0642 \u067E\u06CC\u0627\u0645 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A", description: "\u0627\u0639\u0644\u0627\u0646\u200C\u0647\u0627 \u0648 \u067E\u0627\u0633\u062E \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u063A\u06CC\u0628\u062A \u0645\u0648\u062C\u0647 \u062F\u0631 \u0647\u0645\u06CC\u0646 \u0635\u0641\u062D\u0647 \u0646\u0645\u0627\u06CC\u0634 \u062F\u0627\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F." }) : React.createElement("div", { className: "message-list" }, this.state.messages.map((m) => React.createElement("article", { className: "message-card", key: `${m.source}-${m.id}` },
                React.createElement("div", { className: 'message-type-icon ' + (m.kind === 'absence_excuse_prompt' ? 'amber' : m.kind === 'excuse_result' ? 'green' : 'blue') },
                    React.createElement(Icon, { name: m.kind === 'absence_excuse_prompt' ? 'alert' : m.kind === 'excuse_result' ? 'checkCircle' : 'message', size: 20 })),
                React.createElement("div", { className: "message-content" },
                    React.createElement("div", { className: "message-card-top" },
                        React.createElement("div", null,
                            React.createElement("b", null, m.kind === 'absence_excuse_prompt' ? 'درخواست توضیح غیبت' : m.kind === 'excuse_result' ? 'نتیجهٔ درخواست غیبت' : m.kind === 'excuse_submitted' ? 'درخواست ثبت شد' : m.source === 'teacher' ? 'پیام استاد' : 'اعلان حاضرینو'),
                            React.createElement("small", null, new Date(m.created_at * 1000).toLocaleString('fa-IR'))),
                        m.excuse_request && React.createElement(Badge, { value: m.excuse_request.status })),
                    React.createElement("p", null, m.body),
                    m.kind === 'absence_excuse_prompt' && m.session_id && React.createElement("div", { className: "excuse-inline" }, m.excuse_request ? React.createElement("div", { className: "excuse-current" },
                        React.createElement(Badge, { value: m.excuse_request.status }),
                        React.createElement("p", null,
                            React.createElement("b", null, "\u062F\u0644\u06CC\u0644 \u062B\u0628\u062A\u200C\u0634\u062F\u0647:"),
                            " ",
                            m.excuse_request.reason)) : React.createElement("form", { onSubmit: (e) => this.submitStudentExcuse(m.session_id, e), className: "excuse-form" },
                        React.createElement(Field, { label: "\u062F\u0644\u06CC\u0644 \u063A\u06CC\u0628\u062A" },
                            React.createElement("textarea", { name: "reason", rows: 3, minLength: 10, maxLength: 3000, required: true, placeholder: "\u062F\u0644\u06CC\u0644 \u063A\u06CC\u0628\u062A \u0631\u0627 \u0628\u0627 \u0628\u06CC\u0627\u0646 \u062E\u0648\u062F\u062A \u0628\u0646\u0648\u06CC\u0633 (\u062D\u062F\u0627\u0642\u0644 \u06F1\u06F0 \u0646\u0648\u06CC\u0633\u0647)\u2026" })),
                        React.createElement(Button, { type: "submit" },
                            React.createElement(Icon, { name: "send", size: 16 }),
                            " \u0627\u0631\u0633\u0627\u0644 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u063A\u06CC\u0628\u062A \u0645\u0648\u062C\u0647"))))))));
    }
    renderTeacher() {
        if (this.state.page === 'درس‌ها')
            return this.renderCourses();
        if (this.state.page === 'جلسه‌ها')
            return this.renderSessions();
        if (this.state.page === 'پیام‌رسانی')
            return this.renderTeacherMessaging();
        const active = this.state.sessions.filter(isLive).length;
        const totalPresent = this.state.sessions.reduce((n, s) => n + (s.present_count || 0), 0);
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement("div", { className: "welcome-banner teacher-welcome" },
                React.createElement("div", { className: "welcome-content" },
                    React.createElement("span", { className: "eyebrow" }, "\u067E\u0646\u0644 \u0622\u0645\u0648\u0632\u0634\u06CC"),
                    React.createElement("h1", null,
                        "\u0633\u0644\u0627\u0645 \u0627\u0633\u062A\u0627\u062F ",
                        this.state.actorName,
                        "\u060C ",
                        React.createElement("span", null, "\u0648\u0642\u062A \u0628\u062E\u06CC\u0631!")),
                    React.createElement("p", null, "\u0645\u062F\u06CC\u0631\u06CC\u062A \u06A9\u0644\u0627\u0633\u200C\u0647\u0627 \u0648 \u062D\u0636\u0648\u0631 \u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627\u060C \u0647\u0645\u0647 \u062F\u0631 \u06CC\u06A9 \u0646\u06AF\u0627\u0647."),
                    React.createElement("div", { className: "welcome-actions" },
                        React.createElement(Button, { onClick: () => { this.setPage('جلسه‌ها'); this.setState({ showSessionForm: true }); } },
                            React.createElement(Icon, { name: "plus" }),
                            " \u0633\u0627\u062E\u062A \u062C\u0644\u0633\u0647\u0654 \u062C\u062F\u06CC\u062F"),
                        React.createElement("button", { className: "subtle-action", onClick: () => this.setPage('درس‌ها') },
                            "\u0645\u062F\u06CC\u0631\u06CC\u062A \u062F\u0631\u0633\u200C\u0647\u0627 ",
                            React.createElement(Icon, { name: "arrow", size: 16 })))),
                React.createElement("div", { className: "welcome-art teacher-art" },
                    React.createElement("div", { className: "teacher-art-orbit" }),
                    React.createElement("div", { className: "teacher-board" },
                        React.createElement("div", { className: "board-top" },
                            React.createElement("i", null),
                            React.createElement("i", null),
                            React.createElement("i", null)),
                        React.createElement("div", { className: "board-line line-lg" }),
                        React.createElement("div", { className: "board-line line-sm" }),
                        React.createElement("div", { className: "board-line line-md" }),
                        React.createElement("div", { className: "board-check" },
                            React.createElement(Icon, { name: "check", size: 20 }))),
                    React.createElement("span", { className: "art-float teacher-float-one" },
                        React.createElement(Icon, { name: "users", size: 19 })),
                    React.createElement("span", { className: "art-float teacher-float-two" },
                        React.createElement(Icon, { name: "calendar", size: 19 })))),
            React.createElement("div", { className: "stat-grid four" },
                React.createElement(StatCard, { title: "\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0645\u0646", value: formatNumber(this.state.courses.length), note: "\u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0627\u06CC\u062C\u0627\u062F\u0634\u062F\u0647", icon: "book", tone: "blue" }),
                React.createElement(StatCard, { title: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u0641\u0639\u0627\u0644", value: formatNumber(active), note: "\u062F\u0631 \u062D\u0627\u0644 \u062B\u0628\u062A \u062D\u0636\u0648\u0631", icon: "calendar", tone: "green" }),
                React.createElement(StatCard, { title: "\u062B\u0628\u062A\u200C\u0647\u0627\u06CC \u062D\u0636\u0648\u0631", value: formatNumber(totalPresent), note: "\u0645\u062C\u0645\u0648\u0639 \u062D\u0636\u0648\u0631 \u0648 \u062A\u0623\u062E\u06CC\u0631 \u062F\u0631 \u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u0627\u062E\u06CC\u0631", icon: "users", tone: "violet" }),
                React.createElement(StatCard, { title: "\u06A9\u0644 \u062C\u0644\u0633\u0627\u062A", value: formatNumber(this.state.sessions.length), note: "\u0622\u062E\u0631\u06CC\u0646 \u06F3\u06F0 \u062C\u0644\u0633\u0647", icon: "chart", tone: "amber" })),
            React.createElement("div", { className: "dashboard-grid teacher-dashboard-grid" },
                React.createElement("section", { className: "panel" },
                    React.createElement(SectionTitle, { title: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u0627\u062E\u06CC\u0631", subtitle: "\u0628\u0631\u0627\u06CC \u062F\u06CC\u062F\u0646 \u0641\u0647\u0631\u0633\u062A \u0648 \u0645\u062F\u06CC\u0631\u06CC\u062A \u062D\u0636\u0648\u0631\u060C \u062C\u0644\u0633\u0647 \u0631\u0627 \u0628\u0627\u0632 \u06A9\u0646.", action: React.createElement("button", { className: "text-link", onClick: () => this.setPage('جلسه‌ها') },
                            "\u0647\u0645\u0647 \u062C\u0644\u0633\u0647\u200C\u0647\u0627 ",
                            React.createElement(Icon, { name: "arrow", size: 15 })) }),
                    this.state.sessions.length === 0 ? React.createElement(EmptyState, { icon: "calendar", title: "\u0647\u0646\u0648\u0632 \u062C\u0644\u0633\u0647\u200C\u0627\u06CC \u0646\u0633\u0627\u062E\u062A\u06CC", description: "\u0627\u0632 \u062F\u06A9\u0645\u0647\u0654 \u0633\u0627\u062E\u062A \u062C\u0644\u0633\u0647 \u0634\u0631\u0648\u0639 \u06A9\u0646\u061B \u06A9\u062F \u062D\u0636\u0648\u0631 \u0628\u0647 \u0635\u0648\u0631\u062A \u062E\u0648\u062F\u06A9\u0627\u0631 \u0633\u0627\u062E\u062A\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F.", action: React.createElement(Button, { onClick: () => { this.setPage('جلسه‌ها'); this.setState({ showSessionForm: true }); } },
                            React.createElement(Icon, { name: "plus" }),
                            " \u0633\u0627\u062E\u062A \u062C\u0644\u0633\u0647") }) : React.createElement("div", { className: "compact-class-list" }, this.state.sessions.slice(0, 5).map(s => React.createElement("div", { className: "session-row", key: s.id },
                        React.createElement("div", { className: "course-avatar indigo" },
                            React.createElement(Icon, { name: "calendar", size: 19 })),
                        React.createElement("div", { className: "session-row-main" },
                            React.createElement("b", null, s.course_name),
                            React.createElement("small", null,
                                s.start,
                                " \u00B7 ",
                                s.active ? 'در جریان' : 'پایان‌یافته')),
                        React.createElement("div", { className: "session-row-side" },
                            React.createElement(Badge, { value: s.active ? 'approved' : 'not_marked' }),
                            React.createElement("b", null,
                                formatNumber(s.present_count),
                                " \u0646\u0641\u0631")),
                        React.createElement(Button, { size: "small", kind: "ghost", onClick: () => this.openSession(s.id) },
                            React.createElement(Icon, { name: "chevron" })))))),
                React.createElement("section", { className: "panel quick-panel" },
                    React.createElement(SectionTitle, { title: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0633\u0631\u06CC\u0639", subtitle: "\u06A9\u0627\u0631\u0647\u0627\u06CC \u067E\u0631\u06A9\u0627\u0631\u0628\u0631\u062F \u0631\u0648\u0632\u0627\u0646\u0647" }),
                    React.createElement("button", { className: "quick-action", onClick: () => { this.setPage('درس‌ها'); this.setState({ showCourseForm: true }); } },
                        React.createElement("span", { className: "quick-icon blue" },
                            React.createElement(Icon, { name: "book" })),
                        React.createElement("span", null,
                            React.createElement("b", null, "\u0633\u0627\u062E\u062A \u062F\u0631\u0633 \u062C\u062F\u06CC\u062F"),
                            React.createElement("small", null, "\u062A\u0639\u0631\u06CC\u0641 \u06A9\u0644\u0627\u0633 \u0648 \u062F\u0641\u062A\u0631 \u062F\u0627\u0646\u0634\u062C\u0648")),
                        React.createElement(Icon, { name: "chevron" })),
                    React.createElement("button", { className: "quick-action", onClick: () => { this.setPage('جلسه‌ها'); this.setState({ showSessionForm: true }); } },
                        React.createElement("span", { className: "quick-icon green" },
                            React.createElement(Icon, { name: "calendar" })),
                        React.createElement("span", null,
                            React.createElement("b", null, "\u0634\u0631\u0648\u0639 \u062D\u0636\u0648\u0631 \u0648 \u063A\u06CC\u0627\u0628"),
                            React.createElement("small", null, "\u0633\u0627\u062E\u062A \u06A9\u062F \u062C\u0644\u0633\u0647 \u0648 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631")),
                        React.createElement(Icon, { name: "chevron" })),
                    React.createElement("button", { className: "quick-action", onClick: () => this.setPage('پیام‌رسانی') },
                        React.createElement("span", { className: "quick-icon violet" },
                            React.createElement(Icon, { name: "send" })),
                        React.createElement("span", null,
                            React.createElement("b", null, "\u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645 \u0628\u0647 \u06A9\u0644\u0627\u0633"),
                            React.createElement("small", null, "\u0627\u0637\u0644\u0627\u0639\u200C\u0631\u0633\u0627\u0646\u06CC \u0628\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627")),
                        React.createElement(Icon, { name: "chevron" })))),
            this.state.selectedSessionId !== null && this.renderSessionDetail());
    }
    renderCourses() {
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement(SectionTitle, { title: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u062F\u0631\u0633\u200C\u0647\u0627", subtitle: "\u0628\u0631\u0627\u06CC \u0647\u0631 \u062F\u0631\u0633 \u062F\u0641\u062A\u0631 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646\u060C \u06A9\u0627\u0646\u0627\u0644 \u06AF\u0632\u0627\u0631\u0634 \u0648 \u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627\u06CC \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u0631\u0627 \u062A\u0646\u0638\u06CC\u0645 \u06A9\u0646.", action: React.createElement(Button, { onClick: () => this.setState({ showCourseForm: !this.state.showCourseForm }) },
                    React.createElement(Icon, { name: "plus" }),
                    " \u0627\u06CC\u062C\u0627\u062F \u062F\u0631\u0633") }),
            this.state.showCourseForm && React.createElement("form", { className: "panel form-panel", onSubmit: (e) => this.createCourse(e) },
                React.createElement("div", { className: "panel-heading" },
                    React.createElement("h3", null, "\u062F\u0631\u0633 \u062C\u062F\u06CC\u062F"),
                    React.createElement("button", { type: "button", className: "icon-button", onClick: () => this.setState({ showCourseForm: false }) },
                        React.createElement(Icon, { name: "close" }))),
                React.createElement("div", { className: "form-grid two" },
                    React.createElement(Field, { label: "\u0646\u0627\u0645 \u062F\u0631\u0633" },
                        React.createElement("input", { name: "name", required: true, maxLength: 120, placeholder: "\u0645\u062B\u0644\u0627\u064B \u0633\u0627\u062E\u062A\u0645\u0627\u0646 \u062F\u0627\u062F\u0647" })),
                    React.createElement(Field, { label: "\u06A9\u062F \u062F\u0631\u0633" },
                        React.createElement("input", { name: "course_code", required: true, maxLength: 30, placeholder: "\u0645\u062B\u0644\u0627\u064B CE-204", dir: "ltr" }))),
                React.createElement("div", { className: "form-actions" },
                    React.createElement(Button, { type: "submit", disabled: this.state.busy },
                        this.state.busy ? React.createElement("span", { className: "spinner" }) : null,
                        "\u0630\u062E\u06CC\u0631\u0647 \u062F\u0631\u0633"),
                    React.createElement(Button, { kind: "ghost", onClick: () => this.setState({ showCourseForm: false }) }, "\u0627\u0646\u0635\u0631\u0627\u0641"))),
            this.state.courses.length === 0 && !this.state.showCourseForm ? React.createElement(EmptyState, { icon: "book", title: "\u062F\u0631\u0633 \u062B\u0628\u062A \u0646\u0634\u062F\u0647", description: "\u0627\u0648\u0644\u06CC\u0646 \u062F\u0631\u0633 \u0631\u0627 \u0628\u0633\u0627\u0632 \u0648 \u0628\u0639\u062F \u062F\u0641\u062A\u0631 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646 \u0648 \u06A9\u0627\u0646\u0627\u0644 \u06AF\u0632\u0627\u0631\u0634 \u0631\u0627 \u0645\u062A\u0635\u0644 \u06A9\u0646.", action: React.createElement(Button, { onClick: () => this.setState({ showCourseForm: true }) },
                    React.createElement(Icon, { name: "plus" }),
                    " \u0627\u06CC\u062C\u0627\u062F \u0627\u0648\u0644\u06CC\u0646 \u062F\u0631\u0633") }) : React.createElement("div", { className: "course-grid" }, this.state.courses.map((c, i) => React.createElement("article", { className: "course-card", key: c.id },
                React.createElement("div", { className: 'course-card-cover cover-' + (i % 4) },
                    React.createElement("span", { className: "course-card-code" }, c.course_code),
                    React.createElement("div", { className: "cover-watermark" },
                        React.createElement(Icon, { name: "book", size: 55 })),
                    React.createElement("span", { className: "course-cover-emoji" }, ['✦', '◈', '⌘', '✧'][i % 4])),
                React.createElement("div", { className: "course-card-body" },
                    React.createElement("div", { className: "course-card-title" },
                        React.createElement("span", { className: "course-avatar indigo" }, c.name.slice(0, 1)),
                        React.createElement("div", null,
                            React.createElement("h3", null, c.name),
                            React.createElement("small", null,
                                "\u06A9\u062F \u062F\u0631\u0633 ",
                                React.createElement("b", { dir: "ltr" }, c.course_code)))),
                    React.createElement("div", { className: "course-card-meta" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "calendar", size: 15 }),
                            formatNumber(this.state.sessions.filter(s => s.course_name === c.name).length),
                            " \u062C\u0644\u0633\u0647"),
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "users", size: 15 }),
                            "\u062F\u0631\u0633 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC")),
                    React.createElement("div", { className: "course-card-actions" },
                        React.createElement(Button, { kind: "secondary", size: "small", onClick: () => this.loadCourseTools(c.id) },
                            React.createElement(Icon, { name: "settings" }),
                            " \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u0633"),
                        React.createElement(Button, { size: "small", kind: "ghost", onClick: () => { this.setPage('جلسه‌ها'); this.setState({ selectedCourseId: c.id, showSessionForm: true }); } },
                            React.createElement(Icon, { name: "plus" }),
                            " \u062C\u0644\u0633\u0647 \u062C\u062F\u06CC\u062F")))))),
            this.state.courseSettingsOpen && this.renderCourseTools());
    }
    renderCourseTools() {
        const course = this.state.courses.find(c => c.id === this.state.selectedCourseId);
        return React.createElement("section", { className: "panel course-tools", id: "course-tools" },
            React.createElement("div", { className: "panel-heading" },
                React.createElement("div", null,
                    React.createElement("span", { className: "eyebrow" }, "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u0633"),
                    React.createElement("h3", null, course?.name || 'درس منتخب')),
                React.createElement("button", { className: "icon-button", onClick: () => this.setState({ courseSettingsOpen: false, selectedCourseId: null }) },
                    React.createElement(Icon, { name: "close" }))),
            React.createElement("div", { className: "settings-tabs" },
                React.createElement("button", { className: "active" },
                    React.createElement(Icon, { name: "users" }),
                    " \u062F\u0641\u062A\u0631 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646"),
                React.createElement("button", { onClick: () => document.getElementById('channel-settings')?.scrollIntoView({ behavior: 'smooth' }) },
                    React.createElement(Icon, { name: "send" }),
                    " \u06A9\u0627\u0646\u0627\u0644"),
                React.createElement("button", { onClick: () => document.getElementById('feature-settings')?.scrollIntoView({ behavior: 'smooth' }) },
                    React.createElement(Icon, { name: "spark" }),
                    " \u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627")),
            React.createElement("section", { className: "tool-section" },
                React.createElement(SectionTitle, { title: "\u062F\u0641\u062A\u0631 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646", subtitle: "\u0627\u0641\u0631\u0627\u062F \u0627\u06CC\u0646 \u0641\u0647\u0631\u0633\u062A \u062F\u0631 \u067E\u0627\u06CC\u0627\u0646 \u062C\u0644\u0633\u0647\u060C \u062F\u0631 \u0635\u0648\u0631\u062A \u0646\u062F\u0627\u0634\u062A\u0646 \u0631\u06A9\u0648\u0631\u062F \u062D\u0636\u0648\u0631\u060C \u063A\u0627\u06CC\u0628 \u0634\u0645\u0631\u062F\u0647 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.", action: React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.setState({ showRosterAdd: !this.state.showRosterAdd }) },
                        React.createElement(Icon, { name: "plus" }),
                        " \u0627\u0641\u0632\u0648\u062F\u0646 \u062F\u0627\u0646\u0634\u062C\u0648") }),
                this.state.showRosterAdd && React.createElement("form", { className: "mini-form", onSubmit: (e) => this.addRoster(e) },
                    React.createElement(Field, { label: "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC" },
                        React.createElement("input", { name: "student_number", required: true, minLength: 3, maxLength: 20, inputMode: "numeric" })),
                    React.createElement(Field, { label: "\u0646\u0627\u0645" },
                        React.createElement("input", { name: "first_name", required: true })),
                    React.createElement(Field, { label: "\u0646\u0627\u0645 \u062E\u0627\u0646\u0648\u0627\u062F\u06AF\u06CC" },
                        React.createElement("input", { name: "last_name", required: true })),
                    React.createElement(Field, { label: "\u0634\u0646\u0627\u0633\u0647 \u062A\u0644\u06AF\u0631\u0627\u0645 (\u0627\u062E\u062A\u06CC\u0627\u0631\u06CC)" },
                        React.createElement("input", { name: "telegram_id", inputMode: "numeric", dir: "ltr" })),
                    React.createElement(Button, { type: "submit", size: "small", disabled: this.state.busy }, "\u062B\u0628\u062A \u062F\u0631 \u062F\u0641\u062A\u0631")),
                this.state.roster.length === 0 ? React.createElement(EmptyState, { icon: "users", title: "\u062F\u0641\u062A\u0631 \u062F\u0631\u0633 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A", description: "\u062F\u0627\u0646\u0634\u062C\u0648 \u0631\u0627 \u0628\u0627 \u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u0628\u0647 \u0627\u06CC\u0646 \u062F\u0631\u0633 \u0627\u0636\u0627\u0641\u0647 \u06A9\u0646." }) : React.createElement("div", { className: "table-wrap" },
                    React.createElement("table", { className: "data-table" },
                        React.createElement("thead", null,
                            React.createElement("tr", null,
                                React.createElement("th", null, "\u062F\u0627\u0646\u0634\u062C\u0648"),
                                React.createElement("th", null, "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC"),
                                React.createElement("th", null, "\u0634\u0646\u0627\u0633\u0647 \u062A\u0644\u06AF\u0631\u0627\u0645"))),
                        React.createElement("tbody", null, this.state.roster.map((r) => React.createElement("tr", { key: r.id || r.student_number },
                            React.createElement("td", null,
                                React.createElement("div", { className: "person-cell" },
                                    React.createElement("span", { className: "person-avatar" }, initials(`${r.first_name} ${r.last_name}`)),
                                    React.createElement("b", null,
                                        r.first_name,
                                        " ",
                                        r.last_name))),
                            React.createElement("td", { dir: "ltr" }, r.student_number),
                            React.createElement("td", { dir: "ltr" }, r.telegram_id || '—'))))))),
            React.createElement("section", { className: "tool-section", id: "channel-settings" },
                React.createElement(SectionTitle, { title: "\u06A9\u0627\u0646\u0627\u0644 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC \u062F\u0631\u0633", subtitle: "\u0631\u0628\u0627\u062A \u0628\u0627\u06CC\u062F \u0645\u062F\u06CC\u0631 \u06A9\u0627\u0646\u0627\u0644 \u0648 \u0645\u062C\u0627\u0632 \u0628\u0647 \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645 \u0648 \u0639\u06A9\u0633 \u0628\u0627\u0634\u062F." }),
                React.createElement("form", { className: "mini-form", onSubmit: (e) => this.saveChannel(e) },
                    React.createElement(Field, { label: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0646\u0627\u0644" },
                        React.createElement("input", { dir: "ltr", placeholder: "@my_channel \u06CC\u0627 -1001234567890", value: this.state.channelChat, onChange: (e) => this.setState({ channelChat: e.target.value }) })),
                    React.createElement(Field, { label: "\u0639\u0646\u0648\u0627\u0646 \u062F\u0644\u062E\u0648\u0627\u0647 (\u0627\u062E\u062A\u06CC\u0627\u0631\u06CC)" },
                        React.createElement("input", { value: this.state.channelTitle, onChange: (e) => this.setState({ channelTitle: e.target.value }), placeholder: "\u06AF\u0632\u0627\u0631\u0634 \u062F\u0631\u0633" })),
                    React.createElement(Button, { size: "small", type: "submit", disabled: this.state.busy }, "\u0630\u062E\u06CC\u0631\u0647 \u06A9\u0627\u0646\u0627\u0644")),
                React.createElement("form", { className: "mini-form message-compose", onSubmit: async (e) => { e.preventDefault(); if (!this.state.selectedCourseId)
                        return; try {
                        await api(`/teacher/courses/${this.state.selectedCourseId}/channel/message`, { method: 'POST', body: { body: this.state.courseMessage } });
                        this.setState({ courseMessage: '' });
                        this.flash('پیام به کانال ارسال شد.');
                    }
                    catch (err) {
                        this.setError(err);
                    } } },
                    React.createElement(Field, { label: "\u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645 \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u0628\u0647 \u06A9\u0627\u0646\u0627\u0644" },
                        React.createElement("textarea", { rows: 2, value: this.state.courseMessage, onChange: (e) => this.setState({ courseMessage: e.target.value }), required: true, minLength: 1, maxLength: 3500, placeholder: "\u0645\u062A\u0646 \u0627\u0637\u0644\u0627\u0639\u06CC\u0647\u2026" })),
                    React.createElement(Button, { kind: "secondary", size: "small", type: "submit", disabled: !this.state.channelChat },
                        React.createElement(Icon, { name: "send" }),
                        " \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645"))),
            React.createElement("section", { className: "tool-section", id: "feature-settings" },
                React.createElement(SectionTitle, { title: "\u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627\u06CC \u062F\u0631\u0633", subtitle: "\u0627\u06CC\u0646 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0628\u0631\u0627\u06CC \u0647\u0645\u0647\u0654 \u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u062C\u062F\u06CC\u062F \u0647\u0645\u06CC\u0646 \u062F\u0631\u0633 \u0627\u0639\u0645\u0627\u0644 \u0645\u06CC\u200C\u0634\u0648\u062F." }),
                React.createElement("div", { className: "feature-setting-card" },
                    React.createElement("div", { className: "feature-setting-icon" },
                        React.createElement(Icon, { name: "refresh", size: 23 })),
                    React.createElement("div", { className: "feature-setting-main" },
                        React.createElement("b", null, "\u06A9\u062F \u062C\u0644\u0633\u0647\u0654 \u0686\u0631\u062E\u0634\u06CC"),
                        React.createElement("p", null, "\u06A9\u062F \u0631\u0648\u06CC \u0635\u0641\u062D\u0647\u0654 \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0647\u0631 \u0628\u0627\u0632\u0647 \u062E\u0648\u062F\u06A9\u0627\u0631 \u0639\u0648\u0636 \u0645\u06CC\u200C\u0634\u0648\u062F\u061B \u06A9\u062F \u062C\u0627\u0631\u06CC \u0648 \u0628\u0627\u0632\u0647 \u0642\u0628\u0644\u06CC \u067E\u0630\u06CC\u0631\u0641\u062A\u0647 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F."),
                        React.createElement("small", null, "\u062F\u0631 \u062D\u0627\u0644\u062A \u062E\u0627\u0645\u0648\u0634\u060C \u06A9\u062F \u062B\u0627\u0628\u062A \u062C\u0644\u0633\u0647 \u06A9\u0627\u0631 \u0645\u06CC\u200C\u06A9\u0646\u062F.")),
                    React.createElement("label", { className: "switch" },
                        React.createElement("input", { type: "checkbox", checked: this.state.rotatingEnabled, onChange: (e) => this.setState({ rotatingEnabled: e.target.checked }) }),
                        React.createElement("span", null))),
                React.createElement("div", { className: "interval-setting" },
                    React.createElement(Field, { label: "\u0641\u0627\u0635\u0644\u0647\u0654 \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u062F (\u062B\u0627\u0646\u06CC\u0647)" },
                        React.createElement("select", { value: this.state.rotatingInterval, onChange: (e) => this.setState({ rotatingInterval: Number(e.target.value) }) },
                            React.createElement("option", { value: "30" }, "\u06F3\u06F0 \u062B\u0627\u0646\u06CC\u0647"),
                            React.createElement("option", { value: "45" }, "\u06F4\u06F5 \u062B\u0627\u0646\u06CC\u0647"),
                            React.createElement("option", { value: "60" }, "\u06F6\u06F0 \u062B\u0627\u0646\u06CC\u0647"))),
                    React.createElement(Button, { kind: "secondary", size: "small", onClick: () => this.saveCourseFeatures(), disabled: this.state.busy }, "\u0630\u062E\u06CC\u0631\u0647 \u0642\u0627\u0628\u0644\u06CC\u062A\u200C\u0647\u0627"))));
    }
    renderSessions() {
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement(SectionTitle, { title: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u062D\u0636\u0648\u0631 \u0648 \u063A\u06CC\u0627\u0628", subtitle: "\u062C\u0644\u0633\u0647 \u0628\u0633\u0627\u0632\u060C \u06A9\u062F \u0631\u0627 \u0646\u0645\u0627\u06CC\u0634 \u0628\u062F\u0647 \u0648 \u0648\u0636\u0639\u06CC\u062A \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646 \u0631\u0627 \u0632\u0646\u062F\u0647 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646.", action: React.createElement(Button, { onClick: () => this.setState({ showSessionForm: !this.state.showSessionForm }) },
                    React.createElement(Icon, { name: "plus" }),
                    " \u0633\u0627\u062E\u062A \u062C\u0644\u0633\u0647") }),
            this.state.showSessionForm && React.createElement("form", { className: "panel form-panel", onSubmit: (e) => this.createSession(e) },
                React.createElement("div", { className: "panel-heading" },
                    React.createElement("div", null,
                        React.createElement("h3", null, "\u0631\u0627\u0647\u200C\u0627\u0646\u062F\u0627\u0632\u06CC \u062C\u0644\u0633\u0647"),
                        React.createElement("p", null, "\u06A9\u062F \u062C\u0644\u0633\u0647 \u067E\u0633 \u0627\u0632 \u0633\u0627\u062E\u062A \u062A\u0648\u0644\u06CC\u062F \u0645\u06CC\u200C\u0634\u0648\u062F.")),
                    React.createElement("button", { type: "button", className: "icon-button", onClick: () => this.setState({ showSessionForm: false }) },
                        React.createElement(Icon, { name: "close" }))),
                React.createElement("div", { className: "form-grid two" },
                    React.createElement(Field, { label: "\u062F\u0631\u0633" },
                        React.createElement("select", { name: "course_id", required: true, defaultValue: this.state.selectedCourseId || '' },
                            React.createElement("option", { value: "", disabled: true }, "\u0627\u0646\u062A\u062E\u0627\u0628 \u062F\u0631\u0633"),
                            this.state.courses.map(c => React.createElement("option", { key: c.id, value: c.id },
                                c.name,
                                " \u00B7 ",
                                c.course_code)))),
                    React.createElement(Field, { label: "\u0645\u062F\u062A \u062C\u0644\u0633\u0647 (\u062F\u0642\u06CC\u0642\u0647)" },
                        React.createElement("input", { name: "duration_minutes", type: "number", min: 1, max: 360, defaultValue: 60, required: true }))),
                React.createElement("div", { className: "settings-inline-check" },
                    React.createElement("label", null,
                        React.createElement("input", { type: "checkbox", name: "gps_required" }),
                        " GPS \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0627\u062C\u0628\u0627\u0631\u06CC \u0628\u0627\u0634\u062F"),
                    React.createElement("label", null,
                        React.createElement("input", { type: "checkbox", name: "gps_skip_allowed" }),
                        " \u0627\u062C\u0627\u0632\u0647\u0654 \u0631\u062F GPS \u0647\u0646\u06AF\u0627\u0645 \u0627\u062E\u062A\u0644\u0627\u0644")),
                React.createElement("div", { className: "form-grid three" },
                    React.createElement(Field, { label: "\u0639\u0631\u0636 \u062C\u063A\u0631\u0627\u0641\u06CC\u0627\u06CC\u06CC" },
                        React.createElement("input", { name: "latitude", type: "number", step: "any", placeholder: "35.7000" })),
                    React.createElement(Field, { label: "\u0637\u0648\u0644 \u062C\u063A\u0631\u0627\u0641\u06CC\u0627\u06CC\u06CC" },
                        React.createElement("input", { name: "longitude", type: "number", step: "any", placeholder: "51.4000" })),
                    React.createElement(Field, { label: "\u0634\u0639\u0627\u0639 \u0645\u062C\u0627\u0632 (\u0645\u062A\u0631)" },
                        React.createElement("input", { name: "radius", type: "number", min: 10, max: 2000, defaultValue: 100 }))),
                React.createElement("div", { className: "form-note" },
                    React.createElement(Icon, { name: "info", size: 17 }),
                    React.createElement("span", null, "GPS \u0628\u0647\u200C\u0635\u0648\u0631\u062A \u067E\u06CC\u0634\u200C\u0641\u0631\u0636 \u062E\u0627\u0645\u0648\u0634 \u0627\u0633\u062A. \u06A9\u062F \u0686\u0631\u062E\u0634\u06CC \u0631\u0627 \u0627\u0632 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0647\u0645\u0627\u0646 \u062F\u0631\u0633 \u0641\u0639\u0627\u0644 \u06A9\u0646.")),
                React.createElement("div", { className: "form-actions" },
                    React.createElement(Button, { type: "submit", disabled: this.state.busy },
                        this.state.busy ? React.createElement("span", { className: "spinner" }) : null,
                        "\u0627\u06CC\u062C\u0627\u062F \u062C\u0644\u0633\u0647"),
                    React.createElement(Button, { kind: "ghost", onClick: () => this.setState({ showSessionForm: false }) }, "\u0627\u0646\u0635\u0631\u0627\u0641"))),
            this.state.sessions.length === 0 ? React.createElement(EmptyState, { icon: "calendar", title: "\u062C\u0644\u0633\u0647\u200C\u0627\u06CC \u0628\u0631\u0627\u06CC \u0646\u0645\u0627\u06CC\u0634 \u0646\u06CC\u0633\u062A", description: "\u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639 \u062B\u0628\u062A \u062D\u0636\u0648\u0631\u060C \u06CC\u06A9 \u062C\u0644\u0633\u0647 \u0628\u0633\u0627\u0632.", action: React.createElement(Button, { onClick: () => this.setState({ showSessionForm: true }) },
                    React.createElement(Icon, { name: "plus" }),
                    " \u0633\u0627\u062E\u062A \u062C\u0644\u0633\u0647") }) : React.createElement("div", { className: "panel sessions-panel" },
                React.createElement("div", { className: "table-wrap" },
                    React.createElement("table", { className: "data-table" },
                        React.createElement("thead", null,
                            React.createElement("tr", null,
                                React.createElement("th", null, "\u062F\u0631\u0633"),
                                React.createElement("th", null, "\u06A9\u062F \u062B\u0627\u0628\u062A"),
                                React.createElement("th", null, "\u0634\u0631\u0648\u0639"),
                                React.createElement("th", null, "\u0648\u0636\u0639\u06CC\u062A"),
                                React.createElement("th", null, "\u062D\u0627\u0636\u0631\u0627\u0646"),
                                React.createElement("th", null))),
                        React.createElement("tbody", null, this.state.sessions.map(s => React.createElement("tr", { key: s.id },
                            React.createElement("td", null,
                                React.createElement("div", { className: "person-cell" },
                                    React.createElement("span", { className: "course-avatar indigo" },
                                        React.createElement(Icon, { name: "calendar", size: 17 })),
                                    React.createElement("div", null,
                                        React.createElement("b", null, s.course_name),
                                        React.createElement("small", null,
                                            "\u062C\u0644\u0633\u0647 #",
                                            formatNumber(s.id))))),
                            React.createElement("td", null,
                                React.createElement("code", null, s.session_code)),
                            React.createElement("td", null, s.start),
                            React.createElement("td", null,
                                React.createElement(Badge, { value: s.active ? 'approved' : 'not_marked' })),
                            React.createElement("td", null,
                                React.createElement("b", null, formatNumber(s.present_count))),
                            React.createElement("td", null,
                                React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.openSession(s.id) },
                                    React.createElement(Icon, { name: "eye", size: 16 }),
                                    " \u0645\u062F\u06CC\u0631\u06CC\u062A")))))))),
            this.state.selectedSessionId !== null && this.renderSessionDetail());
    }
    renderSessionDetail() {
        const detail = this.state.detail;
        const session = detail?.session;
        const display = this.state.displayCode;
        const id = this.state.selectedSessionId;
        if (id === null)
            return null;
        return React.createElement("div", { className: "detail-overlay" },
            React.createElement("section", { className: "detail-sheet" },
                React.createElement("header", { className: "detail-header" },
                    React.createElement("div", null,
                        React.createElement("span", { className: "eyebrow" }, "\u062C\u0632\u0626\u06CC\u0627\u062A \u062C\u0644\u0633\u0647"),
                        React.createElement("h2", null, session?.course_name || 'در حال بارگذاری جلسه…'),
                        React.createElement("p", null,
                            session?.start || '',
                            " \u00B7 \u0634\u0646\u0627\u0633\u0647 \u062C\u0644\u0633\u0647 ",
                            formatNumber(id))),
                    React.createElement("button", { className: "icon-button", onClick: () => this.closeSessionDetail() },
                        React.createElement(Icon, { name: "close" }))),
                !detail ? React.createElement("div", { className: "detail-loading" },
                    React.createElement("span", { className: "spinner large" }),
                    "\u062F\u0631 \u062D\u0627\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062C\u0644\u0633\u0647\u2026") : React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "projector-panel" },
                        React.createElement("div", { className: "projector-left" },
                            React.createElement("span", { className: "projector-live" },
                                React.createElement("i", null),
                                " ",
                                session.active ? 'جلسه در حال برگزاری' : 'جلسه بسته شده'),
                            React.createElement("h3", null, display?.rotation_enabled ? 'کد چرخشی پروژکتور' : 'کد جلسه'),
                            React.createElement("p", null, display?.rotation_enabled ? `کد هر ${formatNumber(display.interval_seconds)} ثانیه تغییر می‌کند.` : 'این کد برای اشتراک‌گذاری جلسه استفاده می‌شود.'),
                            React.createElement("div", { className: "projector-code", dir: "ltr" }, display?.current_code || session.session_code || '————'),
                            display?.rotation_enabled && React.createElement("small", null,
                                "\u06A9\u062F \u0642\u0628\u0644\u06CC \u062A\u0627 \u067E\u0627\u06CC\u0627\u0646 \u0628\u0627\u0632\u0647 \u067E\u0630\u06CC\u0631\u0641\u062A\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F: ",
                                React.createElement("b", { dir: "ltr" }, display.previous_code),
                                " \u00B7 \u062A\u063A\u06CC\u06CC\u0631 \u0628\u0639\u062F\u06CC ",
                                formatNumber(display.seconds_until_rotation),
                                " \u062B\u0627\u0646\u06CC\u0647 \u062F\u06CC\u06AF\u0631")),
                        React.createElement("div", { className: "projector-actions" },
                            React.createElement(Button, { kind: "secondary", onClick: () => { navigator.clipboard?.writeText(String(display?.current_code || session.session_code || '')); this.flash('کد جاری کپی شد.'); } },
                                React.createElement(Icon, { name: "file" }),
                                " \u06A9\u067E\u06CC \u06A9\u062F"),
                            React.createElement(Button, { kind: "secondary", onClick: () => downloadFile(`/teacher/sessions/${id}/export.xlsx`, `hazereno-session-${id}.xlsx`).catch(e => this.setError(e)) },
                                React.createElement(Icon, { name: "download" }),
                                " \u062F\u0631\u06CC\u0627\u0641\u062A Excel"),
                            React.createElement(Button, { kind: "ghost", onClick: () => downloadFile(`/teacher/sessions/${id}/export.csv`, `hazereno-session-${id}.csv`).catch(e => this.setError(e)) }, "\u062F\u0631\u06CC\u0627\u0641\u062A CSV"))),
                    React.createElement("div", { className: "detail-stat-grid" },
                        React.createElement(StatCard, { title: "\u062D\u0627\u0636\u0631 \u0648 \u062A\u0623\u062E\u06CC\u0631", value: formatNumber(detail.count), icon: "users", tone: "green" }),
                        React.createElement(StatCard, { title: "\u06A9\u0644 \u0631\u06A9\u0648\u0631\u062F\u0647\u0627", value: formatNumber(detail.total_records), icon: "file", tone: "blue" }),
                        React.createElement(StatCard, { title: "\u062A\u0644\u0627\u0634\u200C\u0647\u0627\u06CC \u0646\u0627\u0645\u0648\u0641\u0642", value: formatNumber(detail.attempts?.length || 0), icon: "alert", tone: "amber" })),
                    React.createElement("div", { className: "detail-section" },
                        React.createElement(SectionTitle, { title: "\u0641\u0647\u0631\u0633\u062A \u062D\u0636\u0648\u0631", subtitle: "\u0648\u0636\u0639\u06CC\u062A \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0648 \u0631\u0648\u0634 \u062B\u0628\u062A \u0628\u0631\u0627\u06CC \u0647\u0631 \u062F\u0627\u0646\u0634\u062C\u0648." }),
                        React.createElement("div", { className: "table-wrap" },
                            React.createElement("table", { className: "data-table" },
                                React.createElement("thead", null,
                                    React.createElement("tr", null,
                                        React.createElement("th", null, "\u062F\u0627\u0646\u0634\u062C\u0648"),
                                        React.createElement("th", null, "\u0648\u0636\u0639\u06CC\u062A"),
                                        React.createElement("th", null, "\u0631\u0648\u0634"),
                                        React.createElement("th", null, "\u0632\u0645\u0627\u0646"),
                                        React.createElement("th", null, "\u0641\u0627\u0635\u0644\u0647"),
                                        React.createElement("th", null, "\u0634\u0628\u0627\u0647\u062A \u0686\u0647\u0631\u0647"),
                                        React.createElement("th", null, "\u0634\u0648\u0627\u0647\u062F"))),
                                React.createElement("tbody", null, detail.present?.map((r, i) => React.createElement("tr", { key: `${r.student_number}-${i}` },
                                    React.createElement("td", null,
                                        React.createElement("div", { className: "person-cell" },
                                            React.createElement("span", { className: "person-avatar" }, initials(r.name)),
                                            React.createElement("div", null,
                                                React.createElement("b", null, r.name),
                                                React.createElement("small", { dir: "ltr" }, r.student_number)))),
                                    React.createElement("td", null,
                                        React.createElement(Badge, { value: r.status })),
                                    React.createElement("td", null,
                                        React.createElement("span", { className: "table-secondary" }, r.method === 'manual' ? 'ثبت دستی' : r.method === 'face_gps_skipped' ? 'چهره · رد GPS' : r.method === 'face' ? 'چهره و آزمون زنده' : r.method || 'دفتر درس')),
                                    React.createElement("td", null, r.time || '—'),
                                    React.createElement("td", null, r.distance == null ? '—' : `${formatNumber(r.distance)} متر`),
                                    React.createElement("td", null, r.similarity == null ? '—' : r.similarity.toFixed(3)),
                                    React.createElement("td", null, r.has_photo ? React.createElement(Button, { size: "small", kind: "ghost", onClick: () => this.showProtectedImage(`/teacher/sessions/${id}/photo/${r.student_id}`) },
                                        React.createElement(Icon, { name: "camera", size: 15 }),
                                        " \u0639\u06A9\u0633") : '—'))))),
                            detail.present?.length === 0 && React.createElement(EmptyState, { title: "\u0631\u06A9\u0648\u0631\u062F\u06CC \u062B\u0628\u062A \u0646\u0634\u062F\u0647", description: "\u0647\u0646\u0648\u0632 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u062D\u0636\u0648\u0631 \u062E\u0648\u062F \u0631\u0627 \u062B\u0628\u062A \u0646\u06A9\u0631\u062F\u0647 \u0627\u0633\u062A." }))),
                    React.createElement("div", { className: "detail-two-col" },
                        React.createElement("section", { className: "detail-section" },
                            React.createElement(SectionTitle, { title: "\u062B\u0628\u062A \u062F\u0633\u062A\u06CC \u062D\u0636\u0648\u0631", subtitle: "\u0628\u0631\u0627\u06CC \u062D\u0627\u0636\u0631\u060C \u063A\u0627\u06CC\u0628 \u06CC\u0627 \u062A\u0623\u062E\u06CC\u0631\u061B \u062F\u0644\u06CC\u0644 \u062A\u063A\u06CC\u06CC\u0631 \u062B\u0628\u062A \u0645\u06CC\u200C\u0634\u0648\u062F." }),
                            React.createElement("form", { className: "mini-form", onSubmit: (e) => this.manualAttendance(e) },
                                React.createElement(Field, { label: "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC" },
                                    React.createElement("input", { name: "student_number", inputMode: "numeric", required: true, placeholder: "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC" })),
                                React.createElement(Field, { label: "\u0648\u0636\u0639\u06CC\u062A" },
                                    React.createElement("select", { name: "status" },
                                        React.createElement("option", { value: "present" }, "\u062D\u0627\u0636\u0631"),
                                        React.createElement("option", { value: "late" }, "\u062A\u0623\u062E\u06CC\u0631"),
                                        React.createElement("option", { value: "absent" }, "\u063A\u0627\u06CC\u0628"))),
                                React.createElement(Field, { label: "\u062F\u0644\u06CC\u0644 \u062B\u0628\u062A/\u0627\u0635\u0644\u0627\u062D" },
                                    React.createElement("textarea", { name: "reason", required: true, minLength: 3, maxLength: 500, rows: 2, placeholder: "\u062F\u0644\u06CC\u0644 \u062A\u063A\u06CC\u06CC\u0631 \u0648\u0636\u0639\u06CC\u062A\u2026" })),
                                React.createElement(Button, { type: "submit", size: "small", disabled: this.state.busy },
                                    React.createElement(Icon, { name: "check" }),
                                    " \u062B\u0628\u062A \u062A\u063A\u06CC\u06CC\u0631"))),
                        React.createElement("section", { className: "detail-section" },
                            React.createElement(SectionTitle, { title: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062C\u0644\u0633\u0647", subtitle: "\u0627\u06CC\u0646 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0645\u0631\u0628\u0648\u0637 \u0628\u0647 \u0647\u0645\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0627\u0633\u062A." }),
                            React.createElement("form", { className: "settings-form", onSubmit: (e) => this.saveSessionSettings(e) },
                                React.createElement("label", null,
                                    React.createElement("input", { type: "checkbox", name: "gps_required", defaultChecked: !!this.state.detailSettings?.gps_required }),
                                    " GPS \u0627\u062C\u0628\u0627\u0631\u06CC"),
                                React.createElement("label", null,
                                    React.createElement("input", { type: "checkbox", name: "gps_skip_allowed", defaultChecked: !!this.state.detailSettings?.gps_skip_allowed }),
                                    " \u0627\u062C\u0627\u0632\u0647 \u0631\u062F GPS \u062F\u0631 \u0627\u062E\u062A\u0644\u0627\u0644"),
                                React.createElement("div", { className: "form-grid two" },
                                    React.createElement(Field, { label: "\u0639\u0631\u0636 \u062C\u063A\u0631\u0627\u0641\u06CC\u0627\u06CC\u06CC" },
                                        React.createElement("input", { name: "latitude", type: "number", step: "any", defaultValue: this.state.detailSettings?.latitude || '' })),
                                    React.createElement(Field, { label: "\u0637\u0648\u0644 \u062C\u063A\u0631\u0627\u0641\u06CC\u0627\u06CC\u06CC" },
                                        React.createElement("input", { name: "longitude", type: "number", step: "any", defaultValue: this.state.detailSettings?.longitude || '' }))),
                                React.createElement(Field, { label: "\u0634\u0639\u0627\u0639 GPS (\u0645\u062A\u0631)" },
                                    React.createElement("input", { name: "radius", type: "number", min: 10, max: 2000, defaultValue: this.state.detailSettings?.radius || 100 })),
                                React.createElement("label", null,
                                    React.createElement("input", { type: "checkbox", name: "voice_message_enabled", defaultChecked: !!this.state.detailSettings?.voice_message_enabled }),
                                    " \u062F\u0631\u06CC\u0627\u0641\u062A \u0648\u06CC\u0633 \u062A\u0648\u0636\u06CC\u062D\u06CC"),
                                React.createElement("label", null,
                                    React.createElement("input", { type: "checkbox", name: "summary_enabled", defaultChecked: !!this.state.detailSettings?.summary_enabled }),
                                    " \u062E\u0644\u0627\u0635\u0647\u200C\u0646\u0648\u06CC\u0633\u06CC \u062F\u0627\u0646\u0634\u062C\u0648"),
                                React.createElement("label", null,
                                    React.createElement("input", { type: "checkbox", name: "publish_audio", defaultChecked: !!this.state.detailSettings?.publish_audio }),
                                    " \u0627\u0646\u062A\u0634\u0627\u0631 \u0648\u06CC\u0633 \u062F\u0631 \u06A9\u0627\u0646\u0627\u0644"),
                                React.createElement(Field, { label: "\u0646\u062D\u0648\u0647 \u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0646\u0627\u0644" },
                                    React.createElement("select", { name: "publish_mode", defaultValue: this.state.detailSettings?.publish_mode || 'each' },
                                        React.createElement("option", { value: "each" }, "\u0647\u0631 \u062D\u0636\u0648\u0631"),
                                        React.createElement("option", { value: "final" }, "\u067E\u0627\u06CC\u0627\u0646 \u062C\u0644\u0633\u0647"),
                                        React.createElement("option", { value: "both" }, "\u0647\u0631 \u062D\u0636\u0648\u0631 \u0648 \u067E\u0627\u06CC\u0627\u0646 \u062C\u0644\u0633\u0647"),
                                        React.createElement("option", { value: "off" }, "\u0641\u0642\u0637 \u0634\u0648\u0627\u0647\u062F \u062A\u0635\u0648\u06CC\u0631\u06CC"))),
                                React.createElement(Field, { label: "\u0646\u06AF\u0647\u062F\u0627\u0631\u06CC \u0631\u0633\u0627\u0646\u0647 (\u0631\u0648\u0632)" },
                                    React.createElement("input", { name: "retention_days", type: "number", min: 1, max: 3650, defaultValue: this.state.detailSettings?.retention_days || 30 })),
                                React.createElement(Button, { type: "submit", size: "small", disabled: this.state.busy }, "\u0630\u062E\u06CC\u0631\u0647 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A")))),
                    React.createElement("section", { className: "detail-section" },
                        React.createElement(SectionTitle, { title: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u063A\u06CC\u0628\u062A \u0645\u0648\u062C\u0647", subtitle: "\u062F\u0644\u06CC\u0644 \u0627\u0631\u0633\u0627\u0644\u06CC \u0631\u0627 \u0628\u062E\u0648\u0627\u0646 \u0648 \u0646\u062A\u06CC\u062C\u0647 \u0631\u0627 \u062B\u0628\u062A \u06A9\u0646." }),
                        React.createElement("div", { className: "excuse-list" }, this.state.excuses.length === 0 ? React.createElement("p", { className: "muted-text" }, "\u062F\u0631\u062E\u0648\u0627\u0633\u062A\u06CC \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u062C\u0644\u0633\u0647 \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.") : this.state.excuses.map(ex => React.createElement("article", { className: "excuse-card", key: ex.id },
                            React.createElement("div", { className: "excuse-avatar" },
                                React.createElement(Icon, { name: "message" })),
                            React.createElement("div", { className: "excuse-main" },
                                React.createElement("div", { className: "excuse-top" },
                                    React.createElement("div", null,
                                        React.createElement("b", null,
                                            ex.first_name,
                                            " ",
                                            ex.last_name),
                                        React.createElement("small", null,
                                            ex.student_number,
                                            " \u00B7 ",
                                            ex.created)),
                                    React.createElement(Badge, { value: ex.status })),
                                React.createElement("p", null, ex.reason),
                                ex.review_note && React.createElement("small", null,
                                    "\u06CC\u0627\u062F\u062F\u0627\u0634\u062A \u0627\u0633\u062A\u0627\u062F: ",
                                    ex.review_note),
                                ex.status === 'pending' && React.createElement("div", { className: "inline-actions" },
                                    React.createElement(Button, { size: "small", onClick: () => this.reviewExcuse(ex.id, 'approved') }, "\u062A\u0623\u06CC\u06CC\u062F \u063A\u06CC\u0628\u062A \u0645\u0648\u062C\u0647"),
                                    React.createElement(Button, { size: "small", kind: "danger", onClick: () => this.reviewExcuse(ex.id, 'rejected') }, "\u0631\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A"))))))),
                    React.createElement("div", { className: "detail-two-col" },
                        React.createElement("section", { className: "detail-section" },
                            React.createElement(SectionTitle, { title: "\u062E\u0644\u0627\u0635\u0647\u200C\u0647\u0627\u06CC \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646", subtitle: "\u062E\u0644\u0627\u0635\u0647 \u062F\u0631\u0633 \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646." }),
                            React.createElement("div", { className: "review-list" }, this.state.summaries.length === 0 ? React.createElement("p", { className: "muted-text" }, "\u062E\u0644\u0627\u0635\u0647\u200C\u0627\u06CC \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u06CC\u0627 \u0627\u06CC\u0646 \u0642\u0627\u0628\u0644\u06CC\u062A \u0641\u0639\u0627\u0644 \u0646\u06CC\u0633\u062A.") : this.state.summaries.map(s => React.createElement("article", { className: "review-card", key: s.id },
                                React.createElement("div", null,
                                    React.createElement("b", null,
                                        s.first_name,
                                        " ",
                                        s.last_name),
                                    React.createElement("small", null,
                                        s.student_number,
                                        " \u00B7 ",
                                        s.created)),
                                React.createElement(Badge, { value: s.status }),
                                React.createElement("p", null, s.body),
                                s.status === 'pending' && React.createElement("div", { className: "inline-actions" },
                                    React.createElement(Button, { size: "small", onClick: () => this.reviewSummary(s.id, 'reviewed') }, "\u0628\u0631\u0631\u0633\u06CC \u0634\u062F"),
                                    React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.reviewSummary(s.id, 'needs_revision') }, "\u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u0628\u0627\u0632\u0628\u06CC\u0646\u06CC")))))),
                        React.createElement("section", { className: "detail-section" },
                            React.createElement(SectionTitle, { title: "\u0648\u06CC\u0633\u200C\u0647\u0627\u06CC \u062A\u0648\u0636\u06CC\u062D\u06CC", subtitle: "\u0641\u0642\u0637 \u0645\u062D\u062A\u0648\u0627\u06CC \u0648\u06CC\u0633 \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u061B \u0634\u0628\u0627\u0647\u062A \u0635\u062F\u0627 \u0645\u062D\u0627\u0633\u0628\u0647 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F." }),
                            React.createElement("div", { className: "review-list" }, this.state.voices.length === 0 ? React.createElement("p", { className: "muted-text" }, "\u0648\u06CC\u0633\u06CC \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.") : this.state.voices.map(v => React.createElement(VoiceReviewItem, { key: v.id, item: v, sessionId: id, onReview: (status) => this.reviewVoice(v.id, status) }))))),
                    React.createElement("section", { className: "detail-section" },
                        React.createElement(SectionTitle, { title: "\u0639\u06A9\u0633 \u062A\u062E\u062A\u0647", subtitle: "\u062A\u0635\u0648\u06CC\u0631 \u062A\u062E\u062A\u0647 \u062F\u0631 \u0634\u0648\u0627\u0647\u062F \u062C\u0644\u0633\u0647 \u0646\u06AF\u0647\u200C\u062F\u0627\u0631\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F." }),
                        React.createElement("div", { className: "inline-actions" },
                            React.createElement("label", { className: "upload-button standalone" },
                                React.createElement(Icon, { name: "upload" }),
                                " \u0627\u0646\u062A\u062E\u0627\u0628 \u062A\u0635\u0648\u06CC\u0631 \u062A\u062E\u062A\u0647",
                                React.createElement("input", { type: "file", accept: "image/jpeg,image/png,image/webp", onChange: (e) => this.uploadBoardPhoto(e) })),
                            React.createElement(Button, { kind: "secondary", size: "small", onClick: () => this.showProtectedImage(`/teacher/sessions/${id}/board-photo`) },
                                React.createElement(Icon, { name: "eye" }),
                                " \u0645\u0634\u0627\u0647\u062F\u0647 \u0639\u06A9\u0633 \u062A\u062E\u062A\u0647"),
                            React.createElement(Button, { kind: "secondary", size: "small", onClick: () => this.showProtectedImage(`/teacher/sessions/${id}/class-photo`) },
                                React.createElement(Icon, { name: "eye" }),
                                " \u0645\u0634\u0627\u0647\u062F\u0647 \u0639\u06A9\u0633 \u0645\u0631\u062C\u0639 \u06A9\u0644\u0627\u0633"))),
                    session.active && React.createElement("div", { className: "detail-footer" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "alert", size: 17 }),
                            " \u0628\u0633\u062A\u0646 \u062C\u0644\u0633\u0647 \u063A\u06CC\u0628\u062A \u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627\u06CC \u0628\u062F\u0648\u0646 \u0631\u06A9\u0648\u0631\u062F \u0631\u0627 \u062B\u0628\u062A \u0645\u06CC\u200C\u06A9\u0646\u062F."),
                        React.createElement(Button, { kind: "danger", onClick: () => this.endSession(), disabled: this.state.busy }, "\u067E\u0627\u06CC\u0627\u0646 \u062C\u0644\u0633\u0647")))));
    }
    async showProtectedImage(path) {
        const token = authToken();
        const headers = {};
        if (token)
            headers.Authorization = `Bearer ${token}`;
        try {
            const response = await fetch(`/api${path}`, { headers });
            if (!response.ok)
                throw new Error('تصویر پیدا نشد یا دسترسی ندارید.');
            const url = URL.createObjectURL(await response.blob());
            const win = window.open();
            if (win) {
                win.document.write(`<html lang="fa" dir="rtl"><title>شواهد جلسه</title><body style="margin:0;background:#111;display:grid;place-items:center;min-height:100vh"><img src="${url}" style="max-width:100%;max-height:100vh;object-fit:contain" /></body></html>`);
            }
            else
                this.flash('مرورگر بازکردن تصویر را مسدود کرد.');
        }
        catch (e) {
            this.setError(e);
        }
    }
    renderTeacherMessaging() {
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement(SectionTitle, { title: "\u067E\u06CC\u0627\u0645\u200C\u0631\u0633\u0627\u0646\u06CC \u0628\u0647 \u06A9\u0644\u0627\u0633", subtitle: "\u0627\u0637\u0644\u0627\u0639\u06CC\u0647 \u0631\u0627 \u0628\u0647 \u0627\u0639\u0636\u0627\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647\u0654 \u06CC\u06A9 \u062F\u0631\u0633 \u0628\u0641\u0631\u0633\u062A." }),
            React.createElement("div", { className: "panel message-send-panel" },
                React.createElement("form", { className: "form-stack", onSubmit: async (e) => { e.preventDefault(); const data = new FormData(e.currentTarget); try {
                        const r = await api(`/teacher/courses/${data.get('course_id')}/message`, { method: 'POST', body: { body: String(data.get('body') || '').trim() } });
                        this.flash(`پیام ارسال شد: ${formatNumber(r.sent)} از ${formatNumber(r.total)} دانشجو.`);
                        e.currentTarget.reset();
                    }
                    catch (err) {
                        this.setError(err);
                    } } },
                    React.createElement(Field, { label: "\u062F\u0631\u0633" },
                        React.createElement("select", { name: "course_id", required: true, defaultValue: "" },
                            React.createElement("option", { value: "", disabled: true }, "\u0627\u0646\u062A\u062E\u0627\u0628 \u062F\u0631\u0633"),
                            this.state.courses.map(c => React.createElement("option", { value: c.id, key: c.id }, c.name)))),
                    React.createElement(Field, { label: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645" },
                        React.createElement("textarea", { name: "body", rows: 5, required: true, minLength: 1, maxLength: 3500, placeholder: "\u0627\u0637\u0644\u0627\u0639\u06CC\u0647 \u06A9\u0644\u0627\u0633\u060C \u062A\u063A\u06CC\u06CC\u0631 \u0632\u0645\u0627\u0646 \u06CC\u0627 \u062A\u0648\u0636\u06CC\u062D\u0627\u062A \u0644\u0627\u0632\u0645\u2026" })),
                    React.createElement("div", { className: "form-note" },
                        React.createElement(Icon, { name: "info" }),
                        React.createElement("span", null, "\u0627\u0631\u0633\u0627\u0644 \u0628\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u0647\u0627\u06CC\u06CC \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F \u06A9\u0647 \u062F\u0631 \u062F\u0641\u062A\u0631 \u062F\u0631\u0633 \u0647\u0633\u062A\u0646\u062F \u06CC\u0627 \u0633\u0627\u0628\u0642\u0647 \u062D\u0636\u0648\u0631 \u062F\u0631 \u062F\u0631\u0633 \u062F\u0627\u0631\u0646\u062F \u0648 \u0634\u0646\u0627\u0633\u0647 \u062A\u0644\u06AF\u0631\u0627\u0645 \u062F\u0627\u0631\u0646\u062F.")),
                    React.createElement(Button, { type: "submit", disabled: this.state.busy },
                        React.createElement(Icon, { name: "send" }),
                        " \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645 \u0628\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646"))));
    }
    renderAdmin() {
        if (this.state.page === 'استادان')
            return React.createElement("div", { className: "jsx-fragment" },
                React.createElement(SectionTitle, { title: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0633\u062A\u0627\u062F\u0627\u0646", subtitle: "\u0627\u06CC\u062C\u0627\u062F \u0648 \u0641\u0639\u0627\u0644 \u06CC\u0627 \u063A\u06CC\u0631\u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u062D\u0633\u0627\u0628\u200C\u0647\u0627\u06CC \u0627\u0633\u062A\u0627\u062F.", action: React.createElement(Button, { onClick: () => this.setState({ showTeacherForm: !this.state.showTeacherForm }) },
                        React.createElement(Icon, { name: "plus" }),
                        " \u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628 \u0627\u0633\u062A\u0627\u062F") }),
                this.state.showTeacherForm && React.createElement("form", { className: "panel form-panel", onSubmit: (e) => this.createAdminTeacher(e) },
                    React.createElement("div", { className: "form-grid two" },
                        React.createElement(Field, { label: "\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC" },
                            React.createElement("input", { name: "username", required: true, minLength: 1, maxLength: 64, dir: "ltr", pattern: "[A-Za-z0-9_.-]+", placeholder: "dr_ahmadi" })),
                        React.createElement(Field, { label: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0648\u0644\u06CC\u0647" },
                            React.createElement("input", { name: "password", type: "password", required: true, minLength: 8, maxLength: 200, dir: "ltr", placeholder: "\u062D\u062F\u0627\u0642\u0644 \u06F8 \u0646\u0648\u06CC\u0633\u0647" }))),
                    React.createElement("div", { className: "form-actions" },
                        React.createElement(Button, { type: "submit", disabled: this.state.busy }, "\u0633\u0627\u062E\u062A \u062D\u0633\u0627\u0628"),
                        React.createElement(Button, { kind: "ghost", onClick: () => this.setState({ showTeacherForm: false }) }, "\u0627\u0646\u0635\u0631\u0627\u0641"))),
                React.createElement("div", { className: "panel" },
                    React.createElement("div", { className: "table-wrap" },
                        React.createElement("table", { className: "data-table" },
                            React.createElement("thead", null,
                                React.createElement("tr", null,
                                    React.createElement("th", null, "\u0646\u0627\u0645 \u06A9\u0627\u0631\u0628\u0631\u06CC"),
                                    React.createElement("th", null, "\u062F\u0631\u0633\u200C\u0647\u0627"),
                                    React.createElement("th", null, "\u0648\u0636\u0639\u06CC\u062A"),
                                    React.createElement("th", null, "\u0639\u0645\u0644\u06CC\u0627\u062A"))),
                            React.createElement("tbody", null, this.state.adminTeachers.map((t) => React.createElement("tr", { key: t.id },
                                React.createElement("td", null,
                                    React.createElement("div", { className: "person-cell" },
                                        React.createElement("span", { className: "person-avatar" }, initials(t.username)),
                                        React.createElement("b", null, t.username))),
                                React.createElement("td", null, formatNumber(t.course_count || 0)),
                                React.createElement("td", null,
                                    React.createElement(Badge, { value: t.is_active ? 'approved' : 'absent' })),
                                React.createElement("td", null,
                                    React.createElement("div", { className: "inline-actions" },
                                        React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.mutateAdminTeacher(t.id, 'active', !t.is_active) }, t.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'),
                                        !t.is_admin && React.createElement(Button, { size: "small", kind: "danger", onClick: () => this.mutateAdminTeacher(t.id, 'delete') },
                                            React.createElement(Icon, { name: "trash", size: 15 }),
                                            " \u062D\u0630\u0641"))))))))));
        if (this.state.page === 'دانشجویان')
            return React.createElement("div", { className: "jsx-fragment" },
                React.createElement(SectionTitle, { title: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646", subtitle: "\u062C\u0633\u062A\u200C\u0648\u062C\u0648\u060C \u0645\u0633\u062F\u0648\u062F\u0633\u0627\u0632\u06CC \u06CC\u0627 \u062D\u0630\u0641 \u062D\u0633\u0627\u0628 \u062F\u0627\u0646\u0634\u062C\u0648." }),
                React.createElement("form", { className: "search-bar panel", onSubmit: (e) => this.searchAdminStudents(e) },
                    React.createElement("div", { className: "input-icon" },
                        React.createElement(Icon, { name: "search" }),
                        React.createElement("input", { value: this.state.adminQuery, onChange: (e) => this.setState({ adminQuery: e.target.value }), placeholder: "\u062C\u0633\u062A\u200C\u0648\u062C\u0648 \u0628\u0627 \u0646\u0627\u0645\u060C \u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u06CC\u0627 \u0634\u0646\u0627\u0633\u0647 \u062A\u0644\u06AF\u0631\u0627\u0645\u2026" })),
                    React.createElement(Button, { type: "submit" },
                        React.createElement(Icon, { name: "search" }),
                        " \u062C\u0633\u062A\u200C\u0648\u062C\u0648")),
                React.createElement("div", { className: "panel" },
                    React.createElement("div", { className: "table-wrap" },
                        React.createElement("table", { className: "data-table" },
                            React.createElement("thead", null,
                                React.createElement("tr", null,
                                    React.createElement("th", null, "\u062F\u0627\u0646\u0634\u062C\u0648"),
                                    React.createElement("th", null, "\u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC"),
                                    React.createElement("th", null, "\u0634\u0646\u0627\u0633\u0647 \u062A\u0644\u06AF\u0631\u0627\u0645"),
                                    React.createElement("th", null, "\u0648\u0636\u0639\u06CC\u062A"),
                                    React.createElement("th", null, "\u0639\u0645\u0644\u06CC\u0627\u062A"))),
                            React.createElement("tbody", null, this.state.adminStudents.map((s) => React.createElement("tr", { key: s.id },
                                React.createElement("td", null,
                                    React.createElement("div", { className: "person-cell" },
                                        React.createElement("span", { className: "person-avatar" }, initials(`${s.first_name} ${s.last_name}`)),
                                        React.createElement("b", null,
                                            s.first_name,
                                            " ",
                                            s.last_name))),
                                React.createElement("td", { dir: "ltr" }, s.student_number),
                                React.createElement("td", { dir: "ltr" }, s.telegram_id),
                                React.createElement("td", null,
                                    React.createElement(Badge, { value: s.is_banned ? 'absent' : 'approved' })),
                                React.createElement("td", null,
                                    React.createElement("div", { className: "inline-actions" },
                                        React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.mutateAdminStudent(s.id, 'ban', s.is_banned) }, s.is_banned ? 'رفع مسدودی' : 'مسدودسازی'),
                                        React.createElement(Button, { size: "small", kind: "danger", onClick: () => this.mutateAdminStudent(s.id, 'delete') },
                                            React.createElement(Icon, { name: "trash", size: 15 })))))))),
                        !this.state.adminStudents.length && React.createElement(EmptyState, { title: "\u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F", description: "\u0646\u0627\u0645 \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647 \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u06CC \u0631\u0627 \u062C\u0633\u062A\u200C\u0648\u062C\u0648 \u06A9\u0646." }))));
        const overview = this.state.adminOverview || {};
        return React.createElement("div", { className: "jsx-fragment" },
            React.createElement("div", { className: "welcome-banner admin-welcome" },
                React.createElement("div", { className: "welcome-content" },
                    React.createElement("span", { className: "eyebrow" }, "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0645\u0631\u06A9\u0632\u06CC"),
                    React.createElement("h1", null,
                        "\u067E\u0646\u0644 \u0645\u062F\u06CC\u0631\u06CC\u062A ",
                        React.createElement("span", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648")),
                    React.createElement("p", null, "\u0648\u0636\u0639\u06CC\u062A \u062D\u0633\u0627\u0628\u200C\u0647\u0627 \u0648 \u0633\u0627\u062E\u062A\u0627\u0631 \u0622\u0645\u0648\u0632\u0634\u06CC \u0633\u0627\u0645\u0627\u0646\u0647 \u0631\u0627 \u06CC\u06A9\u200C\u062C\u0627 \u0645\u062F\u06CC\u0631\u06CC\u062A \u06A9\u0646."),
                    React.createElement("div", { className: "welcome-actions" },
                        React.createElement(Button, { onClick: () => this.setPage('استادان') },
                            React.createElement(Icon, { name: "graduation" }),
                            " \u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0633\u062A\u0627\u062F\u0627\u0646"),
                        React.createElement("button", { className: "subtle-action", onClick: () => this.setPage('دانشجویان') },
                            "\u0641\u0647\u0631\u0633\u062A \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646 ",
                            React.createElement(Icon, { name: "arrow", size: 16 })))),
                React.createElement("div", { className: "welcome-art admin-art" },
                    React.createElement("div", { className: "admin-shield" },
                        React.createElement(Icon, { name: "shield", size: 48 }),
                        React.createElement(Icon, { name: "check", size: 20 })),
                    React.createElement("span", { className: "art-float admin-float-one" },
                        React.createElement(Icon, { name: "users" })),
                    React.createElement("span", { className: "art-float admin-float-two" },
                        React.createElement(Icon, { name: "chart" })))),
            React.createElement("div", { className: "stat-grid four" },
                React.createElement(StatCard, { title: "\u0627\u0633\u062A\u0627\u062F\u0627\u0646 \u0641\u0639\u0627\u0644", value: formatNumber(overview.teachers || 0), note: "\u062D\u0633\u0627\u0628\u200C\u0647\u0627\u06CC \u0622\u0645\u0648\u0632\u0634\u06CC", icon: "graduation", tone: "blue" }),
                React.createElement(StatCard, { title: "\u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646", value: formatNumber(overview.students || 0), note: "\u062D\u0633\u0627\u0628\u200C\u0647\u0627\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647", icon: "users", tone: "green" }),
                React.createElement(StatCard, { title: "\u062F\u0631\u0633\u200C\u0647\u0627", value: formatNumber(overview.courses || 0), note: "\u06A9\u0644 \u062F\u0631\u0633\u200C\u0647\u0627\u06CC \u0633\u0627\u0645\u0627\u0646\u0647", icon: "book", tone: "violet" }),
                React.createElement(StatCard, { title: "\u062C\u0644\u0633\u0647\u200C\u0647\u0627", value: formatNumber(overview.sessions || 0), note: "\u06A9\u0644 \u062C\u0644\u0633\u0647\u200C\u0647\u0627\u06CC \u0633\u0627\u062E\u062A\u0647\u200C\u0634\u062F\u0647", icon: "calendar", tone: "amber" })),
            React.createElement("div", { className: "dashboard-grid" },
                React.createElement("section", { className: "panel" },
                    React.createElement(SectionTitle, { title: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0633\u0631\u06CC\u0639", subtitle: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u062D\u0633\u0627\u0628\u200C\u0647\u0627\u06CC \u0633\u0627\u0645\u0627\u0646\u0647" }),
                    React.createElement("button", { className: "quick-action", onClick: () => this.setPage('استادان') },
                        React.createElement("span", { className: "quick-icon blue" },
                            React.createElement(Icon, { name: "graduation" })),
                        React.createElement("span", null,
                            React.createElement("b", null, "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0633\u062A\u0627\u062F\u0627\u0646"),
                            React.createElement("small", null, "\u0633\u0627\u062E\u062A \u0648 \u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u062D\u0633\u0627\u0628\u200C\u0647\u0627")),
                        React.createElement(Icon, { name: "chevron" })),
                    React.createElement("button", { className: "quick-action", onClick: () => this.setPage('دانشجویان') },
                        React.createElement("span", { className: "quick-icon green" },
                            React.createElement(Icon, { name: "users" })),
                        React.createElement("span", null,
                            React.createElement("b", null, "\u0645\u062F\u06CC\u0631\u06CC\u062A \u062F\u0627\u0646\u0634\u062C\u0648\u06CC\u0627\u0646"),
                            React.createElement("small", null, "\u062C\u0633\u062A\u200C\u0648\u062C\u0648 \u0648 \u06A9\u0646\u062A\u0631\u0644 \u062F\u0633\u062A\u0631\u0633\u06CC")),
                        React.createElement(Icon, { name: "chevron" }))),
                React.createElement("section", { className: "panel" },
                    React.createElement(SectionTitle, { title: "\u0648\u0636\u0639\u06CC\u062A \u0633\u0627\u0645\u0627\u0646\u0647", subtitle: "\u062E\u0644\u0627\u0635\u0647\u0654 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0627\u0635\u0644\u06CC" }),
                    React.createElement("div", { className: "system-status" },
                        React.createElement("span", { className: "system-status-icon" },
                            React.createElement(Icon, { name: "checkCircle" })),
                        React.createElement("div", null,
                            React.createElement("b", null, this.state.activeFaceModel?.label || "مدل چهره نامشخص"),
                            React.createElement("p", null, this.state.activeFaceModel ? `بردار ${formatNumber(this.state.activeFaceModel.dimensions)} بعدی · ${this.state.activeFaceModel.installed ? "فایل مدل نصب شده است" : "فایل مدل روی سرور موجود نیست"}` : "دریافت وضعیت مدل ناموفق بود.")),
                        React.createElement(Badge, { value: this.state.activeFaceModel?.installed ? "approved" : "needs_revision" })))));
    }
    render() {
        if (this.state.booting)
            return React.createElement("div", { className: "boot-screen" },
                React.createElement(BrandMark, null),
                React.createElement("span", { className: "spinner large" }),
                React.createElement("b", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648 \u062F\u0631 \u062D\u0627\u0644 \u0622\u0645\u0627\u062F\u0647\u200C\u0634\u062F\u0646 \u0627\u0633\u062A\u2026"),
                React.createElement("small", null, "\u062F\u0631 \u062D\u0627\u0644 \u0628\u0631\u0631\u0633\u06CC \u062D\u0633\u0627\u0628 \u0648 \u0627\u062A\u0635\u0627\u0644 \u0627\u0645\u0646"));
        if (this.state.role === 'guest')
            return this.renderGuest();
        if (this.state.role === 'student' && (!this.state.student || this.state.page === 'تکمیل چهره'))
            return this.renderRegistration();
        const content = this.state.role === 'student' ? this.renderStudent() : this.state.role === 'teacher' ? this.renderTeacher() : this.renderAdmin();
        return React.createElement("div", { className: "jsx-fragment" },
            this.renderShell(content),
            this.state.role === 'student' && this.state.selectedSessionId === -1 && React.createElement(AttendanceWizard, { faceReference: this.state.faceReference, onClose: () => this.setState({ selectedSessionId: null }), onSuccess: async (result) => { this.setState({ selectedSessionId: null }); await this.loadStudentData(); this.flash(`حضور در ${result.class_name || 'جلسه'} با موفقیت ثبت شد.`); } }),
            this.state.role === 'teacher' && this.state.selectedSessionId !== null && null);
    }
}
function StudentClassCard(props) {
    const c = props.item;
    return React.createElement("article", { className: "class-card" },
        React.createElement("div", { className: 'class-card-cover class-cover-' + (c.course_id % 4) },
            React.createElement("span", { className: "course-card-code" }, c.course_code),
            React.createElement("span", { className: "class-art-symbol" },
                React.createElement(Icon, { name: "book", size: 42 }))),
        React.createElement("div", { className: "class-card-main" },
            React.createElement("div", { className: "class-card-head" },
                React.createElement("div", null,
                    React.createElement("h3", null, c.course_name),
                    React.createElement("small", null,
                        "\u06A9\u062F \u062F\u0631\u0633 ",
                        React.createElement("b", { dir: "ltr" }, c.course_code))),
                React.createElement(Badge, { value: c.status })),
            React.createElement("div", { className: "class-card-details" },
                React.createElement("span", null,
                    React.createElement(Icon, { name: "calendar", size: 15 }),
                    c.session_id ? `جلسه ${formatNumber(c.session_id)}` : 'بدون جلسه'),
                React.createElement("span", null,
                    React.createElement(Icon, { name: "refresh", size: 15 }),
                    c.rotating_code_enabled ? 'کد چرخشی' : 'کد ثابت')),
            React.createElement("div", { className: "class-card-footer" }, c.session_active && c.status === 'not_marked' ? React.createElement(Button, { size: "small", onClick: props.onJoin },
                "\u062B\u0628\u062A \u062D\u0636\u0648\u0631 ",
                React.createElement(Icon, { name: "arrow", size: 15 })) : React.createElement("span", { className: "muted-text" }, c.status === 'absent' ? 'غیبت ثبت شده' : statusLabels[c.status] || c.status))));
}
function StudentClassRow(props) {
    const c = props.item;
    return React.createElement("div", { className: "session-row" },
        React.createElement("div", { className: "course-avatar indigo" },
            React.createElement(Icon, { name: "book", size: 19 })),
        React.createElement("div", { className: "session-row-main" },
            React.createElement("b", null, c.course_name),
            React.createElement("small", null, c.rotating_code_enabled ? 'کد چرخشی · کد را از استاد بگیر' : `کد درس ${c.course_code}`)),
        React.createElement("div", { className: "session-row-side" },
            React.createElement(Badge, { value: c.status })),
        c.session_active && c.status === 'not_marked' && React.createElement(Button, { size: "small", kind: "secondary", onClick: props.onJoin },
            "\u0648\u0631\u0648\u062F ",
            React.createElement(Icon, { name: "chevron" })));
}
class VoiceReviewItem extends React.Component {
    constructor(props) { super(props); this.state = { url: '', loading: false }; }
    componentWillUnmount() { if (this.state.url)
        URL.revokeObjectURL(this.state.url); }
    async load() { this.setState({ loading: true }); try {
        const headers = { Authorization: `Bearer ${authToken()}` };
        const r = await fetch(`/api/teacher/voice/${this.props.item.id}/audio`, { headers });
        if (!r.ok)
            throw new Error('دریافت ویس ناموفق بود.');
        this.setState({ url: URL.createObjectURL(await r.blob()) });
    }
    catch (e) {
        window.alert(e.message);
    }
    finally {
        this.setState({ loading: false });
    } }
    render() { const item = this.props.item; return React.createElement("article", { className: "review-card" },
        React.createElement("div", null,
            React.createElement("b", null,
                item.first_name,
                " ",
                item.last_name),
            React.createElement("small", null, item.student_number)),
        React.createElement(Badge, { value: item.status }),
        this.state.url ? React.createElement("audio", { controls: true, src: this.state.url, className: "voice-player" }) : React.createElement(Button, { size: "small", kind: "secondary", onClick: () => this.load(), disabled: this.state.loading },
            this.state.loading ? React.createElement("span", { className: "spinner" }) : React.createElement(Icon, { name: "play" }),
            " \u067E\u062E\u0634 \u0648\u06CC\u0633"),
        item.status === 'pending' && React.createElement("div", { className: "inline-actions" },
            React.createElement(Button, { size: "small", onClick: () => this.props.onReview('reviewed') }, "\u0628\u0631\u0631\u0633\u06CC \u0634\u062F"),
            React.createElement(Button, { size: "small", kind: "danger", onClick: () => this.props.onReview('rejected') }, "\u0631\u062F \u0648\u06CC\u0633"))); }
}
class AttendanceWizard extends React.Component {
    constructor(props) {
        super(props);
        this.rearVideo = null;
        this.frontVideo = null;
        this.rearStream = null;
        this.frontStream = null;
        this.cameraRequest = 0;
        this.liveCanvas = null;
        this.hands = null;
        this.audioRecorder = null;
        this.audioStream = null;
        this.audioChunks = [];
        this.latestCount = null;
        this.stopped = false;
        this.liveStage = 'fingers';
        this.fingerStreak = 0;
        this.yawStreak = 0;
        this.baselineYaw = [];
        this.frontFrame = null;
        this.liveStartedAt = 0;
        this.lastUiUpdate = 0;
        this.state = { step: 'code', code: '', session: null, location: null, gpsSkip: false, photo: '', challenge: null, message: '', error: '', busy: false, fingerCount: null, statusText: '', result: null, voiceRecording: false, voiceBusy: false, voiceSent: false, summaryText: '', summarySent: false };
    }
    componentWillUnmount() { this.cameraRequest++; this.stopped = true; this.stopCameras(); try {
        this.hands?.close?.();
    }
    catch (_) { } }
    stopCameras() { for (const stream of [this.rearStream, this.frontStream])
        stream?.getTracks().forEach(t => t.stop()); this.rearStream = null; this.frontStream = null; if (this.rearVideo)
        this.rearVideo.srcObject = null; if (this.frontVideo)
        this.frontVideo.srcObject = null; }
    stopRear() { this.rearStream?.getTracks().forEach(t => t.stop()); this.rearStream = null; if (this.rearVideo)
        this.rearVideo.srcObject = null; }
    stopFront() { this.liveCanvas = null; this.frontStream?.getTracks().forEach(t => t.stop()); this.frontStream = null; if (this.frontVideo)
        this.frontVideo.srcObject = null; }
    async checkCode() { this.setState({ busy: true, error: '', message: '' }); try {
        const session = await api(`/session/${encodeURIComponent(digitsOnly(this.state.code))}`);
        if (session.already_attended) {
            this.setState({ error: 'حضور تو در این جلسه قبلاً ثبت شده است.', busy: false });
            return;
        }
        if (this.props.faceReference?.requires_reregistration || !this.props.faceReference?.face_embeddings?.length) {
            this.setState({ error: 'نمونه‌های چهره در دسترس نیست؛ ابتدا چهره را ثبت یا به‌روزرسانی کن.', busy: false });
            return;
        }
        this.setState({ session, step: session.gps_required ? 'gps' : 'class', busy: false, message: session.gps_required ? 'این جلسه به بررسی موقعیت مکانی نیاز دارد.' : 'GPS برای این جلسه فعال نیست؛ می‌توانی عکس محیط کلاس را ثبت کنی.' });
    }
    catch (e) {
        this.setState({ error: e.message, busy: false });
    } }
    async locate() { if (!navigator.geolocation) {
        this.setState({ error: 'مرورگر موقعیت مکانی را پشتیبانی نمی‌کند.' });
        return;
    } this.setState({ busy: true, error: '', message: 'در حال دریافت موقعیت مکانی…' }); navigator.geolocation.getCurrentPosition(async (pos) => { const location = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }; try {
        const r = await api('/location-check', { method: 'POST', body: { session_code: this.state.code, ...location } });
        if (!r.within || !r.accuracy_ok) {
            this.setState({ location, error: !r.accuracy_ok ? `دقت GPS کافی نیست (${formatNumber(Math.round(location.accuracy))} متر).` : 'به نظر می‌رسد بیرون از محدوده مجاز کلاس هستی.', busy: false, message: '' });
            return;
        }
        this.setState({ location, step: 'class', busy: false, message: 'موقعیت مکانی با موفقیت بررسی شد.' });
    }
    catch (e) {
        this.setState({ error: e.message, busy: false });
    } }, (e) => this.setState({ error: e.code === 1 ? 'دسترسی موقعیت مکانی رد شد. از تنظیمات گوشی اجازه بده یا با اجازه استاد این مرحله را رد کن.' : 'دریافت GPS ناموفق بود؛ نزدیک پنجره برو و دوباره امتحان کن.', busy: false }), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }); }
    async skipGps() { if (!this.state.session?.gps_skip_allowed)
        return; this.setState({ gpsSkip: true, step: 'class', busy: false, error: '', message: 'مرحله GPS با اجازه استاد رد می‌شود و این موضوع در سابقه ثبت خواهد شد.' }); }
    async startRearCamera() {
        if (this.state.busy)
            return;
        const request = ++this.cameraRequest;
        this.stopRear();
        this.setState({ busy: true, error: '', message: 'در حال بازکردن دوربین…' });
        let stream = null;
        try {
            stream = await acquireCamera('environment');
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            this.rearStream = stream;
            // Reveal the video before waiting for frames. Some Android WebViews suspend hidden video.
            await new Promise(resolve => this.setState({ message: 'در حال نمایش تصویر دوربین…' }, resolve));
            if (!this.rearVideo)
                throw new Error('نمای دوربین آماده نیست.');
            await showCamera(this.rearVideo, stream);
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            this.setState({ busy: false, message: 'دوربین پشت روشن است؛ محیط کلاس یا تخته را در کادر بگیر.', error: '' });
        }
        catch (error) {
            releaseCamera(stream);
            this.stopRear();
            if (request === this.cameraRequest)
                this.setState({ busy: false, error: cameraError(error), message: '' });
        }
    }
    async captureClassPhoto() { try {
        if (!this.rearVideo || !this.rearStream)
            throw new Error('ابتدا دوربین پشت را فعال کن.');
        const photo = compressedClassPhoto(this.rearVideo);
        this.stopRear();
        this.setState({ photo, step: 'liveReady', error: '', message: 'عکس محیط کلاس آماده شد و دوربین پشت بسته شد.' });
    }
    catch (e) {
        this.setState({ error: e.message });
    } }
    async initHands() { if (this.hands)
        return this.hands; await loadScriptOnce('/mediapipe/hands/hands.js'); if (!window.Hands)
        throw new Error('MediaPipe Hands نصب نیست؛ اسکریپت deploy/fetch_client_models.sh را اجرا کن.'); const hands = new window.Hands({ locateFile: (file) => `/mediapipe/hands/${file}` }); hands.setOptions({ maxNumHands: 1, modelComplexity: /Android/i.test(navigator.userAgent) ? 0 : 1, minDetectionConfidence: .55, minTrackingConfidence: .5 }); hands.onResults((results) => { const all = results.multiHandLandmarks || []; this.latestCount = all.length === 1 ? countHandFingers(all[0]) : null; }); if (typeof hands.initialize === 'function')
        await hands.initialize(); this.hands = hands; return hands; }
    async startLiveness() {
        if (this.state.busy)
            return;
        const request = ++this.cameraRequest;
        this.stopped = false;
        this.setState({ busy: true, error: '', message: 'در حال بازکردن دوربین جلو…' });
        let stream = null;
        try {
            stream = await acquireCamera('user');
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            this.frontStream = stream;
            this.setState({ message: 'در حال آماده‌سازی مدل‌های پردازش…' });
            const human = await getHuman();
            const hands = await this.initHands();
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            // Start the server deadline only after camera and models are ready.
            const challenge = await api('/challenge', { method: 'POST', body: { session_code: this.state.code } });
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            this.liveStage = 'fingers';
            this.fingerStreak = 0;
            this.yawStreak = 0;
            this.baselineYaw = [];
            this.frontFrame = null;
            this.latestCount = null;
            await new Promise(resolve => this.setState({ challenge, step: 'live', fingerCount: null, busy: false, statusText: `${formatNumber(challenge.fingers)} انگشت را نشان بده.`, message: `چالش تا ${formatNumber(challenge.ttl)} ثانیه معتبر است.` }, resolve));
            if (!this.frontVideo)
                throw new Error('نمای دوربین آماده نیست.');
            await showCamera(this.frontVideo, stream);
            if (request !== this.cameraRequest) {
                releaseCamera(stream);
                return;
            }
            this.liveStartedAt = Date.now();
            this.runLiveLoop(human, hands);
        }
        catch (error) {
            releaseCamera(stream);
            this.stopFront();
            if (request === this.cameraRequest)
                this.setState({ error: cameraError(error), busy: false, step: 'liveReady', message: '' });
        }
    }
    async runLiveLoop(human, hands) {
        if (this.stopped)
            return;
        if (Date.now() - this.liveStartedAt > 90000) {
            this.stopFront();
            this.setState({ error: 'مهلت آزمون تمام شد؛ دوباره شروع کن.', step: 'liveReady' });
            return;
        }
        if (!this.frontVideo || this.frontVideo.readyState < 2) {
            window.setTimeout(() => this.runLiveLoop(human, hands), 120);
            return;
        }
        try {
            const video = this.frontVideo;
            const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            const width = Math.max(1, Math.round(video.videoWidth * scale)), height = Math.max(1, Math.round(video.videoHeight * scale));
            const frame = this.liveCanvas || (this.liveCanvas = document.createElement('canvas'));
            if (frame.width !== width)
                frame.width = width;
            if (frame.height !== height)
                frame.height = height;
            const context = frame.getContext('2d');
            if (!context)
                throw new Error('پردازش تصویر در دسترس نیست.');
            context.drawImage(video, 0, 0, width, height);
            const result = await human.detect(frame);
            await hands.send({ image: frame });
            const yaw = faceYaw(result);
            const count = this.latestCount;
            const challenge = this.state.challenge;
            if (!this.frontFrame && yaw !== null && Math.abs(yaw) <= 12 && result.face?.length === 1)
                this.frontFrame = cameraCanvas(this.frontVideo, 1600);
            if (this.liveStage === 'fingers') {
                this.fingerStreak = count === challenge.fingers ? this.fingerStreak + 1 : 0;
                if (Date.now() - this.lastUiUpdate > 350) {
                    this.lastUiUpdate = Date.now();
                    this.setState({ fingerCount: count, statusText: `تعداد تشخیص‌داده‌شده: ${count === null ? 'نامشخص' : formatNumber(count)} · پایداری ${formatNumber(this.fingerStreak)}/۸` });
                }
                if (this.fingerStreak >= 8) {
                    this.liveStage = 'baseline';
                    this.baselineYaw = [];
                    this.setState({ statusText: 'تعداد انگشت تأیید شد؛ دست را پایین بیاور و سرت را مستقیم نگه دار.' });
                }
            }
            else if (this.liveStage === 'baseline') {
                if (yaw !== null) {
                    this.baselineYaw.push(yaw);
                    if (this.baselineYaw.length > 10)
                        this.baselineYaw.shift();
                }
                if (this.baselineYaw.length >= 5) {
                    this.liveStage = 'turn';
                    this.setState({ statusText: `حالا سرت را به سمت ${challenge.direction === 'left' ? 'چپ' : 'راست'} بچرخان و کمی نگه دار.` });
                }
            }
            else if (this.liveStage === 'turn') {
                if (yaw === null || this.baselineYaw.length < 5)
                    this.yawStreak = 0;
                else {
                    const sorted = [...this.baselineYaw].sort((a, b) => a - b);
                    const base = sorted[Math.floor(sorted.length / 2)];
                    const delta = yaw - base;
                    const sign = challenge.direction === 'left' ? -1 : 1;
                    this.yawStreak = delta * sign > 0 && Math.abs(delta) >= 10 ? this.yawStreak + 1 : 0;
                    if (Date.now() - this.lastUiUpdate > 350) {
                        this.lastUiUpdate = Date.now();
                        this.setState({ statusText: `چرخش سر: ${delta.toFixed(0)}° · فریم پایدار ${formatNumber(this.yawStreak)}/۴` });
                    }
                    if (this.yawStreak >= 4) {
                        this.liveStage = 'complete';
                        this.stopped = true;
                        this.stopFront();
                        await this.completeAttendance(human);
                        return;
                    }
                }
            }
        }
        catch (e) {
            console.warn('live frame', e);
        }
        window.setTimeout(() => this.runLiveLoop(human, hands), 110);
    }
    async completeAttendance(human) { this.setState({ step: 'submitting', busy: true, message: 'آزمون کامل شد؛ در حال تطبیق چهره و ثبت حضور…', error: '' }); try {
        if (!this.frontFrame)
            throw new Error('فریم مستقیم چهره ثبت نشد؛ آزمون را دوباره انجام بده.');
        if (!window.FaceEngine)
            await loadScriptOnce('/face-engine.js');
        const result = await window.FaceEngine.extract(this.frontFrame, human);
        const reference = this.props.faceReference;
        if (result.model_name !== reference.face_model)
            throw new Error('مدل چهره تغییر کرده است؛ چهره را دوباره ثبت کن.');
        const score = Math.max(...(reference.face_embeddings || []).map(ref => cosineSimilarity(ref, result.embedding)));
        if (score < (reference.threshold || .4))
            throw new Error(`شباهت چهره کافی نبود (${score.toFixed(3)}). نور را بهتر کن و آزمون را دوباره انجام بده.`);
        const challenge = this.state.challenge;
        const body = { challenge_id: challenge.challenge_id, fingers_count: challenge.fingers, head_direction: challenge.direction, face_embedding: result.embedding, face_model: result.model_name, class_photo: this.state.photo, gps_skip: this.state.gpsSkip };
        if (this.state.location) {
            body.latitude = this.state.location.latitude;
            body.longitude = this.state.location.longitude;
            body.accuracy = this.state.location.accuracy;
        }
        const attendance = await api('/attendance', { method: 'POST', body });
        this.stopCameras();
        this.setState({ step: 'done', result: attendance, busy: false, message: 'حضور ثبت شد.' });
    }
    catch (e) {
        this.setState({ step: 'liveReady', busy: false, error: e.message, message: '' });
    } }
    async toggleVoiceRecording() {
        if (!this.state.session?.voice_message_enabled) {
            this.setState({ error: 'ارسال ویس توضیحی برای این جلسه فعال نیست.' });
            return;
        }
        if (this.state.voiceRecording) {
            this.audioRecorder?.stop();
            return;
        }
        if (!window.confirm('با ضبط و ارسال یک ویس توضیحی برای بررسی استاد موافقی؟ صدای تو برای شناسایی هویت یا محاسبه شباهت استفاده نمی‌شود.'))
            return;
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
            this.setState({ error: 'ضبط صدا در این مرورگر در دسترس نیست.' });
            return;
        }
        try {
            this.audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.audioChunks = [];
            const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
            this.audioRecorder = mime ? new MediaRecorder(this.audioStream, { mimeType: mime }) : new MediaRecorder(this.audioStream);
            this.audioRecorder.ondataavailable = (e) => { if (e.data?.size)
                this.audioChunks.push(e.data); };
            this.audioRecorder.onstop = async () => {
                this.audioStream?.getTracks().forEach(t => t.stop());
                this.audioStream = null;
                const blob = new Blob(this.audioChunks, { type: this.audioRecorder?.mimeType || 'audio/webm' });
                if (!blob.size) {
                    this.setState({ voiceRecording: false, voiceBusy: false, error: 'صدایی ضبط نشد؛ دوباره تلاش کن.' });
                    return;
                }
                if (blob.size > 5 * 1024 * 1024) {
                    this.setState({ voiceRecording: false, voiceBusy: false, error: 'حجم ویس بیش از ۵ مگابایت است.' });
                    return;
                }
                const form = new FormData();
                form.append('file', blob, 'voice.webm');
                form.append('consent', 'true');
                this.setState({ voiceRecording: false, voiceBusy: true, error: '', message: 'در حال ارسال ویس توضیحی…' });
                try {
                    await api(`/voice/submit/${encodeURIComponent(this.state.code)}`, { method: 'POST', body: form });
                    this.setState({ voiceSent: true, voiceBusy: false, message: 'ویس توضیحی برای استاد ارسال شد.' });
                }
                catch (e) {
                    this.setState({ voiceBusy: false, error: e.message });
                }
            };
            this.audioRecorder.start();
            this.setState({ voiceRecording: true, error: '', message: 'در حال ضبط ویس؛ برای پایان و ارسال، دوباره دکمه را بزن.' });
        }
        catch (e) {
            this.audioStream?.getTracks().forEach(t => t.stop());
            this.audioStream = null;
            this.setState({ error: e.message || 'دسترسی به میکروفون ناموفق بود.' });
        }
    }
    async submitSummary(event) { event.preventDefault(); if (!this.state.session?.summary_enabled) {
        this.setState({ error: 'خلاصه‌نویسی برای این جلسه فعال نیست.' });
        return;
    } const text = this.state.summaryText.trim(); if (text.length < 10) {
        this.setState({ error: 'خلاصه باید حداقل ۱۰ نویسه داشته باشد.' });
        return;
    } this.setState({ busy: true, error: '' }); try {
        await api(`/summary/submit/${encodeURIComponent(this.state.code)}`, { method: 'POST', body: { body: text } });
        this.setState({ summarySent: true, busy: false, message: 'خلاصه درس برای استاد ارسال شد.' });
    }
    catch (e) {
        this.setState({ busy: false, error: e.message });
    } }
    render() { return React.createElement("div", { className: "wizard-overlay" },
        React.createElement("section", { className: "wizard-card" },
            React.createElement("header", { className: "wizard-header" },
                React.createElement("div", { className: "wizard-brand" },
                    React.createElement(BrandMark, null),
                    React.createElement("div", null,
                        React.createElement("b", null, "\u062B\u0628\u062A \u062D\u0636\u0648\u0631"),
                        React.createElement("small", null, "\u062D\u0627\u0636\u0631\u06CC\u0646\u0648 \u00B7 \u0645\u0633\u06CC\u0631 \u0627\u0645\u0646 \u062B\u0628\u062A \u062D\u0636\u0648\u0631"))),
                React.createElement("button", { className: "icon-button", onClick: () => this.props.onClose() },
                    React.createElement(Icon, { name: "close" }))),
            React.createElement("div", { className: "wizard-steps" },
                React.createElement("span", { className: ['code', 'gps', 'class', 'liveReady', 'live', 'submitting', 'done'].includes(this.state.step) ? 'active' : '' },
                    React.createElement("i", null, "\u06F1"),
                    "\u06A9\u062F \u062C\u0644\u0633\u0647"),
                React.createElement("span", { className: ['gps', 'class', 'liveReady', 'live', 'submitting', 'done'].includes(this.state.step) ? 'active' : '' },
                    React.createElement("i", null, "\u06F2"),
                    "\u0645\u062D\u06CC\u0637 \u06A9\u0644\u0627\u0633"),
                React.createElement("span", { className: ['liveReady', 'live', 'submitting', 'done'].includes(this.state.step) ? 'active' : '' },
                    React.createElement("i", null, "\u06F3"),
                    "\u0622\u0632\u0645\u0648\u0646 \u0686\u0647\u0631\u0647"),
                React.createElement("span", { className: this.state.step === 'done' ? 'active' : '' },
                    React.createElement("i", null, "\u06F4"),
                    "\u062B\u0628\u062A")),
            this.state.error && React.createElement(StatusBar, { message: this.state.error, kind: "error" }),
            this.state.message && React.createElement(StatusBar, { message: this.state.message, kind: "info" }),
            React.createElement("div", { className: "wizard-content" },
                this.state.step === 'code' && React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "wizard-illustration" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "calendar", size: 34 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0628\u0631\u0627\u06CC \u06A9\u062F\u0627\u0645 \u062C\u0644\u0633\u0647\u200C\u0627\u06CC\u061F"),
                            React.createElement("p", null, "\u06A9\u062F \u0646\u0645\u0627\u06CC\u0634\u200C\u062F\u0627\u062F\u0647\u200C\u0634\u062F\u0647 \u0631\u0648\u06CC \u067E\u0631\u0648\u0698\u06A9\u062A\u0648\u0631 \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646. \u0627\u06AF\u0631 \u06A9\u062F \u0686\u0631\u062E\u0634\u06CC \u0641\u0639\u0627\u0644 \u0628\u0627\u0634\u062F\u060C \u06A9\u062F \u0641\u0639\u0644\u06CC \u06CC\u0627 \u0628\u0627\u0632\u0647\u0654 \u0642\u0628\u0644\u06CC \u067E\u0630\u06CC\u0631\u0641\u062A\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F."))),
                    React.createElement(Field, { label: "\u06A9\u062F \u062C\u0644\u0633\u0647" },
                        React.createElement("input", { value: this.state.code, onChange: (e) => this.setState({ code: digitsOnly(e.target.value).slice(0, 12) }), onKeyDown: (e) => { if (e.key === 'Enter')
                                this.checkCode(); }, dir: "ltr", inputMode: "numeric", autoFocus: true, placeholder: "\u0645\u062B\u0644\u0627\u064B \u06F4\u06F8\u06F2\u06F1\u06F9\u06F6" })),
                    React.createElement(Button, { className: "full", onClick: () => this.checkCode(), disabled: this.state.busy || this.state.code.length < 4 },
                        this.state.busy ? React.createElement("span", { className: "spinner" }) : 'بررسی کد جلسه',
                        " ",
                        React.createElement(Icon, { name: "arrow" }))),
                this.state.step === 'gps' && React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "wizard-illustration" },
                        React.createElement("span", { className: "green" },
                            React.createElement(Icon, { name: "pin", size: 34 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0628\u0631\u0631\u0633\u06CC \u0645\u0648\u0642\u0639\u06CC\u062A \u0645\u06A9\u0627\u0646\u06CC"),
                            React.createElement("p", null, "\u0627\u0633\u062A\u0627\u062F GPS \u0631\u0627 \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0627\u062C\u0628\u0627\u0631\u06CC \u06A9\u0631\u062F\u0647 \u0627\u0633\u062A. \u062F\u0642\u062A \u0645\u0648\u0642\u0639\u06CC\u062A \u0628\u0627\u06CC\u062F \u06A9\u0627\u0641\u06CC \u0648 \u062F\u0627\u062E\u0644 \u0645\u062D\u062F\u0648\u062F\u0647 \u06A9\u0644\u0627\u0633 \u0628\u0627\u0634\u062F."))),
                    React.createElement(Button, { className: "full", onClick: () => this.locate(), disabled: this.state.busy },
                        this.state.busy ? React.createElement("span", { className: "spinner" }) : React.createElement(Icon, { name: "pin" }),
                        " \u062F\u0631\u06CC\u0627\u0641\u062A \u0645\u0648\u0642\u0639\u06CC\u062A"),
                    this.state.session?.gps_skip_allowed && React.createElement(Button, { kind: "secondary", className: "full", onClick: () => this.skipGps() }, "\u0627\u062E\u062A\u0644\u0627\u0644 GPS \u062F\u0627\u0631\u0645\u061B \u0631\u062F\u06A9\u0631\u062F\u0646 \u0628\u0627 \u0627\u062C\u0627\u0632\u0647 \u0627\u0633\u062A\u0627\u062F")),
                this.state.step === 'class' && React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "wizard-illustration" },
                        React.createElement("span", { className: "amber" },
                            React.createElement(Icon, { name: "camera", size: 34 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0639\u06A9\u0633 \u0645\u062D\u06CC\u0637 \u06A9\u0644\u0627\u0633"),
                            React.createElement("p", null, "\u0628\u0627 \u062F\u0648\u0631\u0628\u06CC\u0646 \u067E\u0634\u062A \u06CC\u06A9 \u0639\u06A9\u0633 \u0627\u0632 \u0645\u062D\u06CC\u0637 \u06CC\u0627 \u062A\u062E\u062A\u0647 \u0628\u06AF\u06CC\u0631. \u0639\u06A9\u0633 \u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u0628\u06CC\u0646\u06CC \u0627\u0633\u062A\u0627\u062F \u0627\u0633\u062A \u0648 \u067E\u0631\u062F\u0627\u0632\u0634 \u0686\u0647\u0631\u0647 \u0631\u0648\u06CC \u0622\u0646 \u0627\u0646\u062C\u0627\u0645 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F."))),
                    React.createElement("div", { className: "camera-container" },
                        React.createElement("video", { ref: (el) => { this.rearVideo = el; }, autoPlay: true, playsInline: true, muted: true, className: this.rearStream ? 'camera-video' : 'camera-video camera-placeholder' }),
                        !this.rearStream && React.createElement("div", { className: "camera-empty" },
                            React.createElement(Icon, { name: "camera", size: 32 }),
                            React.createElement("span", null, "\u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639\u060C \u062F\u0648\u0631\u0628\u06CC\u0646 \u067E\u0634\u062A \u0631\u0627 \u0641\u0639\u0627\u0644 \u06A9\u0646")),
                        React.createElement("span", { className: "camera-hint" }, "\u062F\u0648\u0631\u0628\u06CC\u0646 \u067E\u0634\u062A")),
                    React.createElement("div", { className: "wizard-button-row" }, !this.rearStream ? React.createElement(Button, { className: "full", onClick: () => this.startRearCamera(), disabled: this.state.busy },
                        React.createElement(Icon, { name: "camera" }),
                        " \u0641\u0639\u0627\u0644\u200C\u06A9\u0631\u062F\u0646 \u062F\u0648\u0631\u0628\u06CC\u0646 \u067E\u0634\u062A") : React.createElement(Button, { className: "full", onClick: () => this.captureClassPhoto() },
                        React.createElement(Icon, { name: "check" }),
                        " \u062B\u0628\u062A \u0639\u06A9\u0633 \u0645\u062D\u06CC\u0637 \u06A9\u0644\u0627\u0633"))),
                this.state.step === 'liveReady' && React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "wizard-illustration" },
                        React.createElement("span", null,
                            React.createElement(Icon, { name: "scan", size: 34 })),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0622\u0632\u0645\u0648\u0646 \u0632\u0646\u062F\u0647\u0654 \u0686\u0647\u0631\u0647"),
                            React.createElement("p", null, "\u062F\u0648\u0631\u0628\u06CC\u0646 \u067E\u0634\u062A \u0628\u0633\u062A\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A. \u062D\u0627\u0644\u0627 \u0628\u0627 \u062F\u0648\u0631\u0628\u06CC\u0646 \u062C\u0644\u0648 \u0639\u062F\u062F \u0627\u0646\u06AF\u0634\u062A \u062A\u0635\u0627\u062F\u0641\u06CC \u0631\u0627 \u0646\u0634\u0627\u0646 \u0628\u062F\u0647 \u0648 \u0633\u0631\u062A \u0631\u0627 \u062F\u0631 \u062C\u0647\u062A \u0627\u0639\u0644\u0627\u0645\u200C\u0634\u062F\u0647 \u0628\u0686\u0631\u062E\u0627\u0646."))),
                    React.createElement("img", { className: "class-photo-preview", src: this.state.photo }),
                    React.createElement(Button, { className: "full", onClick: () => this.startLiveness(), disabled: this.state.busy },
                        this.state.busy ? React.createElement("span", { className: "spinner" }) : React.createElement(Icon, { name: "camera" }),
                        " \u0634\u0631\u0648\u0639 \u0622\u0632\u0645\u0648\u0646 \u0628\u0627 \u062F\u0648\u0631\u0628\u06CC\u0646 \u062C\u0644\u0648")),
                this.state.step === 'live' && React.createElement("div", { className: "jsx-fragment" },
                    React.createElement("div", { className: "challenge-prompts" },
                        React.createElement("div", { className: "challenge-number" },
                            React.createElement("small", null, "\u0627\u06CC\u0646 \u062A\u0639\u062F\u0627\u062F \u0627\u0646\u06AF\u0634\u062A \u0631\u0627 \u0646\u0634\u0627\u0646 \u0628\u062F\u0647"),
                            React.createElement("b", null, formatNumber(this.state.challenge?.fingers || 0)),
                            React.createElement("span", null, "\u0627\u0646\u06AF\u0634\u062A")),
                        React.createElement("div", { className: "challenge-turn" },
                            React.createElement("span", null,
                                React.createElement(Icon, { name: "refresh", size: 24 })),
                            React.createElement("small", null, "\u0628\u0639\u062F \u0627\u0632 \u062A\u0623\u06CC\u06CC\u062F \u0627\u0646\u06AF\u0634\u062A"),
                            React.createElement("b", null,
                                "\u0633\u0631 \u0628\u0647 \u0633\u0645\u062A ",
                                this.state.challenge?.direction === 'left' ? 'چپ' : 'راست'))),
                    React.createElement("div", { className: "camera-container live-camera" },
                        React.createElement("video", { ref: (el) => { this.frontVideo = el; }, autoPlay: true, playsInline: true, muted: true, className: "camera-video" }),
                        React.createElement("span", { className: "camera-hint" }, "\u062F\u0648\u0631\u0628\u06CC\u0646 \u062C\u0644\u0648")),
                    React.createElement("div", { className: "live-status" },
                        React.createElement("span", { className: "live-pulse" }),
                        React.createElement("div", null,
                            React.createElement("b", null, "\u062F\u0631 \u062D\u0627\u0644 \u0628\u0631\u0631\u0633\u06CC \u0632\u0646\u062F\u0647"),
                            React.createElement("small", null, this.state.statusText || 'دست و چهره را واضح داخل کادر نگه دار.')),
                        React.createElement("strong", null, this.state.fingerCount === null ? '—' : formatNumber(this.state.fingerCount))),
                    React.createElement(Button, { kind: "ghost", className: "full", onClick: () => { this.stopped = true; this.stopFront(); this.setState({ step: 'liveReady', error: 'آزمون متوقف شد. دوباره شروع کن.' }); } }, "\u062A\u0648\u0642\u0641 \u0622\u0632\u0645\u0648\u0646")),
                this.state.step === 'submitting' && React.createElement("div", { className: "wizard-result" },
                    React.createElement("span", { className: "result-loader" },
                        React.createElement("span", { className: "spinner large" })),
                    React.createElement("h3", null, "\u062F\u0631 \u062D\u0627\u0644 \u062B\u0628\u062A \u062D\u0636\u0648\u0631\u2026"),
                    React.createElement("p", null, "\u0622\u0632\u0645\u0648\u0646 \u0632\u0646\u062F\u0647 \u0648 \u062A\u0637\u0628\u06CC\u0642 \u0686\u0647\u0631\u0647 \u0627\u0646\u062C\u0627\u0645 \u0634\u062F\u0647\u061B \u067E\u0627\u0633\u062E \u0633\u0631\u0648\u0631 \u062F\u0631 \u062D\u0627\u0644 \u062F\u0631\u06CC\u0627\u0641\u062A \u0627\u0633\u062A.")),
                this.state.step === 'done' && React.createElement("div", { className: "wizard-result success-result" },
                    React.createElement("span", { className: "result-success" },
                        React.createElement(Icon, { name: "check", size: 36 })),
                    React.createElement("h3", null, "\u062D\u0636\u0648\u0631 \u062B\u0628\u062A \u0634\u062F!"),
                    React.createElement("p", null,
                        "\u062D\u0636\u0648\u0631 \u062F\u0631 \u062F\u0631\u0633 \u00AB",
                        this.state.result?.class_name,
                        "\u00BB \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A. \u0639\u06A9\u0633 \u0645\u062D\u06CC\u0637 \u06A9\u0644\u0627\u0633 \u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u0628\u06CC\u0646\u06CC \u0627\u0633\u062A\u0627\u062F \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F."),
                    React.createElement("div", { className: "result-details" },
                        React.createElement("span", null, "\u0632\u0645\u0627\u0646 \u062B\u0628\u062A"),
                        React.createElement("b", null, this.state.result?.time || 'همین حالا'),
                        this.state.result?.distance != null && React.createElement("div", { className: "jsx-fragment" },
                            React.createElement("span", null, "\u0641\u0627\u0635\u0644\u0647\u0654 \u062B\u0628\u062A\u200C\u0634\u062F\u0647"),
                            React.createElement("b", null,
                                formatNumber(this.state.result.distance),
                                " \u0645\u062A\u0631")),
                        React.createElement("span", null, "\u0634\u0628\u0627\u0647\u062A \u0686\u0647\u0631\u0647"),
                        React.createElement("b", null, Number(this.state.result?.similarity || 0).toFixed(3))),
                    this.state.session?.voice_message_enabled && React.createElement("div", { className: "post-attendance-option" },
                        React.createElement("div", null,
                            React.createElement("b", null, "\u0648\u06CC\u0633 \u062A\u0648\u0636\u06CC\u062D\u06CC (\u0627\u062E\u062A\u06CC\u0627\u0631\u06CC)"),
                            React.createElement("small", null, "\u0641\u0642\u0637 \u0628\u0631\u0627\u06CC \u062A\u0648\u0636\u06CC\u062D \u0645\u062D\u062A\u0648\u0627\u06CC\u06CC\u061B \u0628\u062F\u0648\u0646 \u0634\u0646\u0627\u0633\u0627\u06CC\u06CC \u0635\u062F\u0627")),
                        React.createElement(Button, { size: "small", kind: this.state.voiceSent ? 'secondary' : 'primary', onClick: () => this.toggleVoiceRecording(), disabled: this.state.voiceBusy || this.state.voiceSent }, this.state.voiceBusy ? React.createElement("span", { className: "spinner" }) : this.state.voiceRecording ? 'پایان ضبط و ارسال' : this.state.voiceSent ? 'ارسال شد' : 'ضبط ویس توضیحی')),
                    this.state.session?.summary_enabled && React.createElement("form", { className: "post-attendance-summary", onSubmit: (e) => this.submitSummary(e) },
                        React.createElement("b", null, "\u062E\u0644\u0627\u0635\u0647\u0654 \u062F\u0631\u0633"),
                        React.createElement("small", null, "\u0646\u06A9\u0627\u062A \u0645\u0647\u0645\u06CC \u0631\u0627 \u06A9\u0647 \u0627\u0632 \u062F\u0631\u0633 \u06CC\u0627\u062F \u06AF\u0631\u0641\u062A\u06CC \u0628\u0646\u0648\u06CC\u0633."),
                        this.state.summarySent ? React.createElement(Badge, { value: "\u0627\u0631\u0633\u0627\u0644 \u0634\u062F" }) : React.createElement("div", { className: "jsx-fragment" },
                            React.createElement("textarea", { value: this.state.summaryText, onChange: (e) => this.setState({ summaryText: e.target.value }), minLength: 10, maxLength: 5000, rows: 3, placeholder: "\u062E\u0644\u0627\u0635\u0647 \u062F\u0631\u0633 (\u062D\u062F\u0627\u0642\u0644 \u06F1\u06F0 \u0646\u0648\u06CC\u0633\u0647)\u2026" }),
                            React.createElement(Button, { size: "small", type: "submit", kind: "secondary", disabled: this.state.busy }, this.state.busy ? React.createElement("span", { className: "spinner" }) : 'ارسال خلاصه'))),
                    React.createElement(Button, { className: "full", onClick: () => this.props.onSuccess(this.state.result) }, "\u0628\u0627\u0632\u06AF\u0634\u062A \u0628\u0647 \u062F\u0627\u0634\u0628\u0648\u0631\u062F"))))); }
}
const root = document.getElementById('root');
if (root)
    ReactDOM.render(React.createElement(App, null), root);
