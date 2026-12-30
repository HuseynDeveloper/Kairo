# Keep ML Kit & Firebase ComponentRegistrar constructors from R8 stripping
-keep class com.google.mlkit.** { *; }
-keep class com.google.firebase.components.** { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar {
    public <init>();
}
-keepclassmembers class * implements com.google.firebase.components.ComponentRegistrar {
    public <init>();
}
-keep class dev.steenbakker.mobile_scanner.** { *; }
-dontwarn com.google.mlkit.**
