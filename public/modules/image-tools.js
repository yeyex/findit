// Shrinks a photo on the user's phone BEFORE uploading it (saves data, and keeps it under the 2 MB limit).
// Returns a JPEG "data URL" string. Works with any photo the browser can open.

function loadBitmap(file) {
  if (window.createImageBitmap) {
    return createImageBitmap(file).catch(() => readWithImageTag(file));
  }
  return readWithImageTag(file);
}

// Fallback for older browsers: read the file as text, then open it in an <img>.
function readWithImageTag(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read-failed'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode-failed'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function draw(source, maxSide, quality) {
  const width = source.width;
  const height = source.height;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff'; // PNG with see-through parts becomes white, not black
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function resizeImage(file) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('Choose a photo (JPG, PNG or WEBP).');
  }
  let source;
  try {
    source = await loadBitmap(file);
  } catch {
    throw new Error('This photo type is not supported. Try a JPG or PNG photo.');
  }
  // First try: big enough to be clear. If still too large, shrink more.
  const attempts = [[1024, 0.8], [800, 0.7], [600, 0.6]];
  let result = '';
  for (const [side, quality] of attempts) {
    result = draw(source, side, quality);
    if (result.length < 1300000) break;
  }
  if (source.close) source.close();
  if (result.length >= 1300000) throw new Error('This photo is too large. Try a smaller one.');
  return result;
}
