import { useCallback, useEffect, useRef, useState } from 'react'
import Pagination from '../components/Pagination'
import CentroMidiaIdCard from '../components/CentroMidiaIdCard'
import { Plus, Pencil, Trash2, Save, RotateCcw, Barcode } from 'lucide-react'
import api from '../lib/axios'
import { showSuccessToast, showErrorToast, showWarningToast } from '../utils/toast'
import { useAppStore } from '../store/useAppStore'
import ConfirmDeleteDialog from '../components/ConfirmDeleteDialog'

type Item = {
  id: string
  nome?: string
  tipo?: string
  modelo?: string
  serial?: string
  status?: string
  escolaId?: string
  escola?: { nome?: string }
}

type Escola = { id: string; nome: string }

const TIPOS = ['AUDIO','VIDEO','CAMERA','MICROFONE','ILUMINACAO','OUTRO'] as const
const STATUS = ['DISPONIVEL','EM_USO','EM_MANUTENCAO','DESCARTADO','RESERVADO'] as const

export default function CentroMidiaPage() {
  const [lista, setLista] = useState<Item[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [excluindoId, setExcluindoId] = useState<string | null>(null)
  const [excluindoNome, setExcluindoNome] = useState('')

  const [filterText, setFilterText] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('ALL')
  const [pageSize, setPageSize] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)

  const [nome, setNome] = useState('')
  const [tipo, setTipo] = useState<typeof TIPOS[number]>('OUTRO')
  const [modelo, setModelo] = useState('')
  const [serial, setSerial] = useState('')
  const [escolaId, setEscolaId] = useState<string>('')
  const [escolas, setEscolas] = useState<Escola[]>([])
  const [statusSel, setStatusSel] = useState<typeof STATUS[number]>('DISPONIVEL')
  const nomeInputRef = useRef<HTMLInputElement | null>(null)
  const buscarInputRef = useRef<HTMLInputElement | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editNome, setEditNome] = useState('')
  const [editTipo, setEditTipo] = useState<typeof TIPOS[number]>('OUTRO')
  const [editModelo, setEditModelo] = useState('')
  const [editSerial, setEditSerial] = useState('')
  const [editEscolaId, setEditEscolaId] = useState('')
  const [editStatus, setEditStatus] = useState<typeof STATUS[number]>('DISPONIVEL')
  const editNomeInputRef = useRef<HTMLInputElement | null>(null)

  const [selectedItem, setSelectedItem] = useState<Item | null>(null)

  const setExpiredCount = useAppStore((state) => state.setExpiredCount)
  const setMaintenanceCount = useAppStore((state) => state.setMaintenanceCount)
  const setDiscardedCount = useAppStore((state) => state.setDiscardedCount)

  const role = (localStorage.getItem('userRole') as 'ADMIN' | 'GESTOR' | 'TECNICO' | 'USUARIO') || 'USUARIO'
  const podeCriarOuEditar = role === 'ADMIN' || role === 'GESTOR' || role === 'TECNICO'
  const podeExcluir = role === 'ADMIN' || role === 'GESTOR'

  function readLocal(): Item[] {
    try { return JSON.parse(localStorage.getItem('cm_items') || '[]') ?? [] } catch { return [] }
  }
  function writeLocal(items: Item[]) { try { localStorage.setItem('cm_items', JSON.stringify(items)) } catch { /* ignore */ } }

  const carregar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const resp = await api.get('/api/centro-midia')
      setLista(resp.data || [])
      setCurrentPage(1)
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        const local = readLocal()
        setLista(local)
      } else {
        setError((e as Error)?.message || 'Erro ao carregar itens')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  const carregarEscolas = useCallback(async () => {
    try {
      const resp = await api.get('/api/escolas')
      setEscolas(resp.data || [])
    } catch { setEscolas([]) }
  }, [])

  async function criarItem(ev: React.FormEvent) {
    ev.preventDefault()
    if (!nome.trim() || !modelo.trim() || !serial.trim()) {
      showWarningToast('Preencha Nome, Modelo e Serial')
      return
    }
    try {
      const payload: Record<string, unknown> = { nome, tipo, modelo, serial, escolaId: escolaId || undefined, status: statusSel }
      await api.post('/api/centro-midia', payload)
      showSuccessToast('Item criado')
      await carregar()
      setNome(''); setTipo('OUTRO'); setModelo(''); setSerial(''); setEscolaId(''); setStatusSel('DISPONIVEL')
    } catch (e: unknown) {
      const httpStatus = (e as { response?: { status?: number } })?.response?.status
      if (httpStatus === 404) {
        const newItem: Item = {
          id: String(Date.now()), nome, tipo, modelo, serial, escolaId: escolaId || undefined as unknown as string, status: statusSel,
        }
        const next = [newItem, ...lista]
        setLista(next)
        writeLocal(next)
        showSuccessToast('Item criado (armazenado localmente)')
        setNome(''); setTipo('OUTRO'); setModelo(''); setSerial(''); setEscolaId(''); setStatusSel('DISPONIVEL')
        await carregar()
      } else {
        showErrorToast((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Falha ao criar item')
      }
    }
  }

  function startEdit(i: Item) {
    if (!podeCriarOuEditar) return
    setEditingId(i.id)
    setEditNome(i.nome || '')
    setEditTipo((i.tipo as typeof TIPOS[number]) || 'OUTRO')
    setEditModelo(i.modelo || '')
    setEditSerial(i.serial || '')
    setEditEscolaId(i.escolaId || '')
    setEditStatus((i.status as typeof STATUS[number]) || 'DISPONIVEL')
  }

  function cancelEdit() {
    setEditingId(null)
    setEditNome('')
    setEditTipo('OUTRO')
    setEditModelo('')
    setEditSerial('')
    setEditEscolaId('')
    setEditStatus('DISPONIVEL')
  }

  async function salvarEdicao(ev: React.FormEvent) {
    ev.preventDefault()
    if (!editingId) return
    if (!editNome.trim()) { showWarningToast('Preencha Nome'); return }
    try {
      const payload: Record<string, unknown> = {
        nome: editNome, tipo: editTipo, modelo: editModelo || undefined, serial: editSerial || undefined, escolaId: editEscolaId || undefined
      }
      await api.put(`/api/centro-midia/${editingId}`, payload)
      showSuccessToast('Item atualizado')
      await carregar()
      cancelEdit()
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        const next = lista.map(it => it.id === editingId ? {
          ...it,
          nome: editNome,
          tipo: editTipo,
          modelo: editModelo || undefined,
          serial: editSerial || undefined,
          escolaId: editEscolaId || undefined,
          status: editStatus,
        } : it)
        setLista(next)
        writeLocal(next)
        showSuccessToast('Item atualizado (armazenado localmente)')
        cancelEdit()
        await carregar()
      } else {
        showErrorToast((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Falha ao atualizar item')
      }
    }
  }

  async function executarExclusaoItem(id: string) {
    try {
      await api.delete(`/api/centro-midia/${id}`)
      showSuccessToast('Item excluído')
      const next = lista.filter(i => i.id !== id)
      setLista(next)
      writeLocal(next)
      setExcluindoId(null)
      setExcluindoNome('')
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        const next = lista.filter(i => i.id !== id)
        setLista(next)
        writeLocal(next)
        showSuccessToast('Item excluído (armazenado localmente)')
      } else {
        showErrorToast((e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Falha ao excluir item')
      }
      setExcluindoId(null)
      setExcluindoNome('')
    }
  }

  function confirmarExclusaoItem(id: string) {
    if (!podeExcluir) return
    const item = lista.find((i) => i.id === id)
    setExcluindoNome(item?.nome || 'item')
    setExcluindoId(id)
  }

  const filtrada = lista.filter((i) => {
    const nome = (i.nome || '').toLowerCase()
    const matchesText = filterText ? nome.includes(filterText.toLowerCase()) : true
    const matchesStatus = filterStatus === 'ALL' ? true : (i.status || '') === filterStatus
    return matchesText && matchesStatus
  })
  const totalPages = Math.max(1, Math.ceil(filtrada.length / pageSize))
  const current = Math.min(currentPage, totalPages)
  const startIdx = (current - 1) * pageSize
  const pagina = filtrada.slice(startIdx, startIdx + pageSize)

  useEffect(() => {
    setExpiredCount(0)
    const maintCount = filtrada.filter(i => i.status === 'EM_MANUTENCAO').length
    setMaintenanceCount(maintCount)
    const discCount = filtrada.filter(i => i.status === 'DESCARTADO').length
    setDiscardedCount(discCount)
  }, [filtrada, setExpiredCount, setMaintenanceCount, setDiscardedCount])

  useEffect(() => { carregar(); carregarEscolas() }, [carregar, carregarEscolas])
  useEffect(() => { if (showCreate) setTimeout(() => nomeInputRef.current?.focus(), 0) }, [showCreate])
  useEffect(() => { if (editingId) setTimeout(() => editNomeInputRef.current?.focus(), 0) }, [editingId])

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-medium">Centro de Midia</h2>
          <div className="flex items-center gap-2">
            {loading && <span className="text-sm text-gray-500">Carregando...</span>}
            {podeCriarOuEditar && !showCreate ? (
              <button type="button" className="rounded bg-green-600 px-3 py-1.5 text-white hover:bg-green-700 flex items-center gap-1" onClick={() => setShowCreate(true)}>
                <Plus size={16} aria-hidden />
                <span>Criar item</span>
              </button>
            ) : null}
          </div>
        </div>
        {error && <div className="mb-3 rounded bg-red-50 p-2 text-sm text-red-700">{error}</div>}
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <div>
            <label htmlFor="filterText" className="mb-1 block text-sm font-medium">Filtrar por nome</label>
            <input id="filterText" ref={buscarInputRef} className="w-full rounded border px-3 py-2" value={filterText} onChange={(e) => { setFilterText(e.target.value); setCurrentPage(1) }} />
          </div>
          <div>
            <label htmlFor="filterStatus" className="mb-1 block text-sm font-medium">Status</label>
            <select id="filterStatus" className="w-full rounded border px-3 py-2" value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1) }}>
              {(['ALL', ...STATUS] as string[]).map(s => <option key={s} value={s}>{s === 'ALL' ? 'Todos' : s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pageSize" className="mb-1 block text-sm font-medium">Itens por página</label>
            <select id="pageSize" className="w-full rounded border px-3 py-2" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1) }}>
              {[5,10,20,50].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full border text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="border px-3 py-2 text-center">Nome</th>
                <th className="border px-3 py-2 text-center">Tipo</th>
                <th className="border px-3 py-2 text-center">Status</th>
                <th className="border px-3 py-2 text-center">Escola</th>
                <th className="border px-3 py-2 text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {pagina.map((i) => (
                <tr key={i.id}>
                  <td className="border px-3 py-2 text-center">{i.nome || '-'}</td>
                  <td className="border px-3 py-2 text-center">{i.tipo || '-'}</td>
                  <td className="border px-3 py-2 text-center">{i.status || '-'}</td>
                  <td className="border px-3 py-2 text-center">{i.escola?.nome || '-'}</td>
                  <td className="border px-3 py-2 text-center">
                    <div className="flex justify-center gap-2">
                      <button type="button" className="rounded bg-blue-600 px-2 py-1 text-white hover:bg-blue-700 flex items-center gap-1" onClick={() => setSelectedItem(i)} aria-label={`Visualizar cartão de identificação do item ${i.nome || 'de mídia'}`}>
                        <Barcode size={16} aria-hidden />
                        <span>Identificação</span>
                      </button>
                      {podeCriarOuEditar && (
                        <button type="button" className="rounded bg-yellow-600 px-2 py-1 text-white hover:bg-yellow-700 flex items-center gap-1" onClick={() => startEdit(i)} aria-label={`Editar dados do item ${i.nome || 'de mídia'}`}>
                          <Pencil size={16} aria-hidden />
                          <span>Editar</span>
                        </button>
                      )}
                      {podeExcluir && (
                        <button type="button" className="rounded bg-red-600 px-2 py-1 text-white hover:bg-red-700 flex items-center gap-1" onClick={() => confirmarExclusaoItem(i.id)} aria-label={`Excluir o item ${i.nome || 'de mídia'}`}>
                          <Trash2 size={16} aria-hidden />
                          <span>Excluir</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtrada.length === 0 && !loading && (
                <tr>
                  <td className="border px-3 py-4 text-center" colSpan={5}>Nenhum item encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <div className="text-sm text-gray-600">Página {current} de {totalPages}</div>
          <Pagination current={current} totalPages={totalPages} onChange={setCurrentPage} windowSize={5} />
        </div>
      </section>

      {podeCriarOuEditar && showCreate && (
      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-medium">Criar Item</h2>
        <form onSubmit={criarItem} className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="nome" className="mb-1 block text-sm font-medium">Nome</label>
            <input id="nome" ref={nomeInputRef} className="w-full rounded border px-3 py-2" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div>
            <label htmlFor="escolaId" className="mb-1 block text-sm font-medium">Escola</label>
            <select id="escolaId" className="w-full rounded border px-3 py-2" value={escolaId} onChange={(e) => setEscolaId(e.target.value)}>
              <option value="">Selecione...</option>
              {escolas.map((esc) => (
                <option key={esc.id} value={esc.id}>{esc.nome}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tipo" className="mb-1 block text-sm font-medium">Tipo</label>
            <select id="tipo" className="w-full rounded border px-3 py-2" value={tipo} onChange={(e) => setTipo(e.target.value as typeof TIPOS[number])}>
              {TIPOS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="modelo" className="mb-1 block text-sm font-medium">Modelo</label>
            <input id="modelo" className="w-full rounded border px-3 py-2" value={modelo} onChange={(e) => setModelo(e.target.value.toUpperCase())} />
          </div>
          <div>
            <label htmlFor="serial" className="mb-1 block text-sm font-medium">Número de Série</label>
            <input id="serial" className="w-full rounded border px-3 py-2" value={serial} onChange={(e) => setSerial(e.target.value.toUpperCase())} />
          </div>
          <div>
            <label htmlFor="status" className="mb-1 block text-sm font-medium">Status</label>
            <select id="status" className="w-full rounded border px-3 py-2" value={statusSel} onChange={(e) => setStatusSel(e.target.value as typeof STATUS[number])}>
              {STATUS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="md:col-span-2 lg:col-span-3 flex flex-col sm:flex-row gap-2">
            <button type="submit" className="w-full sm:w-auto rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 flex items-center gap-2">
              <Save size={16} aria-hidden />
              <span>Salvar</span>
            </button>
            <button type="button" onClick={carregar} className="w-full sm:w-auto rounded bg-gray-600 px-4 py-2 text-white hover:bg-gray-700 flex items-center gap-2">
              <RotateCcw size={16} aria-hidden />
              <span>Recarregar</span>
            </button>
            <button type="button" onClick={() => { setShowCreate(false); setTimeout(() => buscarInputRef.current?.focus(), 0) }} className="w-full sm:w-auto rounded border px-4 py-2 hover:bg-gray-50">
              Cancelar
            </button>
          </div>
        </form>
      </section>
      )}

      {podeCriarOuEditar && editingId && (
        <section className="rounded-lg border bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-lg font-medium">Editar Item</h2>
          <form onSubmit={salvarEdicao} className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="editNome" className="mb-1 block text-sm font-medium">Nome</label>
              <input id="editNome" ref={editNomeInputRef} className="w-full rounded border px-3 py-2" value={editNome} onChange={(e) => setEditNome(e.target.value)} />
            </div>
            <div>
              <label htmlFor="editEscolaId" className="mb-1 block text-sm font-medium">Escola</label>
              <select id="editEscolaId" className="w-full rounded border px-3 py-2" value={editEscolaId} onChange={(e) => setEditEscolaId(e.target.value)}>
                <option value="">Selecione...</option>
                {escolas.map((esc) => (
                  <option key={esc.id} value={esc.id}>{esc.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="editTipo" className="mb-1 block text-sm font-medium">Tipo</label>
              <select id="editTipo" className="w-full rounded border px-3 py-2" value={editTipo} onChange={(e) => setEditTipo(e.target.value as typeof TIPOS[number])}>
                {TIPOS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="editModelo" className="mb-1 block text-sm font-medium">Modelo</label>
              <input id="editModelo" className="w-full rounded border px-3 py-2" value={editModelo} onChange={(e) => setEditModelo(e.target.value.toUpperCase())} />
            </div>
            <div>
              <label htmlFor="editSerial" className="mb-1 block text-sm font-medium">Número de Série</label>
              <input id="editSerial" className="w-full rounded border px-3 py-2" value={editSerial} onChange={(e) => setEditSerial(e.target.value.toUpperCase())} />
            </div>
            <div>
              <label htmlFor="editStatus" className="mb-1 block text-sm font-medium">Status</label>
              <select id="editStatus" className="w-full rounded border px-3 py-2" value={editStatus} onChange={(e) => setEditStatus(e.target.value as typeof STATUS[number])}>
                {STATUS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="md:col-span-2 lg:col-span-3 flex flex-col sm:flex-row gap-2">
              <button type="submit" className="w-full sm:w-auto rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 flex items-center gap-2">
                <Save size={16} />
                <span>Salvar alterações</span>
              </button>
              <button type="button" onClick={() => { cancelEdit(); setTimeout(() => buscarInputRef.current?.focus(), 0) }} className="w-full sm:w-auto rounded bg-gray-600 px-4 py-2 text-white hover:bg-gray-700">Cancelar</button>
            </div>
          </form>
        </section>
      )}
      {selectedItem && (
        <CentroMidiaIdCard
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
        />
      )}

      {excluindoId && (
        <ConfirmDeleteDialog
          open
          itemName={excluindoNome}
          itemType="item de mídia"
          onConfirm={() => executarExclusaoItem(excluindoId!)}
          onCancel={() => {
            setExcluindoId(null)
            setExcluindoNome('')
          }}
        />
      )}

    </div>
  )
}
