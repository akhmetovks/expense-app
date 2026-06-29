import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from './supabaseClient'

const DEFAULT_COLORS = ['#D4925A', '#7FA88C', '#9B8AD4', '#5AA8B5', '#B5A05A', '#A0A0A0', '#8B92A0']

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
function firstOfMonthStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
function daysAgoStr(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}
function fmt(n) {
  return Math.round(n).toLocaleString('ru-RU') + ' \u20B8'
}

export default function ExpenseTracker({ user }) {
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [incomeRows, setIncomeRows] = useState([])
  const [loading, setLoading] = useState(true)

  const [range, setRange] = useState({ from: firstOfMonthStr(), to: todayStr() })
  const [activePreset, setActivePreset] = useState('month')

  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [txDate, setTxDate] = useState(todayStr())

  const [modalOpen, setModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [newCatColor, setNewCatColor] = useState('#D4925A')

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [catsRes, txRes, incRes] = await Promise.all([
      supabase.from('categories').select('*').order('created_at', { ascending: true }),
      supabase.from('transactions').select('*').order('date', { ascending: false }),
      supabase.from('income_periods').select('*'),
    ])

    let cats = catsRes.data || []
    if (cats.length === 0) {
      const defaults = [
        { name: 'Еда', color: '#D4925A' },
        { name: 'Коммуналка', color: '#7FA88C' },
        { name: 'Ребёнок', color: '#9B8AD4' },
        { name: 'Здоровье', color: '#5AA8B5' },
        { name: 'Транспорт', color: '#B5A05A' },
        { name: 'Бытовое', color: '#A0A0A0' },
        { name: 'Другое', color: '#8B92A0' },
      ]
      const { data: inserted } = await supabase
        .from('categories')
        .insert(defaults.map((d) => ({ ...d, user_id: user.id })))
        .select()
      cats = inserted || []
    }

    setCategories(cats)
    setTransactions(txRes.data || [])
    setIncomeRows(incRes.data || [])
    if (cats.length > 0) setCategoryId(cats[0].id)
    setLoading(false)
  }, [user.id])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  function setPreset(preset) {
    setActivePreset(preset)
    if (preset === 'month') setRange({ from: firstOfMonthStr(), to: todayStr() })
    else if (preset === 'last30') setRange({ from: daysAgoStr(29), to: todayStr() })
    else if (preset === 'all') {
      const earliest = transactions.length
        ? transactions.reduce((min, t) => (t.date < min ? t.date : min), transactions[0].date)
        : todayStr()
      setRange({ from: earliest, to: todayStr() })
    }
  }

  function rangeKey(r = range) {
    return `${r.from}_${r.to}`
  }

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => t.date >= range.from && t.date <= range.to)
  }, [transactions, range])

  const income = useMemo(() => {
    const row = incomeRows.find((r) => r.range_key === rangeKey())
    return row ? row.amount : 0
  }, [incomeRows, range])

  const spent = useMemo(() => filteredTx.reduce((s, t) => s + Number(t.amount), 0), [filteredTx])
  const left = income - spent
  const pct = income > 0 ? Math.min(100, (spent / income) * 100) : 0

  const byCategory = useMemo(() => {
    const map = {}
    categories.forEach((c) => (map[c.id] = 0))
    filteredTx.forEach((t) => {
      map[t.category_id] = (map[t.category_id] || 0) + Number(t.amount)
    })
    return map
  }, [filteredTx, categories])

  async function handleAddTransaction(e) {
    e.preventDefault()
    const amt = parseFloat(amount)
    if (!amt || amt <= 0 || !categoryId) return

    const cat = categories.find((c) => c.id === categoryId)
    const newTx = {
      user_id: user.id,
      date: txDate,
      note: note.trim() || cat?.name || 'Трата',
      amount: amt,
      category_id: categoryId,
    }

    const { data, error } = await supabase.from('transactions').insert(newTx).select().single()
    if (!error && data) {
      setTransactions((prev) => [data, ...prev].sort((a, b) => b.date.localeCompare(a.date)))
      setNote('')
      setAmount('')
      setTxDate(todayStr())
    }
  }

  async function handleDeleteTransaction(id) {
    await supabase.from('transactions').delete().eq('id', id)
    setTransactions((prev) => prev.filter((t) => t.id !== id))
  }

  async function handleClearPeriod() {
    if (filteredTx.length === 0) return
    if (!confirm(`Удалить ${filteredTx.length} записей за выбранный период? Это нельзя отменить.`)) return
    const ids = filteredTx.map((t) => t.id)
    await supabase.from('transactions').delete().in('id', ids)
    setTransactions((prev) => prev.filter((t) => !ids.includes(t.id)))
  }

  async function handleSetIncome() {
    const val = prompt('Укажите доход за выбранный период (\u20B8):', income || '1185000')
    if (val === null) return
    const num = parseFloat(val.replace(/\s/g, ''))
    if (isNaN(num) || num < 0) return

    const key = rangeKey()
    const existing = incomeRows.find((r) => r.range_key === key)

    if (existing) {
      await supabase.from('income_periods').update({ amount: num }).eq('id', existing.id)
      setIncomeRows((prev) => prev.map((r) => (r.id === existing.id ? { ...r, amount: num } : r)))
    } else {
      const { data } = await supabase
        .from('income_periods')
        .insert({ user_id: user.id, range_key: key, range_from: range.from, range_to: range.to, amount: num })
        .select()
        .single()
      if (data) setIncomeRows((prev) => [...prev, data])
    }
  }

  async function handleAddCategory() {
    const name = newCatName.trim()
    if (!name) return
    const { data, error } = await supabase
      .from('categories')
      .insert({ user_id: user.id, name, color: newCatColor })
      .select()
      .single()
    if (!error && data) {
      setCategories((prev) => [...prev, data])
      setNewCatName('')
    }
  }

  async function handleDeleteCategory(id) {
    if (categories.length <= 1) {
      alert('Должна остаться хотя бы одна категория.')
      return
    }
    const usedCount = transactions.filter((t) => t.category_id === id).length
    let fallbackId = null

    if (usedCount > 0) {
      if (!confirm(`Категория используется в ${usedCount} записях. Перенести их в другую категорию?`)) return
      fallbackId = categories.find((c) => c.id !== id)?.id
      if (fallbackId) {
        await supabase.from('transactions').update({ category_id: fallbackId }).eq('category_id', id)
        setTransactions((prev) =>
          prev.map((t) => (t.category_id === id ? { ...t, category_id: fallbackId } : t))
        )
      }
    }

    await supabase.from('categories').delete().eq('id', id)
    setCategories((prev) => prev.filter((c) => c.id !== id))
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  if (loading) {
    return <div className="loading-screen">Загрузка...</div>
  }

  const maxCat = Math.max(1, ...Object.values(byCategory))
  const activeCats = categories
    .filter((c) => byCategory[c.id] > 0)
    .sort((a, b) => byCategory[b.id] - byCategory[a.id])

  return (
    <div className="wrap">
      <header>
        <h1>Учёт расходов</h1>
        <button className="signout-btn" onClick={handleSignOut}>
          Выйти ({user.email})
        </button>
      </header>

      <div className="period-bar">
        <div className="period-presets">
          <button
            className={'preset-btn' + (activePreset === 'month' ? ' active' : '')}
            onClick={() => setPreset('month')}
          >
            Этот месяц
          </button>
          <button
            className={'preset-btn' + (activePreset === 'last30' ? ' active' : '')}
            onClick={() => setPreset('last30')}
          >
            30 дней
          </button>
          <button
            className={'preset-btn' + (activePreset === 'all' ? ' active' : '')}
            onClick={() => setPreset('all')}
          >
            Всё время
          </button>
        </div>
        <div className="period-custom">
          <input
            type="date"
            value={range.from}
            onChange={(e) => {
              setActivePreset(null)
              setRange((r) => ({ ...r, from: e.target.value }))
            }}
          />
          <span>—</span>
          <input
            type="date"
            value={range.to}
            onChange={(e) => {
              setActivePreset(null)
              setRange((r) => ({ ...r, to: e.target.value }))
            }}
          />
        </div>
      </div>

      <div className="summary">
        <div className="card income" onClick={handleSetIncome}>
          <div className="label">Доход за период</div>
          <div className="value">{fmt(income)}</div>
        </div>
        <div className="card spent">
          <div className="label">Потрачено</div>
          <div className="value">{fmt(spent)}</div>
        </div>
        <div className="card left">
          <div className="label">Остаток</div>
          <div className={'value ' + (left >= 0 ? 'ok' : 'warn')}>{fmt(left)}</div>
        </div>
      </div>

      <div className="progress-section">
        <div className="progress-top">
          <span>{pct.toFixed(0)}%</span>
          <span>от дохода потрачено</span>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{
              width: pct + '%',
              background: pct < 70 ? 'var(--good)' : pct < 95 ? 'var(--accent)' : 'var(--warn)',
            }}
          />
        </div>
      </div>

      <form className="add-form" onSubmit={handleAddTransaction}>
        <div className="row">
          <input
            type="text"
            placeholder="На что потратили?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <input
            type="number"
            placeholder="Сумма \u20B8"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={txDate}
            max={todayStr()}
            onChange={(e) => setTxDate(e.target.value)}
          />
          <button type="submit">Добавить</button>
        </div>
      </form>

      <div className="categories">
        <div className="cat-header-row">
          <div className="section-title" style={{ paddingBottom: 0 }}>
            По категориям
          </div>
          <button className="ghost" onClick={() => setModalOpen(true)} style={{ marginTop: 14 }}>
            Управлять категориями
          </button>
        </div>
        <div>
          {activeCats.length === 0 ? (
            <div className="empty-state">Нет трат за выбранный период.</div>
          ) : (
            activeCats.map((c) => {
              const val = byCategory[c.id]
              const w = (val / maxCat) * 100
              return (
                <div className="cat-row" key={c.id}>
                  <div className="cat-dot" style={{ background: c.color }} />
                  <div className="cat-name">{c.name}</div>
                  <div className="cat-bar-wrap">
                    <div className="cat-bar" style={{ width: w + '%', background: c.color }} />
                  </div>
                  <div className="cat-amount">{fmt(val)}</div>
                </div>
              )
            })
          )}
        </div>
      </div>

      <div className="tx-list">
        <div className="tx-header-row">
          <div className="section-title" style={{ padding: 0 }}>
            История трат
          </div>
          <button className="ghost danger" onClick={handleClearPeriod}>
            Удалить за период
          </button>
        </div>
        <div>
          {filteredTx.length === 0 ? (
            <div className="empty-state">Записей за этот период нет</div>
          ) : (
            filteredTx
              .slice()
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((t) => {
                const cat = categories.find((c) => c.id === t.category_id) || {
                  name: 'Другое',
                  color: '#8B92A0',
                }
                const d = new Date(t.date)
                const dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
                return (
                  <div className="tx-item" key={t.id}>
                    <div className="tx-date">{dateStr}</div>
                    <div className="tx-cat-dot" style={{ background: cat.color }} />
                    <div className="tx-note">{t.note}</div>
                    <div className="tx-cat-name">{cat.name}</div>
                    <div className="tx-amount">{fmt(t.amount)}</div>
                    <button
                      className="tx-del"
                      onClick={() => handleDeleteTransaction(t.id)}
                      title="Удалить"
                    >
                      \u2715
                    </button>
                  </div>
                )
              })
          )}
        </div>
      </div>

      {modalOpen && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target.classList.contains('modal-overlay')) setModalOpen(false)
          }}
        >
          <div className="modal">
            <h2>Категории</h2>
            <div>
              {categories.map((c) => (
                <div className="cat-manage-row" key={c.id}>
                  <div className="cat-dot" style={{ background: c.color }} />
                  <div className="cat-name" style={{ flex: 1 }}>
                    {c.name}
                  </div>
                  <button
                    className="tx-del"
                    onClick={() => handleDeleteCategory(c.id)}
                    title="Удалить"
                  >
                    \u2715
                  </button>
                </div>
              ))}
            </div>
            <div className="cat-new-row">
              <input
                type="text"
                placeholder="Новая категория"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === 'Enter') handleAddCategory()
                }}
              />
              <input
                type="color"
                className="color-swatch"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
              />
              <button onClick={handleAddCategory}>+</button>
            </div>
            <div className="modal-close-row">
              <button className="ghost" onClick={() => setModalOpen(false)}>
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
