import type { CapacitorConfig } from '@capacitor/cli'
const config: CapacitorConfig = {
  appId: 'com.shutterpact.studio',
  appName: 'ShutterPact',
  webDir: 'dist/native',
  backgroundColor: '#faf8f4',
  server: { androidScheme: 'https' },
  plugins: {
    SplashScreen: {
      launchShowDuration: 15000,
      launchAutoHide: true,
      launchFadeOutDuration: 160,
      showSpinner: false,
      backgroundColor: '#faf8f4',
    },
  },
  ios: { contentInset: 'never' },
}
export default config
