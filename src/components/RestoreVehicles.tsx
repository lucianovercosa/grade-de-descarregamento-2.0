import React, { useState } from 'react';
import { collection, doc, runTransaction } from 'firebase/firestore';
import { AlertTriangle, Database, Loader2 } from 'lucide-react';
import { db, fetchLegacyVehicles } from '../firebase';

export function RestoreVehicles() {
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleImport = async () => {
    setLoading(true);
    setStatusMsg('');
    setErrorMsg('');

    try {
      const legacyRecords = await fetchLegacyVehicles();
      if (legacyRecords.length === 0) {
        setStatusMsg('Não há registros de veículos para copiar.');
        return;
      }
      if (legacyRecords.length > 450) {
        throw new Error(
          'A importação foi interrompida porque há mais de 450 registros. É necessário dividir a cópia em lotes menores.'
        );
      }

      if (
        !window.confirm(
          `Foram encontrados ${legacyRecords.length} registros no sistema original. Copiar para este painel? Registros com o mesmo ID já existente serão mantidos sem alteração. O sistema original não será modificado.`
        )
      ) {
        return;
      }

      const copiedCount = await runTransaction(db, async (tx) => {
        const refs = legacyRecords.map((rec) => doc(collection(db, 'vehicles'), rec.id));
        const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
        let inserted = 0;

        snaps.forEach((snap, index) => {
          if (!snap.exists()) {
            tx.set(refs[index], legacyRecords[index].data);
            inserted += 1;
          }
        });

        return inserted;
      });

      const skippedCount = legacyRecords.length - copiedCount;
      setStatusMsg(
        `${copiedCount} registro(s) copiado(s). ${skippedCount} registro(s) existente(s) foram mantidos sem alteração.`
      );
    } catch (err: any) {
      console.error('Falha ao copiar registros do sistema original:', err);
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível copiar os registros.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl rounded-xl border border-cyan-300/15 bg-[#0B1320] p-5 text-white sm:p-7">
      <div className="mb-5 flex items-center gap-3">
        <div className="rounded-lg bg-cyan-300/10 p-3 text-cyan-200">
          <Database size={24} />
        </div>
        <div>
          <h1 className="text-lg font-bold uppercase tracking-wide">Restaurar registros de veículos</h1>
          <p className="text-sm text-white/55">Copiar o histórico do sistema original para este painel.</p>
        </div>
      </div>

      <div className="mb-5 flex gap-3 rounded-lg border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-100/80">
        <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-200" />
        <p>
          A cópia mantém os registros originais intactos. IDs já existentes no novo painel não serão sobrescritos.
          Esta operação copia apenas veículos; usuários e outros dados não serão importados.
        </p>
      </div>

      {errorMsg && (
        <p role="alert" className="mb-4 text-sm text-red-300">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="mb-4 text-sm text-emerald-300">
          {statusMsg}
        </p>
      )}

      <button
        type="button"
        onClick={handleImport}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-bold uppercase tracking-wide text-slate-950 hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? <Loader2 size={18} className="animate-spin" /> : <Database size={18} />}
        {loading ? 'Copiando registros...' : 'Copiar registros do sistema original'}
      </button>
    </section>
  );
}
