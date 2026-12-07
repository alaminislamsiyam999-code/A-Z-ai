import { useEffect, useRef, useState } from 'react'
import './index.css'

const tools = [
  { icon: '💬', name: 'AI Chat', desc: 'Chat with intelligent AI models', color: 'purple' },
  { icon: '💻', name: 'AI Coding', desc: 'Build apps and generate code', color: 'blue' },
  { icon: '🎨', name: 'AI Image', desc: 'Create images from your ideas', color: 'pink' },
  { icon: '🎬', name: 'AI Video', desc: 'Create video scripts and concepts', color: 'orange' },
  { icon: '✍️', name: 'AI Writing', desc: 'Write stories, blogs and posts', color: 'green' },
  { icon: '🧠', name: 'AI Assistant', desc: 'Your smart everyday assistant', color: 'cyan' },
]

const statusInfo = {
  ready: { label: 'Ready', color: '#34d399' },
  available: { label: 'Available', color: '#34d399' },
  exhausted: { label: 'Quota exhausted', color: '#fbbf24' },
  needsKey: { label: 'API key required', color: '#fb7185' },
  unknown: { label: 'Unknown', color: '#9ca3af' },
}

function App() {
  const [active, setActive] = useState('Home')
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [chatSessions, setChatSessions] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('atoz-chat-sessions') || 'null')
      if (Array.isArray(saved) && saved.length) return saved
      const legacy = JSON.parse(localStorage.getItem('atoz-chat-history') || '[]')
      if (Array.isArray(legacy) && legacy.length) {
        return [{ id: 'legacy-' + Date.now(), title: 'Previous Chat', mode: 'AI Chat', messages: legacy, updatedAt: Date.now() }]
      }
    } catch {}
    return [{ id: 'chat-' + Date.now(), title: 'New Chat', mode: 'AI Chat', messages: [], updatedAt: Date.now() }]
  })
  const [activeChatId, setActiveChatId] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('atoz-chat-sessions') || 'null')
      if (Array.isArray(saved) && saved.length) return saved[0].id
      const legacy = JSON.parse(localStorage.getItem('atoz-chat-history') || '[]')
      if (Array.isArray(legacy) && legacy.length) return 'legacy-' + Date.now()
    } catch {}
    return ''
  })
  const [messages, setMessages] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('atoz-chat-sessions') || 'null')
      if (Array.isArray(saved) && saved.length) return saved[0].messages || []
      const legacy = JSON.parse(localStorage.getItem('atoz-chat-history') || '[]')
      return Array.isArray(legacy) ? legacy : []
    } catch {
      return []
    }
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [models, setModels] = useState([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState('')
  const [selectedModel, setSelectedModel] = useState('auto')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [usageCount, setUsageCount] = useState(() => {
    try {
      return Number(localStorage.getItem('atoz-usage-count') || 0)
    } catch {
      return 0
    }
  })

  const [user, setUser] = useState(null)
  const [authMode, setAuthMode] = useState('login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [usage, setUsage] = useState(null)
  const [chatSyncReady, setChatSyncReady] = useState(false)
  const chatSessionsRef = useRef(chatSessions)
  chatSessionsRef.current = chatSessions

  async function loadUsage() {
    try {
      const response = await fetch('/api/usage', { credentials: 'same-origin' })
      const data = await response.json()
      if (response.status === 401) {
        setUser(null)
        setUsage(null)
        return
      }
      if (!response.ok) throw new Error(data.error || 'Could not load usage')
      setUsage(data)
    } catch (err) {
      console.error('Usage loading error:', err.message)
    }
  }


  useEffect(() => {
    if (!user) {
      setChatSyncReady(false)
      return
    }

    let cancelled = false
    setChatSyncReady(false)

    async function loadCloudChats() {
      try {
        const response = await fetch('/api/chats', {
          credentials: 'same-origin'
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load chats')
        if (cancelled) return

        const cloudChats = (data.chats || []).map(chat => ({
          id: chat.id,
          title: chat.title || 'New Chat',
          mode: chat.mode || 'AI Chat',
          messages: Array.isArray(chat.messages) ? chat.messages : [],
          createdAt: chat.created_at,
          updatedAt: chat.updated_at
        }))

        const owner = localStorage.getItem('atoz-chat-owner')
        const savedForUser = JSON.parse(
          localStorage.getItem('atoz-chat-sessions-' + user.id) || 'null'
        )
        const localChats = owner && owner !== user.id
          ? (Array.isArray(savedForUser) ? savedForUser : [])
          : chatSessionsRef.current

        const cloudIds = new Set(cloudChats.map(chat => chat.id))
        const localOnly = localChats.filter(chat => !cloudIds.has(chat.id))

        for (const chat of localOnly) {
          const saveResponse = await fetch(
            '/api/chats/' + encodeURIComponent(chat.id),
            {
              method: 'PUT',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(chat)
            }
          )
          if (!saveResponse.ok) {
            throw new Error('Could not migrate previous chat history')
          }
        }

        if (cancelled) return

        const merged = [...cloudChats, ...localOnly]
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))

        chatSessionsRef.current = merged
        setChatSessions(merged)

        localStorage.setItem('atoz-chat-owner', user.id)
        localStorage.setItem('atoz-chat-sessions-' + user.id, JSON.stringify(merged))
        localStorage.setItem('atoz-chat-sessions', JSON.stringify(merged))

        const selected = merged.find(chat => chat.id === activeChatId) || merged[0]
        if (selected) {
          setActiveChatId(selected.id)
          setMessages(selected.messages || [])
          setActive(selected.mode || 'AI Chat')
        } else {
          setMessages([])
        }
      } catch (err) {
        console.error('Cloud chat sync error:', err.message)
        if (!cancelled) setError('Chat sync: ' + err.message)
      } finally {
        if (!cancelled) setChatSyncReady(true)
      }
    }

    loadCloudChats()
    return () => { cancelled = true }
  }, [user])

  useEffect(() => {
    if (!user || !chatSyncReady || !activeChatId) return

    const current = chatSessionsRef.current
    const existing = current.find(chat => chat.id === activeChatId)
    if (!existing) return

    const firstUserMessage = messages.find(
      msg => msg.role === 'user'
    )?.content || ''

    const safeMode = [
      'AI Chat', 'AI Coding', 'AI Writing', 'AI Assistant'
    ].includes(active) ? active : (existing.mode || 'AI Chat')

    const updatedChat = {
      ...existing,
      messages,
      mode: safeMode,
      title: existing.title === 'New Chat' && firstUserMessage
        ? firstUserMessage.slice(0, 35) +
          (firstUserMessage.length > 35 ? '…' : '')
        : existing.title,
      updatedAt: Date.now()
    }

    const updatedSessions = current.map(chat =>
      chat.id === activeChatId ? updatedChat : chat
    )

    chatSessionsRef.current = updatedSessions
    setChatSessions(updatedSessions)

    try {
      localStorage.setItem('atoz-chat-sessions', JSON.stringify(updatedSessions))
      localStorage.setItem(
        'atoz-chat-sessions-' + user.id,
        JSON.stringify(updatedSessions)
      )
    } catch (err) {
      console.warn('Local chat cache error:', err.message)
    }

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/chats/' + encodeURIComponent(updatedChat.id),
          {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedChat)
          }
        )
        if (!response.ok) {
          const details = await response.text()
          throw new Error(`HTTP ${response.status}: ${details}`)
        }
      } catch (err) {
        console.error('Cloud chat save error:', err.message)
        setError('Chat save: ' + err.message)
      }
    }, 500)

    return () => clearTimeout(timer)
  }, [messages, activeChatId, active, user, chatSyncReady])

  function createNewChat() {
    const chat = {
      id: 'chat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      title: 'New Chat',
      mode: 'AI Chat',
      messages: [],
      updatedAt: Date.now()
    }
    setChatSessions(prev => [chat, ...prev])
    setActiveChatId(chat.id)
    setMessages([])
    setActive('AI Chat')
    setError('')
  }

  function openChat(session) {
    setActiveChatId(session.id)
    setMessages(session.messages || [])
    setActive(session.mode || 'AI Chat')
    setError('')
  }

  function deleteCurrentChat() {
    if (user && activeChatId) {
      fetch('/api/chats/' + encodeURIComponent(activeChatId), {
        method: 'DELETE',
        credentials: 'same-origin'
      }).catch(err => console.error('Cloud delete error:', err.message))
    }
    const remaining = chatSessions.filter(session => session.id !== activeChatId)
    if (remaining.length) {
      setChatSessions(remaining)
      setActiveChatId(remaining[0].id)
      setMessages(remaining[0].messages || [])
      setActive(remaining[0].mode || 'AI Chat')
      try {
        localStorage.setItem('atoz-chat-sessions', JSON.stringify(remaining))
      } catch {}
    } else {
      createNewChat()
    }
    setError('')
  }

  async function deleteChatById(chatId) {
    try {
      if (user) {
        const response = await fetch(
          '/api/chats/' + encodeURIComponent(chatId),
          { method: 'DELETE', credentials: 'same-origin' }
        )
        if (!response.ok) throw new Error('Could not delete cloud chat')
      }

      const remaining = chatSessionsRef.current.filter(
        chat => chat.id !== chatId
      )
      chatSessionsRef.current = remaining
      setChatSessions(remaining)
      localStorage.setItem('atoz-chat-sessions', JSON.stringify(remaining))
      if (user) {
        localStorage.setItem(
          'atoz-chat-sessions-' + user.id,
          JSON.stringify(remaining)
        )
      }
    } catch (err) {
      setError(err.message || 'Could not delete chat')
    }
  }

  async function submitAuth(e) {
    e.preventDefault()
    if (authBusy) return
    setAuthBusy(true)
    setAuthError('')
    try {
      const endpoint = authMode === 'register'
        ? '/api/auth/register'
        : '/api/auth/login'
      const body = authMode === 'register'
        ? { name: authName, email: authEmail, password: authPassword }
        : { email: authEmail, password: authPassword }

      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Authentication failed')

      setUser(data.user)
      setAuthPassword('')
      setAuthError('')
      await loadUsage()
    } catch (err) {
      setAuthError(err.message || 'Could not connect to server')
    } finally {
      setAuthBusy(false)
    }
  }

  async function logout() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      })
    } catch (err) {
      console.error('Logout error:', err.message)
    }
    setUser(null)
    setUsage(null)
    setChatSyncReady(false)
    setMessages([])
    setAuthMode('login')
    setAuthError('')
    setActive('Home')
  }

  async function loadModels() {
    setModelsLoading(true)
    setModelsError('')
    try {
      const response = await fetch('/api/models')
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load models')
      setModels(data.models || [])
    } catch (err) {
      setModelsError(err.message || 'Could not connect to model server')
    } finally {
      setModelsLoading(false)
    }
  }

  useEffect(() => {
    loadModels()
  }, [])

  useEffect(() => {
    let activeEffect = true
    async function checkSession() {
      try {
        const response = await fetch('/api/auth/me', {
          credentials: 'same-origin'
        })
        const data = await response.json()
        if (!activeEffect) return
        setUser(data.user || null)
        if (data.user) await loadUsage()
      } catch (err) {
        if (activeEffect) setAuthError('Could not verify your login session.')
      } finally {
        if (activeEffect) setAuthLoading(false)
      }
    }
    checkSession()
    return () => { activeEffect = false }
  }, [])

  const usable = model =>
    model.available && ['ready', 'available'].includes(model.status)

  const selected = models.find(model => model.id === selectedModel)

  async function sendMessage() {
    const message = prompt.trim()
    if (!user) {
      setError('Please log in before sending a message.')
      return
    }
    if (!message || loading) return

    const workspace = ['AI Coding', 'AI Writing', 'AI Assistant'].includes(active) ? active : 'AI Chat'
    const mode = ({ 'AI Chat': 'chat', 'AI Coding': 'coding', 'AI Writing': 'writing', 'AI Assistant': 'assistant' })[workspace]
    const history = messages.map(({ role, content }) => ({ role, content }))
    setMessages(prev => [...prev, { role: 'user', content: message }])
    setPrompt('')
    setLoading(true)
    setError('')
    setActive(workspace)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history, model: selectedModel, mode })
      })
      const data = await response.json()
      if (response.status === 401) {
        setUser(null)
        throw new Error('Your session expired. Please log in again.')
      }
      if (!response.ok) throw new Error(data.error || 'AI request failed')
      setMessages(prev => [...prev, { role: 'assistant', content: data.reply }])
      await loadUsage()
    } catch (err) {
      setError(err.message || 'Could not connect to AI')
    } finally {
      setLoading(false)
    }
  }

  const filteredModels = models.filter(model => {
    const matchesSearch =
      (model.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (model.id || '').toLowerCase().includes(search.toLowerCase())

    const matchesFilter =
      filter === 'all' ||
      (filter === 'ready' && usable(model)) ||
      (filter === 'exhausted' && model.status === 'exhausted') ||
      (filter === 'needsKey' && model.status === 'needsKey')

    return matchesSearch && matchesFilter
  })

  const counts = {
    all: models.length,
    ready: models.filter(usable).length,
    exhausted: models.filter(m => m.status === 'exhausted').length,
    needsKey: models.filter(m => m.status === 'needsKey').length
  }

  if (authLoading) {
    return (
      <div className="app" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '20px', background: '#0b1020', color: 'white' }}>
        <p style={{ color: '#c4b5fd' }}>✦ Checking your A to Z AI session...</p>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="app" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '20px', background: '#0b1020', color: 'white' }}>
        <form onSubmit={submitAuth} style={{ width: '100%', maxWidth: '410px', padding: '28px', boxSizing: 'border-box', background: '#111827', border: '1px solid #29334b', borderRadius: '18px' }}>
          <div style={{ textAlign: 'center', fontSize: '28px', marginBottom: '8px' }}>✦ A to Z <b style={{ color: '#a78bfa' }}>AI</b></div>
          <h2 style={{ textAlign: 'center', margin: '12px 0' }}>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p style={{ textAlign: 'center', color: '#9ca3af', marginBottom: '22px' }}>
            {authMode === 'login' ? 'Log in to continue to your AI workspace.' : 'Register to start using your personal AI workspace.'}
          </p>

          {authMode === 'register' && (
            <input value={authName} onChange={e => setAuthName(e.target.value)} required minLength={2} maxLength={60} placeholder="Your name"
              style={{ width: '100%', boxSizing: 'border-box', padding: '13px', marginBottom: '12px', borderRadius: '9px', border: '1px solid #374151', background: '#0b1020', color: 'white' }} />
          )}
          <input type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required maxLength={254} placeholder="Email address"
            style={{ width: '100%', boxSizing: 'border-box', padding: '13px', marginBottom: '12px', borderRadius: '9px', border: '1px solid #374151', background: '#0b1020', color: 'white' }} />
          <input type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength={8} maxLength={128} placeholder="Password (at least 8 characters)"
            style={{ width: '100%', boxSizing: 'border-box', padding: '13px', marginBottom: '14px', borderRadius: '9px', border: '1px solid #374151', background: '#0b1020', color: 'white' }} />

          {authError && <p role="alert" style={{ color: '#fb7185', marginBottom: '12px' }}>{authError}</p>}
          <button type="submit" disabled={authBusy} style={{ width: '100%', padding: '13px', border: 0, borderRadius: '9px', background: '#7045df', color: 'white', fontWeight: 'bold', opacity: authBusy ? .6 : 1 }}>
            {authBusy ? 'Please wait...' : authMode === 'login' ? 'Log In' : 'Create Account'}
          </button>
          <p style={{ textAlign: 'center', color: '#9ca3af', marginTop: '18px' }}>
            {authMode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button type="button" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError('') }}
              style={{ border: 0, background: 'transparent', color: '#c4b5fd', cursor: 'pointer' }}>
              {authMode === 'login' ? 'Register' : 'Log in'}
            </button>
          </p>
          <small style={{ display: 'block', textAlign: 'center', color: '#6b7280' }}>Free account · Daily usage limit applies</small>
        </form>
      </div>
    )
  }

  return (
    <div className="app">
      <aside className={menuOpen ? 'sidebar mobile-open' : 'sidebar'}>
        <div className="brand"><span className="brand-icon">✦</span> A to Z <b>AI</b></div>
        <p className="side-label">WORKSPACE</p>

        {['Home', 'AI Chat', 'AI Models', 'AI Coding', 'AI Image', 'AI Video', 'AI Writing', 'AI Assistant'].map(item => (
          <button key={item} className={active === item ? 'nav active' : 'nav'}
            onClick={() => { setActive(item); setMenuOpen(false) }}>
            <span>{({ Home: '⌂', 'AI Chat': '◈', 'AI Models': '◎', 'AI Coding': '⌘', 'AI Image': '▧', 'AI Video': '▷', 'AI Writing': '✎', 'AI Assistant': '✦' })[item]}</span>
            {item}
          </button>
        ))}

        <div className="sidebar-history">
          <div className="sidebar-history-heading">
            <span>RECENT CHATS</span>
            <button onClick={createNewChat} title="New chat">＋</button>
          </div>
          {chatSessions.slice().sort((a, b) => b.updatedAt - a.updatedAt).map(session => (
            <div key={session.id} className="sidebar-chat-row">
              <button
                className={session.id === activeChatId ? 'sidebar-chat-item selected' : 'sidebar-chat-item'}
                onClick={() => { openChat(session); setMenuOpen(false) }}
              >
                <span>◈</span>
                <span className="sidebar-chat-title">{session.title || 'New Chat'}</span>
              </button>
              <button className="sidebar-chat-delete" title="Delete chat"
                onClick={() => {
                  if (session.id === activeChatId) deleteCurrentChat()
                  else deleteChatById(session.id)
                }}>×</button>
            </div>
          ))}
          {chatSessions.length === 0 && <small className="sidebar-empty">No conversations yet</small>}
        </div>

        <div className="sidebar-bottom">
          <div className="profile">
            <div className="avatar">A</div>
            <div><b>A to Z AI</b><small>Personal workspace</small></div>
          </div>
        </div>
      </aside>

      {menuOpen && <button className="menu-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <div className="mobile-header-left">
            <button className="menu-toggle" aria-label="Toggle menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
            <div className="mobile-brand">✦ A to Z AI</div>
          </div>
          <span className="online"><i /> AI SYSTEM READY</span>
          <div className="profile-menu-wrap">
            <button className="profile-btn" onClick={() => setProfileOpen(v => !v)} aria-expanded={profileOpen}>
              👤 {user?.name || 'Profile'} ▾
            </button>
            {profileOpen && (
              <div className="profile-dropdown">
                <div className="profile-dropdown-user">
                  <b>{user?.name || 'User'}</b>
                  <small>{user?.email || ''}</small>
                </div>
                <div className="profile-dropdown-usage">
                  Daily usage: {usage ? `${usage.used} / ${usage.dailyLimit}` : 'Loading...'}
                </div>
                <button onClick={() => { setProfileOpen(false); logout() }}>↪ Log out</button>
              </div>
            )}
          </div>
        </header>

        {['AI Chat', 'AI Coding', 'AI Writing', 'AI Assistant'].includes(active) ? (
          <section style={{ padding: '25px 18px', maxWidth: '850px', margin: 'auto', width: '100%' }}>
            <div className="eyebrow">✦ A TO Z AI ASSISTANT</div>
            <h1 style={{ fontSize: '30px', margin: '12px 0' }}>{active}</h1>
            <p style={{ color: '#9ca3af', marginBottom: '15px' }}>{active === 'AI Coding' ? 'Write, explain, debug and improve code.' : active === 'AI Writing' ? 'Create articles, blogs, emails and scripts.' : active === 'AI Assistant' ? 'Get help with learning, planning and everyday tasks.' : "Ask anything. Let's create something amazing."}</p>
            <p style={{ color: '#9ca3af', fontSize: '12px', marginBottom: '15px' }}>
              Daily usage: <b style={{ color: '#c4b5fd' }}>{usage ? `${usage.used} / ${usage.dailyLimit}` : 'Loading...'}</b>
              {usage && ` · ${usage.remaining} remaining`}
            </p>

            <div style={{ marginBottom: '15px' }}>
              <label style={{ display: 'block', color: '#a78bfa', marginBottom: '7px' }}>AI MODEL</label>
              <select value={selectedModel} onChange={e => setSelectedModel(e.target.value)}
                style={{ width: '100%', padding: '12px', borderRadius: '10px', background: '#111827', color: 'white', border: '1px solid #374151' }}>
                <option value="auto">✨ Auto — Automatically choose the best available model</option>
                {models.filter(usable).filter(m => m.id !== 'auto').map(model => (
                  <option key={model.id} value={model.id}>{model.name}</option>
                ))}
              </select>
              <small style={{ color: '#9ca3af' }}>
                {selectedModel === 'auto'
                  ? 'Automatic routing and fallback enabled'
                  : `Selected: ${selected?.name || selectedModel}`}
              </small>
            </div>

            <div style={{ height: '48vh', minHeight: '250px', overflowY: 'auto', padding: '12px', background: '#111827', border: '1px solid #29334b', borderRadius: '15px', marginBottom: '15px' }}>
              {messages.length === 0 && (
                <div style={{ textAlign: 'center', padding: '45px 10px', color: '#9ca3af' }}>
                  <div style={{ fontSize: '40px' }}>✦</div>
                  <h3 style={{ color: 'white' }}>How can I help you?</h3>
                  <p>Write your first message below.</p>
                </div>
              )}

              {messages.map((msg, index) => (
                <div key={index} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start', margin: '12px 0' }}>
                  <div style={{ maxWidth: '85%', padding: '12px 15px', borderRadius: '13px', background: msg.role === 'user' ? '#5638b8' : '#263249', color: 'white', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.6 }}>
                    <small style={{ display: 'block', opacity: .7, marginBottom: '5px' }}>{msg.role === 'user' ? 'You' : 'A to Z AI'}</small>
                    {msg.content}
                  </div>
                </div>
              ))}

              {loading && <p style={{ color: '#a78bfa' }}>✦ AI is thinking...</p>}
            </div>

            {error && <p style={{ color: '#fb7185', marginBottom: '12px' }}>Error: {error}</p>}

            <form onSubmit={e => { e.preventDefault(); sendMessage() }} style={{ display: 'flex', gap: '8px' }}>
              <input value={prompt} onChange={e => setPrompt(e.target.value)} placeholder={active === 'AI Coding' ? 'Describe the code or bug...' : active === 'AI Writing' ? 'What would you like to write?' : active === 'AI Assistant' ? 'What do you need help with?' : 'Message A to Z AI...'} disabled={loading}
                style={{ flex: 1, minWidth: 0, padding: '15px', borderRadius: '12px', border: '1px solid #374151', background: '#111827', color: 'white', outline: 'none' }} />
              <button type="submit" disabled={loading || !prompt.trim()}
                style={{ padding: '0 20px', border: 0, borderRadius: '12px', background: '#7045df', color: 'white', fontSize: '20px', opacity: loading || !prompt.trim() ? .5 : 1 }}>↑</button>
            </form>

          </section>
        ) : active === 'AI Models' ? (
          <section style={{ padding: '25px 18px', maxWidth: '1100px', margin: 'auto', width: '100%' }}>
            <div className="eyebrow">✦ MODEL LIBRARY</div>
            <h1 style={{ fontSize: '30px', margin: '12px 0' }}>AI Models</h1>
            <p style={{ color: '#9ca3af', marginBottom: '20px' }}>Explore models connected through FreeLLMAPI.</p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: '10px', marginBottom: '18px' }}>
              {[
                ['all', 'All Models'],
                ['ready', 'Ready'],
                ['exhausted', 'Exhausted'],
                ['needsKey', 'Needs Key']
              ].map(([key, label]) => (
                <button key={key} onClick={() => setFilter(key)}
                  style={{ padding: '13px 8px', borderRadius: '10px', border: filter === key ? '1px solid #a78bfa' : '1px solid #374151', background: filter === key ? '#302052' : '#111827', color: 'white', cursor: 'pointer' }}>
                  <b style={{ display: 'block', fontSize: '20px' }}>{counts[key]}</b>
                  <small>{label}</small>
                </button>
              ))}
            </div>

            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search model name or ID..."
              style={{ width: '100%', boxSizing: 'border-box', padding: '14px', borderRadius: '10px', border: '1px solid #374151', background: '#111827', color: 'white', marginBottom: '15px' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px', color: '#9ca3af' }}>
              <span>Showing {filteredModels.length} of {models.length} models</span>
              <button onClick={loadModels} disabled={modelsLoading}
                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #4b5563', background: '#1f2937', color: 'white' }}>
                {modelsLoading ? 'Loading...' : '↻ Refresh'}
              </button>
            </div>

            {modelsError && <p style={{ color: '#fb7185' }}>Error: {modelsError}</p>}
            {modelsLoading && models.length === 0 && <p style={{ color: '#a78bfa' }}>Loading models...</p>}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: '12px' }}>
              {filteredModels.map(model => {
                const canUse = usable(model)
                const info = statusInfo[model.status] || statusInfo.unknown
                return (
                  <div key={model.id} style={{ padding: '15px', borderRadius: '12px', background: '#111827', border: selectedModel === model.id ? '1px solid #a78bfa' : '1px solid #29334b' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <b style={{ color: 'white', lineHeight: 1.4 }}>{model.name}</b>
                      <span style={{ color: info.color, fontSize: '11px', whiteSpace: 'nowrap' }}>{info.label}</span>
                    </div>
                    <small style={{ display: 'block', color: '#9ca3af', margin: '8px 0 12px', overflowWrap: 'anywhere' }}>{model.id}</small>
                    <button disabled={!canUse} onClick={() => { setSelectedModel(model.id); setActive('AI Chat') }}
                      style={{ width: '100%', padding: '9px', borderRadius: '8px', border: 0, background: canUse ? '#7045df' : '#374151', color: 'white', opacity: canUse ? 1 : .6 }}>
                      {selectedModel === model.id ? '✓ Selected' : canUse ? 'Use this model' : 'Unavailable'}
                    </button>
                  </div>
                )
              })}
            </div>
            {!modelsLoading && filteredModels.length === 0 && <p style={{ color: '#9ca3af', textAlign: 'center', padding: '25px' }}>No matching models found.</p>}
          </section>
        ) : active === 'Home' ? (
          <>
            <section className="hero">
              <div className="eyebrow">✦ YOUR ALL-IN-ONE AI PLATFORM</div>
              <h1>Imagine more.<br /><span>Create without limits.</span></h1>
              <p>One platform. Endless possibilities. Meet your personal AI workspace.</p>
              <div className="hero-actions">
                <button className="primary" onClick={() => setActive('AI Chat')}>Start AI Chat <span>→</span></button>
                <button className="secondary" onClick={() => setActive('AI Models')}>Explore AI Models</button>
              </div>
              <div className="glow glow-one" />
              <div className="glow glow-two" />
            </section>

            <section className="section">
              <div className="section-heading"><div><span className="eyebrow">EXPLORE</span><h2>AI Workspace</h2></div><span className="section-note">YOUR CREATIVE TOOLKIT</span></div>
              <div className="tool-grid">
                {tools.map(tool => (
                  <button className="tool-card" key={tool.name} onClick={() => setActive(tool.name)}>
                    <div className={'tool-icon ' + tool.color}>{tool.icon}</div>
                    <h3>{tool.name}</h3>
                    <p>{tool.desc}</p>
                    <span className="arrow">↗</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="chat-box">
              <div><span className="eyebrow">AI QUICK PROMPT</span><h2>What can I help you create?</h2><p>Ask anything. Your ideas start here.</p></div>
              <div className="prompt-area">
                <input value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Write your idea here..." onKeyDown={e => e.key === 'Enter' && sendMessage()} />
                <button onClick={sendMessage}>↑</button>
              </div>
              <small>Powered by A to Z AI</small>
            </section>
            <footer>© 2026 A to Z AI · Your AI universe, all in one place.</footer>
          </>
        ) : (
          <section style={{ padding: '30px' }}>
            <h1>{active}</h1>
            <p style={{ color: '#9ca3af' }}>This workspace is coming soon.</p>
            <button className="primary" onClick={() => setActive('Home')}>← Back to Home</button>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
