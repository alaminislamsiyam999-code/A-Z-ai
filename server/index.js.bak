import 'dotenv/config'
import express from 'express'

const app = express()
app.use(express.json())

const API_URL = process.env.FREELLM_API_URL || 'http://localhost:3001/v1/chat/completions'
const API_KEY = process.env.FREELLM_API_KEY

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    app: 'A to Z AI',
    ai: 'FreeLLMAPI'
  })
})

app.post('/api/chat', async (req, res) => {
  try {
    const { message, history = [] } = req.body

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required' })
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Backend API key is not configured' })
    }

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: 'auto:default',
        messages: [
          {
            role: 'system',
            content: 'You are A to Z AI, a helpful multilingual AI assistant. Reply in the language used by the user.'
          },
          ...history.slice(-10),
          { role: 'user', content: message }
        ]
      })
    })

    const data = await response.json()

    if (!response.ok) {
      console.error('Provider error status:', response.status)
      console.error('Provider error details:', JSON.stringify(data))

      return res.status(response.status).json({
        error: data.error?.message || data.error || 'AI provider request failed',
        providerStatus: response.status
      })
    }

    res.json({
      reply: data.choices?.[0]?.message?.content || 'No response received'
    })

  } catch (error) {
    console.error('Chat error:', error.message)
    res.status(500).json({
      error: 'Could not connect to AI server',
      details: error.message
    })
  }
})

const PORT = process.env.PORT || 3002

app.listen(PORT, '0.0.0.0', () => {
  console.log(`A to Z AI Backend running on port ${PORT}`)
})
