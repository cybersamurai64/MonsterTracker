// A telefon 3–12 MB-os képeiből kb. 200–400 KB-os JPEG és egy naptárba való bélyegkép készül.

export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

const PHOTO_MAX = 1440;
const THUMB_MAX = 320;

function draw(source, max) {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Szándékosan nem canvas.toBlob: azt a Chrome üresjáratra halasztja, és így a mentésre
// olykor egy teljes másodpercet kellene várni.
function toJpeg(canvas, quality) {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('A kép tömörítése nem sikerült.');
  return fromBase64(dataUrl.slice(dataUrl.indexOf(',') + 1));
}

export async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    // <img>-en keresztül a böngésző az EXIF szerinti elforgatást is elvégzi.
    const img = new Image();
    img.src = url;
    await img.decode();
    const large = draw(img, PHOTO_MAX);
    return { photo: toJpeg(large, 0.82), thumb: toJpeg(draw(large, THUMB_MAX), 0.75) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
