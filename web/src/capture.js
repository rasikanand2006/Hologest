// Webcam capture with getUserMedia. The video element is the input for MediaPipe.

export async function startCamera(video, { width = 1280, height = 720, fps = 30 } = {}) {
  stopCamera(video);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: 'user',
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: fps, max: fps },
    },
  });
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  const settings = stream.getVideoTracks()[0].getSettings();
  return {
    width: video.videoWidth,
    height: video.videoHeight,
    fps: settings.frameRate ?? fps,
    label: stream.getVideoTracks()[0].label,
  };
}

export function stopCamera(video) {
  const s = video.srcObject;
  if (s) for (const t of s.getTracks()) t.stop();
  video.srcObject = null;
}
