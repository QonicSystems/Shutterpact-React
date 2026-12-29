import type { CapacitorConfig } from '@capacitor/cli'
const config: CapacitorConfig = {
  appId: 'com.shutterpact.studio',
  appName: 'ShutterPact',
  webDir: 'dist/native',
  backgroundColor: '#ffffff',
  server: { androidScheme: 'https' },
  plugins: {
    SplashScreen: {
      launchShowDuration: 15000,
      launchAutoHide: true,
      launchFadeOutDuration: 160,
      showSpinner: false,
      backgroundColor: '#ffffff',
    },
  },
  ios: { contentInset: 'never' },
}
export default config
