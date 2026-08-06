// Static-demo backend: the REAL messaging service, bundled to run inside the tab.
// GitHub Pages has no server, so chat.html falls back to this — same contract, same code paths,
// just no network in between (and therefore no cross-device sync; switch identities to play both
// sides). node:crypto is aliased to the browser shim at build time, exactly as the night demo does.
import { createMessaging, seedDemoChat, type Messaging } from "@funtog/messaging";

declare global {
  interface Window { __funtogChat?: { messaging: Messaging; seededGroupId?: string } }
}

const messaging = createMessaging({ secret: "funtog-static-demo" });

export const ready: Promise<{ messaging: Messaging; seededGroupId?: string }> = seedDemoChat(messaging).then((seed) => {
  const handle = { messaging, seededGroupId: seed?.groupId };
  window.__funtogChat = handle;
  return handle;
});

export { messaging };
