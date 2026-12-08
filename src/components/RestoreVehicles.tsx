import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  LogIn,
  LogOut,
  Upload,
} from 'lucide-react';
import {
  aiStudioDatabaseId,
  ALL_SYNC_COLLECTIONS,
  cloneFullDatabase,
  exportFullDatabaseSnapshot,
  importDatabaseFromJson,
  signInAiStudioGoogle,
  signOutAiStudio,
  subscribeAiStudioAuth,
  type CollectionSyncResult,
} from '../firebase';

export function RestoreVehicles() {
  const [aiStudioUser, setAiStudioUser] = useState<User | null>(null);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [results, setResults] = useState<CollectionSyncResult[]>([]);
  const [overwriteTarget, setOverwriteTarget] = useState(true);
  const [jsonTarget, setJsonTarget] = useState<'aistudio' | 'grade2'>('aistudio');

  useEffect(() => {
    const unsub = subscribeAiStudioAuth((u) => {
      setAiStudioUser(u);
    });
    return () => unsub();
  }, []);

  const handleConnectAiStudio = async () => {
    setErrorMsg('');
    try {
      await signInAiStudioGoogle();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível conectar a conta Google do AI Studio.');
    }
  };

  const handleDisconnectAiStudio = async () => {
    setErrorMsg('');
    await signOutAiStudio();
  };

  const handleCloneToAiStudio = async () => {
    setLoadingAction('clone_to_aistudio');
    setErrorMsg('');
    setStatusMsg('');
    setResults([]);
    setProgressMsg('Iniciando importação completa para o AI Studio...');

    try {
      let currentAiUser = aiStudioUser;
      if (!currentAiUser) {
        setProgressMsg('Conectando conta Google no AI Studio...');
        currentAiUser = await signInAiStudioGoogle();
      }
      if (!currentAiUser) {
        throw new Error('Conecte sua conta Google do AI Studio para liberar a gravação no banco.');
      }

      const syncResults = await cloneFullDatabase('grade2_to_aistudio', {
        collections: ALL_SYNC_COLLECTIONS,
        overwriteExisting: overwriteTarget,
        onProgress: (msg) => setProgressMsg(msg),
      });

      const totalRead = syncResults.reduce((acc, r) => acc + r.readCount, 0);
      const totalWritten = syncResults.reduce((acc, r) => acc + r.writtenCount, 0);
      setResults(syncResults);
      setStatusMsg(
        `Importação concluída: ${totalWritten} registro(s) gravado(s) de ${totalRead} encontrado(s) no banco grade-descarrego-2 para o banco do AI Studio (${aiStudioDatabaseId}).`
      );
    } catch (err: any) {
      console.error('Falha ao importar todo o banco para o AI Studio:', err);
      setErrorMsg(
        err?.message ||
          'Não foi possível importar o banco para o AI Studio. Verifique se a conta Google conectada tem permissão.'
      );
    } finally {
      setLoadingAction(null);
      setProgressMsg('');
    }
  };

  const handleRestoreToGrade2 = async (vehiclesOnly: boolean) => {
    setLoadingAction(vehiclesOnly ? 'restore_vehicles' : 'restore_all');
    setErrorMsg('');
    setStatusMsg('');
    setResults([]);
    setProgressMsg('Lendo registros do banco do AI Studio...');

    try {
      if (!aiStudioUser) {
        setProgressMsg('Conectando conta Google no AI Studio...');
        await signInAiStudioGoogle();
      }

      const syncResults = await cloneFullDatabase('aistudio_to_grade2', {
        collections: vehiclesOnly ? ['vehicles', 'public_status'] : ALL_SYNC_COLLECTIONS,
        overwriteExisting: false,
        onProgress: (msg) => setProgressMsg(msg),
      });

      const totalWritten = syncResults.reduce((acc, r) => acc + r.writtenCount, 0);
      const totalSkipped = syncResults.reduce((acc, r) => acc + r.skippedCount, 0);
      setResults(syncResults);
      setStatusMsg(
        `Restauração concluída: ${totalWritten} registro(s) copiado(s) para grade-descarrego-2 (${totalSkipped} já existente(s) mantido(s)).`
      );
    } catch (err: any) {
      console.error('Falha ao restaurar registros:', err);
      setErrorMsg(err?.message || 'Não foi possível copiar os registros do banco do AI Studio.');
    } finally {
      setLoadingAction(null);
      setProgressMsg('');
    }
  };

  const handleDownloadFullBackup = async () => {
    setLoadingAction('export_json');
    setErrorMsg('');
    setStatusMsg('');
    setProgressMsg('Gerando backup completo de todas as coleções...');

    try {
      const snapshot = await exportFullDatabaseSnapshot();
      const jsonStr = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_completo_grade_descarrego_2_${format(new Date(), 'yyyyMMdd_HHmm')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const totalDocs = Object.values(snapshot.collections).reduce((sum, list) => sum + list.length, 0);
      setStatusMsg(`Backup completo baixado com ${totalDocs} documento(s) de todas as coleções.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao exportar backup completo.');
    } finally {
      setLoadingAction(null);
      setProgressMsg('');
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoadingAction('import_json');
    setErrorMsg('');
    setStatusMsg('');
    setResults([]);
    setProgressMsg('Lendo arquivo JSON...');

    try {
      if (jsonTarget === 'aistudio' && !aiStudioUser) {
        setProgressMsg('Conectando conta Google no AI Studio...');
        await signInAiStudioGoogle();
      }

      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      const syncResults = await importDatabaseFromJson(parsed, jsonTarget, overwriteTarget, (msg) =>
        setProgressMsg(msg)
      );

      const totalWritten = syncResults.reduce((acc, r) => acc + r.writtenCount, 0);
      setResults(syncResults);
      setStatusMsg(
        `Arquivo importado com sucesso: ${totalWritten} registro(s) gravado(s) em ${
          jsonTarget === 'aistudio' ? `AI Studio (${aiStudioDatabaseId})` : 'grade-descarrego-2'
        }.`
      );
    } catch (err: any) {
      console.error('Erro ao importar arquivo JSON:', err);
      setErrorMsg(err?.message || 'Erro ao importar arquivo JSON.');
    } finally {
      setLoadingAction(null);
      setProgressMsg('');
      e.target.value = '';
    }
  };

  const isBusy = loadingAction !== null;

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6 text-white">
      {/* Importação Principal: grade-descarrego-2 -> AI Studio */}
      <div className="rounded-xl border border-cyan-300/20 bg-[#0B1320] p-5 sm:p-7">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-cyan-300/10 p-3 text-cyan-200">
              <Database size={24} />
            </div>
            <div>
              <h1 className="text-lg font-bold uppercase tracking-wide">
                Importar todo o banco de dados
              </h1>
              <p className="text-sm text-white/55">
                Copia todas as coleções do projeto <strong className="text-cyan-200">grade-descarrego-2</strong> para o banco do AI Studio.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {aiStudioUser ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
                <span className="max-w-[200px] truncate">{aiStudioUser.email}</span>
                <button
                  type="button"
                  onClick={handleDisconnectAiStudio}
                  disabled={isBusy}
                  className="ml-1 rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
                  title="Desconectar conta Google do AI Studio"
                >
                  <LogOut size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConnectAiStudio}
                disabled={isBusy}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-bold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                <LogIn size={15} />
                Conectar conta Google (AI Studio)
              </button>
            )}
          </div>
        </div>

        <div className="mb-5 rounded-lg border border-white/10 bg-black/30 p-4 text-xs text-white/70">
          <p className="mb-2 font-bold uppercase tracking-wider text-white/80">
            Coleções incluídas na importação completa:
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_SYNC_COLLECTIONS.map((col) => (
              <span
                key={col}
                className="rounded border border-cyan-300/20 bg-cyan-300/10 px-2.5 py-1 font-mono text-[11px] text-cyan-200"
              >
                {col}
              </span>
            ))}
          </div>
          <p className="mt-3 text-white/50">
            Destino no AI Studio: <span className="font-mono text-white/80">{aiStudioDatabaseId}</span>
          </p>
        </div>

        <label className="mb-5 flex cursor-pointer items-center gap-2.5 text-sm text-white/80">
          <input
            type="checkbox"
            checked={overwriteTarget}
            onChange={(e) => setOverwriteTarget(e.target.checked)}
            className="h-4 w-4 accent-cyan-400"
          />
          Atualizar registros já existentes com o mesmo ID no destino
        </label>

        {progressMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 p-3 text-sm text-cyan-200">
            <Loader2 size={16} className="animate-spin shrink-0" />
            <span>{progressMsg}</span>
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p role="status" className="mb-4 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
            {statusMsg}
          </p>
        )}

        {results.length > 0 && (
          <div className="mb-5 overflow-x-auto rounded-lg border border-white/10 bg-black/40">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 text-[10px] uppercase tracking-wider text-white/50">
                <tr>
                  <th className="px-3 py-2">Coleção</th>
                  <th className="px-3 py-2">Encontrados</th>
                  <th className="px-3 py-2">Gravados</th>
                  <th className="px-3 py-2">Mantidos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {results.map((r) => (
                  <tr key={r.collection}>
                    <td className="px-3 py-2 text-cyan-200">{r.collection}</td>
                    <td className="px-3 py-2 text-white/80">{r.readCount}</td>
                    <td className="px-3 py-2 text-emerald-300">{r.writtenCount}</td>
                    <td className="px-3 py-2 text-white/50">{r.skippedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleCloneToAiStudio}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-bold uppercase tracking-wide text-slate-950 hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
          >
            {loadingAction === 'clone_to_aistudio' ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Database size={18} />
            )}
            {loadingAction === 'clone_to_aistudio'
              ? 'Importando tudo...'
              : 'Importar todo o banco para o AI Studio'}
          </button>

          <button
            type="button"
            onClick={handleDownloadFullBackup}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold uppercase tracking-wide text-white hover:bg-white/10 disabled:opacity-60"
          >
            {loadingAction === 'export_json' ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Download size={18} />
            )}
            Baixar backup completo (JSON)
          </button>
        </div>
      </div>

      {/* Importação via Arquivo JSON */}
      <div className="rounded-xl border border-white/10 bg-[#0B1320] p-5 sm:p-7">
        <div className="mb-4 flex items-center gap-3">
          <div className="rounded-lg bg-blue-500/15 p-2.5 text-blue-300">
            <Upload size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide">
              Importar arquivo JSON (Backup do painel ou Completo)
            </h2>
            <p className="text-xs text-white/55">
              Aceita tanto o arquivo de <strong>Backup JSON</strong> baixado no painel quanto o <strong>Backup Completo</strong>.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={jsonTarget}
            onChange={(e) => setJsonTarget(e.target.value as 'aistudio' | 'grade2')}
            disabled={isBusy}
            className="rounded-lg border border-white/15 bg-black/50 px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-white focus:border-cyan-400 focus:outline-none"
          >
            <option value="aistudio">Destino: Banco do AI Studio</option>
            <option value="grade2">Destino: grade-descarrego-2</option>
          </select>

          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-cyan-300/30 bg-cyan-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25">
            <Upload size={15} />
            <span>Selecionar arquivo .json e importar</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              disabled={isBusy}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Restauração reversa: AI Studio -> grade-descarrego-2 */}
      <div className="rounded-xl border border-amber-300/20 bg-[#0B1320] p-5 sm:p-7">
        <div className="mb-4 flex items-center gap-3">
          <div className="rounded-lg bg-amber-400/15 p-2.5 text-amber-300">
            <ArrowRightLeft size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold uppercase tracking-wide">
              Restaurar registros do AI Studio → grade-descarrego-2
            </h2>
            <p className="text-xs text-white/55">
              Mantém os registros já existentes no grade-descarrego-2 sem sobrescrever.
            </p>
          </div>
        </div>

        <div className="mb-4 flex gap-3 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100/80">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-200" />
          <p>
            Use estas opções se desejar copiar registros salvos no banco do AI Studio de volta para o projeto{' '}
            <strong>grade-descarrego-2</strong>. IDs já existentes permanecem intactos.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => handleRestoreToGrade2(true)}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-400/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-400/25 disabled:opacity-60"
          >
            {loadingAction === 'restore_vehicles' ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Database size={16} />
            )}
            Copiar apenas veículos para grade-descarrego-2
          </button>

          <button
            type="button"
            onClick={() => handleRestoreToGrade2(false)}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white/80 hover:bg-white/10 disabled:opacity-60"
          >
            {loadingAction === 'restore_all' ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <ArrowRightLeft size={16} />
            )}
            Copiar todas as coleções para grade-descarrego-2
          </button>
        </div>
      </div>
    </section>
  );
}
