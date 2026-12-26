import type { FirebaseOptions } from 'firebase/app'

/**
 * Null until the Firebase project exists; the app then shows no trace of
 * online saving (D472). These values are public by design: access is decided
 * by firestore.rules.
 */
export const firebaseConfig: FirebaseOptions | null = null
