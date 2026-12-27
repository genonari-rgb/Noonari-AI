# Keep JavaScript bridge methods exposed to WebView
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.noonari.ai.MainActivity$NoonariBridge {
    public *;
}
