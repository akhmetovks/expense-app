import { useState } from 'react'
import { supabase } from './supabaseClient'

export default function Auth() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState(null)
  const [isError, setIsError] = useState(false)

  async function handleLogin(e) {
    e.preventDefault()
    if (!email.trim()) return
    setLoading(true)
    setMessage(null)
    setIsError(false)

    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    })

    setLoading(false)
    if (error) {
      setIsError(true)
      setMessage('Ошибка: ' + error.message)
    } else {
      setMessage('Письмо со ссылкой для входа отправлено на ' + email + '. Проверьте почту (и папку "Спам").')
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-box">
        <h2>Учёт расходов</h2>
        <p>Войдите по email, чтобы получить доступ к вашим данным с любого устройства.</p>
        <form onSubmit={handleLogin}>
          <input
            type="email"
            placeholder="ваш@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Отправляем...' : 'Получить ссылку для входа'}
          </button>
        </form>
        {message && <p className={'auth-msg' + (isError ? ' error' : '')}>{message}</p>}
      </div>
    </div>
  )
}
