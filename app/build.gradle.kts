plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.rgbtuning.app"
    compileSdk = 35

    // Laufende Nummer des GitHub-Builds: jede neue APK hat eine hoehere Versionsnummer
    val buildNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

    defaultConfig {
        applicationId = "com.rgbtuning.app"
        minSdk = 22
        targetSdk = 35
        versionCode = buildNumber
        versionName = "0.2.$buildNumber"
    }

    signingConfigs {
        create("release") {
            // Fester Schluessel im Repo, damit jede neue APK dieselbe Signatur hat und sich als Update
            // ueber die installierte App installieren laesst. Bewusst kein Geheimnis: reines Hobby-Projekt.
            storeFile = file("rgbtuning.keystore")
            storePassword = "rgbtuning"
            keyAlias = "rgbtuning"
            keyPassword = "rgbtuning"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // Keine Fremdbibliotheken noetig: die App zeigt nur Testbilder an.
}
