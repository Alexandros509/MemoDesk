import { Capacitor } from '@capacitor/core';
import {
  GoogleAuthProvider,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import type { AuthUser, FirebaseConfigInput } from '@/domain/models/types';
import type { AuthPort } from '@/domain/ports';
import {
  clearRuntimeFirebaseConfig,
  ensureFirebaseInstances,
  getConfiguredFirebaseConfig,
  onFirebaseConfigChanged,
  saveRuntimeFirebaseConfig,
} from './firebaseRuntime';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isCapacitorNativeRuntime(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

function formatAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err);

  if (
    code === 'USER_CANCELLED' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return new Error('Google 로그인 창이 닫혔습니다. 다시 시도해 주세요.');
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      '현재 도메인이 Firebase 승인 도메인에 등록되어 있지 않습니다. Firebase 콘솔 → Authentication → Settings → Authorized domains에 localhost를 확인해 주세요.',
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Firebase 콘솔에서 Google 로그인 제공업체가 활성화되어 있지 않습니다. Authentication → Sign-in method에서 Google을 켜 주세요.',
    );
  }
  if (
    code === 'auth/invalid-api-key' ||
    code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.'
  ) {
    return new Error('Firebase API 키가 올바르지 않습니다. 프로젝트 설정값을 다시 확인해 주세요.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('네트워크 연결을 확인한 뒤 다시 로그인해 주세요.');
  }
  if (
    rawMessage.includes('28444') ||
    rawMessage.toLowerCase().includes('developer console is not set up correctly')
  ) {
    return new Error(
      'Firebase 콘솔에 Android 앱(com.memodesk.app)의 SHA-1 지문이 등록되지 않았거나 웹 클라이언트 ID가 일치하지 않습니다. 프로젝트 설정 → 내 앱 → Android 앱에서 SHA-1 디지털 지문 추가 후 다시 시도해 주세요.',
    );
  }
  return new Error(rawMessage || 'Google 로그인 중 오류가 발생했습니다.');
}

interface LoopbackAuthResponse {
  idToken: string;
  accessToken?: string | null;
}

export class FirebaseAuthAdapter implements AuthPort {
  private currentUser: AuthUser | null = null;
  private listeners = new Set<(user: AuthUser | null) => void>();
  private unsubFirebaseAuth: (() => void) | null = null;

  constructor() {
    this.attachAuthListener();
    onFirebaseConfigChanged(() => {
      this.attachAuthListener();
    });
  }

  isConfigured(): boolean {
    return getConfiguredFirebaseConfig() !== null;
  }

  getConfig(): FirebaseConfigInput | null {
    return getConfiguredFirebaseConfig();
  }

  async saveConfig(config: FirebaseConfigInput): Promise<void> {
    await saveRuntimeFirebaseConfig(config);
  }

  async clearConfig(): Promise<void> {
    if (this.currentUser) {
      await this.signOut().catch(() => undefined);
    }
    await clearRuntimeFirebaseConfig();
    this.updateUser(null);
  }

  getCurrentUser(): AuthUser | null {
    return this.currentUser;
  }

  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.currentUser);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async signInWithGoogle(): Promise<AuthUser> {
    const instances = ensureFirebaseInstances();
    if (!instances) {
      throw new Error('먼저 Firebase 프로젝트 설정을 입력해 주세요.');
    }

    try {
      if (isCapacitorNativeRuntime()) {
        // Android .apk: native Google Credential Manager -> idToken -> Firebase signInWithCredential
        const webClientId = instances.config.googleWebClientId?.trim();
        if (!webClientId) {
          throw new Error(
            'Android 네이티브 로그인을 위해 Firebase 콘솔 → Authentication → Google → 웹 SDK 구성의 "웹 클라이언트 ID"를 설정에 입력해 주세요.',
          );
        }
        const { SocialLogin } = await import('@capgo/capacitor-social-login');
        await SocialLogin.initialize({
          google: {
            webClientId,
            mode: 'online',
            skipAuthOnlyAuthorizationAfterSignIn: true,
          },
        });
        // Do not pass `scopes` here: @capgo/capacitor-social-login already includes
        // openid/email/profile by default and rejects any explicit `scopes` array on BridgeActivity.
        const response = await SocialLogin.login({
          provider: 'google',
          options: {
            style: 'standard',
          },
        });
        if (response.result.responseType !== 'online' || !response.result.idToken) {
          throw new Error('Android Google 인증 토큰(idToken)을 받지 못했습니다.');
        }
        const credential = GoogleAuthProvider.credential(
          response.result.idToken,
          response.result.accessToken?.token ?? undefined,
        );
        const result = await signInWithCredential(instances.auth, credential);
        const mapped = mapFirebaseUser(result.user);
        if (!mapped) throw new Error('Google 계정 정보를 불러오지 못했습니다.');
        this.updateUser(mapped);
        return mapped;
      }

      if (isTauriRuntime()) {
        // Desktop .exe: run Google OAuth in the real system browser via local loopback bridge
        const { invoke } = await import('@tauri-apps/api/core');
        const loopback = await invoke<LoopbackAuthResponse>('start_firebase_loopback_auth', {
          config: {
            apiKey: instances.config.apiKey,
            authDomain: instances.config.authDomain,
            projectId: instances.config.projectId,
            appId: instances.config.appId,
          },
        });
        const credential = GoogleAuthProvider.credential(
          loopback.idToken,
          loopback.accessToken ?? undefined,
        );
        const result = await signInWithCredential(instances.auth, credential);
        const mapped = mapFirebaseUser(result.user);
        if (!mapped) throw new Error('Google 계정 정보를 불러오지 못했습니다.');
        this.updateUser(mapped);
        return mapped;
      }

      // Standard web browser: direct Firebase popup
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(instances.auth, provider);
      const mapped = mapFirebaseUser(result.user);
      if (!mapped) throw new Error('Google 계정 정보를 불러오지 못했습니다.');
      this.updateUser(mapped);
      return mapped;
    } catch (err) {
      throw formatAuthError(err);
    }
  }

  async signOut(): Promise<void> {
    if (isCapacitorNativeRuntime()) {
      try {
        const { SocialLogin } = await import('@capgo/capacitor-social-login');
        await SocialLogin.logout({ provider: 'google' });
      } catch {
        // Ignore if native plugin wasn't initialized in this session
      }
    }
    const instances = ensureFirebaseInstances();
    if (instances) {
      await firebaseSignOut(instances.auth);
    }
    this.updateUser(null);
  }

  private attachAuthListener(): void {
    if (this.unsubFirebaseAuth) {
      this.unsubFirebaseAuth();
      this.unsubFirebaseAuth = null;
    }

    const instances = ensureFirebaseInstances();
    if (!instances) {
      this.updateUser(null);
      return;
    }

    this.unsubFirebaseAuth = firebaseOnAuthStateChanged(instances.auth, (user) => {
      this.updateUser(mapFirebaseUser(user));
    });
  }

  private updateUser(next: AuthUser | null): void {
    const changed =
      this.currentUser?.uid !== next?.uid ||
      this.currentUser?.email !== next?.email ||
      this.currentUser?.displayName !== next?.displayName;
    this.currentUser = next;
    if (changed) {
      for (const cb of this.listeners) {
        cb(next);
      }
    }
  }
}
