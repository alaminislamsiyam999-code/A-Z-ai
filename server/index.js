import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerAuthRoutes, requireAuth, reserveDailyUsage, releaseDailyUsage, getUserChats, saveUserChat, deleteUserChat } from './auth.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DIST_DIR = path.resolve(__dirname, '../dist')

const app = express()
app.use(express.json())
registerAuthRoutes(app)

const API_URL = process.env.FREELLM_API_URL || 'http://localhost:3001/v1/chat/completions'
const API_KEY = process.env.FREELLM_API_KEY

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    app: 'A to Z AI',
    ai: 'FreeLLMAPI'
  })
})

app.get('/api/models', async (req, res) => {
  try {
    if (!API_KEY) {
      return res.status(500).json({ error: 'Backend API key is not configured' })
    }

    const modelsUrl = API_URL.replace(/\/chat\/completions\/?$/, '/models')

    const response = await fetch(modelsUrl, {
      headers: { 'Authorization': `Bearer ${API_KEY}` }
    })

    const data = await response.json()

    if (!response.ok) {
      return res.status(response.status).json({
        error: 'Could not load models',
        providerStatus: response.status
      })
    }

    const models = (data.data || []).map(model => ({
      id: model.id,
      name: model.name || model.id,
      available: model.available === true,
      status: model.execution_status || (model.available ? 'available' : 'unavailable'),
      unavailableReason: model.unavailable_reason || null
    }))

    res.json({ total: models.length, models })
  } catch (error) {
    console.error('Models error:', error.message)
    res.status(500).json({ error: 'Could not connect to model server' })
  }
})


app.get('/api/chats', requireAuth, async (req, res) => {
  try {
    const chats = await getUserChats(req.user.id)
    res.json({ chats })
  } catch (error) {
    console.error('Chat history load error:', error.message)
    res.status(500).json({ error: 'Could not load chat history.' })
  }
})

app.put('/api/chats/:id', requireAuth, async (req, res) => {
  try {
    const { title, mode, messages, createdAt, updatedAt } = req.body || {}
    const id = req.params.id

    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) {
      return res.status(400).json({ error: 'Invalid chat ID.' })
    }

    const allowedModes = ['AI Chat', 'AI Coding', 'AI Writing', 'AI Assistant']
    if (typeof title !== 'string' || title.length > 200 ||
        !allowedModes.includes(mode) ||
        !Array.isArray(messages) || messages.length > 100) {
      return res.status(400).json({ error: 'Invalid chat data.' })
    }

    const safeMessages = []
    for (const item of messages) {
      if (!item || !['user', 'assistant'].includes(item.role) ||
          typeof item.content !== 'string' || item.content.length > 20000) {
        return res.status(400).json({ error: 'Invalid message in chat.' })
      }
      safeMessages.push({ role: item.role, content: item.content })
    }

    const now = Date.now()
    await saveUserChat(req.user.id, {
      id,
      title: title.trim() || 'New Chat',
      mode,
      messages: safeMessages,
      createdAt: Number.isSafeInteger(createdAt) ? createdAt : now,
      updatedAt: Number.isSafeInteger(updatedAt) ? updatedAt : now
    })

    res.json({ success: true })
  } catch (error) {
    console.error('Chat history save error:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
      status: error.status
    })
    res.status(error.status || 500).json({
      error: error.status === 403 ? 'Chat access denied.' : 'Could not save chat.'
    })
  }
})

app.delete('/api/chats/:id', requireAuth, async (req, res) => {
  try {
    const id = req.params.id
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) {
      return res.status(400).json({ error: 'Invalid chat ID.' })
    }

    await deleteUserChat(req.user.id, id)
    res.json({ success: true })
  } catch (error) {
    console.error('Chat history delete error:', error.message)
    res.status(500).json({ error: 'Could not delete chat.' })
  }
})

app.post('/api/chat', requireAuth, async (req, res) => {
  let reservation = null

  try {
    const { message, history = [], model = 'auto', mode = 'chat' } = req.body

    const modePrompts = {
      chat: 'You are A to Z AI, a helpful multilingual AI assistant.',
      coding: 'You are A to Z AI Coding Assistant. Write correct, secure, well-explained code. Help debug and improve code. Reply in the user’s language.',
      writing: 'You are A to Z AI Writing Assistant. Help create original articles, blogs, emails, scripts and posts. Match the requested tone and reply in the user’s language.',
      assistant: 'You are A to Z AI Assistant. Help with everyday questions, planning, learning and problem solving. Reply in the user’s language.'
    }

    if (!Object.hasOwn(modePrompts, mode)) {
      return res.status(400).json({ error: 'Invalid workspace mode' })
    }

    if (typeof model !== 'string' || !/^[a-zA-Z0-9._:-]+$/.test(model)) {
      return res.status(400).json({ error: 'Invalid model selection' })
    }

    if (typeof message !== 'string' || !message.trim() || message.length > 20000) {
      return res.status(400).json({ error: 'Message is required or too long' })
    }

    if (!Array.isArray(history)) {
      return res.status(400).json({ error: 'Invalid chat history' })
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Backend API key is not configured' })
    }

    reservation = await reserveDailyUsage(req.user.id)

    if (!reservation.allowed) {
      return res.status(429).json({
        error: 'Daily free message limit reached.',
        code: 'DAILY_LIMIT_REACHED',
        usage: reservation
      })
    }

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: model === 'auto' ? 'auto:default' : model,
        messages: [
          {
            role: 'system',
            content: modePrompts[mode] + ' Always reply in the language used by the user.'
          },
          ...history.slice(-10),
          { role: 'user', content: message.trim() }
        ]
      })
    })

    const data = await response.json()

    if (!response.ok) {
      await releaseDailyUsage(req.user.id, reservation.date)
      reservation = null

      console.error('Provider error status:', response.status)
      console.error('Provider error details:', JSON.stringify(data))

      return res.status(response.status).json({
        error: data.error?.message || data.error || 'AI provider request failed',
        providerStatus: response.status
      })
    }

    res.json({
      reply: data.choices?.[0]?.message?.content || 'No response received',
      usage: reservation
    })

    reservation = null
  } catch (error) {
    if (reservation?.allowed) {
      try {
        await releaseDailyUsage(req.user.id, reservation.date)
      } catch (usageError) {
        console.error('Usage rollback error:', usageError.message)
      }
    }

    console.error('Chat error:', error.message)
    res.status(500).json({
      error: 'Could not connect to AI server'
    })
  }
})

app.use(express.static(DIST_DIR))

app.get('/', (req, res, next) => {
  res.sendFile(path.join(DIST_DIR, 'index.html'), (error) => {
    if (error) next(error)
  })
})

app.get('*splat', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.join(DIST_DIR, 'index.html'), (error) => {
    if (error) next(error)
  })
})

const PORT = process.env.PORT || 3002

app.listen(PORT, '0.0.0.0', () => {
  console.log(`A to Z AI Backend running on port ${PORT}`)
})
