package com.penfighter.app;

import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.penfighter.app.net.PenNetPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Registered before super.onCreate so the bridge picks it up: this is the
        // local-only plugin that runs the NSD + TCP transport for LAN matches.
        registerPlugin(PenNetPlugin.class);
        super.onCreate(savedInstanceState);
        // Pen fights are turn-based and players take their time lining up a shot,
        // so don't let the display sleep mid-match. The flag only applies while
        // this window is visible, so the screen can still time out when the app is
        // backgrounded.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideStatusBar();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Immersive mode gets undone whenever the window regains focus - coming
        // back from the notification shade, an app switch, a permission dialog -
        // so re-assert it rather than assume the call from onCreate stuck.
        if (hasFocus) {
            hideStatusBar();
        }
    }

    /**
     * Keep the status bar off the desk. Android 15+ enforces edge-to-edge for
     * targetSdk 35+, which makes the bar transparent instead of pushing the
     * layout down, so without this the clock and battery icon are drawn on top of
     * the game. Hiding it outright reclaims that strip; a swipe from the top edge
     * brings it back transiently and it then goes away again.
     *
     * <p>The navigation bar is deliberately left alone so there is always an
     * obvious way out of the app.
     */
    private void hideStatusBar() {
        Window window = getWindow();
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        controller.hide(WindowInsetsCompat.Type.statusBars());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
