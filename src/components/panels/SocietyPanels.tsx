import { useMemo, useState } from 'react';
import { Award, BookOpen, ChevronRight, FlaskConical, Lightbulb, Radar, Ship, TrendingDown, TrendingUp } from 'lucide-react';
import type { GameState } from '../../types';
import {
  RESOURCE_DEFS,
  TECHS,
  TECH_BY_ID,
  TECH_CATEGORIES,
  type TechCategory,
  type TechDef,
} from '../../sim/constants';
import { dateFromDay, getRelation, ownedProvinces } from '../../sim/core';
import { countTradeAgreements } from '../../sim/economy';
import { portCount, portTradeBonus } from '../../sim/construction';
import { agencyUpgradeCost, INTEL_MISSIONS, INTEL_MISSION_LIST, intelDuration, intelMissionCost, MAX_AGENCY_LEVEL, type IntelMissionDef } from '../../sim/intel';
import { autoPickTech, availableTechs, monthlyResearchPoints, researchCapacity, researchSlots, techMoneyCost } from '../../sim/research';
import { playerCountry, relationRows } from '../../sim/selectors';
import { fmtMoney, fmtPop, fmtSigned } from '../../sim/selectors';
import {
  cancelResearchAction,
  setPolicy,
  setStockpileTargetAction,
  startIntelAction,
  startResearchAction,
  tradeResourceAction,
  upgradeAgencyAction,
} from '../../sim/actions';
import { Badge, Empty, Flag, Meter, Section, SliderRow, Stat } from '../ui';
import { fmtMonths, useAct, type PanelProps } from './shared';

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------

export function ResearchPanel({ game, c }: PanelProps) {
  const act = useAct();
  const provs = ownedProvinces(game, c.id);
  const slots = researchSlots(c);
  const points = monthlyResearchPoints(game, c, provs);
  const capacity = researchCapacity(provs);
  const [filter, setFilter] = useState<'all' | TechCategory>('all');
  const completed = new Set(c.research.completed);
  const active = c.research.active;
  const activeIds = new Set(active.map((a) => a.techId));

  const grouped = useMemo(() => {
    const cats = filter === 'all' ? TECH_CATEGORIES : TECH_CATEGORIES.filter((x) => x.id === filter);
    return cats.map((cat) => ({
      cat,
      techs: TECHS.filter((t) => t.category === cat.id),
    }));
  }, [filter]);

  const suggestion = active.length < slots ? autoPickTech(game, c) : null;

  const stateOf = (t: TechDef): 'done' | 'active' | 'available' | 'locked' => {
    if (completed.has(t.id)) return 'done';
    if (activeIds.has(t.id)) return 'active';
    if (t.prereq && !completed.has(t.prereq)) return 'locked';
    return 'available';
  };

  const start = (t: TechDef) => act((g) => startResearchAction(g, t.id));

  return (
    <div className="panel-stack">
      <Section title="Research programme" subtitle="Research points accumulate daily and complete projects automatically">
        <div className="stat-grid three">
          <Stat label="Research output" value={`${points.toFixed(1)} pts/mo`} sub={`${capacity.toFixed(1)} from facilities`} tone="teal" />
          <Stat label="Slots in use" value={`${active.length} / ${slots}`} sub="Unlocks with education & GDP" tone={active.length < slots ? 'warn' : undefined} />
          <Stat label="Technologies" value={`${completed.size} / ${TECHS.length}`} sub="Completed" tone="accent" />
        </div>
        {suggestion && (
          <div className="suggest-row">
            <Lightbulb size={15} />
            <span>
              Suggested next: <strong>{suggestion.name}</strong> ({suggestion.cost} pts, {fmtMoney(techMoneyCost(c, suggestion))})
            </span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => start(suggestion)}>
              Start
            </button>
          </div>
        )}
      </Section>

      <Section title="Active projects" subtitle={`${slots} slot${slots === 1 ? '' : 's'} available`}>
        {active.length === 0 ? (
          <Empty>No active research. Pick a technology below or use the suggestion.</Empty>
        ) : (
          <div className="project-list">
            {active.map((slot) => {
              const t = TECH_BY_ID[slot.techId];
              if (!t) return null;
              const cat = TECH_CATEGORIES.find((x) => x.id === t.category);
              const pct = Math.min(100, (slot.progress / t.cost) * 100);
              const monthsLeft = points > 0 ? Math.max(0, (t.cost - slot.progress) / points) : 0;
              return (
                <div key={slot.techId} className="project-card">
                  <div className="project-head">
                    <div>
                      <strong>{t.name}</strong>
                      <span className="badge" style={{ borderColor: cat?.color, color: cat?.color }}>
                        {cat?.name} · Tier {t.tier}
                      </span>
                    </div>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => act((g) => cancelResearchAction(g, slot.techId))}>
                      Cancel
                    </button>
                  </div>
                  <p className="muted small">{t.description}</p>
                  <Meter value={slot.progress} max={t.cost} tone="teal" showValue={false} />
                  <div className="project-meta">
                    <span>
                      {slot.progress.toFixed(1)} / {t.cost} pts
                    </span>
                    <span>≈ {monthsLeft <= 0 ? 'completing' : `${monthsLeft.toFixed(1)} months`} remaining</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Technology catalogue" subtitle="Prerequisites unlock higher tiers">
        <div className="chip-row wrap">
          <button type="button" className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            All
          </button>
          {TECH_CATEGORIES.map((cat) => (
            <button key={cat.id} type="button" className={`chip ${filter === cat.id ? 'active' : ''}`} onClick={() => setFilter(cat.id)} style={filter === cat.id ? { borderColor: cat.color, color: cat.color } : undefined}>
              {cat.name}
            </button>
          ))}
        </div>
        <div className="tech-groups">
          {grouped.map(({ cat, techs }) => (
            <div key={cat.id} className="tech-group">
              <h4 style={{ color: cat.color }}>
                {cat.name} <span>{techs.filter((t) => completed.has(t.id)).length}/{techs.length}</span>
              </h4>
              {techs.map((t) => {
                const st = stateOf(t);
                const money = techMoneyCost(c, t);
                return (
                  <div key={t.id} className={`tech-row state-${st}`}>
                    <div className="tech-main">
                      <div className="tech-title">
                        <strong>{t.name}</strong>
                        <span>Tier {t.tier}</span>
                        {st === 'done' && <Badge tone="good">Researched</Badge>}
                        {st === 'active' && <Badge tone="teal">In progress</Badge>}
                        {st === 'locked' && <Badge>Requires {TECH_BY_ID[t.prereq ?? '']?.name ?? t.prereq}</Badge>}
                      </div>
                      <p className="muted small">{t.description}</p>
                      <div className="tech-effects">
                        {Object.entries(t.effects).map(([k, v]) => (
                          <span key={k}>
                            {k}: +{Math.round((v as number) * 100)}%
                          </span>
                        ))}
                        <span>
                          {t.cost} pts · {fmtMoney(money)}
                        </span>
                      </div>
                    </div>
                    {st === 'available' && (
                      <button type="button" className="btn btn-sm btn-primary" disabled={active.length >= slots || c.treasury < money} title={active.length >= slots ? 'All research slots are busy' : c.treasury < money ? 'Treasury too small' : 'Start research'} onClick={() => start(t)}>
                        Start
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Intelligence
// ---------------------------------------------------------------------------

export function IntelligencePanel({ game, c }: PanelProps) {
  const act = useAct();
  const [missionType, setMissionType] = useState<IntelMissionDef['type']>('recon_economy');
  const [targetId, setTargetId] = useState<string>('');
  const others = useMemo(() => Object.values(game.countries).filter((x) => x.alive && x.id !== c.id).sort((a, b) => a.name.localeCompare(b.name)), [game.countries, c.id]);
  const def = INTEL_MISSIONS[missionType];
  const cost = intelMissionCost(game, c.id, missionType);
  const duration = intelDuration(game, c.id, missionType);
  const chance = Math.min(0.96, def.baseChance + 0.045 * (c.agencyLevel - 1) + (c.educationIndex - 0.4) * 0.15);
  const upgradeCost = agencyUpgradeCost(c);
  const missions = Object.values(game.intel)
    .filter((m) => m.countryId === c.id)
    .sort((a, b) => (a.status === b.status ? b.startDay - a.startDay : a.status === 'active' ? -1 : 1));
  const active = missions.filter((m) => m.status === 'active');
  const recent = missions.filter((m) => m.status === 'done').slice(0, 10);
  const effectiveTarget = targetId || others[0]?.id || '';
  const targetCountry = game.countries[effectiveTarget];

  return (
    <div className="panel-stack">
      <Section title="Intelligence agency" subtitle="Gather information, steal secrets and defend against hostile networks">
        <div className="stat-grid three">
          <Stat label="Agency level" value={`${c.agencyLevel} / ${MAX_AGENCY_LEVEL}`} sub="Higher levels cut cost & duration" tone="purple" />
          <Stat label="Active missions" value={active.length} sub={`${recent.length} recently completed`} tone="teal" />
          <Stat label="Treasury" value={fmtMoney(c.treasury)} tone={c.treasury < 0 ? 'neg' : 'pos'} />
        </div>
        <Meter label="Agency capability" value={c.agencyLevel} max={MAX_AGENCY_LEVEL} tone="purple" />
        <div className="inline-actions">
          <button type="button" className="btn btn-sm btn-primary" disabled={c.agencyLevel >= MAX_AGENCY_LEVEL || c.treasury < upgradeCost} onClick={() => act((g) => upgradeAgencyAction(g))}>
            Expand agency — {fmtMoney(upgradeCost)}
          </button>
          {c.agencyLevel >= MAX_AGENCY_LEVEL && <span className="muted small">Maximum capability reached.</span>}
        </div>
      </Section>

      <Section title="New operation" subtitle="Choose a mission and a foreign target">
        <div className="mission-grid">
          {INTEL_MISSION_LIST.map((m) => (
            <button key={m.type} type="button" className={`mission-card ${missionType === m.type ? 'active' : ''}`} onClick={() => setMissionType(m.type)}>
              <strong>{m.name}</strong>
              <em>{fmtMoney(intelMissionCost(game, c.id, m.type))} · {intelDuration(game, c.id, m.type)} days</em>
            </button>
          ))}
        </div>
        <p className="muted small">{def.description}</p>
        {def.needsTarget && (
          <label className="field">
            <span>Target country</span>
            <select value={effectiveTarget} onChange={(e) => setTargetId(e.target.value)}>
              {others.map((o) => {
                const rel = getRelation(game, c.id, o.id);
                return (
                  <option key={o.id} value={o.id}>
                    {o.name} — relations {Math.round(rel.score)}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        <div className="mission-summary">
          <span>
            Cost <strong className="mono">{fmtMoney(cost)}</strong>
          </span>
          <span>
            Duration <strong className="mono">{duration} days</strong>
          </span>
          <span>
            Est. success <strong className="mono">{Math.round(chance * 100)}%</strong>
          </span>
        </div>
        {def.needsTarget && targetCountry && (
          <div className="mini-target">
            <Flag country={targetCountry} size="sm" />
            <span>
              {targetCountry.name} · {targetCountry.personality} · strength {targetCountry.militaryStrength.toFixed(0)}
            </span>
          </div>
        )}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={c.treasury < cost || (def.needsTarget && !effectiveTarget) || active.length >= 6}
          onClick={() => act((g) => startIntelAction(g, missionType, def.needsTarget ? effectiveTarget : undefined))}
        >
          <Radar size={15} /> Launch operation
        </button>
        {active.length >= 6 && <p className="muted small">Too many operations are already running.</p>}
      </Section>

      <Section title="Active operations">
        {active.length === 0 ? (
          <Empty>No operations in the field.</Empty>
        ) : (
          <div className="project-list">
            {active.map((m) => {
              const md = INTEL_MISSIONS[m.type];
              const tc = game.countries[m.targetId];
              const pct = m.totalDays > 0 ? ((m.totalDays - m.daysLeft) / m.totalDays) * 100 : 0;
              return (
                <div key={m.id} className="project-card">
                  <div className="project-head">
                    <div>
                      <strong>{md.name}</strong>
                      {tc && <span className="muted small"> → {tc.name}</span>}
                    </div>
                    <Badge tone="teal">{m.daysLeft}d left</Badge>
                  </div>
                  <Meter value={pct} max={100} tone="teal" showValue={false} />
                  <div className="project-meta">
                    <span>Success chance {Math.round(m.successChance * 100)}%</span>
                    <span>Started {dateFromDay(m.startDay).label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Field reports">
        {recent.length === 0 ? (
          <Empty>No completed missions yet. Reports appear here when operations finish.</Empty>
        ) : (
          <div className="report-list">
            {recent.map((m) => {
              const md = INTEL_MISSIONS[m.type];
              const tc = game.countries[m.targetId];
              return (
                <div key={m.id} className="report-card">
                  <div className="report-head">
                    <strong>
                      {md.name}
                      {tc ? ` — ${tc.name}` : ''}
                    </strong>
                    <Badge tone={m.discovered ? 'bad' : 'neutral'}>{dateFromDay(m.startDay).label}</Badge>
                  </div>
                  <p>{m.result ?? 'Operation concluded without actionable findings.'}</p>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trade & resources
// ---------------------------------------------------------------------------

export function TradePanel({ game, c }: PanelProps) {
  const act = useAct();
  const provs = ownedProvinces(game, c.id);
  const partners = useMemo(() => relationRows(game, c.id).filter((r) => r.relation.trade), [game, c.id]);
  const agreements = countTradeAgreements(game, c.id);
  const ports = portCount(game, c.id);
  const bonus = portTradeBonus(game, c.id);
  return (
    <div className="panel-stack">
      <Section title="Trade overview" subtitle="Resources are produced monthly, consumed by the economy and stored as stockpiles">
        <div className="stat-grid three">
          <Stat label="Exports" value={fmtMoney(c.exports)} sub="Annualised" tone="pos" />
          <Stat label="Imports" value={fmtMoney(c.imports)} sub={`Tariff revenue ${fmtMoney(c.revenueBreakdown?.tariffs ?? 0)}`} />
          <Stat label="Trade agreements" value={agreements} sub={`${partners.length} partner${partners.length === 1 ? '' : 's'}`} tone="teal" />
          <Stat label="Naval ports" value={ports} sub={`+${Math.round(bonus * 1000) / 10}% trade efficiency from ports`} tone="blue" />
          <Stat label="Trade policy" value={`${c.policies.trade}/100`} sub={c.policies.trade >= 60 ? 'Open economy' : c.policies.trade <= 35 ? 'Protectionist' : 'Mixed'} />
          <Stat label="Resource revenue" value={fmtMoney(c.revenueBreakdown?.resources ?? 0)} sub="Royalties & sales, annualised" />
        </div>
      </Section>

      <Section title="Commodity desk" subtitle="Buy or sell months of consumption at market prices. Prices move monthly.">
        <div className="resource-list">
          {RESOURCE_DEFS.map((def) => {
            const rs = c.resources[def.id];
            const mkt = game.market[def.id];
            const monthlyC = Math.max((rs.consumption || 0) / 12, 0.0001);
            const monthsStock = rs.stockpile / monthlyC;
            const shortage = rs.shortage ?? 0;
            const trendUp = (mkt.trend ?? 0) >= 0;
            const buy1 = monthlyC * 1.06 * mkt.price;
            return (
              <div key={def.id} className={`resource-row ${shortage > 0.02 ? 'shortage' : ''}`}>
                <div className="resource-head">
                  <span className="res-swatch" style={{ background: def.color }} />
                  <div className="resource-name">
                    <strong>{def.name}</strong>
                    <em>
                      {def.unit} · {def.description}
                    </em>
                  </div>
                  <div className="resource-price mono">
                    ${mkt.price.toFixed(mkt.price < 20 ? 2 : 1)}
                    <span className={trendUp ? 'pos' : 'neg'}>
                      {trendUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {fmtSigned(mkt.trend ?? 0, 1)}%
                    </span>
                  </div>
                </div>
                <div className="resource-metrics">
                  <span>
                    Prod/yr <strong className="mono">{rs.production.toFixed(1)}</strong>
                  </span>
                  <span>
                    Use/yr <strong className="mono">{rs.consumption.toFixed(1)}</strong>
                  </span>
                  <span>
                    Net <strong className={`mono ${rs.production >= rs.consumption ? 'pos' : 'neg'}`}>{fmtSigned(rs.production - rs.consumption, 1)}</strong>
                  </span>
                  <span>
                    Stock <strong className={`mono ${monthsStock < 1 ? 'neg' : ''}`}>{monthsStock.toFixed(1)} mo</strong>
                  </span>
                  {shortage > 0.02 && <Badge tone="bad">Shortage {(shortage * 100).toFixed(0)}%</Badge>}
                </div>
                <div className="resource-controls">
                  <div className="resource-trade">
                    <button type="button" className="btn btn-xs" disabled={c.treasury < buy1} onClick={() => act((g) => tradeResourceAction(g, def.id, 1))} title={`≈ ${fmtMoney(buy1)}`}>
                      Import 1 mo
                    </button>
                    <button type="button" className="btn btn-xs" disabled={c.treasury < buy1 * 3} onClick={() => act((g) => tradeResourceAction(g, def.id, 3))} title={`≈ ${fmtMoney(buy1 * 3)}`}>
                      Import 3 mo
                    </button>
                    <button type="button" className="btn btn-xs" disabled={rs.stockpile <= 0.0001} onClick={() => act((g) => tradeResourceAction(g, def.id, -1))}>
                      Export 1 mo
                    </button>
                    <button type="button" className="btn btn-xs" disabled={rs.stockpile <= 0.0001} onClick={() => act((g) => tradeResourceAction(g, def.id, -3))}>
                      Export 3 mo
                    </button>
                  </div>
                  <SliderRow
                    label="Stockpile target"
                    value={rs.targetMonths}
                    min={0}
                    max={12}
                    step={1}
                    suffix=" mo"
                    onChange={(v) => act((g) => setStockpileTargetAction(g, def.id, v))}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <p className="muted small">
          {provs.length} provinces supply your resource base. Shortages reduce industrial output and raise unrest. Use the Trade treaty in Diplomacy to widen markets.
        </p>
      </Section>

      <Section title="Trade partners" subtitle={partners.length > 0 ? `${partners.length} economies linked by trade agreements` : 'No trade agreements yet'}>
        {partners.length === 0 ? (
          <Empty>Propose a Trade Agreement in the Diplomacy panel with a country that has relations of +30 or better.</Empty>
        ) : (
          <div className="partner-list">
            {partners.map((p) => (
              <div key={p.country.id} className="partner-row">
                <Flag country={p.country} size="sm" />
                <span>{p.country.name}</span>
                <em className="mono">{fmtMoney(p.country.gdp)}</em>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Population
// ---------------------------------------------------------------------------

export function PopulationPanel({ game, c }: PanelProps) {
  const act = useAct();
  const provs = useMemo(() => ownedProvinces(game, c.id).sort((a, b) => b.population - a.population), [game, c.id]);
  const growth = c.birthRate - c.deathRate + c.netMigration;
  const totalPop = Math.max(1, c.population);
  const top = provs.slice(0, 12);
  const ageCirc = [
    { label: 'Children 0–14', value: c.age0, color: '#4fb8b0' },
    { label: 'Working age 15–64', value: c.age15, color: '#e0a94a' },
    { label: 'Elderly 65+', value: c.age65, color: '#9a8fe0' },
  ];
  const owned = game.countries[game.meta.playerCountryId];
  void owned;
  return (
    <div className="panel-stack">
      <Section title="Demographics" subtitle={`${fmtPop(c.population)} citizens across ${provs.length} provinces`}>
        <div className="stat-grid three">
          <Stat label="Population" value={fmtPop(c.population)} sub={`${fmtSigned(growth, 2)} per 1,000 / yr`} tone={growth >= 0 ? 'pos' : 'neg'} />
          <Stat label="Birth rate" value={`${c.birthRate.toFixed(1)}‰`} sub="Per 1,000 residents" />
          <Stat label="Death rate" value={`${c.deathRate.toFixed(1)}‰`} sub="Per 1,000 residents" />
          <Stat label="Net migration" value={`${fmtSigned(c.netMigration, 1)}‰`} sub={c.netMigration >= 0 ? 'Net inflow' : 'Net outflow'} />
          <Stat label="Workforce" value={fmtPop(c.workforce)} sub={`${((c.workforce / totalPop) * 100).toFixed(1)}% of population`} />
          <Stat label="Unemployment" value={`${c.unemployment.toFixed(1)}%`} sub={`Natural ${c.naturalUnemployment.toFixed(1)}%`} tone={c.unemployment > c.naturalUnemployment + 3 ? 'warn' : undefined} />
        </div>
      </Section>

      <Section title="Age structure">
        <div className="age-bar">
          {ageCirc.map((a) => (
            <div key={a.label} style={{ width: `${a.value}%`, background: a.color }} title={`${a.label}: ${a.value.toFixed(1)}%`} />
          ))}
        </div>
        <div className="age-legend">
          {ageCirc.map((a) => (
            <span key={a.label}>
              <i style={{ background: a.color }} /> {a.label} <strong className="mono">{a.value.toFixed(1)}%</strong>
            </span>
          ))}
        </div>
      </Section>

      <Section title="Human development" subtitle="Education and health drive research output, productivity and approval">
        <div className="meter-stack">
          <Meter label="Education index" value={c.educationIndex * 100} tone="blue" />
          <Meter label="Health index" value={c.healthIndex * 100} tone="teal" />
          <Meter label="Living standard" value={c.livingStandard * 100} tone="accent" />
          <Meter label="Approval" value={c.approval} tone={c.approval >= 50 ? 'good' : 'warn'} />
        </div>
        <div className="stat-grid three">
          <Stat label="Active personnel" value={fmtPop(c.activePersonnel)} sub={`Manpower pool ${fmtPop(c.manpower)}`} />
          <Stat label="GDP per capita" value={totalPop > 0 ? `$${Math.round((c.gdp * 1e6) / totalPop).toLocaleString()}` : 'n/a'} />
          <Stat label="Provinces held" value={provs.length} sub={`${provs.filter((p) => p.isCapital).length} capital`} />
        </div>
      </Section>

      <Section title="Migration & service policy" subtitle="Applies immediately to monthly population change">
        <div className="slider-stack">
          <SliderRow
            label="Immigration openness"
            value={c.policies.immigration}
            min={0}
            max={100}
            step={1}
            hint="Open borders raise net migration and the labour pool; closed borders reduce arrivals and social friction."
            onChange={(v) => act((g) => setPolicy(g, 'immigration', v))}
          />
          <SliderRow
            label="Military conscription"
            value={c.policies.conscription}
            min={0}
            max={100}
            step={1}
            hint="Expands the manpower pool and lowers recruitment costs, but is unpopular and drags on growth."
            onChange={(v) => act((g) => setPolicy(g, 'conscription', v))}
          />
        </div>
      </Section>

      <Section title="Most populous provinces">
        {top.length === 0 ? (
          <Empty>No provinces owned.</Empty>
        ) : (
          <div className="prov-rank-list">
            {top.map((p) => {
              const share = (p.population / totalPop) * 100;
              const dens = p.areaSqKm > 0 ? p.population / p.areaSqKm : 0;
              return (
                <div key={p.id} className="prov-rank-row">
                  <div className="prov-rank-name">
                    <strong>
                      {p.name} {p.isCapital && <Badge tone="accent">Capital</Badge>}
                    </strong>
                    <em>
                      {p.terrain} · {dens.toFixed(dens < 10 ? 1 : 0)}/km²
                    </em>
                  </div>
                  <div className="bar-track">
                    <i className="tone-bg-teal" style={{ width: `${share}%` }} />
                  </div>
                  <span className="mono">{fmtPop(p.population)}</span>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
