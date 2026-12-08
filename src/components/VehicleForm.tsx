import { api } from '../lib/api';
import React, { useEffect, useState } from 'react';
import { Vehicle, VehicleItem } from '../types';
import { startOfDay, endOfDay, format, parseISO } from 'date-fns';
import { Calendar, Clock, RotateCcw } from 'lucide-react';

interface VehicleFormProps {
  vehicleId?: string | null;
  onSaved: () => void;
  onCancel: () => void;
}

const emptyItem: VehicleItem = {
  code: '',
  description: '',
  location: '',
  volume: 0
};

const isEmptyItem = (item: VehicleItem) =>
  !(item.code || '').trim() &&
  !(item.description || '').trim() &&
  !(item.location || '').trim() &&
  !item.volume;

const generateKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).substring(2) + Date.now().toString(36);

const emptyVehicle: Partial<Vehicle> = {
  plate: '', driver: '', driver_phone: '', transporter: '', supplier: '', invoice_number: '',
  items: [{ ...emptyItem }], notes: '', forklift_user_id: '', forklift_name: '',
  progress_status: 'TRIAGEM', progress_percent: 10, started_at: ''
};

export function VehicleForm({ vehicleId, onSaved, onCancel }: VehicleFormProps) {
  const [formData, setFormData] = useState<Partial<Vehicle>>(emptyVehicle);
  const [itemKeys, setItemKeys] = useState<string[]>(() => [generateKey()]);
  const [entryDate, setEntryDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [entryTime, setEntryTime] = useState(() => format(new Date(), 'HH:mm'));
  const [loading, setLoading] = useState(false);
  const [empilhadores, setEmpilhadores] = useState<any[]>([]);
  const [productsList, setProductsList] = useState<{code: string, description: string}[]>([]);

  const handleSetCurrentDateTime = () => {
    const now = new Date();
    setEntryDate(format(now, 'yyyy-MM-dd'));
    setEntryTime(format(now, 'HH:mm'));
  };

  useEffect(() => {
    const loadUsers = async () => {
      try {
        const users = await api.get('/users');
        const responsibles = await api.get('/responsibles');
        setEmpilhadores([...users.filter((u: any) => u.role === 'empilhador'), ...responsibles]);
      } catch (err) {}
    };

    const loadProducts = async () => {
      try {
        const pList = await api.get('/products');
        setProductsList(pList);
      } catch (err) {}
    };

    loadUsers();
    loadProducts();

    if (vehicleId) {
      const loadVehicle = async () => {
        try {
          const data = await api.get('/vehicles');
          const vehicle = data.find((v: any) => v.id === vehicleId);
          if (vehicle) {
            if (typeof vehicle.items === 'string') vehicle.items = JSON.parse(vehicle.items);
            if (typeof vehicle.images === 'string') vehicle.images = JSON.parse(vehicle.images);
            if (typeof vehicle.attachments === 'string') vehicle.attachments = JSON.parse(vehicle.attachments);
            const items = Array.isArray(vehicle.items) && vehicle.items.length > 0 ? vehicle.items : [{ ...emptyItem }];
            setFormData({ ...vehicle, items });
            setItemKeys(items.map(() => generateKey()));

            const rawDateStr = vehicle.started_at || vehicle.created_at;
            if (rawDateStr) {
              try {
                const parsed = parseISO(rawDateStr);
                if (!isNaN(parsed.getTime())) {
                  setEntryDate(format(parsed, 'yyyy-MM-dd'));
                  setEntryTime(format(parsed, 'HH:mm'));
                }
              } catch {}
            }
          }
        } catch (err) {}
      };
      loadVehicle();
    } else {
      setFormData(emptyVehicle);
      setItemKeys([generateKey()]);
      handleSetCurrentDateTime();
    }
  }, [vehicleId]);

  const handleAddItem = () => {
    if (formData.items?.some(isEmptyItem)) return;
    setFormData(prev => ({ ...prev, items: [{ ...emptyItem }, ...(prev.items || [])] }));
    setItemKeys(prev => [generateKey(), ...prev]);
  };

  const handleRemoveItem = (index: number) => {
    setFormData(prev => {
      const newItems = [...(prev.items || [])];
      newItems.splice(index, 1);
      return { ...prev, items: newItems };
    });
    setItemKeys(prev => {
      const next = [...prev];
      next.splice(index, 1);
      return next;
    });
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    setFormData(prev => {
      const newItems = [...(prev.items || [])];
      newItems[index] = { ...newItems[index], [field]: value };
      return { ...prev, items: newItems };
    });
  };

  const handleCodeBlur = async (index: number, code: string) => {
    if (!code) return;
    const product = productsList.find(p => p.code === code);
    setFormData(prev => {
      const newItems = [...(prev.items || [])];
      newItems[index] = {
        ...newItems[index],
        code,
        description: product ? product.description : (newItems[index]?.description || '')
      };
      return { ...prev, items: newItems };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.plate) return;

    setLoading(true);
    try {
      const validItems = (formData.items || []).filter(item => !isEmptyItem(item));
      const dataToSave: Partial<Vehicle> = {
        ...formData,
        items: validItems,
      };

      // Monta a data/hora final de entrada (started_at)
      let finalStartedAt: string;
      try {
        if (entryDate && entryTime) {
          const [year, month, day] = entryDate.split('-').map(Number);
          const [hour, min] = entryTime.split(':').map(Number);
          const dateObj = new Date(year, (month || 1) - 1, day || 1, hour || 0, min || 0, 0);
          finalStartedAt = !isNaN(dateObj.getTime()) ? dateObj.toISOString() : new Date().toISOString();
        } else if (entryDate) {
          const [year, month, day] = entryDate.split('-').map(Number);
          const dateObj = new Date(year, (month || 1) - 1, day || 1, 0, 0, 0);
          finalStartedAt = !isNaN(dateObj.getTime()) ? dateObj.toISOString() : new Date().toISOString();
        } else {
          finalStartedAt = new Date().toISOString();
        }
      } catch {
        finalStartedAt = new Date().toISOString();
      }

      dataToSave.started_at = finalStartedAt;

      if (dataToSave.forklift_user_id) {
        const emp = empilhadores.find(e => e.id === dataToSave.forklift_user_id);
        if (emp) dataToSave.forklift_name = emp.name || emp.username;
      } else {
        dataToSave.forklift_name = '';
      }

      if (vehicleId) {
        dataToSave.updated_at = new Date().toISOString();
        await api.put(`/vehicles/${vehicleId}`, dataToSave);
      } else {
        const now = new Date().toISOString();
        dataToSave.created_at = now;
        dataToSave.updated_at = now;

        // Sequência diária baseada na data de entrada escolhida
        const selectedDate = new Date(finalStartedAt);
        const startIso = startOfDay(selectedDate).toISOString();
        const endIso = endOfDay(selectedDate).toISOString();
        const resVehicles = await api.get('/vehicles');
        let maxSeq = 0;
        resVehicles.forEach((v: any) => {
          const vTime = v.started_at || v.created_at;
          if (vTime && vTime >= startIso && vTime <= endIso) {
            const s = v.daily_sequence || 0;
            if (s > maxSeq) maxSeq = s;
          }
        });
        dataToSave.daily_sequence = maxSeq + 1;

        if (!dataToSave.public_token) {
          dataToSave.public_token =
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID().replace(/-/g, '').substring(0, 12)
              : Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
        }

        await api.post('/vehicles', dataToSave);
      }

      if (vehicleId) {
        onSaved();
      } else {
        setFormData(emptyVehicle);
        setItemKeys([generateKey()]);
        handleSetCurrentDateTime();
        alert('Veículo cadastrado com sucesso!');
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="futuristic-panel w-full min-w-0 rounded-xl border border-white/10 p-3 shadow-sm text-white font-sans sm:p-6">
      <div className="flex justify-between items-center mb-6 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white/90 uppercase tracking-wide">{vehicleId ? 'Editar veículo' : 'Novo veículo'}</h2>
          <p className="text-xs text-white/50 mt-0.5">Preencha os dados do descarregamento abaixo.</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="flex flex-col gap-6">
        {/* Área de Registro da Data e Hora de Entrada Inicial */}
        <div className="bg-gradient-to-r from-blue-950/60 via-slate-900/80 to-blue-950/40 border-2 border-blue-500/50 rounded-xl p-5 flex flex-col gap-4 shadow-lg shadow-blue-950/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/50 flex items-center justify-center text-blue-400 shrink-0 shadow-inner">
                <Calendar size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-white tracking-wide uppercase">
                    Área de Entrada Inicial do Veículo
                  </span>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold px-2 py-0.5 rounded-full border border-emerald-500/40 uppercase tracking-wider">
                    Restante Automático
                  </span>
                </div>
                <p className="text-xs text-white/70 mt-0.5">
                  Informe a <strong>data</strong> e <strong>hora</strong> de chegada do veículo na portaria/pátio. A sequência diária e o cálculo de tempos são gerados automaticamente.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSetCurrentDateTime}
              className="inline-flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-200 border border-blue-400/40 text-xs font-bold tracking-wider uppercase transition-colors shrink-0 shadow-sm cursor-pointer"
              title="Preencher com a data e horário exatos de agora"
            >
              <RotateCcw size={14} />
              <span>Usar Data e Hora Atual</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-xs uppercase tracking-wider text-white/80 font-bold bg-black/40 border border-white/10 rounded-lg p-3 hover:border-blue-500/50 transition-colors">
              <span className="flex items-center gap-2 text-blue-300">
                <Calendar size={15} /> Data de Entrada Inicial
              </span>
              <input
                type="date"
                required
                value={entryDate}
                onChange={e => setEntryDate(e.target.value)}
                className="bg-black/80 border border-white/20 rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
              />
              <span className="text-[10px] text-white/40 normal-case font-normal">
                Dia em que o veículo deu entrada
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs uppercase tracking-wider text-white/80 font-bold bg-black/40 border border-white/10 rounded-lg p-3 hover:border-blue-500/50 transition-colors">
              <span className="flex items-center gap-2 text-blue-300">
                <Clock size={15} /> Hora de Entrada Inicial
              </span>
              <input
                type="time"
                required
                value={entryTime}
                onChange={e => setEntryTime(e.target.value)}
                className="bg-black/80 border border-white/20 rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-400 font-mono font-bold"
              />
              <span className="text-[10px] text-white/40 normal-case font-normal">
                Horário da chegada no portão / pátio
              </span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Placa
            <input required className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm uppercase focus:outline-none focus:border-blue-500 text-white font-normal font-mono" value={formData.plate || ''} onChange={e => setFormData({...formData, plate: e.target.value.toUpperCase()})} placeholder="Ex: ABC1D23" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Motorista
            <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.driver || ''} onChange={e => setFormData({...formData, driver: e.target.value})} placeholder="Nome do motorista" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Telefone Motorista
            <input type="tel" className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.driver_phone || ''} onChange={e => setFormData({...formData, driver_phone: e.target.value})} placeholder="(00) 00000-0000" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Transportadora
            <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.transporter || ''} onChange={e => setFormData({...formData, transporter: e.target.value})} placeholder="Nome da transportadora" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Fornecedor
            <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.supplier || ''} onChange={e => setFormData({...formData, supplier: e.target.value})} placeholder="Nome do fornecedor" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold">
            Número da Nota Fiscal
            <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.invoice_number || ''} onChange={e => setFormData({...formData, invoice_number: e.target.value})} placeholder="Ex: 123456" />
          </label>
        </div>

        <hr className="border-white/10" />

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-xs sm:text-sm uppercase tracking-wide text-white/60 font-bold">Itens da carga</h3>
            <button
              type="button"
              onClick={handleAddItem}
              disabled={formData.items?.some(isEmptyItem)}
              className="bg-white/5 border border-white/10 text-white text-[10px] font-bold py-1.5 px-3 rounded hover:bg-white/10 transition-colors uppercase tracking-widest disabled:opacity-40 disabled:cursor-not-allowed"
            >
              + Concluir item e adicionar próximo
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {formData.items?.map((item, index) => (
              <div key={itemKeys[index] || `item-${index}`} className="flex flex-col gap-4 p-4 border border-white/10 rounded relative bg-black/20">
                <div className="flex flex-col md:flex-row gap-4">
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold w-full md:w-40 shrink-0">
                    Código do produto
                    <input
                      type="text"
                      pattern="\d*"
                      maxLength={11}
                      className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal"
                      value={item.code}
                      onChange={e => {
                        const code = e.target.value.replace(/\D/g, '');
                        handleItemChange(index, 'code', code);
                      }}
                      onBlur={() => handleCodeBlur(index, item.code)}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold w-full md:flex-1">
                    Descrição do produto
                    <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={item.description} onChange={e => handleItemChange(index, 'description', e.target.value)} />
                  </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold md:col-span-5">
                    Local recebimento
                    <input className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={item.location} onChange={e => handleItemChange(index, 'location', e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold md:col-span-5">
                    Volumes
                    <input type="number" className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={item.volume || ''} onChange={e => handleItemChange(index, 'volume', Number(e.target.value))} />
                  </label>
                  <div className="md:col-span-2 flex">
                    <button type="button" onClick={() => handleRemoveItem(index)} className="w-full bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] font-bold py-2.5 px-4 rounded hover:bg-red-500/20 transition-colors uppercase tracking-widest">
                      Remover
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <hr className="border-white/10" />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold md:col-span-2">
            Responsável / Empilhador
            <select className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal" value={formData.forklift_user_id || ''} onChange={e => setFormData({...formData, forklift_user_id: e.target.value})}>
              <option value="" className="bg-[#15151A]">Sem responsável</option>
              {empilhadores.map(emp => (
                <option key={emp.id} value={emp.id} className="bg-[#15151A]">{emp.name || emp.username}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-white/40 font-bold md:col-span-2">
            Observações
            <textarea className="bg-black/40 border border-white/10 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 text-white font-normal min-h-[80px]" value={formData.notes || ''} onChange={e => setFormData({...formData, notes: e.target.value})} placeholder="Observações adicionais sobre o veículo ou a carga..." />
          </label>
        </div>

        <div className="flex gap-3 mt-4 flex-wrap">
          <button type="submit" disabled={loading} className="bg-blue-600 text-white text-xs font-bold py-3 px-6 rounded hover:bg-blue-700 transition-colors disabled:opacity-50 inline-block uppercase tracking-wider">
            {vehicleId ? 'Salvar alterações' : 'Cadastrar veículo'}
          </button>
          <button type="button" onClick={onCancel} className="bg-white/5 border border-white/10 text-white text-xs font-bold py-3 px-6 rounded hover:bg-white/10 transition-colors uppercase tracking-wider">
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
