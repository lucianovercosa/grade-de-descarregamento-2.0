import { api, API_URL } from '../lib/api';
import React, { useEffect, useState, useRef } from 'react';
import { Vehicle, PROGRESS_OPTIONS, PROGRESS_PERCENT } from '../types';
import { useAuth } from '../AuthContext';
import { differenceInMinutes, parseISO, format } from 'date-fns';
import QRCode from 'react-qr-code';
import { Truck, BellRing, Pencil, Clock, Check, X } from 'lucide-react';
import { playNotificationSound, speakNotification } from '../audio';
import * as XLSX from 'xlsx';
import DatePicker from 'react-multi-date-picker';
import "react-multi-date-picker/styles/backgrounds/bg-dark.css";


interface DashboardProps {
  onEditVehicle: (id: string | null) => void;
}

function formatDuration(startStr?: string, endStr?: string) {
  if (!startStr) return '-';
  const start = parseISO(startStr);
  const end = endStr ? parseISO(endStr) : new Date();
  
  if (isNaN(start.getTime())) return '-';
  
  const diffMins = differenceInMinutes(end, start);
  if (diffMins < 0) return '-';
  
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  
  if (hours > 0) return `${hours}h ${mins.toString().padStart(2, '0')}min`;
  return `${mins}min`;
}

export function Dashboard({ onEditVehicle }: DashboardProps) {
  const { user, hasPermission } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [view, setView] = useState<'cards' | 'simple' | 'list'>('cards');
  const [filterText, setFilterText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [alertText, setAlertText] = useState<string | null>(null);
  const [whatsappContacts, setWhatsappContacts] = useState<{name: string, phone: string}[]>([]);
  const [sortBy, setSortBy] = useState<'chronological' | 'sequenceDesc' | 'sequenceAsc'>('chronological');
  
  const [previewAtt, setPreviewAtt] = useState<{name: string, url: string, type: string} | null>(null);
  const [editingTimeVehicleId, setEditingTimeVehicleId] = useState<string | null>(null);
  const [editingTimeField, setEditingTimeField] = useState<'started_at' | 'finished_at'>('started_at');
  const [editDate, setEditDate] = useState<string>('');
  const [editTime, setEditTime] = useState<string>('');
  const [isSavingTime, setIsSavingTime] = useState(false);
  const prevStatuses = useRef<Record<string, string>>({});
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setTick(t => t + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let intId;
    const fetchVehicles = async () => {
      try {
        const data = await api.get('/vehicles');
        let hasStatusChange = false;
        let lastChangedVehicle = null;
        
        data.forEach(v => {
          if (typeof v.items === 'string') v.items = JSON.parse(v.items);
          if (typeof v.images === 'string') v.images = JSON.parse(v.images);
          if (typeof v.attachments === 'string') v.attachments = JSON.parse(v.attachments);
          
          if (v.id && v.progress_status) {
            const prevStatus = prevStatuses.current[v.id];
            if (prevStatus && prevStatus !== v.progress_status) {
              hasStatusChange = true;
              lastChangedVehicle = v;
            }
            prevStatuses.current[v.id] = v.progress_status;
          }
        });

        if (hasStatusChange && lastChangedVehicle) {
          const txt = `Atenção: Carro ${lastChangedVehicle.daily_sequence}, placa ${lastChangedVehicle.plate}, mudou para o status ${lastChangedVehicle.progress_status}.`;
          speakNotification(txt);
          setAlertText(txt);
          setTimeout(() => setAlertText(null), 8000);
        }
        setVehicles(data);
      } catch (err) {}
    };
    fetchVehicles();
    intId = setInterval(fetchVehicles, 5000);
    return () => clearInterval(intId);
  }, []);

  const availableDates = Array.from(new Set(vehicles.map(v => {
    const dStr = v.started_at || v.created_at;
    return dStr ? format(parseISO(dStr), 'yyyy-MM-dd') : '';
  }))).filter(Boolean).sort().reverse() as string[];

  const handleStatusChange = async (vehicleId: string, nextStatus: string) => {
    try {
      
      const now = new Date().toISOString();
      const percent = PROGRESS_PERCENT[nextStatus] || 10;
      
      const updateData: any = {
        progress_status: nextStatus,
        progress_percent: percent,
        updated_at: now
      };
      
      if (nextStatus === 'EM ANALISE') {
        updateData.analysis_started_at = now;
      } else if (nextStatus === 'ANALISE CONCLUIDO' || nextStatus === 'AGUARDO DESCARGA') {
        updateData.analysis_finished_at = now;
      } else if (nextStatus === 'EM DESCARREGO') {
        updateData.unload_started_at = now;
      } else if (nextStatus === 'RECEBIDO') {
        updateData.finished_at = now;
      }
      
      await api.put(`/vehicles/${vehicleId}`, updateData);
      const updatedVehicle = vehicles.find(v => v.id === vehicleId);
      if (updatedVehicle) {
        
      }
    } catch (e: any) {
      alert('Erro ao atualizar: ' + e.message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/vehicles/${id}`);
      setConfirmDeleteId(null);
    } catch (e: any) {
      alert('Erro: ' + e.message);
    }
  };

  const handleStartEditTime = (v: Vehicle, field: 'started_at' | 'finished_at' = 'started_at', e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingTimeVehicleId(v.id || null);
    setEditingTimeField(field);
    const rawDateStr = field === 'started_at' ? (v.started_at || v.created_at) : v.finished_at;
    if (rawDateStr) {
      try {
        const parsed = parseISO(rawDateStr);
        if (!isNaN(parsed.getTime())) {
          setEditDate(format(parsed, 'yyyy-MM-dd'));
          setEditTime(format(parsed, 'HH:mm'));
          return;
        }
      } catch {}
    }
    const now = new Date();
    setEditDate(format(now, 'yyyy-MM-dd'));
    setEditTime(format(now, 'HH:mm'));
  };

  const handleCancelEditTime = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingTimeVehicleId(null);
  };

  const handleSetTimeToNow = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const now = new Date();
    setEditDate(format(now, 'yyyy-MM-dd'));
    setEditTime(format(now, 'HH:mm'));
  };

  const handleSaveTime = async (vehicleId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!editDate || !editTime) return;
    setIsSavingTime(true);
    try {
      const [year, month, day] = editDate.split('-').map(Number);
      const [hour, min] = editTime.split(':').map(Number);
      const dateObj = new Date(year, (month || 1) - 1, day || 1, hour || 0, min || 0, 0);
      const finalIso = !isNaN(dateObj.getTime()) ? dateObj.toISOString() : new Date().toISOString();
      const nowIso = new Date().toISOString();

      const updateData: any = {
        [editingTimeField]: finalIso,
        updated_at: nowIso
      };

      await api.put(`/vehicles/${vehicleId}`, updateData);

      setVehicles(prev => prev.map(v => v.id === vehicleId ? { ...v, ...updateData } : v));
      setEditingTimeVehicleId(null);
    } catch (err: any) {
      alert('Erro ao atualizar: ' + (err.message || 'Erro desconhecido'));
    } finally {
      setIsSavingTime(false);
    }
  };

  const baseFiltered = vehicles.filter(v => {
    const roleName = user?.role?.toLowerCase() || '';
    // If they have admin permissions, they should see everything regardless of name
    const isAdminLike = hasPermission('manage_users') && hasPermission('manage_roles');
    if (!isAdminLike && (roleName.includes('empilhador') || roleName.includes('mro'))) {
      if (v.forklift_user_id !== user.uid) return false;
    }
    if (selectedDates.length > 0) {
      const vDate = v.started_at ? format(parseISO(v.started_at), 'yyyy-MM-dd') : '';
      if (!selectedDates.includes(vDate)) return false;
    }
    if (filterText) {
      const search = filterText.toLowerCase();
      return (v.plate?.toLowerCase().includes(search) || v.driver?.toLowerCase().includes(search));
    }
    return true;
  });

  const filtered = baseFiltered.filter(v => {
    if (selectedStatuses.length > 0 && !selectedStatuses.includes(v.progress_status)) {
      return false;
    }
    return true;
  });

  const sortedFiltered = [...filtered].sort((a, b) => {
    if (sortBy === 'sequenceAsc') {
      return (a.daily_sequence || 0) - (b.daily_sequence || 0);
    }
    if (sortBy === 'sequenceDesc') {
      return (b.daily_sequence || 0) - (a.daily_sequence || 0);
    }
    return 0; // default chronological from firestore
  });

  const activeVehicles = sortedFiltered.filter(v => v.progress_status !== 'RECEBIDO' && v.progress_status !== 'VEÍCULO RETORNOU');
  const finishedVehicles = sortedFiltered.filter(v => v.progress_status === 'RECEBIDO');
  const returnedVehicles = sortedFiltered.filter(v => v.progress_status === 'VEÍCULO RETORNOU');

  const handleExportExcel = () => {
    const dataToExport = filtered.map(v => {
      const effectiveAnalysisStart = v.analysis_started_at || v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
      const waitTime = v.started_at ? formatDuration(v.started_at, effectiveAnalysisStart) : '-';
      
      const effectiveAnalysisEnd = v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
      const analysisTime = v.analysis_started_at ? formatDuration(v.analysis_started_at, effectiveAnalysisEnd) : '-';
      
      const effectiveUnloadEnd = v.progress_status === 'RECEBIDO' ? v.finished_at : undefined;
      const unloadTime = v.unload_started_at ? formatDuration(v.unload_started_at, effectiveUnloadEnd) : '-';
      
      const totalTime = v.started_at ? formatDuration(v.started_at, effectiveUnloadEnd) : '-';

      return {
        'Sequência': v.daily_sequence,
        'Placa': v.plate,
        'Motorista': v.driver || '-',
        'Transportador': v.transporter || '-',
        'Fornecedor': v.supplier || '-',
        'Nota Fiscal': v.invoice_number || '-',
        'Status': v.progress_status,
        'Entrada': v.started_at ? format(parseISO(v.started_at), 'dd/MM/yyyy HH:mm') : '-',
        'Saída': v.finished_at ? format(parseISO(v.finished_at), 'dd/MM/yyyy HH:mm') : '-',
        'Tempo Espera': waitTime,
        'Tempo Análise': analysisTime,
        'Tempo Descarga': unloadTime,
        'Tempo Total': totalTime,
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Veículos");
    XLSX.writeFile(workbook, `relatorio_veiculos_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  const handleExportJSON = () => {
    const jsonStr = JSON.stringify(vehicles, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_almoxarifado_${format(new Date(), 'yyyyMMdd_HHmmss')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const openAttachment = (e: React.MouseEvent, att: {name?: string, url: string, type?: string}) => {
    e.preventDefault();
    const isImage = att.type?.startsWith('image/') || att.url.startsWith('data:image/') || att.name?.match(/\.(jpg|jpeg|png|gif|webp)$/i);
    
    if (isImage && (att.url.startsWith('data:image/') || att.url.includes('firebasestorage') || att.url.startsWith('/uploads/'))) {
      setPreviewAtt({ name: att.name || 'Anexo', url: att.url, type: att.type || 'image/jpeg' });
    } else {
      if (att.url.startsWith('data:')) {
        try {
          const byteString = atob(att.url.split(',')[1]);
          const ab = new ArrayBuffer(byteString.length);
          const ia = new Uint8Array(ab);
          for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i);
          }
          const blob = new Blob([ab], { type: att.type || 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          window.open(url, '_blank');
        } catch (err) {
          window.open(att.url, '_blank');
        }
      } else {
        window.open(att.url, '_blank');
      }
    }
  };

  const renderCard = (v: Vehicle, isSimple: boolean = false) => {
    const progressColor = 
      v.progress_status === 'TRIAGEM' ? 'border-orange-500' :
      v.progress_status === 'SEM ESPAÇO' ? 'border-red-500' :
      v.progress_status === 'VEÍCULO RETORNOU' ? 'border-yellow-500' :
      v.progress_status === 'EM ANALISE' ? 'border-blue-500' :
      v.progress_status === 'ANALISE CONCLUIDO' ? 'border-purple-500' :
      v.progress_status === 'AGUARDO DESCARGA' ? 'border-cyan-500' :
      v.progress_status === 'EM DESCARREGO' ? 'border-blue-400' :
      'border-green-500';

    const glowEffect = 
      v.progress_status === 'TRIAGEM' ? 'shadow-[0_0_15px_rgba(249,115,22,0.2)] border-orange-500/30' :
      v.progress_status === 'SEM ESPAÇO' ? 'shadow-[0_0_15px_rgba(239,68,68,0.2)] border-red-500/30' :
      v.progress_status === 'VEÍCULO RETORNOU' ? 'shadow-[0_0_15px_rgba(234,179,8,0.2)] border-yellow-500/30' :
      v.progress_status === 'EM ANALISE' ? 'shadow-[0_0_15px_rgba(59,130,246,0.2)] border-blue-500/30' :
      v.progress_status === 'ANALISE CONCLUIDO' ? 'shadow-[0_0_15px_rgba(168,85,247,0.2)] border-purple-500/30' :
      v.progress_status === 'AGUARDO DESCARGA' ? 'shadow-[0_0_15px_rgba(6,182,212,0.2)] border-cyan-500/30' :
      v.progress_status === 'EM DESCARREGO' ? 'shadow-[0_0_15px_rgba(96,165,250,0.2)] border-blue-400/30' :
      'shadow-[0_0_15px_rgba(34,197,94,0.2)] border-green-500/30';

    const badgeColor = 
      v.progress_status === 'TRIAGEM' ? 'bg-orange-500/20 text-orange-400' :
      v.progress_status === 'SEM ESPAÇO' ? 'bg-red-500/20 text-red-400' :
      v.progress_status === 'VEÍCULO RETORNOU' ? 'bg-yellow-500/20 text-yellow-400' :
      v.progress_status === 'EM ANALISE' ? 'bg-blue-500/20 text-blue-400' :
      v.progress_status === 'ANALISE CONCLUIDO' ? 'bg-purple-500/20 text-purple-400' :
      v.progress_status === 'AGUARDO DESCARGA' ? 'bg-cyan-500/20 text-cyan-400' :
      v.progress_status === 'EM DESCARREGO' ? 'bg-blue-500/20 text-blue-400' :
      'bg-green-500/20 text-green-400';

    const effectiveAnalysisStart = v.analysis_started_at || v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
    const waitTime = v.started_at ? formatDuration(v.started_at, effectiveAnalysisStart) : '-';
    
    const effectiveAnalysisEnd = v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
    const analysisTime = v.analysis_started_at ? formatDuration(v.analysis_started_at, effectiveAnalysisEnd) : '-';
    
    const effectiveUnloadEnd = v.progress_status === 'RECEBIDO' ? v.finished_at : undefined;
    const unloadTime = v.unload_started_at ? formatDuration(v.unload_started_at, effectiveUnloadEnd) : '-';
    
    const totalTime = v.started_at ? formatDuration(v.started_at, effectiveUnloadEnd) : '-';
    
    const publicUrl = `${window.location.origin}/status/${v.public_token}`;

    return (
      <div key={v.id} className={`bg-[#15151A] rounded-xl border-l-4 ${progressColor} border-y border-r ${glowEffect} p-4 sm:p-5 flex flex-col gap-2 min-w-0 w-full transition-all hover:bg-[#1A1A20]`}>
        <div className="flex flex-col gap-3">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-[#39FF14] drop-shadow-[0_0_8px_rgba(57,255,20,0.8)] uppercase tracking-widest font-bold mb-1">{v.daily_sequence}º CARRO</div>
              <div className="text-2xl font-mono text-blue-400 font-bold truncate">{v.plate}</div>
            </div>
            <div className="mt-1 shrink-0 text-right">
              <span className={`inline-block px-2 py-1 rounded text-xs font-bold text-center ${badgeColor}`}>
                {v.progress_status}
              </span>
            </div>
          </div>

          <div className="text-xs flex flex-col gap-1.5 mt-1">
            <div className="flex items-baseline gap-1 overflow-hidden"><span className="text-white/40 shrink-0 w-[110px]">Motorista:</span> <span className="font-bold text-white truncate" title={v.driver || 'Não informado'}>{v.driver || 'Não informado'}</span></div>
            {!isSimple && (
              <>
                <div className="flex items-baseline gap-1 overflow-hidden"><span className="text-white/40 shrink-0 w-[110px]">Transportador:</span> <span className="font-bold text-white truncate" title={v.transporter || '-'}>{v.transporter || '-'}</span></div>
                <div className="flex items-baseline gap-1 overflow-hidden"><span className="text-white/40 shrink-0 w-[110px]">Fornecedor:</span> <span className="font-bold text-white truncate" title={v.supplier || '-'}>{v.supplier || '-'}</span></div>
                <div className="flex items-baseline gap-1 overflow-hidden"><span className="text-white/40 shrink-0 w-[110px]">Nota Fiscal:</span> <span className="font-bold text-white truncate" title={v.invoice_number || '-'}>{v.invoice_number || '-'}</span></div>
                <div className="flex items-baseline gap-1 overflow-hidden"><span className="text-white/40 shrink-0 w-[110px]">Resp. Descarreg.:</span> <span className="font-bold text-white truncate" title={v.forklift_name || 'Nenhum'}>{v.forklift_name || 'Nenhum'}</span></div>
              </>
            )}
          </div>
        </div>

        {/* Times Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
          <div className="bg-white/5 border border-white/10 p-2 rounded flex flex-col items-center justify-center text-center">
            <span className="text-[9px] text-white/50 uppercase font-bold tracking-wide whitespace-nowrap">Espera</span>
            <span className="text-xs font-mono text-white whitespace-nowrap">{waitTime}</span>
          </div>
          <div className="bg-white/5 border border-white/10 p-2 rounded flex flex-col items-center justify-center text-center">
            <span className="text-[9px] text-white/50 uppercase font-bold tracking-wide whitespace-nowrap">Análise</span>
            <span className="text-xs font-mono text-white whitespace-nowrap">{analysisTime}</span>
          </div>
          <div className="bg-white/5 border border-white/10 p-2 rounded flex flex-col items-center justify-center text-center">
            <span className="text-[9px] text-white/50 uppercase font-bold tracking-wide whitespace-nowrap">Descarga</span>
            <span className="text-xs font-mono text-white whitespace-nowrap">{unloadTime}</span>
          </div>
          <div className="bg-white/5 border border-white/10 p-2 rounded flex flex-col items-center justify-center text-center">
            <span className="text-[9px] text-white/50 uppercase font-bold tracking-wide whitespace-nowrap">Total ASA</span>
            <span className="text-xs font-mono text-white whitespace-nowrap">{totalTime}</span>
          </div>
        </div>

        {editingTimeVehicleId === v.id ? (
          <div className="bg-gradient-to-r from-blue-950/70 via-slate-900/90 to-blue-950/60 border-2 border-blue-500/50 rounded-lg p-3 mt-2 flex flex-col gap-2.5 shadow-xl animate-fadeIn">
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                <Clock size={12} className="text-blue-400" />
                Editar {editingTimeField === 'started_at' ? 'Entrada' : 'Término'}
              </span>
              <button
                type="button"
                onClick={handleSetTimeToNow}
                className="text-[9px] font-bold text-blue-200 hover:text-white bg-blue-600/40 hover:bg-blue-600/70 px-2 py-0.5 rounded border border-blue-400/30 uppercase tracking-wider transition-colors cursor-pointer"
                title="Preencher com o momento exato de agora"
              >
                Agora
              </button>
            </div>
            
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[9px] uppercase tracking-wider text-white/70 font-bold">
                Data
                <input
                  type="date"
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  className="bg-black/80 border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 text-[9px] uppercase tracking-wider text-white/70 font-bold">
                Hora
                <input
                  type="time"
                  value={editTime}
                  onChange={e => setEditTime(e.target.value)}
                  className="bg-black/80 border border-white/20 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
                />
              </label>
            </div>

            <div className="flex justify-end items-center gap-2 pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={handleCancelEditTime}
                disabled={isSavingTime}
                className="px-2.5 py-1 text-[10px] font-bold uppercase rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={(e) => handleSaveTime(v.id!, e)}
                disabled={isSavingTime}
                className="px-3 py-1 text-[10px] font-bold uppercase rounded bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/50 transition-colors flex items-center gap-1 shadow cursor-pointer"
              >
                <Check size={12} />
                {isSavingTime ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-between items-center bg-black/20 border border-white/5 p-2 rounded mt-2">
            <div 
              onClick={(e) => handleStartEditTime(v, 'started_at', e)}
              className="flex flex-col cursor-pointer group hover:bg-blue-500/15 p-1 -m-1 rounded transition-all border border-transparent hover:border-blue-500/40"
              title="Clique para editar a data e hora de entrada"
            >
              <div className="flex items-center gap-1">
                <span className="text-[9px] text-white/40 uppercase font-bold tracking-widest group-hover:text-blue-300 transition-colors">
                  Entrada
                </span>
                <Pencil size={9} className="opacity-40 group-hover:opacity-100 text-blue-400 transition-opacity" />
              </div>
              <span className="text-xs font-mono text-white/90 group-hover:text-blue-200 transition-colors underline decoration-dotted decoration-white/20 underline-offset-2">
                {v.started_at ? format(parseISO(v.started_at), 'dd/MM HH:mm') : 'Definir'}
              </span>
            </div>

            {v.finished_at && (
              <div 
                onClick={(e) => handleStartEditTime(v, 'finished_at', e)}
                className="flex flex-col text-right cursor-pointer group hover:bg-emerald-500/15 p-1 -m-1 rounded transition-all border border-transparent hover:border-emerald-500/40"
                title="Clique para editar a data e hora de término"
              >
                <div className="flex items-center justify-end gap-1">
                  <span className="text-[9px] text-white/40 uppercase font-bold tracking-widest group-hover:text-emerald-300 transition-colors">
                    Término
                  </span>
                  <Pencil size={9} className="opacity-40 group-hover:opacity-100 text-emerald-400 transition-opacity" />
                </div>
                <span className="text-xs font-mono text-[#39FF14] drop-shadow-[0_0_8px_rgba(57,255,20,0.8)] group-hover:brightness-125 transition-all underline decoration-dotted decoration-emerald-500/30 underline-offset-2">
                  {format(parseISO(v.finished_at), 'dd/MM HH:mm')}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Items Dropdown */}
        {v.items && v.items.length > 0 && !isSimple && (
          <div className="mt-3">
            <details className="group">
              <summary className="text-[10px] text-white/40 uppercase tracking-widest font-bold cursor-pointer list-none flex items-center justify-between bg-white/5 p-2 rounded hover:bg-white/10 transition-colors">
                <span>Itens ({v.items.length})</span>
                <span className="transition-transform group-open:rotate-180">▼</span>
              </summary>
              <div className="bg-black/20 border border-white/5 rounded-md p-2 max-h-32 overflow-y-auto flex flex-col gap-2 mt-2">
                {v.items.map((item, idx) => (
                  <div key={idx} className="text-xs flex items-baseline gap-2">
                    <span className="text-white/80 font-bold shrink-0">{item.code || '-'}</span>
                    <span className="text-white/40 shrink-0">-</span>
                    <span className="text-white/60 truncate" title={item.description || '-'}>{item.description || '-'}</span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}

        {/* Attachments Dropdown */}
        {v.attachments && v.attachments.length > 0 && (
          <div className="mt-2 bg-white/5 p-2 rounded">
            <div className="text-[10px] text-white/40 uppercase tracking-widest font-bold mb-2">Anexos ({v.attachments.length})</div>
            <div className="flex flex-col gap-2">
              {v.attachments.map((att, idx) => (
                <a key={idx} href="#" onClick={(e) => openAttachment(e, att as any)} className="text-xs flex items-center justify-between bg-black/40 border border-white/10 p-2 rounded transition-colors hover:bg-white/10 group/link">
                  <span className="text-blue-400 group-hover/link:text-blue-300 font-bold truncate hover:underline">{att.name || 'Visualizar anexo'}</span>
                  <span className="text-[9px] uppercase tracking-widest text-white/40">Abrir</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Progress Bar */}
        <div className="mt-3">
          <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold mb-2">Progresso</p>
          <div className="relative pt-6">
            <div 
              className="absolute top-0 -ml-3 transition-all duration-1000 z-10" 
              style={{ left: `${v.progress_percent}%` }}
            >
              <Truck size={20} className={`${badgeColor.split(' ')[1]} animate-pulse`} />
            </div>
            
            <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden">
              <div 
                className={`h-full transition-all duration-1000 ${
                  v.progress_status === 'TRIAGEM' ? 'bg-orange-500' :
                  v.progress_status === 'SEM ESPAÇO' ? 'bg-red-500' :
                  v.progress_status === 'VEÍCULO RETORNOU' ? 'bg-yellow-500' :
                  v.progress_status === 'EM ANALISE' ? 'bg-blue-500' :
                  v.progress_status === 'AGUARDO DESCARGA' ? 'bg-cyan-500' :
                  v.progress_status === 'EM DESCARREGO' ? 'bg-blue-400' :
                  'bg-green-500'
                }`} 
                style={{width: `${v.progress_percent}%`}}
              ></div>
            </div>
          </div>
          <div className="flex justify-between mt-2 text-[10px] font-mono">
            <span>{v.progress_percent}% Concluído</span>
          </div>
        </div>

        <div className="mt-3 bg-black/40 p-2 border border-white/10 rounded-md">
          <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold flex flex-col">
            Status
            <select 
              value={v.progress_status} 
              onChange={(e) => handleStatusChange(v.id!, e.target.value)}
              className="mt-1 p-1 border border-white/10 rounded bg-black text-white text-xs"
            >
              {PROGRESS_OPTIONS.map(opt => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </label>
        </div>
        
        {hasPermission('view_dashboard') && (
          <div className="mt-3 p-2 bg-white/5 border border-white/10 rounded flex gap-3 items-center">
            <div className="bg-white p-1 rounded">
              <QRCode value={publicUrl} size={32} />
            </div>
            <div className="flex flex-col text-xs justify-center">
              <span className="font-bold text-white/80">Monitor Privado</span>
              <a href={publicUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 underline truncate w-32">Acessar Monitor</a>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-3">
          
          <button onClick={() => onEditVehicle(v.id!)} className="py-2 px-4 bg-white/5 border border-white/20 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-white/10 transition-colors">Editar</button>
          
          {confirmDeleteId === v.id ? (
            <div className="flex gap-2">
              <button onClick={() => setConfirmDeleteId(null)} className="py-2 px-4 bg-white/5 border border-white/20 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-white/10 transition-colors">Cancelar</button>
              <button onClick={() => handleDelete(v.id!)} className="py-2 px-4 bg-red-600 text-white border border-red-500/30 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-red-700 transition-colors">Confirmar</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDeleteId(v.id!)} className="py-2 px-4 bg-red-600/20 text-red-400 border border-red-500/30 text-[10px] font-bold uppercase tracking-widest rounded hover:bg-red-600/40 transition-colors">Excluir</button>
          )}
        </div>
      </div>
    );
  };

  const renderTable = (vehicleList: Vehicle[]) => {
    return (
      <div className="overflow-x-auto border border-white/10 rounded-xl bg-[#15151A] w-full">
        <table className="w-full text-left text-xs whitespace-nowrap">
          <thead className="bg-[#0F0F12] text-white/40 uppercase tracking-widest text-[9px]">
            <tr>
              <th className="px-4 py-3 font-bold">Seq</th>
              <th className="px-4 py-3 font-bold">Placa</th>
              <th className="px-4 py-3 font-bold">Entrada</th>
              <th className="px-4 py-3 font-bold">Motorista/Transp.</th>
              <th className="px-4 py-3 font-bold">Forn./NF</th>
              <th className="px-4 py-3 font-bold">Status</th>
              <th className="px-4 py-3 font-bold">Espera</th>
              <th className="px-4 py-3 font-bold">Análise</th>
              <th className="px-4 py-3 font-bold">Descarga</th>
              <th className="px-4 py-3 font-bold">Total ASA</th>
              <th className="px-4 py-3 font-bold text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {vehicleList.map(v => {
              const badgeColor = 
                v.progress_status === 'TRIAGEM' ? 'bg-orange-500/20 text-orange-400' :
                v.progress_status === 'SEM ESPAÇO' ? 'bg-red-500/20 text-red-400' :
                v.progress_status === 'VEÍCULO RETORNOU' ? 'bg-yellow-500/20 text-yellow-400' :
                v.progress_status === 'EM ANALISE' ? 'bg-blue-500/20 text-blue-400' :
                v.progress_status === 'ANALISE CONCLUIDO' ? 'bg-purple-500/20 text-purple-400' :
                v.progress_status === 'AGUARDO DESCARGA' ? 'bg-cyan-500/20 text-cyan-400' :
                v.progress_status === 'EM DESCARREGO' ? 'bg-blue-500/20 text-blue-400' :
                'bg-green-500/20 text-green-400';

              const effectiveAnalysisStart = v.analysis_started_at || v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
              const waitTime = v.started_at ? formatDuration(v.started_at, effectiveAnalysisStart) : '-';
              
              const effectiveAnalysisEnd = v.analysis_finished_at || v.unload_started_at || (v.progress_status === 'RECEBIDO' ? v.finished_at : undefined);
              const analysisTime = v.analysis_started_at ? formatDuration(v.analysis_started_at, effectiveAnalysisEnd) : '-';
              
              const effectiveUnloadEnd = v.progress_status === 'RECEBIDO' ? v.finished_at : undefined;
              const unloadTime = v.unload_started_at ? formatDuration(v.unload_started_at, effectiveUnloadEnd) : '-';
              
              const totalTime = v.started_at ? formatDuration(v.started_at, effectiveUnloadEnd) : '-';

              return (
                <tr key={v.id} className="hover:bg-white/5 transition-colors">
                  <td className="px-4 py-3 font-mono text-white/60">{v.daily_sequence}º</td>
                  <td className="px-4 py-3 font-mono text-blue-400 font-bold">{v.plate}</td>
                  <td className="px-4 py-3 font-mono">
                    <button
                      type="button"
                      onClick={(e) => handleStartEditTime(v, 'started_at', e)}
                      className="flex items-center gap-1.5 text-white/80 hover:text-blue-300 group cursor-pointer transition-colors p-1 -m-1 rounded hover:bg-white/5"
                      title="Clique para editar a data e hora de entrada"
                    >
                      <span>{v.started_at ? format(parseISO(v.started_at), 'dd/MM HH:mm') : '-'}</span>
                      <Pencil size={10} className="opacity-40 group-hover:opacity-100 text-blue-400 transition-opacity" />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-white">{v.driver || '-'}</div>
                    <div className="text-white/40 text-[9px] mt-0.5">{v.transporter || '-'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-white">{v.supplier || '-'}</div>
                    <div className="text-white/40 text-[9px] mt-0.5">{v.invoice_number || '-'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="bg-black/40 p-1 border border-white/10 rounded w-fit">
                      <select 
                        value={v.progress_status} 
                        onChange={(e) => handleStatusChange(v.id!, e.target.value)}
                        className={`bg-transparent text-[10px] font-bold uppercase tracking-widest focus:outline-none ${badgeColor.split(' ')[1]}`}
                      >
                        {PROGRESS_OPTIONS.map(opt => (
                          <option key={opt} value={opt} className="bg-black text-white">{opt}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-white/80">{waitTime}</td>
                  <td className="px-4 py-3 font-mono text-white/80">{analysisTime}</td>
                  <td className="px-4 py-3 font-mono text-white/80">{unloadTime}</td>
                  <td className="px-4 py-3 font-mono text-white/80">{totalTime}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      
                      <button onClick={() => onEditVehicle(v.id!)} className="py-1.5 px-3 bg-white/5 border border-white/20 text-[9px] font-bold uppercase tracking-widest rounded hover:bg-white/10 transition-colors">Editar</button>
                      {confirmDeleteId === v.id ? (
                        <div className="flex gap-1">
                          <button onClick={() => setConfirmDeleteId(null)} className="py-1.5 px-3 bg-white/5 border border-white/20 text-[9px] font-bold uppercase tracking-widest rounded hover:bg-white/10 transition-colors">Cancelar</button>
                          <button onClick={() => handleDelete(v.id!)} className="py-1.5 px-3 bg-red-600 text-white border border-red-500/30 text-[9px] font-bold uppercase tracking-widest rounded hover:bg-red-700 transition-colors">Confirmar</button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmDeleteId(v.id!)} className="py-1.5 px-3 bg-red-600/20 text-red-400 border border-red-500/30 text-[9px] font-bold uppercase tracking-widest rounded hover:bg-red-600/40 transition-colors">Excluir</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {vehicleList.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-white/40 italic text-sm">
                  Nenhum veículo encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 relative">
      {previewAtt && (
        <div className="fixed inset-0 z-[9999] bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-4xl flex justify-between items-center mb-4">
            <h3 className="text-white font-bold truncate">{previewAtt.name}</h3>
            <button onClick={() => setPreviewAtt(null)} className="text-white bg-white/10 hover:bg-white/20 px-4 py-2 rounded font-bold uppercase text-xs tracking-widest">Fechar</button>
          </div>
          <div className="flex-1 w-full flex items-center justify-center overflow-hidden">
            <img src={previewAtt.url} alt="Preview" className="max-w-full max-h-full object-contain rounded" />
          </div>
        </div>
      )}

      {alertText && (
        <div className="fixed bottom-8 right-8 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="bg-yellow-500/20 border-2 border-yellow-400 text-yellow-400 font-bold px-6 py-4 rounded-xl shadow-[0_0_20px_rgba(250,204,21,0.3)] flex items-center gap-3 max-w-[90vw] text-left">
            <BellRing size={24} className="animate-bounce shrink-0" />
            <span className="text-sm md:text-base">{alertText}</span>
          </div>
        </div>
      )}
      
      <header className="border-b border-white/10 bg-[#0F0F12]/50 backdrop-blur flex flex-col xl:flex-row items-start xl:items-center justify-between p-3 sm:p-4 gap-4 rounded-xl relative z-20 min-w-0">
        <div className="min-w-0 xl:shrink-0">
          <h1 className="text-base sm:text-lg font-bold text-white/90">Monitor de operações</h1>
          <p className="text-xs sm:text-sm text-white/55">Acompanhe veículos por etapa e tempo de operação.</p>
        </div>
        <div className="flex gap-2 items-center flex-wrap w-full xl:w-auto justify-start xl:justify-end min-w-0">
          <button onClick={handleExportJSON} className="shrink-0 whitespace-nowrap px-3 py-2 bg-yellow-600/20 text-yellow-400 border border-yellow-500/30 text-xs font-bold rounded hover:bg-yellow-600/30 transition-colors uppercase tracking-wider flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Backup JSON
          </button>
          <button onClick={handleExportExcel} className="shrink-0 whitespace-nowrap px-3 py-2 bg-green-600/20 text-green-400 border border-green-500/30 text-xs font-bold rounded hover:bg-green-600/30 transition-colors uppercase tracking-wider flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Exportar Excel
          </button>
          {hasPermission('manage_vehicles') && (
            <button onClick={() => onEditVehicle(null)} className="shrink-0 whitespace-nowrap px-3 py-2 bg-blue-600 text-white text-xs font-bold rounded hover:bg-blue-700 transition-colors uppercase tracking-wider">
              Novo veículo
            </button>
          )}
          <input 
            type="text" 
            placeholder="Buscar placa..." 
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="w-full sm:w-40 sm:flex-1 xl:flex-none xl:w-40 min-w-0 bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white"
          />

          <details className="relative group z-50 shrink-0">
            <summary className="bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white cursor-pointer list-none flex items-center gap-1 focus:outline-none focus:border-blue-500 whitespace-nowrap">
              <span>Status {selectedStatuses.length > 0 && `(${selectedStatuses.length})`}</span>
              <span className="group-open:rotate-180 transition-transform text-[8px]">▼</span>
            </summary>
            <div className="absolute right-0 top-full mt-1 bg-[#15151A] border border-white/10 rounded p-2 z-50 flex flex-col gap-1 w-48 max-h-64 overflow-y-auto shadow-xl">
              {PROGRESS_OPTIONS.map(status => (
                <label key={status} className="flex items-center gap-2 text-xs text-white/80 cursor-pointer p-1 hover:bg-white/5 rounded">
                  <input 
                    type="checkbox" 
                    checked={selectedStatuses.includes(status)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedStatuses(prev => [...prev, status]);
                      else setSelectedStatuses(prev => prev.filter(s => s !== status));
                    }}
                    className="accent-blue-500"
                  />
                  {status}
                </label>
              ))}
            </div>
          </details>

          <div className="shrink-0">
            <DatePicker 
              multiple
              value={selectedDates.map(d => {
                const [y, m, day] = d.split('-');
                return `${day}/${m}/${y}`;
              })}
              onChange={(dates) => {
                const datesArray = Array.isArray(dates) ? dates : [dates].filter(Boolean);
                const newDates = datesArray.map((d: any) => d?.format?.('YYYY-MM-DD') || d?.toString());
                setSelectedDates(newDates);
              }}
              format="DD/MM/YYYY"
              placeholder="Datas..."
              inputClass="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 w-36 cursor-pointer"
              className="bg-dark"
            />
          </div>

          <button 
            onClick={() => {
              if (sortBy === 'chronological') setSortBy('sequenceDesc');
              else if (sortBy === 'sequenceDesc') setSortBy('sequenceAsc');
              else setSortBy('chronological');
            }}
            className="shrink-0 bg-black/40 border border-white/10 rounded px-3 py-2 text-xs focus:outline-none focus:border-blue-500 text-white hover:bg-white/5 transition-colors uppercase tracking-wider font-bold flex items-center gap-2"
          >
            {sortBy === 'chronological' ? 'Chegada' : sortBy === 'sequenceDesc' ? 'Maior p/ Menor' : 'Menor p/ Maior'}
          </button>

          <select value={view} onChange={(e) => setView(e.target.value as any)} className="w-full sm:w-auto min-w-0 bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white">
            <option value="cards">Cartões completos</option>
            <option value="simple">Cartões simples</option>
            <option value="list">Lista</option>
          </select>

          {(filterText || selectedStatuses.length > 0 || selectedDates.length > 0) && (
            <button 
              onClick={() => {
                setFilterText('');
                setSelectedStatuses([]);
                setSelectedDates([]);
              }}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-red-600/20 text-red-400 border border-red-500/30 text-xs font-bold rounded hover:bg-red-600/30 transition-colors uppercase tracking-wider flex items-center gap-2"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              Limpar
            </button>
          )}
        </div>
      </header>

      {/* Status Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-2 lg:gap-4">
        <div 
          onClick={() => setSelectedStatuses([])}
          className={`cursor-pointer bg-[#15151A] rounded-xl border shadow-[0_0_15px_rgba(255,255,255,0.1)] border-white/20 p-2 min-h-16 flex flex-col items-center justify-center gap-1 transition-all hover:bg-[#1A1A20] relative overflow-hidden ${selectedStatuses.length === 0 ? 'ring-2 ring-white/50' : 'opacity-60'}`}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-white/40"></div>
          <span className="text-[10px] sm:text-xs uppercase tracking-wide text-white/70 text-center font-bold leading-tight">Todos</span>
          <span className="text-xl font-bold font-mono text-white/80">{baseFiltered.length}</span>
        </div>
        {PROGRESS_OPTIONS.map(status => {
          const count = baseFiltered.filter(v => v.progress_status === status).length;
          
          const cardGlow = 
            status === 'TRIAGEM' ? 'shadow-[0_0_15px_rgba(249,115,22,0.15)] border-orange-500/30' :
            status === 'SEM ESPAÇO' ? 'shadow-[0_0_15px_rgba(239,68,68,0.15)] border-red-500/30' :
            status === 'VEÍCULO RETORNOU' ? 'shadow-[0_0_15px_rgba(234,179,8,0.15)] border-yellow-500/30' :
            status === 'EM ANALISE' ? 'shadow-[0_0_15px_rgba(59,130,246,0.15)] border-blue-500/30' :
            status === 'ANALISE CONCLUIDO' ? 'shadow-[0_0_15px_rgba(168,85,247,0.15)] border-purple-500/30' :
            status === 'AGUARDO DESCARGA' ? 'shadow-[0_0_15px_rgba(6,182,212,0.15)] border-cyan-500/30' :
            status === 'EM DESCARREGO' ? 'shadow-[0_0_15px_rgba(96,165,250,0.15)] border-blue-400/30' :
            'shadow-[0_0_15px_rgba(34,197,94,0.15)] border-green-500/30';
            
          const textColor = 
            status === 'TRIAGEM' ? 'text-orange-400' :
            status === 'SEM ESPAÇO' ? 'text-red-400' :
            status === 'VEÍCULO RETORNOU' ? 'text-yellow-400' :
            status === 'EM ANALISE' ? 'text-blue-400' :
            status === 'ANALISE CONCLUIDO' ? 'text-purple-400' :
            status === 'AGUARDO DESCARGA' ? 'text-cyan-400' :
            status === 'EM DESCARREGO' ? 'text-blue-400' :
            'text-green-400';
            
          const isSelected = selectedStatuses.includes(status);
            
          return (
            <div 
              key={status} 
              onClick={() => {
                setSelectedStatuses(prev => 
                  prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]
                );
              }}
              className={`cursor-pointer bg-[#15151A] rounded-xl border ${cardGlow} p-2 min-h-16 flex flex-col items-center justify-center gap-1 transition-all hover:bg-[#1A1A20] relative overflow-hidden ${isSelected ? 'ring-2 ring-white/50' : (selectedStatuses.length > 0 ? 'opacity-40' : '')}`}
            >
              <div className={`absolute top-0 left-0 w-full h-1 ${textColor.replace('text-', 'bg-').replace('400', '500')}`}></div>
              <span className="text-[10px] sm:text-xs uppercase tracking-wide text-white/70 text-center font-bold leading-tight break-words">{status}</span>
              <span className={`text-xl font-bold font-mono ${textColor}`}>{count}</span>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col gap-8">
        <section>
          <h2 className="text-sm sm:text-base text-white/60 uppercase tracking-wide font-bold mb-4">Veículos em andamento ({activeVehicles.length})</h2>
          {view === 'list' ? renderTable(activeVehicles) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 items-stretch min-w-0">
              {activeVehicles.map(v => renderCard(v, view === 'simple'))}
              {activeVehicles.length === 0 && <div className="text-white/50 italic text-sm sm:col-span-2 xl:col-span-3 2xl:col-span-4">Nenhum veículo em andamento.</div>}
            </div>
          )}
        </section>
        
        <section className="pt-6 border-t border-white/10">
          <h2 className="text-sm sm:text-base text-white/60 uppercase tracking-wide font-bold mb-4">Veículos retornados ao remetente ({returnedVehicles.length})</h2>
          {view === 'list' ? renderTable(returnedVehicles) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 items-stretch min-w-0">
              {returnedVehicles.map(v => renderCard(v, view === 'simple'))}
              {returnedVehicles.length === 0 && <div className="text-white/50 italic text-sm sm:col-span-2 xl:col-span-3 2xl:col-span-4">Nenhum veículo retornou ao remetente.</div>}
            </div>
          )}
        </section>

        <section className="pt-6 border-t border-white/10">
          <h2 className="text-sm sm:text-base text-white/60 uppercase tracking-wide font-bold mb-4">Veículos finalizados ({finishedVehicles.length})</h2>
          {view === 'list' ? renderTable(finishedVehicles) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 items-stretch min-w-0">
              {finishedVehicles.map(v => renderCard(v, view === 'simple'))}
              {finishedVehicles.length === 0 && <div className="text-white/50 italic text-sm sm:col-span-2 xl:col-span-3 2xl:col-span-4">Nenhum veículo finalizado.</div>}
            </div>
          )}
        </section>
      </div>

      {editingTimeVehicleId && view === 'list' && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#15151A] border-2 border-blue-500/50 rounded-xl p-5 max-w-sm w-full flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                <Clock size={14} className="text-blue-400" />
                Editar {editingTimeField === 'started_at' ? 'Entrada' : 'Término'}
              </span>
              <button
                type="button"
                onClick={handleSetTimeToNow}
                className="text-[10px] font-bold text-blue-200 hover:text-white bg-blue-600/40 hover:bg-blue-600/70 px-2 py-0.5 rounded border border-blue-400/30 uppercase tracking-wider transition-colors cursor-pointer"
              >
                Agora
              </button>
            </div>
            
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-white/70 font-bold">
                Data
                <input
                  type="date"
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  className="bg-black/80 border border-white/20 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-white/70 font-bold">
                Hora
                <input
                  type="time"
                  value={editTime}
                  onChange={e => setEditTime(e.target.value)}
                  className="bg-black/80 border border-white/20 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
                />
              </label>
            </div>

            <div className="flex justify-end items-center gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleCancelEditTime}
                disabled={isSavingTime}
                className="px-3 py-1.5 text-xs font-bold uppercase rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={(e) => handleSaveTime(editingTimeVehicleId, e)}
                disabled={isSavingTime}
                className="px-4 py-1.5 text-xs font-bold uppercase rounded bg-blue-600 hover:bg-blue-500 text-white border border-blue-400/50 transition-colors flex items-center gap-1 shadow cursor-pointer"
              >
                <Check size={13} />
                {isSavingTime ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
