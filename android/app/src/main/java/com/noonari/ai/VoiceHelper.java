package com.noonari.ai;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.ArrayList;
import java.util.Locale;

/**
 * Handles Android SpeechRecognizer (with RecognizerIntent fallback for older devices)
 * and TextToSpeech for Urdu, Roman Urdu, Saraiki, and English voice chat.
 */
public class VoiceHelper {
    public interface Listener {
        void onVoicePartial(String text);
        void onVoiceResult(String text);
        void onVoiceError(String message);
        void onTtsDone();
    }

    public static final int REQUEST_CODE_SPEECH_DIALOG = 2002;

    private final Activity activity;
    private final Listener listener;
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingLocale = "ur-PK";

    public VoiceHelper(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        initTts();
    }

    private void initTts() {
        tts = new TextToSpeech(activity.getApplicationContext(), status -> {
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {}

                    @Override
                    public void onDone(String utteranceId) {
                        activity.runOnUiThread(listener::onTtsDone);
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String utteranceId) {
                        activity.runOnUiThread(listener::onTtsDone);
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        activity.runOnUiThread(listener::onTtsDone);
                    }
                });
            }
        });
    }

    public String getPendingLocale() {
        return pendingLocale;
    }

    public void startListening(String localeTag) {
        pendingLocale = (localeTag == null || localeTag.trim().isEmpty()) ? "ur-PK" : localeTag.trim();
        stopSpeaking();

        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            launchSystemSpeechDialog(pendingLocale);
            return;
        }

        destroyRecognizer();
        try {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(activity);
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {}

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onError(int error) {
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        listener.onVoiceError("Awaz samajh nahi aayi. Dobara koshish karein.");
                    } else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                        listener.onVoiceError("Microphone permission allow karein.");
                    } else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
                        listener.onVoiceError("Internet connection check karein.");
                    } else if (error == SpeechRecognizer.ERROR_CLIENT) {
                        // Silent cancel
                        listener.onVoiceError("");
                    } else {
                        launchSystemSpeechDialog(pendingLocale);
                    }
                }

                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                    listener.onVoiceResult(text);
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty()) {
                        listener.onVoicePartial(matches.get(0));
                    }
                }

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, pendingLocale);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechRecognizer.startListening(intent);
        } catch (Exception e) {
            launchSystemSpeechDialog(pendingLocale);
        }
    }

    private void launchSystemSpeechDialog(String localeTag) {
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag);
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Noonari AI — Bolein...");
            activity.startActivityForResult(intent, REQUEST_CODE_SPEECH_DIALOG);
        } catch (Exception e) {
            listener.onVoiceError("Is phone par speech recognition available nahi hai.");
        }
    }

    public void handleDialogResult(int resultCode, Intent data) {
        if (resultCode == Activity.RESULT_OK && data != null) {
            ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
            listener.onVoiceResult(text);
        } else {
            listener.onVoiceError("");
        }
    }

    public void stopListening() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
                speechRecognizer.cancel();
            } catch (Exception ignored) {}
        }
    }

    public void speak(String text, String localeTag, float rate) {
        if (!ttsReady || tts == null || text == null || text.trim().isEmpty()) {
            listener.onTtsDone();
            return;
        }
        Locale preferred = Locale.forLanguageTag((localeTag == null || localeTag.isEmpty()) ? "ur-PK" : localeTag);
        int avail = tts.isLanguageAvailable(preferred);
        if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
            // Try Hindi (closest widely installed voice for Roman/Urdu script fallback) then English
            Locale ur = new Locale("ur");
            if (tts.isLanguageAvailable(ur) >= TextToSpeech.LANG_AVAILABLE) {
                tts.setLanguage(ur);
            } else {
                tts.setLanguage(Locale.US);
            }
        } else {
            tts.setLanguage(preferred);
        }
        float safeRate = Math.max(0.6f, Math.min(1.6f, rate));
        tts.setSpeechRate(safeRate);
        String utteranceId = "noonari_" + System.currentTimeMillis();
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
    }

    public void stopSpeaking() {
        if (tts != null) {
            try {
                tts.stop();
            } catch (Exception ignored) {}
        }
    }

    private void destroyRecognizer() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
    }

    public void release() {
        destroyRecognizer();
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
        ttsReady = false;
    }
}
