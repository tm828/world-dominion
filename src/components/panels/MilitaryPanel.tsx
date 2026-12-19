import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Crosshair, Flag as FlagIcon, MapPin, Shield, Swords, X } from 'lucide-react';
import type { PeaceDirective, StandingOrders, WarAuthorisation, WarDoctrine } from '../../types';
import { UNIT_TYPES } from '../../sim/constants';
import { countryBattles, countryUnits, dateFromDay, ownedProvinces, warSideOf } from '../../sim/core';
import { warView } from '../../sim/diplomacy';
import { militaryCounts, fmtMoney, fmtPop, fmtSigned, playerWars } from '../../sim/selectors';
import { getWorld } from '../../sim/worldData';
import { getWarDirective, targetableProvinces, warDirectiveSummary } from '../../sim/warDepartment';
import {
  requestPeaceTalksAction,
  requestWarAuthorisationAction,
  setDoctrineAction,
  setStandingOrdersAction,
  setWarDirectiveAction,
} from '../../sim/actions';
import { Badge, Empty, Flag, Section, Stat } from '../ui';
import { useAct, type PanelProps } from './shared';
import { useApp } from '../../store';

const DOCTRINES: { id: WarDoctrine; name: string; blurb: string }[] = [
  { id: 'defensive', name: 'Defensive', blurb: 'Prioritise homeland security, low provocation and restrained force posture.' },
  { id: 'balanced', name: 'Balanced', blurb: 'Weigh diplomatic standing, readiness and opportunity evenly.' },
  { id: 'offensive', name: 'Offensive', blurb: 'Bold campaign planning, forward deployment and maximum pressure.' },
];

const ORDERS: { id: StandingOrders; name: string; blurb: string }[] = [
  { id: 'hold', name: 'Hold', blurb: 'Garrison only. Do not provoke neighbours.' },
  { id: 'defend', name: 'Defend', blurb: 'Protect the homeland and respond to incursions.' },
  { id: 'advance', name: 'Advance', blurb: 'Seize favourable opportunities and mobilise reserves.' },
  { id: 'all_out', name: 'All-out', blurb: 'Maximum military effort and mobilisation.' },
];

const STANCES: { id: PeaceDirective; name: string; blurb: string }[] = [
  { id: 'seek_peace', name: 'Seek peace', blurb: 'Department looks for an early settlement and makes overtures.' },
  { id: 'press_aims', name: 'Press war aims', blurb: 'Keep fighting while seeking a favourable negotiated peace.' },
  { id: 'fight_on', name: 'Fight on', blurb: 'Pursue victory; no peace overtures unless ordered.' },
];

const GOALS: { id: WarAuthorisation['goal']; name: string; blurb: string }[] = [
  { id: 'punitive', name: 'Punitive', blurb: 'Limited strikes to punish or deter; no territorial seizure required.' },
  { id: 'conquer', name: 'Conquer provinces', blurb: 'Seize specific provinces — choose war goals below.' },
  { id: 'regime', name: 'Regime change', blurb: 'Aim to topple the opposing government.' },
];

function sideLabel(side: 'attacker' | 'defender' | null): string {
  if (side === 'attacker') return 'Attacker';
  if (side === 'defender') return 'Defender';
  return 'Observer';
}

export function MilitaryPanel({ game, c, goTo }: PanelProps) {
  const act = useAct();
  const selectedProvinceId = useApp((s) => s.selectedProvinceId);
  const selectProvince = useApp((s) => s.selectProvince);
  const pid = c.id;
  const wd = c.warDepartment;
  const wars = useMemo(() => playerWars(game), [game]);
  const counts = militaryCounts(game, pid);
  const provs = useMemo(() => ownedProvinces(game, pid), [game, pid]);
  const units = useMemo(() => countryUnits(game, pid), [game, pid]);
  const battles = useMemo(() => countryBattles(game, pid), [game, pid]);
  const recruiting = Object.values(game.recruitment).filter((r) => r.countryId === pid);
  const generals = c.generals ?? [];
  const conscripted = provs.length > 0 ? provs.length : 0;
  void conscripted;

  // ---- War authorisation draft -------------------------------------------
  const otherCountries = useMemo(
    () => Object.values(game.countries).filter((x) => x.alive && x.id !== pid).sort((a, b) => a.name.localeCompare(b.name)),
    [game.countries, pid],
  );
  const [authTarget, setAuthTarget] = useState<string>(() => {
    const selected = useApp.getState().selectedCountryId;
    return selected && selected !== pid && game.countries[selected]?.alive ? selected : '';
  });
  const effectiveTarget = authTarget || otherCountries[0]?.id || '';
  const targetCountry = game.countries[effectiveTarget] ?? null;
  const [authGoal, setAuthGoal] = useState<WarAuthorisation['goal']>('punitive');
  const [authClaims, setAuthClaims] = useState<string[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const targetProvs = useMemo(() => (effectiveTarget ? targetableProvinces(game, effectiveTarget) : []), [game, effectiveTarget]);
  const pendingForTarget = wd.authorisations.some((a) => a.targetId === effectiveTarget && a.status === 'pending');
  const existingWar = wars.find(({ war }) =>
    effectiveTarget && (war.attackers.some((s) => s.countryId === effectiveTarget) || war.defenders.some((s) => s.countryId === effectiveTarget)),
  );
  const selectedProv = selectedProvinceId ? game.provinces[selectedProvinceId] : null;
  const selectedIsTarget = !!selectedProv && !!effectiveTarget && selectedProv.coreOwnerId === effectiveTarget && !authClaims.includes(selectedProv.id);
  const toggleClaim = (id: string) => {
    setAuthClaims((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setAuthError(null);
  };
  const changeTarget = (id: string) => {
    setAuthTarget(id);
    setAuthClaims([]);
    setAuthError(null);
  };
  const changeGoal = (g: WarAuthorisation['goal']) => {
    setAuthGoal(g);
    setAuthError(null);
  };
  const submitAuthorisation = () => {
    if (!effectiveTarget) return;
    if (authGoal === 'conquer' && authClaims.length === 0) {
      setAuthError('Select at least one province of the target country as a war goal.');
      return;
    }
    setAuthError(null);
    act((g) => {
      const res = requestWarAuthorisationAction(g, effectiveTarget, authGoal, authGoal === 'conquer' ? authClaims : []);
      return res;
    });
    setAuthClaims([]);
  };

  const latestAuth = wd.authorisations[0] ?? null;

  return (
    <div className="panel-stack">
      <Section
        title="Department of War"
        subtitle={`${wd.ministerName} · reports to the head of government`}
        right={<Badge tone={wars.length > 0 ? 'bad' : 'teal'}>{wars.length > 0 ? `${wars.length} active war${wars.length > 1 ? 's' : ''}` : 'Peacetime'}</Badge>}
      >
        <div className="report-box">
          <div className="report-head">
            <FlagIcon size={15} />
            <strong>Ministerial briefing</strong>
            <span className="muted small">
              {wd.lastReportDay >= 0 ? dateFromDay(wd.lastReportDay).labelLong : 'Awaiting first report'}
            </span>
          </div>
          <p>{wd.lastReport}</p>
        </div>
        <p className="muted small">
          You do not command units, recruit formations, declare war or sign peace directly. The Department of War executes military policy; you shape it
          through doctrine, standing orders, authorisation requests, war directives and peace requests.
        </p>
        {wars.length > 0 && (
          <div className="war-chips">
            {wars.map(({ war, view, days }) => (
              <a key={war.id} href="#war" className="war-chip" onClick={(e) => { e.preventDefault(); const el = document.getElementById(`war-${war.id}`); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                <strong>{war.name}</strong>
                <span className={view >= 0 ? 'pos' : 'neg'}>
                  {fmtSigned(view, 0)} war score · {days}d
                </span>
              </a>
            ))}
          </div>
        )}
        <div className="stat-grid three">
          <Stat label="Army formations" value={counts.army} sub={`${units.filter((u) => u.branch === 'army' && u.status === 'engaged').length} engaged`} tone="teal" />
          <Stat label="Air formations" value={counts.air} sub="Wings and support" tone="blue" />
          <Stat label="Naval formations" value={counts.navy} sub="Fleets and flotillas" tone="accent" />
          <Stat label="Active personnel" value={fmtPop(c.activePersonnel)} sub={`Manpower pool ${fmtPop(c.manpower)}`} />
          <Stat label="Readiness" value={`${Math.round(c.readiness)}%`} tone={c.readiness >= 65 ? 'pos' : c.readiness >= 45 ? 'warn' : 'neg'} />
          <Stat label="War exhaustion" value={`${Math.round(c.warExhaustion)}%`} tone={c.warExhaustion > 45 ? 'neg' : undefined} />
        </div>
        {recruiting.length > 0 && (
          <div className="note-box">
            <strong>In training:</strong>{' '}
            {recruiting.map((r) => `${UNIT_TYPES[r.unitType]?.name ?? r.unitType} (${r.daysLeft}d)`).join(', ')}
          </div>
        )}
        {c.demilitarizedUntilDay > game.meta.day && (
          <p className="note-box warn">
            <AlertTriangle size={14} /> Demilitarised by treaty until {dateFromDay(c.demilitarizedUntilDay).labelLong}. Offensive operations are restricted.
          </p>
        )}
      </Section>

      <Section title="Doctrine" subtitle="Shapes how the department plans campaigns, postures forces and advises on war">
        <div className="option-grid three">
          {DOCTRINES.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`option-card ${wd.doctrine === d.id ? 'active' : ''}`}
              onClick={() => act((g) => setDoctrineAction(g, d.id))}
              title={d.blurb}
            >
              <strong>{d.name}</strong>
              <em>{d.blurb}</em>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Standing orders" subtitle="Peacetime posture and wartime mobilisation guidance for the armed forces">
        <div className="option-grid four">
          {ORDERS.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`option-card ${wd.standingOrders === o.id ? 'active' : ''}`}
              onClick={() => act((g) => setStandingOrdersAction(g, o.id))}
              title={o.blurb}
            >
              <strong>{o.name}</strong>
              <em>{o.blurb}</em>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Request war authorisation" subtitle="Ask the Department of War to declare war. It decides whether to approve based on casus belli, force balance and treasury.">
        {otherCountries.length === 0 ? (
          <Empty>No other active countries remain.</Empty>
        ) : (
          <>
            <label className="field">
              <span>Target country</span>
              <select value={effectiveTarget} onChange={(e) => changeTarget(e.target.value)}>
                {otherCountries.map((o) => {
                  const w = wars.find(({ war }) => war.attackers.some((s) => s.countryId === o.id) || war.defenders.some((s) => s.countryId === o.id));
                  return (
                    <option key={o.id} value={o.id}>
                      {o.name} — strength {o.militaryStrength.toFixed(0)} · GDP {fmtMoney(o.gdp)}
                      {w ? ' · AT WAR' : ''}
                    </option>
                  );
                })}
              </select>
            </label>
            {targetCountry && (
              <div className="mini-target">
                <Flag country={targetCountry} size="sm" />
                <span>
                  {targetCountry.name} · {targetCountry.leaderTitle} · {targetCountry.personality} · forces {fmtMoney(targetCountry.spending.military)}% GDP
                </span>
              </div>
            )}
            {existingWar && (
              <p className="note-box warn">
                <AlertTriangle size={14} /> You are already at war with {targetCountry?.name}. Use the war directive below to shape aims and peace terms.
              </p>
            )}
            <div className="option-grid three">
              {GOALS.map((g) => (
                <button key={g.id} type="button" className={`option-card ${authGoal === g.id ? 'active' : ''}`} onClick={() => changeGoal(g.id)} title={g.blurb}>
                  <strong>{g.name}</strong>
                  <em>{g.blurb}</em>
                </button>
              ))}
            </div>
            {authGoal === 'conquer' && targetCountry && (
              <div className="claim-picker">
                <div className="claim-picker-head">
                  <span>
                    War goals in <strong>{targetCountry.name}</strong> — {authClaims.length} selected
                  </span>
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={!selectedIsTarget}
                    title={selectedIsTarget ? 'Add the province selected on the map' : 'Select a province of the target on the map first'}
                    onClick={() => selectedProv && toggleClaim(selectedProv.id)}
                  >
                    <Crosshair size={13} /> Add selected province
                  </button>
                </div>
                {targetProvs.length === 0 ? (
                  <Empty>No provinces found for this country.</Empty>
                ) : (
                  <div className="claim-grid">
                    {targetProvs.slice(0, 18).map((p) => {
                      const on = authClaims.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`claim-chip ${on ? 'on' : ''}`}
                          onClick={() => toggleClaim(p.id)}
                          title={`${p.name} · VP ${p.victoryPoints} · pop ${fmtPop(p.population)}${p.ownerId !== p.coreOwnerId ? ' · occupied' : ''}`}
                        >
                          {on ? <Check size={12} /> : <MapPin size={12} />}
                          <span>{p.name}</span>
                          <em>VP {p.victoryPoints}</em>
                        </button>
                      );
                    })}
                  </div>
                )}
                {selectedProv && selectedProv.coreOwnerId === effectiveTarget && !selectedIsTarget && (
                  <p className="muted small">Selected province &ldquo;{selectedProv.name}&rdquo; is already among your war goals.</p>
                )}
              </div>
            )}
            {authError && <p className="note-box warn">{authError}</p>}
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!effectiveTarget || pendingForTarget}
              onClick={submitAuthorisation}
            >
              <Swords size={15} /> Submit request to the Department of War
            </button>
            {latestAuth && (
              <div className={`auth-result ${latestAuth.status}`}>
                <div className="auth-result-head">
                  <strong>
                    Latest response — {game.countries[latestAuth.targetId]?.name ?? latestAuth.targetId}
                  </strong>
                  <Badge tone={latestAuth.status === 'approved' ? 'bad' : latestAuth.status === 'refused' ? 'neutral' : 'warn'}>
                    {latestAuth.status}
                  </Badge>
                </div>
                <p>{latestAuth.response || 'Awaiting review by the department.'}</p>
              </div>
            )}
          </>
        )}
      </Section>

      {wd.authorisations.length > 0 && (
        <Section title="Authorisation log" subtitle="Recent requests and responses">
          <div className="auth-log">
            {wd.authorisations.slice(0, 8).map((a, i) => (
              <div key={`${a.targetId}-${a.issuedDay}-${i}`} className={`auth-log-row ${a.status}`}>
                <Badge tone={a.status === 'approved' ? 'bad' : a.status === 'refused' ? 'neutral' : 'warn'}>{a.status}</Badge>
                <div>
                  <strong>
                    {game.countries[a.targetId]?.name ?? a.targetId} · {a.goal}
                    {a.provinceIds.length > 0 ? ` (${a.provinceIds.length} province claim${a.provinceIds.length > 1 ? 's' : ''})` : ''}
                  </strong>
                  <em>
                    {dateFromDay(a.issuedDay).labelLong}
                    {a.decidedDay !== undefined ? ` · decided ${dateFromDay(a.decidedDay).labelLong}` : ''}
                  </em>
                  {a.response && <p>{a.response}</p>}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Active wars" subtitle={wars.length > 0 ? 'Set peace posture, claims and terms for each conflict' : 'No active wars'}>
        {wars.length === 0 ? (
          <Empty>
            <Shield size={24} />
            <p>Your country is at peace. The department keeps forces at readiness under your standing orders.</p>
          </Empty>
        ) : (
          <div className="war-list">
            {wars.map(({ war, view, days }) => {
              const directive = getWarDirective(game, war.id, pid);
              if (!directive) return null;
              const mySide = warSideOf(war, pid);
              const enemySide = mySide === 'attacker' ? 'defender' : 'attacker';
              const enemyMembers = (enemySide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId);
              const enemySet = new Set(enemyMembers);
              const enemyNames = enemyMembers.map((id) => game.countries[id]?.name ?? id);
              const selectedIsEnemyProv = !!selectedProv && enemySet.has(selectedProv.coreOwnerId);
              const claimableSelected = selectedIsEnemyProv && selectedProv ? !directive.claimProvinceIds.includes(selectedProv.id) : false;
              const warBattles = battles.filter((b) => b.warId === war.id);
              const myOcc = war.occupations.filter((o) => o.byCountryId === pid).length;
              const ownedBefore = new Set(provs.map((p) => p.id));
              void ownedBefore;
              return (
                <div key={war.id} id={`war-${war.id}`} className="war-card">
                  <div className="war-card-head">
                    <div>
                      <h4>{war.name}</h4>
                      <p className="muted small">
                        {sideLabel(mySide)} · started {dateFromDay(war.startedDay).labelLong} · {days} days · vs {enemyNames.join(', ')}
                      </p>
                    </div>
                    <div className={`warscore ${view >= 0 ? 'pos' : 'neg'}`}>
                      <span>War score</span>
                      <strong className="mono">{fmtSigned(view, 0)}</strong>
                    </div>
                  </div>
                  <div className="war-progress">
                    <div className="war-progress-track">
                      <div className="war-progress-mid" />
                      <div
                        className={`war-progress-fill ${view >= 0 ? 'pos' : 'neg'}`}
                        style={
                          view >= 0
                            ? { left: '50%', width: `${Math.min(50, Math.abs(view) / 2)}%` }
                            : { left: `${50 - Math.min(50, Math.abs(view) / 2)}%`, width: `${Math.min(50, Math.abs(view) / 2)}%` }
                        }
                      />
                    </div>
                    <div className="war-progress-labels">
                      <span>Losing −100</span>
                      <span>Stalemate</span>
                      <span>Winning +100</span>
                    </div>
                  </div>
                  <div className="war-facts">
                    <span>
                      <strong>{myOcc}</strong> enemy provinces under our occupation
                    </span>
                    <span>
                      <strong>{warBattles.length}</strong> ongoing battle{warBattles.length === 1 ? '' : 's'}
                    </span>
                    <span>
                      <strong>{fmtSigned(war.exhaustion[pid] ?? 0, 0)}</strong> exhaustion
                    </span>
                    {war.objectives.length > 0 && (
                      <span>
                        <strong>{war.objectives.map((o) => o.type).join(', ')}</strong> war aims
                      </span>
                    )}
                  </div>
                  {warBattles.length > 0 && (
                    <div className="battle-list">
                      {warBattles.map((b) => {
                        const bp = game.provinces[b.provinceId];
                        const myAttack = b.attackerCountryId === pid;
                        const myWin = myAttack ? b.progress : -b.progress;
                        return (
                          <button key={b.id} type="button" className="battle-row" onClick={() => selectProvince(b.provinceId)} title="Show battle province on the map">
                            <Swords size={13} />
                            <span>
                              Battle of <strong>{bp?.name ?? b.provinceId}</strong> · {game.countries[b.attackerCountryId]?.name} vs {game.countries[b.defenderCountryId]?.name}
                            </span>
                            <strong className={`mono ${myWin >= 0 ? 'pos' : 'neg'}`}>{fmtSigned(myWin, 0)}</strong>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="directive-block">
                    <div className="directive-title">War directive</div>
                    <div className="option-grid three">
                      {STANCES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`option-card ${directive.stance === s.id ? 'active' : ''}`}
                          onClick={() => act((g) => setWarDirectiveAction(g, war.id, { stance: s.id }))}
                          title={s.blurb}
                        >
                          <strong>{s.name}</strong>
                          <em>{s.blurb}</em>
                        </button>
                      ))}
                    </div>
                    <div className="toggle-row">
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={directive.wantReparations}
                          onChange={(e) => act((g) => setWarDirectiveAction(g, war.id, { wantReparations: e.target.checked }))}
                        />
                        <span>
                          <strong>Demand reparations</strong>
                          <em>A share of the enemy&apos;s GDP in the settlement</em>
                        </span>
                      </label>
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={directive.wantDemilitarise}
                          onChange={(e) => act((g) => setWarDirectiveAction(g, war.id, { wantDemilitarise: e.target.checked }))}
                        />
                        <span>
                          <strong>Demand demilitarisation</strong>
                          <em>Cap enemy forces for 24 months if we are clearly winning</em>
                        </span>
                      </label>
                    </div>

                    <div className="claim-block">
                      <div className="claim-block-head">
                        <span>
                          <strong>Claimed provinces</strong> — transfer to us in a peace deal ({directive.claimProvinceIds.length})
                        </span>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          disabled={!claimableSelected}
                          title={
                            claimableSelected
                              ? `Add ${selectedProv?.name} to your claims`
                              : selectedProv
                                ? enemySet.has(selectedProv.coreOwnerId)
                                  ? `${selectedProv.name} is already claimed`
                                  : 'Select a province of the enemy on the map first'
                                : 'Select an enemy province on the map first'
                          }
                          onClick={() => {
                            if (!selectedProv || !claimableSelected) return;
                            act((g) => setWarDirectiveAction(g, war.id, { claimProvinceIds: [...directive.claimProvinceIds, selectedProv.id] }));
                          }}
                        >
                          <Crosshair size={13} /> Claim selected province
                        </button>
                      </div>
                      {directive.claimProvinceIds.length === 0 ? (
                        <p className="muted small">
                          No territorial claims. Select an enemy province on the map (or click one below) and press <em>Claim selected province</em>. Occupied
                          enemy provinces stay with their occupier in a settlement even without a claim.
                        </p>
                      ) : (
                        <div className="claim-tags">
                          {directive.claimProvinceIds.map((cpid) => {
                            const p = game.provinces[cpid];
                            const occupied = p && p.ownerId === pid;
                            const ours = p && p.ownerId !== p.coreOwnerId;
                            return (
                              <span key={cpid} className={`claim-tag ${occupied ? 'occupied' : ''}`}>
                                <button type="button" className="claim-tag-name" onClick={() => selectProvince(cpid)} title="Show on map">
                                  {p?.name ?? cpid}
                                  <em>
                                    {game.countries[p?.coreOwnerId ?? '']?.name ?? ''} · {occupied ? 'occupied by us' : ours ? 'occupied by ally' : 'not occupied'}
                                  </em>
                                </button>
                                <button
                                  type="button"
                                  className="claim-tag-remove"
                                  aria-label={`Remove claim on ${p?.name ?? cpid}`}
                                  onClick={() => act((g) => setWarDirectiveAction(g, war.id, { claimProvinceIds: directive.claimProvinceIds.filter((x) => x !== cpid) }))}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {!selectedIsEnemyProv && enemyMembers.length > 0 && (
                        <details className="claim-browse">
                          <summary>Browse enemy provinces to claim</summary>
                          <div className="claim-grid">
                            {enemyMembers.flatMap((eid) => targetableProvinces(game, eid)).slice(0, 30).map((p) => {
                              const on = directive.claimProvinceIds.includes(p.id);
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  className={`claim-chip ${on ? 'on' : ''}`}
                                  onClick={() => {
                                    if (on) return;
                                    act((g) => setWarDirectiveAction(g, war.id, { claimProvinceIds: [...directive.claimProvinceIds, p.id] }));
                                  }}
                                  title={on ? `${p.name} is already claimed` : `Add ${p.name} to your claims`}
                                >
                                  {on ? <Check size={12} /> : <MapPin size={12} />}
                                  <span>{p.name}</span>
                                  <em>
                                    {game.countries[p.coreOwnerId]?.name} · VP {p.victoryPoints}
                                    {p.ownerId === pid ? ' · occupied' : ''}
                                  </em>
                                </button>
                              );
                            })}
                          </div>
                        </details>
                      )}
                    </div>

                    <div className="directive-summary">
                      <span className="muted small">{warDirectiveSummary(game, war.id, pid)}</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={directive.stance === 'fight_on'}
                        title={
                          directive.stance === 'fight_on'
                            ? 'Change the directive to Seek peace or Press war aims before requesting talks'
                            : 'Ask the Department of War to open negotiations under this directive'
                        }
                        onClick={() => act((g) => requestPeaceTalksAction(g, war.id))}
                      >
                        Request peace talks
                      </button>
                    </div>
                    {directive.stance === 'fight_on' && (
                      <p className="muted small">Peace overtures are paused while the directive is &ldquo;Fight on&rdquo;.</p>
                    )}
                    <p className="muted small">
                      The department executes any settlement it accepts; claimed provinces are ceded when occupied by our side or when we are winning
                      decisively. Last directive update: {dateFromDay(directive.updatedDay).labelLong}.
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Order of battle" subtitle={`${units.length} formations under departmental command · read-only overview`}>
        {generals.length > 0 && (
          <div className="general-row">
            {generals.slice(0, 4).map((g) => (
              <div key={g.id} className="general-chip" title={`Attack +${Math.round(g.attack * 100)}% · Defence +${Math.round(g.defense * 100)}% · Logistics +${Math.round(g.logistics * 100)}%`}>
                <strong>{g.name}</strong>
                <em>
                  ATK {Math.round(g.attack * 100)} · DEF {Math.round(g.defense * 100)} · LOG {Math.round(g.logistics * 100)}
                </em>
              </div>
            ))}
          </div>
        )}
        <div className="force-grid">
          {(['army', 'air', 'navy'] as const).map((branch) => {
            const list = units.filter((u) => u.branch === branch);
            const label = branch === 'army' ? 'Army' : branch === 'air' ? 'Air force' : 'Navy';
            return (
              <div key={branch} className="force-col">
                <h4>
                  {label} <span>{list.length}</span>
                </h4>
                {list.length === 0 ? (
                  <p className="muted small">No formations.</p>
                ) : (
                  list
                    .slice()
                    .sort((a, b) => b.strength - a.strength)
                    .slice(0, 14)
                    .map((u) => {
                      const defect = UNIT_TYPES[u.type];
                      const loc = game.provinces[u.locationId];
                      return (
                        <button
                          key={u.id}
                          type="button"
                          className={`unit-row ${u.status}`}
                          onClick={() => loc && selectProvince(loc.id)}
                          title={`${game.provinces[u.locationId]?.name ?? 'Unknown'} · strength ${Math.round(u.strength)} · morale ${Math.round(u.morale)} · readiness ${Math.round(u.readiness)} · equipment ${Math.round(u.equipment * 100)}%`}
                        >
                          <span className="unit-tag">{defect?.short ?? u.type}</span>
                          <span className="unit-name">
                            <strong>{u.name}</strong>
                            <em>
                              {loc?.name ?? 'Unknown'} · {fmtPop(u.personnel)} pers.
                            </em>
                          </span>
                          <span className="unit-bars">
                            <i className="tone-bg-teal" style={{ width: `${u.strength}%` }} title={`Strength ${Math.round(u.strength)}`} />
                            <i className="tone-bg-accent" style={{ width: `${u.morale}%` }} title={`Morale ${Math.round(u.morale)}`} />
                          </span>
                          <span className={`unit-status ${u.status}`}>
                            {u.status === 'engaged' ? <Swords size={13} /> : u.status === 'moving' ? '→' : '●'}
                          </span>
                        </button>
                      );
                    })
                )}
                {list.length > 14 && <p className="muted small">+{list.length - 14} more formations</p>}
              </div>
            );
          })}
        </div>
        <p className="muted small">
          The Department of War commands movement, recruitment and battles. The map colours units by allegiance: teal for your forces, red for hostile
          forces and grey for others. Click a formation to centre the map on its province.
        </p>
      </Section>

      <Section title="Next steps">
        <div className="quick-grid">
          <button type="button" onClick={() => goTo('diplomacy')}>
            <FlagIcon size={16} /> Diplomacy
          </button>
          <button type="button" onClick={() => goTo('economy')}>
            <Shield size={16} /> Defence budget
          </button>
          <button type="button" onClick={() => goTo('intelligence')}>
            <Crosshair size={16} /> Military intelligence
          </button>
        </div>
      </Section>
    </div>
  );
}
