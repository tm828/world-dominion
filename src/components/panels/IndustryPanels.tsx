import { useMemo, useState } from 'react';
import { Building2, Factory, Hammer, MapPin, Wrench } from 'lucide-react';
import type { BuildingType, Province } from '../../types';
import { BUILDING_DEFS, BUILDING_LIST, RESOURCE_BY_ID, type BuildingDef } from '../../sim/constants';
import { ownedProvinces, provincesByOwner } from '../../sim/core';
import { activeConstructionCount, canStartConstruction, constructionCapacity, portCount, portTradeBonus } from '../../sim/construction';
import { fmtMoney, fmtPop } from '../../sim/selectors';
import { cancelConstructionAction, startConstructionAction } from '../../sim/actions';
import { Badge, Empty, Meter, Section, Stat } from '../ui';
import { useAct, type PanelProps } from './shared';

const CATEGORY_LABELS: Record<BuildingDef['category'], string> = {
  industry: 'Industry',
  energy: 'Energy',
  extraction: 'Extraction',
  infrastructure: 'Infrastructure',
  research: 'Research',
  society: 'Society',
};

function ownedSorted(game: PanelProps['game'], countryId: string): Province[] {
  return ownedProvinces(game, countryId).sort((a, b) => b.population * 0.6 + b.gdp * 4 - (a.population * 0.6 + a.gdp * 4));
}

// ---------------------------------------------------------------------------
// Industry & construction
// ---------------------------------------------------------------------------

export function IndustryPanel({ game, c }: PanelProps) {
  const act = useAct();
  const provs = useMemo(() => ownedSorted(game, c.id), [game, c.id]);
  const byOwner = useMemo(() => provincesByOwner(game), [game]);
  const capacity = constructionCapacity(game, c.id, byOwner);
  const activeCount = activeConstructionCount(game, c.id);
  const orders = Object.values(game.construction)
    .filter((o) => o.countryId === c.id)
    .sort((a, b) => a.queuedDay - b.queuedDay);
  const [provinceId, setProvinceId] = useState<string>(c.capitalProvinceId && game.provinces[c.capitalProvinceId]?.ownerId === c.id ? c.capitalProvinceId : provs[0]?.id ?? '');
  const [cat, setCat] = useState<'all' | BuildingDef['category']>('all');
  const selected = game.provinces[provinceId] ?? provs[0] ?? null;
  const provId = selected?.id ?? '';
  const buildings = BUILDING_LIST.filter((b) => cat === 'all' || b.category === cat);

  const factoryCount = provs.reduce((s, p) => s + (p.buildings.civilianFactory ?? 0) + (p.buildings.militaryFactory ?? 0), 0);
  const totalBuildings = provs.reduce((s, p) => s + Object.values(p.buildings).reduce((a, n) => a + (n ?? 0), 0), 0);

  return (
    <div className="panel-stack">
      <Section title="Construction command" subtitle="Projects run in parallel, limited by construction capacity. Each costs money and resources up front.">
        <div className="stat-grid three">
          <Stat label="Construction capacity" value={capacity.toFixed(1)} sub={`${activeCount} active project${activeCount === 1 ? '' : 's'}`} tone="accent" />
          <Stat label="Factories" value={factoryCount} sub="Civilian + military" tone="teal" />
          <Stat label="Total buildings" value={totalBuildings} sub={`Across ${provs.length} provinces`} />
        </div>
        {orders.length > 0 ? (
          <div className="project-list">
            {orders.map((o) => {
              const def = BUILDING_DEFS[o.building];
              const prov = game.provinces[o.provinceId];
              const pct = Math.min(100, (1 - o.workRemaining / Math.max(1, o.workTotal)) * 100);
              return (
                <div key={o.id} className="project-card">
                  <div className="project-head">
                    <div>
                      <strong>{def.name}</strong>
                      <span className="muted small"> · {prov?.name ?? o.provinceId}</span>
                    </div>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => act((g) => cancelConstructionAction(g, o.id))}>
                      Cancel
                    </button>
                  </div>
                  <Meter value={o.workRemaining} max={o.workTotal} tone="accent" showValue={false} />
                  <div className="project-meta">
                    <span>{pct.toFixed(0)}% complete</span>
                    <span>
                      {o.workRemaining.toFixed(0)} work units left · queued day {o.queuedDay}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty>No construction projects running. Pick a province and start a building below.</Empty>
        )}
      </Section>

      <Section title="Build province" subtitle={selected ? `${selected.name} · ${fmtPop(selected.population)} · infrastructure ${Math.round(selected.infrastructure)}` : 'No provinces owned'}>
        {provs.length === 0 ? (
          <Empty>You own no provinces.</Empty>
        ) : (
          <>
            <label className="field">
              <span>Province</span>
              <select value={provId} onChange={(e) => setProvinceId(e.target.value)}>
                {provs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.isCapital ? ' (capital)' : ''} — {fmtPop(p.population)} · infra {Math.round(p.infrastructure)} · GDP {fmtMoney(p.gdp)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <div className="province-mini">
                <div className="province-mini-head">
                  <strong>
                    <MapPin size={13} /> {selected.name}
                  </strong>
                  {selected.isCapital && <Badge tone="accent">Capital</Badge>}
                </div>
                <div className="province-mini-stats">
                  <span>Infra {Math.round(selected.infrastructure)}</span>
                  <span>Stability {Math.round(selected.stability)}</span>
                  <span>{selected.terrain}</span>
                  <span>{fmtMoney(selected.gdp)} GDP</span>
                </div>
                <div className="building-chips">
                  {Object.entries(selected.buildings).filter(([, n]) => (n ?? 0) > 0).length === 0 && <em>No buildings yet.</em>}
                  {Object.entries(selected.buildings)
                    .filter(([, n]) => (n ?? 0) > 0)
                    .map(([k, n]) => (
                      <span key={k}>
                        {BUILDING_DEFS[k as BuildingType]?.name ?? k} ×{n}
                      </span>
                    ))}
                </div>
              </div>
            )}
          </>
        )}
      </Section>

      {provs.length > 0 && (
        <Section title="Building catalogue" subtitle="Costs are paid from the treasury and resource stockpiles immediately">
          <div className="chip-row wrap">
            <button type="button" className={`chip ${cat === 'all' ? 'active' : ''}`} onClick={() => setCat('all')}>
              All
            </button>
            {(Object.keys(CATEGORY_LABELS) as BuildingDef['category'][]).map((k) => (
              <button key={k} type="button" className={`chip ${cat === k ? 'active' : ''}`} onClick={() => setCat(k)}>
                {CATEGORY_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="building-grid">
            {buildings.map((b) => {
              const existing = selected?.buildings[b.id] ?? 0;
              const queued = orders.filter((o) => o.provinceId === provId && o.building === b.id).length;
              const check = canStartConstruction(game, c.id, provId, b.id);
              const needs = Object.entries(b.needs) as [keyof typeof b.needs, number][];
              return (
                <div key={b.id} className={`building-card ${check.ok ? '' : 'disabled'}`}>
                  <div className="building-head">
                    <strong>{b.name}</strong>
                    <span className="building-count mono">
                      {existing + queued}/{b.max}
                    </span>
                  </div>
                  <div className="building-cat">{CATEGORY_LABELS[b.category]}</div>
                  <p>{b.effect}</p>
                  <div className="building-meta">
                    <span className="mono">{fmtMoney(b.cost)}</span>
                    <span>{b.work} work</span>
                  </div>
                  {needs.length > 0 && (
                    <div className="building-needs">
                      Needs{' '}
                      {needs
                        .map(([res, amt]) => `${amt} ${RESOURCE_BY_ID[res]?.unit ?? res} ${RESOURCE_BY_ID[res]?.name ?? res}`)
                        .join(', ')}
                      {selected && (
                        <em>
                          {' '}
                          (have{' '}
                          {needs
                            .map(([res]) => `${c.resources[res]?.stockpile.toFixed(1) ?? 0}`)
                            .join(' / ')})
                        </em>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary btn-block"
                    disabled={!check.ok}
                    title={check.ok ? `Build in ${selected?.name}` : check.message}
                    onClick={() => act((g) => startConstructionAction(g, provId, b.id))}
                  >
                    <Hammer size={13} /> Build in {selected?.name ?? 'province'}
                  </button>
                  {!check.ok && <div className="building-reason">{check.message}</div>}
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Infrastructure
// ---------------------------------------------------------------------------

const INFRA_BUILDINGS: BuildingType[] = ['road', 'railway', 'port', 'airport', 'powerPlant'];

export function InfrastructurePanel({ game, c, goTo }: PanelProps) {
  const act = useAct();
  const provs = useMemo(() => ownedProvinces(game, c.id), [game, c.id]);
  const sorted = useMemo(() => [...provs].sort((a, b) => a.infrastructure - b.infrastructure), [provs]);
  const avgInfra = provs.length > 0 ? provs.reduce((s, p) => s + p.infrastructure, 0) / provs.length : 0;
  const popWeighted = (() => {
    const total = provs.reduce((s, p) => s + p.population, 0);
    if (total <= 0) return avgInfra;
    return provs.reduce((s, p) => s + p.infrastructure * p.population, 0) / total;
  })();
  const [provinceId, setProvinceId] = useState<string>(c.capitalProvinceId && game.provinces[c.capitalProvinceId]?.ownerId === c.id ? c.capitalProvinceId : provs[0]?.id ?? '');
  const selected = game.provinces[provinceId] ?? provs[0] ?? null;
  const provId = selected?.id ?? '';
  const infraOrders = Object.values(game.construction).filter((o) => o.countryId === c.id && INFRA_BUILDINGS.includes(o.building));
  const ports = portCount(game, c.id);
  const bonus = portTradeBonus(game, c.id);

  return (
    <div className="panel-stack">
      <Section title="Infrastructure network" subtitle="Infrastructure amplifies resource output and province GDP. Roads and railways raise it directly.">
        <div className="stat-grid three">
          <Stat label="Average infrastructure" value={`${avgInfra.toFixed(1)}/100`} sub={`Pop-weighted ${popWeighted.toFixed(1)}`} tone={avgInfra >= 60 ? 'pos' : avgInfra >= 40 ? 'warn' : 'neg'} />
          <Stat label="Infrastructure spending" value={`${c.spending.infrastructure.toFixed(1)}% GDP`} sub="Set in Economy" />
          <Stat label="Naval ports" value={ports} sub={`Trade efficiency +${(bonus * 100).toFixed(1)}%`} tone="blue" />
          <Stat label="Provinces" value={provs.length} sub={`${sorted.filter((p) => p.infrastructure < 35).length} under 35`} />
          <Stat label="Air bases" value={provs.reduce((s, p) => s + (p.buildings.airport ?? 0), 0)} sub="Air readiness bonus" />
          <Stat label="Railways" value={provs.reduce((s, p) => s + (p.buildings.railway ?? 0), 0)} sub="+6 infrastructure each" />
        </div>
      </Section>

      <Section title="Provincial public works" subtitle={selected ? `${selected.name} · infrastructure ${Math.round(selected.infrastructure)}/100` : 'Select a province'}>
        {provs.length === 0 ? (
          <Empty>You own no provinces.</Empty>
        ) : (
          <>
            <label className="field">
              <span>Province</span>
              <select value={provId} onChange={(e) => setProvinceId(e.target.value)}>
                {sorted.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.isCapital ? ' (capital)' : ''} — infra {Math.round(p.infrastructure)} · {fmtPop(p.population)}
                  </option>
                ))}
              </select>
            </label>
            {selected && (
              <>
                <div className="meter-stack">
                  <Meter label="Infrastructure" value={selected.infrastructure} tone={selected.infrastructure >= 60 ? 'good' : selected.infrastructure >= 35 ? 'warn' : 'bad'} />
                  <Meter label="Stability" value={selected.stability} tone="teal" />
                </div>
                <div className="quick-build">
                  {INFRA_BUILDINGS.map((b) => {
                    const def = BUILDING_DEFS[b];
                    const check = canStartConstruction(game, c.id, provId, b);
                    return (
                      <button key={b} type="button" className="quick-build-btn" disabled={!check.ok} title={check.ok ? def.effect : check.message} onClick={() => act((g) => startConstructionAction(g, provId, b))}>
                        <strong>
                          {def.name} <span className="mono">{fmtMoney(def.cost)}</span>
                        </strong>
                        <em>{def.effect}</em>
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="link-btn" onClick={() => goTo('industry')}>
                  <Factory size={13} /> Open full building catalogue <Wrench size={12} />
                </button>
              </>
            )}
          </>
        )}
      </Section>

      <Section title="Works in progress" subtitle={`${infraOrders.length} infrastructure project${infraOrders.length === 1 ? '' : 's'}`}>
        {infraOrders.length === 0 ? (
          <Empty>No infrastructure projects under construction.</Empty>
        ) : (
          <div className="project-list">
            {infraOrders.map((o) => {
              const def = BUILDING_DEFS[o.building];
              const prov = game.provinces[o.provinceId];
              return (
                <div key={o.id} className="project-card">
                  <div className="project-head">
                    <div>
                      <strong>
                        <Building2 size={13} /> {def.name}
                      </strong>
                      <span className="muted small"> · {prov?.name ?? o.provinceId}</span>
                    </div>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => act((g) => cancelConstructionAction(g, o.id))}>
                      Cancel
                    </button>
                  </div>
                  <Meter value={1 - o.workRemaining / Math.max(1, o.workTotal)} max={1} tone="blue" showValue={false} />
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Province league table" subtitle="Lowest infrastructure first — click a row to select">
        <div className="prov-rank-list">
          {sorted.slice(0, 24).map((p) => (
            <button key={p.id} type="button" className={`prov-rank-row clickable ${p.id === provId ? 'selected' : ''}`} onClick={() => setProvinceId(p.id)}>
              <div className="prov-rank-name">
                <strong>
                  {p.name} {p.isCapital && <Badge tone="accent">Capital</Badge>}
                </strong>
                <em>
                  {p.terrain} · {fmtPop(p.population)}
                </em>
              </div>
              <div className="bar-track">
                <i className="tone-bg-blue" style={{ width: `${p.infrastructure}%` }} />
              </div>
              <span className="mono">{Math.round(p.infrastructure)}</span>
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}
