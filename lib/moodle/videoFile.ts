/** Saving a lesson's video (docs/VIDEO.md): what is accepted, and the name it gets. */
export const VIDEO_HOST = 'colmanstreaming.openapp.co.il';
export const VIDEO_ORIGIN = `https://${VIDEO_HOST}/*`;

/** What the video page gave, if it is an MP4 on the college's video server, and nothing else. */
export function videoAddress(src: unknown) {
  try {
    const url = new URL(String(src));
    const ok = url.protocol === 'https:' && url.host === VIDEO_HOST && /\.mp4$/i.test(url.pathname);
    url.hash = '';
    return ok ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** `course - date - view.mp4`, without what a file name can't hold. */
export function videoName(parts: (string | undefined)[], extension = 'mp4') {
  const name = parts
    .map((part) =>
      (part ?? '')
        // Control and direction marks too: they can turn a name around.
        .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' - ')
    .replace(/^[. ]+/, '');
  return `${[...name].slice(0, 150).join('') || 'video'}.${extension}`;
}

/** The header that makes Chrome save the file under this name. */
export const attachment = (name: string) =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(
    /['()]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )}`;
