import { View, Text, StyleSheet, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useEffect, useState } from 'react'
import { Ionicons } from '@expo/vector-icons'
import { APPWRITE_ENDPOINT } from '@/components/AppWrite'
import { canReachServer, OFFLINE_MESSAGE } from '@/utils/network'
import { PaperBackground, StartBar, TextField } from '@/components/paper'
import { ScreenTop } from '@/components/paper/ScreenTop'
import { font } from '@/theme/paper/tokens'
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { ConsumeAuth } from '@/components/auth-context'
import { useRouter } from 'expo-router'

type Mode = "signin" | "signup" | "forgot"

export default function AuthScreen() {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const router = useRouter()
  const { signIn, signUp, sendRecovery, error, errorKind, refreshUser } = ConsumeAuth()

  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [userName, setUserName] = useState('')
  const [loading, setLoading]   = useState(false)
  const [mode, setMode]         = useState<Mode>("signin")
  const [recoverySent, setRecoverySent] = useState(false)
  // No connection to the server: checked on open (a light ping, no native
  // module), after a sign-in fails for lack of one, and on Retry.
  const [offline, setOffline] = useState(false)
  const [checking, setChecking] = useState(false)

  async function checkConnection(): Promise<boolean> {
    setChecking(true)
    const ok = await canReachServer(`${APPWRITE_ENDPOINT}/health/version`)
    setOffline(!ok)
    setChecking(false)
    return ok
  }

  useEffect(() => { checkConnection() }, [])
  useEffect(() => { if (errorKind === "network") setOffline(true) }, [errorKind])

  // Back online: re-read the session too — the app may have opened offline
  // with a saved session, which then signs the athlete straight in.
  async function retry() {
    if (await checkConnection()) await refreshUser()
  }

  async function handleSubmit() {
    if (loading) return
    // Known offline: check again rather than sending a request that can't arrive.
    if (offline && !(await checkConnection())) return

    if (mode === "forgot") {
      if (!email) return
      setLoading(true)
      try {
        const ok = await sendRecovery(email)
        if (ok) setRecoverySent(true)
      } finally {
        setLoading(false)
      }
      return
    }

    if (!email || !password || (mode === "signup" && !userName)) return
    setLoading(true)
    try {
      if (mode === "signin") {
        const success = await signIn(email, password)
        if (success) router.replace('/')
      } else {
        const created = await signUp(email, password, userName)
        if (created) {
          const loggedIn = await signIn(email, password)
          if (loggedIn) router.replace('/OnBoarding')
        }
      }
    } finally {
      setLoading(false)
    }
  }

  const offlineBanner = offline && (
    <View style={styles.offline}>
      <Ionicons name="cloud-offline-outline" size={22} color={C.textPrimary} />
      <Text style={styles.offlineText}>{OFFLINE_MESSAGE}</Text>
      <Pressable onPress={retry} disabled={checking} style={styles.retryBtn} hitSlop={6}>
        {checking ? <ActivityIndicator size="small" color={C.textPrimary} /> : <Text style={styles.retryText}>Retry</Text>}
      </Pressable>
    </View>
  )
  // The offline banner already says it; other errors show as before.
  const errorText = error && !(offline && errorKind === "network") ? error : null

  // Paper (restyle batch 5): no Back (nothing behind it), the app's name in
  // mono, the big name, mono-labelled fields, the ink bar, a text link.
  const forgot = mode === "forgot"
  const signin = mode === "signin"
  return (
    <PaperBackground>
    <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
      <ScreenTop
        back="none"
        name={forgot ? "Sign in · Forgot password" : "Soul Climbing"}
        hero={forgot ? "Reset password" : signin ? "Welcome back" : "Create account"}
        l2={forgot ? "We'll email you a link" : signin ? "Sign in" : "Sign up"}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {forgot && recoverySent ? (
          <>
            <Text style={styles.successTitle}>Check your email</Text>
            <Text style={styles.successText}>We sent a reset link. Click it to set a new password.</Text>
            <StartBar label="Back to sign in" icon="arrow-back" onPress={() => { setMode("signin"); setRecoverySent(false) }} style={{ marginTop: 26 }} />
          </>
        ) : (
          <>
            {forgot && (
              <Text style={styles.hint}>
                Enter the email address for your account and we&apos;ll send you a link to reset your password.
              </Text>
            )}
            {offlineBanner}
            {mode === "signup" && (
              <TextField label="User name" placeholder="How your coach sees you" onChangeText={setUserName} autoCorrect={false} style={styles.field} />
            )}
            <TextField
              label="Email"
              placeholder="name@email.com"
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              style={styles.field}
            />
            {!forgot && (
              <TextField label="Password" onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.field} />
            )}
            {signin && (
              <Pressable onPress={() => setMode("forgot")} style={styles.forgotBtn} hitSlop={8} accessibilityRole="button">
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>
            )}
            {errorText && <Text style={styles.errorText}>{errorText}</Text>}
            <StartBar
              label={forgot ? (loading ? "Sending…" : "Send reset link") : signin ? (loading ? "Signing in…" : "Sign in") : (loading ? "Signing up…" : "Sign up")}
              icon="arrow-forward"
              onPress={handleSubmit}
              disabled={loading}
              style={{ marginTop: 26 }}
            />
            <Pressable
              onPress={() => setMode(forgot ? "signin" : signin ? "signup" : "signin")}
              style={styles.switchBtn}
              hitSlop={6}
              accessibilityRole="button"
            >
              <Text style={styles.switchText}>
                {forgot ? "Back to sign in" : signin ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </PaperBackground>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 40,
  },
  field: { marginTop: 18 },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: C.border,
    marginBottom: 6,
  },
  offlineText: {
    flex: 1,
    fontFamily: font.body,
    fontSize: 14,
    color: C.textPrimary,
    lineHeight: 19,
  },
  retryBtn: {
    minWidth: 64,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(29,20,48,0.25)",
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontFamily: font.bold,
    fontSize: 14,
    color: C.textPrimary,
  },
  errorText: {
    fontFamily: font.body,
    fontSize: 13,
    lineHeight: 18,
    color: C.textPrimary,
    textAlign: 'center',
    marginTop: 14,
  },
  hint: {
    fontFamily: font.body,
    fontSize: 16,
    lineHeight: 23,
    color: C.textPrimary,
    marginBottom: 2,
  },
  successTitle: {
    fontFamily: font.mono,
    fontSize: 10.5,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: C.textPrimary,
  },
  successText: {
    fontFamily: font.body,
    fontSize: 16,
    color: C.textPrimary,
    lineHeight: 23,
    marginTop: 8,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    paddingTop: 12,
  },
  forgotText: {
    fontFamily: font.mono,
    fontSize: 10.5,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: C.textPrimary,
    textDecorationLine: 'underline',
  },
  switchBtn: {
    alignSelf: 'center',
    paddingVertical: 8,
    marginTop: 14,
  },
  switchText: {
    fontFamily: font.bold,
    fontSize: 15,
    color: C.textPrimary,
    textDecorationLine: 'underline',
  },
}))
