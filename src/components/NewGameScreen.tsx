import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Globe2, Search, Shield, Sparkles, Users } from 'lucide-react';
import { useApp } from '../store';
import type { Difficulty, ScenarioId } from '../types';
import { DIFFICULTIES, DIFFICULTY_IDS, SCENARIOS, SCENARIO_IDS } from '../sim/constants';
import { fmtMoney, fmtPop } from '../sim/selectors';
import { getWorld } from '../sim/worldData';
import MapView, { type MapFocus } from './MapView';
import { Badge, Flag } from './ui';

export default function NewGameScreen() {
  const setScreen = useApp((s) => s.setScreen);
  const startNewGame = useApp((s) => s.startNewGame);
  const sound = useApp((s) => s.sound);
  const world = getWorld();
  const countries = useMemo(() => [...world.seed.countries].sort((a, b) => b.gdp - a.gdp), [world]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('All');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [scenario, setScenario] = useState<ScenarioId>('modern_2026');
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [starting, setStarting] = useState(false);

  const regions = useMemo(() => ['All', ...Array.from(new Set(world.seed.countries.map((c) => c.continent))).sort()], [world]);
  const selected = selectedId ? world.seed.countries.find((c) => c.id === selectedId) ?? null : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return countries.filter((c) => {
      if (region !== 'All' && c.continent !== region) return false;
      if (q && !c.name.toLowerCase().includes(q) && c.iso3.toLowerCase() !== q && !c.capital.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [countries, query, region]);

  const pick = (id: string) => {
    setSelectedId(id);
    const c = world.seed.countries.find((x) => x.id === id);
    if (c) {
      setFocus({ lon: c.capitalLon, lat: c.capitalLat, zoom: c.areaSqKm > 3_000_000 ? 2.0 : c.areaSqKm < 20_000 ? 4.5 : 3.1, nonce: Date.now() });
      sound('click');
    }
  };

  const begin = () => {
    if (!selectedId || starting) return;
    setStarting(true);
    window.setTimeout(() => {
      startNewGame(selectedId, difficulty, scenario);
      setStarting(false);
    }, 30);
  };

  const pc = selected && selected.pop > 0 ? (selected.gdp * 1e6) / selected.pop : 0;
  const scenarioDef = SCENARIOS[scenario];

  return (
    <div className="newgame-screen">
      <header className="screen-head">
        <button type="button" className="btn btn-ghost" onClick={() => setScreen('menu')}>
          <ArrowLeft size={16} /> Back
        </button>
        <div className="screen-head-title">
          <span className="screen-kicker">NEW CAMPAIGN</span>
          <h1>Choose your nation</h1>
        </div>
        <div className="screen-head-note">Pick any of the 258 dataset countries — including micro-states.</div>
      </header>

      <div className="newgame-body">
        <aside className="ng-list">
          <div className="ng-search">
            <Search size={14} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search country, ISO code, capital…" />
          </div>
          <div className="chip-row">
            {regions.map((r) => (
              <button key={r} type="button" className={`chip ${region === r ? 'active' : ''}`} onClick={() => setRegion(r)}>
                {r}
              </button>
            ))}
          </div>
          <div className="ng-count">
            {filtered.length} countries <span>· sorted by GDP</span>
          </div>
          <div className="ng-country-list">
            {filtered.map((c) => (
              <button key={c.id} type="button" className={`ng-country ${selectedId === c.id ? 'selected' : ''}`} onClick={() => pick(c.id)}>
                <Flag country={{ iso3: c.iso3, name: c.name }} size="sm" />
                <span className="ng-country-name">
                  <strong>{c.name}</strong>
                  <em>
                    {c.continent} · {c.capital || '—'}
                  </em>
                </span>
                <span className="ng-country-stats mono">
                  {fmtPop(c.pop)}
                  <em>{fmtMoney(c.gdp)}</em>
                </span>
              </button>
            ))}
            {filtered.length === 0 && <div className="empty">No countries match. Try another search.</div>}
          </div>
        </aside>

        <main className="ng-map">
          <MapView variant="picker" pickedCountryId={selectedId} onPickCountry={pick} focus={focus} />
          <div className="ng-map-hint">
            <Globe2 size={14} /> Click any country on the map or pick from the list. Drag to pan, scroll to zoom.
          </div>
        </main>

        <aside className="ng-config">
          {selected ? (
            <div className="ng-selected">
              <div className="ng-selected-head">
                <Flag country={{ iso3: selected.iso3, name: selected.name }} size="xl" />
                <div>
                  <h2>{selected.name}</h2>
                  <p>
                    {selected.subregion} · {selected.type}
                  </p>
                  <div className="badge-row">
                    <Badge tone="accent">{selected.incomeGroup.replace(/^\d+\.\s*/, '') || 'Unclassified'}</Badge>
                    {selected.iso3 && <Badge>{selected.iso3}</Badge>}
                  </div>
                </div>
              </div>
              <div className="ng-stats-grid">
                <div>
                  <span>
                    <Users size={13} /> Population
                  </span>
                  <strong className="mono">{fmtPop(selected.pop)}</strong>
                </div>
                <div>
                  <span>
                    <Sparkles size={13} /> GDP (est.)
                  </span>
                  <strong className="mono">{fmtMoney(selected.gdp)}</strong>
                </div>
                <div>
                  <span>GDP per capita</span>
                  <strong className="mono">{pc > 0 ? `$${Math.round(pc).toLocaleString()}` : 'n/a'}</strong>
                </div>
                <div>
                  <span>
                    <Shield size={13} /> Capital
                  </span>
                  <strong>{selected.capital || '—'}</strong>
                </div>
              </div>
              <p className="ng-disclaimer">
                Population and GDP are Natural Earth estimates. Government type, military forces, resources, budgets and politics are model-derived
                scenario assumptions, not real-world intelligence.
              </p>
            </div>
          ) : (
            <div className="ng-placeholder">
              <Globe2 size={30} />
              <h2>Select a country</h2>
              <p>Click the map or choose a nation from the list to see its starting position.</p>
            </div>
          )}

          <div className="ng-options">
            <div className="ng-option-block">
              <h3>Scenario</h3>
              <div className="option-grid two">
                {SCENARIO_IDS.map((id) => (
                  <button key={id} type="button" className={`option-card ${scenario === id ? 'active' : ''}`} onClick={() => setScenario(id)}>
                    <strong>{SCENARIOS[id].name}</strong>
                    <em>{SCENARIOS[id].subtitle}</em>
                  </button>
                ))}
              </div>
              <p className="ng-option-desc">{scenarioDef.description}</p>
            </div>
            <div className="ng-option-block">
              <h3>Difficulty</h3>
              <div className="option-grid four">
                {DIFFICULTY_IDS.map((id) => (
                  <button key={id} type="button" className={`option-card ${difficulty === id ? 'active' : ''}`} onClick={() => setDifficulty(id)}>
                    <strong>{DIFFICULTIES[id].name}</strong>
                  </button>
                ))}
              </div>
              <p className="ng-option-desc">{DIFFICULTIES[difficulty].description}</p>
            </div>
          </div>

          <button type="button" className="btn btn-primary btn-block btn-lg" disabled={!selectedId || starting} onClick={begin}>
            {starting ? 'Forming government…' : selectedId ? `Take office in ${selected?.name ?? ''}` : 'Select a country to begin'}
            <ChevronRight size={18} />
          </button>
        </aside>
      </div>
    </div>
  );
}
