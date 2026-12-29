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
