import type { ReactNode } from 'react';
import { themeToggleLabel, type ResolvedTheme, type ThemePreference } from './lib/theme';
import { APP_VERSION } from './lib/version';

type PrivacyProps = {
  onNavigate: (page: 'home' | 'guide' | 'privacy') => void;
  theme?: ThemePreference;
  resolvedTheme?: ResolvedTheme;
  onCycleTheme?: () => void;
};

function Icon({
  name,
  size = 16,
}: {
  name: 'shield' | 'sun' | 'moon' | 'monitor' | 'lock' | 'arrow-left' | 'arrow-right';
  size?: number;
}) {
  const paths: Record<string, ReactNode> = {
    shield: (
      <>
        <path d="M12 3 19 5.8v5.7c0 4.2-2.9 7.5-7 9.5-4.1-2-7-5.3-7-9.5V5.8z" />
        <path d="m9.2 11.8 2 2 3.6-3.8" />
      </>
    ),
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
      </>
    ),
    moon: <path d="M20.5 14.8A9 9 0 0 1 9.2 3.5a9 9 0 1 0 11.3 11.3Z" />,
    monitor: (
      <>
        <rect x="3.5" y="4.5" width="17" height="12" rx="2" />
        <path d="M9 20h6M12 16.5V20" />
      </>
    ),
    lock: (
      <>
        <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
        <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
      </>
    ),
    'arrow-left': <path d="M19.5 12h-15m0 0 6-6m-6 6 6 6" />,
    'arrow-right': <path d="M4.5 12h15m0 0-6-6m6 6-6 6" />,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export default function Privacy({
  onNavigate,
  theme = 'system',
  resolvedTheme = 'light',
  onCycleTheme,
}: PrivacyProps) {
  const goHome = () => {
    onNavigate('home');
    window.scrollTo(0, 0);
  };
  const goGuide = () => {
    onNavigate('guide');
    window.scrollTo(0, 0);
  };

  return (
    <div className="shell theme-fade">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="backdrop" aria-hidden="true">
        <span className="aurora aurora-a" />
        <span className="aurora aurora-b" />
        <span className="aurora aurora-c" />
        <span className="grain" />
      </div>

      <header className="nav">
        <div className="container nav-inner">
          <button type="button" className="brand" onClick={goHome}>
            <span className="brand-mark">
              <Icon name="shield" size={16} />
            </span>
            <span className="brand-name">LegalMerge</span>
            <span className="brand-tag">Privacy</span>
          </button>
          <div className="nav-links">
            {onCycleTheme && (
              <button
                type="button"
                className="icon-btn"
                onClick={onCycleTheme}
                title={themeToggleLabel(theme, resolvedTheme)}
                aria-label={themeToggleLabel(theme, resolvedTheme)}
              >
                <Icon
                  name={theme === 'system' ? 'monitor' : theme === 'dark' ? 'moon' : 'sun'}
                  size={17}
                />
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={goHome}>
              Open the app
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <div className="container privacy-page">
          <section>
            <div className="hero reveal" style={{ textAlign: 'left', maxWidth: 720 }}>
              <p className="eyebrow">
                <Icon name="lock" size={12} />
                Privacy
              </p>
              <h1 className="display" style={{ fontSize: 'clamp(2rem, 4.6vw, 2.9rem)' }}>
                Your files stay <span className="display-accent">in your browser</span>
              </h1>
              <p className="lede" style={{ margin: '16px 0 0' }}>
                LegalMerge runs on this device. Saved work stays in this browser. Your templates,
                your data and your letters are not sent to a server.
              </p>
            </div>
          </section>

          <div style={{ paddingBottom: 12 }}>
            <div className="privacy-stack">
              <section className="card prose-card reveal">
                <div className="card-head">
                  <div>
                    <p className="guide-kicker">01 · Storage</p>
                    <h2>What the app stores</h2>
                  </div>
                </div>
                <ul>
                  <li>
                    <strong>Saved templates.</strong> The original <code>.docx</code> file, as a
                    binary blob in the browser database <code>IndexedDB</code>. The database is
                    named <code>legalmerge</code> and the store is named <code>templates</code>. It
                    also holds the template name, the placeholder list, the optional data rule table
                    and the save time.
                  </li>
                  <li>
                    <strong>Saved data files.</strong> The column names and the rows as JSON text,
                    in the <code>dataFiles</code> store of the same database. The app does not keep
                    the original spreadsheet file.
                  </li>
                  <li>
                    <strong>Template packs.</strong> A pack ZIP is read in this browser. When you
                    save the template from the preview, only <code>template.docx</code>, its name,
                    its placeholder list and the rule table from <code>pack.json</code> go into the{' '}
                    <code>templates</code> store. <code>sample.csv</code>, <code>README.md</code>{' '}
                    and the rest of the pack are not stored. Export builds the ZIP in this browser
                    and downloads it.
                  </li>
                  <li>
                    <strong>Small settings.</strong> The theme choice (<code>legalmerge_theme</code>
                    ) and the choice to hide the first-run checklist (
                    <code>legalmerge_checklist_hidden</code>) are in <code>localStorage</code>. The
                    Session only switch (<code>legalmerge_session_only</code>) is in{' '}
                    <code>sessionStorage</code>. It goes away when the tab closes.
                  </li>
                  <li>
                    <strong>Entered fill values.</strong> Values you type in the guided fill table
                    on the review step stay in the memory of this tab. The app does not write them
                    to the data file or to browser storage. They go away when you choose{' '}
                    <strong>Clear entered values</strong>, reload the page or close the tab. Entered
                    values apply only to the data file that you entered them for.
                  </li>
                  <li>
                    <strong>Files from older versions.</strong> If an earlier version saved
                    templates or data in <code>localStorage</code>, the app moves them to{' '}
                    <code>IndexedDB</code> once on start, then removes the old keys.
                  </li>
                </ul>
                <div className="notice notice-ok" style={{ marginTop: 16 }}>
                  <Icon name="shield" size={15} />
                  <p>
                    Generated documents stay in memory until you close or reload the page. Your
                    browser saves a downloaded file to your device. The app keeps no second copy.
                  </p>
                </div>
              </section>

              <section className="card prose-card reveal">
                <div className="card-head">
                  <div>
                    <p className="guide-kicker">02 · Location</p>
                    <h2>Where the data is</h2>
                  </div>
                </div>
                <p>
                  All saved work is in this browser profile, on this device. It is not copied to a
                  server and not sent to another device.
                </p>
                <p>
                  Other people who use the same browser profile can open LegalMerge and see the
                  saved templates and data files. Use a separate browser profile for confidential
                  work. Session only leaves existing files visible to this profile.
                </p>
              </section>

              <section className="card prose-card reveal">
                <div className="card-head">
                  <div>
                    <p className="guide-kicker">03 · Network</p>
                    <h2>What is never sent</h2>
                  </div>
                </div>
                <ul>
                  <li>
                    Your template, data file, column names, cell values and generated letters.
                  </li>
                  <li>No accounts. You do not need to sign in.</li>
                  <li>No analytics, tracking, cookies or advertising.</li>
                  <li>No third-party scripts, fonts or images.</li>
                  <li>
                    The diagnostics file never holds file content. It holds the app version, your
                    browser name and recent app events.
                  </li>
                </ul>
                <p>
                  After the app files load, the page makes no network requests. The app files come
                  from the web server that hosts LegalMerge (Vercel). Like any web server, it sees
                  standard request details for those files, such as your IP address, browser type
                  and the page you opened. It does not get the content of your files.
                </p>
                <p>
                  The Report a problem link opens a GitHub issue form in a new tab. Nothing goes to
                  GitHub until you choose to submit the issue. If you attach the diagnostics file,
                  it holds no file content.
                </p>
              </section>

              <section className="card prose-card reveal">
                <div className="card-head">
                  <div>
                    <p className="guide-kicker">04 · Delete</p>
                    <h2>How to delete your data</h2>
                  </div>
                </div>
                <ul>
                  <li>
                    <strong>One item.</strong> Choose <strong>Delete</strong> next to a saved
                    template or data file, then confirm. You have 5 seconds to undo.
                  </li>
                  <li>
                    <strong>Everything in the app.</strong> Open <strong>Settings</strong>, choose{' '}
                    <strong>Delete all data</strong>, then confirm. This removes all saved
                    templates, data files and old keys from earlier versions. Your theme choice and
                    the Session only switch stay.
                  </li>
                  <li>
                    <strong>New saves only.</strong> Turn on <strong>Session only</strong> in
                    Settings. New saves stay in this tab and are not written to the browser
                    database. Confirming Delete also removes a previously saved copy. Undo restores
                    the original saved copy and keeps any session edits in this tab only.
                  </li>
                  <li>
                    <strong>Browser data.</strong> Clear the site data for this page in your browser
                    settings. This removes the browser database and the small settings keys.
                  </li>
                  <li>
                    <strong>Downloaded files.</strong> Files you download are saved on your device
                    by your browser. Delete them like any other file. LegalMerge cannot delete them.
                  </li>
                </ul>
              </section>

              <section className="card prose-card reveal">
                <div className="card-head">
                  <div>
                    <p className="guide-kicker">05 · Changes</p>
                    <h2>If this changes</h2>
                  </div>
                </div>
                <p>
                  This page describes the current version. If a later version sends data to a
                  server, or adds a service that receives data, this page will say so before that
                  version is released.
                </p>
              </section>

              <div className="guide-cta">
                <button type="button" className="btn btn-primary btn-lg" onClick={goHome}>
                  Open LegalMerge
                  <Icon name="arrow-right" size={15} />
                </button>
                <a className="btn btn-ghost btn-lg" href="#main-content">
                  Back to top
                </a>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="footer">
        <div className="container">
          <p style={{ margin: 0 }}>
            LegalMerge · v{APP_VERSION} · Files stay in your browser · Created by Tarun Agarwal
          </p>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 4,
              marginTop: 10,
              flexWrap: 'wrap',
            }}
          >
            <button type="button" className="nav-link" onClick={goHome}>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="arrow-left" size={13} />
                Back to the app
              </span>
            </button>
            <button type="button" className="nav-link" onClick={goGuide}>
              Guide
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
