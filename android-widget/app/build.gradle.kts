plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "it.lamiacollezione.widget"
    compileSdk = 35

    defaultConfig {
        applicationId = "it.lamiacollezione.widget"
        minSdk = 26
        targetSdk = 35
        // ogni versione costruita da GitHub ha un numero più alto: il telefono la installa sopra la vecchia
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
    }

    signingConfigs {
        create("release") {
            // la chiave sta nei segreti di GitHub (WIDGET_KEYSTORE / WIDGET_KEY_PASS), mai nel codice
            val ks = System.getenv("WIDGET_KEYSTORE_FILE")
            if (ks != null) {
                storeFile = file(ks)
                storeType = "pkcs12"
                storePassword = System.getenv("WIDGET_KEY_PASS")
                keyAlias = "lmc"
                keyPassword = System.getenv("WIDGET_KEY_PASS")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (System.getenv("WIDGET_KEYSTORE_FILE") != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
