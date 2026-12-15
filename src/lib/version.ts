/**
 * The app version. Vite, Vitest and the CLI build replace `__APP_VERSION__`
 * with the `version` field from package.json.
 */

declare const __APP_VERSION__: string;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';
