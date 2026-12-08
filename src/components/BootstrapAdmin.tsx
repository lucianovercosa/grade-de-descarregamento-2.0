import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { Logo } from './Logo';

export function BootstrapAdmin() {
  const { bootstrapAdmin, logout } = useAuth();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Informe seu nome para configurar o administrador.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await bootstrapAdmin(trimmed);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Não foi possível configurar o administrador.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="min-h-dvh flex items-center justify-center bg-[#060A12] p-4 text-white">
      <div className="w-full max-w-md rounded-xl border border-cyan-300/20 bg-[#0B1320] p-6 shadow-2xl sm:p-8">
        <Logo className="mb-7" />

        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-lg bg-cyan-300/10 p-3 text-cyan-200">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h1 className="text-lg font-bold uppercase tracking-wide">Configuração inicial</h1>
            <p className="text-sm text-white/55">Crie o perfil do primeiro administrador.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-widest text-white/50">
            Nome do administrador
            <input
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded border border-white/10 bg-black/40 px-3 py-2 text-sm font-normal text-white focus:border-cyan-300 focus:outline-none"
              required
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-cyan-400 px-4 py-3 text-sm font-bold uppercase tracking-wide text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          >
            {loading ? 'Configurando...' : 'Configurar administrador'}
          </button>

          <button
            type="button"
            onClick={logout}
            className="text-xs text-white/50 hover:text-white"
          >
            Sair e voltar ao login
          </button>
        </form>
      </div>
    </section>
  );
}
