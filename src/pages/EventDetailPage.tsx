import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Radio, Send, Trophy, Users } from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { useAuth } from '../context/AuthContext';
import { useRealtimeEvent } from '../context/RealtimeContext';
import { isApiError } from '../lib/apiClient';
import { phase6Api } from '../lib/phase6Api';
import type { CivilizationEventDetailDTO, EventDiscussionMessageDTO, EventResultsDTO } from '../types/phase6';

export const EventDetailPage: React.FC = () => {
  const { idOrSlug } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [event, setEvent] = useState<CivilizationEventDetailDTO | null>(null);
  const [results, setResults] = useState<EventResultsDTO | null>(null);
  const [messages, setMessages] = useState<EventDiscussionMessageDTO[]>([]);
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!idOrSlug) return;
    setLoading(true); setError(null);
    try {
      const res = await phase6Api.getEvent(idOrSlug); setEvent(res.event);
      if (res.event.status === 'COMPLETED') setResults(await phase6Api.getEventResults(idOrSlug));
      if (res.event.isRegistered) {
        try { const discussion = await phase6Api.getEventDiscussion(idOrSlug, { limit: 30 }); setMessages(discussion.messages); } catch { setMessages([]); }
      }
    } catch (err) { setError(isApiError(err) ? err.message : 'Event could not be loaded.'); }
    finally { setLoading(false); }
  }, [idOrSlug]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeEvent('objective_progress', (payload) => {
    if (!event || payload.eventId !== event.id) return;
    setEvent((prev) => prev ? { ...prev, objectives: prev.objectives.map((obj) => obj.id === payload.objectiveId ? { ...obj, currentCount: payload.currentCount, targetCount: payload.targetCount, progressPercent: payload.progressPercent, isCompleted: payload.isCompleted } : obj) } : prev);
  });
  useRealtimeEvent('event_completed', (payload) => { if (payload.eventId === event?.id) void load(); });
  useRealtimeEvent('event_message', (payload) => { if (payload.eventId === event?.id) setMessages((prev) => prev.some((m) => m.id === payload.message.id) ? prev : [payload.message, ...prev].slice(0, 30)); });

  const register = async () => {
    if (!idOrSlug) return;
    try { await phase6Api.registerForEvent(idOrSlug); await load(); } catch (err) { setError(isApiError(err) ? err.message : 'Registration failed.'); }
  };
  const cancel = async () => {
    if (!idOrSlug) return;
    try { await phase6Api.cancelEventRegistration(idOrSlug); await load(); } catch (err) { setError(isApiError(err) ? err.message : 'Cancellation failed.'); }
  };
  const contribute = async (objectiveId: string) => {
    if (!idOrSlug) return;
    try {
      await phase6Api.submitEventContribution(idOrSlug, { objectiveId, quantity, contributionType: 'EVENT_PARTICIPATION' });
      await load();
    } catch (err) { setError(isApiError(err) ? err.message : 'Contribution rejected.'); }
  };
  const postMessage = async () => {
    if (!idOrSlug || !message.trim()) return;
    try { await phase6Api.postEventDiscussionMessage(idOrSlug, message.trim()); setMessage(''); await load(); } catch (err) { setError(isApiError(err) ? err.message : 'Message could not be posted.'); }
  };

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200">
      <ColonySubpageNav titleBadge="PHASE 6 // EVENT LIVE EXPERIENCE" />
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        <button onClick={() => navigate('/events')} className="text-xs font-mono text-slate-400 hover:text-cyan-300"><ArrowLeft className="inline w-4 h-4 mr-1"/>EVENTS CENTER</button>
        {loading && !event ? <div className="rounded-2xl border border-slate-800 p-12 text-center font-mono text-xs text-slate-500">Loading event...</div> : null}
        {error && <div className="rounded-xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">{error}</div>}
        {event && <>
          <header className="rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-950 to-cyan-950/20 p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><div className="text-[10px] font-mono text-cyan-400">{event.category} // {event.status}</div><h1 className="font-chakra text-3xl sm:text-5xl font-bold text-white mt-2 break-words">{event.title}</h1></div>
              {event.status === 'LIVE' && <div className="text-xs font-mono text-emerald-300 border border-emerald-800 bg-emerald-950/40 px-3 py-2 rounded-lg"><Radio className="inline w-3 h-3 mr-1 animate-pulse"/>LIVE NOW</div>}
            </div>
            <p className="text-sm text-slate-300 max-w-3xl mt-4">{event.description}</p>
            <div className="flex flex-wrap gap-5 mt-5 text-[10px] font-mono text-slate-400"><span><CalendarDays className="inline w-3 h-3 mr-1"/>START {new Date(event.startsAt).toLocaleString()}</span><span><Users className="inline w-3 h-3 mr-1"/>{event.registrationsCount} REGISTERED · {event.onlineParticipantsCount} ONLINE</span><span>{event.xpReward} XP · {event.ccReward} CC</span></div>
            {isAuthenticated && (event.status === 'REGISTRATION_OPEN' || event.status === 'UPCOMING') && !event.isRegistered && <button onClick={() => void register()} className="mt-5 px-4 py-2.5 rounded-xl border border-cyan-700 bg-cyan-950/50 text-cyan-200 font-mono text-xs">REGISTER FOR EVENT</button>}
            {isAuthenticated && event.isRegistered && event.status !== 'LIVE' && event.status !== 'COMPLETED' && <button onClick={() => void cancel()} className="mt-5 px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 font-mono text-xs">CANCEL REGISTRATION</button>}
          </header>

          <section className="grid lg:grid-cols-[1fr_330px] gap-5">
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                <h2 className="font-chakra text-xl text-white">Collective Objectives</h2>
                <div className="mt-4 space-y-4">{event.objectives.map((objective) => (
                  <div key={objective.id} className="rounded-xl border border-slate-800 p-4">
                    <div className="flex justify-between gap-3"><div><div className="text-sm font-bold text-white">{objective.title}</div><div className="text-xs text-slate-500 mt-1">{objective.description}</div></div><div className="text-xs font-mono text-cyan-300">{objective.currentCount}/{objective.targetCount}</div></div>
                    <div className="h-2 mt-3 rounded-full bg-slate-900 overflow-hidden"><div className="h-full bg-cyan-400" style={{width:`${objective.progressPercent}%`}} /></div>
                    {event.status === 'LIVE' && event.isRegistered && !objective.isCompleted && <div className="flex flex-wrap items-center gap-2 mt-3"><input type="number" min={1} max={100} value={quantity} onChange={(e)=>setQuantity(Math.max(1,Math.min(100,Number(e.target.value))))} className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs"/><button onClick={()=>void contribute(objective.id)} className="px-3 py-1.5 rounded-lg border border-cyan-700 text-cyan-300 text-xs font-mono">CONTRIBUTE</button></div>}
                  </div>
                ))}</div>
              </div>

              {event.isRegistered && <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                <h2 className="font-chakra text-xl text-white">Registered Citizen Channel</h2>
                <div className="flex gap-2 mt-4"><input value={message} onChange={(e)=>setMessage(e.target.value)} maxLength={2000} placeholder="Share an event update..." className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm"/><button onClick={()=>void postMessage()} aria-label="Send event update" className="shrink-0 px-3 rounded-lg border border-cyan-800 text-cyan-300"><Send className="w-4 h-4"/></button></div>
                <div className="mt-4 space-y-2 max-h-72 overflow-y-auto">{messages.map((m)=><div key={m.id} className="rounded-lg bg-slate-900/70 p-3"><div className="text-xs text-slate-200"><span className="text-cyan-300 font-bold">{m.citizen.displayName}</span> · {new Date(m.createdAt).toLocaleTimeString()}</div><div className="text-sm text-slate-300 mt-1">{m.content}</div></div>)}</div>
              </div>}

              {results && <div className="rounded-2xl border border-amber-800/60 bg-amber-950/10 p-5"><h2 className="font-chakra text-xl text-amber-200"><Trophy className="inline w-5 h-5 mr-2"/>Event Results</h2><div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-center">{[['Completed',`${results.completedObjectivesCount}/${results.totalObjectivesCount}`],['Participants',results.participantCount],['Contributions',results.totalContributionQuantity],['Rewards',results.rewardsDistributed.count]].map(([label,value])=><div key={label} className="rounded-lg border border-slate-800 p-3"><div className="text-lg font-bold text-white">{value}</div><div className="text-[9px] font-mono text-slate-500">{label}</div></div>)}</div></div>}
            </div>

            <aside className="space-y-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5"><h2 className="font-chakra text-lg text-white">Department Standings</h2>{event.departmentRankings.map((d)=><div key={d.department.slug} className="flex justify-between border-b border-slate-800 py-2 text-xs"><span>{d.department.name}</span><span className="font-mono text-cyan-300">{d.totalQuantity}</span></div>)}</div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5"><h2 className="font-chakra text-lg text-white">Top Contributors</h2>{event.topContributors.slice(0,10).map((c,i)=><div key={c.citizenId} className="flex justify-between py-2 text-xs"><span>{i+1}. {c.displayName}</span><span className="font-mono text-cyan-300">{c.totalQuantity}</span></div>)}</div>
            </aside>
          </section>
        </>}
      </main>
    </div>
  );
};
export default EventDetailPage;
