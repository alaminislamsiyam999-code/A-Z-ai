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
          <div className="profile"><div className="avatar">A</div><div><b>A to Z AI</b><small>Personal workspace</small></div></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">✦ A to Z AI</div>
          <span className="online"><i/> AI SYSTEM READY</span>
          <button className="profile-btn">👤 Profile</button>
        </header>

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
            <input value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Write your idea here..." />
            <button onClick={() => prompt.trim() && setActive('AI Chat')}>↑</button>
          </div>
          <small>AI responses will be connected in the next development step.</small>
        </section>
        <footer>© 2026 A to Z AI · Your AI universe, all in one place.</footer>
      </main>
    </div>
  )
}

export default App
