package br.com.cuidarmais.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle b) {
        registerPlugin(WidgetsPlugin.class);
        super.onCreate(b);
    }
}
