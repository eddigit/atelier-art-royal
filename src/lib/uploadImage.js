// Image upload shared by every admin form: shrink in the browser, then send.
const API_URL = import.meta.env.VITE_API_URL || '';
const MAX_SIDE = 1600;

const toBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));

async function shrink(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch {
      throw new Error("Format d'image non lisible : utilisez une photo JPG, PNG ou WebP");
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let blob = await toBlob(canvas, 'image/webp');
    if (blob?.type !== 'image/webp') {
      // Safari cannot encode WebP: JPEG on a white background
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blob = await toBlob(canvas, 'image/jpeg');
    }
    if (!blob) throw new Error("L'image n'a pas pu être préparée");
    return blob;
  } finally {
    URL.revokeObjectURL(src);
  }
}

export async function uploadImage({ file }) {
  const blob = await shrink(file);
  const token = localStorage.getItem('auth_token');
  const response = await fetch(`${API_URL}/api/integrations/upload-file`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: blob,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "L'image n'a pas pu être enregistrée");
  if (!data.file_url) throw new Error("L'image n'a pas été enregistrée");
  return data;
}
