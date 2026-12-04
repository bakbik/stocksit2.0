import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { Nav } from '@/components/Nav'
import { RefreshButton } from '@/components/RefreshButton'
import { listSnapshots } from '@/lib/store'
import { stamp } from '@/lib/format'
import './globals.css'

// self-hosted variable fonts (Google Fonts, OFL): Hebrew + Latin subsets, weights 400–700
const assistant = localFont({
  src: [
    { path: './fonts/assistant-hebrew.woff2', weight: '400 700' },
    { path: './fonts/assistant-latin.woff2', weight: '400 700' },
  ],
  variable: '--font-assistant',
  display: 'swap',
})
const miriam = localFont({
  src: [
    { path: './fonts/miriam-libre-hebrew.woff2', weight: '400 700' },
    { path: './fonts/miriam-libre-latin.woff2', weight: '400 700' },
  ],
  variable: '--font-miriam',
  display: 'swap',
})

const SITE = 'מניות היתר · בן משה'
const DESCRIPTION = 'סינון יומי של מניות מדד היתר לפי השיטה: מכפיל, יחס הון למאזן, רווח גלום, צמיחה ופוטנציאל.'

export const metadata: Metadata = {
  metadataBase: new URL('https://stocks.ben-moshe.org'),
  title: { default: SITE, template: `%s · ${SITE}` },
  description: DESCRIPTION,
  applicationName: SITE,
  openGraph: { siteName: SITE, title: SITE, description: DESCRIPTION, locale: 'he_IL', type: 'website', url: '/' },
  twitter: { card: 'summary_large_image', title: SITE, description: DESCRIPTION },
}

export const dynamic = 'force-dynamic'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const latest = (await listSnapshots(1).catch(() => []))[0]
  return (
    <html lang="he" dir="rtl" className={`${assistant.variable} ${miriam.variable}`}>
      <body>
        <div className="shell">
          <aside className="rail">
            <a className="brand" href="/">
              <b>מניות היתר</b>
              <span>סינון לפי השיטה</span>
            </a>
            <Nav />
            <div className="rail-foot">
              <div>
                {latest ? (
                  <>
                    עודכן <strong>{stamp(latest)}</strong>
                    <br />
                    מקור: ביזפורטל
                  </>
                ) : (
                  'עוד אין נתונים'
                )}
              </div>
              <div className="rail-actions">
                <RefreshButton latest={latest ?? null} />
                {latest && (
                  <a className="rail-btn" href="/api/export" download>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M2.5 13.5h11" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    הורדה לאקסל
                  </a>
                )}
              </div>
            </div>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  )
}
