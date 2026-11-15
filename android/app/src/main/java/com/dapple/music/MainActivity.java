package com.dapple.music;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // BrowserRouter stores its entry index in history.state.idx (0 = home).
    private static final String GO_BACK_OR_EXIT =
            "(function(){var s=window.history.state;"
                    + "if(s&&typeof s.idx==='number'&&s.idx>0){window.history.back();return 'back';}"
                    + "return 'exit';})()";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge != null ? bridge.getWebView() : null;
                if (webView == null) {
                    exit();
                    return;
                }
                webView.evaluateJavascript(GO_BACK_OR_EXIT, value -> {
                    if (value == null || !value.contains("back")) exit();
                });
            }

            private void exit() {
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        });
    }
}
