import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { account } from '@/components/AppWrite'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { PaperBackground, StartBar, TextField } from '@/components/paper'
import { ScreenTop } from '@/components/paper/ScreenTop'
import { font } from '@/theme/paper/tokens'

export default function ResetPasswordScreen() {
  const styles = useSheet(stylesSheet)
  const router = useRouter()
  const { userId, secret } = useLocalSearchParams<{ userId?: string; secret?: string }>()

  const [password, setPassword]   = useState('')
  const [confirm, setConfirm]     = useState('')
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [done, setDone]           = useState(false)

  async function handleReset() {
    setError('')
    if (!password || !confirm) { setError("Please fill in both fields."); return }
    if (password !== confirm)  { setError("Passwords don't match."); return }
    if (password.length < 8)   { setError("Password must be at least 8 characters."); return }
    if (!userId || !secret)    { setError("Invalid or expired reset link."); return }

    setLoading(true)
    try {
      await account.updateRecovery(userId, secret, password)
      setDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset password. The link may have expired.")
    } finally {
      setLoading(false)
    }
  }

  // Paper (restyle batch 5): like Sign in, no Back, the ink bar.
  return (
    <PaperBackground>
    <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
      <ScreenTop back="none" name="Reset password" hero={done ? "Password updated" : "New password"} heroLines={2} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {done ? (
          <>
            <Text style={styles.subtitle}>Your password has been changed. You can now sign in with your new password.</Text>
            <StartBar label="Sign in" icon="arrow-forward" onPress={() => router.replace('/auth')} style={{ marginTop: 26 }} />
          </>
        ) : (
          <>
            <Text style={styles.subtitle}>Choose a strong password for your account.</Text>
            <TextField label="New password" onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.field} />
            <TextField label="Confirm new password" onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.field} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <StartBar
              label={loading ? "Updating…" : "Update password"}
              icon="checkmark"
              onPress={handleReset}
              disabled={loading}
              style={{ marginTop: 26 }}
            />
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
  subtitle: {
    fontFamily: font.body,
    fontSize: 16,
    color: C.textPrimary,
    lineHeight: 23,
  },
  error: {
    fontFamily: font.body,
    fontSize: 13,
    lineHeight: 18,
    color: C.textPrimary,
    textAlign: 'center',
    marginTop: 14,
  },
}))
