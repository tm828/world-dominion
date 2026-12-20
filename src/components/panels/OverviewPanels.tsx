import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowRight, CalendarDays, Landmark, Scale, TrendingUp, Wallet } from 'lucide-react';
import type { Country, PanelId, PolicyKey } from '../../types';
import { POLICY_DEFS, GOVT_DEFS, PERSONALITIES } from '../../sim/constants';
import { dateFromDay } from '../../sim/core';
import { computeBudget } from '../../sim/economy';
import { canStartConstruction } from '../../sim/construction';
import { researchSlots } from '../../sim/research';
import { availableTechs } from '../../sim/research';
import {
  debtRatioPct,
  budgetBalancePct,
  fmtMoney,
  fmtPct,
  fmtPop,
  fmtSigned,
  militaryCounts,
  playerWars,
  rankCountries,
  resourceShortageSummary,
} from '../../sim/selectors';
import { Badge, Empty, Flag, Meter, Section, SliderRow, Stat } from '../ui';
import { useAct, type PanelProps } from './shared';
import { setPolicy, setSpending, setTaxRate } from '../../sim/actions';
import { pendingProposalsForPlayer } from '../../sim/actions';

/** Compact axis labels for charts whose values are stored in $M. */
function axisMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}T`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}B`;
  return `${sign}$${Math.round(abs)}M`;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export function OverviewPanel({ game, c, goTo }: PanelProps) {
  const pc = game.meta.playerCountryId;
  const wars = playerWars(game);
  const shortages = resourceShortageSummary(c);
  const proposals = pendingProposalsForPlayer(game);
  const researchIdle = c.research.active.length < researchSlots(c) && availableTechs(c).length > 0;
  const ownProvinces = game.provinceOrder.map((id) => game.provinces[id]).filter((p) => p.ownerId === pc);
  const capacity = Object.values(game.construction).filter((o) => o.countryId === pc).length;
  const affordableProject = ownProvinces.some((p) => (['road', 'farm', 'civilianFactory'] as const).some((b) => canStartConstruction(game, pc, p.id, b).ok));
  const electionSoon = c.nextElectionDay >= 0 && c.nextElectionDay - game.meta.day < 120;
  const approvalRisk = electionSoon && c.approval < 42;

  const alerts: { tone: 'bad' | 'warn' | 'good' | 'info'; text: string; panel?: PanelId }[] = [];
  if (wars.length > 0) alerts.push({ tone: 'bad', text: `At war on ${wars.length} front${wars.length > 1 ? 's' : ''}. Review war directives with the Department of War.`, panel: 'military' });
  if (c.treasury < 0) alerts.push({ tone: 'bad', text: 'Treasury is in the red — the government is borrowing automatically. Raise revenue or cut spending.', panel: 'economy' });
  else if (budgetBalancePct(c) < -1.2) alerts.push({ tone: 'warn', text: `Monthly deficit is ${fmtPct(budgetBalancePct(c))} of GDP. Consider tax or spending adjustments.`, panel: 'economy' });
  if (c.stability < 42) alerts.push({ tone: 'bad', text: 'Stability is fragile. Unrest or scandal could trigger a crisis.', panel: 'government' });
  if (c.unrest > 48) alerts.push({ tone: 'warn', text: 'Unrest is high. Welfare, approval and justice policy affect it.', panel: 'government' });
  if (shortages.length > 0) alerts.push({ tone: 'warn', text: `Resource shortages: ${shortages.map((s) => `${s.res} ${(s.shortage * 100).toFixed(0)}%`).join(', ')}.`, panel: 'trade' });
  if (proposals.length > 0) alerts.push({ tone: 'info', text: `${proposals.length} diplomatic proposal${proposals.length > 1 ? 's' : ''} awaiting your answer.`, panel: 'diplomacy' });
  if (approvalRisk) alerts.push({ tone: 'warn', text: `Election due ${dateFromDay(c.nextElectionDay).labelLong} and approval is only ${Math.round(c.approval)}%.`, panel: 'government' });
  if (researchIdle) alerts.push({ tone: 'info', text: 'A research slot is idle. Queue a technology.', panel: 'research' });
  if (capacity < 3 && affordableProject) alerts.push({ tone: 'info', text: 'Construction capacity is available.', panel: 'industry' });
  if (alerts.length === 0) alerts.push({ tone: 'good', text: 'No urgent crises. The government is stable and the treasury is under control.' });

  const govt = GOVT_DEFS[c.govt];
  const pers = PERSONALITIES[c.personality];
  const mc = militaryCounts(game, c.id);
  const wd = c.warDepartment;

  return (
    <div className="panel-stack">
      <div className="country-hero">
        <Flag country={c} size="xl" />
        <div>
          <h2>{c.name}</h2>
          <p>
            {govt.name} · {c.leaderTitle}
          </p>
          <div className="badge-row">
            <Badge tone="accent">{pers.name}</Badge>
            <Badge tone={c.alive ? 'good' : 'bad'}>{c.alive ? 'Sovereign' : 'Eliminated'}</Badge>
            {wars.length > 0 && <Badge tone="bad">{wars.length} war{wars.length > 1 ? 's' : ''}</Badge>}
          </div>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Population" value={fmtPop(c.population)} sub={`${fmtSigned(c.birthRate - c.deathRate + c.netMigration, 1)} per 1,000 / yr`} />
        <Stat label="GDP" value={fmtMoney(c.gdp)} sub={`${fmtSigned(c.gdpGrowth)}% growth`} tone={c.gdpGrowth >= 0 ? 'pos' : 'neg'} />
        <Stat label="GDP per capita" value={c.population > 0 ? `$${Math.round((c.gdp * 1e6) / c.population).toLocaleString()}` : 'n/a'} sub={`${c.educationIndex > 0.6 ? 'High' : c.educationIndex > 0.35 ? 'Middle' : 'Basic'} human capital`} />
        <Stat label="Treasury" value={fmtMoney(c.treasury)} sub={`Debt ${fmtMoney(c.debt)} (${debtRatioPct(c).toFixed(0)}% GDP)`} tone={c.treasury < 0 ? 'neg' : 'pos'} />
        <Stat label="Approval" value={`${Math.round(c.approval)}%`} sub={`Stability ${Math.round(c.stability)}`} tone={c.approval >= 50 ? 'pos' : 'warn'} />
        <Stat label="Armed forces" value={`${mc.total} formations`} sub={`${fmtPop(c.activePersonnel || mc.personnel)} personnel`} tone="teal" />
      </div>

      <Section title="Situation room" subtitle="Automated briefing from your ministries">
        <ul className="alert-list">
          {alerts.map((a, i) => (
            <li key={i} className={`alert alert-${a.tone}`}>
              {a.tone === 'good' ? <Landmark size={15} /> : <AlertTriangle size={15} />}
              <span>{a.text}</span>
              {a.panel && (
                <button type="button" className="link-btn" onClick={() => goTo(a.panel as PanelId)}>
                  Open <ArrowRight size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Department of War"
        subtitle={`${wd.ministerName} · Doctrine: ${wd.doctrine} · Standing orders: ${wd.standingOrders}`}
        right={
          <button type="button" className="link-btn" onClick={() => goTo('military')}>
            Open <ArrowRight size={12} />
          </button>
        }
      >
        <p className="report-text">{wd.lastReport}</p>
        <p className="muted small">
          {wd.lastReportDay >= 0 ? `Last report: ${dateFromDay(wd.lastReportDay).labelLong}` : 'Awaiting first departmental report.'} Requests for war authorisation, war directives and peace talks are handled in the Military panel.
        </p>
        {wars.length > 0 && (
          <div className="war-chips">
            {wars.map(({ war, view, days }) => (
              <button key={war.id} type="button" className="war-chip" onClick={() => goTo('military')}>
                <strong>{war.name}</strong>
                <span className={view >= 0 ? 'pos' : 'neg'}>
                  {fmtSigned(view, 0)} war score · {days}d
                </span>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Quick access">
        <div className="quick-grid">
          <button type="button" onClick={() => goTo('government')}>
            <Scale size={16} /> Government
          </button>
          <button type="button" onClick={() => goTo('economy')}>
            <Wallet size={16} /> Budget
          </button>
          <button type="button" onClick={() => goTo('military')}>
            <Landmark size={16} /> War Department
          </button>
          <button type="button" onClick={() => goTo('diplomacy')}>
            <TrendingUp size={16} /> Diplomacy
          </button>
          <button type="button" onClick={() => goTo('statistics')}>
            <CalendarDays size={16} /> Statistics
          </button>
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Government
// ---------------------------------------------------------------------------

export function GovernmentPanel({ game, c }: PanelProps) {
  const act = useAct();
  const govt = GOVT_DEFS[c.govt];
  const election = c.nextElectionDay >= 0 ? dateFromDay(c.nextElectionDay) : null;
  return (
    <div className="panel-stack">
      <Section title="Political dashboard" subtitle={`${govt.name} · ${govt.description}`}>
        <div className="meter-stack">
          <Meter label="Approval" value={c.approval} tone={c.approval >= 50 ? 'good' : c.approval >= 35 ? 'warn' : 'bad'} />
          <Meter label="Stability" value={c.stability} tone={c.stability >= 55 ? 'good' : c.stability >= 40 ? 'warn' : 'bad'} />
          <Meter label="Public trust" value={c.trust} tone={c.trust >= 50 ? 'teal' : 'warn'} />
          <Meter label="Corruption" value={c.corruption} tone={c.corruption <= 25 ? 'good' : c.corruption <= 50 ? 'warn' : 'bad'} />
          <Meter label="Unrest" value={c.unrest} tone={c.unrest <= 25 ? 'good' : c.unrest <= 45 ? 'warn' : 'bad'} />
          <Meter label="Civil liberties" value={c.civilLiberties} tone="blue" />
        </div>
        <div className="stat-grid three">
          <Stat label="Election popularity" value={`${Math.round(c.electionPopularity)}%`} sub={`Opposition ${Math.round(c.opposition)}%`} />
          <Stat label="Next election" value={election ? election.label : 'None'} sub={election ? `${Math.max(0, c.nextElectionDay - game.meta.day)} days away` : 'No scheduled elections'} />
          <Stat label="Ruling style" value={PERSONALITIES[c.personality].name} sub={`${govt.democratic ? 'Democratic' : 'Authoritarian'} institutions`} />
        </div>
        {c.lastElectionResult && <p className="note-box">{c.lastElectionResult}</p>}
        {c.demilitarizedUntilDay > game.meta.day && (
          <p className="note-box warn">Demilitarised by treaty until {dateFromDay(c.demilitarizedUntilDay).labelLong}. Offensive military action is restricted.</p>
        )}
      </Section>

      <Section title="Policy programme" subtitle="Sliders take effect immediately and influence monthly outcomes">
        <div className="slider-stack">
          {POLICY_DEFS.map((p) => (
            <SliderRow
              key={p.key}
              label={`${p.name}`}
              value={c.policies[p.key as PolicyKey]}
              min={0}
              max={100}
              step={1}
              suffix={p.key === 'immigration' || p.key === 'trade' || p.key === 'conscription' ? '%' : ''}
              hint={`${p.lowLabel} ↔ ${p.highLabel}. ${p.description}`}
              onChange={(v) => act((g) => setPolicy(g, p.key as PolicyKey, v))}
            />
          ))}
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------

const EXP_KEYS: { key: keyof Country['spending']; label: string; max: number }[] = [
  { key: 'healthcare', label: 'Healthcare', max: 15 },
  { key: 'education', label: 'Education', max: 15 },
  { key: 'military', label: 'Military', max: 20 },
  { key: 'infrastructure', label: 'Infrastructure', max: 12 },
  { key: 'welfare', label: 'Welfare & pensions', max: 18 },
  { key: 'administration', label: 'Administration', max: 8 },
  { key: 'research', label: 'Research & development', max: 6 },
];

const TAX_KEYS: { key: keyof Country['taxRates']; label: string; max: number }[] = [
  { key: 'income', label: 'Personal income tax', max: 60 },
  { key: 'corporate', label: 'Corporate tax', max: 45 },
  { key: 'vat', label: 'Consumption / VAT', max: 35 },
  { key: 'tariff', label: 'Import tariffs', max: 30 },
];

export function EconomyPanel({ game, c }: PanelProps) {
  const act = useAct();
  const gdp = Math.max(1, c.gdp);
  const atWarNow = playerWars(game).length > 0;
  const preview = useMemo(
    () => computeBudget(c, gdp, c.imports > 0 ? c.imports : gdp * 0.13, c.revenueBreakdown.resources ?? 0, atWarNow, c.id === game.meta.playerCountryId ? game.meta.difficulty : 'normal'),
    [c, gdp, atWarNow, game.meta.difficulty, game.meta.playerCountryId],
  );
  const balPct = (preview.balance / gdp) * 100;
  const revParts: [string, number][] = [
    ['Income tax', preview.revenueBreakdown.income],
    ['Corporate tax', preview.revenueBreakdown.corporate],
    ['VAT / consumption', preview.revenueBreakdown.vat],
    ['Tariffs', preview.revenueBreakdown.tariffs],
    ['Resources', preview.revenueBreakdown.resources],
    ['Other', preview.revenueBreakdown.other],
  ];
  const expParts: [string, number][] = [
    ...EXP_KEYS.map((e) => [e.label, preview.parts[e.key]] as [string, number]),
    ['Debt interest', preview.interest],
  ];
  const maxRev = Math.max(...revParts.map((r) => r[1]), 1);
  const maxExp = Math.max(...expParts.map((r) => r[1]), 1);
  const revenueTotal = Math.max(preview.revenue, 1);

  return (
    <div className="panel-stack">
      <Section title="Fiscal position" subtitle={`Live preview as you adjust taxes and spending · resource revenue ${fmtMoney(preview.revenueBreakdown.resources ?? 0)}/yr`}>
        <div className="stat-grid three">
          <Stat label="Revenue" value={fmtMoney(preview.revenue)} sub={`${((preview.revenue / gdp) * 100).toFixed(1)}% of GDP`} tone="pos" />
          <Stat label="Expenditure" value={fmtMoney(preview.expenditure)} sub={`${((preview.expenditure / gdp) * 100).toFixed(1)}% of GDP`} />
          <Stat label="Balance" value={fmtMoney(preview.balance, { sign: true })} sub={`${fmtSigned(balPct, 2)}% of GDP`} tone={preview.balance >= 0 ? 'pos' : 'neg'} />
          <Stat label="Treasury" value={fmtMoney(c.treasury)} sub="Auto-borrows if negative" tone={c.treasury < 0 ? 'neg' : 'pos'} />
          <Stat label="Public debt" value={fmtMoney(c.debt)} sub={`${debtRatioPct(c).toFixed(1)}% of GDP`} tone={debtRatioPct(c) > 90 ? 'warn' : undefined} />
          <Stat label="Policy rate" value={`${c.interestRate.toFixed(2)}%`} sub={`Inflation ${c.inflation.toFixed(1)}%`} />
        </div>
        <div className="stat-grid three">
          <Stat label="GDP growth" value={`${fmtSigned(c.gdpGrowth)}%`} sub={`Potential ${fmtSigned(c.potentialGrowth)}%`} tone={c.gdpGrowth >= 0 ? 'pos' : 'neg'} />
          <Stat label="Unemployment" value={`${c.unemployment.toFixed(1)}%`} sub={`Natural rate ${c.naturalUnemployment.toFixed(1)}%`} />
          <Stat label="Tax efficiency" value={`${(preview.taxEff * 100).toFixed(0)}%`} sub={`Corruption ${Math.round(c.corruption)}`} />
        </div>
      </Section>

      <Section title="Revenue" subtitle="Annualised by source">
        <div className="bar-list">
          {revParts.map(([label, val]) => (
            <div key={label} className="bar-row">
              <span>{label}</span>
              <div className="bar-track">
                <i className="tone-bg-good" style={{ width: `${(val / maxRev) * 100}%` }} />
              </div>
              <strong className="mono">{fmtMoney(val)}</strong>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Expenditure" subtitle="Annualised by ministry">
        <div className="bar-list">
          {expParts.map(([label, val]) => (
            <div key={label} className="bar-row">
              <span>{label}</span>
              <div className="bar-track">
                <i className={label === 'Debt interest' ? 'tone-bg-bad' : 'tone-bg-accent'} style={{ width: `${(val / maxExp) * 100}%` }} />
              </div>
              <strong className="mono">{fmtMoney(val)}</strong>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Tax rates" subtitle="Share of the relevant base">
        <div className="slider-stack">
          {TAX_KEYS.map((t) => (
            <SliderRow
              key={t.key}
              label={t.label}
              value={c.taxRates[t.key]}
              min={0}
              max={t.max}
              step={0.5}
              suffix="%"
              accent="#4fb8b0"
              onChange={(v) => act((g) => setTaxRate(g, t.key, v))}
              hint={`Contributes ${fmtMoney(preview.revenueBreakdown[t.key === 'tariff' ? 'tariffs' : (t.key as 'income' | 'corporate' | 'vat')])} a year (${(((preview.revenueBreakdown[t.key === 'tariff' ? 'tariffs' : (t.key as 'income' | 'corporate' | 'vat')] ?? 0) / revenueTotal) * 100).toFixed(0)}% of revenue).`}
            />
          ))}
        </div>
      </Section>

      <Section title="Spending" subtitle="Ministry budgets as % of GDP per year">
        <div className="slider-stack">
          {EXP_KEYS.map((e) => (
            <SliderRow
              key={e.key}
              label={e.label}
              value={c.spending[e.key]}
              min={0.1}
              max={e.max}
              step={0.1}
              suffix="% GDP"
              onChange={(v) => act((g) => setSpending(g, e.key, v))}
              hint={`${fmtMoney(preview.parts[e.key])} per year.`}
            />
          ))}
        </div>
        <p className="muted small">
          Spending takes effect in the monthly budget cycle on the 1st. Borrowing is automatic when the treasury is negative; cash surpluses repay debt automatically.
        </p>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

const chartTooltipStyle = {
  background: '#0d1828',
  border: '1px solid #2b405c',
  borderRadius: 4,
  fontFamily: 'IBM Plex Sans, sans-serif',
  fontSize: 12,
  color: '#e8eef6',
};

export function StatisticsPanel({ game, c }: PanelProps) {
  const [metric, setMetric] = useState<'gdp' | 'approval' | 'debt' | 'treasury' | 'population' | 'budget'>('gdp');
  const data = useMemo(
    () =>
      game.history.map((h) => ({
        label: h.date.slice(2),
        gdp: Math.round(h.gdp),
        growth: Math.round(h.growth * 100) / 100,
        approval: Math.round(h.approval),
        stability: Math.round(h.stability),
        debt: Math.round(h.debt),
        debtRatio: Math.round(h.debtRatio * 10) / 10,
        treasury: Math.round(h.treasury),
        population: Math.round(h.population / 1e6 * 100) / 100,
        revenue: Math.round(h.revenue),
        expenditure: Math.round(h.expenditure),
        balance: Math.round(h.balance),
        militarySpend: Math.round(h.militarySpend),
        unemployment: Math.round(h.unemployment * 10) / 10,
        inflation: Math.round(h.inflation * 10) / 10,
      })),
    [game.history],
  );

  const rankings = useMemo(
    () => ({
      gdp: rankCountries(game, 'gdp').slice(0, 12),
      population: rankCountries(game, 'population').slice(0, 12),
      military: rankCountries(game, 'militaryStrength').slice(0, 12),
    }),
    [game],
  );

  return (
    <div className="panel-stack">
      <Section title="Historical trends" subtitle={`${data.length} monthly data points · updates on the 1st of each month`}>
        <div className="chip-row">
          {(
            [
              ['gdp', 'GDP'],
              ['approval', 'Approval'],
              ['debt', 'Debt'],
              ['treasury', 'Treasury'],
              ['population', 'Population'],
              ['budget', 'Budget'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={`chip ${metric === k ? 'active' : ''}`} onClick={() => setMetric(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={190}>
            {metric === 'gdp' ? (
              <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gdpFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4fb8b0" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="#4fb8b0" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={52} tickFormatter={axisMoney} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number) => [fmtMoney(v), 'GDP']} />
                <Area type="monotone" dataKey="gdp" stroke="#4fb8b0" strokeWidth={2} fill="url(#gdpFill)" />
              </AreaChart>
            ) : metric === 'approval' ? (
              <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={30} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Line type="monotone" dataKey="approval" name="Approval" stroke="#e0a94a" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="stability" name="Stability" stroke="#5a9fd9" strokeWidth={2} dot={false} />
              </LineChart>
            ) : metric === 'debt' ? (
              <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={50} tickFormatter={axisMoney} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number, name: string) => [name === 'debtRatio' ? `${v}%` : fmtMoney(v), name === 'debtRatio' ? 'Debt / GDP' : 'Debt']} />
                <Line type="monotone" dataKey="debt" name="Debt" stroke="#d9685c" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="debtRatio" name="Debt / GDP %" stroke="#e0a94a" strokeWidth={1.5} dot={false} />
              </AreaChart>
            ) : metric === 'treasury' ? (
              <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={50} tickFormatter={axisMoney} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number) => [fmtMoney(v), 'Treasury']} />
                <Area type="monotone" dataKey="treasury" stroke="#e0a94a" strokeWidth={2} fill="rgba(224,169,74,0.16)" />
              </AreaChart>
            ) : metric === 'population' ? (
              <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v: number) => `${v}M`} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number) => [`${v}M`, 'Population']} />
                <Line type="monotone" dataKey="population" stroke="#9a8fe0" strokeWidth={2} dot={false} />
              </LineChart>
            ) : (
              <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1b2c44" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#1e2f46' }} minTickGap={24} />
                <YAxis tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} width={50} tickFormatter={axisMoney} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: number, name: string) => [fmtMoney(v), name === 'revenue' ? 'Revenue' : 'Expenditure']} />
                <Bar dataKey="revenue" fill="#4fb8b0" radius={[2, 2, 0, 0]} />
                <Bar dataKey="expenditure" fill="#d9685c" radius={[2, 2, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
        <div className="stat-grid three">
          <Stat label="GDP" value={fmtMoney(c.gdp)} sub={`${fmtSigned(c.gdpGrowth)}% YoY`} />
          <Stat label="Debt / GDP" value={`${debtRatioPct(c).toFixed(1)}%`} />
          <Stat label="Population" value={fmtPop(c.population)} />
        </div>
      </Section>

      {(
        [
          ['gdp', 'Largest economies', (v: number) => fmtMoney(v)],
          ['population', 'Most populous nations', (v: number) => fmtPop(v)],
          ['military', 'Strongest militaries', (v: number) => v.toFixed(0)],
        ] as const
      ).map(([key, title, fmt]) => (
        <Section key={key} title={title} subtitle="Top 12 countries">
          <div className="rank-list">
            {rankings[key].map((r, i) => (
              <div key={r.country.id} className={`rank-row ${r.country.id === game.meta.playerCountryId ? 'me' : ''}`}>
                <span className="rank-num">{i + 1}</span>
                <Flag country={r.country} size="sm" />
                <span className="rank-name">{r.country.name}</span>
                <strong className="mono">{fmt(r.value)}</strong>
              </div>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}
