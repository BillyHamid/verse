// Reconnaissance vocale via l'API Web Speech du navigateur (Chrome / Edge).
// Remarque : dans Chrome et Edge, l'audio est envoyé aux serveurs de Google / Microsoft pour la transcription.

export function speechSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createRecognizer({ lang = 'fr-FR', onInterim, onFinal, onState, onError }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const rec = new SR();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  let wanted = false;

  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) onFinal?.(r[0].transcript.trim());
      else interim += r[0].transcript;
    }
    if (interim) onInterim?.(interim.trim());
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    wanted = false;
    onError?.(e.error);
  };
  rec.onend = () => {
    if (wanted) {
      try { rec.start(); } catch { /* déjà démarré */ }
    } else onState?.(false);
  };

  return {
    start() { wanted = true; rec.start(); onState?.(true); },
    stop() { wanted = false; rec.stop(); },
    get listening() { return wanted; },
  };
}
