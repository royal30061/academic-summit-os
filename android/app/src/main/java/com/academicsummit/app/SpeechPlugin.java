package com.academicsummit.app;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;

/**
 * Academic Summit - Zuma's voice in the Android app.
 * The WebView has no speechSynthesis, so Zuma reads aloud through the phone's own text-to-speech engine.
 * JS: Capacitor.registerPlugin('Speech'): speak({text, rate, pitch}), stop(), isAvailable(); event "end" when the phrase finishes.
 * No network, no extra permission. (Android 11+ needs the TTS_SERVICE entry under <queries> in AndroidManifest.xml.)
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {
    private TextToSpeech tts;
    private volatile boolean ready = false;
    private String pendingText = null;
    private float rate = 0.98f;
    private float pitch = 1.05f;

    @Override
    public void load() {
        try {
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                if (status != TextToSpeech.SUCCESS) { ready = false; return; }
                chooseVoice();
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }
                    @Override public void onDone(String utteranceId) { notifyListeners("end", new JSObject()); }
                    @Override public void onError(String utteranceId) { notifyListeners("end", new JSObject()); }
                });
                ready = true;
                if (pendingText != null) { String t = pendingText; pendingText = null; speakNow(t); }
            });
        } catch (Exception e) {
            ready = false;
        }
    }

    /** English with a Nigerian accent if the phone has it, then British, then American, then any English. */
    private void chooseVoice() {
        Locale[] prefs = { Locale.forLanguageTag("en-NG"), Locale.UK, Locale.US, Locale.forLanguageTag("en") };
        for (Locale l : prefs) {
            int r = tts.isLanguageAvailable(l);
            if (r >= TextToSpeech.LANG_AVAILABLE) { tts.setLanguage(l); return; }
        }
    }

    private void speakNow(String text) {
        tts.setSpeechRate(rate);
        tts.setPitch(pitch);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "zuma");
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) { call.reject("Nothing to say."); return; }
        Float r = call.getFloat("rate"); if (r != null) rate = Math.max(0.5f, Math.min(r, 1.5f));
        Float p = call.getFloat("pitch"); if (p != null) pitch = Math.max(0.5f, Math.min(p, 1.5f));
        int max = TextToSpeech.getMaxSpeechInputLength();
        if (text.length() > max) text = text.substring(0, max);
        if (tts == null) { call.reject("Speech is not available on this phone."); return; }
        if (!ready) { pendingText = text; call.resolve(); return; }   // engine still starting: say it as soon as it is ready
        speakNow(text);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        pendingText = null;
        if (tts != null) tts.stop();
        call.resolve();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject o = new JSObject();
        o.put("available", ready);
        call.resolve(o);
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) { tts.stop(); tts.shutdown(); tts = null; }
    }
}
