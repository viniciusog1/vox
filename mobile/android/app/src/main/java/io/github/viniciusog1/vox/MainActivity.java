package io.github.viniciusog1.vox;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VoxCallPlugin.class); // antes do super: a ponte nasce no onCreate
        super.onCreate(savedInstanceState);
    }
}
