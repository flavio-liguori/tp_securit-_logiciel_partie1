package com.example.mascot

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Debug
import android.provider.Settings
import java.io.File

class SecurityProtector {

    companion object {

        /**
         * Méthode principale qui exécute tous les tests.
         * Si un vecteur est détecté, l'application est coupée.
         */
        fun verifyEnvironment(activity: Activity) {
            if (isEmulator() || isRooted() || isDebuggerAttached() || isDevModeOn(activity)) {
                terminateApp(activity)
            }
        }

        // --- Détecteurs Privés ---

        private fun isEmulator(): Boolean {
            return (Build.BRAND.startsWith("generic") || 
                    Build.DEVICE.startsWith("generic") ||
                    Build.MODEL.contains("google_sdk") ||
                    Build.MODEL.contains("Emulator") ||
                    Build.HARDWARE.contains("goldfish") ||
                    Build.HARDWARE.contains("ranchu") ||
                    Build.PRODUCT.contains("sdk_gphone") ||
                    Build.FINGERPRINT.contains("generic"))
        }

        private fun isRooted(): Boolean {
            val paths = arrayOf(
                "/system/app/Superuser.apk",
                "/sbin/su",
                "/system/bin/su",
                "/system/xbin/su",
                "/data/local/xbin/su",
                "/data/local/bin/su"
            )
            return paths.any { File(it).exists() }
        }

        private fun isDebuggerAttached(): Boolean {
            return Debug.isDebuggerConnected()
        }

        private fun isDevModeOn(context: Context): Boolean {
            return Settings.Global.getInt(
                context.contentResolver,
                Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0
            ) != 0
        }

        // --- Remédiation ---

        private fun terminateApp(activity: Activity) {
            activity.finishAffinity() // Ferme toutes les activités
            System.exit(0)           // Tue le processus
        }
    }
}