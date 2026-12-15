/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
interface ImportMetaEnv {
 readonly VITE_SUPABASE_URL?: string;
 readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
 /** The VAPID public key for Web Push (base64url). Notifications are hidden without it. */
 readonly VITE_VAPID_PUBLIC_KEY?: string;
}
