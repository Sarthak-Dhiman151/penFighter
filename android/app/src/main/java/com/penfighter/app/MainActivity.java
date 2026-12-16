package com.penfighter.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Pen fights are turn-based and players take their time lining up a shot,
        // so don't let the display sleep mid-match. The flag only applies while
        // this window is visible, so the screen can still time out when the app is
        // backgrounded.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
