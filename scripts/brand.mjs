// ShutterPact artwork, traced in the reference's native coordinate space.
// Keep the lettering as outlines so exported artwork needs no installed fonts.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import sharp from 'sharp'

const shapes = [
  'M742 747 1041 551V645L742 841Z',
  'M742 874 1254 542 1040 720V770L742 966Z',
  'M742 999 1414 560 1040 849V895L588 1194 742 1053Z',
  'M1039 929 1490 634 1337 776V827L664 1266 1039 978Z',
  'M1039 1055 1337 860V953L825 1284 1039 1106Z',
  'M1039 1179 1337 985V1078L1039 1274Z',
].join(' ')
const t =
  'M822 1409H856V1445H884V1471H856V1510Q856 1533 875 1533H885V1559H861Q822 1559 822 1518V1471H808V1445H822Z'
const letters = `<g fill-rule="evenodd">
  <g fill="#191823">
    <path d="M551 1409 530 1440H480Q469 1440 469 1450Q469 1458 480 1461L527 1476Q556 1485 556 1516Q556 1559 518 1559H431L453 1528H508Q518 1528 518 1519Q518 1511 508 1508L461 1493Q431 1485 431 1452Q431 1409 471 1409Z"/>
    <path d="M569 1409H602V1445H632Q676 1445 676 1490V1559H642V1492Q642 1472 625 1472H602V1559H569Z"/>
    <path d="M692 1445H726V1513Q726 1533 743 1533H766V1445H800V1537Q800 1559 778 1559H736Q692 1559 692 1515Z"/>
    <path d="${t}"/><path d="${t}" transform="translate(82)"/>
    <path d="M1080 1533V1559H1017Q973 1559 973 1517V1490Q973 1443 1028 1443Q1083 1443 1083 1485V1492Q1083 1514 1061 1514H1008Q1008 1533 1026 1533ZM1008 1489H1049Q1049 1470 1029 1470Q1008 1470 1008 1489Z"/>
    <path d="M1096 1559V1490Q1096 1445 1141 1445H1166V1472H1148Q1130 1472 1130 1492V1559Z"/>
  </g>
  <g fill="url(#pact)">
    <path d="M1178 1559V1432Q1178 1409 1201 1409H1263Q1309 1409 1309 1457Q1309 1511 1263 1511H1215V1559ZM1215 1481H1254Q1272 1481 1272 1460Q1272 1440 1254 1440H1215Z"/>
    <path d="M1324 1445H1381Q1422 1445 1422 1485V1537Q1422 1559 1402 1559H1347Q1316 1559 1316 1524Q1316 1488 1347 1488H1389Q1389 1471 1374 1471H1324ZM1389 1511H1359Q1349 1511 1349 1523Q1349 1535 1359 1535H1389Z"/>
    <path d="M1532 1445V1472H1491Q1469 1472 1469 1499V1505Q1469 1533 1491 1533H1534V1559H1482Q1436 1559 1436 1511V1494Q1436 1445 1482 1445Z"/>
    <path d="${t}" transform="translate(732)"/>
  </g>
</g>`
const defs = `<defs>
  <linearGradient id="streak" x1="8%" y1="68%" x2="92%" y2="32%">
    <stop stop-color="#7123f0"/><stop offset=".36" stop-color="#9d29d7"/>
    <stop offset=".69" stop-color="#cc2da8"/><stop offset="1" stop-color="#fb2e7e"/>
  </linearGradient>
  <linearGradient id="pact" gradientUnits="userSpaceOnUse" x1="1178" y1="1559" x2="1617" y2="1409">
    <stop stop-color="#651799"/><stop offset=".56" stop-color="#b21d7a"/><stop offset="1" stop-color="#ee1856"/>
  </linearGradient>
</defs>`
// A translated glyph needs its gradient translated in the opposite direction.
const word = letters.replace('translate(732)"', 'translate(732)" fill="#e81a5c"')
const mark = `<path fill="url(#streak)" d="${shapes}"/>`
function svg(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${body}</svg>`
}
function place(body, x, y, scale, cx, cy) {
  return `<g transform="translate(${x} ${y}) scale(${scale}) translate(${-cx} ${-cy})">${body}</g>`
}
const symbol = (x, y, width, mono = false) =>
  place(mono ? `<path d="${shapes}"/>` : mark, x, y, width / 902, 1039, 913)
const horizontal = svg(1540, 248, symbol(151, 124, 300) + place(word, 946, 124, 1, 1024, 1484))
const stacked = (width) => place(mark + word, 512, 512, width / 1186, 1024, 1051)
function icon(width, background = '', mono = false) {
  return svg(1024, 1024, background + symbol(512, 512, width, mono))
}
const ios = 'ios/App/App/Assets.xcassets'
const res = 'android/app/src/main/res'
async function png(file, data, width, opaque = false) {
  await mkdir(dirname(file), { recursive: true })
  const source = sharp(Buffer.from(data), { density: 192 }).resize({ width })
  if (opaque) source.flatten({ background: '#fff' }).removeAlpha()
  await source.png().toFile(file)
}
await writeFile('public/images/brand.svg', horizontal)
await writeFile('public/images/brand-stacked.svg', svg(1024, 1024, stacked(1000)))
await writeFile('public/images/chatbot.svg', icon(980))
await writeFile('public/favicon.svg', icon(900, '<rect width="1024" height="1024" rx="215" fill="white"/>'))
for (const size of [192, 512, 1024]) await png(`public/icon-${size}.png`, icon(666), size, true)
await png('server/resources/brand/logo.png', horizontal, 924, true)
await png(ios + '/AppIcon.appiconset/AppIcon-512@2x.png', icon(790), 1024, true)
// SplashBoard budgets decoded pixels. Keep even the 3x rendition below 25 MB.
for (const scale of [1, 2, 3]) {
  const suffix = scale === 1 ? '' : '@' + scale + 'x'
  await png(ios + '/Splash.imageset/splash' + suffix + '.png', svg(1024, 1024, stacked(454)), 640 * scale)
}

for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const base = `${res}/mipmap-${density}/ic_launcher`
  await png(base + '_foreground.png', icon(494), 108 * scale)
  await png(base + '_monochrome.png', icon(494, '', true), 108 * scale)
}
await png(res + '/drawable-xxxhdpi/launch_brand.png', svg(1024, 1024, stacked(1000)), 768)
