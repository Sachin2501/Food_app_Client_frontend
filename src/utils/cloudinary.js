const CLOUDINARY_UPLOAD_REGEX = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/i;

const VARIANT_CONFIG = {
  card: {
    width: 400,
    height: 300,
    srcSetWidths: [200, 400, 600],
    sizes: '(max-width: 640px) 100vw, 400px',
  },
  detail: {
    width: 800,
    height: 600,
    srcSetWidths: [400, 800, 1200],
    sizes: '(max-width: 768px) 100vw, 800px',
  },
};

export function isCloudinaryUploadUrl(url) {
  return typeof url === 'string' && CLOUDINARY_UPLOAD_REGEX.test(url.trim());
}

/**
 * Inserts f_auto,q_auto,w_<width> into Cloudinary /image/upload/ URLs.
 * Non-Cloudinary URLs are returned completely untouched.
 */
export function transformCloudinaryUrl(url, width = 400) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  const match = trimmed.match(CLOUDINARY_UPLOAD_REGEX);
  if (!match) return trimmed;

  const [, prefix, rest] = match;
  const targetWidth = Math.max(1, Math.round(Number(width) || 400));
  const transform = `f_auto,q_auto,w_${targetWidth}`;

  // Avoid duplicating if the first path segment is already a Cloudinary transform directive
  const [firstSegment, ...remaining] = rest.split('/');
  const looksLikeTransform =
    firstSegment &&
    !firstSegment.startsWith('v') &&
    /(?:^|,)(?:f_|q_|w_|h_|c_|dpr_|g_)/.test(firstSegment);

  if (looksLikeTransform && remaining.length > 0) {
    return `${prefix}${transform}/${remaining.join('/')}`;
  }

  return `${prefix}${transform}/${rest}`;
}

export function buildCloudinarySrcSet(url, variant = 'card') {
  if (!isCloudinaryUploadUrl(url)) return undefined;
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.card;
  return cfg.srcSetWidths
    .map((w) => `${transformCloudinaryUrl(url, w)} ${w}w`)
    .join(', ');
}

export function getImageVariantConfig(variant = 'card') {
  return VARIANT_CONFIG[variant] || VARIANT_CONFIG.card;
}
