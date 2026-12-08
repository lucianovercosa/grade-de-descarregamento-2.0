import React, { useCallback, useEffect, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { CheckCircle2, Clock3, Loader2, Package, Play, Truck } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { api } from '../lib/api';
import { Vehicle } from '../types';

const QUEUE_STATUSES = ['ANALISE CONCLUIDO', 'AGUARDO DESCARGA'];

export function OperatorView() {
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadVehicles = useCallback(async () => {
    try {
      const data = await api.get('/vehicles');
      setVehicles(
        data.map((v: any) => ({
          ...v,
          items: typeof v.items === 'string' ? JSON.parse(v.items) : v.items,
        }))
      );
      setError('');
    } catch {
      setError('Não foi possível carregar os veículos. Verifique a conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVehicles();
    const interval = setInterval(loadVehicles, 5000);
    return () => clearInterval(interval);
  }, [loadVehicles]);

  const queueVehicles = vehicles
    .filter((v) => QUEUE_STATUSES.includes(v.progress_status))
    .sort((a, b) => (a.daily_sequence || 0) - (b.daily_sequence || 0));

  const unloadingVehicles = vehicles
    .filter((v) => v.progress_status === 'EM DESCARREGO')
    .sort((a, b) => (a.daily_sequence || 0) - (b.daily_sequence || 0));

  const handleAccept = async (v: Vehicle) => {
    if (!v.id || !user?.uid) {
      setError('Não foi possível identificar o operador conectado. Saia e entre novamente.');
      return;
    }
    setBusyId(v.id);
    setError('');
    try {
      const ok = await api.acceptUnload(v.id, user.uid, user.name || 'Operador');
      await loadVehicles();
      if (!ok) {
        setError(`O veículo ${v.plate} já foi aceito ou não está mais disponível.`);
      }
    } catch {
      setError(`Não foi possível aceitar o veículo ${v.plate}. Verifique a conexão e tente novamente.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleFinish = async (v: Vehicle) => {
    if (!v.id || !user?.uid) {
      setError('Não foi possível identificar o operador conectado. Saia e entre novamente.');
      return;
    }
    setBusyId(v.id);
    setError('');
    try {
      const ok = await api.finishUnload(v.id, user.uid);
      await loadVehicles();
      if (!ok) {
        setError(`A descarga do veículo ${v.plate} não está mais sob sua responsabilidade.`);
      }
    } catch {
      setError(`Não foi possível finalizar a descarga do veículo ${v.plate}. Tente novamente.`);
    } finally {
      setBusyId(null);
    }
  };

  const renderVehicleCard = (v: Vehicle, mode: 'queue' | 'unloading') => {
    const isBusy = busyId === v.id;
    const isMine = v.forklift_user_id === user?.uid;
    const isOrphanUnloading = mode === 'unloading' && !v.forklift_user_id;
    const entryDate = v.started_at ? parseISO(v.started_at) : null;

    return (
      <article key={v.id} className="rounded-xl border border-cyan-300/15 bg-[#0B1320] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-white/45">
              #{v.daily_sequence || '—'} · Veículo
            </p>
            <h3 className="mt-1 font-mono text-2xl font-bold tracking-wider text-white">{v.plate}</h3>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              mode === 'unloading'
                ? 'bg-blue-400/15 text-blue-200'
                : 'bg-cyan-300/15 text-cyan-200'
            }`}
          >
            {v.progress_status}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
          <p className="text-white/60">
            Motorista: <strong className="text-white">{v.driver || 'Não informado'}</strong>
          </p>
          <p className="text-white/60">
            Fornecedor: <strong className="text-white">{v.supplier || '—'}</strong>
          </p>
          <p className="text-white/60">
            Nota fiscal: <strong className="text-white">{v.invoice_number || '—'}</strong>
          </p>
          <p className="flex items-center gap-1 text-white/60">
            <Package size={14} /> Itens:{' '}
            <strong className="text-white">{v.items?.length || 0}</strong>
          </p>
        </div>

        {entryDate && isValid(entryDate) && (
          <p className="mt-3 flex items-center gap-1 text-xs text-white/45">
            <Clock3 size={13} /> Entrada: {format(entryDate, 'dd/MM/yyyy HH:mm')}
          </p>
        )}

        {mode === 'unloading' && (
          <p className="mt-3 text-xs text-white/55">
            Operador: <strong className="text-white">{v.forklift_name || 'Aguardando operador'}</strong>
          </p>
        )}

        <div className="mt-5 border-t border-white/10 pt-4">
          {mode === 'queue' ? (
            <button
              type="button"
              onClick={() => handleAccept(v)}
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="animate-spin" size={18} /> : <Play size={18} />}
              Aceitar e iniciar descarga
            </button>
          ) : isMine ? (
            <button
              type="button"
              onClick={() => handleFinish(v)}
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-300 disabled:cursor-wait disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
              Finalizar descarga
            </button>
          ) : isOrphanUnloading ? (
            <button
              type="button"
              onClick={() => handleAccept(v)}
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="animate-spin" size={18} /> : <Play size={18} />}
              Assumir descarga
            </button>
          ) : (
            <p className="text-center text-xs text-white/45">
              Aceito por {v.forklift_name || 'outro operador'}.
            </p>
          )}
        </div>
      </article>
    );
  };

  return (
    <section className="flex flex-col gap-5">
      <header className="rounded-xl border border-cyan-300/20 bg-[#0B1320] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-cyan-300/10 p-3 text-cyan-200">
            <Truck size={24} />
          </div>
          <div>
            <h1 className="text-lg font-bold uppercase tracking-wide sm:text-xl">Área do operador</h1>
            <p className="mt-1 text-sm text-white/55">
              Fila compartilhada: qualquer operador pode aceitar um veículo pendente.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white/70">
            Pendentes: <strong className="text-cyan-200">{queueVehicles.length}</strong>
          </span>
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white/70">
            Em descarga: <strong className="text-cyan-200">{unloadingVehicles.length}</strong>
          </span>
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white/70">
            Sob minha responsabilidade:{' '}
            <strong className="text-cyan-200">
              {unloadingVehicles.filter((v) => v.forklift_user_id === user?.uid).length}
            </strong>
          </span>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-white/60">
          <Loader2 className="animate-spin" size={20} />
          Carregando veículos...
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold uppercase tracking-wide text-white">Fila para descarga</h2>
                <p className="mt-1 text-xs text-white/45">
                  Veículos ficam disponíveis para todos assim que entram em AGUARDO DESCARGA.
                </p>
              </div>
              <span className="rounded-full bg-cyan-300/10 px-3 py-1 text-xs font-bold text-cyan-200">
                {queueVehicles.length} pendente(s)
              </span>
            </div>

            {queueVehicles.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {queueVehicles.map((v) => renderVehicleCard(v, 'queue'))}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/50">
                Nenhum veículo aguardando descarga no momento.
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold uppercase tracking-wide text-white">Descargas em andamento</h2>
                <p className="mt-1 text-xs text-white/45">
                  Acompanhe os veículos aceitos. Apenas o operador responsável pode finalizar.
                </p>
              </div>
              <span className="rounded-full bg-blue-400/10 px-3 py-1 text-xs font-bold text-blue-200">
                {unloadingVehicles.length} em andamento
              </span>
            </div>

            {unloadingVehicles.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {unloadingVehicles.map((v) => renderVehicleCard(v, 'unloading'))}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/50">
                Nenhuma descarga em andamento.
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
