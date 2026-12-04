import { useState } from 'react'
import './index.css'

const tools = [
  { icon: '💬', name: 'AI Chat', desc: 'Chat with intelligent AI models', color: 'purple' },
  { icon: '💻', name: 'AI Coding', desc: 'Build apps and generate code', color: 'blue' },
  { icon: '🎨', name: 'AI Image', desc: 'Create images from your ideas', color: 'pink' },
  { icon: '🎬', name: 'AI Video', desc: 'Create video scripts and concepts', color: 'orange' },
  { icon: '✍️', name: 'AI Writing', desc: 'Write stories, blogs and posts', color: 'green' },
  { icon: '🧠', name: 'AI Assistant', desc: 'Your smart everyday assistant', color: 'cyan' },
]

function App() {
  const [active, setActive] = useState('Home')
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function sendMessage() {
    const message = prompt.trim()
    if (!message || loading) return

    const history = messages.map(({ role, content }) => ({ role, content }))

    setMessages(prev => [...prev, { role: 'user', content: message }])
    setPrompt('')
    setLoading(true)
    setError('')
    setActive('AI Chat')

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'AI request failed')
      }

      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: data.reply }
      ])
    } catch (err) {
      setError(err.message || 'Could not connect to AI')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon">✦</span> A to Z <b>AI</b></div>
        <p className="side-label">WORKSPACE</p>

        {['Home', 'AI Chat', 'AI Models', 'AI Coding', 'AI Image', 'AI Video', 'AI Writing'].map(item => (
          <button key={item} className={active === item ? 'nav active' : 'nav'} onClick={() => setActive(item)}>
            <span>{({Home:'⌂','AI Chat':'◈','AI Models':'◎','AI Coding':'⌘','AI Image':'▧','AI Video':'▷','AI Writing':'✎'})[item]}</span>
            {item}
          </button>
        ))}

        <div className="sidebar-bottom">
          <div className="profile">
            <div className="avatar">A</div>
            <div><b>A to Z AI</b><small>Personal workspace</small></div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">✦ A to Z AI</div>
          <span className="online"><i/> AI SYSTEM READY</span>
          <button className="profile-btn">👤 Profile</button>
        </header>

        {active === 'AI Chat' ? (
          <section style={{padding:'25px 18px', maxWidth:'850px', margin:'auto', width:'100%'}}>
            <div className="eyebrow">✦ A TO Z AI ASSISTANT</div>
            <h1 style={{fontSize:'30px', margin:'12px 0'}}>AI Chat</h1>
            <p style={{color:'#9ca3af', marginBottom:'20px'}}>Ask anything. Let's create something amazing.</p>

            <div style={{height:'55vh', minHeight:'250px', overflowY:'auto', padding:'12px', background:'#111827', border:'1px solid #29334b', borderRadius:'15px', marginBottom:'15px'}}>
              {messages.length === 0 && (
                <div style={{textAlign:'center', padding:'45px 10px', color:'#9ca3af'}}>
                  <div style={{fontSize:'40px'}}>✦</div>
                  <h3 style={{color:'white'}}>How can I help you?</h3>
                  <p>Write your first message below.</p>
                </div>
              )}

              {messages.map((msg, index) => (
                <div key={index} style={{display:'flex', justifyContent:msg.role === 'user' ? 'flex-end' : 'flex-start', margin:'12px 0'}}>
                  <div style={{maxWidth:'85%', padding:'12px 15px', borderRadius:'13px', background:msg.role === 'user' ? '#5638b8' : '#263249', color:'white', whiteSpace:'pre-wrap', overflowWrap:'anywhere', lineHeight:1.6}}>
                    <small style={{display:'block', opacity:.7, marginBottom:'5px'}}>{msg.role === 'user' ? 'You' : 'A to Z AI'}</small>
                    {msg.content}
                  </div>
                </div>
              ))}

              {loading && <p style={{color:'#a78bfa'}}>✦ AI is thinking...</p>}
              <div />
            </div>

            {error && <p style={{color:'#fb7185', marginBottom:'12px'}}>Error: {error}</p>}

            <form onSubmit={e => { e.preventDefault(); sendMessage() }} style={{display:'flex', gap:'8px'}}>
              <input
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                placeholder="Message A to Z AI..."
                disabled={loading}
                style={{flex:1, minWidth:0, padding:'15px', borderRadius:'12px', border:'1px solid #374151', background:'#111827', color:'white', outline:'none'}}
              />
              <button type="submit" disabled={loading || !prompt.trim()} style={{padding:'0 20px', border:0, borderRadius:'12px', background:'#7045df', color:'white', fontSize:'20px', opacity:loading || !prompt.trim() ? .5 : 1}}>↑</button>
            </form>

            <button onClick={() => {setMessages([]); setError('')}} style={{marginTop:'14px', background:'transparent', color:'#a78bfa', border:0, padding:'8px', cursor:'pointer'}}>＋ New Chat</button>
          </section>
        ) : active === 'Home' ? (
          <>
            <section className="hero">
              <div className="eyebrow">✦ YOUR ALL-IN-ONE AI PLATFORM</div>
              <h1>Imagine more.<br/><span>Create without limits.</span></h1>
              <p>One platform. Endless possibilities. Meet your personal AI workspace.</p>
              <div className="hero-actions">
                <button className="primary" onClick={() => setActive('AI Chat')}>Start AI Chat <span>→</span></button>
                <button className="secondary" onClick={() => setActive('AI Models')}>Explore AI Models</button>
              </div>
              <div className="glow glow-one"/>
              <div className="glow glow-two"/>
            </section>

            <section className="section">
              <div className="section-heading"><div><span className="eyebrow">EXPLORE</span><h2>AI Workspace</h2></div><span className="section-note">YOUR CREATIVE TOOLKIT</span></div>
              <div className="tool-grid">
                {tools.map(tool => (
                  <button className="tool-card" key={tool.name} onClick={() => setActive(tool.name)}>
                    <div className={'tool-icon '+tool.color}>{tool.icon}</div>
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
          <section style={{padding:'30px'}}>
            <h1>{active}</h1>
            <p style={{color:'#9ca3af'}}>This workspace is coming soon.</p>
            <button className="primary" onClick={() => setActive('Home')}>← Back to Home</button>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
