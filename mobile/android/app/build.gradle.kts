import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Release signing from keystore.properties beside this project (never committed): storeFile, storePassword, keyAlias,
// keyPassword. Without it a release build is left unsigned.
val signing = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "cn.tdharness.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "cn.tdharness.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = (project.findProperty("tdhVersionCode") as String?)?.toInt() ?: 1
        versionName = "1.3"
    }

    signingConfigs {
        if (signing.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    // company-phone-bind-v1: CellsTest runs Cells.kt on the JVM against real TLS servers (scripts/prove-phone-cells.sh);
    // its lines go to build/cells-test.out as well as the console.
    testOptions {
        unitTests.all {
            it.environment("TDH_CELLS_OUT", layout.buildDirectory.file("cells-test.out").get().asFile.path)
            System.getenv("TDH_CELLS_READY")?.let { r -> it.environment("TDH_CELLS_READY", r) }
            it.testLogging { events("passed", "failed", "skipped"); showStandardStreams = true; exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
        }
    }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(bom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.webkit:webkit:1.12.1")
    // company-android-chat-native-v1: the chat's WebSocket (Tinode), as the iPhone keeps one open.
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // company-android-glass-v1: real frosted glass (a blur of what lies under the bars), as on the iPhone.
    implementation("dev.chrisbanes.haze:haze:1.1.1")
    // A picture's turn (EXIF) for the avatar, as the iPhone reads it.
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // company-phone-bind-v1: 「扫码绑定公司」 — ZXing's own camera screen (works without Google services).
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    testImplementation("junit:junit:4.13.2")
    // The JVM's own org.json for the tests (Android's is a stub there).
    testImplementation("org.json:json:20240303")
}
