import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Zap, HeartPulse, Building2, Users, Target, Hammer } from 'lucide-react';
import { useColony } from '../../context/ColonyContext';
import { useCitizen } from '../../context/CitizenContext';
import { phase4Api } from '../../lib/phase4Api';
import type { DistrictDevelopmentDTO } from '../../types/phase4';
import { DistrictId } from '../../types';

export const DistrictHUD: React.FC = () => {
  const navigate = useNavigate();
  const {
    selectedDistrict,
    districts,
    focusDistrict,
  } = useColony();
  const { isApiOnline } = useCitizen();

  const [devMap, setDevMap] = useState<Partial<Record<DistrictId, DistrictDevelopmentDTO>>>({});

  useEffect(() => {
    if (!isApiOnline) return;
    let cancelled = false;
    phase4Api
      .getDistrictDevelopments()
      .then((res) => {
        if (cancelled) return;
        const map: Partial<Record<DistrictId, DistrictDevelopmentDTO>> = {};
        for (const d of res.districts) {
          map[d.districtId] = d;
        }
        setDevMap(map);
      })
      .catch(() => {
        // Non-blocking fallback to static telemetry
      });
    return () => {
      cancelled = true;
    };
  }, [isApiOnline]);

  const currentDistrict = selectedDistrict ? districts[selectedDistrict] : districts.NEXUS;
  const liveDev = devMap[currentDistrict.id];

  const districtList: DistrictId[] = ['NEXUS', 'FORGE', 'EDEN', 'AETHER', 'BEACON', 'HAVEN'];

  return (
    <div className="fixed bottom-3 sm:bottom-6 left-3 sm:left-6 z-20 pointer-events-none flex flex-col gap-2 sm:gap-3 max-w-lg w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-3rem)]">
      {/* District Selector Tabs */}
      <div className="pointer-events-auto flex items-center gap-1 p-1 overflow-x-auto bg-slate-950/85 backdrop-blur-md border border-slate-800/80 rounded-xl shadow-2xl">
        {districtList.map((id) => {
          const dist = districts[id];
          const isSelected = selectedDistrict === id;
          return (
            <button
              key={id}
              onClick={() => focusDistrict(id)}
              className={`shrink-0 px-2 py-1.5 rounded-lg text-[10px] sm:text-[11px] font-mono font-semibold tracking-wider transition-all flex items-center gap-1.5 whitespace-nowrap ${
                isSelected
                  ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: dist.accentColor }}
              />
              {dist.name}
            </button>
          );
        })}
      </div>

      {/* District Telemetry Card */}
      <div className="pointer-events-auto bg-slate-950/85 backdrop-blur-md border border-slate-800/80 rounded-2xl p-3 sm:p-4 shadow-2xl text-slate-200 max-w-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shadow-sm"
                style={{ backgroundColor: currentDistrict.accentColor }}
              />
              <span className="font-chakra text-lg font-bold tracking-wide text-white">
                DISTRICT {currentDistrict.name}
              </span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                ZONE 0{districtList.indexOf(currentDistrict.id) + 1}
              </span>
              {liveDev && (
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-800/60 text-cyan-300 font-bold">
                  DEV LVL {liveDev.developmentLevel}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 font-mono mt-0.5 font-medium">
              {liveDev ? `${currentDistrict.tagline} • ${liveDev.statusLabel}` : currentDistrict.tagline}
            </div>
          </div>
        </div>

        <p className="hidden sm:block text-xs text-slate-300/90 leading-relaxed mt-2.5 font-sans">
          {currentDistrict.description}
        </p>

        {/* District Metrics Grid */}
        <div className="grid grid-cols-2 gap-2 mt-2 sm:mt-3.5 pt-2 sm:pt-3 border-t border-slate-800/60 font-mono text-[10px] sm:text-[11px]">
          <div className="flex items-center gap-2 text-slate-400">
            <HeartPulse className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Life Support: <strong className="text-slate-200">{currentDistrict.lifeSupportLevel.split(' ')[0]}</strong></span>
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Power: <strong className="text-slate-200">{currentDistrict.powerGrid.split(' ')[0]}</strong></span>
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <Building2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Infra:{' '}
              <strong className="text-slate-200">
                {liveDev ? `${liveDev.infrastructureScore} pts` : `${currentDistrict.buildingCount} Units`}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>
              Live Citizens:{' '}
              <strong className="text-slate-200">
                {liveDev ? liveDev.population : currentDistrict.citizenCount}
              </strong>
            </span>
          </div>
        </div>

        {/* Phase 4 District Actions */}
        <div className="flex items-center gap-2 mt-2 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-800/60 font-mono text-[10px] sm:text-[11px]">
          <button
            type="button"
            onClick={() => navigate(`/missions?district=${currentDistrict.id}`)}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Target className="w-3 h-3" />
            <span className="hidden min-[390px]:inline">District </span><span>Missions</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(`/projects?district=${currentDistrict.id}`)}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/70 border border-amber-800/60 text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Hammer className="w-3 h-3" />
            <span>
              Expand{liveDev ? ` (${liveDev.activeProjectsCount})` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
