import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.penfighter.app',
  appName: 'PEN FIGHT',
  webDir: 'dist',
  android: {
    // Match the page theme so the WebView never flashes white before the first
    // paint of the game's ink-coloured background.
    backgroundColor: '#142242',
    // The game implements its own pinch-zoom camera on pointer events; letting the
    // WebView zoom the document as well would fight it.
    zoomEnabled: false,
    // Everything is https://localhost-served or inlined, so there is no reason to
    // ever permit http:// subresources.
    allowMixedContent: false,
  },
};

export default config;
