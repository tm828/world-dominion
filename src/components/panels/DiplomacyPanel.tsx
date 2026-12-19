import { useMemo, useState } from 'react';
import { AlertTriangle, Check, HandCoins, Handshake, Landmark, ScrollText, Search, Shield, Swords, X } from 'lucide-react';
import type { TreatyType } from '../../types';
import { dateFromDay, getRelation } from '../../sim/core';
import { relationTier, treatyLabel } from '../../sim/diplomacy';
import { fmtMoney, fmtNum, relationRows } from '../../sim/selectors';
import {
  breakTreatyAction,
  grantAccessAction,
  improveRelationsAction,
  imposeSanctionsAction,
  liftSanctionsAction,
  pendingProposalsForPlayer,
  proposeTreatyAction,
  revokeAccessAction,
  sendAidAction,
} from '../../sim/actions';
import { useApp } from '../../store';
import { Badge, Empty, Flag, Section, Stat } from '../ui';
import { useAct, type PanelProps } from './shared';

const TREATIES: { type: TreatyType; name: string; hint: string }[] = [
  { type: 'nonAggression', name: 'Non-Aggression Pact', hint: 'Neither side attacks the other. Needs positive relations.' },
  { type: 'trade', name: 'Trade Agreement', hint: 'Lifts trade efficiency and widens export markets. Needs cordial relations.' },
  { type: 'defense', name: 'Defence Pact', hint: 'Mutual defence if either party is attacked. Needs friendly relations.' },
  { type: 'alliance', name: 'Alliance', hint: 'Full military alliance and coordinated war efforts. Needs very close relations.' },
  { type: 'militaryAccess', name: 'Military Access', hint: 'Allows your forces through their territory (and theirs through yours).' },
];

export function DiplomacyPanel({ game, c, goTo }: PanelProps) {
  const act = useAct();
  const answerProposal = useApp((s) => s.answerProposal);
  const selectedCountryId = useApp((s) => s.selectedCountryId);
  const selectCountry = useApp((s) => s.selectCountry);
  const pid = c.id;
  const rows = useMemo(() => relationRows(game, pid), [game, pid]);
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.country.name.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  const fallback = rows[0]?.country ?? null;
  const selectedFromMap = selectedCountryId && selectedCountryId !== pid ? game.countries[selectedCountryId] ?? null : null;
  const target = selectedFromMap && selectedFromMap.alive ? selectedFromMap : fallback;
  const targetId = target?.id ?? '';
  const relation = target ? getRelation(game, pid, targetId) : null;
  const tier = relation ? relationTier(relation.score) : null;
  const atWarWith = target ? rows.find((r) => r.country.id === targetId)?.atWar ?? false : false;
  const sanctionedByUs = target ? !!game.sanctions[`${pid}>${targetId}`] : false;
  const sanctionedUs = target ? !!game.sanctions[`${targetId}>${pid}`] : false;
  const ourAccess = target ? !!game.access[`${pid}>${targetId}`] : false;
  const theirAccess = target ? !!game.access[`${targetId}>${pid}`] : false;
  const pending = useMemo(() => pendingProposalsForPlayer(game), [game]);
  const improvedRecently = relation ? game.meta.day - relation.lastImproveDay < 14 && relation.lastImproveDay >= 0 : false;
  const [aidAmount, setAidAmount] = useState<number>(() => Math.round(Math.max(5, Math.min(200, (c.gdp / 100) * 5))));
  const outgoingSanctions = Object.keys(game.sanctions)
    .filter((k) => k.startsWith(`${pid}>`))
    .map((k) => k.slice(pid.length + 1));
  const incomingSanctions = Object.keys(game.sanctions)
    .filter((k) => k.endsWith(`>${pid}`))
    .map((k) => k.slice(0, k.length - pid.length - 1));

  const warRow = rows.find((r) => r.atWar);

  return (
    <div className="panel-stack">
      {pending.length > 0 && (
        <Section
          title="Proposals awaiting your answer"
          subtitle={`${pending.length} formal proposal${pending.length > 1 ? 's' : ''} from foreign governments`}
          className="section-attention"
        >
          <div className="proposal-list">
            {pending.map((p) => {
              const from = game.countries[p.fromId];
              const daysLeft = Math.max(0, p.expiresDay - game.meta.day);
              return (
                <div key={p.id} className="proposal-card">
                  <div className="proposal-head">
                    <Flag country={from} size="sm" />
                    <div>
                      <strong>
                        {treatyLabel(p.type)} — {from?.name ?? p.fromId}
                      </strong>
                      <em>
                        Received {dateFromDay(p.createdDay).labelLong} · expires in {daysLeft} day{daysLeft === 1 ? '' : 's'}
                      </em>
                    </div>
                    <Badge tone={p.type === 'peace' ? 'warn' : 'accent'}>{treatyLabel(p.type)}</Badge>
                  </div>
                  <p>{p.text}</p>
                  <div className="proposal-actions">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => answerProposal(p.id, true)}>
                      <Check size={14} /> Accept
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => answerProposal(p.id, false)}>
                      <X size={14} /> Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Foreign ministry overview" subtitle="Bilateral relations relative to your government">
        <div className="stat-grid three">
          <Stat label="Active countries" value={rows.length} sub="Excluding yourself" />
          <Stat label="Allies & pacts" value={rows.filter((r) => r.isAlly).length} sub="Alliance or defence pact" tone="blue" />
          <Stat label="Trade partners" value={rows.filter((r) => r.relation.trade).length} sub="Trade agreements in force" tone="teal" />
          <Stat label="Wars" value={rows.filter((r) => r.atWar).length} sub={warRow ? warRow.country.name : 'At peace'} tone={rows.some((r) => r.atWar) ? 'neg' : 'pos'} />
          <Stat label="Sanctions imposed" value={outgoingSanctions.length} sub="By us" tone={outgoingSanctions.length > 0 ? 'warn' : undefined} />
          <Stat label="Sanctioned by" value={incomingSanctions.length} sub="Against us" tone={incomingSanctions.length > 0 ? 'neg' : undefined} />
        </div>
        {(incomingSanctions.length > 0 || outgoingSanctions.length > 0) && (
          <div className="sanction-summary">
            {outgoingSanctions.length > 0 && (
              <div>
                <strong>Our sanctions:</strong>{' '}
                {outgoingSanctions.map((id) => (
                  <button key={id} type="button" className="link-btn" onClick={() => selectCountry(id)}>
                    {game.countries[id]?.name ?? id}
                  </button>
                ))}
              </div>
            )}
            {incomingSanctions.length > 0 && (
              <div>
                <strong>Sanctioning us:</strong>{' '}
                {incomingSanctions.map((id) => (
                  <button key={id} type="button" className="link-btn" onClick={() => selectCountry(id)}>
                    {game.countries[id]?.name ?? id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Section>

      <Section title="Bilateral relations" subtitle="Click a country (or a province on the map) to select it">
        <div className="ng-search diplo-search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter countries…" />
        </div>
        <div className="relation-list">
          {filtered.slice(0, 60).map((r) => {
            const t = relationTier(r.relation.score);
            const on = r.country.id === targetId;
            return (
              <button
                key={r.country.id}
                type="button"
                className={`relation-row ${on ? 'selected' : ''} ${r.atWar ? 'at-war' : ''}`}
                onClick={() => selectCountry(r.country.id)}
              >
                <Flag country={r.country} size="sm" />
                <span className="relation-name">
                  <strong>{r.country.name}</strong>
                  <em style={{ color: t.color }}>
                    {r.atWar ? 'At war' : t.label}
                    {r.relation.alliance ? ' · Alliance' : ''}
                    {r.relation.defense && !r.relation.alliance ? ' · Defence' : ''}
                    {r.relation.trade ? ' · Trade' : ''}
                    {r.relation.nap && !r.relation.alliance ? ' · NAP' : ''}
                  </em>
                </span>
                <span className="relation-bar" aria-hidden="true">
                  <i className="relation-zero" />
                  <i
                    className={r.relation.score >= 0 ? 'tone-bg-teal' : 'tone-bg-bad'}
                    style={
                      r.relation.score >= 0
                        ? { left: '50%', width: `${Math.min(50, r.relation.score / 2)}%` }
                        : { left: `${50 - Math.min(50, Math.abs(r.relation.score) / 2)}%`, width: `${Math.min(50, Math.abs(r.relation.score) / 2)}%` }
                    }
                  />
                </span>
                <strong className={`mono relation-score ${r.relation.score >= 0 ? 'pos' : 'neg'}`}>{Math.round(r.relation.score)}</strong>
              </button>
            );
          })}
          {filtered.length === 0 && <Empty>No countries match that filter.</Empty>}
        </div>
        {filtered.length > 60 && <p className="muted small">Showing first 60 of {filtered.length}. Use the filter to narrow the list.</p>}
      </Section>

      {target && relation && (
        <>
          <Section
            title={
              <span className="title-with-flag">
                <Flag country={target} size="md" /> {target.name}
              </span>
            }
            subtitle={`${target.leaderTitle} · ${target.personality} · ${target.continent}`}
            right={<Badge tone={atWarWith ? 'bad' : relation.score >= 30 ? 'teal' : relation.score <= -30 ? 'warn' : 'neutral'}>{atWarWith ? 'At war' : tier?.label ?? 'Neutral'}</Badge>}
          >
            <div className="stat-grid three">
              <Stat label="Relations" value={`${relation.score > 0 ? '+' : ''}${Math.round(relation.score)}`} sub={tier?.label} tone={relation.score >= 0 ? 'pos' : 'neg'} />
              <Stat label="GDP" value={fmtMoney(target.gdp)} sub={`${fmtMoney(target.spending.military)} military`} />
              <Stat label="Military strength" value={fmtNum(target.militaryStrength, 0)} sub={`${target.activePersonnel ? fmtNum(target.activePersonnel, 1) : '0'} personnel`} tone="teal" />
            </div>
            {atWarWith && (
              <p className="note-box warn">
                <AlertTriangle size={14} /> You are at war with {target.name}. Diplomatic initiatives are suspended; direct military policy through the
                Department of War.
                <button type="button" className="link-btn" onClick={() => goTo('military')}>
                  <Swords size={13} /> Open War Department
                </button>
              </p>
            )}

            <div className="diplo-actions">
              <div className="diplo-action-row">
                <div>
                  <strong>
                    <Handshake size={14} /> Diplomatic initiative
                  </strong>
                  <em>Improve relations through quiet diplomacy. Cooldown: 14 days; modest treasury cost.</em>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={atWarWith || improvedRecently}
                  title={atWarWith ? 'Unavailable during war' : improvedRecently ? 'Channels are still busy — wait for the cooldown' : 'Improve relations'}
                  onClick={() => act((g) => improveRelationsAction(g, targetId))}
                >
                  {improvedRecently ? 'Channels busy' : 'Improve relations'}
                </button>
              </div>

              <div className="diplo-action-row">
                <div>
                  <strong>
                    <Landmark size={14} /> Economic sanctions
                  </strong>
                  <em>Restrict bilateral trade and finance. Relations −18; third parties may disapprove.</em>
                </div>
                {sanctionedByUs ? (
                  <button type="button" className="btn btn-sm" onClick={() => act((g) => liftSanctionsAction(g, targetId))}>
                    Lift sanctions
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={relation.alliance}
                    title={relation.alliance ? 'Break the alliance first' : 'Impose sanctions'}
                    onClick={() => act((g) => imposeSanctionsAction(g, targetId))}
                  >
                    Impose sanctions
                  </button>
                )}
              </div>

              <div className="diplo-action-row">
                <div>
                  <strong>
                    <HandCoins size={14} /> Foreign aid
                  </strong>
                  <em>Transfer money from your treasury to buy goodwill. Larger grants raise relations more.</em>
                </div>
                <div className="aid-controls">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, Math.floor(c.treasury))}
                    step={5}
                    value={aidAmount}
                    onChange={(e) => setAidAmount(Math.max(0, Number(e.target.value) || 0))}
                    aria-label="Aid amount in millions of dollars"
                  />
                  <span className="muted small">$M</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={atWarWith || aidAmount <= 0 || c.treasury < aidAmount}
                    onClick={() => act((g) => sendAidAction(g, targetId, aidAmount))}
                  >
                    Send aid
                  </button>
                </div>
              </div>

              <div className="diplo-action-row">
                <div>
                  <strong>
                    <Shield size={14} /> Military access
                  </strong>
                  <em>
                    {ourAccess
                      ? `Our forces may transit ${target.name}.`
                      : theirAccess
                        ? `${target.name}'s forces may transit our territory.`
                        : 'Grant their forces access to our territory (+5 relations), or revoke it.'}
                  </em>
                </div>
                {ourAccess ? (
                  <button type="button" className="btn btn-sm" onClick={() => act((g) => revokeAccessAction(g, targetId))}>
                    Revoke our access
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={atWarWith || theirAccess}
                    title={theirAccess ? `${target.name} already has access` : 'Grant military access'}
                    onClick={() => act((g) => grantAccessAction(g, targetId))}
                  >
                    Grant access
                  </button>
                )}
              </div>
            </div>
            {sanctionedUs && <p className="note-box warn">{target.name} has imposed sanctions on us.</p>}
          </Section>

          <Section title="Treaties & agreements" subtitle={`Negotiate binding agreements with ${target.name}`}>
            <div className="treaty-list">
              {TREATIES.map((t) => {
                const inForce =
                  t.type === 'militaryAccess'
                    ? !!game.access[`${targetId}>${pid}`] || ourAccess
                    : t.type === 'nonAggression'
                      ? relation.nap
                      : t.type === 'trade'
                        ? relation.trade
                        : t.type === 'defense'
                          ? relation.defense
                          : relation.alliance;
                const proposerBlocked = t.type === 'militaryAccess' && ourAccess && !theirAccess;
                return (
                  <div key={t.type} className={`treaty-row ${inForce ? 'in-force' : ''}`}>
                    <div className="treaty-info">
                      <strong>
                        <ScrollText size={14} /> {t.name}
                        {inForce && <Badge tone="teal">In force</Badge>}
                      </strong>
                      <em>{t.hint}</em>
                    </div>
                    {inForce ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        title="Breaking treaties damages relations and reputation"
                        onClick={() => act((g) => breakTreatyAction(g, targetId, t.type))}
                      >
                        Break treaty
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={atWarWith || proposerBlocked}
                        title={
                          atWarWith
                            ? 'Unavailable during war'
                            : proposerBlocked
                              ? 'We already granted them military access — use Revoke our access'
                              : `Propose ${t.name}; ${target.name} decides immediately`
                        }
                        onClick={() => act((g) => proposeTreatyAction(g, targetId, t.type))}
                      >
                        Propose
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="muted small">
              Treaty proposals are evaluated by the recipient&apos;s government based on relations, government type, strategic alignment and existing
              commitments. Incoming offers arrive in the proposals channel at the top of this panel.
            </p>
          </Section>

          {!atWarWith && (
            <Section title="Use of force" subtitle="Military action is delegated to the Department of War">
              <p className="muted small">
                To seek a declaration of war on {target.name}, submit a war authorisation request. The department reviews the case and either declares war
                itself or refuses. Set the target to {target.name} in the War Department.
              </p>
              <button type="button" className="btn btn-sm" onClick={() => goTo('military')}>
                <Swords size={14} /> Open War Department
              </button>
            </Section>
          )}
        </>
      )}

      {!target && <Empty>Select a country on the map or in the list to open diplomatic channels.</Empty>}
    </div>
  );
}
