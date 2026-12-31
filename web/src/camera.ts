function cameraError(error: any): string {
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

async function acquireCamera(facing: 'user' | 'environment'): Promise<MediaStream> {
  if (!window.isSecureContext) throw new Error('دوربین به اتصال HTTPS نیاز دارد.');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('این WebView از دوربین زنده پشتیبانی نمی‌کند. تلگرام و Android System WebView را به‌روز کن.');
  const requests: MediaStreamConstraints[] = [
    { audio: false, video: { facingMode: { exact: facing }, width: { ideal: 960 }, height: { ideal: 720 } } },
    { audio: false, video: { facingMode: { ideal: facing } } },
    { audio: false, video: true }
  ];
  for (let i = 0; i < requests.length; i++) {
    try { return await navigator.mediaDevices.getUserMedia(requests[i]); }
    catch (error) {
      const name = (error as any)?.name;
      if (i === requests.length - 1 || !['OverconstrainedError', 'NotFoundError', 'TypeError'].includes(name)) {
        throw new Error(cameraError(error));
      }
    }
  }
  throw new Error('دوربین باز نشد.');
}

function releaseCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach(track => track.stop());
}

async function showCamera(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  // Android WebView needs a muted inline video attached to the DOM before playback.
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  if (video.srcObject !== stream) video.srcObject = stream;
  let timer: number;
  let cleanup = () => {};
  try {
    await Promise.race([
      (async () => {
        await video.play();
        if (video.readyState >= 2 && video.videoWidth > 0) return;
        await new Promise<void>((resolve, reject) => {
          const onFrame = () => { if (video.videoWidth > 0) { cleanup(); resolve(); } };
          const onError = () => { cleanup(); reject(new Error('تصویر دوربین دریافت نشد.')); };
          cleanup = () => {
            video.removeEventListener('loadeddata', onFrame);
            video.removeEventListener('error', onError);
          };
          video.addEventListener('loadeddata', onFrame);
          video.addEventListener('error', onError);
        });
      })(),
      new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('دوربین روشن شد ولی تصویر دریافت نشد. دوربین را ببند و دوباره فعال کن.')), 12000); })
    ]);
  } catch (error) {
    video.srcObject = null;
    releaseCamera(stream);
    throw new Error(cameraError(error));
  } finally { cleanup(); window.clearTimeout(timer); }
}
