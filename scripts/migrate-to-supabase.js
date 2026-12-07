import 'dotenv/config'
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY

if (!url || !key) throw new Error('Supabase credentials missing')

const supabase = createClient(url, key, {
  auth: { persistSession: false }
})

const db = new DatabaseSync(
  resolve(process.env.DB_PATH || './data/a-to-z-ai.sqlite'),
  { readOnly: true }
)

async function migrate() {
  try {
    const tables = [
      ['users', db.prepare('SELECT * FROM users').all(), 'id'],
      ['sessions', db.prepare('SELECT * FROM sessions').all(), 'token_hash'],
      ['daily_usage', db.prepare('SELECT * FROM daily_usage').all(), 'user_id,usage_date']
    ]

    for (const [table, rows, conflict] of tables) {
      console.log(`${table}: ${rows.length} local records`)

      if (rows.length) {
        const { error } = await supabase
          .from(table)
          .upsert(rows, { onConflict: conflict })

        if (error) throw new Error(`${table}: ${error.message}`)
      }

      const { count, error } = await supabase
        .from(table)
        .select('*', { count: 'exact', head: true })

      if (error) throw new Error(`${table}: ${error.message}`)

      console.log(`${table}: cloud has ${count} records`)
    }

    console.log('Migration completed. Original SQLite data preserved.')
  } finally {
    db.close()
  }
}

migrate().catch(error => {
  console.error('Migration failed:', error.message)
  process.exitCode = 1
})
