package io.github.viniciusog1.vox;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Ponte da página para o CallService: VoxCall.start({ title, text }) ao entrar na voz (depois
// que o microfone abriu) e VoxCall.stop() ao sair. Usado por src/renderer/app-call.js.
@CapacitorPlugin(name = "VoxCall")
public class VoxCallPlugin extends Plugin {
    private static final int NOTIFICATIONS_REQUEST = 4201;

    @PluginMethod
    public void start(PluginCall call) {
        Context context = getContext();
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Sem permissão de microfone");
            return;
        }
        // Android 13+: sem esta permissão a notificação some, mas o serviço segura a chamada igual.
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFICATIONS_REQUEST);
        }
        Intent intent = new Intent(context, CallService.class)
            .putExtra(CallService.EXTRA_TITLE, call.getString("title", "Em chamada no Vox"))
            .putExtra(CallService.EXTRA_TEXT, call.getString("text", ""));
        try {
            ContextCompat.startForegroundService(context, intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Não foi possível manter a chamada em segundo plano", e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), CallService.class));
        call.resolve();
    }

    // App fechado de vez: não deixa a notificação de chamada para trás.
    @Override
    protected void handleOnDestroy() {
        getContext().stopService(new Intent(getContext(), CallService.class));
    }
}
