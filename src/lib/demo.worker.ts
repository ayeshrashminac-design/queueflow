import { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import auth from '../../supabase/demo-auth.sql?raw'
import migration from '../../supabase/migrations/202612080001_queue.sql?raw'
import seed from '../../supabase/seed.sql?raw'
import fixture from '../../supabase/demo-fixture.sql?raw'

worker({
  async init({ dataDir }) {
    const db = await PGlite.create({ dataDir })
    const installed = await db.query<{ installed: boolean }>("select to_regclass('public.tokens') is not null as installed")
    if (!installed.rows[0].installed) {
      await db.exec(auth + migration + seed + fixture)
    }
    return db
  },
})

