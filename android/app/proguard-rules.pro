# Keep JavascriptInterface bridge methods intact if minification is later enabled
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
