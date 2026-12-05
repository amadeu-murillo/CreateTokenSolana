import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || process.env.NEXT_PUBLIC_FIREBASE_API_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== "your-project-id"
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  try {
    app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
    db = getFirestore(app);
  } catch (err) {
    console.warn("Firebase initialization skipped (fallback store active):", err);
  }
}

export interface MemoryCommissionRecord {
  affiliateWallet: string;
  commissionAmountSOL: number;
  transactionSignature: string;
  tokenCreatorWallet: string;
  mintAddress: string;
  network: string;
  blockTime: number;
}

export interface MemoryAffiliateEventRecord {
  id: string;
  affiliateWallet: string;
  eventType: "click" | "wallet_connect";
  sessionHash: string;
  path: string;
  createdAtMs: number;
}

const MAX_IN_MEMORY_RECORDS = 5000;

class BoundedMemoryMap<K, V> extends Map<K, V> {
  override set(key: K, value: V): this {
    if (!this.has(key) && this.size >= MAX_IN_MEMORY_RECORDS) {
      const oldestKey = this.keys().next().value;
      if (oldestKey !== undefined) {
        this.delete(oldestKey);
      }
    }
    return super.set(key, value);
  }
}

export const inMemoryCommissionStore = new BoundedMemoryMap<string, MemoryCommissionRecord>();
export const inMemoryAffiliateEventsStore = new BoundedMemoryMap<string, MemoryAffiliateEventRecord>();

export { db };
