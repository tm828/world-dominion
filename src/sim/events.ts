import type { ActionResult, Country, GameEvent, GameState, Province, Severity } from '../types';
import { addEvent, adjustRelation, getRelation, notifyPlayer, ownedProvinces } from './core';
import { respondToProposal } from './diplomacy';
import { applyGrowthShock } from './economy';
import { clamp, noise } from './rng';

type TemplateId =
  | 'economic_boom'
  | 'recession_pressure'
  | 'tax_revolt'
  | 'corruption_scandal'
  | 'energy_crunch'
  | 'food_crisis'
  | 'strike_wave'
  | 'border_incident'
  | 'refugee_crisis'
  | 'tech_breakthrough'
  | 'military_review'
  | 'natural_disaster'
  | 'diplomatic_summit'
  | 'intel_defector'
  | 'budget_crisis';

interface PlayerTemplate {
  id: TemplateId;
  title: string;
  severity: Severity;
  category: GameEvent['category'];
  description: (c: Country, state: GameState) => string;
  choices: { label: string; effects: string }[];
  minDay?: number;
  eligible?: (c: Country, state: GameState) => boolean;
}

const TEMPLATES: PlayerTemplate[] = [
  {
    id: 'economic_boom',
    title: 'Export windfall',
    severity: 'good',
    category: 'economy',
    description: (c) =>
      `Strong external demand for ${c.name}'s exports has produced an unexpected surge in tax receipts and foreign currency earnings. The finance ministry presents the cabinet with options for the windfall.`,
    choices: [
      { label: 'Bank the surplus', effects: 'Treasury gains ~0.5% of GDP. Approval +1.' },
      { label: 'Invest in infrastructure', effects: 'Treasury gains ~0.25% of GDP; infrastructure improves in several provinces; approval +1.' },
    ],
  },
  {
    id: 'recession_pressure',
    title: 'Darkening economic outlook',
    severity: 'warning',
    category: 'economy',
    description: (c) =>
      `Leading indicators in ${c.name} have turned down. Industry associations and unions are both demanding action while the central bank warns against unfunded largesse.`,
    choices: [
      { label: 'Launch a stimulus package', effects: 'Costs ~1.5% of GDP. Growth outlook improves; approval +2.' },
      { label: 'Hold the line on spending', effects: 'Growth outlook worsens; approval -2; treasury gains ~0.4% of GDP.' },
    ],
  },
  {
    id: 'tax_revolt',
    title: 'Taxpayers revolt',
    severity: 'warning',
    category: 'domestic',
    description: (c) =>
      `Protests against the tax burden have spread across ${c.name}. Opposition parties are rallying behind a call for relief.`,
    choices: [
      { label: 'Grant income tax relief', effects: 'Income tax rate -1pp. Approval +4; revenue falls.' },
      { label: 'Enforce collection', effects: 'Treasury gains ~0.3% of GDP. Unrest +4, approval -3.' },
    ],
  },
  {
    id: 'corruption_scandal',
    title: 'Corruption scandal',
    severity: 'warning',
    category: 'domestic',
    description: (c) =>
      `Investigative journalists have exposed procurement fraud involving senior officials in ${c.name}. The public is demanding answers.`,
    choices: [
      { label: 'Order a public inquiry', effects: 'Approval -1, corruption -5, trust +3.' },
      { label: 'Dismiss the reports', effects: 'Corruption +3, trust -3, unrest +2.' },
    ],
  },
  {
    id: 'energy_crunch',
    title: 'Energy price spike',
    severity: 'warning',
    category: 'economy',
    description: (c) =>
      `Global fuel markets have tightened sharply and ${c.name}'s utilities warn of rolling blackouts and price rises.`,
    choices: [
      { label: 'Release strategic reserves', effects: 'Costs ~0.2% of GDP. Mitigates the immediate shortage.' },
      { label: 'Ration energy and let prices rise', effects: 'Unrest +3, approval -2, growth outlook -0.3pp.' },
    ],
  },
  {
    id: 'food_crisis',
    title: 'Food supply emergency',
    severity: 'warning',
    category: 'economy',
    description: (c) =>
      `A poor harvest and export restrictions abroad have pushed food prices beyond reach for many households in ${c.name}.`,
    choices: [
      { label: 'Fund emergency imports', effects: 'Costs ~0.35% of GDP. Food stockpiles replenished; approval +1.' },
      { label: 'Introduce price controls', effects: 'Inflation pressure eases briefly; approval -2, unrest +3.' },
    ],
  },
  {
    id: 'strike_wave',
    title: 'General strike',
    severity: 'warning',
    category: 'domestic',
    description: (c) =>
      `Unions in ${c.name} have called a general strike over pay and conditions. Ports, schools and some factories are shut.`,
    choices: [
      { label: 'Negotiate a settlement', effects: 'Welfare spending +0.3% of GDP. Approval +2, unrest -2.' },
      { label: 'Break the strike', effects: 'Unrest +5, approval -3, civil liberties -2.' },
    ],
  },
  {
    id: 'border_incident',
    title: 'Border incident',
    severity: 'warning',
    category: 'military',
    description: (c) =>
      `Shots were exchanged at a disputed frontier outpost of ${c.name}. The Department of War reports casualties and demands a government response.`,
    choices: [
      { label: 'Issue a diplomatic protest', effects: 'Approval +1; relations with the rival cool slightly.' },
      { label: 'Reinforce the frontier', effects: 'Readiness improves; relations with the rival worsen by 8.' },
    ],
  },
  {
    id: 'refugee_crisis',
    title: 'Refugee wave',
    severity: 'info',
    category: 'diplomacy',
    description: (c) =>
      `Conflict and hardship in a neighbouring region have driven a large influx of refugees towards ${c.name}'s borders.`,
    choices: [
      { label: 'Accept and integrate', effects: 'Costs ~0.2% of GDP. Approval +1, unrest +1, trust +2.' },
      { label: 'Close the borders', effects: 'Approval +2, civil liberties -2, unrest -1; allies note the decision.' },
    ],
  },
  {
    id: 'tech_breakthrough',
    title: 'Research breakthrough',
    severity: 'good',
    category: 'research',
    description: (c) =>
      `Scientists in ${c.name} have announced a significant advance with immediate commercial and strategic applications.`,
    choices: [
      { label: 'Commercialise the discovery', effects: 'Growth outlook +0.5pp; treasury gains ~0.2% of GDP.' },
      { label: 'Open-source the results', effects: 'Active research projects advance; approval +2, trust +2.' },
    ],
  },
  {
    id: 'military_review',
    title: 'Defence review',
    severity: 'info',
    category: 'military',
    description: (c) =>
      `The Department of War has completed a review of ${c.name}'s force posture. It asks the government for strategic guidance on funding.`,
    choices: [
      { label: 'Fund modernisation', effects: 'Costs ~0.4% of GDP. Readiness +5; forces improve.' },
      { label: 'Trim the defence budget', effects: 'Military spending -0.2% of GDP. Approval +1, readiness -3.' },
    ],
  },
  {
    id: 'natural_disaster',
    title: 'Natural disaster',
    severity: 'critical',
    category: 'domestic',
    description: (c) =>
      `An earthquake and severe flooding have struck populated areas of ${c.name}, destroying homes and infrastructure.`,
    choices: [
      { label: 'Mobilise emergency relief', effects: 'Costs ~0.5% of GDP. Approval +2, affected infrastructure restored quickly.' },
      { label: 'Keep spending minimal', effects: 'Unrest +4, approval -3; local infrastructure suffers.' },
    ],
  },
  {
    id: 'diplomatic_summit',
    title: 'Regional summit',
    severity: 'info',
    category: 'diplomacy',
    description: (c) =>
      `${c.name} has been invited to a regional leaders' summit. The foreign ministry asks whether the government will attend and sign a cooperation protocol.`,
    choices: [
      { label: 'Attend and sign the protocol', effects: 'Costs ~0.08% of GDP. Relations improve across the region.' },
      { label: 'Stay away', effects: 'Approval +1 at home; partners note the snub.' },
    ],
  },
  {
    id: 'intel_defector',
    title: 'Intelligence defector',
    severity: 'info',
    category: 'intel',
    description: (c) =>
      `A senior foreign intelligence officer has approached ${c.name}'s embassy offering documents and debriefing.`,
    choices: [
      { label: 'Debrief the defector', effects: 'Active intelligence missions accelerate; counter-intelligence gains a lead.' },
      { label: 'Return the officer quietly', effects: 'Relations with the rival improve by 5; approval +1.' },
    ],
  },
  {
    id: 'budget_crisis',
    title: 'Budget deficit alarm',
    severity: 'warning',
    category: 'economy',
    description: (c) =>
      `Credit rating agencies have warned that ${c.name}'s public finances are on an unsustainable path. The finance ministry proposes corrective measures.`,
    choices: [
      { label: 'Raise VAT by 1 point', effects: 'VAT +1pp. Approval -2; revenue improves.' },
      { label: 'Borrow to bridge the gap', effects: 'Treasury +1% of GDP; debt +1% of GDP; approval -1.' },
    ],
  },
];

interface WorldTemplate {
  id: string;
  title: string;
  severity: Severity;
  description: (state: GameState) => string;
  apply: (state: GameState) => string;
}

const WORLD_EVENTS: WorldTemplate[] = [
  {
    id: 'oil_shock',
    title: 'Oil shock rattles world markets',
    severity: 'warning',
    description: () => 'A major supply disruption has sent crude prices sharply higher. Importers face inflationary pressure while exporters reap windfalls.',
    apply: (state) => {
      state.market.oil.price = clamp(state.market.oil.price * 1.16, state.market.oil.basePrice * 0.4, state.market.oil.basePrice * 2.8);
      state.market.gas.price = clamp(state.market.gas.price * 1.08, state.market.gas.basePrice * 0.4, state.market.gas.basePrice * 2.8);
      return 'Oil and gas prices jump.';
    },
  },
  {
    id: 'commodity_glut',
    title: 'Commodity prices ease',
    severity: 'good',
    description: () => 'Strong harvests and higher output have eased global commodity markets. Energy and food prices are falling.',
    apply: (state) => {
      state.market.oil.price = clamp(state.market.oil.price * 0.93, state.market.oil.basePrice * 0.4, state.market.oil.basePrice * 2.8);
      state.market.gas.price = clamp(state.market.gas.price * 0.94, state.market.gas.basePrice * 0.4, state.market.gas.basePrice * 2.8);
      state.market.food.price = clamp(state.market.food.price * 0.93, state.market.food.basePrice * 0.4, state.market.food.basePrice * 2.8);
      return 'Commodity prices ease.';
    },
  },
  {
    id: 'global_downturn',
    title: 'Global slowdown',
    severity: 'warning',
    description: () => 'A synchronised slowdown across the major economies is cutting demand for exports and weighing on business confidence.',
    apply: (state) => {
      for (const c of Object.values(state.countries)) if (c.alive) applyGrowthShock(state, c, -0.45, 6);
      return 'Growth outlook weakened worldwide.';
    },
  },
  {
    id: 'global_boom',
    title: 'Global recovery gathers pace',
    severity: 'good',
    description: () => 'Trade volumes and investment are rising across the major economies, lifting prospects for exporters and importers alike.',
    apply: (state) => {
      for (const c of Object.values(state.countries)) if (c.alive) applyGrowthShock(state, c, 0.35, 6);
      return 'Growth outlook improves worldwide.';
    },
  },
  {
    id: 'regional_tension',
    title: 'Regional tensions flare',
    severity: 'warning',
    description: () => 'A territorial dispute has escalated into bellicose rhetoric and military exercises. Neighbouring states are on edge.',
    apply: (state) => {
      // Find the most hostile alive pair and worsen their relations slightly
      let worst = -999;
      let pair: [string, string] | null = null;
      for (const [key, r] of Object.entries(state.relations)) {
        const sep = key.indexOf('|');
        const a = key.slice(0, sep);
        const b = key.slice(sep + 1);
        if (state.countries[a]?.alive && state.countries[b]?.alive && r.score < worst) {
          worst = r.score;
          pair = [a, b];
        }
      }
      if (pair) {
        adjustRelation(state, pair[0], pair[1], -5);
        return `Tensions rise between ${state.countries[pair[0]]?.name} and ${state.countries[pair[1]]?.name}.`;
      }
      return 'Regional tensions rise.';
    },
  },
  {
    id: 'regional_summit',
    title: 'Diplomatic thaw',
    severity: 'good',
    description: () => 'Back-channel diplomacy has produced a series of goodwill gestures between rival governments, easing several disputes.',
    apply: (state) => {
      let count = 0;
      for (const [key, r] of Object.entries(state.relations)) {
        if (r.score >= -70 && r.score <= -25 && count < 6) {
          const sep = key.indexOf('|');
          const a = key.slice(0, sep);
          const b = key.slice(sep + 1);
          if (state.countries[a]?.alive && state.countries[b]?.alive) {
            adjustRelation(state, a, b, 4);
            count++;
          }
        }
      }
      return 'Several rivalries cool slightly.';
    },
  },
  {
    id: 'pandemic_scare',
    title: 'Pandemic scare',
    severity: 'warning',
    description: () => 'A novel respiratory virus is spreading across borders. Health authorities urge preparedness while markets wobble.',
    apply: (state) => {
      for (const c of Object.values(state.countries)) if (c.alive) applyGrowthShock(state, c, -0.3, 4);
      return 'Growth outlook dips on public-health uncertainty.';
    },
  },
  {
    id: 'tech_wave',
    title: 'Global technology breakthrough',
    severity: 'good',
    description: () => 'A wave of innovation in computing and energy is lifting productivity expectations across the world economy.',
    apply: (state) => {
      for (const c of Object.values(state.countries)) if (c.alive) applyGrowthShock(state, c, 0.22, 5);
      return 'Productivity outlook improves worldwide.';
    },
  },
  {
    id: 'world_disaster',
    title: 'Humanitarian disaster abroad',
    severity: 'info',
    description: () => 'A devastating cyclone has struck a densely populated region. Governments are under pressure to contribute to international relief.',
    apply: (state) => {
      const pid = state.meta.playerCountryId;
      const p = state.countries[pid];
      if (p?.alive) {
        p.approval = clamp(p.approval + 0.5, 0, 100);
      }
      return 'The world responds to a humanitarian crisis.';
    },
  },
];

/** One unresolved modal player event at a time. */
export function getPendingPlayerEvent(state: GameState): GameEvent | null {
  const pid = state.meta.playerCountryId;
  for (const ev of state.events) {
    if (ev.countryId === pid && ev.chosen === null && ev.modal) return ev;
  }
  return null;
}

function pickTemplate(state: GameState, c: Country): PlayerTemplate | null {
  const day = state.meta.day;
  const eligible = TEMPLATES.filter((t) => (t.minDay ?? 0) <= day && (!t.eligible || t.eligible(c, state)));
  if (eligible.length === 0) return null;
  const idx = Math.floor(noise('pevt', day, c.id, state.meta.seed) * eligible.length) % eligible.length;
  return eligible[idx];
}

function spawnPlayerEvent(state: GameState, c: Country): GameEvent | null {
  if (getPendingPlayerEvent(state)) return null;
  const t = pickTemplate(state, c);
  if (!t) return null;
  return addEvent(state, {
    templateId: `pe_${t.id}`,
    title: t.title,
    description: t.description(c, state),
    severity: t.severity,
    category: t.category,
    countryId: c.id,
    choices: t.choices.map((ch) => ({ label: ch.label, effects: ch.effects })),
    modal: true,
    effectsSummary: 'Cabinet decision required.',
  });
}

function mostHostileRival(state: GameState, c: Country): Country | null {
  let worst = 10;
  let out: Country | null = null;
  for (const [key, r] of Object.entries(state.relations)) {
    if (r.score >= worst) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    const other = a === c.id ? b : b === c.id ? a : null;
    if (!other || other === c.id) continue;
    const oc = state.countries[other];
    if (oc?.alive) {
      worst = r.score;
      out = oc;
    }
  }
  return out;
}

function friendlyCountries(state: GameState, c: Country, minScore = 25): Country[] {
  const out: Country[] = [];
  for (const [key, r] of Object.entries(state.relations)) {
    if (r.score < minScore) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    const other = a === c.id ? b : b === c.id ? a : null;
    if (!other || other === c.id) continue;
    const oc = state.countries[other];
    if (oc?.alive) out.push(oc);
  }
  return out.sort((a, b) => getRelation(state, c.id, b.id).score - getRelation(state, c.id, a.id).score);
}

function applyPlayerChoice(state: GameState, c: Country, templateId: string, choice: number, province?: Province | null): string {
  const gdp = Math.max(1, c.gdp);
  const provs = ownedProvinces(state, c.id);
  const ch = choice === 0 ? 0 : 1;
  switch (templateId) {
    case 'economic_boom':
      if (ch === 0) {
        c.treasury += gdp * 0.005;
        c.approval = clamp(c.approval + 1, 0, 100);
        return `The surplus was banked. Treasury +${(gdp * 0.005).toFixed(1)} $M.`;
      } else {
        c.treasury += gdp * 0.0025;
        for (const p of provs.slice(0, 12)) p.infrastructure = clamp(p.infrastructure + 2, 0, 100);
        c.approval = clamp(c.approval + 1, 0, 100);
        return 'Windfall invested in roads, rail and grids. Infrastructure improved.';
      }
    case 'recession_pressure':
      if (ch === 0) {
        c.treasury -= gdp * 0.015;
        applyGrowthShock(state, c, 0.8, 6);
        c.approval = clamp(c.approval + 2, 0, 100);
        return 'Stimulus launched. Growth outlook +0.8pp.';
      }
      applyGrowthShock(state, c, -0.6, 6);
      c.approval = clamp(c.approval - 2, 0, 100);
      c.treasury += gdp * 0.004;
      return 'Spending held flat; the downturn bites harder.';
    case 'tax_revolt':
      if (ch === 0) {
        c.taxRates.income = Math.max(0, Math.round((c.taxRates.income - 1) * 10) / 10);
        c.approval = clamp(c.approval + 4, 0, 100);
        return 'Income tax cut by 1 point.';
      }
      c.treasury += gdp * 0.003;
      c.unrest = clamp(c.unrest + 4, 0, 100);
      c.approval = clamp(c.approval - 3, 0, 100);
      return 'Collection enforced; protests grow.';
    case 'corruption_scandal':
      if (ch === 0) {
        c.approval = clamp(c.approval - 1, 0, 100);
        c.corruption = clamp(c.corruption - 5, 0, 100);
        c.trust = clamp(c.trust + 3, 0, 100);
        return 'Public inquiry opened. Corruption reduced.';
      }
      c.corruption = clamp(c.corruption + 3, 0, 100);
      c.trust = clamp(c.trust - 3, 0, 100);
      c.unrest = clamp(c.unrest + 2, 0, 100);
      return 'Scandal buried; trust erodes.';
    case 'energy_crunch':
      if (ch === 0) {
        c.treasury -= gdp * 0.002;
        c.resources.oil.stockpile += c.resources.oil.consumption / 12;
        c.resources.gas.stockpile += c.resources.gas.consumption / 12;
        c.resources.oil.shortage = Math.max(0, c.resources.oil.shortage - 0.5);
        c.resources.gas.shortage = Math.max(0, c.resources.gas.shortage - 0.5);
        return 'Strategic reserves released.';
      }
      c.unrest = clamp(c.unrest + 3, 0, 100);
      c.approval = clamp(c.approval - 2, 0, 100);
      applyGrowthShock(state, c, -0.3, 4);
      return 'Energy rationed; economy slows.';
    case 'food_crisis':
      if (ch === 0) {
        c.treasury -= gdp * 0.0035;
        c.resources.food.stockpile += c.resources.food.consumption / 6;
        c.resources.food.shortage = 0;
        c.approval = clamp(c.approval + 1, 0, 100);
        return 'Emergency imports arranged.';
      }
      c.approval = clamp(c.approval - 2, 0, 100);
      c.unrest = clamp(c.unrest + 3, 0, 100);
      return 'Price controls imposed; shortages persist.';
    case 'strike_wave':
      if (ch === 0) {
        c.spending.welfare = Math.round((c.spending.welfare + 0.3) * 10) / 10;
        c.approval = clamp(c.approval + 2, 0, 100);
        c.unrest = clamp(c.unrest - 2, 0, 100);
        return 'Settlement negotiated with the unions.';
      }
      c.unrest = clamp(c.unrest + 5, 0, 100);
      c.approval = clamp(c.approval - 3, 0, 100);
      c.civilLiberties = clamp(c.civilLiberties - 2, 0, 100);
      return 'Strike broken; unrest rises.';
    case 'border_incident': {
      const rival = mostHostileRival(state, c);
      if (ch === 0) {
        c.approval = clamp(c.approval + 1, 0, 100);
        if (rival) adjustRelation(state, c.id, rival.id, -2);
        return 'Diplomatic protest lodged.';
      }
      c.readiness = clamp(c.readiness + 5, 0, 100);
      if (rival) adjustRelation(state, c.id, rival.id, -8);
      return `Frontier reinforced${rival ? `; relations with ${rival.name} -8` : ''}.`;
    }
    case 'refugee_crisis':
      if (ch === 0) {
        c.treasury -= gdp * 0.002;
        c.approval = clamp(c.approval + 1, 0, 100);
        c.unrest = clamp(c.unrest + 1, 0, 100);
        c.trust = clamp(c.trust + 2, 0, 100);
        return 'Refugees accepted and integration programmes funded.';
      }
      c.approval = clamp(c.approval + 2, 0, 100);
      c.civilLiberties = clamp(c.civilLiberties - 2, 0, 100);
      c.unrest = clamp(c.unrest - 1, 0, 100);
      for (const f of friendlyCountries(state, c, 35).slice(0, 5)) adjustRelation(state, c.id, f.id, -3);
      return 'Borders closed; allies criticise the decision.';
    case 'tech_breakthrough':
      if (ch === 0) {
        applyGrowthShock(state, c, 0.5, 6);
        c.treasury += gdp * 0.002;
        return 'Discovery commercialised. Growth outlook +0.5pp.';
      }
      for (const slot of c.research.active) slot.progress += 12;
      c.approval = clamp(c.approval + 2, 0, 100);
      c.trust = clamp(c.trust + 2, 0, 100);
      return 'Research shared openly. Active projects accelerated.';
    case 'military_review':
      if (ch === 0) {
        c.treasury -= gdp * 0.004;
        c.readiness = clamp(c.readiness + 5, 0, 100);
        for (const u of Object.values(state.units)) {
          if (u.countryId === c.id) {
            u.readiness = clamp(u.readiness + 4, 0, 100);
            u.equipment = clamp(u.equipment + 0.02, 0, 1);
          }
        }
        return 'Modernisation funded; forces improve.';
      }
      c.spending.military = Math.max(0.1, Math.round((c.spending.military - 0.2) * 10) / 10);
      c.approval = clamp(c.approval + 1, 0, 100);
      c.readiness = clamp(c.readiness - 3, 0, 100);
      return 'Defence budget trimmed.';
    case 'natural_disaster': {
      const target = province ?? provs.slice().sort((a, b) => b.population - a.population)[0] ?? null;
      if (ch === 0) {
        c.treasury -= gdp * 0.005;
        c.approval = clamp(c.approval + 2, 0, 100);
        if (target) target.infrastructure = clamp(target.infrastructure - 2, 0, 100);
        return 'Emergency relief mobilised.';
      }
      c.unrest = clamp(c.unrest + 4, 0, 100);
      c.approval = clamp(c.approval - 3, 0, 100);
      if (target) target.infrastructure = clamp(target.infrastructure - 8, 0, 100);
      return 'Minimal response; affected areas suffer.';
    }
    case 'diplomatic_summit': {
      const friends = friendlyCountries(state, c, 10).slice(0, 10);
      if (ch === 0) {
        c.treasury -= gdp * 0.0008;
        for (const f of friends) adjustRelation(state, c.id, f.id, 5);
        // Also warm ties with a couple of neutral countries
        let warmed = 0;
        for (const oc of Object.values(state.countries)) {
          if (oc.id === c.id || !oc.alive || friends.some((f) => f.id === oc.id)) continue;
          adjustRelation(state, c.id, oc.id, 2);
          if (++warmed >= 4) break;
        }
        return 'Protocol signed; relations improve across the region.';
      }
      c.approval = clamp(c.approval + 1, 0, 100);
      for (const f of friends.slice(0, 6)) adjustRelation(state, c.id, f.id, -2);
      return 'Summit skipped; partners note the absence.';
    }
    case 'intel_defector':
      if (ch === 0) {
        let boosted = 0;
        for (const m of Object.values(state.intel)) {
          if (m.countryId === c.id && m.status === 'active') {
            m.daysLeft = Math.max(1, m.daysLeft - 8);
            boosted++;
          }
        }
        c.agencyLevel = c.agencyLevel;
        return boosted > 0 ? `Defector debriefed; ${boosted} active mission(s) accelerated.` : 'Defector debriefed; intelligence files updated.';
      }
      {
        const rival = mostHostileRival(state, c);
        if (rival) adjustRelation(state, c.id, rival.id, 5);
        c.approval = clamp(c.approval + 1, 0, 100);
        return 'Officer returned quietly; tensions ease slightly.';
      }
    case 'budget_crisis':
      if (ch === 0) {
        c.taxRates.vat = Math.round((c.taxRates.vat + 1) * 10) / 10;
        c.approval = clamp(c.approval - 2, 0, 100);
        return 'VAT raised by 1 point.';
      }
      c.treasury += gdp * 0.01;
      c.debt += gdp * 0.01;
      c.approval = clamp(c.approval - 1, 0, 100);
      return 'Deficit bridged with borrowing.';
    default:
      return 'Decision recorded.';
  }
}

/** Player answers a normal event choice (or a linked proposal event, which routes to diplomacy). */
export function resolveEventChoice(state: GameState, eventId: string, choiceIndex: number): ActionResult {
  const ev = state.events.find((e) => e.id === eventId);
  if (!ev) return { ok: false, message: 'Event not found.' };
  if (ev.chosen !== null) return { ok: false, message: 'This decision has already been taken.' };
  selectedEventForSummary = ev;
  if (ev.proposalId) {
    const res = respondToProposal(state, ev.proposalId, choiceIndex === 0);
    // respondToProposal marks linked events itself
    return res;
  }
  const pid = state.meta.playerCountryId;
  const c = state.countries[pid];
  if (ev.countryId !== pid || !c?.alive) return { ok: false, message: 'This event is not addressed to your government.' };
  const idx = clamp(Math.floor(choiceIndex), 0, (ev.choices?.length ?? 1) - 1);
  ev.chosen = idx;
  const tpl = ev.templateId.startsWith('pe_') ? ev.templateId.slice(3) : ev.templateId;
  let chosenProvince: Province | null = null;
  if (tpl === 'natural_disaster') {
    const provs = ownedProvinces(state, c.id);
    chosenProvince = provs.slice().sort((a, b) => b.population - a.population)[0] ?? null;
  }
  const summary = applyPlayerChoice(state, c, tpl, idx, chosenProvince);
  ev.effectsSummary = summary;
  notifyPlayer(state, ev.category, ev.severity === 'good' ? 'good' : 'info', `${ev.title}: ${summary}`);
  return { ok: true, message: summary };
}

let selectedEventForSummary: GameEvent | null = null;
void selectedEventForSummary;

/** Called daily by the engine: may spawn a player event and periodic world events. */
export function runDailyEvents(state: GameState): void {
  const day = state.meta.day;
  const pid = state.meta.playerCountryId;
  const pc = state.countries[pid];
  if (pc?.alive) {
    const hasPending = getPendingPlayerEvent(state) !== null;
    if (!hasPending) {
      // First event arrives early to introduce the decision system, then roughly every 3-4 weeks.
      const early = day === 4;
      const due = day > 8 && day % 24 === 0 && noise('pev_due', day, state.meta.seed) < 0.85;
      const randomHit = day > 8 && noise('pev', day, state.meta.seed) < 0.022;
      if (early || due || randomHit) {
        const ev = spawnPlayerEvent(state, pc);
        if (ev) notifyPlayer(state, ev.category, ev.severity, `Cabinet decision required: ${ev.title}.`);
      }
    }
  }
  if (day > 0 && day % 12 === 0) {
    const tpl = WORLD_EVENTS[Math.floor(noise('worldevt', day, state.meta.seed) * WORLD_EVENTS.length) % WORLD_EVENTS.length];
    const summary = tpl.apply(state);
    addEvent(state, {
      templateId: `we_${tpl.id}`,
      title: tpl.title,
      description: tpl.description(state),
      severity: tpl.severity,
      category: 'world',
      effectsSummary: summary,
      modal: false,
    });
    notifyPlayer(state, 'world', tpl.severity === 'info' ? 'info' : tpl.severity, `${tpl.title}. ${summary}`);
  }
}

export const PLAYER_EVENT_TEMPLATE_IDS: string[] = TEMPLATES.map((t) => t.id);
