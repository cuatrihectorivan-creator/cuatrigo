export async function maybeNotifyExpiry(message: string): Promise<void> {
  if (!('Notification' in window)) {
    return
  }

  if (Notification.permission === 'granted') {
    new Notification('Tiempo finalizado', {
      body: message,
    })
    return
  }

  if (Notification.permission === 'default') {
    const permission = await Notification.requestPermission()
    if (permission === 'granted') {
      new Notification('Tiempo finalizado', {
        body: message,
      })
    }
  }
}

let expiryAudioContext: AudioContext | null = null

function getAudioContextCtor(): typeof AudioContext | undefined {
  const webkitWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
  return window.AudioContext ?? webkitWindow.webkitAudioContext
}

export async function armExpirySound(): Promise<boolean> {
  const AudioContextCtor = getAudioContextCtor()
  if (!AudioContextCtor) {
    return false
  }

  if (!expiryAudioContext) {
    expiryAudioContext = new AudioContextCtor()
  }

  const context = expiryAudioContext
  if (context.state === 'suspended') {
    await context.resume()
  }

  // Pulso silencioso para terminar de desbloquear audio en navegadores moviles.
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  gain.gain.setValueAtTime(0.0001, context.currentTime)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(context.currentTime)
  oscillator.stop(context.currentTime + 0.03)

  return context.state === 'running'
}

export function triggerExpiryVibration(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false
  }

  try {
    return navigator.vibrate([220, 110, 220, 110, 420])
  } catch {
    return false
  }
}

export async function playExpirySound(): Promise<void> {
  const AudioContextCtor = getAudioContextCtor()
  if (!AudioContextCtor) {
    return
  }

  if (!expiryAudioContext) {
    expiryAudioContext = new AudioContextCtor()
  }

  const context = expiryAudioContext
  if (context.state === 'suspended') {
    await context.resume()
  }

  const now = context.currentTime
  const scheduleTone = (frequency: number, offsetSeconds: number, durationSeconds: number): void => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, now + offsetSeconds)

    gain.gain.setValueAtTime(0.0001, now + offsetSeconds)
    gain.gain.exponentialRampToValueAtTime(0.28, now + offsetSeconds + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offsetSeconds + durationSeconds)

    oscillator.connect(gain)
    gain.connect(context.destination)

    oscillator.start(now + offsetSeconds)
    oscillator.stop(now + offsetSeconds + durationSeconds + 0.02)
  }

  for (let repetition = 0; repetition < 4; repetition += 1) {
    const offset = repetition * 0.72
    scheduleTone(860, offset, 0.24)
    scheduleTone(620, offset + 0.3, 0.28)
  }
}
