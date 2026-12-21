import { cookies } from 'next/headers'
import Genie from '../components/Genie'
import SignIn from '../components/SignIn'
import { ensureReady } from '../lib/bootstrap'
import { publicUser, SESSION_COOKIE, userFromSession } from '../services/users'

export const dynamic = 'force-dynamic'

export default async function Page() {
  await ensureReady()
  const store = await cookies()
  const user = await userFromSession(store.get(SESSION_COOKIE)?.value ?? null)

  if (!user) {
    return (
      <main className="shell" style={{ gridTemplateColumns: '1fr' }}>
        <div style={{ maxWidth: 520, margin: '8vh auto 0', width: '100%' }}>
          <SignIn demoEmail={process.env.DEMO_EMAIL || 'demo@twiggy.test'} demoPassword={process.env.DEMO_PASSWORD || 'demo1234'} />
        </div>
      </main>
    )
  }

  return <Genie initialUser={publicUser(user)} />
}
