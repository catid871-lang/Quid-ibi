# QUID IBI — Android natif (socle de migration)

Cette archive remplace la couche React/Vite par un projet Android natif Kotlin + Jetpack Compose. Elle ne contient ni site web, ni WebView, ni dépendance Vercel.

## État de cette livraison
- Projet Android Gradle natif, package `com.cayonexus.quidibi`.
- Écrans natifs de connexion / création de compte, liste des discussions et conversation texte.
- Connexion à l'Edge Function `quiibi-auth` et aux endpoints REST Supabase existants.
- Stockage local chiffré de la session Android.
- Enregistrement du jeton FCM dans `user_devices` et réception des notifications Android.
- Permissions Android caméra / microphone / notifications déclarées.
- Workflow GitHub Actions pour compiler un APK debug.

## Configuration requise
Définir `SUPABASE_PUBLISHABLE_KEY` dans `gradle.properties` (ou comme propriété Gradle CI). Ne jamais mettre la clé `service_role` dans l'application.
L'URL Supabase et le Firebase Project ID QUID IBI sont déjà renseignés dans `app/build.gradle.kts`.

**Firebase :** cette archive ne contient pas de `google-services.json` ni de clé serveur. Pour recevoir les jetons FCM réels, ajouter le fichier `app/google-services.json` de l'application Firebase Android `com.cayonexus.quidibi`, puis appliquer le plugin Google Services dans `app/build.gradle.kts` et le build racine, ou configurer les ressources Firebase équivalentes. La classe FCM est prête mais le SDK ne pourra pas initialiser le projet sans la configuration Android Firebase valide.

## Fonctions non présentées comme terminées
Les appels audio/vidéo WebRTC 1:1, la synchronisation Realtime complète, les médias, les statuts, les appels entrants en arrière-plan, la rotation/échange des clés et le chiffrement de bout en bout multi-appareils ne sont pas finalisés dans cette migration. Les permissions sont seulement déclarées. Aucun chiffrement maison n'est présenté comme E2EE. Ces éléments exigent intégration et tests réels sur plusieurs appareils/réseaux avant lancement.

## Compilation
Ouvrir le dossier dans Android Studio (JDK 17), synchroniser Gradle, fournir `SUPABASE_PUBLISHABLE_KEY`, puis lancer `:app:assembleDebug`. Le workflow `.github/workflows/android.yml` compile aussi sur GitHub Actions.
