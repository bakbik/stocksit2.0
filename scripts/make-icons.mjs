// Renders the site icon set from one SVG drawing: rising bars, shutter green on plaster.
// Run: node scripts/make-icons.mjs   (writes into src/app/, picked up by Next's file conventions)
import sharp from 'sharp'
import { writeFileSync } from 'fs'

const PLASTER = '#f5f6f3'
const SHUTTER = '#2f5d50'
const LINE = '#d3d8d1'

// 32×32 grid so the bars land on whole pixels at 16 and 32 px
const bars = (x0 = 0, y0 = 0, s = 1) => `
  <g transform="translate(${x0} ${y0}) scale(${s})" fill="${SHUTTER}" shape-rendering="crispEdges">
    <rect x="4" y="18" width="6" height="9"/>
    <rect x="13" y="12" width="6" height="15"/>
    <rect x="22" y="5" width="6" height="22"/>
    <rect x="3" y="27" width="26" height="1.5"/>
  </g>`

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect x="0.5" y="0.5" width="31" height="31" rx="6" fill="${PLASTER}" stroke="${LINE}"/>${bars()}
</svg>`

// share image: plaster field with the bars large, and the shutter-green louvred rail on the right
const W = 1200, H = 630, RAIL = 280
const slats = Array.from({ length: Math.ceil(H / 16) }, (_, i) => `<rect x="${W - RAIL}" y="${i * 16 + 14}" width="${RAIL}" height="2" fill="#000" opacity="0.08"/>`).join('')
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PLASTER}"/>
  <rect x="${W - RAIL}" width="${RAIL}" height="${H}" fill="${SHUTTER}"/>${slats}
  ${bars((W - RAIL) / 2 - 192, H / 2 - 210, 12)}
</svg>`

const png = (svg, size) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png().toBuffer()

// ICO with embedded PNGs (16, 32, 48)
async function ico(sizes) {
  const images = await Promise.all(sizes.map((s) => png(iconSvg, s)))
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach((img, i) => {
    const e = 6 + 16 * i
    header.writeUInt8(sizes[i] % 256, e)
    header.writeUInt8(sizes[i] % 256, e + 1)
    header.writeUInt16LE(1, e + 4) // planes
    header.writeUInt16LE(32, e + 6) // bpp
    header.writeUInt32LE(img.length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += img.length
  })
  return Buffer.concat([header, ...images])
}

writeFileSync('src/app/icon.svg', iconSvg)
writeFileSync('src/app/favicon.ico', await ico([16, 32, 48]))
// apple touch icon: opaque, the platform rounds the corners itself
writeFileSync(
  'src/app/apple-icon.png',
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${PLASTER}"/>${bars(3, 3, 26 / 32)}</svg>`), { density: 600 })
    .resize(180, 180)
    .png()
    .toBuffer(),
)
writeFileSync('src/app/opengraph-image.png', await sharp(Buffer.from(ogSvg)).png().toBuffer())
writeFileSync('src/app/opengraph-image.alt.txt', 'מניות היתר · בן משה: שלושה עמודים עולים בירוק תריס על רקע טיח לבן')
console.log('icons written')
