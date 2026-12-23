// The one seam between the game and the iOS app. In a browser `native` stays null and nothing
// here loads; inside the app, initNative() pulls in the Capacitor side as a separate chunk.
export const isNative = !!globalThis.Capacitor?.isNativePlatform?.();

// Where shared links point: inside the app, location.href is a private capacitor:// address.
export const WEB_URL = 'https://charkwayteow1.github.io/physics-mayhem/';

export let native = null;

export async function initNative() {
  if (!isNative) return null;
  const { createNative } = await import('./native.js');
  native = await createNative();
  return native;
}

// Browser vibration API, or the iPhone's haptic engine. Same pattern format for both.
export function vibrate(pattern) {
  if (native) native.haptic(pattern);
  else globalThis.navigator?.vibrate?.(pattern);
}
