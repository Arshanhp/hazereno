let humanPromise: Promise<any> | null = null;

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const exists = Array.from(document.scripts).find(s => s.src.endsWith(src));
    if (exists) { if ((exists as any).dataset.loaded === '1') resolve(); else { exists.addEventListener('load', () => resolve(), { once: true }); exists.addEventListener('error', () => reject(new Error(`بارگذاری ${src} ناموفق بود.`)), { once: true }); } return; }
    const script = document.createElement('script'); script.src = src; script.async = true;
    script.onload = () => { (script as any).dataset.loaded = '1'; resolve(); };
    script.onerror = () => reject(new Error(`کتابخانهٔ محلی بارگذاری نشد: ${src}`));
    document.head.appendChild(script);
  });
}

async function getHuman(): Promise<any> {
  if (humanPromise) return humanPromise;
  humanPromise = (async () => {
    if (!window.Human) await loadScriptOnce('/human/human.js');
    if (!window.Human?.Human) throw new Error('Human.js نصب نیست؛ اسکریپت deploy/fetch_human.sh را اجرا کن.');
    const human = new window.Human.Human({
      backend: 'webgl', modelBasePath: '/human/models/', debug: false,
      face: { enabled: true, detector: { enabled: true, rotation: true, maxDetected: 3, minConfidence: 0.45 }, mesh: { enabled: true }, description: { enabled: false }, iris: { enabled: false }, emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
      hand: { enabled: false }, body: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }
    });
    await human.load(); return human;
  })().catch(error => { humanPromise = null; throw error; });
  return humanPromise;
}

function imageFileToCanvas(file: File, maxSide = 1600): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext('2d');
      if (!context) { URL.revokeObjectURL(url); reject(new Error('مرورگر امکان پردازش عکس را نمی‌دهد.')); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url); resolve(canvas);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('باز کردن تصویر ناموفق بود.')); };
    image.src = url;
  });
}

async function extractFace(file: File): Promise<{ embedding: number[]; model_name: string; dimensions: number; preview: string; quality: any }> {
  if (!window.FaceEngine) await loadScriptOnce('/face-engine.js');
  if (!window.FaceEngine?.extract) throw new Error('موتور ArcFace در صفحه در دسترس نیست.');
  const [human, canvas] = await Promise.all([getHuman(), imageFileToCanvas(file)]);
  const result = await window.FaceEngine.extract(canvas, human);
  return { embedding: result.embedding, model_name: result.model_name, dimensions: result.dimensions, preview: result.aligned_canvas.toDataURL('image/jpeg', 0.82), quality: result.quality };
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a?.length || a.length !== b?.length) throw new Error('ابعاد بردارهای چهره با هم سازگار نیست.');
  let dot=0, aa=0, bb=0;
  for (let i=0;i<a.length;i++){ dot+=a[i]*b[i]; aa+=a[i]*a[i]; bb+=b[i]*b[i]; }
  if (!aa || !bb) throw new Error('بردار چهره معتبر نیست.');
  return Math.max(-1, Math.min(1, dot / Math.sqrt(aa*bb)));
}

function cameraCanvas(video: HTMLVideoElement, maxSide = 1280): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas=document.createElement('canvas'); canvas.width=Math.round(video.videoWidth*scale); canvas.height=Math.round(video.videoHeight*scale);
  const ctx=canvas.getContext('2d'); if(!ctx) throw new Error('ثبت تصویر دوربین امکان‌پذیر نیست.');
  ctx.drawImage(video,0,0,canvas.width,canvas.height); return canvas;
}

function compressedClassPhoto(video: HTMLVideoElement, maxBytes = 540000): string {
  let canvas = cameraCanvas(video);
  for (let i=0;i<4;i++) {
    for(const quality of [0.72,0.62,0.52,0.42]) {
      const data=canvas.toDataURL('image/jpeg',quality);
      if(Math.floor(data.length*0.75)<=maxBytes) return data;
    }
    const smaller=document.createElement('canvas'); smaller.width=Math.max(320,Math.round(canvas.width*.78)); smaller.height=Math.max(240,Math.round(canvas.height*.78));
    const context=smaller.getContext('2d'); if(!context) break; context.drawImage(canvas,0,0,smaller.width,smaller.height); canvas=smaller;
  }
  throw new Error('حجم عکس کلاس بیش از حد است؛ دوباره عکس بگیر.');
}

function faceYaw(result: any): number | null {
  if (!result?.face || result.face.length !== 1) return null;
  const yaw = result.face[0]?.rotation?.angle?.yaw;
  if (!Number.isFinite(yaw)) return null;
  return Math.abs(yaw) <= 3.2 ? yaw * 180 / Math.PI : yaw;
}

function countHandFingers(landmarks: any[]): number | null {
  if (!Array.isArray(landmarks) || landmarks.length !== 21) return null;
  const wrist=landmarks[0]; const pairs=[[4,3],[8,6],[12,10],[16,14],[20,18]]; let count=0;
  for(const [tip,joint] of pairs){
    const pointDist=(p:any)=>Math.hypot(p.x-wrist.x,p.y-wrist.y,(p.z||0)-(wrist.z||0));
    if(pointDist(landmarks[tip])>pointDist(landmarks[joint])*1.08) count++;
  }
  return count;
}
