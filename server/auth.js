import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual
} from 'node:crypto'

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are required.')
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
})

const SESSION_DAYS = 30
const FREE_DAILY_LIMIT = Number(process.env.FREE_DAILY_LIMIT || 50)
const COOKIE_NAME = 'atoz_session'
const attempts = new Map()

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at
  }
}

function getCookie(req) {
  const cookies = req.headers.cookie || ''
  const item = cookies
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(`${COOKIE_NAME}=`))

  return item ? item.slice(COOKIE_NAME.length + 1) : null
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`
  )
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
  )
}

function getUsageDate() {
  return new Date(Date.now() + 6 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
}

function rateLimited(req, res) {
  const key = req.ip || 'unknown'
  const now = Date.now()
  const entry = attempts.get(key)

  if (!entry || now - entry.start > 15 * 60 * 1000) {
    attempts.set(key, { start: now, count: 1 })
    return false
  }

  entry.count++

  if (entry.count > 10) {
    res.status(429).json({
      error: 'Too many attempts. Please try again later.'
    })
    return true
  }

  return false
}

async function createSession(userId, res) {
  const token = randomBytes(32).toString('hex')
  const now = Date.now()

  const { error } = await supabase
    .from('sessions')
    .insert({
      token_hash: hashToken(token),
      user_id: userId,
      expires_at: now + SESSION_DAYS * 86400000,
      created_at: now
    })

  if (error) throw error

  setSessionCookie(res, token)
}

export async function getCurrentUser(req) {
  const token = getCookie(req)

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return null
  }

  const { data: session, error: sessionError } = await supabase
    .from('sessions')
    .select('user_id')
    .eq('token_hash', hashToken(token))
    .gt('expires_at', Date.now())
    .maybeSingle()

  if (sessionError) throw sessionError
  if (!session) return null

  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id,name,email,created_at')
    .eq('id', session.user_id)
    .maybeSingle()

  if (userError) throw userError

  return user ? publicUser(user) : null
}

export async function requireAuth(req, res, next) {
  try {
    const user = await getCurrentUser(req)

    if (!user) {
      return res.status(401).json({ error: 'Please log in to continue.' })
    }

    req.user = user
    next()
  } catch (error) {
    console.error('Authentication error:', error.message)
    res.status(503).json({
      error: 'Authentication service temporarily unavailable.'
    })
  }
}

export async function reserveDailyUsage(userId) {
  const date = getUsageDate()

  const { data, error } = await supabase.rpc('reserve_daily_usage', {
    p_user_id: userId,
    p_usage_date: date,
    p_limit: FREE_DAILY_LIMIT
  })

  if (error) throw error

  const result = Array.isArray(data) ? data[0] : data

  if (!result) throw new Error('Usage reservation returned no result.')

  return {
    allowed: result.allowed,
    used: result.used,
    dailyLimit: FREE_DAILY_LIMIT,
    remaining: Math.max(0, FREE_DAILY_LIMIT - result.used),
    date
  }
}

export async function releaseDailyUsage(userId, date) {
  const { error } = await supabase.rpc('release_daily_usage', {
    p_user_id: userId,
    p_usage_date: date
  })

  if (error) throw error
}


export async function getUserChats(userId) {
  const { data, error } = await supabase
    .from('chat_sessions')
    .select('id,title,mode,messages,created_at,updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })

  if (error) throw error
  return data || []
}

export async function saveUserChat(userId, chat) {
  const { data: existing, error: lookupError } = await supabase
    .from('chat_sessions')
    .select('user_id')
    .eq('id', chat.id)
    .maybeSingle()

  if (lookupError) throw lookupError
  if (existing && existing.user_id !== userId) {
    const error = new Error('Chat access denied')
    error.status = 403
    throw error
  }

  const { error } = await supabase
    .from('chat_sessions')
    .upsert({
      id: chat.id,
      user_id: userId,
      title: chat.title,
      mode: chat.mode,
      messages: chat.messages,
      created_at: chat.createdAt,
      updated_at: chat.updatedAt
    }, { onConflict: 'id' })

  if (error) throw error
}

export async function deleteUserChat(userId, chatId) {
  const { error } = await supabase
    .from('chat_sessions')
    .delete()
    .eq('id', chatId)
    .eq('user_id', userId)

  if (error) throw error
}

export function registerAuthRoutes(app) {
  app.post('/api/auth/register', async (req, res) => {
    if (rateLimited(req, res)) return

    try {
      const name = String(req.body?.name || '').trim()
      const email = String(req.body?.email || '').trim().toLowerCase()
      const password = String(req.body?.password || '')

      if (name.length < 2 || name.length > 60) {
        return res.status(400).json({ error: 'Name must be 2–60 characters.' })
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' })
      }

      if (password.length < 8 || password.length > 128) {
        return res.status(400).json({
          error: 'Password must be 8–128 characters.'
        })
      }

      const id = randomBytes(16).toString('hex')
      const salt = randomBytes(16).toString('hex')
      const derived = scryptSync(password, salt, 64).toString('hex')
      const now = Date.now()

      const { data: user, error } = await supabase
        .from('users')
        .insert({
          id,
          name,
          email,
          password_hash: `${salt}:${derived}`,
          created_at: now
        })
        .select('id,name,email,created_at')
        .single()

      if (error) {
        if (error.code === '23505') {
          return res.status(409).json({ error: 'Email already registered.' })
        }
        throw error
      }

      await createSession(user.id, res)

      return res.status(201).json({ user: publicUser(user) })
    } catch (error) {
      console.error('Registration error:', error.message)
      return res.status(500).json({ error: 'Registration failed.' })
    }
  })

  app.post('/api/auth/login', async (req, res) => {
    if (rateLimited(req, res)) return

    try {
      const email = String(req.body?.email || '').trim().toLowerCase()
      const password = String(req.body?.password || '')

      const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .maybeSingle()

      if (error) throw error

      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' })
      }

      const [salt, storedHash] = String(user.password_hash).split(':')
      if (!salt || !storedHash || !/^[a-f0-9]+$/i.test(storedHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' })
      }

      const derived = scryptSync(password, salt, 64)
      const expected = Buffer.from(storedHash, 'hex')

      if (
        expected.length !== derived.length ||
        !timingSafeEqual(derived, expected)
      ) {
        return res.status(401).json({ error: 'Invalid email or password.' })
      }

      await createSession(user.id, res)

      return res.json({ user: publicUser(user) })
    } catch (error) {
      console.error('Login error:', error.message)
      return res.status(500).json({ error: 'Login failed.' })
    }
  })

  app.post('/api/auth/logout', async (req, res) => {
    const token = getCookie(req)

    try {
      if (token && /^[a-f0-9]{64}$/i.test(token)) {
        const { error } = await supabase
          .from('sessions')
          .delete()
          .eq('token_hash', hashToken(token))

        if (error) throw error
      }

      clearSessionCookie(res)
      return res.json({ success: true })
    } catch (error) {
      console.error('Logout error:', error.message)
      clearSessionCookie(res)
      return res.status(500).json({ error: 'Logout failed.' })
    }
  })

  app.get('/api/auth/me', async (req, res) => {
    try {
      const user = await getCurrentUser(req)
      return res.json({ user })
    } catch (error) {
      console.error('Session check error:', error.message)
      return res.status(503).json({
        error: 'Authentication service temporarily unavailable.'
      })
    }
  })

  app.get('/api/usage', requireAuth, async (req, res) => {
    try {
      const date = getUsageDate()

      const { data, error } = await supabase
        .from('daily_usage')
        .select('message_count')
        .eq('user_id', req.user.id)
        .eq('usage_date', date)
        .maybeSingle()

      if (error) throw error

      const used = data?.message_count || 0

      return res.json({
        plan: 'free',
        date,
        used,
        dailyLimit: FREE_DAILY_LIMIT,
        remaining: Math.max(0, FREE_DAILY_LIMIT - used)
      })
    } catch (error) {
      console.error('Usage error:', error.message)
      return res.status(500).json({ error: 'Could not load usage.' })
    }
  })
}
