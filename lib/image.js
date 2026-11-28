// Photo checks (Module 7: never trust what the browser sends).
// The browser sends the photo as a "data URL": text like  data:image/jpeg;base64,/9j/4AAQ...
// We check the type, the size and the first bytes of the file before storing anything.
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB after decoding
const MAX_TEXT = Math.ceil(MAX_BYTES * 1.4); // base64 text is about 1.33x bigger than the file

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function looksLike(type, b) {
  if (type === 'image/jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'image/png') return b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (type === 'image/webp') {
    return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

// Returns { buffer, contentType, ext } or null when the photo is not acceptable.
function parseImage(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_TEXT) return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const match = /^data:(image\/(?:jpeg|png|webp));base64$/.exec(header);
  if (!match) return null;
  const contentType = match[1];
  const body = dataUrl.slice(comma + 1);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return null;
  const buffer = Buffer.from(body, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_BYTES) return null;
  if (!looksLike(contentType, buffer)) return null;
  return { buffer, contentType, ext: TYPES[contentType] };
}

// "https://xxx.supabase.co/storage/v1/object/public/item-images/<path>"  ->  "<path>"
function pathFromUrl(url) {
  if (typeof url !== 'string') return null;
  const marker = '/item-images/';
  const at = url.indexOf(marker);
  return at < 0 ? null : decodeURIComponent(url.slice(at + marker.length));
}

module.exports = { parseImage, pathFromUrl, MAX_BYTES };
