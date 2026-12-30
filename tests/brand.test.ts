import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import manifest from '../public/manifest.json'

test('installed PWA and iOS icons have the declared sizes and opaque backgrounds', async () => {
  const catalog = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/'
  const apple = JSON.parse(await readFile(catalog + 'Contents.json', 'utf8')).images[0]
  const icons = manifest.icons
    .filter((icon) => icon.type === 'image/png')
    .map((icon) => ['public' + icon.src, icon.sizes])
  icons.push([catalog + apple.filename, apple.size])
  for (const [path, size] of icons) {
    const { width, height, hasAlpha } = await sharp(path).metadata()
    expect(width + 'x' + height, path).toBe(size)
    expect(hasAlpha, path).toBe(false)
  }
})

test('Android adaptive layers preserve the symbol and the safe margin at every density', async () => {
  for (const [density, width] of Object.entries({
    mdpi: 108,
    hdpi: 162,
    xhdpi: 216,
    xxhdpi: 324,
    xxxhdpi: 432,
  })) {
    const base = 'android/app/src/main/res/mipmap-' + density + '/ic_launcher_'
    const foreground = await sharp(base + 'foreground.png')
      .ensureAlpha()
      .extractChannel('alpha')
      .raw()
      .toBuffer()
    const mono = await sharp(base + 'monochrome.png')
      .ensureAlpha()
      .extractChannel('alpha')
      .raw()
      .toBuffer()
    expect(foreground.length).toBe(width * width)
    expect(foreground.equals(mono), density).toBe(true)
    expect(foreground.includes(255)).toBe(true)
    for (let i = 0; i < foreground.length; i++) {
      if (
        foreground[i] > 0 &&
        Math.hypot((i % width) + 0.5 - width / 2, Math.floor(i / width) + 0.5 - width / 2) >
          (width * 33) / 108
      ) {
        throw Error('Android icon outside the adaptive mask at ' + density)
      }
    }
  }
})

test('native splash artwork leaves the app surface visible around the logo', async () => {
  const folder = 'ios/App/App/Assets.xcassets/Splash.imageset/'
  const images: { filename: string; scale: string }[] = JSON.parse(
    await readFile(folder + 'Contents.json', 'utf8'),
  ).images
  for (const { filename, scale } of images) {
    const { width, height } = await sharp(folder + filename).metadata()
    expect(width).toBe(640 * parseInt(scale, 10))
    expect(height).toBe(width)
    expect(width * height * 4, filename).toBeLessThan(25_000_000)
  }
  const layers = [
    ...images.map((entry) => folder + entry.filename),
    'android/app/src/main/res/drawable-xxxhdpi/launch_brand.png',
  ]
  for (const file of layers) {
    const alpha = await sharp(file).resize(100, 100).extractChannel('alpha').raw().toBuffer()
    expect(alpha[0], file).toBe(0)
    expect(alpha[alpha.length - 1], file).toBe(0)
    expect(
      alpha.some((value) => value > 200),
      file,
    ).toBe(true)
  }
})

test('Android startup uses the stacked ShutterPact logo inside the circular splash mask', async () => {
  const res = 'android/app/src/main/res/'
  const theme = await readFile(res + 'values/styles.xml', 'utf8')
  expect(theme).toMatch(/name="windowSplashScreenAnimatedIcon">\s*@drawable\/splash_icon\s*</)
  const icon = await readFile(res + 'drawable/splash_icon.xml', 'utf8')
  expect(icon).toContain('android:drawable="@drawable/launch_brand"')
  const inset = Number(icon.match(/android:inset="(\d+)%"/)?.[1]) / 100
  // Android displays a 288 dp canvas with a 192 dp circular safe area.
  const side = Math.round(288 * (1 - 2 * inset))
  const alpha = (file: string) => sharp(file).resize(side).extractChannel('alpha').raw().toBuffer()
  const artwork = await alpha(res + 'drawable-xxxhdpi/launch_brand.png')
  const stacked = await alpha('public/images/brand-stacked.svg')
  const difference = artwork.reduce((sum, value, i) => sum + Math.abs(value - stacked[i]), 0)
  expect(difference / artwork.length).toBeLessThan(3)
  const center = (side - 1) / 2
  expect(
    artwork.some(
      (value, i) => value > 10 && Math.hypot((i % side) - center, Math.floor(i / side) - center) > 96,
    ),
  ).toBe(false)
})
