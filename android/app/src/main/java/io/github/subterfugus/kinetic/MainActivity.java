package io.github.subterfugus.kinetic;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KineticNativePlugin.class);
        // Recreated after Android stopped the app in the background: the intent is the one that first opened it, and a widget
        // tap in it (say + Water) was handled then. KineticNativePlugin.handleOnNewIntent handles fresh widget taps.
        if (savedInstanceState != null) getIntent().removeExtra(WidgetActions.EXTRA);
        super.onCreate(savedInstanceState);

        // Back closes an open dialog, focus mode or menu first (window.kineticBack in dist/native.js),
        // then steps back through journal pages, then leaves the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge().getWebView();
                webView.evaluateJavascript("typeof kineticBack === 'function' && kineticBack()", handled -> {
                    if ("true".equals(handled)) return;
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                });
            }
        });
    }
}
