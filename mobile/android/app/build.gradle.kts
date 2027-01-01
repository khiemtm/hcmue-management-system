plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "vn.edu.hcmue.attendance"
    compileSdk = 35

    defaultConfig {
        applicationId = "vn.id.tmkhiem.hcmuehub"
        minSdk = 24
        targetSdk = 35
        versionCode = 300
        versionName = "3.0.0"
    }

    buildFeatures {
        buildConfig = true
    }

    flavorDimensions += "channel"
    productFlavors {
        create("playStore") {
            dimension = "channel"
            buildConfigField("boolean", "ALLOW_SELF_UPDATE", "false")
        }
        create("direct") {
            dimension = "channel"
            buildConfigField("boolean", "ALLOW_SELF_UPDATE", "true")
        }
    }

    signingConfigs {
        create("hcmue") {
            storeFile = file("hcmue-signing.p12")
            storeType = "PKCS12"
            storePassword = "hcmue2026"
            keyAlias = "hcmue_key"
            keyPassword = "hcmue2026"
        }
    }

    buildTypes {
        getByName("debug") {
            signingConfig = signingConfigs.getByName("hcmue")
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("hcmue")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.13.1".replace("1.13.1", "1.7.0"))
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.camera:camera-core:1.3.4")
    implementation("androidx.camera:camera-camera2:1.3.4")
    implementation("androidx.camera:camera-lifecycle:1.3.4")
    implementation("androidx.camera:camera-view:1.3.4")
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
}
