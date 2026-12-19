import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Clock, Database, Flag as FlagIcon, Globe2, Landmark, Layers, Save, Shield, Trash2, Volume2 } from 'lucide-react';
import { useApp } from '../store';
import { AUTOSAVE_SLOT, listSaves, type SaveSummary } from '../db/persistence';
import { DIFFICULTIES, SCENARIOS } from '../sim/constants';
import { dateFromDay } from '../sim/core';
import { Badge, Empty, SliderRow } from './ui';

function BackButton({ label = 'Back' }: { label?: string }) {
  const setScreen = useApp((s) => s.setScreen);
  const screen = useApp((s) => s.screen);
  const prevScreen = useApp((s) => s.prevScreen);
  const game = useApp((s) => s.game);
  const sound = useApp((s) => s.sound);
  return (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={() => {
        sound('click');
        const target = prevScreen && prevScreen !== screen ? prevScreen : game ? 'game' : 'menu';
        setScreen(target);
      }}
    >
      <ArrowLeft size={16} /> {label}
    </button>
  );
}

function ScreenHead({ kicker, title, note }: { kicker: string; title: string; note?: string }) {
  return (
    <header className="screen-head">
      <BackButton />
      <div className="screen-head-title">
        <span className="screen-kicker">{kicker}</span>
        <h1>{title}</h1>
      </div>
      <div className="screen-head-note">{note}</div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Load game
// ---------------------------------------------------------------------------

export function LoadScreen() {
  const loadSave = useApp((s) => s.loadSave);
  const deleteSaveById = useApp((s) => s.deleteSaveById);
  const refreshSaves = useApp((s) => s.refreshSaves);
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    void refreshSaves();
    void listSaves().then((list) => {
      setSaves(list);
      setLoading(false);
    });
  }, [refreshSaves]);

  const remove = async (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    await deleteSaveById(id);
    setSaves((prev) => prev.filter((s) => s.id !== id));
    setConfirmId(null);
  };

  return (
    <div className="info-screen">
      <ScreenHead kicker="ARCHIVE" title="Load game" note="Saves are stored locally in your browser using SQLite (sql.js) persisted to IndexedDB." />
      <div className="info-body narrow">
        {loading ? (
          <Empty>Reading archive…</Empty>
        ) : saves.length === 0 ? (
          <Empty>
            <Save size={26} />
            <p>No saved games yet. Start a new campaign — autosaves are written every 30 simulated days.</p>
          </Empty>
        ) : (
          <div className="save-list">
            {saves.map((s) => {
              const d = dateFromDay(s.day);
              return (
                <div key={s.id} className="save-card">
                  <div className="save-card-main">
                    <div className="save-card-title">
                      <strong>{s.countryName}</strong>
                      {s.autosave && <Badge tone="teal">Autosave</Badge>}
                      <Badge>{DIFFICULTIES[s.difficulty as keyof typeof DIFFICULTIES]?.name ?? s.difficulty}</Badge>
                      <Badge tone="accent">{SCENARIOS[s.scenarioId as keyof typeof SCENARIOS]?.name ?? s.scenarioId}</Badge>
                    </div>
                    <div className="save-card-meta">
                      <span>
                        <Clock size={13} /> {d.labelLong} (day {s.day})
                      </span>
                      <span>Updated {new Date(s.updatedAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="save-card-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadSave(s.id)}>
                      Load
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${confirmId === s.id ? 'btn-danger' : 'btn-ghost'}`}
                      onClick={() => void remove(s.id)}
                      onBlur={() => setConfirmId((c) => (c === s.id ? null : c))}
                    >
                      <Trash2 size={14} /> {confirmId === s.id ? 'Confirm delete' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="info-note">
          Tip: autosave overwrites a single <code>{AUTOSAVE_SLOT}</code> slot. Use <strong>Save Game</strong> inside a campaign to keep manual snapshots.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function SettingsScreen() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const sound = useApp((s) => s.sound);
  return (
    <div className="info-screen">
      <ScreenHead kicker="PREFERENCES" title="Settings" note="Settings are stored in this browser only." />
      <div className="info-body narrow">
        <div className="settings-card">
          <div className="setting-row">
            <div>
              <strong>
                <Volume2 size={15} /> Audio
              </strong>
              <p>Procedural UI sounds and alerts synthesised in the browser. No audio files are downloaded.</p>
            </div>
            <button
              type="button"
              className={`switch ${settings.audio ? 'on' : ''}`}
              role="switch"
              aria-checked={settings.audio}
              onClick={() => {
                update({ audio: !settings.audio });
                sound('click');
              }}
            >
              <span />
            </button>
          </div>
          <div className="setting-sub">
            <SliderRow label="Volume" value={Math.round(settings.volume * 100)} min={0} max={100} step={5} suffix="%" onChange={(v) => update({ volume: v / 100 })} hint="Test a sound after adjusting." />
            <button type="button" className="btn btn-sm" onClick={() => sound('confirm')}>
              Test sound
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>
                <Save size={15} /> Autosave
              </strong>
              <p>Write an autosave every 30 simulated days. Recommended.</p>
            </div>
            <button type="button" className={`switch ${settings.autosave ? 'on' : ''}`} role="switch" aria-checked={settings.autosave} onClick={() => update({ autosave: !settings.autosave })}>
              <span />
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>
                <Layers size={15} /> Map labels
              </strong>
              <p>Show major city labels as you zoom in on the world map.</p>
            </div>
            <button type="button" className={`switch ${settings.showMapLabels ? 'on' : ''}`} role="switch" aria-checked={settings.showMapLabels} onClick={() => update({ showMapLabels: !settings.showMapLabels })}>
              <span />
            </button>
          </div>
        </div>
        <p className="info-note">
          Simulation speed is controlled in the top bar: pause, 1×, 2×, 5× and 10×. One day at 1× takes one second; pausing stops the clock completely.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------

export function CreditsScreen() {
  return (
    <div className="info-screen">
      <ScreenHead kicker="COLOPHON" title="Credits & data sources" note="WORLD DOMINION is an offline-first browser grand strategy prototype." />
      <div className="info-body narrow credits-grid">
        <section className="credit-card">
          <h3>
            <Globe2 size={16} /> Geography &amp; demography
          </h3>
          <p>
            Country and first-level province boundaries, populated places, population and GDP estimates are derived from the public-domain{' '}
            <strong>Natural Earth</strong> 10m cultural dataset (admin-0 countries, admin-1 states/provinces, populated places). Data was converted
            at build time into compact GeoJSON and JSON files in <code>public/data</code>.
          </p>
          <p>Population and GDP figures are third-party estimates, not official statistics. Natural Earth data is in the public domain.</p>
        </section>
        <section className="credit-card">
          <h3>
            <FlagIcon size={16} /> Flags
          </h3>
          <p>
            National flag SVGs are cached at build time from <strong>flagcdn.com</strong>. Entities without an available flag use a generated
            monogram badge. The game never calls flagcdn.com at runtime.
          </p>
        </section>
        <section className="credit-card">
          <h3>
            <Landmark size={16} /> Scenario data &amp; simulation
          </h3>
          <p>
            Alliances, rivalries, government types, military forces, budgets, resources, technologies and intelligence are fictional model-derived
            assumptions for gameplay. They do not represent verified real-world data and are not advice of any kind.
          </p>
        </section>
        <section className="credit-card">
          <h3>
            <Database size={16} /> Technology
          </h3>
          <p>
            React 18, TypeScript, Vite, MapLibre GL JS, Recharts, Zustand, sql.js (SQLite compiled to WebAssembly), lucide-react. Fonts:
            Barlow Condensed, IBM Plex Sans, JetBrains Mono (SIL Open Font License). All simulation runs client-side; saves persist in IndexedDB.
          </p>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tutorial
// ---------------------------------------------------------------------------

export function TutorialContent({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`tutorial-content ${compact ? 'compact' : ''}`}>
      <section>
        <h3>
          <Landmark size={16} /> 1. Your role
        </h3>
        <p>
          You are head of government. You control taxes and spending, policies, research, construction, intelligence and diplomacy. The clock starts
          <strong> paused</strong> on 1 January 2026 — press <kbd>Space</kbd> or the play button in the top bar to start, and choose 1×–10× speed.
        </p>
      </section>
      <section>
        <h3>
          <Globe2 size={16} /> 2. The map
        </h3>
        <p>
          Click any province to select it and its owner. Drag to pan, scroll to zoom, double-click to zoom in. Use the search box to fly to a
          country and the mode bar to switch between political, economic, population, military, resources, diplomatic, stability, infrastructure and
          terrain views. The right-hand panel shows details for your current selection.
        </p>
      </section>
      <section>
        <h3>
          <Shield size={16} /> 3. Your Department of War
        </h3>
        <p>
          The military is delegated to an AI Department of War. You do not move units or declare war directly. Instead:
        </p>
        <ul>
          <li>
            <strong>Doctrine &amp; standing orders</strong> shape how aggressively the department plans and recruits.
          </li>
          <li>
            <strong>War authorisation requests</strong> ask the department to declare war on a target with a punitive, conquest or regime-change goal.
            It will approve or refuse based on casus belli, force balance and treasury.
          </li>
          <li>
            <strong>War directives</strong> for each active war set the peace posture (seek peace / press aims / fight on), the provinces you claim,
            reparations and demilitarisation. Select an enemy province on the map and add it as a claim.
          </li>
          <li>
            <strong>Request peace talks</strong> asks the department to open negotiations immediately. The department executes any settlement it
            accepts.
          </li>
        </ul>
      </section>
      <section>
        <h3>
          <Layers size={16} /> 4. Growing your state
        </h3>
        <p>
          Balance the budget in <strong>Economy</strong>, keep the public on side in <strong>Government</strong>, start projects in{' '}
          <strong>Industry</strong> and <strong>Infrastructure</strong>, queue technologies in <strong>Research</strong>, trade resources in{' '}
          <strong>Trade</strong> and run missions in <strong>Intelligence</strong>. Monthly ticks on the 1st update the economy, population and
          resources; a summary lands in the bottom bar.
        </p>
      </section>
      <section>
        <h3>
          <Clock size={16} /> 5. Events &amp; survival
        </h3>
        <p>
          Cabinet events pause the clock until you decide. Other governments may send treaty proposals in the diplomatic feed — accept or decline
          them. If your country loses all its provinces, the campaign is over. Save from the top bar at any time.
        </p>
      </section>
      {!compact && (
        <section>
          <h3>
            <BookOpen size={16} /> 6. Tips
          </h3>
          <ul>
            <li>The budget panel shows the monthly balance as a share of GDP. Persistent deficits raise debt and borrowing costs.</li>
            <li>Relations above +18 allow non-aggression pacts, above +30 trade treaties, above +60 alliances. Rivalries below −45 invite attack.</li>
            <li>Keep an eye on approval before election day — losing an election changes your government&apos;s popularity and mandate.</li>
            <li>Autosave runs every 30 simulated days; manual saves are kept in separate slots.</li>
          </ul>
        </section>
      )}
    </div>
  );
}

export function TutorialScreen() {
  return (
    <div className="info-screen">
      <ScreenHead kicker="FIELD MANUAL" title="How to play" note="Everything you need to run your government in five minutes." />
      <div className="info-body narrow">
        <TutorialContent />
      </div>
    </div>
  );
}
