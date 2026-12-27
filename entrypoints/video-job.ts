/**
 * Injected into Moodle's video tab for the smaller copy or the sound, so that the parts of the file
 * are asked for by Moodle's own page. The video's address is never saved or logged.
 */
import { convert } from '../lib/moodle/videoConvert';
import { PORT, type Note, type Start } from '../lib/moodle/videoRate';
import { t } from '../lib/page';

export default defineUnlistedScript(() => {
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT) return;
    const stop = new AbortController();
    // The dashboard cancelled, or was closed.
    port.onDisconnect.addListener(() => stop.abort());
    const send = (note: Note) => {
      if (!stop.signal.aborted) port.postMessage(note);
    };
    port.onMessage.addListener((start: Start) => {
      let sent = 0;
      let of = 1;
      // No timers: a hidden tab slows them down. The number of parts is never held back.
      const progress = (done: number, parts = 1) => {
        if (parts === of && Date.now() - sent < 500) return;
        of = parts;
        sent = Date.now();
        send({ type: 'progress', done, ...(of > 1 && { part: start.part, of }) });
      };
      // A tab that holds a lock is not frozen. Shared: the job of a second dashboard must not wait.
      void navigator.locks.request(PORT, { mode: 'shared' }, async () => {
        try {
          const result = await convert(start, progress, stop.signal);
          if (!(result instanceof Uint8Array)) return send(result);
          save(result, start, of);
          send({ type: 'done', bytes: result.byteLength, part: start.part, of });
        } catch {
          send({ type: 'failed' });
        }
      });
    });
  });
});

function save(file: Uint8Array<ArrayBuffer>, { kind, name, part }: Start, of: number) {
  const type = kind === 'sound' ? 'audio/mp4' : 'video/mp4';
  const link = document.createElement('a');
  // Not revoked: the tab is closed a little later, and the address goes with it.
  link.href = URL.createObjectURL(new Blob([file], { type }));
  // After the whole name: `videoName` may have cut it, and the part must not be lost.
  const which = `${t('jobPart')} ${part} ${t('recOf')} ${of}`;
  link.download = of > 1 ? name.replace(/\.mp4$/, ` - ${which}.mp4`) : name;
  document.body.append(link);
  link.click();
  link.remove();
}
