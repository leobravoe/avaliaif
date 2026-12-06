import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from 'react'
import { GoogleAuthProvider, type User, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth'
import { PROFILE_REFRESH_MINUTES, type Role, roleForEmail } from '@avaliaif/shared'
import { auth, db, googleProvider, useEmulators } from '../config/firebase.ts'
import { ensureProfile } from '../services/operations.ts'
import type { Actor } from '../services/operations.ts'
import { isQuotaError, reportQuotaExhausted } from '../services/quota.ts'
import { clearReadCache } from '../services/readCache.ts'

interface AuthState {
  user: User | null
  role: Role | null
  actor: Actor | null
  loading: boolean
  error: string | null
  signIn: () => Promise<void>
  /** Entra com o ID token devolvido pelo botão do Google Identity Services. */
  signInWithIdToken: (idToken: string) => Promise<void>
  /** Somente nos emuladores: entra com uma conta Google fictícia. */
  signInEmulator: (email: string) => Promise<void>
  signOutUser: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

const PROFILE_MARK = 'avaliaif:perfil-conferido'

/**
 * Marca, na sessionStorage, que o perfil desta conta foi conferido (e regravado, se preciso) agora.
 * Dentro da janela de `PROFILE_REFRESH_MINUTES`, recarregar a página não relê o perfil.
 */
const markProfileChecked = (uid: string, role: Role) => {
  try {
    sessionStorage.setItem(PROFILE_MARK, JSON.stringify({ uid, role, at: Date.now() }))
  } catch {
    // Sem sessionStorage (modo restrito): o perfil é conferido a cada carregamento, como antes.
  }
}

const profileCheckedRecently = (uid: string, role: Role) => {
  try {
    const mark = JSON.parse(sessionStorage.getItem(PROFILE_MARK) ?? 'null') as { uid?: string; role?: string; at?: number } | null
    return mark?.uid === uid && mark.role === role && typeof mark.at === 'number' && Date.now() - mark.at < PROFILE_REFRESH_MINUTES * 60_000
  } catch {
    return false
  }
}

const usesGoogle = (user: User) => user.providerData.some((provider) => provider.providerId === 'google.com')

const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null)
  const [role, setRole] = useState<Role | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => onAuthStateChanged(auth, async (next) => {
    // Leituras guardadas de uma conta não servem para outra.
    clearReadCache()
    if (!next) {
      setUser(null)
      setRole(null)
      setLoading(false)
      return
    }
    const derived = usesGoogle(next) ? roleForEmail(next.email, next.emailVerified) : null
    if (!derived) {
      setError('Use sua conta institucional do Google (@ifsc.edu.br ou @aluno.ifsc.edu.br). Outros domínios não têm acesso.')
      await signOut(auth)
      return
    }
    try {
      // O perfil foi conferido há pouco nesta aba (inclusive antes de um F5): não relê.
      if (!profileCheckedRecently(next.uid, derived)) {
        await ensureProfile(db, next)
        markProfileChecked(next.uid, derived)
      }
      setError(null)
    } catch (cause) {
      // O perfil é auxiliar; a autorização vem do token verificado pelas regras. Se a cota diária
      // acabou, o aviso geral aparece já na entrada.
      if (isQuotaError(cause)) reportQuotaExhausted()
    }
    setUser(next)
    setRole(derived)
    setLoading(false)
  }), [])

  const value = useMemo<AuthState>(() => ({
    user,
    role,
    actor: user?.email ? { uid: user.uid, email: user.email.toLowerCase() } : null,
    loading,
    error,
    signIn: async () => {
      setError(null)
      try {
        await signInWithPopup(auth, googleProvider)
      } catch (cause) {
        const code = (cause as { code?: string }).code ?? ''
        if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) setError('Não foi possível entrar. Tente novamente.')
      }
    },
    signInWithIdToken: async (idToken: string) => {
      setError(null)
      try {
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
      } catch {
        setError('Não foi possível entrar. Tente novamente.')
      }
    },
    signInEmulator: async (email: string) => {
      if (!useEmulators) return
      setError(null)
      const claims = JSON.stringify({ sub: `emu-${email}`, email, email_verified: true, name: email.split('@')[0] })
      await signInWithCredential(auth, GoogleAuthProvider.credential(claims))
    },
    signOutUser: () => signOut(auth),
  }), [user, role, loading, error])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

const useAuth = (): AuthState => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth fora de AuthProvider')
  return value
}

/** Ator autenticado; as páginas protegidas só renderizam com sessão. */
const useActor = (): Actor => {
  const { actor } = useAuth()
  if (!actor) throw new Error('Sessão ausente')
  return actor
}

export { AuthProvider, useAuth, useActor }
