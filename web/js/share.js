// Spiel weitergeben: Download-Link verschicken oder (in der App) die APK-Datei selbst senden.

import { bridge, callNative } from './native.js';

/** Immer die neueste veröffentlichte Version (Release „latest“, siehe .github/workflows/android.yml). */
export const APK_URL = 'https://github.com/vb-roughus/sterneversenken/releases/download/latest/sterneversenken.apk';
const SUBJECT = 'Sterne versenken – Raumschlacht für zwei';

/** Nachricht mit Download-Link; name: eigenes Rufzeichen, damit die Freunde einen im Spiel finden. */
export function linkMessage(name = '') {
  const me = name ? `\nDu findest mich im Spiel als „${name}“.\n` : '';
  return (
    'Lust auf eine Raumschlacht? 🚀\n' +
    '„Sterne versenken“ – Schiffe versenken im Weltall für zwei Android-Handys, ' +
    'direkt von Handy zu Handy, ohne Internet und ohne Konto.\n' +
    me +
    `\nApp herunterladen:\n${APK_URL}\n\n` +
    'Die Datei öffnen und die Installation erlauben, falls Android danach fragt.'
  );
}

export const APK_MESSAGE =
  '„Sterne versenken“ – die App zum Installieren. Datei öffnen und die Installation erlauben, falls Android danach fragt.';

/** Kann die App sich selbst als Datei verschicken? (Nur in der Android-App.) */
export const canShareApk = () => !!bridge && callNative('canShareApk', [], false) === true;

/**
 * Link teilen. Ergebnis: 'native' (Android-Teilen-Dialog), 'web' (Teilen des Browsers),
 * 'copied' (in die Zwischenablage kopiert), 'cancelled' oder 'failed'.
 */
export async function shareLink(name) {
  const text = linkMessage(name);
  if (bridge && typeof bridge.shareText === 'function') {
    callNative('shareText', [SUBJECT, text]);
    return 'native';
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: SUBJECT, text });
      return 'web';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Die App selbst als APK-Datei senden (Android-Teilen-Dialog, z. B. Quick Share oder Bluetooth). */
export function shareApk() {
  callNative('shareApk', [APK_MESSAGE]);
}
