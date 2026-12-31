/* Human.js detection -> quality -> 5-point alignment -> configured ONNX encoder. */
(() => {
  "use strict";
  const HUMAN_BASE = "/human/";
  const ORT_BASE = "/onnxruntime/";
  const SIZE = 112;
  const MAX_SIDE = 1600;
  // Standard ArcFace 112x112 landmark template: left eye, right eye, nose, left mouth, right mouth.
  const TEMPLATE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
  let ortApi = null;
  let sessionPromise = null;
  let contractPromise = null;

  function getContract() {
    if (!contractPromise) contractPromise = (async () => {
      const response = await fetch("/api/face-model", { cache: "no-store" });
      if (!response.ok) throw new Error("دریافت تنظیمات مدل چهره ناموفق بود.");
      const model = await response.json();
      if (!model.id || !/^\/models\/face\/[a-zA-Z0-9_.-]+\.onnx$/.test(model.url) ||
          ![128, 512].includes(model.dimensions) || !["arcface", "rgb255"].includes(model.normalization)) {
        throw new Error("تنظیمات مدل چهره معتبر نیست.");
      }
      return Object.freeze(model);
    })().catch(error => { contractPromise = null; throw error; });
    return contractPromise;
  }

  const loadScript = src => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src; script.onload = resolve;
    script.onerror = () => reject(new Error("کتابخانهٔ محلی بارگذاری نشد: " + src));
    document.head.appendChild(script);
  });

  async function initRuntime() {
    if (sessionPromise) return sessionPromise;
    sessionPromise = (async () => {
      if (!window.ort) await loadScript(ORT_BASE + "ort.min.js");
      ortApi = window.ort;
      ortApi.env.wasm.wasmPaths = ORT_BASE;
      ortApi.env.wasm.numThreads = 1;
      ortApi.env.wasm.proxy = false;
      const model = await getContract();
      const response = await fetch(model.url, { cache: "no-cache" });
      if (!response.ok) throw new Error("فایل مدل چهره روی سرور نصب نشده است.");
      const modelBuffer = await response.arrayBuffer();
      if (model.sha256) {
        if (!globalThis.crypto?.subtle) throw new Error("بررسی امنیت فایل مدل به HTTPS نیاز دارد.");
        const hash = await crypto.subtle.digest("SHA-256", modelBuffer);
        const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
        if (hex !== model.sha256) throw new Error("فایل مدل با نسخهٔ تأییدشده مطابقت ندارد.");
      }
      const session = await ortApi.InferenceSession.create(modelBuffer, { executionProviders: ["wasm"] });
      if (!session.inputNames?.length || !session.outputNames?.length) throw new Error("ساختار ورودی/خروجی مدل ArcFace معتبر نیست.");
      const input = session.inputMetadata?.[0]?.dimensions;
      if (input && input.length === 4 && input[1] > 0 && input[1] !== 3) throw new Error("تعداد کانال‌های ورودی مدل ArcFace پشتیبانی نمی‌شود.");
      return session;
    })().catch(error => { sessionPromise = null; throw error; });
    return sessionPromise;
  }

  function imageToCanvas(input) {
    if (input instanceof HTMLCanvasElement) {
      const scale = Math.min(1, MAX_SIDE / Math.max(input.width, input.height));
      if (scale === 1) return input;
      const c = document.createElement("canvas"); c.width = Math.round(input.width * scale); c.height = Math.round(input.height * scale);
      c.getContext("2d", { willReadFrequently: true }).drawImage(input, 0, 0, c.width, c.height); return c;
    }
    const w = input.videoWidth || input.naturalWidth || input.width;
    const h = input.videoHeight || input.naturalHeight || input.height;
    if (!w || !h) throw new Error("تصویر هنوز آماده نیست.");
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d", { willReadFrequently: true }).drawImage(input, 0, 0, c.width, c.height); return c;
  }

  function meanLandmark(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function fivePoints(mesh) {
    if (!mesh || mesh.length < 468) throw new Error("نقاط چهره کامل تشخیص داده نشد؛ عکس روبه‌رو بگیر.");
    return [meanLandmark(mesh[33], mesh[133]), meanLandmark(mesh[362], mesh[263]), [mesh[1][0], mesh[1][1]], [mesh[61][0], mesh[61][1]], [mesh[291][0], mesh[291][1]]];
  }

  // Least-squares similarity transform (uniform scale + rotation + translation).
  function similarityTransform(src, dst) {
    const n = src.length; let sx=0, sy=0, dx=0, dy=0;
    for (let i=0;i<n;i++){ sx+=src[i][0]; sy+=src[i][1]; dx+=dst[i][0]; dy+=dst[i][1]; }
    sx/=n; sy/=n; dx/=n; dy/=n;
    let num1=0,num2=0,den=0;
    for(let i=0;i<n;i++){ const x=src[i][0]-sx,y=src[i][1]-sy,u=dst[i][0]-dx,v=dst[i][1]-dy; num1+=x*u+y*v; num2+=x*v-y*u; den+=x*x+y*y; }
    if (den < 1e-8) throw new Error("هم‌ترازسازی چهره ناموفق بود؛ دوباره عکس بگیر.");
    const a=num1/den,b=num2/den;
    return {a,b,e:dx-(a*sx-b*sy),f:dy-(b*sx+a*sy)};
  }
  function alignFace(canvas, points) {
    const t = similarityTransform(points, TEMPLATE), out = document.createElement("canvas");
    out.width=out.height=SIZE;
    const ctx=out.getContext("2d", { willReadFrequently: true }); ctx.imageSmoothingQuality="high";
    ctx.setTransform(t.a,t.b,-t.b,t.a,t.e,t.f); ctx.drawImage(canvas,0,0); ctx.setTransform(1,0,0,1,0,0);
    return out;
  }
  function angleDegrees(value) {
    if (!Number.isFinite(value)) return 0;
    return Math.abs(value) <= Math.PI * 1.1 ? value * 180 / Math.PI : value;
  }
  function qualityCheck(aligned, face, faceCount) {
    const { data } = aligned.getContext("2d", { willReadFrequently: true }).getImageData(0,0,SIZE,SIZE);
    const gray=new Float32Array(SIZE*SIZE); let brightness=0;
    for(let i=0;i<gray.length;i++){ gray[i]=0.299*data[i*4]+0.587*data[i*4+1]+0.114*data[i*4+2]; brightness+=gray[i]; }
    brightness/=gray.length;
    let sum=0,sum2=0,n=0;
    for(let y=1;y<SIZE-1;y++) for(let x=1;x<SIZE-1;x++) { const i=y*SIZE+x; const lap=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-SIZE]-gray[i+SIZE]; sum+=lap;sum2+=lap*lap;n++; }
    const blur=Math.max(0,sum2/n-(sum/n)**2);
    const box=face.box || [0,0,0,0]; const faceSize=Math.min(Number(box[2])||0,Number(box[3])||0);
    const angles=face.rotation?.angle || {};
    const yaw=angleDegrees(Number(angles.yaw)||0), pitch=angleDegrees(Number(angles.pitch)||0), roll=angleDegrees(Number(angles.roll)||0);
    const confidence=Number(face.faceScore ?? face.boxScore ?? face.score ?? 0);
    const issues=[];
    if(faceCount!==1) issues.push("باید دقیقاً یک چهره در عکس باشد.");
    if(faceSize<110) issues.push("صورت کوچک است؛ گوشی را نزدیک‌تر بگیر.");
    if(blur<35) issues.push("عکس تار است؛ گوشی را ثابت نگه دار و دوباره بگیر.");
    if(brightness<50) issues.push("نور عکس کم است؛ رو به نور بایست.");
    if(brightness>215) issues.push("نور عکس بیش از حد است؛ از نور مستقیم دور شو.");
    if(Math.abs(yaw)>18) issues.push("صورت به چپ یا راست چرخیده؛ مستقیم به دوربین نگاه کن.");
    if(Math.abs(pitch)>18) issues.push("سر را بالا یا پایین نگیر؛ مستقیم نگاه کن.");
    if(Math.abs(roll)>15) issues.push("سرت را صاف نگه دار.");
    if(confidence<0.65) issues.push("اطمینان تشخیص چهره پایین است؛ عکس واضح‌تری بگیر.");
    return {ok:issues.length===0,issues,face_size_px:Math.round(faceSize),blur_score:Math.round(blur),brightness:Math.round(brightness),yaw:Math.round(yaw),pitch:Math.round(pitch),roll:Math.round(roll),confidence};
  }
  function preprocess(aligned, normalization) {
    const { data } = aligned.getContext("2d", { willReadFrequently: true }).getImageData(0,0,SIZE,SIZE);
    const plane=SIZE*SIZE,out=new Float32Array(3*plane);
    for(let i=0;i<plane;i++){
      const scale = value => normalization === "rgb255" ? value : (value-127.5)/127.5;
      out[i]=scale(data[i*4]);
      out[plane+i]=scale(data[i*4+1]);
      out[2*plane+i]=scale(data[i*4+2]);
    }
    return out;
  }
  function normalize(vector) {
    let norm=0; for(const x of vector) norm+=x*x; norm=Math.sqrt(norm);
    if(!Number.isFinite(norm)||norm<1e-12) throw new Error("مدل ArcFace بردار چهرهٔ معتبر تولید نکرد.");
    return Array.from(vector,x=>x/norm);
  }

  async function extract(input, human) {
    if(!human || typeof human.detect!=="function") throw new Error("مدل تشخیص چهره آماده نیست.");
    const canvas=imageToCanvas(input);
    const detected=await human.detect(canvas);
    const faces=Array.isArray(detected.face) ? detected.face : [];
    if(faces.length!==1) throw new Error(faces.length===0 ? "چهره پیدا نشد؛ صورت را کامل و واضح در کادر بگیر." : "چند چهره در عکس دیده شد؛ فقط یک نفر باید داخل کادر باشد.");
    const face=faces[0];
    if(!face.mesh || face.mesh.length<468) throw new Error("نقاط کامل چهره تشخیص داده نشد؛ روبه‌روی دوربین و در نور کافی عکس بگیر.");
    const aligned=alignFace(canvas,fivePoints(face.mesh));
    const quality=qualityCheck(aligned,face,faces.length);
    if(!quality.ok) throw new Error(quality.issues.join(" "));
    const model=await getContract();
    const session=await initRuntime();
    const tensor=new ortApi.Tensor("float32",preprocess(aligned,model.normalization),[1,3,SIZE,SIZE]);
    const output=await session.run({[session.inputNames[0]]:tensor});
    const raw=output[session.outputNames[0]].data;
    if(!raw || raw.length!==model.dimensions) throw new Error("ابعاد خروجی مدل با تنظیمات سرور مطابقت ندارد.");
    const embedding=normalize(raw);
    return {embedding,model_name:model.id,dimensions:embedding.length,quality,aligned_canvas:aligned};
  }

  window.FaceEngine = Object.freeze({ extract, init: initRuntime, getContract });
})();
