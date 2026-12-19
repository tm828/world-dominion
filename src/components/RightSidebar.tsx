import { useMemo } from 'react';
import { ArrowRight, Building2, Crosshair, Globe2, MapPin, Shield, Swords, Users, X } from 'lucide-react';
import { useApp } from '../store';
import type { BuildingType, GameState, PanelId, Province } from '../types';
import { BUILDING_DEFS, PERSONALITIES, RESOURCE_DEFS, TERRAIN_DEFS, GOVT_DEFS } from '../sim/constants';
import { atWar, getRelation, warSideOf } from '../sim/core';
import { relationTier } from '../sim/diplomacy';
import { fmtMoney, fmtPop, fmtSigned, playerWars } from '../sim/selectors';
import { getWarDirective } from '../sim/warDepartment';
import { setWarDirectiveAction } from '../sim/actions';
import { Badge, Empty, Flag, Meter } from './ui';

function ProvinceDetail({ game, province, isPlayer }: { game: GameState; province: Province; isPlayer: boolean }) {
  const pid = game.meta.playerCountryId;
  const owner = game.countries[province.ownerId];
  const core = game.countries[province.coreOwnerId];
  const selectCountry = useApp((s) => s.selectCountry);
  const setPanel = useApp((s) => s.setPanel);
  const showToast = useApp((s) => s.showToast);
  const sound = useApp((s) => s.sound);
  const occupied = province.ownerId !== province.coreOwnerId;
  const wars = playerWars(game);
  const relevantWar = wars.find(({ war }) => {
    const side = warSideOf(war, pid);
    if (!side) return false;
    const enemySide = side === 'attacker' ? 'defender' : 'attacker';
    return (enemySide === 'attacker' ? war.attackers : war.defenders).some((s) => s.countryId === province.coreOwnerId);
  });
  const directive = relevantWar ? getWarDirective(game, relevantWar.war.id, pid) : null;
  const alreadyClaimed = !!directive?.claimProvinceIds.includes(province.id);
  const canClaim = isPlayer && !!relevantWar && !!directive && !alreadyClaimed;
  const claim = () => {
    if (!relevantWar || !directive || alreadyClaimed) return;
    const next = { ...game };
    const res = setWarDirectiveAction(next, relevantWar.war.id, { claimProvinceIds: [...directive.claimProvinceIds, province.id] });
    useApp.setState({ game: next });
    sound(res.ok ? 'click' : 'error');
    showToast(res.message, res.ok);
  };
  const dens = province.areaSqKm > 0 ? province.population / province.areaSqKm : 0;
  const buildings = (Object.entries(province.buildings) as [BuildingType, number | undefined][]).filter(([, n]) => (n ?? 0) > 0);
  const resources = RESOURCE_DEFS.map((r) => ({ def: r, amount: province.resources[r.id] ?? 0 })).filter((r) => r.amount > 0);

  return (
    <div className="ctx-stack">
      <div className="ctx-card ctx-province">
        <div className="ctx-kicker">
          <MapPin size={12} /> PROVINCE
          {province.isCapital && <Badge tone="accent">Capital</Badge>}
          {province.synthetic && <Badge tone="warn">Synthetic micro-state</Badge>}
        </div>
        <h3>{province.name}</h3>
        <p className="muted small">
          {TERRAIN_DEFS[province.terrain]?.name ?? province.terrain} · {province.type || 'Province'}
        </p>

        <div className="ctx-owner">
          <button type="button" className="ctx-owner-btn" onClick={() => owner && selectCountry(owner.id)} title="Open country">
            <Flag country={owner} size="md" />
            <span>
              <strong>{owner?.name ?? province.ownerId}</strong>
              <em>
                {isPlayer ? 'Your territory' : owner ? `${GOVT_DEFS[owner.govt]?.name ?? owner.govt}` : 'Owner'}
              </em>
            </span>
            <ArrowRight size={14} />
          </button>
          {occupied && core && (
            <div className="ctx-occupied">
              Occupied by {owner?.name}. Core owner:{' '}
              <button type="button" className="link-btn" onClick={() => selectCountry(core.id)}>
                {core.name}
              </button>
            </div>
          )}
        </div>

        <div className="ctx-stat-grid">
          <div>
            <span>
              <Users size={12} /> Population
            </span>
            <strong className="mono">{fmtPop(province.population)}</strong>
          </div>
          <div>
            <span>GDP</span>
            <strong className="mono">{fmtMoney(province.gdp)}</strong>
          </div>
          <div>
            <span>Density</span>
            <strong className="mono">{dens < 10 ? dens.toFixed(1) : Math.round(dens).toLocaleString()}/km²</strong>
          </div>
          <div>
            <span>Area</span>
            <strong className="mono">{province.areaSqKm >= 1000 ? `${Math.round(province.areaSqKm / 1000).toLocaleString()}k km²` : `${Math.round(province.areaSqKm)} km²`}</strong>
          </div>
        </div>

        <Meter label="Infrastructure" value={province.infrastructure} tone={province.infrastructure >= 60 ? 'good' : province.infrastructure >= 35 ? 'warn' : 'bad'} />
        <Meter label="Stability" value={province.stability} tone={province.stability >= 60 ? 'good' : province.stability >= 40 ? 'warn' : 'bad'} />
        {occupied && <Meter label="Resistance" value={province.resistance} tone={province.resistance > 50 ? 'bad' : 'warn'} />}
        <div className="ctx-line">
          <span>Victory points</span>
          <strong className="mono">{province.victoryPoints}</strong>
        </div>
      </div>

      <div className="ctx-section">
        <h4>
          <Building2 size={13} /> Buildings
        </h4>
        {buildings.length === 0 ? (
          <p className="muted small">No buildings in this province.</p>
        ) : (
          <div className="building-chips">
            {buildings.map(([k, n]) => (
              <span key={k}>
                {BUILDING_DEFS[k]?.name ?? k} ×{n}
              </span>
            ))}
          </div>
        )}
        {isPlayer && (
          <button type="button" className="btn btn-sm btn-block" onClick={() => setPanel('industry' as PanelId)}>
            Build in this province
          </button>
        )}
      </div>

      {resources.length > 0 && (
        <div className="ctx-section">
          <h4>Resource endowment</h4>
          <div className="ctx-res-list">
            {resources
              .sort((a, b) => b.amount * b.def.basePrice - a.amount * a.def.basePrice)
              .slice(0, 6)
              .map((r) => (
                <div key={r.def.id} className="ctx-res-row">
                  <i style={{ background: r.def.color }} />
                  <span>{r.def.name}</span>
                  <strong className="mono">{r.amount.toFixed(1)}</strong>
                  <em>{r.def.unit}/yr</em>
                </div>
              ))}
          </div>
        </div>
      )}

      {canClaim && relevantWar && owner && (
        <div className="ctx-claim">
          <p className="muted small">
            You are at war with {owner.name}. Add this province to the war directive as a territorial claim for the peace settlement.
          </p>
          <button type="button" className="btn btn-primary btn-block btn-sm" onClick={claim}>
            <Crosshair size={14} /> Claim {province.name} in {relevantWar.war.name}
          </button>
        </div>
      )}
      {isPlayer && alreadyClaimed && relevantWar && (
        <div className="ctx-claim">
          <Badge tone="accent">Claimed war goal</Badge>
          <span className="muted small"> This province is already in your claims for {relevantWar.war.name}.</span>
        </div>
      )}

      {!isPlayer && owner && (
        <div className="ctx-section">
          <h4>
            <Globe2 size={13} /> Foreign relations
          </h4>
          {(() => {
            const rel = getRelation(game, pid, owner.id);
            const tier = relationTier(rel.score);
            const war = atWar(game, pid, owner.id);
            return (
              <>
                <div className="ctx-line">
                  <span>Relations with you</span>
                  <strong className="mono" style={{ color: tier.color }}>
                    {rel.score > 0 ? '+' : ''}
                    {Math.round(rel.score)} · {war ? 'AT WAR' : tier.label}
                  </strong>
                </div>
                <div className="ctx-line">
                  <span>Leader</span>
                  <strong>
                    {owner.leaderTitle} · {PERSONALITIES[owner.personality]?.name ?? owner.personality}
                  </strong>
                </div>
                <div className="ctx-line">
                  <span>Military strength</span>
                  <strong className="mono">{Math.round(owner.militaryStrength)}</strong>
                </div>
                <button type="button" className="btn btn-sm btn-block" onClick={() => useApp.getState().selectCountry(owner.id)}>
                  Inspect {owner.name} <ArrowRight size={13} />
                </button>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

function CountryDetail({ game, countryId }: { game: GameState; countryId: string }) {
  const c = game.countries[countryId];
  const pid = game.meta.playerCountryId;
  const setPanel = useApp((s) => s.setPanel);
  const selectProvince = useApp((s) => s.selectProvince);
  if (!c) return <Empty>Country not found.</Empty>;
  const isPlayer = c.id === pid;
  const rel = getRelation(game, pid, c.id);
  const tier = relationTier(rel.score);
  const war = atWar(game, pid, c.id);
  const wars = playerWars(game).filter(({ war: w }) => w.attackers.some((s) => s.countryId === c.id) || w.defenders.some((s) => s.countryId === c.id));

  return (
    <div className="ctx-stack">
      <div className="ctx-card">
        <div className="ctx-kicker">
          <Globe2 size={12} /> {isPlayer ? 'YOUR GOVERNMENT' : 'FOREIGN GOVERNMENT'}
        </div>
        <div className="ctx-country-head">
          <Flag country={c} size="xl" />
          <div>
            <h3>{c.name}</h3>
            <p className="muted small">
              {GOVT_DEFS[c.govt]?.name ?? c.govt} · {c.continent}
            </p>
            <div className="badge-row">
              {isPlayer && <Badge tone="teal">You</Badge>}
              {war && <Badge tone="bad">At war</Badge>}
              {rel.alliance && <Badge tone="blue">Alliance</Badge>}
              {rel.defense && !rel.alliance && <Badge tone="blue">Defence pact</Badge>}
              {rel.trade && <Badge tone="teal">Trade</Badge>}
              {rel.nap && !rel.alliance && <Badge>NAP</Badge>}
            </div>
          </div>
        </div>
        <div className="ctx-stat-grid">
          <div>
            <span>Population</span>
            <strong className="mono">{fmtPop(c.population)}</strong>
          </div>
          <div>
            <span>GDP</span>
            <strong className="mono">{fmtMoney(c.gdp)}</strong>
          </div>
          <div>
            <span>Growth</span>
            <strong className={`mono ${c.gdpGrowth >= 0 ? 'pos' : 'neg'}`}>{fmtSigned(c.gdpGrowth)}%</strong>
          </div>
          <div>
            <span>Military</span>
            <strong className="mono">{Math.round(c.militaryStrength)}</strong>
          </div>
          <div>
            <span>Stability</span>
            <strong className="mono">{Math.round(c.stability)}</strong>
          </div>
          <div>
            <span>Approval</span>
            <strong className="mono">{Math.round(c.approval)}%</strong>
          </div>
        </div>
        {!isPlayer && (
          <>
            <div className="ctx-line">
              <span>Relations with you</span>
              <strong className="mono" style={{ color: tier.color }}>
                {rel.score > 0 ? '+' : ''}
                {Math.round(rel.score)} · {war ? 'AT WAR' : tier.label}
              </strong>
            </div>
            <div className="ctx-line">
              <span>Military spending</span>
              <strong className="mono">{c.spending.military.toFixed(1)}% GDP</strong>
            </div>
            <div className="ctx-line">
              <span>Leadership</span>
              <strong>{PERSONALITIES[c.personality]?.name ?? c.personality}</strong>
            </div>
            {wars.map(({ war: w, view }) => (
              <div key={w.id} className="ctx-line">
                <span>{w.name}</span>
                <strong className={`mono ${view >= 0 ? 'pos' : 'neg'}`}>{fmtSigned(view, 0)}</strong>
              </div>
            ))}
            <div className="ctx-actions">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setPanel('diplomacy')}>
                <Globe2 size={13} /> Diplomacy
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setPanel('military')}>
                <Swords size={13} /> War Department
              </button>
            </div>
          </>
        )}
        {isPlayer && (
          <div className="ctx-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => selectProvince(c.capitalProvinceId)}>
              <MapPin size={13} /> Capital province
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPanel('overview')}>
              <Shield size={13} /> Overview
            </button>
          </div>
        )}
      </div>
      {isPlayer && c.alive && (
        <p className="muted small">
          Campaign started {new Date(game.meta.createdAt).toLocaleDateString()}. To play as {c.name} in another scenario, start a new game from the main
          menu.
        </p>
      )}
    </div>
  );
}

export default function RightSidebar() {
  const game = useApp((s) => s.game);
  const selectedProvinceId = useApp((s) => s.selectedProvinceId);
  const selectedCountryId = useApp((s) => s.selectedCountryId);
  const rightOpen = useApp((s) => s.rightOpen);
  const toggleRight = useApp((s) => s.toggleRight);
  const selectProvince = useApp((s) => s.selectProvince);

  const province = useMemo(() => (game && selectedProvinceId ? game.provinces[selectedProvinceId] ?? null : null), [game, selectedProvinceId]);

  if (!game || !rightOpen) return null;
  const playerId = game.meta.playerCountryId;

  return (
    <aside className="right-sidebar" aria-label="Selection details">
      <header className="right-head">
        <span>CONTEXT</span>
        <button type="button" className="icon-btn" onClick={toggleRight} aria-label="Collapse details panel">
          <X size={16} />
        </button>
      </header>
      <div className="right-body">
        {province ? (
          <>
            <ProvinceDetail game={game} province={province} isPlayer={province.ownerId === playerId} />
            {province.ownerId !== playerId && selectedCountryId !== province.ownerId && (
              <p className="muted small">Tip: click the owner name to inspect the country.</p>
            )}
          </>
        ) : selectedCountryId ? (
          <CountryDetail game={game} countryId={selectedCountryId} />
        ) : (
          <div className="ctx-stack">
            <Empty>
              <MapPin size={24} />
              <p>Click any province or country on the map to inspect it here.</p>
            </Empty>
            <div className="ctx-section">
              <h4>Quick guide</h4>
              <ul className="ctx-tips">
                <li>Province colours change with the map mode chips at the top of the map.</li>
                <li>Select an enemy province during a war to add it to your war claims.</li>
                <li>Your Department of War handles unit movement and battles.</li>
                <li>Use the search box on the map to jump to any country.</li>
              </ul>
            </div>
            <button type="button" className="btn btn-sm btn-block" onClick={() => selectProvince(game.countries[playerId]?.capitalProvinceId ?? null)}>
              Return to my capital
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
